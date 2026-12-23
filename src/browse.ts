import { findOnPath, runProcess, scriptCommand, type RunResult } from "./process.js";

export type BrowseErrorCode =
  | "not_found"
  | "spawn_failed"
  | "command_failed"
  | "timeout"
  | "invalid_output";

export class BrowseError extends Error {
  readonly code: BrowseErrorCode;
  readonly nextStep?: string;

  constructor(code: BrowseErrorCode, message: string, nextStep?: string) {
    super(message);
    this.name = "BrowseError";
    this.code = code;
    this.nextStep = nextStep;
  }
}

export interface BrowseStatus {
  connected: boolean;
  nextStep: string | null;
  raw: unknown;
}

export interface BrowseTab {
  tab: string;
  id?: string;
  url: string;
  title?: string;
  busy?: boolean;
}

export interface BrowseClientOptions {
  bin?: string;
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
}

interface JsonLookup {
  found: boolean;
  value: unknown;
}

function findBalancedJsonEnd(text: string, start: number): number {
  const stack: string[] = [];
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === "{" || ch === "[") {
      stack.push(ch === "{" ? "}" : "]");
    } else if (ch === "}" || ch === "]") {
      const expected = stack.pop();
      if (expected !== ch) return -1;
      if (stack.length === 0) return i;
    }
  }
  return -1;
}

function extractFirstJson(text: string): JsonLookup {
  for (let start = 0; start < text.length; start++) {
    const ch = text[start];
    if (ch !== "{" && ch !== "[") continue;
    const end = findBalancedJsonEnd(text, start);
    if (end === -1) continue;
    try {
      return { found: true, value: JSON.parse(text.slice(start, end + 1)) };
    } catch {
      // Try the next candidate object/array.
    }
  }
  return { found: false, value: undefined };
}

function sanitizePreview(text: string): string {
  const trimmed = text.trim().replace(/\s+/g, " ");
  return trimmed.length > 200 ? `${trimmed.slice(0, 200)}...` : trimmed;
}

