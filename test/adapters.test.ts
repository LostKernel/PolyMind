import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildPollScript,
  buildProbeScript,
  buildSendScript,
  buildTranscriptScript,
  buildUrlScript,
  type PollSnapshot,
  type ProbeResult,
  type SendResult,
  type TranscriptSnapshot,
} from "../src/adapters.js";
import { CHATBOT_IDS, CHATBOTS, type ChatbotId } from "../src/chatbots.js";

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

interface FakeElementOptions {
  classes?: string[];
  attrs?: Record<string, string>;
  text?: string;
  overflowY?: string;
  scrollTop?: number;
  scrollHeight?: number;
  clientHeight?: number;
}

function parseAttrSelector(inner: string): {
  name: string;
  operator?: string;
  value?: string;
  ignoreCase?: boolean;
} | null {
  const match =
    /^([a-zA-Z0-9_-]+)(?:\s*([*^$~|]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\s\]]+))(?:\s+([iI]))?)?$/.exec(
      inner.trim(),
    );
  if (!match) return null;
  return {
    name: match[1].toLowerCase(),
    operator: match[2],
    value: match[3] ?? match[4] ?? match[5] ?? "",
    ignoreCase: Boolean(match[6]),
  };
}

function splitComplexSelector(
  selector: string,
): { compounds: string[]; combinators: Array<" " | ">"> } | null {
  const compounds: string[] = [];
  const combinators: Array<" " | ">"> = [];
  let buffer = "";
  let bracket = 0;
  let quote = "";
  let index = 0;
  while (index < selector.length) {
    const ch = selector[index];
    if (quote) {
      buffer += ch;
      if (ch === quote) quote = "";
      index += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      buffer += ch;
      index += 1;
      continue;
    }
    if (ch === "[") bracket += 1;
    if (ch === "]") bracket = Math.max(0, bracket - 1);
    if (bracket === 0 && (ch === ">" || /\s/.test(ch))) {
      let combinator: " " | ">" = " ";
      while (index < selector.length) {
        const next = selector[index];
        if (next === ">") combinator = ">";
        else if (!/\s/.test(next)) break;
        index += 1;
      }
      if (buffer.trim()) {
        compounds.push(buffer.trim());
        buffer = "";
        combinators.push(combinator);
      }
      continue;
    }
    buffer += ch;
    index += 1;
  }
  if (buffer.trim()) compounds.push(buffer.trim());
  if (compounds.length === 0) return null;
  if (combinators.length >= compounds.length) combinators.length = compounds.length - 1;
  return { compounds, combinators };
}

function matchesComplexSelector(el: FakeElement, selector: string): boolean {
  const parsed = splitComplexSelector(selector);
  if (!parsed) return false;
  const matchAt = (node: FakeElement | null, index: number, stopAt: FakeElement | null): boolean => {
    if (!node || node === stopAt) return false;
    if (!matchesSimpleSelector(node, parsed.compounds[index])) return false;
    if (index === 0) return true;
    const combinator = parsed.combinators[index - 1];
    if (combinator === ">") {
      return matchAt(node.parentElement, index - 1, stopAt);
    }
    let parent = node.parentElement;
    while (parent && parent !== stopAt) {
      if (matchAt(parent, index - 1, stopAt)) return true;
      parent = parent.parentElement;
    }
    return false;
  };
  return matchAt(el, parsed.compounds.length - 1, null);
}

