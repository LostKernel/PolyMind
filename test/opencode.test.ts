import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { clearProjectCache, resolveProjectIdentity } from "../src/opencode.js";

const fakeOpencode = fileURLToPath(new URL("./fake-opencode.mjs", import.meta.url));

interface FakeSession {
  exitCode?: number;
  stdout?: string | Record<string, unknown>;
  stderr?: string;
  delayMs?: number;
}

interface SetupResult {
  dir: string;
  env: NodeJS.ProcessEnv;
  cleanup: () => Promise<void>;
}

async function setup(sessions: Record<string, FakeSession> = {}): Promise<SetupResult> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "polymind-opencode-"));
  const stateFile = path.join(dir, "state.json");
  await fs.writeFile(stateFile, JSON.stringify({ sessions }, null, 2), "utf8");
  return {
    dir,
    env: {
      POLYMIND_OPENCODE_BIN: fakeOpencode,
      FAKE_OPENCODE_STATE: stateFile,
    },
    cleanup: () => fs.rm(dir, { recursive: true, force: true }),
  };
}

async function readCalls(dir: string): Promise<Array<Record<string, unknown>>> {
  try {
    const raw = await fs.readFile(path.join(dir, "calls.jsonl"), "utf8");
    return raw
      .split(/\r?\n/)
      .filter((line) => line.trim().length > 0)
      .map((line) => JSON.parse(line) as Record<string, unknown>);
  } catch {
    return [];
  }
}

test("explicit project argument wins without invoking opencode", async () => {
  clearProjectCache();
  const ctx = await setup({
    ses_ok: {
      exitCode: 0,
      stdout: JSON.stringify({ data: { projectID: "proj_1" } }),
    },
  });
  try {
    const identity = await resolveProjectIdentity({
      projectArg: "  my project  ",
      sessionID: "ses_ok",
      env: ctx.env,
      platform: process.platform,
    });
    assert.deepEqual(identity, {
      key: "explicit:my project",
      label: "my project",
      source: "argument",
    });
    assert.equal((await readCalls(ctx.dir)).length, 0);
  } finally {
    await ctx.cleanup();
  }
});

test("session metadata with projectID uses opencode key and directory label", async () => {
  clearProjectCache();
  const ctx = await setup({
    ses_ok: {
      exitCode: 0,
      stdout: JSON.stringify({
        data: { projectID: "proj_1", location: { directory: "D:\\work\\a" } },
      }),
    },
  });
  try {
    const identity = await resolveProjectIdentity({
      sessionID: "ses_ok",
      env: ctx.env,
      platform: process.platform,
    });
    assert.deepEqual(identity, {
      key: "opencode:proj_1",
      label: "D:\\work\\a",
      source: "opencode",
    });
    const calls = await readCalls(ctx.dir);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].args, ["api", "get", "/api/session/ses_ok"]);
  } finally {
    await ctx.cleanup();
  }
});

test("session metadata without projectID falls back to a normalized directory key", async () => {
  clearProjectCache();
  const ctx = await setup({
    ses_posix: {
      exitCode: 0,
      stdout: JSON.stringify({
        data: { location: { directory: "/home/alice/work/../app/" } },
      }),
    },
    ses_windows: {
      exitCode: 0,
      stdout: JSON.stringify({
        data: { location: { directory: "D:\\Work\\App\\" } },
      }),
    },
  });
  try {
    const posix = await resolveProjectIdentity({
      sessionID: "ses_posix",
      env: ctx.env,
      platform: process.platform,
    });
    assert.deepEqual(posix, {
      key: "dir:/home/alice/app",
      label: "/home/alice/work/../app/",
      source: "opencode",
    });

    const windows = await resolveProjectIdentity({
      sessionID: "ses_windows",
      env: ctx.env,
      platform: process.platform,
    });
    assert.deepEqual(windows, {
      key: "dir:d:/work/app",
      label: "D:\\Work\\App\\",
      source: "opencode",
    });
  } finally {
    await ctx.cleanup();
  }
});

test("failed session lookup falls back to a conservative session key", async () => {
  clearProjectCache();
  const ctx = await setup({
    ses_bad: { exitCode: 1, stderr: "Error: session not found\n" },
  });
  try {
    const identity = await resolveProjectIdentity({
      sessionID: "ses_bad",
      env: ctx.env,
      platform: process.platform,
    });
    assert.deepEqual(identity, {
      key: "session:ses_bad",
      label: "ses_bad",
      source: "session",
    });
    assert.equal((await readCalls(ctx.dir)).length, 1);
  } finally {
    await ctx.cleanup();
  }
});

test("session lookups are cached until cleared, and expire after the TTL", async () => {
  clearProjectCache();
  const ctx = await setup({
    ses_cache: {
      exitCode: 0,
      stdout: JSON.stringify({
        data: { projectID: "proj_cache", location: { directory: "/work/cache" } },
      }),
    },
  });
  try {
    let clock = 5000;
    const opts = {
      sessionID: "ses_cache",
      env: ctx.env,
      platform: process.platform,
      cacheTtlMs: 30000,
      now: () => clock,
    };
    const first = await resolveProjectIdentity(opts);
    const second = await resolveProjectIdentity(opts);
    assert.deepEqual(second, first);
    assert.equal((await readCalls(ctx.dir)).length, 1);

    clearProjectCache();
    await resolveProjectIdentity(opts);
    assert.equal((await readCalls(ctx.dir)).length, 2);

    clock = 5000 + 30001;
    await resolveProjectIdentity(opts);
    assert.equal((await readCalls(ctx.dir)).length, 3);
  } finally {
    await ctx.cleanup();
  }
});

test("POLYMIND_PROJECT and default are used when there is no session", async () => {
  clearProjectCache();
  const ctx = await setup({});
  try {
    const fromEnv = await resolveProjectIdentity({
      env: { ...ctx.env, POLYMIND_PROJECT: "  alpha  " },
      platform: process.platform,
    });
    assert.deepEqual(fromEnv, { key: "env:alpha", label: "alpha", source: "env" });

    const fallback = await resolveProjectIdentity({
      env: ctx.env,
      platform: process.platform,
    });
    assert.deepEqual(fallback, { key: "default", label: "default", source: "default" });
    assert.equal((await readCalls(ctx.dir)).length, 0);
  } finally {
    await ctx.cleanup();
  }
});
