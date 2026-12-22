import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  KeyedMutex,
  LockTimeoutError,
  acquireFileLock,
  withChatbotLock,
} from "../src/locks.js";
import { ensureStateLayout, lockFilePath } from "../src/state.js";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function tempDir(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), "polymind-lock-"));
}

test("KeyedMutex serializes the same key in FIFO order", async () => {
  const mutex = new KeyedMutex();
  const order: string[] = [];
  let releaseFirst!: () => void;
  const gate = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });
  const first = mutex.runExclusive("claude", async () => {
    order.push("a-start");
    await gate;
    order.push("a-end");
  });
  const second = mutex.runExclusive("claude", async () => {
    order.push("b-start");
    order.push("b-end");
  });
  await sleep(20);
  assert.deepEqual(order, ["a-start"]);
  releaseFirst();
  await Promise.all([first, second]);
  assert.deepEqual(order, ["a-start", "a-end", "b-start", "b-end"]);
});

test("KeyedMutex runs different keys concurrently", async () => {
  const mutex = new KeyedMutex();
  let started = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const task = async (label: string) => {
    started++;
    await gate;
    return label;
  };
  const p1 = mutex.runExclusive("claude", () => task("claude"));
  const p2 = mutex.runExclusive("gemini", () => task("gemini"));
  await sleep(20);
  assert.equal(started, 2);
  release();
  assert.deepEqual(await Promise.all([p1, p2]), ["claude", "gemini"]);
});

test("KeyedMutex throws LockTimeoutError when the wait exceeds timeoutMs", async () => {
  const mutex = new KeyedMutex();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const holder = mutex.runExclusive("chatgpt", async () => {
    await gate;
  });
  await assert.rejects(
    mutex.runExclusive("chatgpt", async () => "never", 20),
    (err: unknown) => err instanceof LockTimeoutError,
  );
  release();
  await holder;
});

test("acquireFileLock waits for release and then succeeds", async () => {
  const dir = await tempDir();
  const lockDir = path.join(dir, "locks");
  try {
    const release1 = await acquireFileLock(lockDir, "claude", { timeoutMs: 1000, pollMs: 5 });
    let acquired = false;
    const p2 = acquireFileLock(lockDir, "claude", { timeoutMs: 1000, pollMs: 5 }).then((release) => {
      acquired = true;
      return release;
    });
    await sleep(30);
    assert.equal(acquired, false);
    await release1();
    const release2 = await p2;
    assert.equal(acquired, true);
    const content = JSON.parse(await fs.readFile(path.join(lockDir, "claude.lock"), "utf8"));
    assert.equal(typeof content.pid, "number");
    assert.equal(typeof content.token, "string");
    await release2();
    await assert.rejects(fs.access(path.join(lockDir, "claude.lock")));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("acquireFileLock reclaims a lock owned by a dead PID", async () => {
  const dir = await tempDir();
  const lockDir = path.join(dir, "locks");
  try {
    await fs.mkdir(lockDir, { recursive: true });
    const lockPath = path.join(lockDir, "claude.lock");
    await fs.writeFile(
      lockPath,
      JSON.stringify({ pid: 424242, token: "dead-token", created_at: new Date().toISOString() }),
    );
    const release = await acquireFileLock(lockDir, "claude", {
      timeoutMs: 500,
      pollMs: 5,
      isPidAlive: () => false,
    });
    const content = JSON.parse(await fs.readFile(lockPath, "utf8"));
    assert.notEqual(content.token, "dead-token");
    await release();
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("acquireFileLock reclaims a stale lock even when its PID is alive", async () => {
  const dir = await tempDir();
  const lockDir = path.join(dir, "locks");
  try {
    await fs.mkdir(lockDir, { recursive: true });
    const lockPath = path.join(lockDir, "chatgpt.lock");
    const nowMs = 1_800_000_000_000;
    const staleMs = 15 * 60 * 1000;
    await fs.writeFile(
      lockPath,
      JSON.stringify({
        pid: 1234,
        token: "stale-token",
        created_at: new Date(nowMs - staleMs - 1000).toISOString(),
      }),
    );
    const release = await acquireFileLock(lockDir, "chatgpt", {
      timeoutMs: 500,
      pollMs: 5,
      now: () => nowMs,
      isPidAlive: () => true,
    });
    const content = JSON.parse(await fs.readFile(lockPath, "utf8"));
    assert.notEqual(content.token, "stale-token");
    await release();
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("concurrent reclaimers of a stale lock never hold it at the same time", async () => {
  const dir = await tempDir();
  const lockDir = path.join(dir, "locks");
  try {
    await fs.mkdir(lockDir, { recursive: true });
    const lockPath = path.join(lockDir, "claude.lock");
    await fs.writeFile(
      lockPath,
      JSON.stringify({ pid: 424242, token: "dead-token", created_at: new Date().toISOString() }),
    );
    let active = 0;
    let maxActive = 0;
    let acquired = 0;
    const acquirers = Array.from({ length: 6 }, async () => {
      const release = await acquireFileLock(lockDir, "claude", {
        timeoutMs: 5000,
        pollMs: 1,
        isPidAlive: (pid) => pid === process.pid,
      });
      acquired++;
      active++;
      maxActive = Math.max(maxActive, active);
      await sleep(15);
      active--;
      await release();
    });
    await Promise.all(acquirers);
    assert.equal(acquired, 6);
    assert.equal(maxActive, 1);
    const files = await fs.readdir(lockDir);
    assert.deepEqual(files, []);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("releasing with a mismatched token leaves the lock file in place", async () => {
  const dir = await tempDir();
  const lockDir = path.join(dir, "locks");
  try {
    const release = await acquireFileLock(lockDir, "gemini", { timeoutMs: 100 });
    const lockPath = path.join(lockDir, "gemini.lock");
    const content = JSON.parse(await fs.readFile(lockPath, "utf8"));
    content.token = "someone-else";
    await fs.writeFile(lockPath, JSON.stringify(content));
    await release();
    const after = JSON.parse(await fs.readFile(lockPath, "utf8"));
    assert.equal(after.token, "someone-else");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("withChatbotLock times out while another holder is active", async () => {
  const dir = await tempDir();
  try {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const holder = withChatbotLock(dir, "claude", 1000, async () => {
      await gate;
    });
    await sleep(20);
    await assert.rejects(
      withChatbotLock(dir, "claude", 30, async () => "never"),
      (err: unknown) => err instanceof LockTimeoutError,
    );
    release();
    await holder;
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("withChatbotLock respects an existing live lock file", async () => {
  const dir = await tempDir();
  try {
    await ensureStateLayout(dir);
    await fs.writeFile(
      lockFilePath(dir, "gemini"),
      JSON.stringify({ pid: process.pid, token: "other-process", created_at: new Date().toISOString() }),
    );
    await assert.rejects(
      withChatbotLock(dir, "gemini", 40, async () => "never"),
      (err: unknown) => err instanceof LockTimeoutError,
    );
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
