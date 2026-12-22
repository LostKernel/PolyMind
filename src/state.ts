import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { ChatbotId } from "./chatbots.js";

export interface ChatbotState {
  version: 1;
  project_key: string;
  project_label: string | null;
  thread_url: string | null;
  updated_at: string;
}

export interface ResolveStateDirOptions {
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  homedir?: string;
}

export function resolveStateDir(opts: ResolveStateDirOptions = {}): string {
  const env = opts.env ?? process.env;
  const platform = opts.platform ?? process.platform;
  const homedir = opts.homedir ?? os.homedir();

  const override = env.POLYMIND_STATE_DIR?.trim();
  if (override) return override;

  if (platform === "win32") {
    const base =
      env.LOCALAPPDATA?.trim() ||
      env.APPDATA?.trim() ||
      path.win32.join(homedir, "AppData", "Local");
    return path.win32.join(base, "PolyMind");
  }

  if (platform === "darwin") {
    return path.posix.join(homedir, "Library", "Application Support", "PolyMind");
  }

  const xdg = env.XDG_STATE_HOME?.trim();
  if (xdg) return path.posix.join(xdg, "polymind");
  return path.posix.join(homedir, ".local", "state", "polymind");
}

export async function ensureStateLayout(dir: string): Promise<void> {
  await fs.mkdir(path.join(dir, "state"), { recursive: true, mode: 0o700 });
  await fs.mkdir(path.join(dir, "locks"), { recursive: true, mode: 0o700 });
}

export function stateFilePath(dir: string, chatbot: ChatbotId): string {
  return path.join(dir, "state", `${chatbot}.json`);
}

export function lockFilePath(dir: string, chatbot: ChatbotId): string {
  return path.join(dir, "locks", `${chatbot}.lock`);
}

function isChatbotState(value: unknown): value is ChatbotState {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    record.version === 1 &&
    typeof record.project_key === "string" &&
    (record.project_label === null || typeof record.project_label === "string") &&
    (record.thread_url === null || typeof record.thread_url === "string") &&
    typeof record.updated_at === "string"
  );
}

export async function readState(dir: string, chatbot: ChatbotId): Promise<ChatbotState | null> {
  try {
    const raw = await fs.readFile(stateFilePath(dir, chatbot), "utf8");
    const parsed: unknown = JSON.parse(raw);
    return isChatbotState(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function writeState(
  dir: string,
  chatbot: ChatbotId,
  state: ChatbotState,
): Promise<void> {
  await ensureStateLayout(dir);
  const target = stateFilePath(dir, chatbot);
  const temp = `${target}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`;
  try {
    await fs.writeFile(temp, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
    await fs.rename(temp, target);
  } catch (err) {
    await fs.rm(temp, { force: true }).catch(() => {});
    throw err;
  }
}
