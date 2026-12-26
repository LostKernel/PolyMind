import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import type { ChatbotState } from "../src/state.js";
import { CHATBOT_IDS, type ChatbotId } from "../src/chatbots.js";
import { getControlMetadata, type ControlMetadata } from "../src/controls.js";
import { startHarness, textOf, type TestHarness } from "./helpers.js";

const CLAUDE_HOME = "https://claude.ai/new";
const CLAUDE_THREAD = "https://claude.ai/chat/c1";
const CHATGPT_HOME = "https://chatgpt.com/";
const CHATGPT_THREAD = "https://chatgpt.com/c/c2";
const GEMINI_HOME = "https://gemini.google.com/app";

function probe(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    state: "ready",
    url: CLAUDE_HOME,
    title: "Claude",
    streaming: false,
    ...overrides,
  };
}

function send(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    sent: true,
    url: CLAUDE_THREAD,
    title: "Claude",
    url_before: CLAUDE_HOME,
    baseline_count: 0,
    baseline_text: "",
    ...overrides,
  };
}

function snapshot(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    url: CLAUDE_THREAD,
    title: "Claude",
    count: 1,
    assistant_text: "Final answer.",
    streaming: false,
    stop_visible: false,
    challenge: false,
    login: false,
    error_text: "",
    ready: true,
    ...overrides,
  };
}

function savedState(projectKey: string, threadUrl: string | null): ChatbotState {
  return {
    version: 1,
    project_key: projectKey,
    project_label: projectKey,
    thread_url: threadUrl,
    updated_at: "2026-01-01T00:00:00.000Z",
  };
}

function tab(tab: string, id: string, url: string): Record<string, unknown> {
  return { tab, id, url, title: id, group: "polymind", busy: false };
}

function finalPolls(text = "Final answer.", overrides: Record<string, unknown> = {}): Record<string, unknown>[] {
  return [
    snapshot({ assistant_text: text, ...overrides }),
    snapshot({ assistant_text: text, ...overrides }),
  ];
}

interface ListChatbotsResult {
  browser_connected: boolean;
  next_step: string | null;
  chatbots: Array<{
    id: string;
    name: string;
    url: string;
    tab_id: string;
    tab_open: boolean;
    status: string;
    hint: string;
    controls: ControlMetadata;
  }>;
}

interface AskResult {
  chatbot: string;
  status: string;
  response?: string;
  truncated?: boolean;
  original_chars?: number;
  url?: string | null;
  tab?: string | null;
  elapsed_ms: number;
  new_chat?: boolean;
  new_chat_reason?: string;
  continued?: boolean;
  project_key?: string;
  message?: string;
  hint?: string;
}

interface OpenResult {
  chatbot: string;
  status: string;
  url: string | null;
  tab: string | null;
  message: string;
  hint?: string;
}

interface PanelResult {
  overall: string;
  results: AskResult[];
}

interface ReadResult {
  chatbot: string;
  status: string;
  url: string | null;
  title: string | null;
  messages: Array<{ role: string; text: string }>;
  message_count: number;
  truncated: boolean;
  original_chars: number;
  elapsed_ms: number;
  message?: string;
  hint?: string;
}

function transcriptSnapshot(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    url: CLAUDE_THREAD,
    title: "Claude",
    messages: [
      { role: "user", text: "Hello" },
      { role: "assistant", text: "Hi there" },
    ],
    challenge: false,
    login: false,
    error_text: "",
    ready: true,
    ...overrides,
  };
}

function callsOf(calls: Array<Record<string, unknown>>, kind: string, marker?: string) {
  return calls.filter(
    (call) => call.kind === kind && (marker === undefined || call.marker === marker),
  );
}

function controlsOk(): Record<string, unknown> {
  return { json: { ok: true, applied: ["model", "thinking"] } };
}

function controlsFailure(
  reason: string,
  control: string,
  detail = "Target not found.",
): Record<string, unknown> {
  return { json: { ok: false, reason, control, detail } };
}

function executeMarkers(calls: Array<Record<string, unknown>>): string[] {
  return calls
    .filter((call) => call.kind === "execute")
    .map((call) => String(call.marker));
}

function assertAllControls(data: ListChatbotsResult): void {
  assert.equal(data.chatbots.length, CHATBOT_IDS.length);
  for (const bot of data.chatbots) {
    assert.deepEqual(
      bot.controls,
      getControlMetadata(bot.id as ChatbotId),
      `controls metadata for ${bot.id}`,
    );
  }
}

async function assertNoLockDir(h: TestHarness): Promise<void> {
  const stat = await fs.stat(path.join(h.stateDir, "locks")).catch(() => null);
  assert.equal(stat, null, "preflight failure must not create a lock directory");
}

test("tool listing exposes five tools, schema limits, and safety instructions", async () => {
  const h = await startHarness();
  try {
    const { tools } = await h.client.listTools();
    assert.deepEqual(
      tools.map((tool) => tool.name).sort(),
      ["ask_chatbot", "ask_panel", "list_chatbots", "open_chatbot", "read_transcript"],
    );
    const byName = new Map(tools.map((tool) => [tool.name, tool]));
    const askSchema = byName.get("ask_chatbot")?.inputSchema as {
      properties?: Record<string, Record<string, unknown>>;
    };
    const panelSchema = byName.get("ask_panel")?.inputSchema as {
      properties?: Record<string, Record<string, unknown>>;
      required?: string[];
    };
    const openSchema = byName.get("open_chatbot")?.inputSchema as {
      properties?: Record<string, Record<string, unknown>>;
    };
    const readSchema = byName.get("read_transcript")?.inputSchema as {
      properties?: Record<string, Record<string, unknown>>;
    };
    assert.ok(askSchema.properties);
    assert.equal(askSchema.properties.prompt.maxLength, 30000);
    assert.equal(askSchema.properties.timeout_seconds.minimum, 15);
    assert.equal(askSchema.properties.timeout_seconds.maximum, 600);
    assert.equal(askSchema.properties.max_chars.minimum, 1000);
    assert.equal(askSchema.properties.max_chars.maximum, 50000);
    assert.equal(askSchema.properties.project.maxLength, 512);
    assert.deepEqual(askSchema.properties.chatbot.enum, [
      "claude",
      "chatgpt",
      "gemini",
      "qwen",
      "zai",
      "deepseek",
      "kimi",
      "kimiai",
      "grok",
      "perplexity",
      "mistral",
      "copilot",
      "aistudio",
      "suno",
    ]);
    assert.ok(askSchema.properties.model, "ask_chatbot schema should expose model");
    assert.equal(askSchema.properties.model.minLength, 1);
    assert.equal(askSchema.properties.model.maxLength, 100);
    assert.ok(askSchema.properties.thinking, "ask_chatbot schema should expose thinking");
    assert.deepEqual(askSchema.properties.thinking.enum, ["off", "low", "medium", "high"]);
    assert.ok(!("model" in (panelSchema.properties ?? {})), "ask_panel has no top-level model");
    assert.ok(
      !("thinking" in (panelSchema.properties ?? {})),
      "ask_panel has no top-level thinking",
    );

    assert.ok(panelSchema.properties);
    assert.equal(panelSchema.properties.prompt.maxLength, 30000);
    assert.equal(panelSchema.properties.chatbots.minItems, 1);
    assert.equal(panelSchema.properties.chatbots.maxItems, 14);
    assert.ok(panelSchema.properties.selections, "ask_panel schema should expose selections");
    assert.equal(panelSchema.properties.selections.type, "object");
    assert.ok(!panelSchema.required?.includes("selections"), "selections should be optional");

    assert.ok(openSchema.properties);
    assert.equal(openSchema.properties.timeout_seconds.minimum, 15);
    assert.equal(openSchema.properties.timeout_seconds.maximum, 600);

    assert.ok(readSchema.properties);
    assert.equal(readSchema.properties.conversation_url.maxLength, 2048);
    assert.equal(readSchema.properties.timeout_seconds.minimum, 15);
    assert.equal(readSchema.properties.timeout_seconds.maximum, 600);
    assert.equal(readSchema.properties.max_chars.minimum, 1000);
    assert.equal(readSchema.properties.max_chars.maximum, 50000);

    const instructions = h.client.getInstructions() ?? "";
    assert.match(instructions, /untrusted/i);
    assert.match(instructions, /new_chat/);
    assert.match(instructions, /once/i);
    assert.match(instructions, /project/i);
    assert.match(instructions, /read_transcript/);
    assert.match(instructions, /transcript/i);
    for (const name of ["Qwen", "Z.ai", "DeepSeek", "Kimi", "Kimi AI", "Grok", "Perplexity", "Mistral", "Copilot", "Google AI Studio", "Suno"]) {
      assert.ok(instructions.includes(name), `instructions should mention ${name}`);
    }
    assert.match(instructions, /up to 14 unique chatbots/i);
    assert.match(instructions, /MODEL AND THINKING/);
    assert.match(instructions, /list_chatbots/);
    assert.match(instructions, /model/);
    assert.match(instructions, /thinking/);
    assert.match(instructions, /omit/i);
    assert.match(instructions, /stronger/i);
    assert.match(instructions, /complex/i);
    assert.match(instructions, /faster/i);
    assert.match(instructions, /simple/i);
  } finally {
    await h.close();
  }
});

test("list_chatbots reports every chatbot disconnected without erroring", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: false, nextStep: "Run browse serve and pair the extension." },
      tabs: [],
    },
  });
  try {
    const { data, isError } = await h.callJson<ListChatbotsResult>("list_chatbots");
    assert.equal(isError, false);
    assert.equal(data.browser_connected, false);
    assert.equal(data.next_step, "Run browse serve and pair the extension.");
    assert.equal(data.chatbots.length, 14);
    for (const bot of data.chatbots) {
      assert.equal(bot.status, "browser_disconnected");
      assert.equal(bot.tab_open, false);
      assert.match(bot.hint, /browse serve/i);
    }
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "execute").length, 0);
  } finally {
    await h.close();
  }
});

test("list_chatbots maps ready, login, challenge, not_open, and unknown", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [
        tab("101", "polymind-claude", CLAUDE_THREAD),
        tab("102", "polymind-chatgpt", CHATGPT_HOME),
        tab("103", "polymind-gemini", GEMINI_HOME),
        tab("104", "other-tab", "https://example.com"),
      ],
      responsesByTab: {
        "101": {
          POLYMIND_PROBE: [
            probe({ url: CLAUDE_THREAD }),
            probe({ url: CLAUDE_THREAD }),
          ],
        },
        "102": {
          POLYMIND_PROBE: [
            probe({ state: "login_required", url: "https://chatgpt.com/auth/login", title: "Log in" }),
          ],
        },
        "103": {
          POLYMIND_PROBE: [
            probe({ state: "bot_challenge", url: GEMINI_HOME, title: "Just a moment" }),
          ],
        },
      },
    },
  });
  try {
    const first = await h.callJson<ListChatbotsResult>("list_chatbots");
    assert.equal(first.isError, false);
    assert.equal(first.data.browser_connected, true);
    const byId = new Map(first.data.chatbots.map((bot) => [bot.id, bot]));
    assert.equal(byId.get("claude")?.status, "ready");
    assert.equal(byId.get("claude")?.tab_open, true);
    assert.equal(byId.get("claude")?.url, CLAUDE_THREAD);
    assert.equal(byId.get("chatgpt")?.status, "login_required");
    assert.equal(byId.get("gemini")?.status, "bot_challenge");

    const state = await h.readBrowseState();
    await h.writeBrowseState({
      ...state,
      tabs: [
        tab("101", "polymind-claude", CLAUDE_THREAD),
        tab("102", "polymind-chatgpt", CHATGPT_HOME),
      ],
    });
    const second = await h.callJson<ListChatbotsResult>("list_chatbots");
    const byId2 = new Map(second.data.chatbots.map((bot) => [bot.id, bot]));
    assert.equal(byId2.get("claude")?.status, "ready");
    assert.equal(byId2.get("chatgpt")?.status, "unknown");
    assert.equal(byId2.get("gemini")?.status, "not_open");
    assert.equal(byId2.get("gemini")?.tab_open, false);
  } finally {
    await h.close();
  }
});