export function parseExecuteOutput<T>(stdout: string): T {
  const parsed = extractFirstJson(stdout);
  if (!parsed.found) {
    throw new BrowseError(
      "invalid_output",
      `browse execute returned invalid JSON: ${sanitizePreview(stdout)}`,
    );
  }
  return parsed.value as T;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function commandFailure(res: RunResult, context: string): BrowseError {
  const raw =
    res.stderr.trim() ||
    res.stdout.trim() ||
    `browse ${context} exited with code ${res.code ?? "unknown"}`;
  const firstLine = raw.split(/\r?\n/).find((line) => line.trim().length > 0) ?? raw;
  const message = firstLine.replace(/^Error:\s*/i, "").trim();
  return new BrowseError("command_failed", message || `browse ${context} failed`);
}

function requireSuccess(res: RunResult, context: string): void {
  if (res.code !== 0) throw commandFailure(res, context);
}

function clampTimeout(timeoutMs: number | undefined, fallback: number): number {
  if (timeoutMs === undefined || !Number.isFinite(timeoutMs)) return fallback;
  return Math.max(1, Math.floor(timeoutMs));
}

function mapTab(raw: Record<string, unknown>, fallback?: { id?: string; url?: string }): BrowseTab {
  const rawTab = raw.tab;
  if (typeof rawTab !== "string" && typeof rawTab !== "number") {
    throw new BrowseError("invalid_output", "browse tab entry is missing a tab id");
  }
  return {
    tab: String(rawTab),
    id: typeof raw.id === "string" ? raw.id : fallback?.id,
    url: typeof raw.url === "string" ? raw.url : (fallback?.url ?? ""),
    title: typeof raw.title === "string" ? raw.title : undefined,
    busy: raw.busy === true ? true : undefined,
  };
}

export class BrowseClient {
  private readonly binOption?: string;
  private readonly env: NodeJS.ProcessEnv;
  private readonly platform: NodeJS.Platform;

  constructor(opts: BrowseClientOptions = {}) {
    this.binOption = opts.bin;
    this.env = opts.env ?? process.env;
    this.platform = opts.platform ?? process.platform;
  }

  private resolveBin(): string {
    if (this.binOption?.trim()) return this.binOption.trim();
    const fromEnv = this.env.POLYMIND_BROWSE_BIN?.trim();
    if (fromEnv) return fromEnv;
    const found =
      findOnPath("browse", { env: this.env, platform: this.platform }) ??
      (this.platform === "win32"
        ? findOnPath("browse.exe", { env: this.env, platform: this.platform })
        : null);
    if (found) return found;
    throw new BrowseError(
      "not_found",
      "browse CLI not found on PATH",
      "Install browse and pair your browser, or set POLYMIND_BROWSE_BIN to the browse executable.",
    );
  }

  private async invoke(
    args: string[],
    opts: { input?: string; timeoutMs?: number } = {},
  ): Promise<RunResult> {
    const bin = this.resolveBin();
    const { command, args: fullArgs } = scriptCommand(bin, args, this.platform);
    const res = await runProcess(command, fullArgs, {
      input: opts.input,
      timeoutMs: opts.timeoutMs,
      env: this.env,
      platform: this.platform,
    });
    if (res.spawnError) {
      const notFound = /ENOENT|not found|no such file/i.test(res.spawnError);
      throw new BrowseError(
        notFound ? "not_found" : "spawn_failed",
        `Failed to start browse: ${res.spawnError}`,
        notFound
          ? "Install browse and pair your browser, or set POLYMIND_BROWSE_BIN to the browse executable."
          : undefined,
      );
    }
    if (res.timedOut) {
      throw new BrowseError(
        "timeout",
        `browse ${args[0] ?? ""} timed out after ${opts.timeoutMs ?? 0} ms`,
      );
    }
    return res;
  }

  async status(timeoutMs?: number): Promise<BrowseStatus> {
    const res = await this.invoke(["status", "--json"], {
      timeoutMs: clampTimeout(timeoutMs, 15000),
    });
    requireSuccess(res, "status");
    const parsed = extractFirstJson(res.stdout);
    if (!parsed.found || !isRecord(parsed.value)) {
      throw new BrowseError(
        "invalid_output",
        `browse status returned invalid JSON: ${sanitizePreview(res.stdout)}`,
      );
    }
    const record = parsed.value;
    const extension = isRecord(record.extension) ? record.extension : undefined;
    const browser = isRecord(record.browser) ? record.browser : undefined;
    const relay = isRecord(record.relay) ? record.relay : undefined;

    let connected = false;
    if (typeof record.connected === "boolean") connected = record.connected;
    else if (typeof extension?.connected === "boolean") connected = extension.connected;
    else if (typeof browser?.connected === "boolean") connected = browser.connected;

    let nextStep: string | null = null;
    if (typeof record.nextStep === "string") nextStep = record.nextStep;
    else if (typeof record.next_step === "string") nextStep = record.next_step;
    else if (typeof extension?.nextStep === "string") nextStep = extension.nextStep;
    else if (typeof browser?.nextStep === "string") nextStep = browser.nextStep;
    if (!connected && !nextStep && relay?.running === false) {
      nextStep =
        "The browse relay is not running. Run `browse serve` or let browse start it, then retry.";
    }

    return { connected, nextStep, raw: record };
  }

  async tabs(timeoutMs?: number): Promise<BrowseTab[]> {
    const res = await this.invoke(["tabs"], { timeoutMs: clampTimeout(timeoutMs, 30000) });
    requireSuccess(res, "tabs");
    const parsed = extractFirstJson(res.stdout);
    if (!parsed.found) {
      throw new BrowseError(
        "invalid_output",
        `browse tabs returned invalid JSON: ${sanitizePreview(res.stdout)}`,
      );
    }
    let rawTabs: unknown;
    if (Array.isArray(parsed.value)) rawTabs = parsed.value;
    else if (isRecord(parsed.value) && Array.isArray(parsed.value.tabs)) rawTabs = parsed.value.tabs;
    if (!Array.isArray(rawTabs)) {
      throw new BrowseError("invalid_output", "browse tabs response did not contain a tabs array");
    }
    return rawTabs.filter(isRecord).map((entry) => mapTab(entry));
  }

  async openTab(o: { id: string; url: string }, timeoutMs?: number): Promise<BrowseTab> {
    const res = await this.invoke(
      ["tabs", "--action", "new", "--id", o.id, "--url", o.url, "--keepOpen", "--group", "polymind"],
      { timeoutMs: clampTimeout(timeoutMs, 45000) },
    );
    requireSuccess(res, "tabs new");
    const parsed = extractFirstJson(res.stdout);
    if (!parsed.found) {
      throw new BrowseError(
        "invalid_output",
        `browse tabs new returned invalid JSON: ${sanitizePreview(res.stdout)}`,
      );
    }
    if (isRecord(parsed.value)) {
      if (parsed.value.tab !== undefined) return mapTab(parsed.value, o);
      if (Array.isArray(parsed.value.tabs)) {
        const match =
          parsed.value.tabs
            .filter(isRecord)
            .find((entry) => entry.id === o.id) ?? parsed.value.tabs.filter(isRecord)[0];
        if (match) return mapTab(match, o);
      }
    }
    throw new BrowseError("invalid_output", "browse tabs new response did not contain a tab");
  }

  async closeTab(tab: string, timeoutMs?: number): Promise<void> {
    const res = await this.invoke(
      ["tabs", "--action", "close", "--tab", tab],
      { timeoutMs: clampTimeout(timeoutMs, 15000) },
    );
    requireSuccess(res, "tabs close");
  }

  async navigate(tab: string, url: string, timeoutMs?: number): Promise<unknown> {
    const res = await this.invoke(
      ["navigate", url, "--tab", tab, "--waitUntil", "settle"],
      { timeoutMs: clampTimeout(timeoutMs, 45000) },
    );
    requireSuccess(res, "navigate");
    const parsed = extractFirstJson(res.stdout);
    return parsed.found ? parsed.value : res.stdout.trim();
  }

  async execute<T>(
    tab: string,
    code: string,
    timeoutMs = 60000,
    hardTimeoutMs?: number,
  ): Promise<T> {
    const effectiveTimeout = timeoutMs;
    const defaultHardTimeout = effectiveTimeout + 1000;
    const hardTimeout =
      hardTimeoutMs === undefined || !Number.isFinite(hardTimeoutMs)
        ? defaultHardTimeout
        : Math.min(defaultHardTimeout, Math.max(1, Math.floor(hardTimeoutMs)));
    const res = await this.invoke(
      ["execute", "--file", "-", "--tab", tab, "--timeoutMs", String(effectiveTimeout)],
      { input: code, timeoutMs: hardTimeout },
    );
    requireSuccess(res, "execute");
    return parseExecuteOutput<T>(res.stdout);
  }

  async handoff(
    tab: string,
    message: string,
    timeoutSeconds: number,
  ): Promise<{ outcome: string }> {
    const res = await this.invoke(
      ["handoff", message, "--tab", tab, "--timeoutSeconds", String(timeoutSeconds)],
      { timeoutMs: timeoutSeconds * 1000 + 5000 },
    );
    const parsed = extractFirstJson(res.stdout);
    if (!parsed.found || !isRecord(parsed.value) || typeof parsed.value.outcome !== "string") {
      if (res.code !== 0) throw commandFailure(res, "handoff");
      throw new BrowseError(
        "invalid_output",
        `browse handoff returned invalid JSON: ${sanitizePreview(res.stdout)}`,
      );
    }
    if (res.code !== 0 && res.code !== 1) throw commandFailure(res, "handoff");
    return { outcome: parsed.value.outcome };
  }

  async ensureTab(
    o: { tabId: string; homeUrl: string },
    timeoutMs?: number,
  ): Promise<{ tab: string; created: boolean }> {
    const hasDeadline = timeoutMs !== undefined && Number.isFinite(timeoutMs);
    const deadline = hasDeadline ? Date.now() + Math.max(0, Math.floor(timeoutMs)) : undefined;
    const remaining = (fallback: number): number => {
      if (deadline === undefined) return fallback;
      const left = deadline - Date.now();
      if (left <= 0) throw new BrowseError("timeout", "Timed out before opening the tab");
      return Math.min(fallback, left);
    };
    const existing = (await this.tabs(remaining(30000))).find((tab) => tab.id === o.tabId);
    if (existing) return { tab: existing.tab, created: false };
    const opened = await this.openTab({ id: o.tabId, url: o.homeUrl }, remaining(45000));
    return { tab: opened.tab, created: true };
  }
}