function matchesSimpleSelector(el: FakeElement, selector: string): boolean {
  let rest = selector.trim();
  if (!rest) return false;
  const tag = /^[a-zA-Z][a-zA-Z0-9-]*/.exec(rest);
  if (tag) {
    if (el.tag.toLowerCase() !== tag[0].toLowerCase()) return false;
    rest = rest.slice(tag[0].length);
  }
  while (rest.length > 0) {
    if (rest.startsWith(".")) {
      const match = /^\.([a-zA-Z0-9_-]+)/.exec(rest);
      if (!match || !el.classes.includes(match[1])) return false;
      rest = rest.slice(match[0].length);
      continue;
    }
    if (rest.startsWith("#")) {
      const match = /^#([a-zA-Z0-9_-]+)/.exec(rest);
      if (!match || el.attrs.id !== match[1]) return false;
      rest = rest.slice(match[0].length);
      continue;
    }
    if (rest.startsWith("[")) {
      let quote = "";
      let end = -1;
      for (let i = 1; i < rest.length; i += 1) {
        const ch = rest[i];
        if (quote) {
          if (ch === quote) quote = "";
        } else if (ch === '"' || ch === "'") {
          quote = ch;
        } else if (ch === "]") {
          end = i;
          break;
        }
      }
      if (end === -1) return false;
      const parsed = parseAttrSelector(rest.slice(1, end));
      if (!parsed) return false;
      let actual = parsed.name === "class" ? el.classes.join(" ") : (el.attrs[parsed.name] ?? "");
      if (parsed.name === "class" || parsed.name === "id") {
        if (parsed.name === "class" && !el.attrs.class && el.classes.length === 0) actual = "";
        if (parsed.name === "id") actual = el.attrs.id ?? "";
      } else if (!(parsed.name in el.attrs)) {
        if (parsed.operator === undefined) return false;
      }
      let expected = parsed.value ?? "";
      if (parsed.operator === undefined) {
        if (!(parsed.name in el.attrs) && el.classes.length === 0) return false;
      } else {
        if (parsed.ignoreCase) {
          actual = actual.toLowerCase();
          expected = expected.toLowerCase();
        }
        if (parsed.operator === "=" && actual !== expected) return false;
        if (parsed.operator === "*=" && !actual.includes(expected)) return false;
        if (parsed.operator === "^=" && !actual.startsWith(expected)) return false;
        if (parsed.operator === "$=" && !actual.endsWith(expected)) return false;
        if (parsed.operator === "~=" && !actual.split(/\s+/).includes(expected)) return false;
        if (parsed.operator === "|=" && actual !== expected && !actual.startsWith(`${expected}-`)) {
          return false;
        }
      }
      rest = rest.slice(end + 1);
      continue;
    }
    return false;
  }
  return true;
}

class FakeElement {
  readonly tag: string;
  readonly classes: string[];
  readonly attrs: Record<string, string>;
  readonly ownText: string;
  readonly children: FakeElement[] = [];
  parentElement: FakeElement | null = null;
  readonly overflowY: string;
  scrollTop: number;
  readonly scrollHeight: number;
  readonly clientHeight: number;
  readonly display = "block";
  readonly visibility = "visible";
  readonly opacity = "1";
  order = 0;

  constructor(tag: string, opts: FakeElementOptions = {}) {
    this.tag = tag;
    this.classes = opts.classes ?? [];
    this.attrs = opts.attrs ?? {};
    this.ownText = opts.text ?? "";
    this.overflowY = opts.overflowY ?? "visible";
    this.scrollTop = opts.scrollTop ?? 0;
    this.scrollHeight = opts.scrollHeight ?? 0;
    this.clientHeight = opts.clientHeight ?? 0;
  }

  append(...children: FakeElement[]): FakeElement {
    for (const child of children) {
      child.parentElement = this;
      this.children.push(child);
    }
    return this;
  }

  get innerText(): string {
    const parts: string[] = [];
    if (this.ownText) parts.push(this.ownText);
    for (const child of this.children) {
      const text = child.innerText;
      if (text) parts.push(text);
    }
    return parts.join("\n");
  }

  getBoundingClientRect(): { width: number; height: number } {
    return { width: 10, height: 10 };
  }

  getAttribute(name: string): string | null {
    if (name === "class") return this.classes.join(" ");
    return this.attrs[name] ?? null;
  }

  contains(node: FakeElement): boolean {
    for (const child of this.children) {
      if (child === node || child.contains(node)) return true;
    }
    return false;
  }

  matches(selector: string): boolean {
    return selector
      .split(",")
      .some((part) => matchesComplexSelector(this, part.trim()));
  }