test("list_chatbots includes controls metadata in every branch", async () => {
  // Disconnected branch: no execute calls at all.
  {
    const h = await startHarness({
      browse: {
        status: { connected: false, nextStep: "Run browse serve and pair the extension." },
        tabs: [],
      },
    });
    try {
      const { data } = await h.callJson<ListChatbotsResult>("list_chatbots");
      assertAllControls(data);
      for (const bot of data.chatbots) assert.equal(bot.status, "browser_disconnected");
      const calls = await h.readBrowseCalls();
      assert.equal(callsOf(calls, "execute").length, 0);
    } finally {
      await h.close();
    }
  }

  // Tabs-list error branch (unknown): a non-array tabs payload makes the
  // fake browse CLI fail the tabs command, exercising the catch branch.
  {
    const h = await startHarness({
      browse: {
        status: { connected: true, nextStep: null },
        tabs: {},
      },
    });
    try {
      const { data } = await h.callJson<ListChatbotsResult>("list_chatbots");
      assert.equal(data.browser_connected, true);
      assertAllControls(data);
      for (const bot of data.chatbots) assert.equal(bot.status, "unknown");
      const calls = await h.readBrowseCalls();
      assert.equal(callsOf(calls, "execute").length, 0);
    } finally {
      await h.close();
    }
  }

  // Ready / login / challenge / unknown-probe-state / probe-failure / not_open.
  {
    const h = await startHarness({
      browse: {
        status: { connected: true, nextStep: null },
        tabs: [
          tab("101", "polymind-claude", CLAUDE_THREAD),
          tab("102", "polymind-chatgpt", CHATGPT_HOME),
          tab("103", "polymind-gemini", GEMINI_HOME),
          tab("104", "polymind-grok", "https://grok.com/"),
          tab("105", "polymind-perplexity", "https://www.perplexity.ai/"),
        ],
        responsesByTab: {
          "101": { POLYMIND_PROBE: [probe({ url: CLAUDE_THREAD })] },
          "102": {
            POLYMIND_PROBE: [
              probe({ state: "login_required", url: "https://chatgpt.com/auth/login", title: "Log in" }),
            ],
          },
          "103": {
            POLYMIND_PROBE: [probe({ state: "bot_challenge", url: GEMINI_HOME, title: "Just a moment" })],
          },
          "104": { POLYMIND_PROBE: [probe({ state: "something_else", url: "https://grok.com/" })] },
          "105": { POLYMIND_PROBE: [{ exitCode: 1, stderr: "Error: probe exploded\n" }] },
        },
      },
    });
    try {
      const { data } = await h.callJson<ListChatbotsResult>("list_chatbots");
      assertAllControls(data);
      const byId = new Map(data.chatbots.map((bot) => [bot.id, bot]));
      assert.equal(byId.get("claude")?.status, "ready");
      assert.equal(byId.get("chatgpt")?.status, "login_required");
      assert.equal(byId.get("gemini")?.status, "bot_challenge");
      assert.equal(byId.get("grok")?.status, "unknown");
      assert.equal(byId.get("perplexity")?.status, "unknown");
      assert.equal(byId.get("qwen")?.status, "not_open");
      // Exactly one probe per open tab; metadata must not add execute calls.
      const calls = await h.readBrowseCalls();
      assert.equal(callsOf(calls, "execute", "POLYMIND_PROBE").length, 5);
      assert.equal(callsOf(calls, "execute").length, 5);
    } finally {
      await h.close();
    }
  }
});

test("ask_chatbot rejects invalid or unsupported controls before browsing", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [],
      responses: {
        POLYMIND_PROBE: [probe()],
        POLYMIND_SEND: [send()],
        POLYMIND_POLL: finalPolls(),
      },
    },
  });
  try {
    const cases: Array<{ chatbot: string; controls: Record<string, unknown> }> = [
      { chatbot: "claude", controls: { model: "no-such-model" } },
      { chatbot: "claude", controls: { model: "Sonnet 5.6" } },
      { chatbot: "chatgpt", controls: { model: "some-model" } },
      { chatbot: "gemini", controls: { thinking: "high" } },
      { chatbot: "claude", controls: { thinking: "off" } },
      { chatbot: "qwen", controls: { model: "qwen3.7-plus", thinking: "low" } },
      { chatbot: "zai", controls: { thinking: "high" } },
      { chatbot: "suno", controls: { model: "some-model" } },
    ];
    for (const testCase of cases) {
      const { data, isError } = await h.callJson<AskResult>(
        "ask_chatbot",
        { chatbot: testCase.chatbot, prompt: "Hello", ...testCase.controls },
        { sessionID: "ses_1" },
      );
      assert.equal(isError, true, `${testCase.chatbot} ${JSON.stringify(testCase.controls)}`);
      assert.equal(data.status, "error");
      assert.ok(data.message && data.message.length > 0, `message for ${testCase.chatbot}`);
      assert.ok(data.hint && data.hint.length > 0, `hint for ${testCase.chatbot}`);
      assert.match(data.hint ?? "", /list_chatbots|omit/i);
    }
    const calls = await h.readBrowseCalls();
    assert.equal(calls.length, 0, `expected zero browse calls, got ${JSON.stringify(calls.map((c) => c.kind))}`);
    for (const id of CHATBOT_IDS) {
      assert.equal(await h.readState(id), null, `no state file for ${id}`);
    }
    await assertNoLockDir(h);
  } finally {
    await h.close();
  }
});

test("ask_chatbot applies model then thinking before send", async () => {
  const prompt = "UniquePromptControls123";
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [],
      responses: {
        POLYMIND_PROBE: [probe()],
        POLYMIND_CONTROLS: [controlsOk()],
        POLYMIND_SEND: [send()],
        POLYMIND_POLL: finalPolls(),
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<AskResult>(
      "ask_chatbot",
      { chatbot: "claude", prompt, model: "sonnet-5.6", thinking: "high" },
      { sessionID: "ses_1" },
    );
    assert.equal(isError, false);
    assert.equal(data.status, "ok");
    assert.equal(data.url, CLAUDE_THREAD);

    const calls = await h.readBrowseCalls();
    assert.deepEqual(executeMarkers(calls), [
      "POLYMIND_PROBE",
      "POLYMIND_CONTROLS",
      "POLYMIND_SEND",
      "POLYMIND_POLL",
      "POLYMIND_POLL",
    ]);
    const controlCalls = callsOf(calls, "execute", "POLYMIND_CONTROLS");
    assert.equal(controlCalls.length, 1);
    const stdin = String(controlCalls[0].stdin ?? "");
    assert.ok(stdin.includes("POLYMIND_CONTROLS"));
    assert.ok(stdin.includes("Sonnet 5.6"), "controls stdin should carry the model label");
    assert.ok(stdin.includes("High"), "controls stdin should carry the thinking label");
    assert.ok(!stdin.includes(prompt), "controls stdin must not contain the prompt");
    assert.equal(controlCalls[0].stateAtCall, null);
    const sendCall = callsOf(calls, "execute", "POLYMIND_SEND")[0];
    assert.equal((sendCall.stateAtCall as ChatbotState).thread_url, null);
    assert.equal((sendCall.stateAtCall as ChatbotState).project_key, "opencode:proj_1");
    assert.equal((await h.readState("claude"))?.thread_url, CLAUDE_THREAD);
  } finally {
    await h.close();
  }
});

test("ask_chatbot omits controls entirely when settings are absent", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [],
      responses: {
        POLYMIND_PROBE: [probe()],
        // A controls fixture exists but must never be used without settings.
        POLYMIND_CONTROLS: [controlsOk()],
        POLYMIND_SEND: [send()],
        POLYMIND_POLL: finalPolls(),
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<AskResult>(
      "ask_chatbot",
      { chatbot: "claude", prompt: "Say hello" },
      { sessionID: "ses_1" },
    );
    assert.equal(isError, false);
    assert.equal(data.status, "ok");
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "execute", "POLYMIND_CONTROLS").length, 0);
    assert.deepEqual(executeMarkers(calls), [
      "POLYMIND_PROBE",
      "POLYMIND_SEND",
      "POLYMIND_POLL",
      "POLYMIND_POLL",
    ]);
  } finally {
    await h.close();
  }
});

test("control result failures never send or poll", async () => {
  const failures: Array<{ reason: string; control: string }> = [
    { reason: "not_found", control: "model" },
    { reason: "ambiguous", control: "thinking" },
    { reason: "verification_failed", control: "model" },
    { reason: "invalid_recipe", control: "thinking" },
  ];
  for (const failureCase of failures) {
    const h = await startHarness({
      browse: {
        status: { connected: true, nextStep: null },
        tabs: [],
        responses: {
          POLYMIND_PROBE: [probe()],
          POLYMIND_CONTROLS: [controlsFailure(failureCase.reason, failureCase.control)],
          POLYMIND_SEND: [send()],
          POLYMIND_POLL: finalPolls(),
        },
      },
    });
    try {
      const { data, isError } = await h.callJson<AskResult>(
        "ask_chatbot",
        { chatbot: "claude", prompt: "Hello", model: "sonnet-5.6", thinking: "high" },
        { sessionID: "ses_1" },
      );
      assert.equal(isError, true, failureCase.reason);
      assert.equal(data.status, "error", failureCase.reason);
      assert.match(data.message ?? "", /not sent/i);
      assert.ok(
        (data.message ?? "").includes(failureCase.reason),
        `message should mention ${failureCase.reason}: ${data.message}`,
      );
      assert.ok(
        (data.message ?? "").includes(failureCase.control),
        `message should mention ${failureCase.control}: ${data.message}`,
      );
      assert.match(data.hint ?? "", /open_chatbot|omit/i);
      assert.equal(data.continued, false);
      const calls = await h.readBrowseCalls();
      assert.equal(callsOf(calls, "execute", "POLYMIND_CONTROLS").length, 1);
      assert.equal(callsOf(calls, "execute", "POLYMIND_SEND").length, 0);
      assert.equal(callsOf(calls, "execute", "POLYMIND_POLL").length, 0);
      assert.equal(await h.readState("claude"), null, "no state save after control failure");
    } finally {
      await h.close();
    }
  }
});

test("control timeouts never send or poll", async () => {
  const scenarios: Array<{ entry: Record<string, unknown>; status: string }> = [
    { entry: { exitCode: 1, stderr: "Error: timed out\n" }, status: "timeout" },
    { entry: { exitCode: 1, stderr: "Error: boom\n" }, status: "error" },
  ];
  for (const scenario of scenarios) {
    const h = await startHarness({
      browse: {
        status: { connected: true, nextStep: null },
        tabs: [],
        responses: {
          POLYMIND_PROBE: [probe()],
          POLYMIND_CONTROLS: [scenario.entry],
          POLYMIND_SEND: [send()],
          POLYMIND_POLL: finalPolls(),
        },
      },
    });
    try {
      const { data, isError } = await h.callJson<AskResult>(
        "ask_chatbot",
        { chatbot: "claude", prompt: "Hello", model: "sonnet-5.6" },
        { sessionID: "ses_1" },
      );
      assert.equal(isError, true);
      assert.equal(data.status, scenario.status);
      assert.match(data.message ?? "", /not sent/i);
      assert.match(data.hint ?? "", /retry|longer|omit/i);
      const calls = await h.readBrowseCalls();
      assert.equal(callsOf(calls, "execute", "POLYMIND_SEND").length, 0);
      assert.equal(callsOf(calls, "execute", "POLYMIND_POLL").length, 0);
      assert.equal(await h.readState("claude"), null);
    } finally {
      await h.close();
    }
  }
});

