import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BrowseClient, BrowseError } from "../src/browse.js";

const fakeBrowse = fileURLToPath(new URL("./fake-browse.mjs", import.meta.url));

interface SetupResult {
  dir: string;
  stateFile: string;
  client: BrowseClient;
  cleanup: () => Promise<void>;
}

async function setup(state: Record<string, unknown>, extraEnv: NodeJS.ProcessEnv = {}): Promise<SetupResult> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "polymind-browse-"));
  const stateFile = path.join(dir, "state.json");
  await fs.writeFile(stateFile, JSON.stringify(state, null, 2), "utf8");
  const env = {
    ...process.env,
    POLYMIND_BROWSE_BIN: fakeBrowse,
    FAKE_BROWSE_STATE: stateFile,
    ...extraEnv,
  };
  const client = new BrowseClient({ env });
  return {
    dir,
    stateFile,
    client,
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

test("status parses connected state and nextStep", async () => {
  const ctx = await setup({ status: { connected: false, nextStep: "pair me" } });
  try {
    const status = await ctx.client.status();
    assert.equal(status.connected, false);
    assert.equal(status.nextStep, "pair me");
    assert.deepEqual(status.raw, { connected: false, nextStep: "pair me" });
  } finally {
    await ctx.cleanup();
  }
});

test("execute parses JSON after the tab prefix and trailing page text", async () => {
  const ctx = await setup({
    tabs: [{ tab: "42", id: "polymind-claude", url: "https://claude.ai/new" }],
    responses: {
      POLYMIND_PROBE: [
        {
          raw: true,
          stdout:
            'tab: 42\n\n{"state":"ready","url":"https://claude.ai/new"}\nPage: moved from A to B\n',
        },
      ],
      POLYMIND_SEND: [
        {
          raw: true,
          stdout: 'tab: 42\n\n{"sent":true,"url":"https://claude.ai/chat/c1"}\nPage: moved from A to B\n',
        },
      ],
    },
  });
  try {
    const probe = await ctx.client.execute<{ state: string; url: string }>(
      "42",
      "/* POLYMIND_PROBE */\nreturn {};",
      5000,
    );
    assert.deepEqual(probe, { state: "ready", url: "https://claude.ai/new" });

    const send = await ctx.client.execute<{ sent: boolean; url: string }>(
      "42",
      "/* POLYMIND_SEND */\nreturn {};",
      5000,
    );
    assert.deepEqual(send, { sent: true, url: "https://claude.ai/chat/c1" });

    const calls = await readCalls(ctx.dir);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].marker, "POLYMIND_PROBE");
    assert.equal(calls[1].marker, "POLYMIND_SEND");
    assert.equal(calls[1].stdin, "/* POLYMIND_SEND */\nreturn {};");
    assert.ok(Array.isArray(calls[1].args));
    assert.deepEqual((calls[1].args as string[]).slice(0, 4), [
      "execute",
      "--file",
      "-",
      "--tab",
    ]);
  } finally {
    await ctx.cleanup();
  }
});

test("non-zero exit with an Error line throws command_failed with the message", async () => {
  const ctx = await setup({
    tabs: [{ tab: "42", id: "polymind-claude", url: "https://claude.ai/new" }],
    responses: {
      POLYMIND_PROBE: [{ exitCode: 1, stderr: "Error: boom\n" }],
    },
  });
  try {
    await assert.rejects(
      ctx.client.execute("42", "/* POLYMIND_PROBE */", 1000),
      (err: unknown) =>
        err instanceof BrowseError &&
        err.code === "command_failed" &&
        err.message.includes("boom"),
    );
    const calls = await readCalls(ctx.dir);
    assert.equal(calls.length, 1);
  } finally {
    await ctx.cleanup();
  }
});

test("execute timeout throws BrowseError code timeout without retrying", async () => {
  const ctx = await setup({
    tabs: [{ tab: "42", id: "polymind-claude", url: "https://claude.ai/new" }],
    responses: {
      POLYMIND_PROBE: [{ delayMs: 8000 }],
    },
  });
  try {
    const started = Date.now();
    await assert.rejects(
      ctx.client.execute("42", "/* POLYMIND_PROBE */", 1000),
      (err: unknown) => err instanceof BrowseError && err.code === "timeout",
    );
    assert.ok(Date.now() - started < 5000);
    let calls = await readCalls(ctx.dir);
    for (let i = 0; i < 20 && calls.length === 0; i++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      calls = await readCalls(ctx.dir);
    }
    assert.equal(calls.length, 1);
  } finally {
    await ctx.cleanup();
  }
});

test("status, tabs, openTab, and navigate honor explicit timeouts", async () => {
  const cases: Array<{
    name: string;
    state: Record<string, unknown>;
    run: (client: BrowseClient) => Promise<unknown>;
  }> = [
    {
      name: "status",
      state: { delays: { status: 8000 }, status: { connected: true, nextStep: null } },
      run: (client) => client.status(200),
    },
    {
      name: "tabs",
      state: { delays: { tabs: 8000 } },
      run: (client) => client.tabs(200),
    },
    {
      name: "openTab",
      state: { delays: { "tabs.new": 8000 } },
      run: (client) => client.openTab({ id: "polymind-x", url: "https://example.test/" }, 200),
    },
    {
      name: "navigate",
      state: {
        delays: { navigate: 8000 },
        tabs: [{ tab: "55", id: "polymind-claude", url: "https://claude.ai/chat/old" }],
      },
      run: (client) => client.navigate("55", "https://claude.ai/new", 200),
    },
  ];
  for (const tc of cases) {
    const ctx = await setup(tc.state);
    try {
      const started = Date.now();
      await assert.rejects(
        tc.run(ctx.client),
        (err: unknown) => err instanceof BrowseError && err.code === "timeout",
      );
      assert.ok(Date.now() - started < 4000, `${tc.name} should stop near its timeout`);
    } finally {
      await ctx.cleanup();
    }
  }
});

