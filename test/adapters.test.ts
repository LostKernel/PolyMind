import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildPollScript,
  buildProbeScript,
  buildSendScript,
  buildUrlScript,
  type PollSnapshot,
  type ProbeResult,
  type SendResult,
} from "../src/adapters.js";
import { CHATBOT_IDS, type ChatbotId } from "../src/chatbots.js";

function extractConfig(script: string): Record<string, unknown> {
  const line = script
    .split(/\r?\n/)
    .find((candidate) => candidate.startsWith("const CONFIG = ") && candidate.endsWith(";"));
  assert.ok(line, "generated script should contain a single-line CONFIG literal");
  return JSON.parse(line.slice("const CONFIG = ".length, -1)) as Record<string, unknown>;
}

type AsyncBody = (page: unknown) => Promise<unknown>;
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as new (
  ...args: string[]
) => AsyncBody;

async function runGeneratedScript(script: string, page: unknown): Promise<unknown> {
  const fn = new AsyncFunction("page", script);
  return await fn(page);
}

interface FakeSendPageOptions {
  baseline?: { count: number; text: string };
  sendVisible?: boolean;
  sendDisabled?: boolean;
}

function makeFakeSendPage(opts: FakeSendPageOptions = {}) {
  const calls = {
    fills: [] as Array<{ selector: string; value: string }>,
    clicks: [] as string[],
    waits: [] as number[],
  };
  const page = {
    evaluate: async (_fn: unknown, _arg: unknown) => opts.baseline ?? { count: 1, text: "old" },
    url: () => "https://claude.ai/chat/c1",
    title: async () => "Claude",
    waitForTimeout: async (ms: number) => {
      calls.waits.push(ms);
    },
    locator: (selector: string) => {
      const loc = {
        first: () => loc,
        waitFor: async () => {
          if (/send/i.test(selector) && opts.sendVisible === false) {
            throw new Error("not visible");
          }
        },
        fill: async (value: string) => {
          calls.fills.push({ selector, value });
        },
        isDisabled: async () => Boolean(opts.sendDisabled),
        click: async () => {
          calls.clicks.push(selector);
        },
      };
      return loc;
    },
  };
  return { page, calls };
}