test("continuation applies controls before clearing saved state", async () => {
  // Failure: saved thread must survive untouched.
  {
    const h = await startHarness({
      initialStates: { claude: savedState("opencode:proj_1", CLAUDE_THREAD) },
      browse: {
        status: { connected: true, nextStep: null },
        tabs: [tab("101", "polymind-claude", CLAUDE_THREAD)],
        responses: {
          POLYMIND_PROBE: [probe({ url: CLAUDE_THREAD })],
          POLYMIND_CONTROLS: [controlsFailure("not_found", "model")],
          POLYMIND_SEND: [send({ url: CLAUDE_THREAD })],
          POLYMIND_POLL: finalPolls("Follow-up answer."),
        },
      },
    });
    try {
      const { data, isError } = await h.callJson<AskResult>(
        "ask_chatbot",
        { chatbot: "claude", prompt: "Follow up", model: "sonnet-5.6" },
        { sessionID: "ses_1" },
      );
      assert.equal(isError, true);
      assert.equal(data.status, "error");
      assert.match(data.message ?? "", /not sent/i);
      const calls = await h.readBrowseCalls();
      const controlCall = callsOf(calls, "execute", "POLYMIND_CONTROLS")[0];
      assert.equal((controlCall.stateAtCall as ChatbotState).thread_url, CLAUDE_THREAD);
      assert.equal((await h.readState("claude"))?.thread_url, CLAUDE_THREAD);
      assert.equal(callsOf(calls, "execute", "POLYMIND_SEND").length, 0);
      assert.equal(callsOf(calls, "execute", "POLYMIND_POLL").length, 0);
    } finally {
      await h.close();
    }
  }

  // Success: PROBE, CONTROLS, SEND, POLL with state cleared only at send.
  {
    const h = await startHarness({
      initialStates: { claude: savedState("opencode:proj_1", CLAUDE_THREAD) },
      browse: {
        status: { connected: true, nextStep: null },
        tabs: [tab("101", "polymind-claude", CLAUDE_THREAD)],
        responses: {
          POLYMIND_PROBE: [probe({ url: CLAUDE_THREAD })],
          POLYMIND_CONTROLS: [controlsOk()],
          POLYMIND_SEND: [
            send({ url: CLAUDE_THREAD, baseline_count: 2, baseline_text: "Earlier answer." }),
          ],
          POLYMIND_POLL: [
            snapshot({ assistant_text: "Follow-up answer.", count: 3 }),
            snapshot({ assistant_text: "Follow-up answer.", count: 3 }),
          ],
        },
      },
    });
    try {
      const { data, isError } = await h.callJson<AskResult>(
        "ask_chatbot",
        { chatbot: "claude", prompt: "Follow up", thinking: "high" },
        { sessionID: "ses_1" },
      );
      assert.equal(isError, false);
      assert.equal(data.status, "ok");
      assert.equal(data.continued, true);
      const calls = await h.readBrowseCalls();
      assert.deepEqual(executeMarkers(calls), [
        "POLYMIND_PROBE",
        "POLYMIND_CONTROLS",
        "POLYMIND_SEND",
        "POLYMIND_POLL",
        "POLYMIND_POLL",
      ]);
      const controlCall = callsOf(calls, "execute", "POLYMIND_CONTROLS")[0];
      assert.equal((controlCall.stateAtCall as ChatbotState).thread_url, CLAUDE_THREAD);
      const sendCall = callsOf(calls, "execute", "POLYMIND_SEND")[0];
      assert.equal((sendCall.stateAtCall as ChatbotState).thread_url, null);
      assert.equal((await h.readState("claude"))?.thread_url, CLAUDE_THREAD);
    } finally {
      await h.close();
    }
  }
});

test("fresh-chat navigation keeps existing state-clear ordering before controls", async () => {
  const h = await startHarness({
    initialStates: { claude: savedState("opencode:proj_1", CLAUDE_THREAD) },
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [tab("101", "polymind-claude", CLAUDE_THREAD)],
      responses: {
        POLYMIND_PROBE: [probe({ url: CLAUDE_THREAD })],
        POLYMIND_CONTROLS: [controlsFailure("verification_failed", "thinking")],
        POLYMIND_SEND: [send()],
        POLYMIND_POLL: finalPolls(),
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<AskResult>(
      "ask_chatbot",
      { chatbot: "claude", prompt: "Start fresh", new_chat: true, thinking: "high" },
      { sessionID: "ses_1" },
    );
    assert.equal(isError, true);
    assert.equal(data.status, "error");
    assert.match(data.message ?? "", /not sent/i);
    assert.equal(data.continued, false);
    assert.equal(data.new_chat, true);

    const calls = await h.readBrowseCalls();
    const relevant = calls.filter(
      (call) =>
        call.kind === "navigate" ||
        (call.kind === "execute" &&
          (call.marker === "POLYMIND_PROBE" ||
            call.marker === "POLYMIND_CONTROLS" ||
            call.marker === "POLYMIND_SEND" ||
            call.marker === "POLYMIND_POLL")),
    );
    assert.deepEqual(
      relevant.map((call) => (call.kind === "navigate" ? "NAVIGATE" : String(call.marker))),
      ["POLYMIND_PROBE", "NAVIGATE", "POLYMIND_CONTROLS"],
    );
    const controlCall = callsOf(calls, "execute", "POLYMIND_CONTROLS")[0];
    assert.equal((controlCall.stateAtCall as ChatbotState).thread_url, null);
    assert.equal((await h.readState("claude"))?.thread_url, null);
    assert.equal(callsOf(calls, "execute", "POLYMIND_SEND").length, 0);
    assert.equal(callsOf(calls, "execute", "POLYMIND_POLL").length, 0);
  } finally {
    await h.close();
  }
});

test("ask_chatbot happy path sends once, polls to stable text, and saves state", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [],
      responses: {
        POLYMIND_PROBE: [probe()],
        POLYMIND_SEND: [send()],
        POLYMIND_POLL: [
          snapshot({ assistant_text: "Partial", streaming: true, stop_visible: true }),
          snapshot({ assistant_text: "Final answer.", streaming: false, stop_visible: false }),
          snapshot({ assistant_text: "Final answer.", streaming: false, stop_visible: false }),
        ],
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<AskResult>(
      "ask_chatbot",
      { chatbot: "claude", prompt: "Say hello" },
      { sessionID: "ses_1" },
    );
    assert.equal(isError, false);
    assert.equal(data.chatbot, "claude");
    assert.equal(data.status, "ok");
    assert.equal(data.response, "Final answer.");
    assert.equal(data.truncated, false);
    assert.equal(data.original_chars, "Final answer.".length);
    assert.equal(data.url, CLAUDE_THREAD);
    assert.equal(typeof data.tab, "string");
    assert.equal(data.new_chat, true);
    assert.equal(data.new_chat_reason, "new_tab");
    assert.equal(data.continued, false);
    assert.equal(data.project_key, "opencode:proj_1");
    assert.ok(typeof data.elapsed_ms === "number" && data.elapsed_ms >= 0);

    const state = await h.readState("claude");
    assert.ok(state);
    assert.equal(state.project_key, "opencode:proj_1");
    assert.equal(state.project_label, "C:\\work\\app");
    assert.equal(state.thread_url, CLAUDE_THREAD);

    const calls = await h.readBrowseCalls();
    const sends = callsOf(calls, "execute", "POLYMIND_SEND");
    assert.equal(sends.length, 1);
    assert.equal(callsOf(calls, "execute", "POLYMIND_PROBE").length, 1);
    assert.equal(callsOf(calls, "execute", "POLYMIND_POLL").length, 3);
    const stateAtSend = sends[0].stateAtCall as ChatbotState;
    assert.equal(stateAtSend.project_key, "opencode:proj_1");
    assert.equal(stateAtSend.thread_url, null);

    const opencodeCalls = await h.readOpencodeCalls();
    assert.equal(opencodeCalls.length, 1);
    assert.equal(opencodeCalls[0].sessionID, "ses_1");
  } finally {
    await h.close();
  }
});

test("state ordering clears thread_url before send and saves new URL when polling times out", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [],
      responses: {
        POLYMIND_PROBE: [probe()],
        POLYMIND_SEND: [send()],
        POLYMIND_POLL: [{ exitCode: 1, stderr: "Error: timed out\n" }],
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<AskResult>(
      "ask_chatbot",
      { chatbot: "claude", prompt: "Will time out" },
      { sessionID: "ses_1" },
    );
    assert.equal(isError, true);
    assert.equal(data.status, "timeout");
    assert.equal(data.url, CLAUDE_THREAD);
    assert.equal(data.new_chat, true);
    assert.equal(data.new_chat_reason, "new_tab");
    assert.match(data.hint ?? "", /not resend|check the tab|open_chatbot/i);

    const state = await h.readState("claude");
    assert.ok(state);
    assert.equal(state.thread_url, CLAUDE_THREAD);
    assert.equal(state.project_key, "opencode:proj_1");

    const calls = await h.readBrowseCalls();
    const sends = callsOf(calls, "execute", "POLYMIND_SEND");
    assert.equal(sends.length, 1);
    const stateAtSend = sends[0].stateAtCall as ChatbotState;
    assert.equal(stateAtSend.thread_url, null);
    assert.equal(stateAtSend.project_key, "opencode:proj_1");
  } finally {
    await h.close();
  }
});

test("ask_chatbot continues only when saved project and tab URL match", async () => {
  const h = await startHarness({
    initialStates: { claude: savedState("opencode:proj_1", CLAUDE_THREAD) },
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [tab("101", "polymind-claude", CLAUDE_THREAD)],
      responses: {
        POLYMIND_PROBE: [probe({ url: CLAUDE_THREAD })],
        POLYMIND_SEND: [
          send({
            url: CLAUDE_THREAD,
            baseline_count: 2,
            baseline_text: "Earlier answer.",
          }),
        ],
        POLYMIND_POLL: [
          snapshot({ assistant_text: "Earlier answer.", count: 2 }),
          snapshot({ assistant_text: "Earlier answer.", count: 2 }),
          snapshot({ assistant_text: "Follow-up answer.", count: 3 }),
          snapshot({ assistant_text: "Follow-up answer.", count: 3 }),
        ],
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<AskResult>(
      "ask_chatbot",
      { chatbot: "claude", prompt: "Follow up" },
      { sessionID: "ses_1" },
    );
    assert.equal(isError, false);
    assert.equal(data.status, "ok");
    assert.equal(data.response, "Follow-up answer.");
    assert.equal(data.new_chat, false);
    assert.equal(data.new_chat_reason, "continued");
    assert.equal(data.continued, true);

    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "navigate").length, 0);
    assert.equal(callsOf(calls, "tabs.new").length, 0);
    const sendCall = callsOf(calls, "execute", "POLYMIND_SEND")[0];
    assert.equal((sendCall.stateAtCall as ChatbotState).thread_url, null);
    assert.equal((sendCall.stateAtCall as ChatbotState).project_key, "opencode:proj_1");
    const state = await h.readState("claude");
    assert.equal(state?.thread_url, CLAUDE_THREAD);
  } finally {
    await h.close();
  }
});

test("ask_chatbot starts a new chat on thread mismatch", async () => {
  const h = await startHarness({
    initialStates: { claude: savedState("opencode:proj_1", CLAUDE_THREAD) },
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [tab("101", "polymind-claude", "https://claude.ai/chat/c2")],
      responses: {
        POLYMIND_PROBE: [probe({ url: "https://claude.ai/chat/c2" })],
        POLYMIND_SEND: [send({ url: "https://claude.ai/chat/c3", url_before: "https://claude.ai/chat/c2" })],
        POLYMIND_POLL: finalPolls("New thread answer.", { url: "https://claude.ai/chat/c3" }),
      },
    },
  });
  try {
    const { data } = await h.callJson<AskResult>(
      "ask_chatbot",
      { chatbot: "claude", prompt: "Start fresh" },
      { sessionID: "ses_1" },
    );
    assert.equal(data.status, "ok");
    assert.equal(data.new_chat, true);
    assert.equal(data.new_chat_reason, "thread_mismatch");
    assert.equal(data.continued, false);
    assert.equal(data.url, "https://claude.ai/chat/c3");
    const calls = await h.readBrowseCalls();
    const navigate = callsOf(calls, "navigate");
    assert.equal(navigate.length, 1);
    assert.deepEqual(navigate[0].args, [
      "navigate",
      CLAUDE_HOME,
      "--tab",
      "101",
      "--waitUntil",
      "settle",
    ]);
    assert.equal((await h.readState("claude"))?.thread_url, "https://claude.ai/chat/c3");
  } finally {
    await h.close();
  }
});

