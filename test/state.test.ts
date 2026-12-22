import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  ensureStateLayout,
  lockFilePath,
  readState,
  resolveStateDir,
  stateFilePath,
  writeState,
  type ChatbotState,
} from "../src/state.js";

async function tempDir(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), "polymind-state-"));
}

test("resolveStateDir prefers POLYMIND_STATE_DIR", () => {
  assert.equal(
    resolveStateDir({
      env: { POLYMIND_STATE_DIR: "/custom/state" },
      platform: "linux",
      homedir: "/home/alice",
    }),
    "/custom/state",
  );
});

test("resolveStateDir uses LOCALAPPDATA on Windows and falls back to APPDATA", () => {
  assert.equal(
    resolveStateDir({
      env: { LOCALAPPDATA: "C:\\profiles\\alice\\AppData\\Local" },
      platform: "win32",
      homedir: "C:\\profiles\\alice",
    }),
    "C:\\profiles\\alice\\AppData\\Local\\PolyMind",
  );
  assert.equal(
    resolveStateDir({
      env: { APPDATA: "C:\\profiles\\alice\\AppData\\Roaming" },
      platform: "win32",
      homedir: "C:\\profiles\\alice",
    }),
    "C:\\profiles\\alice\\AppData\\Roaming\\PolyMind",
  );
});

test("resolveStateDir uses Application Support on macOS", () => {
  assert.equal(
    resolveStateDir({
      env: {},
      platform: "darwin",
      homedir: "/Users/alice",
    }),
    "/Users/alice/Library/Application Support/PolyMind",
  );
});

test("resolveStateDir uses XDG_STATE_HOME on Linux with a dot-dir fallback", () => {
  assert.equal(
    resolveStateDir({
      env: { XDG_STATE_HOME: "/var/lib/alice-state" },
      platform: "linux",
      homedir: "/home/alice",
    }),
    "/var/lib/alice-state/polymind",
  );
  assert.equal(
    resolveStateDir({ env: {}, platform: "linux", homedir: "/home/alice" }),
    "/home/alice/.local/state/polymind",
  );
});

test("ensureStateLayout creates state and locks directories", async () => {
  const dir = await tempDir();
  try {
    await ensureStateLayout(dir);
    assert.equal((await fs.stat(path.join(dir, "state"))).isDirectory(), true);
    assert.equal((await fs.stat(path.join(dir, "locks"))).isDirectory(), true);
    assert.equal(stateFilePath(dir, "claude"), path.join(dir, "state", "claude.json"));
    assert.equal(lockFilePath(dir, "gemini"), path.join(dir, "locks", "gemini.lock"));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("writeState and readState round-trip, including a null thread_url", async () => {
  const dir = await tempDir();
  try {
    const state: ChatbotState = {
      version: 1,
      project_key: "opencode:proj_1",
      project_label: "D:\\work\\a",
      thread_url: null,
      updated_at: "2026-12-22T00:00:00.000Z",
    };
    await writeState(dir, "claude", state);
    assert.deepEqual(await readState(dir, "claude"), state);

    const saved: ChatbotState = {
      ...state,
      thread_url: "https://claude.ai/chat/abc",
      updated_at: "2026-12-22T00:01:00.000Z",
    };
    await writeState(dir, "claude", saved);
    assert.deepEqual(await readState(dir, "claude"), saved);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("readState returns null when missing or corrupt", async () => {
  const dir = await tempDir();
  try {
    assert.equal(await readState(dir, "chatgpt"), null);
    await ensureStateLayout(dir);
    await fs.writeFile(stateFilePath(dir, "chatgpt"), "{not valid json", "utf8");
    assert.equal(await readState(dir, "chatgpt"), null);
    await fs.writeFile(stateFilePath(dir, "chatgpt"), JSON.stringify({ version: 2 }), "utf8");
    assert.equal(await readState(dir, "chatgpt"), null);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