test("each builder emits its marker and a valid config literal", () => {
  for (const id of CHATBOT_IDS) {
    const probe = buildProbeScript(id);
    assert.ok(probe.includes("/* POLYMIND_PROBE */"));
    assert.match(probe, /page\.evaluate\(/);
    assert.equal(extractConfig(probe).id, id);

    const send = buildSendScript(id, "hello");
    assert.ok(send.includes("/* POLYMIND_SEND */"));
    assert.equal(extractConfig(send).prompt, "hello");

    const poll = buildPollScript(id);
    assert.ok(poll.includes("/* POLYMIND_POLL */"));
    assert.match(poll, /page\.evaluate\(/);
    assert.equal(extractConfig(poll).id, id);

    const url = buildUrlScript(id);
    assert.ok(url.includes("/* POLYMIND_URL */"));
    assert.match(url, /page\.evaluate\(/);
    assert.equal(extractConfig(url).id, id);
  }
});

test("send prompt is JSON-escaped and never raw-interpolated", async () => {
  const prompt =
    'Quote " and `backtick` and ${process.exit(1)} and </script>\nline two \\ slash \u2028 sep; semi';
  const script = buildSendScript("claude", prompt);

  assert.equal(script.includes("</script>"), false);
  assert.equal(script.includes("`"), false);
  assert.equal(script.includes("${"), false);
  assert.equal(script.includes("\nline two"), false);
  assert.equal(script.includes(prompt), false);

  const config = extractConfig(script);
  assert.equal(config.prompt, prompt);

  const fake = makeFakeSendPage({ baseline: { count: 2, text: "Earlier answer" } });
  const result = (await runGeneratedScript(script, fake.page)) as SendResult;
  assert.deepEqual(result, {
    sent: true,
    url: "https://claude.ai/chat/c1",
    title: "Claude",
    url_before: "https://claude.ai/chat/c1",
    baseline_count: 2,
    baseline_text: "Earlier answer",
  });
  assert.deepEqual(fake.calls.fills, [
    { selector: '[data-testid="chat-input"]', value: prompt },
  ]);
  assert.deepEqual(fake.calls.clicks, ['[data-testid="chat-input-send"]']);
});

test("send script submits at most once and reports a disabled send button", async () => {
  for (const id of CHATBOT_IDS) {
    const script = buildSendScript(id, "hello");
    assert.match(script, /page\.locator\(/);
    assert.match(script, /\.fill\(/);
    const submitCalls = script.match(/\.(click|press)\(/g) ?? [];
    assert.equal(submitCalls.length, 1, `${id} send script must have one submit path`);
  }

  const fake = makeFakeSendPage({ sendDisabled: true, baseline: { count: 0, text: "" } });
  const result = (await runGeneratedScript(
    buildSendScript("claude", "hello"),
    fake.page,
  )) as SendResult;
  assert.equal(result.sent, false);
  assert.equal(result.reason, "send button disabled");
  assert.equal(fake.calls.fills.length, 1);
  assert.equal(fake.calls.clicks.length, 0);
});

test("poll scripts are read-only and contain no input side effects", () => {
  for (const id of CHATBOT_IDS) {
    for (const script of [buildPollScript(id), buildUrlScript(id)]) {
      assert.equal(script.includes(".fill("), false);
      assert.equal(script.includes(".click("), false);
      assert.equal(script.includes(".press("), false);
      assert.equal(script.includes(".type("), false);
      assert.equal(script.includes("page.locator"), false);
    }
  }
});

test("Claude config uses the live-verified selectors and streaming attribute", () => {
  const config = extractConfig(buildProbeScript("claude"));
  assert.equal(config.composer, '[data-testid="chat-input"]');
  assert.equal(config.send, '[data-testid="chat-input-send"]');
  assert.equal(config.assistant, '[data-testid="assistant-message"]');
  assert.equal(config.streamingAttr, "data-is-streaming");
  assert.equal(config.assistantText, ".standard-markdown");
});

test("ChatGPT and Gemini configs use the live-calibrated selectors", () => {
  const chatgpt = extractConfig(buildProbeScript("chatgpt"));
  assert.equal(chatgpt.composer, '#prompt-textarea, div.ProseMirror[contenteditable="true"]');
  assert.match(String(chatgpt.send), /button\[aria-label="Send"\]/);
  assert.match(String(chatgpt.send), /data-testid="send-button"/);
  assert.match(String(chatgpt.assistant), /\[data-chatgpt-assistant-response\]/);
  assert.match(String(chatgpt.assistant), /data-message-author-role="assistant"/);
  assert.match(String(chatgpt.assistantText), /data-markdown-text-style="assistant-message"/);
  assert.match(String(chatgpt.assistantText), /\.markdown/);
  assert.ok((chatgpt.stopSelectors as string[]).some((s) => s.includes("Stop")));
  assert.equal(chatgpt.fallbackToMessageText, false);

  const gemini = extractConfig(buildProbeScript("gemini"));
  assert.equal(gemini.composer, 'rich-textarea [contenteditable="true"]');
  assert.equal(gemini.send, 'button[aria-label*="Send"]');
  assert.equal(gemini.assistant, "model-response");
  assert.equal(gemini.assistantText, "message-content");
  assert.ok((gemini.stopSelectors as string[]).some((s) => s.includes("Stop")));
  assert.equal(gemini.fallbackToMessageText, false);
});

test("assistant extraction never falls back to wrapper chrome", () => {
  for (const id of CHATBOT_IDS) {
    const config = extractConfig(buildProbeScript(id));
    assert.ok(
      typeof config.assistantText === "string" && config.assistantText.length > 0,
      `${id} must define assistantText`,
    );
    assert.equal(config.fallbackToMessageText, false, `${id} must not fall back to wrapper text`);
  }
});

test("probe scripts wait briefly for the composer before evaluating the page", async () => {
  for (const id of CHATBOT_IDS) {
    const probe = buildProbeScript(id);
    assert.match(probe, /page\.locator\(CONFIG\.composer\)\.first\(\)\.waitFor\(/);
  }
});

test("probe and poll scripts execute through page.evaluate with the site config", async () => {
  for (const id of CHATBOT_IDS) {
    let seenConfig: Record<string, unknown> | undefined;
    const probeStub: ProbeResult = {
      state: "ready",
      url: "https://example.test/",
      title: "Example",
      streaming: false,
    };
    let waitedForComposer = false;
    const probePage = {
      locator: (selector: string) => ({
        first: () => ({
          waitFor: async (opts: { state?: string; timeout?: number }) => {
            assert.ok(selector.length > 0);
            assert.equal(opts.state, "visible");
            waitedForComposer = true;
          },
        }),
      }),
      evaluate: async (fn: unknown, arg: unknown) => {
        assert.equal(typeof fn, "function");
        seenConfig = arg as Record<string, unknown>;
        return probeStub;
      },
    };
    const probe = await runGeneratedScript(buildProbeScript(id), probePage);
    assert.deepEqual(probe, probeStub);
    assert.equal(seenConfig?.id, id);
    assert.equal(waitedForComposer, true);

    const pollStub: PollSnapshot = {
      url: "https://example.test/",
      title: "Example",
      count: 1,
      assistant_text: "hello",
      streaming: false,
      stop_visible: false,
      challenge: false,
      login: false,
      error_text: "",
      ready: true,
    };
    const pollPage = {
      evaluate: async (fn: unknown, arg: unknown) => {
        assert.equal(typeof fn, "function");
        seenConfig = arg as Record<string, unknown>;
        return pollStub;
      },
    };
    const poll = await runGeneratedScript(buildPollScript(id), pollPage);
    assert.deepEqual(poll, pollStub);
    assert.equal(seenConfig?.id, id);
  }
});

test("ChatbotId union is covered by the adapter table", () => {
  const ids: ChatbotId[] = ["claude", "chatgpt", "gemini"];
  for (const id of ids) {
    assert.equal(extractConfig(buildProbeScript(id)).id, id);
  }
});