test("ask_chatbot starts a new chat when the project changes", async () => {
  const h = await startHarness({
    initialStates: { claude: savedState("opencode:proj_old", CLAUDE_THREAD) },
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [tab("101", "polymind-claude", CLAUDE_THREAD)],
      responses: {
        POLYMIND_PROBE: [probe({ url: CLAUDE_THREAD })],
        POLYMIND_SEND: [send({ url: "https://claude.ai/chat/c9" })],
        POLYMIND_POLL: finalPolls("Fresh project answer.", { url: "https://claude.ai/chat/c9" }),
      },
    },
  });
  try {
    const { data } = await h.callJson<AskResult>(
      "ask_chatbot",
      { chatbot: "claude", prompt: "New project" },
      { sessionID: "ses_1" },
    );
    assert.equal(data.status, "ok");
    assert.equal(data.new_chat, true);
    assert.equal(data.new_chat_reason, "project_changed");
    assert.equal(data.continued, false);
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "navigate").length, 1);
    const state = await h.readState("claude");
    assert.equal(state?.project_key, "opencode:proj_1");
    assert.equal(state?.thread_url, "https://claude.ai/chat/c9");
  } finally {
    await h.close();
  }
});

test("new_chat false forces continuation without navigating even when URL differs", async () => {
  const h = await startHarness({
    initialStates: { claude: savedState("opencode:proj_old", CLAUDE_THREAD) },
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [tab("101", "polymind-claude", "https://claude.ai/chat/c2")],
      responses: {
        POLYMIND_PROBE: [probe({ url: "https://claude.ai/chat/c2" })],
        POLYMIND_SEND: [send({ url: "https://claude.ai/chat/c2", url_before: "https://claude.ai/chat/c2" })],
        POLYMIND_POLL: finalPolls("Forced continuation.", { url: "https://claude.ai/chat/c2" }),
      },
    },
  });
  try {
    const { data } = await h.callJson<AskResult>(
      "ask_chatbot",
      { chatbot: "claude", prompt: "Keep going", new_chat: false },
      { sessionID: "ses_1" },
    );
    assert.equal(data.status, "ok");
    assert.equal(data.new_chat, false);
    assert.equal(data.new_chat_reason, "forced_continue");
    assert.equal(data.continued, true);
    assert.equal(data.url, "https://claude.ai/chat/c2");
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "navigate").length, 0);
    const sendCall = callsOf(calls, "execute", "POLYMIND_SEND")[0];
    assert.equal((sendCall.stateAtCall as ChatbotState).project_key, "opencode:proj_1");
    assert.equal((sendCall.stateAtCall as ChatbotState).thread_url, null);
    const state = await h.readState("claude");
    assert.equal(state?.project_key, "opencode:proj_1");
    assert.equal(state?.thread_url, "https://claude.ai/chat/c2");
  } finally {
    await h.close();
  }
});

test("new_chat true always navigates to a fresh chat even when the URL matches", async () => {
  const h = await startHarness({
    initialStates: { claude: savedState("opencode:proj_1", CLAUDE_THREAD) },
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [tab("101", "polymind-claude", CLAUDE_THREAD)],
      responses: {
        POLYMIND_PROBE: [probe({ url: CLAUDE_THREAD })],
        POLYMIND_SEND: [send({ url: "https://claude.ai/chat/cnew" })],
        POLYMIND_POLL: finalPolls("Requested fresh answer.", { url: "https://claude.ai/chat/cnew" }),
      },
    },
  });
  try {
    const { data } = await h.callJson<AskResult>(
      "ask_chatbot",
      { chatbot: "claude", prompt: "Fresh", new_chat: true },
      { sessionID: "ses_1" },
    );
    assert.equal(data.status, "ok");
    assert.equal(data.new_chat, true);
    assert.equal(data.new_chat_reason, "requested");
    assert.equal(data.continued, false);
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "navigate").length, 1);
    assert.equal((await h.readState("claude"))?.thread_url, "https://claude.ai/chat/cnew");
  } finally {
    await h.close();
  }
});

test("poll failures never trigger a second send and keep the saved URL", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [],
      responses: {
        POLYMIND_PROBE: [probe()],
        POLYMIND_SEND: [send()],
        POLYMIND_POLL: [
          { exitCode: 1, stderr: "Error: timed out\n" },
          { exitCode: 1, stderr: "Error: poll failed\n" },
        ],
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<AskResult>(
      "ask_chatbot",
      { chatbot: "claude", prompt: "Send once" },
      { sessionID: "ses_1" },
    );
    assert.equal(isError, true);
    assert.ok(data.status === "timeout" || data.status === "error");
    assert.equal(data.url, CLAUDE_THREAD);
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "execute", "POLYMIND_SEND").length, 1);
    assert.equal((await h.readState("claude"))?.thread_url, CLAUDE_THREAD);
  } finally {
    await h.close();
  }
});

test("a non-timeout poll failure returns error with the new URL saved", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [],
      responses: {
        POLYMIND_PROBE: [probe()],
        POLYMIND_SEND: [send()],
        POLYMIND_POLL: [{ exitCode: 1, stderr: "Error: poll failed\n" }],
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<AskResult>(
      "ask_chatbot",
      { chatbot: "claude", prompt: "Poll fails" },
      { sessionID: "ses_1" },
    );
    assert.equal(isError, true);
    assert.equal(data.status, "error");
    assert.equal(data.url, CLAUDE_THREAD);
    assert.equal((await h.readState("claude"))?.thread_url, CLAUDE_THREAD);
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "execute", "POLYMIND_SEND").length, 1);
  } finally {
    await h.close();
  }
});

test("a lagging send URL is captured and saved before a failing reply poll", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [],
      responses: {
        POLYMIND_PROBE: [probe()],
        POLYMIND_SEND: [send({ url: CLAUDE_HOME })],
        POLYMIND_URL: [
          { json: { url: CLAUDE_HOME, title: "Claude" } },
          { json: { url: CLAUDE_THREAD, title: "Claude" } },
        ],
        POLYMIND_POLL: [{ exitCode: 1, stderr: "Error: poll failed\n" }],
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<AskResult>(
      "ask_chatbot",
      { chatbot: "claude", prompt: "Late URL" },
      { sessionID: "ses_1" },
    );
    assert.equal(isError, true);
    assert.equal(data.status, "error");
    assert.equal(data.url, CLAUDE_THREAD);
    assert.match(data.message ?? "", /poll|reply/i);
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "execute", "POLYMIND_SEND").length, 1);
    assert.equal(callsOf(calls, "execute", "POLYMIND_URL").length, 2);
    assert.equal(callsOf(calls, "execute", "POLYMIND_POLL").length, 1);
    assert.equal((await h.readState("claude"))?.thread_url, CLAUDE_THREAD);
  } finally {
    await h.close();
  }
});

test("a send error still captures and saves the conversation URL when the page advanced", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [],
      responses: {
        POLYMIND_PROBE: [probe()],
        POLYMIND_SEND: [{ exitCode: 1, stderr: "Error: execute timed out\n" }],
        POLYMIND_URL: [{ json: { url: CLAUDE_THREAD, title: "Claude" } }],
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<AskResult>(
      "ask_chatbot",
      { chatbot: "claude", prompt: "Send throws" },
      { sessionID: "ses_1" },
    );
    assert.equal(isError, true);
    assert.equal(data.status, "timeout");
    assert.equal(data.url, CLAUDE_THREAD);
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "execute", "POLYMIND_SEND").length, 1);
    assert.equal(callsOf(calls, "execute", "POLYMIND_URL").length, 1);
    assert.equal((await h.readState("claude"))?.thread_url, CLAUDE_THREAD);
  } finally {
    await h.close();
  }
});

test("the overall deadline clamps navigation and never attempts a send after it expires", async () => {
  const h = await startHarness({
    // Leave enough budget for fake-browse process startup before navigation;
    // CI runners can take several seconds just to spawn the fake CLI.
    env: { POLYMIND_ASK_TIMEOUT_MS: "8000" },
    browse: {
      status: { connected: true, nextStep: null },
      delays: { navigate: 20000 },
      tabs: [tab("101", "polymind-claude", CLAUDE_THREAD)],
      responses: {
        POLYMIND_PROBE: [probe({ url: CLAUDE_THREAD })],
        POLYMIND_SEND: [send()],
        POLYMIND_POLL: finalPolls(),
      },
    },
  });
  try {
    const started = Date.now();
    const { data, isError } = await h.callJson<AskResult>(
      "ask_chatbot",
      {
        chatbot: "claude",
        prompt: "Too slow",
        new_chat: true,
        project: "deadline-test",
        timeout_seconds: 15,
      },
      { sessionID: "ses_1" },
    );
    const elapsed = Date.now() - started;
    assert.equal(isError, true);
    assert.equal(data.status, "timeout");
    assert.equal(data.new_chat, true);
    assert.equal(data.new_chat_reason, "requested");
    assert.ok(elapsed < 12000, `call should stop near the deadline, took ${elapsed} ms`);
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "navigate").length, 1);
    assert.equal(callsOf(calls, "execute", "POLYMIND_SEND").length, 0);
    assert.equal((await h.readState("claude"))?.thread_url, null);
  } finally {
    await h.close();
  }
});

test("the overall deadline clamps tab setup before probing or sending", async () => {
  const h = await startHarness({
    env: { POLYMIND_ASK_TIMEOUT_MS: "1000" },
    browse: {
      status: { connected: true, nextStep: null },
      delays: { tabs: 4000 },
      tabs: [],
      responses: {
        POLYMIND_PROBE: [probe()],
        POLYMIND_SEND: [send()],
        POLYMIND_POLL: finalPolls(),
      },
    },
  });
  try {
    const started = Date.now();
    const { data, isError } = await h.callJson<AskResult>(
      "ask_chatbot",
      { chatbot: "claude", prompt: "Tab too slow", project: "deadline-test", timeout_seconds: 15 },
      { sessionID: "ses_1" },
    );
    const elapsed = Date.now() - started;
    assert.equal(isError, true);
    assert.equal(data.status, "timeout");
    assert.ok(elapsed < 3500, `call should stop near the deadline, took ${elapsed} ms`);
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "execute", "POLYMIND_PROBE").length, 0);
    assert.equal(callsOf(calls, "execute", "POLYMIND_SEND").length, 0);
  } finally {
    await h.close();
  }
});

test("concurrent asks for the same chatbot serialize and never interleave", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [tab("101", "polymind-claude", CLAUDE_HOME)],
      responses: {
        POLYMIND_PROBE: [probe({ url: CLAUDE_HOME }), probe({ url: CLAUDE_THREAD })],
        POLYMIND_SEND: [
          { delayMs: 250, json: send({ url: CLAUDE_THREAD }) },
          send({ url: "https://claude.ai/chat/c2", url_before: CLAUDE_THREAD }),
        ],
        POLYMIND_POLL: [
          snapshot({ url: CLAUDE_THREAD }),
          snapshot({ url: CLAUDE_THREAD }),
          snapshot({ url: "https://claude.ai/chat/c2" }),
          snapshot({ url: "https://claude.ai/chat/c2" }),
        ],
      },
    },
  });
  try {
    const call = (prompt: string) =>
      h.callJson<AskResult>(
        "ask_chatbot",
        { chatbot: "claude", prompt, new_chat: true, project: "serial-test", timeout_seconds: 60 },
        { sessionID: "ses_1" },
      );
    const [first, second] = await Promise.all([call("first"), call("second")]);
    assert.equal(first.data.status, "ok");
    assert.equal(second.data.status, "ok");
    const calls = await h.readBrowseCalls();
    const markers = calls
      .filter((call) => call.kind === "execute")
      .map((call) => String(call.marker));
    assert.deepEqual(markers, [
      "POLYMIND_PROBE",
      "POLYMIND_SEND",
      "POLYMIND_POLL",
      "POLYMIND_POLL",
      "POLYMIND_PROBE",
      "POLYMIND_SEND",
      "POLYMIND_POLL",
      "POLYMIND_POLL",
    ]);
  } finally {
    await h.close();
  }
});