test("tabs returns listed tabs and ensureTab reuses an existing id without opening", async () => {
  const ctx = await setup({
    tabs: [
      { tab: "101", id: "polymind-claude", url: "https://claude.ai/new", title: "Claude" },
      { tab: "102", id: "other-tab", url: "https://example.com", title: "Other" },
    ],
  });
  try {
    const tabs = await ctx.client.tabs();
    assert.equal(tabs.length, 2);
    assert.equal(tabs[0].tab, "101");
    assert.equal(tabs[0].id, "polymind-claude");
    assert.equal(tabs[0].url, "https://claude.ai/new");

    const ensured = await ctx.client.ensureTab({
      tabId: "polymind-claude",
      homeUrl: "https://claude.ai/new",
    });
    assert.deepEqual(ensured, { tab: "101", created: false });

    const calls = await readCalls(ctx.dir);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].kind, "tabs");
    assert.equal(calls[1].kind, "tabs");
    assert.equal(calls.some((call) => call.kind === "tabs.new"), false);
  } finally {
    await ctx.cleanup();
  }
});

test("ensureTab creates a missing tab with keepOpen and the polymind group", async () => {
  const ctx = await setup({ tabs: [] });
  try {
    const ensured = await ctx.client.ensureTab({
      tabId: "polymind-chatgpt",
      homeUrl: "https://chatgpt.com/",
    });
    assert.equal(ensured.created, true);
    assert.equal(typeof ensured.tab, "string");

    const calls = await readCalls(ctx.dir);
    const newCall = calls.find((call) => call.kind === "tabs.new");
    assert.ok(newCall);
    assert.deepEqual(newCall.args, [
      "tabs",
      "--action",
      "new",
      "--id",
      "polymind-chatgpt",
      "--url",
      "https://chatgpt.com/",
      "--keepOpen",
      "--group",
      "polymind",
    ]);

    const state = JSON.parse(await fs.readFile(ctx.stateFile, "utf8")) as {
      tabs: Array<Record<string, unknown>>;
    };
    assert.equal(state.tabs.length, 1);
    assert.equal(state.tabs[0].id, "polymind-chatgpt");
    assert.equal(state.tabs[0].url, "https://chatgpt.com/");
  } finally {
    await ctx.cleanup();
  }
});

test("navigate updates the fake tab url and passes settle", async () => {
  const ctx = await setup({
    tabs: [{ tab: "55", id: "polymind-claude", url: "https://claude.ai/chat/old" }],
  });
  try {
    await ctx.client.navigate("55", "https://claude.ai/new");
    const tabs = await ctx.client.tabs();
    assert.equal(tabs[0].url, "https://claude.ai/new");
    const calls = await readCalls(ctx.dir);
    const nav = calls.find((call) => call.kind === "navigate");
    assert.ok(nav);
    assert.deepEqual(nav.args, [
      "navigate",
      "https://claude.ai/new",
      "--tab",
      "55",
      "--waitUntil",
      "settle",
    ]);
  } finally {
    await ctx.cleanup();
  }
});

test("handoff parses outcome timeout from exit code 1 and passes message and timeout", async () => {
  const ctx = await setup({ handoffs: [{ outcome: "timeout" }] });
  try {
    const result = await ctx.client.handoff(
      "42",
      "Sign in to Claude in this tab, then click Continue.",
      90,
    );
    assert.deepEqual(result, { outcome: "timeout" });
    const calls = await readCalls(ctx.dir);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].kind, "handoff");
    assert.equal(calls[0].message, "Sign in to Claude in this tab, then click Continue.");
    assert.equal(calls[0].timeoutSeconds, 90);
    assert.deepEqual(calls[0].args, [
      "handoff",
      "Sign in to Claude in this tab, then click Continue.",
      "--tab",
      "42",
      "--timeoutSeconds",
      "90",
    ]);
  } finally {
    await ctx.cleanup();
  }
});

test("closeTab closes a tab by id", async () => {
  const ctx = await setup({
    tabs: [{ tab: "55", id: "polymind-read-claude", url: "https://claude.ai/chat/c1" }],
  });
  try {
    await ctx.client.closeTab("55");
    assert.equal((await ctx.client.tabs()).length, 0);
    const calls = await readCalls(ctx.dir);
    const close = calls.find((call) => call.kind === "tabs.close");
    assert.ok(close);
    assert.deepEqual(close.args, ["tabs", "--action", "close", "--tab", "55"]);
  } finally {
    await ctx.cleanup();
  }
});

test("missing browse binary throws BrowseError code not_found", async () => {
  const client = new BrowseClient({
    env: { PATH: "", Path: "", path: "" },
    platform: process.platform,
  });
  await assert.rejects(
    client.status(),
    (err: unknown) => err instanceof BrowseError && err.code === "not_found",
  );
});
