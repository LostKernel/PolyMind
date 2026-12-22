import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { findOnPath, runProcess, scriptCommand, type ScriptCommand } from "./process.js";

export interface ProjectIdentity {
  key: string;
  label: string;
  source: "argument" | "opencode" | "session" | "env" | "default";
}

export interface ResolveProjectOptions {
  projectArg?: string;
  sessionID?: string;
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  cacheTtlMs?: number;
  now?: () => number;
  deadline?: number;
}

interface CacheEntry {
  identity: ProjectIdentity;
  expiresAt: number;
}

const projectCache = new Map<string, CacheEntry>();

export function clearProjectCache(): void {
  projectCache.clear();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseJsonObject(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return isRecord(parsed) ? parsed : null;
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        const parsed: unknown = JSON.parse(trimmed.slice(start, end + 1));
        return isRecord(parsed) ? parsed : null;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function normalizeDirectory(directory: string): string {
  const trimmed = directory.trim();
  const isWindows = /^[A-Za-z]:[\\/]/.test(trimmed) || trimmed.startsWith("\\\\");
  if (isWindows) {
    let normalized = path.win32.normalize(trimmed).replace(/\\/g, "/");
    normalized = normalized.replace(/\/+$/, "");
    if (/^[A-Za-z]:$/.test(normalized)) normalized += "/";
    return normalized.toLowerCase();
  }
  let normalized = path.posix.normalize(trimmed);
  if (normalized.length > 1) normalized = normalized.replace(/\/+$/, "");
  return normalized;
}

function parseVersion(name: string): number[] | null {
  const match = /^(\d+(?:\.\d+)*)/.exec(name);
  return match ? match[1].split(".").map((part) => Number(part)) : null;
}

function compareVersionNames(a: string, b: string): number {
  const va = parseVersion(a);
  const vb = parseVersion(b);
  if (va && vb) {
    const length = Math.max(va.length, vb.length);
    for (let i = 0; i < length; i++) {
      const diff = (va[i] ?? 0) - (vb[i] ?? 0);
      if (diff !== 0) return diff;
    }
  }
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

async function runeCliCandidates(env: NodeJS.ProcessEnv): Promise<string[]> {
  const appData =
    env.APPDATA?.trim() || path.join(os.homedir(), "AppData", "Roaming");
  const cliDir = path.join(appData, "rune-opencode", "cli");
  let entries;
  try {
    entries = await fs.readdir(cliDir, { withFileTypes: true });
  } catch {
    return [];
  }
  const dirs = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort((a, b) => compareVersionNames(b, a));
  const candidates: string[] = [];
  for (const name of dirs) {
    const candidate = path.join(cliDir, name, "opencode-cli.exe");
    try {
      const stat = await fs.stat(candidate);
      if (stat.isFile()) candidates.push(candidate);
    } catch {
      // Version directory without the CLI executable.
    }
  }
  return candidates;
}

async function resolveCandidates(
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
): Promise<string[]> {
  const candidates: string[] = [];
  const add = (candidate: string | null | undefined): void => {
    if (candidate && !candidates.includes(candidate)) candidates.push(candidate);
  };

  add(env.POLYMIND_OPENCODE_BIN?.trim());
  add(findOnPath("opencode", { env, platform }));
  if (platform === "win32") {
    add(findOnPath("opencode.cmd", { env, platform }));
    add(findOnPath("opencode.ps1", { env, platform }));
    for (const candidate of await runeCliCandidates(env)) add(candidate);
  }
  return candidates;
}

function buildOpencodeCommand(
  file: string,
  args: string[],
  platform: NodeJS.Platform,
): ScriptCommand {
  if (platform === "win32" && file.toLowerCase().endsWith(".ps1")) {
    return {
      command: "powershell.exe",
      args: ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", file, ...args],
    };
  }
  return scriptCommand(file, args, platform);
}

async function lookupSessionProject(
  candidate: string,
  sessionID: string,
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
  timeoutMs: number,
): Promise<ProjectIdentity | null> {
  const args = ["api", "get", `/api/session/${encodeURIComponent(sessionID)}`];
  const { command, args: fullArgs } = buildOpencodeCommand(candidate, args, platform);
  const res = await runProcess(command, fullArgs, {
    env,
    platform,
    timeoutMs: Math.max(1, Math.min(10000, Math.floor(timeoutMs))),
  });
  if (res.spawnError || res.timedOut || res.code !== 0) return null;
  const parsed = parseJsonObject(res.stdout);
  if (!parsed) return null;

  const data = isRecord(parsed.data) ? parsed.data : parsed;
  const projectID = typeof data.projectID === "string" ? data.projectID.trim() : "";
  const location = isRecord(data.location) ? data.location : undefined;
  const directory =
    typeof location?.directory === "string" ? location.directory.trim() : "";

  if (projectID) {
    return {
      key: `opencode:${projectID}`,
      label: directory || projectID,
      source: "opencode",
    };
  }
  if (directory) {
    return {
      key: `dir:${normalizeDirectory(directory)}`,
      label: directory,
      source: "opencode",
    };
  }
  return null;
}

export async function resolveProjectIdentity(
  opts: ResolveProjectOptions = {},
): Promise<ProjectIdentity> {
  const env = opts.env ?? process.env;
  const platform = opts.platform ?? process.platform;
  const now = opts.now ?? Date.now;
  const cacheTtlMs = opts.cacheTtlMs ?? 30000;

  const explicit = opts.projectArg?.trim();
  if (explicit) {
    return { key: `explicit:${explicit}`, label: explicit, source: "argument" };
  }

  const sessionID = opts.sessionID?.trim();
  if (sessionID) {
    const cached = projectCache.get(sessionID);
    if (cached && now() < cached.expiresAt) {
      return { ...cached.identity };
    }

    let identity: ProjectIdentity | null = null;
    const deadline = opts.deadline;
    for (const candidate of await resolveCandidates(env, platform)) {
      const remaining = deadline === undefined ? 10000 : deadline - now();
      if (remaining <= 0) break;
      identity = await lookupSessionProject(candidate, sessionID, env, platform, remaining);
      if (identity) break;
    }
    const resolved: ProjectIdentity =
      identity ?? { key: `session:${sessionID}`, label: sessionID, source: "session" };
    if (cacheTtlMs > 0) {
      projectCache.set(sessionID, { identity: resolved, expiresAt: now() + cacheTtlMs });
    } else {
      projectCache.delete(sessionID);
    }
    return { ...resolved };
  }

  const envProject = env.POLYMIND_PROJECT?.trim();
  if (envProject) {
    return { key: `env:${envProject}`, label: envProject, source: "env" };
  }
  return { key: "default", label: "default", source: "default" };
}