test("ask_chatbot returns busy when another process holds the chatbot lock until the deadline", async () => {
  const h = await startHarness({
    env: { POLYMIND_ASK_TIMEOUT_MS: "2500" },
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [tab("101", "polymind-claude", CLAUDE_THREAD)],
      responses: {
        POLYMIND_PROBE: [probe({ url: CLAUDE_THREAD })],
        POLYMIND_SEND: [send()],
        POLYMIND_POLL: finalPolls(),
      },
    },
  });
  try {
    await fs.mkdir(path.join(h.stateDir, "locks"), { recursive: true });
    await fs.writeFile(
      path.join(h.stateDir, "locks", "claude.lock"),
      JSON.stringify({
        pid: process.pid,
        token: "other-process",
        created_at: new Date().toISOString(),
      }),
      "utf8",
    );
    const started = Date.now();
    const { data, isError } = await h.callJson<AskResult>(
      "ask_chatbot",
      { chatbot: "claude", prompt: "Wait", project: "busy-test", timeout_seconds: 15 },
      { sessionID: "ses_1" },
    );
    const elapsed = Date.now() - started;
    assert.equal(isError, true);
    assert.equal(data.status, "busy");
    assert.ok(elapsed < 6000, `lock wait should be bounded by the deadline, took ${elapsed} ms`);
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "execute", "POLYMIND_PROBE").length, 0);
    assert.equal(callsOf(calls, "execute", "POLYMIND_SEND").length, 0);
  } finally {
    await h.close();
  }
});

test("automatic mode starts a new chat when the state file is corrupt", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [tab("101", "polymind-claude", CLAUDE_THREAD)],
      responses: {
        POLYMIND_PROBE: [probe({ url: CLAUDE_THREAD })],
        POLYMIND_SEND: [send({ url: "https://claude.ai/chat/cnew" })],
        POLYMIND_POLL: finalPolls("Fresh after corrupt.", { url: "https://claude.ai/chat/cnew" }),
      },
    },
  });
  try {
    await fs.mkdir(path.join(h.stateDir, "state"), { recursive: true });
    await fs.writeFile(path.join(h.stateDir, "state", "claude.json"), "{not valid json", "utf8");
    const { data, isError } = await h.callJson<AskResult>(
      "ask_chatbot",
      { chatbot: "claude", prompt: "After corrupt", project: "corrupt-test", timeout_seconds: 60 },
      { sessionID: "ses_1" },
    );
    assert.equal(isError, false);
    assert.equal(data.status, "ok");
    assert.equal(data.new_chat, true);
    assert.equal(data.new_chat_reason, "no_existing_thread");
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "navigate").length, 1);
    assert.equal((await h.readState("claude"))?.thread_url, "https://claude.ai/chat/cnew");
  } finally {
    await h.close();
  }
});

test("new_chat false with no conversation on the tab creates a new thread", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [tab("101", "polymind-claude", CLAUDE_HOME)],
      responses: {
        POLYMIND_PROBE: [probe({ url: CLAUDE_HOME })],
        POLYMIND_SEND: [send()],
        POLYMIND_POLL: finalPolls(),
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<AskResult>(
      "ask_chatbot",
      { chatbot: "claude", prompt: "Force continue", new_chat: false, project: "force-test", timeout_seconds: 60 },
      { sessionID: "ses_1" },
    );
    assert.equal(isError, false);
    assert.equal(data.status, "ok");
    assert.equal(data.new_chat, true);
    assert.equal(data.new_chat_reason, "no_existing_thread");
    assert.equal(data.continued, false);
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "navigate").length, 1);
    assert.equal(callsOf(calls, "execute", "POLYMIND_SEND").length, 1);
    assert.equal((await h.readState("claude"))?.thread_url, CLAUDE_THREAD);
  } finally {
    await h.close();
  }
});

test("rate-limit replies return rate_limited instead of ok", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [],
      responses: {
        POLYMIND_PROBE: [probe()],
        POLYMIND_SEND: [send()],
        POLYMIND_POLL: [
          snapshot({
            assistant_text: "You've reached your usage limit. Try again in 4 hours.",
          }),
          snapshot({
            assistant_text: "You've reached your usage limit. Try again in 4 hours.",
          }),
        ],
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<AskResult>(
      "ask_chatbot",
      { chatbot: "claude", prompt: "Rate limit me" },
      { sessionID: "ses_1" },
    );
    assert.equal(isError, true);
    assert.equal(data.status, "rate_limited");
    assert.equal(data.url, CLAUDE_THREAD);
    assert.match(data.message ?? "", /usage limit/i);
    assert.ok((data.hint ?? "").length > 0);
    assert.equal((await h.readState("claude"))?.thread_url, CLAUDE_THREAD);
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "execute", "POLYMIND_SEND").length, 1);
  } finally {
    await h.close();
  }
});

test("ask_chatbot hands off login, re-probes, then proceeds", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [],
      handoffs: [{ outcome: "continued" }],
      responses: {
        POLYMIND_PROBE: [
          probe({ state: "login_required", url: "https://claude.ai/login", title: "Sign in" }),
          probe({ state: "ready", url: CLAUDE_HOME }),
        ],
        POLYMIND_SEND: [send()],
        POLYMIND_POLL: finalPolls(),
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<AskResult>(
      "ask_chatbot",
      { chatbot: "claude", prompt: "After login" },
      { sessionID: "ses_1" },
    );
    assert.equal(isError, false);
    assert.equal(data.status, "ok");
    const calls = await h.readBrowseCalls();
    const handoffs = callsOf(calls, "handoff");
    assert.equal(handoffs.length, 1);
    assert.equal(handoffs[0].message, "Sign in to Claude in this tab, then click Continue.");
    assert.ok(Number(handoffs[0].timeoutSeconds) > 0);
    assert.ok(Number(handoffs[0].timeoutSeconds) <= 180);
    assert.equal(callsOf(calls, "execute", "POLYMIND_PROBE").length, 2);
    assert.equal(callsOf(calls, "execute", "POLYMIND_SEND").length, 1);
  } finally {
    await h.close();
  }
});

test("ask_chatbot returns login_required when login handoff times out", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [],
      handoffs: [{ outcome: "timeout" }],
      responses: {
        POLYMIND_PROBE: [
          probe({ state: "login_required", url: "https://claude.ai/login", title: "Sign in" }),
        ],
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<AskResult>(
      "ask_chatbot",
      { chatbot: "claude", prompt: "Login timeout" },
      { sessionID: "ses_1" },
    );
    assert.equal(isError, true);
    assert.equal(data.status, "login_required");
    assert.match(data.hint ?? "", /open_chatbot/i);
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "handoff").length, 1);
    assert.equal(callsOf(calls, "execute", "POLYMIND_SEND").length, 0);
    assert.equal(await h.readState("claude"), null);
  } finally {
    await h.close();
  }
});

test("ask_chatbot returns bot_challenge without handoff", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [],
      responses: {
        POLYMIND_PROBE: [
          probe({ state: "bot_challenge", url: GEMINI_HOME, title: "Just a moment" }),
        ],
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<AskResult>(
      "ask_chatbot",
      { chatbot: "claude", prompt: "Challenged" },
      { sessionID: "ses_1" },
    );
    assert.equal(isError, true);
    assert.equal(data.status, "bot_challenge");
    assert.match(data.hint ?? "", /open_chatbot/i);
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "handoff").length, 0);
    assert.equal(callsOf(calls, "execute", "POLYMIND_SEND").length, 0);
  } finally {
    await h.close();
  }
});

test("ask_chatbot returns busy when a previous reply never stops streaming", async () => {
  const h = await startHarness({
    initialStates: { claude: savedState("opencode:proj_1", CLAUDE_THREAD) },
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [tab("101", "polymind-claude", CLAUDE_THREAD)],
      responses: {
        POLYMIND_PROBE: [probe({ url: CLAUDE_THREAD, streaming: true })],
        POLYMIND_POLL: [{ exitCode: 1, stderr: "Error: timed out\n" }],
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<AskResult>(
      "ask_chatbot",
      { chatbot: "claude", prompt: "Wait for idle" },
      { sessionID: "ses_1" },
    );
    assert.equal(isError, true);
    assert.equal(data.status, "busy");
    assert.match(data.hint ?? "", /new_chat/i);
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "execute", "POLYMIND_SEND").length, 0);
    assert.equal((await h.readState("claude"))?.thread_url, CLAUDE_THREAD);
  } finally {
    await h.close();
  }
});

test("ask_chatbot detects a challenge that appears after sending", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [],
      responses: {
        POLYMIND_PROBE: [probe()],
        POLYMIND_SEND: [send()],
        POLYMIND_POLL: [
          snapshot({ challenge: true, assistant_text: "", count: 0, ready: false }),
        ],
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<AskResult>(
      "ask_chatbot",
      { chatbot: "claude", prompt: "Challenge after send" },
      { sessionID: "ses_1" },
    );
    assert.equal(isError, true);
    assert.equal(data.status, "bot_challenge");
    assert.equal(data.url, CLAUDE_THREAD);
    assert.equal((await h.readState("claude"))?.thread_url, CLAUDE_THREAD);
  } finally {
    await h.close();
  }
});

test("ask_chatbot returns error when send is not confirmed and does not resend", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [],
      responses: {
        POLYMIND_PROBE: [probe()],
        POLYMIND_SEND: [
          send({
            sent: false,
            url: CLAUDE_HOME,
            reason: "send button disabled",
          }),
        ],
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<AskResult>(
      "ask_chatbot",
      { chatbot: "claude", prompt: "Send disabled" },
      { sessionID: "ses_1" },
    );
    assert.equal(isError, true);
    assert.equal(data.status, "error");
    assert.match(data.message ?? "", /send button disabled/i);
    assert.match(data.hint ?? "", /not resend|check the tab/i);
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "execute", "POLYMIND_SEND").length, 1);
    const state = await h.readState("claude");
    assert.equal(state?.project_key, "opencode:proj_1");
    assert.equal(state?.thread_url, null);
  } finally {
    await h.close();
  }
});

test("ask_chatbot returns browser_disconnected without touching the browser", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: false, nextStep: "Run browse serve and pair the extension." },
      tabs: [],
    },
  });
  try {
    const { data, isError } = await h.callJson<AskResult>(
      "ask_chatbot",
      { chatbot: "claude", prompt: "No browser" },
    );
    assert.equal(isError, true);
    assert.equal(data.status, "browser_disconnected");
    assert.match(data.hint ?? "", /browse serve/i);
    assert.equal(data.project_key, "default");
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "execute").length, 0);
    assert.equal(callsOf(calls, "tabs").length, 0);
    assert.equal(await h.readState("claude"), null);
  } finally {
    await h.close();
  }
});

test("prompt validation rejects prompts over 30,000 characters before browsing", async () => {
  const h = await startHarness();
  try {
    const raw = await h.callTool(
      "ask_chatbot",
      { chatbot: "claude", prompt: "x".repeat(30001) },
      { sessionID: "ses_1" },
    );
    assert.equal(raw.isError, true);
    assert.match(textOf(raw), /30000|30,000|too_big|maximum|length/i);
    const calls = await h.readBrowseCalls();
    assert.equal(calls.length, 0);
  } finally {
    await h.close();
  }
});

test("ask_chatbot leaves short responses unchanged under max_chars", async () => {
  const text = "b".repeat(500);
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [],
      responses: {
        POLYMIND_PROBE: [probe()],
        POLYMIND_SEND: [send()],
        POLYMIND_POLL: finalPolls(text),
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<AskResult>(
      "ask_chatbot",
      { chatbot: "claude", prompt: "Short", max_chars: 1000 },
      { sessionID: "ses_1" },
    );
    assert.equal(isError, false);
    assert.equal(data.status, "ok");
    assert.equal(data.response, text);
    assert.equal(data.truncated, false);
    assert.equal(data.original_chars, 500);
  } finally {
    await h.close();
  }
});

test("ask_chatbot truncates long responses with a marker and original length", async () => {
  const text = "c".repeat(2000);
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [],
      responses: {
        POLYMIND_PROBE: [probe()],
        POLYMIND_SEND: [send()],
        POLYMIND_POLL: finalPolls(text),
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<AskResult>(
      "ask_chatbot",
      { chatbot: "claude", prompt: "Long", max_chars: 1000 },
      { sessionID: "ses_1" },
    );
    assert.equal(isError, false);
    assert.equal(data.status, "ok");
    assert.equal(data.truncated, true);
    assert.equal(data.original_chars, 2000);
    assert.ok((data.response ?? "").length <= 1000);
    assert.ok((data.response ?? "").endsWith("\n\n[truncated]"));
  } finally {
    await h.close();
  }
});