  querySelectorAll(selector: string): FakeElement[] {
    const out: FakeElement[] = [];
    const walk = (node: FakeElement): void => {
      for (const child of node.children) {
        if (child.matches(selector)) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }

  compareDocumentPosition(other: FakeElement): number {
    if (this === other) return 0;
    return other.order > this.order ? 4 : 2;
  }
}

class FakeDocument {
  readonly title: string;
  readonly href: string;
  readonly body: FakeElement;
  readonly documentElement: FakeElement;

  constructor(opts: { title?: string; href: string; children: FakeElement[] }) {
    this.title = opts.title ?? "Test Chat";
    this.href = opts.href;
    this.body = new FakeElement("body");
    this.body.append(...opts.children);
    this.documentElement = new FakeElement("html");
    this.documentElement.parentElement = null;
    this.documentElement.append(this.body);
    let order = 0;
    const assign = (node: FakeElement): void => {
      node.order = order++;
      for (const child of node.children) assign(child);
    };
    assign(this.body);
  }

  querySelectorAll(selector: string): FakeElement[] {
    return this.body.querySelectorAll(selector);
  }
}

async function runWithFakeDom<T>(script: string, doc: FakeDocument): Promise<T> {
  const globals = globalThis as unknown as Record<string, unknown>;
  const previous = {
    document: globals.document,
    location: globals.location,
    getComputedStyle: globals.getComputedStyle,
  };
  const fakePage = {
    evaluate: async (fn: unknown, arg: unknown) => {
      globals.document = doc;
      globals.location = { href: doc.href };
      globals.getComputedStyle = (el: FakeElement) => ({
        display: el.display,
        visibility: el.visibility,
        opacity: el.opacity,
        overflowY: el.overflowY,
      });
      try {
        return await (fn as (cfg: unknown) => unknown)(arg);
      } finally {
        for (const [key, value] of Object.entries(previous)) {
          if (value === undefined) delete globals[key];
          else globals[key] = value;
        }
      }
    },
  };
  return (await runGeneratedScript(script, fakePage)) as T;
}

async function runTranscriptInFakeDom(
  chatbot: ChatbotId,
  doc: FakeDocument,
): Promise<TranscriptSnapshot> {
  return runWithFakeDom<TranscriptSnapshot>(buildTranscriptScript(chatbot), doc);
}

async function runPollInFakeDom(chatbot: ChatbotId, doc: FakeDocument): Promise<PollSnapshot> {
  return runWithFakeDom<PollSnapshot>(buildPollScript(chatbot), doc);
}

function el(tag: string, opts: FakeElementOptions = {}, ...children: FakeElement[]): FakeElement {
  return new FakeElement(tag, opts).append(...children);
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

    const transcript = buildTranscriptScript(id);
    assert.ok(transcript.includes("/* POLYMIND_TRANSCRIPT */"));
    assert.match(transcript, /page\.evaluate\(/);
    assert.equal(extractConfig(transcript).id, id);
  }
});

test("every site config defines user and userText selectors", () => {
  for (const id of CHATBOT_IDS) {
    const config = extractConfig(buildProbeScript(id));
    assert.ok(typeof config.user === "string" && config.user.length > 0, `${id} user`);
    assert.ok(typeof config.userText === "string" && config.userText.length > 0, `${id} userText`);
  }
  assert.equal(extractConfig(buildProbeScript("claude")).user, '[data-testid="user-message"]');
  assert.equal(
    extractConfig(buildProbeScript("gemini")).user,
    'user-query, section[data-test-id="user-query"]',
  );
  assert.equal(extractConfig(buildProbeScript("gemini")).userText, ".query-text-line");
  assert.equal(extractConfig(buildProbeScript("deepseek")).user, ".ds-message:not(:has(.ds-markdown))");
  assert.equal(extractConfig(buildProbeScript("aistudio")).user, ".chat-turn-container.user");
});

test("transcript script extracts ordered roles, dedupes wrappers, and scrolls lazy history", async () => {
  for (const id of CHATBOT_IDS) {
    const script = buildTranscriptScript(id);
    assert.match(script, /transcriptMessages/);
    assert.match(script, /extractUserText/);
    assert.match(script, /scrollTranscriptTop/);
    assert.match(script, /compareDocumentPosition/);
    assert.match(script, /role: "user"/);
    assert.match(script, /role: "assistant"/);
    const stub: TranscriptSnapshot = {
      url: "https://example.test/chat/c1",
      title: "Example",
      messages: [
        { role: "user", text: "hello" },
        { role: "assistant", text: "hi" },
      ],
      challenge: false,
      login: false,
      error_text: "",
      ready: true,
    };
    let seenConfig: Record<string, unknown> | undefined;
    const page = {
      evaluate: async (fn: unknown, arg: unknown) => {
        assert.equal(typeof fn, "function");
        seenConfig = arg as Record<string, unknown>;
        return stub;
      },
    };
    assert.deepEqual(await runGeneratedScript(script, page), stub);
    assert.equal(seenConfig?.id, id);
  }
});

test("transcript script dedupes nested wrappers in document order and drops empty messages", async () => {
  const scroll = el("div", { overflowY: "auto", scrollTop: 40, scrollHeight: 100, clientHeight: 10 });
  const firstUser = el(
    "div",
    { attrs: { "data-testid": "user-message" } },
    el(
      "div",
      { attrs: { "data-testid": "user-message" } },
      el("p", { classes: ["whitespace-pre-wrap"], text: "First question" }),
    ),
  );
  const firstAssistant = el(
    "div",
    { attrs: { "data-testid": "assistant-message" }, text: "Copy Regenerate" },
    el(
      "div",
      { attrs: { "data-testid": "assistant-message" } },
      el("div", { classes: ["standard-markdown"], text: "First answer" }),
    ),
  );
  const emptyUser = el(
    "div",
    { attrs: { "data-testid": "user-message" } },
    el("p", { classes: ["whitespace-pre-wrap"], text: "   " }),
  );
  const emptyAssistant = el("div", {
    attrs: { "data-testid": "assistant-message" },
    text: "Chrome only",
  });
  const secondUser = el(
    "div",
    { attrs: { "data-testid": "user-message" } },
    el("p", { classes: ["whitespace-pre-wrap"], text: "Second question" }),
  );
  const secondAssistant = el(
    "div",
    { attrs: { "data-testid": "assistant-message" } },
    el("div", { classes: ["standard-markdown"], text: "Second answer" }),
  );
  scroll.append(
    firstUser,
    firstAssistant,
    emptyUser,
    emptyAssistant,
    secondUser,
    secondAssistant,
  );
  const doc = new FakeDocument({
    href: "https://claude.ai/chat/c1",
    children: [scroll, el("div", { attrs: { "data-testid": "chat-input" } })],
  });

  const snap = await runTranscriptInFakeDom("claude", doc);
  assert.equal(snap.url, "https://claude.ai/chat/c1");
  assert.equal(snap.title, "Test Chat");
  assert.equal(snap.ready, true);
  assert.equal(snap.login, false);
  assert.equal(snap.challenge, false);
  assert.equal(snap.error_text, "");
  assert.deepEqual(snap.messages, [
    { role: "user", text: "First question" },
    { role: "assistant", text: "First answer" },
    { role: "user", text: "Second question" },
    { role: "assistant", text: "Second answer" },
  ]);
  assert.equal(scroll.scrollTop, 0);
});

test("transcript script supports self-matching userText and dedupes nested text matches", async () => {
  const qwenScroll = el("div", {
    overflowY: "auto",
    scrollTop: 30,
    scrollHeight: 100,
    clientHeight: 10,
  });
  const qwenUser = el("div", {
    classes: ["qwen-chat-message-user"],
    text: "Self matched prompt",
  });
  const qwenAssistant = el(
    "div",
    { classes: ["qwen-chat-message-assistant"], text: "Chrome" },
    el("div", { classes: ["custom-qwen-markdown"], text: "Qwen answer" }),
  );
  qwenScroll.append(qwenUser, qwenAssistant);
  const qwenDoc = new FakeDocument({
    href: "https://chat.qwen.ai/c/c1",
    children: [qwenScroll, el("textarea", { classes: ["message-input-textarea"] })],
  });
  const qwenSnap = await runTranscriptInFakeDom("qwen", qwenDoc);
  assert.equal(qwenSnap.ready, true);
  assert.equal(qwenSnap.login, false);
  assert.deepEqual(qwenSnap.messages, [
    { role: "user", text: "Self matched prompt" },
    { role: "assistant", text: "Qwen answer" },
  ]);
  assert.equal(qwenScroll.scrollTop, 0);

  const kimiScroll = el("div", {
    overflowY: "auto",
    scrollTop: 25,
    scrollHeight: 100,
    clientHeight: 10,
  });
  const kimiUser = el(
    "div",
    { classes: ["chat-content-item-user"], text: "Chrome label" },
    el(
      "div",
      { classes: ["segment-content-box"] },
      el("div", { classes: ["user-content"], text: "Kimi prompt" }),
    ),
  );
  kimiScroll.append(kimiUser);
  const kimiDoc = new FakeDocument({
    href: "https://www.kimi.com/chat/c1",
    children: [
      kimiScroll,
      el("div", {
        classes: ["chat-input-editor"],
        attrs: { "data-lexical-editor": "true", contenteditable: "true" },
      }),
    ],
  });
  const kimiSnap = await runTranscriptInFakeDom("kimi", kimiDoc);
  assert.equal(kimiSnap.ready, true);
  assert.equal(kimiSnap.login, false);
  assert.deepEqual(kimiSnap.messages, [{ role: "user", text: "Kimi prompt" }]);
  assert.equal(kimiScroll.scrollTop, 0);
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

test("every site config mirrors its registry name and home url", () => {
  for (const id of CHATBOT_IDS) {
    const config = extractConfig(buildProbeScript(id));
    assert.equal(config.name, CHATBOTS[id].name, `${id} name`);
    assert.equal(config.homeUrl, CHATBOTS[id].homeUrl, `${id} homeUrl`);
  }
});

test("Kimi AI config mirrors the Kimi app with Google login markers", () => {
  const config = extractConfig(buildProbeScript("kimiai"));
  assert.equal(config.id, "kimiai");
  assert.equal(config.name, "Kimi AI");
  assert.equal(config.homeUrl, "https://www.kimi.ai/");
  assert.equal(config.conversationPath, "^/chat/(?!history/?$)[^/]+/?$");
  assert.match(String(config.composer), /\.chat-input-editor\[data-lexical-editor="true"\]/);
  assert.match(String(config.send), /div\.send-button-container/);
  assert.equal(config.assistant, ".chat-content-item-assistant");
  assert.equal(config.loginOverridesComposer, true);
  assert.match(String(config.loginUrlPattern), /accounts\\\.google\\\.com/);
  assert.match(String(config.loginUrlPattern), /kimi\\\.ai/);
  assert.match(String(config.loginTextPattern), /continue with google/i);
  assert.match(String(config.loginTextPattern), /log in with google/i);
  assert.ok((config.loginSelectors as string[]).includes(".login-button"));
});

test("login-gated sites treat login markers as authoritative over a visible composer", () => {
  const gated = new Set<ChatbotId>([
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
  for (const id of CHATBOT_IDS) {
    const config = extractConfig(buildProbeScript(id));
    assert.equal(config.loginOverridesComposer, gated.has(id), `${id} loginOverridesComposer`);
    assert.ok(
      typeof config.loginUrlPattern === "string" && config.loginUrlPattern.length > 0,
      `${id} must define loginUrlPattern`,
    );
    assert.ok(
      Array.isArray(config.loginSelectors) && config.loginSelectors.length > 0,
      `${id} must define loginSelectors`,
    );
    assert.ok(
      typeof config.loginTextPattern === "string" && config.loginTextPattern.length > 0,
      `${id} must define loginTextPattern`,
    );
  }
});

test("new site configs carry calibrated or researched selectors", () => {
  const qwen = extractConfig(buildProbeScript("qwen"));
  assert.match(String(qwen.composer), /textarea\.message-input-textarea/);
  assert.match(String(qwen.send), /button\[aria-label="Send"\]/);
  assert.equal(qwen.assistant, ".qwen-chat-message-assistant");
  assert.equal(qwen.assistantText, ".custom-qwen-markdown");
  assert.equal(qwen.loginOverridesComposer, false);

  const zai = extractConfig(buildProbeScript("zai"));
  assert.equal(zai.composer, "textarea#chat-input");
  assert.match(String(zai.send), /#send-message-button/);
  assert.equal(zai.assistant, ".chat-assistant");
  assert.match(String(zai.assistantText), /#response-content-container \.markdown-prose/);
  assert.match(String(zai.rateLimitPatterns), /currently at capacity/i);
  assert.equal(zai.loginOverridesComposer, false);

  const deepseek = extractConfig(buildProbeScript("deepseek"));
  assert.match(String(deepseek.composer), /textarea\[placeholder="Message DeepSeek"\]/);
  assert.match(String(deepseek.send), /ds-button--primary/);
  assert.equal(deepseek.assistant, ".ds-message:has(.ds-markdown)");
  assert.equal(deepseek.assistantText, ".ds-markdown.ds-assistant-message-main-content");
  assert.ok(
    (deepseek.stopSelectors as string[]).some((selector) => selector.includes('M2 4.88')),
  );
  assert.match(String(deepseek.errorPatterns), /server is busy/i);

  const kimi = extractConfig(buildProbeScript("kimi"));
  assert.match(String(kimi.composer), /\.chat-input-editor\[data-lexical-editor="true"\]/);
  assert.match(String(kimi.send), /div\.send-button-container/);
  assert.equal(kimi.assistant, ".chat-content-item-assistant");
  assert.match(String(kimi.assistantText), /\.markdown-container > \.markdown/);
  assert.ok((kimi.stopSelectors as string[]).includes(".send-button-container.stop"));
  assert.ok((kimi.loginSelectors as string[]).includes(".login-button"));

  const grok = extractConfig(buildProbeScript("grok"));
  assert.match(String(grok.composer), /ProseMirror\[contenteditable="true"\]/);
  assert.equal(grok.send, 'button[data-testid="chat-submit"]');
  assert.equal(grok.assistant, '[data-testid="assistant-message"]');
  assert.match(String(grok.assistantText), /data-response-markdown="true"/);
  assert.ok((grok.stopSelectors as string[]).some((selector) => selector.includes("Stop")));

  const perplexity = extractConfig(buildProbeScript("perplexity"));
  assert.match(String(perplexity.composer), /\[data-lexical-editor="true"\]/);
  assert.equal(perplexity.send, 'button[aria-label="Submit"]');
  assert.equal(perplexity.assistant, '.prose[data-renderer="lm"]');
  assert.equal(perplexity.assistantText, '.prose[data-renderer="lm"]');

  const mistral = extractConfig(buildProbeScript("mistral"));
  assert.match(String(mistral.composer), /div\.ProseMirror\[contenteditable="true"\]/);
  assert.equal(mistral.send, 'button[aria-label="Send"]');
  assert.match(String(mistral.assistant), /data-message-author-role="assistant"/);
  assert.match(String(mistral.assistantText), /data-message-part-type="answer"/);
  assert.match(String(mistral.loginUrlPattern), /auth\\\.mistral\\\.ai/);

  const copilot = extractConfig(buildProbeScript("copilot"));
  assert.match(String(copilot.composer), /m365-chat-editor-target-element/);
  assert.match(String(copilot.send), /data-testid="submit-button"/);
  assert.match(String(copilot.assistant), /data-testid="markdown-reply"/);
  assert.match(String(copilot.assistantText), /data-testid="markdown-reply"/);
  assert.ok(
    (copilot.loginSelectors as string[]).includes(
      '[data-testid="sidebar-guest-sign-in-button"]',
    ),
  );

  const aistudio = extractConfig(buildProbeScript("aistudio"));
  assert.match(String(aistudio.composer), /textarea\.textarea\[formcontrolname="promptText"\]/);
  assert.match(String(aistudio.send), /ms-run-button button\[type="submit"\]/);
  assert.equal(aistudio.assistant, ".chat-turn-container.model");
  assert.match(String(aistudio.assistantText), /ms-text-chunk ms-cmark-node\.cmark-node/);
  assert.match(String(aistudio.assistantText), /ms-prompt-chunk:not\(:has\(ms-thought-chunk\)\)/);
  assert.ok((aistudio.stopSelectors as string[]).includes("ms-stop-button"));
  assert.match(String(aistudio.loginUrlPattern), /accounts\\\.google\\\.com/);
  assert.ok((aistudio.loginSelectors as string[]).includes("#identifierId"));
  assert.equal(aistudio.loginOverridesComposer, true);
});

test("Suno config uses research-based chat selectors and login gating", () => {
  const suno = extractConfig(buildProbeScript("suno"));
  assert.equal(suno.name, "Suno");
  assert.equal(suno.homeUrl, "https://suno.com/chat");
  assert.equal(suno.conversationPath, "^/chat/[^/]+/?$");
  assert.match(String(suno.composer), /textarea\[placeholder\*="chat" i\]/);
  assert.match(String(suno.composer), /\[contenteditable="true"\]\[role="textbox"\]/);
  assert.match(String(suno.send), /button\[aria-label\*="Send" i\]/);
  assert.match(String(suno.send), /button\[type="submit"\]/);
  assert.match(String(suno.assistant), /data-message-author-role="assistant"/);
  assert.equal(suno.assistantText, suno.assistant);
  assert.match(String(suno.user), /data-message-author-role="user"/);
  assert.equal(suno.userText, suno.user);
  assert.equal(suno.fallbackToMessageText, false);
  assert.equal(suno.loginOverridesComposer, true);
  assert.match(String(suno.loginUrlPattern), /suno\\\.com/);
  assert.ok((suno.stopSelectors as string[]).some((selector) => selector.includes("Stop")));
  assert.match(String(suno.rateLimitPatterns), /not enough credits/i);
});

test("Suno config extracts text chat messages with research-based selectors", async () => {
  const user = el("div", {
    attrs: { "data-message-author-role": "user" },
    text: "Write a folk song about a bridge",
  });
  const assistant = el(
    "div",
    { attrs: { "data-message-author-role": "assistant" } },
    el("div", { classes: ["markdown"], text: "Lyrics: ...\n\nStyle: acoustic folk" }),
  );
  const doc = new FakeDocument({
    href: "https://suno.com/chat/abc",
    children: [user, assistant, el("textarea")],
  });
  const snap = await runTranscriptInFakeDom("suno", doc);
  assert.equal(snap.ready, true);
  assert.deepEqual(snap.messages, [
    { role: "user", text: "Write a folk song about a bridge" },
    { role: "assistant", text: "Lyrics: ...\n\nStyle: acoustic folk" },
  ]);
});

test("Kimi AI poll extracts the current process-flow markdown reply", async () => {
  const assistant = el(
    "div",
    { classes: ["chat-content-item", "chat-content-item-assistant"] },
    el(
      "div",
      { classes: ["segment", "segment-assistant"] },
      el(
        "div",
        { classes: ["segment-container"] },
        el(
          "div",
          { classes: ["segment-content"] },
          el(
            "div",
            { classes: ["segment-content-box"] },
            el(
              "div",
              { classes: ["process-flow", "is-single-thinking"] },
              el("button", { classes: ["process-flow__header"], text: "Thinking complete" }),
              el(
                "div",
                { classes: ["process-flow__text-section"] },
                el(
                  "div",
                  { classes: ["slot-container"] },
                  el(
                    "div",
                    { classes: ["process-flow__group"] },
                    el(
                      "div",
                      { classes: ["process-flow__entry", "is-step", "is-open"] },
                      el(
                        "div",
                        { classes: ["process-flow__entry-content"] },
                        el(
                          "div",
                          { classes: ["markdown-container"] },
                          el("div", { classes: ["markdown"], text: "4" }),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  );
  const doc = new FakeDocument({
    href: "https://www.kimi.ai/chat/abc",
    children: [
      assistant,
      el("div", {
        classes: ["chat-input-editor"],
        attrs: { "data-lexical-editor": "true", contenteditable: "true" },
      }),
    ],
  });
  const snap = await runPollInFakeDom("kimiai", doc);
  assert.equal(snap.count, 1);
  assert.equal(snap.assistant_text, "4");
  assert.equal(snap.ready, true);
  assert.equal(snap.login, false);
});

test("Z.ai poll captures the capacity error inside the assistant container", async () => {
  const capacity =
    "Model is currently at capacity. Please try again later, switch to another model, or upgrade your plan for more stable access.";
  const assistant = el(
    "div",
    { classes: ["chat-assistant", "w-full", "min-w-full", "markdown-prose"] },
    el(
      "div",
      { attrs: { id: "response-content-container" } },
      el("div", { classes: ["markdown-prose"] }),
      el("div", {
        classes: [
          "flex",
          "my-2",
          "gap-2.5",
          "border",
          "px-4",
          "py-3",
          "border-red-600/10",
          "bg-red-600/10",
          "rounded-lg",
        ],
        text: capacity,
      }),
    ),
  );
  const doc = new FakeDocument({
    href: "https://chat.z.ai/c/abc",
    children: [assistant, el("textarea", { attrs: { id: "chat-input" } })],
  });
  const snap = await runPollInFakeDom("zai", doc);
  assert.match(snap.error_text, /model is currently at capacity/i);
  assert.equal(snap.assistant_text, "");
});

test("Z.ai detects the Aliyun slider verification as a bot challenge", async () => {
  const config = extractConfig(buildProbeScript("zai"));
  assert.ok(
    (config.challengeSelectors as string[]).some((selector) => selector.includes("aliyunCaptcha")),
    "Z.ai challenge selectors should include the Aliyun verification popup",
  );
  assert.match(String(config.challengeTextPattern), /drag the slider/i);
  const doc = new FakeDocument({
    href: "https://chat.z.ai/",
    children: [
      el("div", {
        attrs: { id: "aliyunCaptcha-window-popup" },
        classes: ["window-show"],
        text: "Please complete security verification. Please drag the slider to complete the puzzle.",
      }),
      el("textarea", { attrs: { id: "chat-input" } }),
    ],
  });
  const snap = await runPollInFakeDom("zai", doc);
  assert.equal(snap.challenge, true);
  assert.equal(snap.ready, false);
});

test("probe scripts wait long enough for slow apps like Grok to hydrate", async () => {
  for (const id of ["grok", "kimiai"] as const) {
    let waitedMs = 0;
    const probePage = {
      locator: (selector: string) => ({
        first: () => ({
          waitFor: async (opts: { timeout?: number }) => {
            assert.ok(selector.length > 0);
            waitedMs = opts.timeout ?? 0;
          },
        }),
      }),
      evaluate: async () => ({
        state: "ready",
        url: "https://example.test/",
        title: "Example",
        streaming: false,
      }),
    };
    await runGeneratedScript(buildProbeScript(id), probePage);
    assert.ok(waitedMs >= 10000, `${id} probe should wait at least 10s, got ${waitedMs}`);
  }
});

test("Kimi and Kimi AI selectors match nested current-UI markdown replies", () => {
  for (const id of ["kimi", "kimiai"] as const) {
    const config = extractConfig(buildProbeScript(id));
    assert.match(String(config.assistantText), /\.segment-content-box \.markdown-container > \.markdown/);
  }
  const zai = extractConfig(buildProbeScript("zai"));
  assert.ok(
    (zai.errorSelectors as string[]).some((selector) => selector.includes("response-content-container")),
    "Z.ai error selector should be scoped to the response container",
  );
});

test("assistant extraction can use an answer element directly as the message", () => {
  const poll = buildPollScript("perplexity");
  assert.match(poll, /typeof message\.matches === "function"/);
  assert.match(poll, /blocks = \[message\]/);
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
  const ids: ChatbotId[] = [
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
  assert.deepEqual(ids, [...CHATBOT_IDS]);
  for (const id of ids) {
    assert.equal(extractConfig(buildProbeScript(id)).id, id);
  }
});
