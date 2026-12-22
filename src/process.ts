import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export interface RunResult {
  stdout: string;
  stderr: string;
  code: number | null;
  timedOut: boolean;
  spawnError?: string;
}

export interface RunProcessOptions {
  input?: string;
  timeoutMs?: number;
  env?: NodeJS.ProcessEnv;
  cwd?: string;
  platform?: NodeJS.Platform;
}

export function runProcess(
  command: string,
  args: string[],
  opts: RunProcessOptions = {},
): Promise<RunResult> {
  return new Promise((resolve) => {
    let settled = false;
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let timer: NodeJS.Timeout | undefined;

    const finish = (result: RunResult): void => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(result);
    };

    let child;
    try {
      child = spawn(command, args, {
        cwd: opts.cwd,
        env: opts.env ?? process.env,
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      resolve({ stdout: "", stderr: "", code: null, timedOut: false, spawnError: message });
      return;
    }

    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr?.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.stdin?.on("error", () => {});

    child.on("error", (err) => {
      finish({
        stdout,
        stderr,
        code: null,
        timedOut,
        spawnError: err.message,
      });
    });

    child.on("close", (code) => {
      finish({ stdout, stderr, code, timedOut });
    });

    if (opts.input !== undefined) child.stdin?.write(opts.input);
    child.stdin?.end();

    if (opts.timeoutMs !== undefined) {
      timer = setTimeout(() => {
        timedOut = true;
        try {
          child.kill("SIGKILL");
        } catch {
          // Process may already have exited.
        }
        finish({ stdout, stderr, code: null, timedOut: true });
      }, Math.max(0, opts.timeoutMs));
      timer.unref?.();
    }
  });
}

function isExecutableFile(candidate: string, platform: NodeJS.Platform): boolean {
  try {
    if (!fs.statSync(candidate).isFile()) return false;
    if (platform !== "win32") fs.accessSync(candidate, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export interface FindOnPathOptions {
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
}

export function findOnPath(name: string, opts: FindOnPathOptions = {}): string | null {
  const env = opts.env ?? process.env;
  const platform = opts.platform ?? process.platform;
  const pathApi = platform === "win32" ? path.win32 : path.posix;
  const pathValue =
    platform === "win32" ? (env.PATH ?? env.Path ?? env.path ?? "") : (env.PATH ?? "");
  const dirs = pathValue.split(platform === "win32" ? ";" : ":").filter(Boolean);
  const hasSeparator = /[\\/]/.test(name);
  const bases = hasSeparator ? [""] : dirs;

  let suffixes: string[] = [""];
  if (platform === "win32" && !pathApi.extname(name)) {
    suffixes = (env.PATHEXT ?? ".COM;.EXE;.BAT;.CMD")
      .split(";")
      .map((ext) => ext.trim())
      .filter(Boolean);
  }

  for (const base of bases) {
    for (const suffix of suffixes) {
      const candidate = hasSeparator
        ? `${name}${suffix}`
        : pathApi.join(base, `${name}${suffix}`);
      if (isExecutableFile(candidate, platform)) return candidate;
    }
  }
  return null;
}

function quoteCmdArg(value: string): string {
  if (value === "") return '""';
  if (!/[\s"&|<>^()%!]/.test(value)) return value;
  return `"${value.replace(/"/g, '\\"')}"`;
}

export interface ScriptCommand {
  command: string;
  args: string[];
}

export function scriptCommand(
  file: string,
  args: string[],
  platform: NodeJS.Platform = process.platform,
): ScriptCommand {
  const lower = file.toLowerCase();
  if (lower.endsWith(".js") || lower.endsWith(".mjs") || lower.endsWith(".cjs")) {
    return { command: process.execPath, args: [file, ...args] };
  }
  if (platform === "win32" && (lower.endsWith(".cmd") || lower.endsWith(".bat"))) {
    const line = [file, ...args].map(quoteCmdArg).join(" ");
    return { command: "cmd.exe", args: ["/d", "/s", "/c", line] };
  }
  return { command: file, args: [...args] };
}