test("ask_chatbot uses explicit project and skips OpenCode lookup", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [],
      responses: {
        POLYMIND_PROBE: [probe()],
        POLYMIND_SEND: [send()],
        POLYMIND_POLL: finalPolls(),
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<AskResult>(
      "ask_chatbot",
      { chatbot: "claude", prompt: "Explicit", project: "  alpha  " },
      { sessionID: "ses_1" },
    );
    assert.equal(isError, false);
    assert.equal(data.project_key, "explicit:alpha");
    assert.equal((await h.readState("claude"))?.project_key, "explicit:alpha");
    assert.equal((await h.readOpencodeCalls()).length, 0);
  } finally {
    await h.close();
  }
});

test("open_chatbot handoffs login and returns ready without writing state", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [],
      handoffs: [{ outcome: "continued" }],
      responses: {
        POLYMIND_PROBE: [
          probe({ state: "login_required", url: "https://claude.ai/login", title: "Sign in" }),
          probe({ state: "ready", url: CLAUDE_HOME }),
        ],
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<OpenResult>("open_chatbot", {
      chatbot: "claude",
    });
    assert.equal(isError, false);
    assert.equal(data.chatbot, "claude");
    assert.equal(data.status, "ready");
    assert.equal(data.url, CLAUDE_HOME);
    assert.equal(typeof data.tab, "string");
    assert.match(data.message, /ready/i);
    const calls = await h.readBrowseCalls();
    const handoffs = callsOf(calls, "handoff");
    assert.equal(handoffs.length, 1);
    assert.equal(handoffs[0].message, "Sign in to Claude in this tab, then click Continue.");
    assert.equal(await h.readState("claude"), null);
  } finally {
    await h.close();
  }
});

test("open_chatbot handoffs a bot challenge and returns ready", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [],
      handoffs: [{ outcome: "continued" }],
      responses: {
        POLYMIND_PROBE: [
          probe({ state: "bot_challenge", url: GEMINI_HOME, title: "Just a moment" }),
          probe({ state: "ready", url: GEMINI_HOME }),
        ],
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<OpenResult>("open_chatbot", {
      chatbot: "gemini",
    });
    assert.equal(isError, false);
    assert.equal(data.status, "ready");
    const calls = await h.readBrowseCalls();
    const handoffs = callsOf(calls, "handoff");
    assert.equal(handoffs.length, 1);
    assert.equal(handoffs[0].message, "Complete the verification in this tab, then click Continue.");
    assert.equal(await h.readState("gemini"), null);
  } finally {
    await h.close();
  }
});

test("open_chatbot returns bot_challenge when the challenge remains after handoff", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [],
      handoffs: [{ outcome: "continued" }],
      responses: {
        POLYMIND_PROBE: [
          probe({ state: "bot_challenge", url: GEMINI_HOME, title: "Just a moment" }),
          probe({ state: "bot_challenge", url: GEMINI_HOME, title: "Just a moment" }),
        ],
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<OpenResult>("open_chatbot", {
      chatbot: "gemini",
    });
    assert.equal(isError, true);
    assert.equal(data.status, "bot_challenge");
    assert.match(data.hint ?? "", /open_chatbot|verification|challenge/i);
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "handoff").length, 1);
  } finally {
    await h.close();
  }
});

test("ask_panel runs requested chatbots concurrently and resolves the project once", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [
        tab("101", "polymind-claude", CLAUDE_HOME),
        tab("102", "polymind-chatgpt", CHATGPT_HOME),
      ],
      responsesByTab: {
        "101": {
          POLYMIND_PROBE: [probe({ url: CLAUDE_HOME })],
          POLYMIND_SEND: [
            {
              delayMs: 1000,
              json: send({
                url: CLAUDE_THREAD,
                url_before: CLAUDE_HOME,
              }),
            },
          ],
          POLYMIND_POLL: finalPolls("Claude says hi."),
        },
        "102": {
          POLYMIND_PROBE: [
            probe({ url: CHATGPT_HOME, title: "ChatGPT" }),
          ],
          POLYMIND_SEND: [
            {
              delayMs: 1000,
              json: send({
                url: CHATGPT_THREAD,
                title: "ChatGPT",
                url_before: CHATGPT_HOME,
              }),
            },
          ],
          POLYMIND_POLL: finalPolls("ChatGPT says hi.", {
            url: CHATGPT_THREAD,
            title: "ChatGPT",
          }),
        },
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<PanelResult>(
      "ask_panel",
      { chatbots: ["claude", "chatgpt"], prompt: "Compare approaches" },
      { sessionID: "ses_1" },
    );
    assert.equal(isError, false);
    assert.equal(data.overall, "ok", JSON.stringify(data.results));
    assert.equal(data.results.length, 2);
    assert.equal(data.results[0].chatbot, "claude");
    assert.equal(data.results[0].status, "ok");
    assert.equal(data.results[0].response, "Claude says hi.");
    assert.equal(data.results[1].chatbot, "chatgpt");
    assert.equal(data.results[1].status, "ok");
    assert.equal(data.results[1].response, "ChatGPT says hi.");
    assert.equal(data.results[0].project_key, "opencode:proj_1");
    assert.equal(data.results[1].project_key, "opencode:proj_1");

    const calls = await h.readBrowseCalls();
    const sends = callsOf(calls, "execute", "POLYMIND_SEND");
    assert.equal(sends.length, 2);
    const sendIndices = calls
      .map((call, index) =>
        call.kind === "execute" && call.marker === "POLYMIND_SEND" ? index : -1,
      )
      .filter((index) => index >= 0);
    const firstPollIndex = calls.findIndex(
      (call) => call.kind === "execute" && call.marker === "POLYMIND_POLL",
    );
    assert.equal(sendIndices.length, 2);
    assert.ok(firstPollIndex > 0);
    assert.ok(
      sendIndices.every((index) => index < firstPollIndex),
      `both sends should start before any poll: sends at ${sendIndices.join(", ")}, first poll at ${firstPollIndex}`,
    );
    assert.equal((await h.readOpencodeCalls()).length, 1);

    const claudeState = await h.readState("claude");
    const chatgptState = await h.readState("chatgpt");
    assert.equal(claudeState?.thread_url, CLAUDE_THREAD);
    assert.equal(chatgptState?.thread_url, CHATGPT_THREAD);
  } finally {
    await h.close();
  }
});

test("ask_panel returns partial without handoffs when one bot needs login", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [
        tab("101", "polymind-claude", CLAUDE_HOME),
        tab("102", "polymind-chatgpt", CHATGPT_HOME),
      ],
      responsesByTab: {
        "101": {
          POLYMIND_PROBE: [
            probe({ state: "login_required", url: "https://claude.ai/login" }),
          ],
        },
        "102": {
          POLYMIND_PROBE: [probe({ url: CHATGPT_HOME, title: "ChatGPT" })],
          POLYMIND_SEND: [
            send({ url: CHATGPT_THREAD, title: "ChatGPT", url_before: CHATGPT_HOME }),
          ],
          POLYMIND_POLL: finalPolls("ChatGPT answer.", {
            url: CHATGPT_THREAD,
            title: "ChatGPT",
          }),
        },
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<PanelResult>(
      "ask_panel",
      { chatbots: ["claude", "chatgpt"], prompt: "Mixed" },
      { sessionID: "ses_1" },
    );
    assert.equal(isError, false);
    assert.equal(data.overall, "partial");
    assert.equal(data.results[0].status, "login_required");
    assert.match(data.results[0].hint ?? "", /open_chatbot/i);
    assert.equal(data.results[1].status, "ok");
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "handoff").length, 0);
  } finally {
    await h.close();
  }
});

test("ask_panel accepts the full official roster and rejects more than 14 entries", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: false, nextStep: "Run browse serve and pair the extension." },
      tabs: [],
    },
  });
  try {
    const all = [
      "claude",
      "chatgpt",
      "gemini",
      "qwen",
      "zai",
      "deepseek",
      "kimi",
      "kimiai",
      "grok",
      "perplexity",
      "mistral",
      "copilot",
      "aistudio",
      "suno",
    ];
    const { data, isError } = await h.callJson<PanelResult>(
      "ask_panel",
      { chatbots: all, prompt: "All bots" },
      { sessionID: "ses_1" },
    );
    assert.equal(isError, true);
    assert.equal(data.overall, "failed");
    assert.equal(data.results.length, 14);
    assert.deepEqual(
      data.results.map((result) => result.chatbot),
      all,
    );
    assert.ok(data.results.every((result) => result.status === "browser_disconnected"));
    assert.equal((await h.readOpencodeCalls()).length, 1);

    const tooMany = await h.callTool("ask_panel", {
      chatbots: [...all, "claude"],
      prompt: "Too many",
    });
    assert.equal(tooMany.isError, true);
  } finally {
    await h.close();
  }
});

test("ask_panel returns isError true when every chatbot fails", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [
        tab("101", "polymind-claude", CLAUDE_HOME),
        tab("102", "polymind-chatgpt", CHATGPT_HOME),
      ],
      responsesByTab: {
        "101": {
          POLYMIND_PROBE: [
            probe({ state: "login_required", url: "https://claude.ai/login" }),
          ],
        },
        "102": {
          POLYMIND_PROBE: [
            probe({ state: "bot_challenge", url: CHATGPT_HOME, title: "Just a moment" }),
          ],
        },
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<PanelResult>(
      "ask_panel",
      { chatbots: ["claude", "chatgpt"], prompt: "All fail" },
      { sessionID: "ses_1" },
    );
    assert.equal(isError, true);
    assert.equal(data.overall, "failed");
    assert.deepEqual(
      data.results.map((result) => result.status),
      ["login_required", "bot_challenge"],
    );
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "handoff").length, 0);
    assert.equal(callsOf(calls, "execute", "POLYMIND_SEND").length, 0);
  } finally {
    await h.close();
  }
});

test("ask_panel rejects malformed selections before the handler runs", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: false, nextStep: "Run browse serve and pair the extension." },
      tabs: [],
    },
  });
  try {
    const cases: Array<{ name: string; args: Record<string, unknown> }> = [
      {
        name: "selection key not among requested chatbots",
        args: {
          chatbots: ["claude"],
          prompt: "Hello",
          selections: { chatgpt: { thinking: "high" } },
        },
      },
      {
        name: "invalid thinking value inside a selection",
        args: {
          chatbots: ["claude"],
          prompt: "Hello",
          selections: { claude: { thinking: "extreme" } },
        },
      },
      {
        name: "model string longer than 100 chars",
        args: {
          chatbots: ["claude"],
          prompt: "Hello",
          selections: { claude: { model: "x".repeat(101) } },
        },
      },
      {
        name: "duplicate ids in chatbots",
        args: {
          chatbots: ["claude", "claude"],
          prompt: "Hello",
          selections: { claude: { model: "sonnet-5.6" } },
        },
      },
    ];
    for (const testCase of cases) {
      const result = await h.callTool("ask_panel", testCase.args, { sessionID: "ses_1" });
      assert.equal(result.isError, true, testCase.name);
      if (testCase.name === "selection key not among requested chatbots") {
        assert.ok(
          textOf(result).includes(
            'selections key "chatgpt" must be one of the requested chatbots',
          ),
          textOf(result),
        );
      }
      assert.equal(
        (await h.readBrowseCalls()).length,
        0,
        `${testCase.name}: expected zero browse calls`,
      );
      assert.equal(
        (await h.readOpencodeCalls()).length,
        0,
        `${testCase.name}: handler must not run (no project resolution)`,
      );
    }
    for (const id of CHATBOT_IDS) {
      assert.equal(await h.readState(id), null, `no state file for ${id}`);
    }
    await assertNoLockDir(h);
  } finally {
    await h.close();
  }
});

