import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { ChatbotId } from "./chatbots.js";
import { lockFilePath } from "./state.js";

export class LockTimeoutError extends Error {
  constructor(message = "Timed out waiting for lock") {
    super(message);
    this.name = "LockTimeoutError";
  }
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function waitWithTimeout(
  promise: Promise<void>,
  timeoutMs: number | undefined,
  key: string,
): Promise<void> {
  if (timeoutMs === undefined) return promise;
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new LockTimeoutError(`Timed out waiting for in-process lock: ${key}`));
    }, Math.max(0, timeoutMs));
    timer.unref?.();
    promise.then(
      () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve();
      },
      (err: unknown) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export class KeyedMutex {
  private readonly tails = new Map<string, Promise<void>>();

  async runExclusive<T>(
    key: string,
    fn: () => Promise<T> | T,
    timeoutMs?: number,
  ): Promise<T> {
    const prev = this.tails.get(key);
    if (prev && timeoutMs !== undefined && timeoutMs <= 0) {
      throw new LockTimeoutError(`Timed out waiting for in-process lock: ${key}`);
    }

    let releaseCurrent!: () => void;
    const current = new Promise<void>((resolve) => {
      releaseCurrent = resolve;
    });
    const tail = prev ? prev.then(() => current) : current;
    this.tails.set(key, tail);
    void tail.then(() => {
      if (this.tails.get(key) === tail) this.tails.delete(key);
    });

    if (prev) {
      try {
        await waitWithTimeout(prev, timeoutMs, key);
      } catch (err) {
        releaseCurrent();
        throw err;
      }
    }

    try {
      return await fn();
    } finally {
      releaseCurrent();
    }
  }
}

interface LockRecord {
  pid: number;
  token: string;
  created_at: string;
}

interface ExistingLock {
  raw: string;
  stale: boolean;
}

function defaultIsPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

function parseLockRecord(raw: string): LockRecord | null {
  try {
    const parsed = JSON.parse(raw) as Partial<LockRecord>;
    if (
      typeof parsed.pid === "number" &&
      typeof parsed.token === "string" &&
      typeof parsed.created_at === "string"
    ) {
      return { pid: parsed.pid, token: parsed.token, created_at: parsed.created_at };
    }
  } catch {
    // Fall through to malformed result.
  }
  return null;
}

async function readExistingLock(
  lockPath: string,
  nowMs: number,
  staleMs: number,
  isPidAlive: (pid: number) => boolean,
): Promise<ExistingLock | null> {
  try {
    const raw = await fs.readFile(lockPath, "utf8");
    const record = parseLockRecord(raw);
    if (record) {
      const createdAt = Date.parse(record.created_at);
      const expired =
        !Number.isFinite(createdAt) || nowMs - createdAt > staleMs;
      const stale = expired || !isPidAlive(record.pid);
      return { raw, stale };
    }
    const stat = await fs.stat(lockPath);
    return { raw, stale: nowMs - stat.mtimeMs > staleMs };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    return null;
  }
}

async function tryReclaim(lockPath: string, expectedRaw: string): Promise<boolean> {
  try {
    const raw = await fs.readFile(lockPath, "utf8");
    if (raw !== expectedRaw) return false;
    await fs.unlink(lockPath);
    return true;
  } catch {
    return false;
  }
}

export interface AcquireFileLockOptions {
  timeoutMs: number;
  staleMs?: number;
  now?: () => number;
  isPidAlive?: (pid: number) => boolean;
  pollMs?: number;
}

export async function acquireFileLock(
  lockDir: string,
  chatbot: ChatbotId,
  opts: AcquireFileLockOptions,
): Promise<() => Promise<void>> {
  const now = opts.now ?? Date.now;
  const staleMs = opts.staleMs ?? 15 * 60 * 1000;
  const pollMs = opts.pollMs ?? 50;
  const isPidAlive = opts.isPidAlive ?? defaultIsPidAlive;
  const lockPath = path.join(lockDir, `${chatbot}.lock`);
  const token = crypto.randomUUID();
  const deadline = now() + Math.max(0, opts.timeoutMs);
  const payload = JSON.stringify({
    pid: process.pid,
    token,
    created_at: new Date(now()).toISOString(),
  });

  await fs.mkdir(lockDir, { recursive: true, mode: 0o700 });

  for (;;) {
    try {
      const handle = await fs.open(lockPath, "wx", 0o600);
      try {
        await handle.writeFile(payload, "utf8");
      } catch (err) {
        await handle.close().catch(() => {});
        await fs.unlink(lockPath).catch(() => {});
        throw err;
      }
      await handle.close();
      let released = false;
      return async () => {
        if (released) return;
        released = true;
        try {
          const raw = await fs.readFile(lockPath, "utf8");
          const record = parseLockRecord(raw);
          if (!record || record.token !== token) return;
          await fs.unlink(lockPath);
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
        }
      };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
    }

    const existing = await readExistingLock(lockPath, now(), staleMs, isPidAlive);
    if (existing?.stale && (await tryReclaim(lockPath, existing.raw))) {
      continue;
    }

    const remaining = deadline - now();
    if (remaining <= 0) {
      throw new LockTimeoutError(`Timed out waiting for lock: ${chatbot}`);
    }
    await sleep(Math.min(pollMs, remaining));
  }
}

const processMutex = new KeyedMutex();

export async function withChatbotLock<T>(
  stateDir: string,
  chatbot: ChatbotId,
  timeoutMs: number,
  fn: () => Promise<T>,
): Promise<T> {
  const deadline = Date.now() + Math.max(0, timeoutMs);
  const key = `${path.resolve(stateDir)}::${chatbot}`;
  return processMutex.runExclusive(
    key,
    async () => {
      const remaining = Math.max(0, deadline - Date.now());
      const release = await acquireFileLock(path.join(stateDir, "locks"), chatbot, {
        timeoutMs: remaining,
      });
      try {
        return await fn();
      } finally {
        await release();
      }
    },
    timeoutMs,
  );
}

export { lockFilePath };