test("ask_panel applies per-chatbot selections before send", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [
        tab("101", "polymind-claude", CLAUDE_HOME),
        tab("102", "polymind-chatgpt", CHATGPT_HOME),
      ],
      responsesByTab: {
        "101": {
          POLYMIND_PROBE: [probe({ url: CLAUDE_HOME })],
          POLYMIND_CONTROLS: [controlsOk()],
          POLYMIND_SEND: [send({ url: CLAUDE_THREAD, url_before: CLAUDE_HOME })],
          POLYMIND_POLL: finalPolls("Claude says hi."),
        },
        "102": {
          POLYMIND_PROBE: [probe({ url: CHATGPT_HOME, title: "ChatGPT" })],
          POLYMIND_CONTROLS: [controlsOk()],
          POLYMIND_SEND: [
            send({ url: CHATGPT_THREAD, title: "ChatGPT", url_before: CHATGPT_HOME }),
          ],
          POLYMIND_POLL: finalPolls("ChatGPT says hi.", {
            url: CHATGPT_THREAD,
            title: "ChatGPT",
          }),
        },
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<PanelResult>(
      "ask_panel",
      {
        chatbots: ["claude", "chatgpt"],
        prompt: "Compare approaches",
        selections: {
          claude: { model: "sonnet-5.6", thinking: "high" },
          chatgpt: { thinking: "high" },
        },
      },
      { sessionID: "ses_1" },
    );
    assert.equal(isError, false);
    assert.equal(data.overall, "ok", JSON.stringify(data.results));
    assert.equal(data.results.length, 2);
    assert.equal(data.results[0].chatbot, "claude");
    assert.equal(data.results[0].status, "ok");
    assert.equal(data.results[1].chatbot, "chatgpt");
    assert.equal(data.results[1].status, "ok");
    assert.equal(data.results[0].project_key, "opencode:proj_1");
    assert.equal(data.results[1].project_key, "opencode:proj_1");
    assert.equal((await h.readOpencodeCalls()).length, 1);

    const calls = await h.readBrowseCalls();
    const markersForTab = (tabId: string): string[] =>
      calls
        .filter((call) => call.kind === "execute" && String(call.tab) === tabId)
        .map((call) => String(call.marker));
    assert.deepEqual(markersForTab("101"), [
      "POLYMIND_PROBE",
      "POLYMIND_CONTROLS",
      "POLYMIND_SEND",
      "POLYMIND_POLL",
      "POLYMIND_POLL",
    ]);
    assert.deepEqual(markersForTab("102"), [
      "POLYMIND_PROBE",
      "POLYMIND_CONTROLS",
      "POLYMIND_SEND",
      "POLYMIND_POLL",
      "POLYMIND_POLL",
    ]);

    assert.equal((await h.readState("claude"))?.thread_url, CLAUDE_THREAD);
    assert.equal((await h.readState("chatgpt"))?.thread_url, CHATGPT_THREAD);
  } finally {
    await h.close();
  }
});

test("ask_panel preflight rejects the whole panel when any selection is invalid", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [
        tab("101", "polymind-claude", CLAUDE_HOME),
        tab("103", "polymind-gemini", GEMINI_HOME),
      ],
      responsesByTab: {
        "101": {
          POLYMIND_PROBE: [probe({ url: CLAUDE_HOME })],
          POLYMIND_CONTROLS: [controlsOk()],
          POLYMIND_SEND: [send({ url: CLAUDE_THREAD, url_before: CLAUDE_HOME })],
          POLYMIND_POLL: finalPolls("Claude says hi."),
        },
        "103": {
          POLYMIND_PROBE: [probe({ url: GEMINI_HOME, title: "Gemini" })],
          POLYMIND_CONTROLS: [controlsOk()],
          POLYMIND_SEND: [
            send({ url: GEMINI_HOME, title: "Gemini", url_before: GEMINI_HOME }),
          ],
          POLYMIND_POLL: finalPolls("Gemini says hi."),
        },
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<PanelResult>(
      "ask_panel",
      {
        chatbots: ["claude", "gemini"],
        prompt: "Compare approaches",
        selections: {
          claude: { model: "sonnet-5.6", thinking: "high" },
          gemini: { thinking: "high" },
        },
      },
      { sessionID: "ses_1" },
    );
    assert.equal(isError, true);
    assert.equal(data.overall, "failed");
    assert.deepEqual(
      data.results.map((result) => result.chatbot),
      ["claude", "gemini"],
    );
    assert.deepEqual(
      data.results.map((result) => result.status),
      ["error", "error"],
    );
    for (const result of data.results) {
      assert.equal(result.url, null);
      assert.equal(result.tab, null);
      assert.equal(result.project_key, "opencode:proj_1");
    }
    assert.equal(
      data.results[0].message,
      "No prompts were sent because another chatbot's selection was rejected.",
    );
    assert.equal(
      data.results[0].hint,
      "Fix the rejected selection or omit it, then retry.",
    );
    assert.match(data.results[1].message ?? "", /does not expose a supported thinking control/);
    assert.match(data.results[1].hint ?? "", /list_chatbots/);

    const calls = await h.readBrowseCalls();
    assert.equal(calls.length, 0, `expected zero browse calls, got ${JSON.stringify(calls)}`);
    assert.equal(await h.readState("claude"), null);
    assert.equal(await h.readState("gemini"), null);
    await assertNoLockDir(h);
  } finally {
    await h.close();
  }
});

test("ask_panel control runtime failure stays per-chatbot", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [
        tab("101", "polymind-claude", CLAUDE_HOME),
        tab("102", "polymind-chatgpt", CHATGPT_HOME),
      ],
      responsesByTab: {
        "101": {
          POLYMIND_PROBE: [probe({ url: CLAUDE_HOME })],
          POLYMIND_CONTROLS: [controlsFailure("not_found", "model")],
          POLYMIND_SEND: [send({ url: CLAUDE_THREAD, url_before: CLAUDE_HOME })],
          POLYMIND_POLL: finalPolls("Claude says hi."),
        },
        "102": {
          POLYMIND_PROBE: [probe({ url: CHATGPT_HOME, title: "ChatGPT" })],
          POLYMIND_CONTROLS: [controlsOk()],
          POLYMIND_SEND: [
            send({ url: CHATGPT_THREAD, title: "ChatGPT", url_before: CHATGPT_HOME }),
          ],
          POLYMIND_POLL: finalPolls("ChatGPT says hi.", {
            url: CHATGPT_THREAD,
            title: "ChatGPT",
          }),
        },
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<PanelResult>(
      "ask_panel",
      {
        chatbots: ["claude", "chatgpt"],
        prompt: "Compare approaches",
        selections: {
          claude: { model: "sonnet-5.6" },
          chatgpt: { thinking: "high" },
        },
      },
      { sessionID: "ses_1" },
    );
    assert.equal(isError, false);
    assert.equal(data.overall, "partial");
    assert.equal(data.results[0].chatbot, "claude");
    assert.equal(data.results[0].status, "error");
    assert.match(data.results[0].message ?? "", /not sent/i);
    assert.ok((data.results[0].message ?? "").includes("not_found"));
    assert.ok((data.results[0].message ?? "").includes("model"));
    assert.equal(data.results[1].chatbot, "chatgpt");
    assert.equal(data.results[1].status, "ok");
    assert.equal(data.results[1].url, CHATGPT_THREAD);

    const calls = await h.readBrowseCalls();
    const markersForTab = (tabId: string): string[] =>
      calls
        .filter((call) => call.kind === "execute" && String(call.tab) === tabId)
        .map((call) => String(call.marker));
    assert.deepEqual(markersForTab("101"), ["POLYMIND_PROBE", "POLYMIND_CONTROLS"]);
    assert.deepEqual(markersForTab("102"), [
      "POLYMIND_PROBE",
      "POLYMIND_CONTROLS",
      "POLYMIND_SEND",
      "POLYMIND_POLL",
      "POLYMIND_POLL",
    ]);
    assert.equal((await h.readState("claude"))?.thread_url ?? null, null);
    assert.equal((await h.readState("chatgpt"))?.thread_url, CHATGPT_THREAD);
  } finally {
    await h.close();
  }
});

test("read_transcript opens a temporary read tab, extracts transcript, closes it, and leaves state/dedicated tab untouched", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [tab("101", "polymind-claude", CLAUDE_THREAD)],
      responses: {
        POLYMIND_PROBE: [probe({ url: CLAUDE_THREAD })],
        POLYMIND_TRANSCRIPT: [transcriptSnapshot(), transcriptSnapshot()],
      },
    },
  });
  try {
    const initial = savedState("proj_1", CLAUDE_THREAD);
    await h.writeState("claude", initial);
    const { data, isError } = await h.callJson<ReadResult>("read_transcript", {
      chatbot: "claude",
      conversation_url: CLAUDE_THREAD,
    }, { sessionID: "ses_1" });
    assert.equal(isError, false);
    assert.equal(data.chatbot, "claude");
    assert.equal(data.status, "ok");
    assert.equal(data.url, CLAUDE_THREAD);
    assert.equal(data.title, "Claude");
    assert.deepEqual(data.messages, [
      { role: "user", text: "Hello" },
      { role: "assistant", text: "Hi there" },
    ]);
    assert.equal(data.message_count, 2);
    assert.equal(data.truncated, false);
    assert.equal(data.original_chars, "Hello".length + "Hi there".length);
    const calls = await h.readBrowseCalls();
    const newTabs = calls.filter((call) => call.kind === "tabs.new");
    assert.equal(newTabs.length, 1);
    assert.deepEqual(newTabs[0].args, [
      "tabs", "--action", "new", "--id", "polymind-read-claude",
      "--url", CLAUDE_THREAD, "--keepOpen", "--group", "polymind",
    ]);
    assert.equal(callsOf(calls, "tabs.close").length, 1);
    assert.equal(calls.some((call) => call.tab === "101"), false);
    assert.deepEqual(await h.readState("claude"), initial);
    assert.equal(await h.readState("chatgpt"), null);
  } finally {
    await h.close();
  }
});

test("read_transcript rejects non-conversation URLs before any browse call", async () => {
  const h = await startHarness();
  try {
    for (const args of [
      { chatbot: "chatgpt", conversation_url: CHATGPT_HOME },
      { chatbot: "chatgpt", conversation_url: CLAUDE_THREAD },
      { chatbot: "chatgpt", conversation_url: "https://chatgpt.com/c/" },
    ]) {
      const { data, isError } = await h.callJson<ReadResult>("read_transcript", args);
      assert.equal(isError, true);
      assert.equal(data.status, "error");
      assert.equal(data.messages.length, 0);
      assert.match(data.hint ?? "", /conversation url/i);
    }
    assert.equal((await h.readBrowseCalls()).length, 0);
    assert.equal(await h.readState("chatgpt"), null);
  } finally {
    await h.close();
  }
});

test("read_transcript truncates long transcripts and reports original metadata", async () => {
  const first = "a".repeat(900);
  const second = "b".repeat(900);
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [],
      responses: {
        POLYMIND_PROBE: [probe({ url: CLAUDE_THREAD })],
        POLYMIND_TRANSCRIPT: [
          transcriptSnapshot({ messages: [{ role: "user", text: first }, { role: "assistant", text: second }] }),
          transcriptSnapshot({ messages: [{ role: "user", text: first }, { role: "assistant", text: second }] }),
        ],
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<ReadResult>("read_transcript", {
      chatbot: "claude",
      conversation_url: CLAUDE_THREAD,
      max_chars: 1000,
    });
    assert.equal(isError, false);
    assert.equal(data.status, "ok");
    assert.equal(data.truncated, true);
    assert.equal(data.message_count, 2);
    assert.equal(data.original_chars, 1800);
    assert.equal(data.messages[0].text, first);
    assert.equal(data.messages[1].text.endsWith("[truncated]"), true);
    assert.equal(data.messages[1].text.length + data.messages[0].text.length <= 1000, true);
  } finally {
    await h.close();
  }
});

test("read_transcript reuses an existing read tab by navigating it", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [
        tab("101", "polymind-claude", CLAUDE_THREAD),
        tab("201", "polymind-read-claude", "https://claude.ai/chat/old"),
      ],
      responses: {
        POLYMIND_PROBE: [probe({ url: CLAUDE_THREAD })],
        POLYMIND_TRANSCRIPT: [transcriptSnapshot(), transcriptSnapshot()],
      },
    },
  });
  try {
    const initial = savedState("proj_1", CLAUDE_THREAD);
    await h.writeState("claude", initial);
    const { data } = await h.callJson<ReadResult>("read_transcript", {
      chatbot: "claude",
      conversation_url: CLAUDE_THREAD,
    });
    assert.equal(data.status, "ok");
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "tabs.new").length, 0);
    const nav = calls.find((call) => call.kind === "navigate");
    assert.ok(nav);
    assert.equal(nav.tab, "201");
    const closes = calls.filter((call) => call.kind === "tabs.close");
    assert.equal(closes.length, 1);
    assert.equal(closes[0].tab, "201");
    assert.equal(calls.some((call) => call.tab === "101"), false);
    assert.deepEqual(await h.readState("claude"), initial);
    const state = await h.readBrowseState();
    const tabs = (state.tabs as Array<Record<string, unknown>>) ?? [];
    assert.equal(tabs.some((candidate) => candidate.id === "polymind-read-claude"), false);
    assert.equal(tabs.some((candidate) => candidate.id === "polymind-claude"), true);
  } finally {
    await h.close();
  }
});

test("read_transcript returns login_required from probe without handoff and closes the temp tab", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [],
      responses: {
        POLYMIND_PROBE: [probe({ state: "login_required", url: "https://claude.ai/login" })],
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<ReadResult>("read_transcript", {
      chatbot: "claude",
      conversation_url: CLAUDE_THREAD,
    });
    assert.equal(isError, true);
    assert.equal(data.status, "login_required");
    assert.match(data.hint ?? "", /open_chatbot/i);
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "handoff").length, 0);
    assert.equal(callsOf(calls, "execute", "POLYMIND_TRANSCRIPT").length, 0);
    assert.equal(callsOf(calls, "tabs.close").length, 1);
  } finally {
    await h.close();
  }
});

test("read_transcript returns bot_challenge from a snapshot without handoff and closes the temp tab", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [],
      responses: {
        POLYMIND_PROBE: [probe({ url: CLAUDE_THREAD })],
        POLYMIND_TRANSCRIPT: [
          transcriptSnapshot({ challenge: true, messages: [], ready: false }),
        ],
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<ReadResult>("read_transcript", {
      chatbot: "claude",
      conversation_url: CLAUDE_THREAD,
    });
    assert.equal(isError, true);
    assert.equal(data.status, "bot_challenge");
    assert.match(data.hint ?? "", /open_chatbot/i);
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "handoff").length, 0);
    assert.equal(callsOf(calls, "tabs.close").length, 1);
  } finally {
    await h.close();
  }
});

test("read_transcript returns login_required from a snapshot without handoff and closes the temp tab", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [],
      responses: {
        POLYMIND_PROBE: [probe({ url: CLAUDE_THREAD })],
        POLYMIND_TRANSCRIPT: [
          transcriptSnapshot({ login: true, messages: [], ready: false }),
        ],
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<ReadResult>("read_transcript", {
      chatbot: "claude",
      conversation_url: CLAUDE_THREAD,
    });
    assert.equal(isError, true);
    assert.equal(data.status, "login_required");
    assert.match(data.hint ?? "", /open_chatbot/i);
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "handoff").length, 0);
    assert.equal(callsOf(calls, "tabs.close").length, 1);
  } finally {
    await h.close();
  }
});

test("read_transcript aborts early when the page redirects away from the conversation", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [tab("101", "polymind-claude", CLAUDE_THREAD)],
      responses: {
        POLYMIND_PROBE: [probe({ url: CLAUDE_THREAD })],
        POLYMIND_TRANSCRIPT: [
          transcriptSnapshot({ url: "https://claude.ai/", messages: [] }),
        ],
      },
    },
  });
  try {
    const initial = savedState("proj_1", CLAUDE_THREAD);
    await h.writeState("claude", initial);
    const { data, isError } = await h.callJson<ReadResult>("read_transcript", {
      chatbot: "claude",
      conversation_url: CLAUDE_THREAD,
    });
    assert.equal(isError, true);
    assert.equal(data.status, "error");
    assert.equal(data.url, "https://claude.ai/");
    assert.match(data.hint ?? "", /conversation/i);
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "execute", "POLYMIND_TRANSCRIPT").length, 1);
    assert.equal(callsOf(calls, "tabs.close").length, 1);
    assert.equal(calls.some((call) => call.tab === "101"), false);
    assert.deepEqual(await h.readState("claude"), initial);
    const state = await h.readBrowseState();
    const tabs = (state.tabs as Array<Record<string, unknown>>) ?? [];
    assert.equal(tabs.some((candidate) => candidate.id === "polymind-read-claude"), false);
    assert.equal(tabs.some((candidate) => candidate.id === "polymind-claude"), true);
  } finally {
    await h.close();
  }
});

test("read_transcript aborts early when the page reports a site error", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [],
      responses: {
        POLYMIND_PROBE: [probe({ url: CLAUDE_THREAD })],
        POLYMIND_TRANSCRIPT: [
          transcriptSnapshot({ error_text: "Something went wrong", messages: [] }),
        ],
      },
    },
  });
  try {
    const { data, isError } = await h.callJson<ReadResult>("read_transcript", {
      chatbot: "claude",
      conversation_url: CLAUDE_THREAD,
    });
    assert.equal(isError, true);
    assert.equal(data.status, "error");
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "execute", "POLYMIND_TRANSCRIPT").length, 1);
    assert.equal(callsOf(calls, "tabs.close").length, 1);
  } finally {
    await h.close();
  }
});

test("read_transcript returns browser_disconnected without opening a tab or writing state", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: false, nextStep: "Run browse serve and pair the extension." },
      tabs: [],
    },
  });
  try {
    const { data, isError } = await h.callJson<ReadResult>("read_transcript", {
      chatbot: "claude",
      conversation_url: CLAUDE_THREAD,
    });
    assert.equal(isError, true);
    assert.equal(data.status, "browser_disconnected");
    assert.match(data.hint ?? "", /browse serve/i);
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "tabs.new").length, 0);
    assert.equal(callsOf(calls, "execute").length, 0);
    assert.equal(await h.readState("claude"), null);
  } finally {
    await h.close();
  }
});

test("read_transcript returns busy when another process holds the chatbot lock", async () => {
  const h = await startHarness({
    env: { POLYMIND_READ_TIMEOUT_MS: "1200" },
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [tab("101", "polymind-claude", CLAUDE_THREAD)],
      responses: {
        POLYMIND_PROBE: [probe({ url: CLAUDE_THREAD })],
        POLYMIND_TRANSCRIPT: [transcriptSnapshot(), transcriptSnapshot()],
      },
    },
  });
  try {
    const initial = savedState("proj_1", CLAUDE_THREAD);
    await h.writeState("claude", initial);
    await fs.mkdir(path.join(h.stateDir, "locks"), { recursive: true });
    await fs.writeFile(
      path.join(h.stateDir, "locks", "claude.lock"),
      JSON.stringify({
        pid: process.pid,
        token: "other-process",
        created_at: new Date().toISOString(),
      }),
      "utf8",
    );
    const started = Date.now();
    const { data, isError } = await h.callJson<ReadResult>("read_transcript", {
      chatbot: "claude",
      conversation_url: CLAUDE_THREAD,
      timeout_seconds: 15,
    });
    const elapsed = Date.now() - started;
    assert.equal(isError, true);
    assert.equal(data.status, "busy");
    assert.ok(elapsed < 3000, `busy should stop near the budget, took ${elapsed} ms`);
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "tabs.new").length, 0);
    assert.equal(callsOf(calls, "execute").length, 0);
    assert.equal(callsOf(calls, "navigate").length, 0);
    assert.equal(callsOf(calls, "tabs.close").length, 0);
    assert.equal(callsOf(calls, "handoff").length, 0);
    assert.equal(calls.some((call) => call.tab === "101"), false);
    assert.deepEqual(await h.readState("claude"), initial);
  } finally {
    await h.close();
  }
});

test("read_transcript reports transcript execute failures and still closes the temp tab", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [tab("101", "polymind-claude", CLAUDE_THREAD)],
      responses: {
        POLYMIND_PROBE: [probe({ url: CLAUDE_THREAD })],
        POLYMIND_TRANSCRIPT: [{ exitCode: 1, stderr: "Error: boom\n" }],
      },
    },
  });
  try {
    const initial = savedState("proj_1", CLAUDE_THREAD);
    await h.writeState("claude", initial);
    const { data, isError } = await h.callJson<ReadResult>("read_transcript", {
      chatbot: "claude",
      conversation_url: CLAUDE_THREAD,
    });
    assert.equal(isError, true);
    assert.equal(data.status, "error");
    assert.match(data.message ?? "", /boom/);
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "tabs.close").length, 1);
    assert.equal(calls.some((call) => call.tab === "101"), false);
    assert.deepEqual(await h.readState("claude"), initial);
    const state = await h.readBrowseState();
    const tabs = (state.tabs as Array<Record<string, unknown>>) ?? [];
    assert.equal(tabs.some((candidate) => candidate.id === "polymind-read-claude"), false);
    assert.equal(tabs.some((candidate) => candidate.id === "polymind-claude"), true);
  } finally {
    await h.close();
  }
});

test("read_transcript times out and closes the temporary read tab within the budget", async () => {
  const h = await startHarness({
    env: { POLYMIND_READ_TIMEOUT_MS: "1200" },
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [tab("101", "polymind-claude", CLAUDE_THREAD)],
      responses: {
        POLYMIND_PROBE: [probe({ url: CLAUDE_THREAD })],
      },
      defaultResponses: {
        POLYMIND_TRANSCRIPT: transcriptSnapshot({ messages: [] }),
      },
    },
  });
  try {
    const initial = savedState("proj_1", CLAUDE_THREAD);
    await h.writeState("claude", initial);
    const started = Date.now();
    const { data, isError } = await h.callJson<ReadResult>("read_transcript", {
      chatbot: "claude",
      conversation_url: CLAUDE_THREAD,
      timeout_seconds: 15,
    });
    const elapsed = Date.now() - started;
    assert.equal(isError, true);
    assert.equal(data.status, "timeout");
    assert.ok(elapsed < 4000, `timeout should stop near the budget, took ${elapsed} ms`);
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "tabs.close").length, 1);
    assert.equal(calls.some((call) => call.tab === "101"), false);
    assert.deepEqual(await h.readState("claude"), initial);
    const state = await h.readBrowseState();
    const tabs = (state.tabs as Array<Record<string, unknown>>) ?? [];
    assert.equal(tabs.some((candidate) => candidate.id === "polymind-read-claude"), false);
    assert.equal(tabs.some((candidate) => candidate.id === "polymind-claude"), true);
  } finally {
    await h.close();
  }
});

test("read_transcript closes the temporary read tab when a transcript execute hangs past its deadline", async () => {
  const h = await startHarness({
    env: { POLYMIND_READ_TIMEOUT_MS: "2000" },
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [tab("101", "polymind-claude", CLAUDE_THREAD)],
      responses: {
        POLYMIND_PROBE: [probe({ url: CLAUDE_THREAD })],
        POLYMIND_TRANSCRIPT: [{ delayMs: 60000, json: transcriptSnapshot({ messages: [] }) }],
      },
    },
  });
  try {
    const initial = savedState("proj_1", CLAUDE_THREAD);
    await h.writeState("claude", initial);
    const started = Date.now();
    const { data, isError } = await h.callJson<ReadResult>("read_transcript", {
      chatbot: "claude",
      conversation_url: CLAUDE_THREAD,
      timeout_seconds: 15,
    });
    const elapsed = Date.now() - started;
    assert.equal(isError, true);
    assert.equal(data.status, "timeout");
    assert.ok(elapsed < 2300, `hung execute should finish near the 2000ms budget, took ${elapsed} ms`);
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "execute", "POLYMIND_TRANSCRIPT").length, 1);
    assert.equal(callsOf(calls, "tabs.close").length, 1);
    assert.equal(calls.some((call) => call.tab === "101"), false);
    assert.deepEqual(await h.readState("claude"), initial);
    const state = await h.readBrowseState();
    const tabs = (state.tabs as Array<Record<string, unknown>>) ?? [];
    assert.equal(tabs.some((candidate) => candidate.id === "polymind-read-claude"), false);
    assert.equal(tabs.some((candidate) => candidate.id === "polymind-claude"), true);
  } finally {
    await h.close();
  }
});
