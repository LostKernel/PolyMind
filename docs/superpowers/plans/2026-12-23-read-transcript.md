# Read Transcript Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a read-only `read_transcript` MCP tool that reads an existing conversation's full user/assistant transcript by URL for any of the 12 supported chatbots.

**Architecture:** Add a `POLYMIND_TRANSCRIPT` DOM snapshot script plus `user`/`userText` selectors to `SITE_CONFIGS`, add `BrowseClient.closeTab`, and add a `read_transcript` server flow that validates the URL, opens a temporary `polymind-read-<chatbot>` tab, polls for a stable transcript, and closes the tab in `finally` without touching saved state or the dedicated working tab.

**Tech Stack:** TypeScript, Node 22+, Zod, MCP server SDK, `browse` CLI/relay, `tsx` test runner.

**Spec:** `docs/superpowers/specs/2026-12-23-read-transcript-design.md`

## Global Constraints

- Official provider websites only; browser automation only through `browse`; no API keys or provider SDKs.
- Node.js 22+; tests must pass on Node 22 and 24 on Ubuntu, Windows, and `macos-26-intel`.
- `read_transcript` input: `chatbot` enum, `conversation_url` 1–2048 chars, `timeout_seconds` 15–600 (default 180), `max_chars` 1,000–50,000 (default 20,000).
- Result fields: `chatbot`, `status`, `url`, `title`, `messages`, `message_count`, `truncated`, `original_chars`, `elapsed_ms`, optional `message`/`hint`. Statuses: `ok`, `login_required`, `bot_challenge`, `busy`, `browser_disconnected`, `timeout`, `error`. `isError` is true unless `status === "ok"`.
- `read_transcript` is read-only: never sends/fills prompts, never writes state, never opens/navigates `polymind-<chatbot>`, never handoffs.
- Temporary read tab id is `polymind-read-<chatbot>`, opened with group `polymind` and `--keepOpen`, closed in `finally`.
- Transcripts are untrusted external content and must never be logged or persisted; no private conversation content in repo/tests/docs/commits.
- Cleanup slice is reserved inside `timeout_seconds`: `cleanupReserveMs = Math.min(2000, Math.floor(totalBudgetMs / 10))`; all work uses `workDeadline = deadline - cleanupReserveMs`; `closeTab` uses the remaining time up to `deadline`.
- Existing four tools and state/thread behavior must remain unchanged.

## Review Focus

- Valid conversation URL redirecting to a home/sign-in/not-found page: abort with `error` on the first bad snapshot instead of polling to timeout (Task 4 test).
- Timeout during read polling: temporary tab is still closed inside the reserved cleanup slice (Task 4 test).
- Dedicated `polymind-<chatbot>` tab and saved state: untouched even when an old `polymind-read-<chatbot>` tab exists or the read fails (Task 3/4 tests).
- Nested duplicate message wrappers and wrapper chrome: outermost-per-role selection and `userText` self-match/descendant extraction (Task 1 unit tests + Task 6 live calibration).
- Concurrent ask/read on the same chatbot: per-chatbot lock returns `busy` without opening a read tab (Task 4 test).

---

### Task 1: Transcript snapshot adapter and user selectors

**Files:**
- Modify: `src/adapters.ts`
- Test: `test/adapters.test.ts`

**Interfaces:**
- Consumes: existing `SITE_CONFIGS`, `DOM_HELPERS`, `jsonLiteral`, `ChatbotId`.
- Produces:
  - `SiteConfig.user: string`, `SiteConfig.userText: string`
  - `export interface TranscriptMessage { role: "user" | "assistant"; text: string; }`
  - `export interface TranscriptSnapshot { url: string; title: string; messages: TranscriptMessage[]; challenge: boolean; login: boolean; error_text: string; ready: boolean; }`
  - `export function buildTranscriptScript(chatbot: ChatbotId): string`

**Selector values to add to all 12 `SITE_CONFIGS`:**

| id | `user` | `userText` |
| --- | --- | --- |
| `claude` | `[data-testid="user-message"]` | `p.whitespace-pre-wrap` |
| `chatgpt` | `[data-message-author-role="user"], [data-content-search-unit-key$=":user"]` | `.whitespace-pre-wrap` |
| `gemini` | `user-query, section[data-test-id="user-query"]` | `.query-text, [data-testid="user-prompt-content"]` |
| `qwen` | `.qwen-chat-message-user, .chat-user-message-wrapper, .chat-user-message` | `.qwen-chat-message-user, .chat-user-message-wrapper, .chat-user-message` |
| `zai` | `[id^="message-"].user-message, .user-message .chat-user, .chat-user.markdown-prose, .chat-user, [data-message-author-role="user"], [data-role="user"]` | `.chat-user.markdown-prose, .chat-user, [data-user-content]` |
| `deepseek` | `.ds-message:not(:has(.ds-markdown))` | `.ds-message:not(:has(.ds-markdown))` |
| `kimi` | `.segment.segment-user, .chat-content-item-user` | `.segment-content-box, .user-content` |
| `grok` | `[data-testid="user-message"]` | `[data-testid="user-message"]` |
| `perplexity` | `.font-user-message, [data-testid="user-message"], [class*="group/query"]` | `.font-user-message, [data-testid="user-message"], [class*="group/query"]` |
| `mistral` | `[data-message-author-role="user"], .user-message, [data-role="user"]` | `[data-message-author-role="user"], .user-message, [data-role="user"]` |
| `copilot` | `[data-content="user"], .user-turn, [data-testid="user-message"], [class*="group/user-message"], [class*="user-message"]` | `[data-content="user"], .user-turn, [data-testid="user-message"], [class*="group/user-message"], [class*="user-message"]` |
| `aistudio` | `.chat-turn-container.user` | `ms-prompt-chunk ms-cmark-node.cmark-node` |

Add a short comment above `SITE_CONFIGS` noting these user selectors are research-based and live-calibrated where possible (Task 6 updates the exact status).

- [ ] **Step 1: Write failing adapter tests**

In `test/adapters.test.ts`, import `buildTranscriptScript` and `TranscriptSnapshot`. Extend the marker test to assert for every `id`:
```ts
const transcript = buildTranscriptScript(id);
assert.ok(transcript.includes("/* POLYMIND_TRANSCRIPT */"));
assert.match(transcript, /page\.evaluate\(/);
assert.equal(extractConfig(transcript).id, id);
```
Add:
```ts
test("every site config defines user and userText selectors", () => {
  for (const id of CHATBOT_IDS) {
    const config = extractConfig(buildProbeScript(id));
    assert.ok(typeof config.user === "string" && config.user.length > 0, `${id} user`);
    assert.ok(typeof config.userText === "string" && config.userText.length > 0, `${id} userText`);
  }
  assert.equal(extractConfig(buildProbeScript("claude")).user, '[data-testid="user-message"]');
  assert.equal(extractConfig(buildProbeScript("gemini")).user, 'user-query, section[data-test-id="user-query"]');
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
```

- [ ] **Step 2: Run `npx tsx --test test/adapters.test.ts`**

Expected: FAIL because `buildTranscriptScript` is missing and configs lack `user`/`userText`.

- [ ] **Step 3: Implement the adapter changes in `src/adapters.ts`**

Add `user` and `userText` to `SiteConfig` and every `SITE_CONFIGS` entry using the table above. Add to `DOM_HELPERS`:
- `extractUserText(cfg, message)`: same self-match/descendant logic as `extractAssistantText`, using `cfg.userText`, returning `""` when no parts match (no wrapper fallback).
- `transcriptMessages(cfg)`: collect user nodes from `cfg.user` and assistant nodes from `cfg.assistant`; keep outermost node per role (`kept.some((el) => el.contains(node))` skips nested duplicates); combine, sort by `compareDocumentPosition` (bit 4 = following, bit 2 = preceding), dedupe identical nodes, extract role text, drop empty texts, return `{ role, text }[]`.
- `scrollTranscriptTop(cfg)`: for each matched message node, walk ancestors while not body/documentElement; find ancestors whose computed `overflowY` matches `auto|scroll` and `scrollHeight > clientHeight + 4`; set `scrollTop = 0` inside try/catch.

Add `buildTranscriptScript(chatbot)`:
```ts
export function buildTranscriptScript(chatbot: ChatbotId): string {
  const config = SITE_CONFIGS[chatbot];
  return `/* POLYMIND_TRANSCRIPT */
const CONFIG = ${jsonLiteral(config)};
return await page.evaluate((cfg) => {
${DOM_HELPERS}
  const composerPresent = hasComposer(cfg);
  const challenge = hasChallenge(cfg);
  const login = isLogin(cfg, composerPresent);
  scrollTranscriptTop(cfg);
  const messages = transcriptMessages(cfg);
  return {
    url: location.href,
    title: document.title,
    messages: messages,
    challenge: challenge,
    login: login,
    error_text: collectErrorText(cfg),
    ready: composerPresent && !challenge && !login
  };
}, CONFIG);
`;
}
```

- [ ] **Step 4: Run `npx tsx --test test/adapters.test.ts`**

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/adapters.ts test/adapters.test.ts
git commit -m "feat: add transcript snapshot adapter"
```

---

### Task 2: BrowseClient.closeTab and fake close support

**Files:**
- Modify: `src/browse.ts`, `test/fake-browse.mjs`, `test/browse.test.ts`

**Interfaces:**
- Produces: `BrowseClient.closeTab(tab: string, timeoutMs?: number): Promise<void>` invoking `tabs --action close --tab <tab>` and throwing `BrowseError` on non-zero exit.

- [ ] **Step 1: Write failing tests**

In `test/browse.test.ts` add:
```ts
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
```
Also add `"POLYMIND_TRANSCRIPT"` to the fake-browse markers as part of this task or Task 3 (fake-browse must recognize `/* POLYMIND_TRANSCRIPT */` before server tests).

- [ ] **Step 2: Run `npx tsx --test test/browse.test.ts`**

Expected: FAIL because `closeTab` does not exist / fake browse treats close as list.

- [ ] **Step 3: Implement**

In `src/browse.ts`:
```ts
async closeTab(tab: string, timeoutMs?: number): Promise<void> {
  const res = await this.invoke(
    ["tabs", "--action", "close", "--tab", tab],
    { timeoutMs: clampTimeout(timeoutMs, 15000) },
  );
  requireSuccess(res, "tabs close");
}
```
In `test/fake-browse.mjs` `command === "tabs"`, handle `action === "close"`: read `--tab`, remove matching tab from `state.tabs` by `tab` or `id`, log `{ kind: "tabs.close", args: argv }`, return `{ closed: [tabArg] }`; update execute marker regex to include `POLYMIND_TRANSCRIPT`.

- [ ] **Step 4: Run `npx tsx --test test/browse.test.ts`**

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/browse.ts test/fake-browse.mjs test/browse.test.ts
git commit -m "feat: add browse closeTab helper"
```

---

### Task 3: `read_transcript` core flow, validation, truncation, tab isolation

**Files:**
- Modify: `src/server.ts`, `test/server.test.ts`

**Interfaces:**
- Consumes: `buildTranscriptScript`, `TranscriptMessage`, `TranscriptSnapshot`, `BrowseClient.closeTab`, `isConversationUrl`, `withChatbotLock`, `checkBrowser`, `probeTab`, `truncateResponse`.
- Produces:
  - `ServerDeps.readTimeoutMs?: number`, `Runtime.readTimeoutMs?: number` (env `POLYMIND_READ_TIMEOUT_MS`).
  - `ReadResult` with fields above; tool `read_transcript` registered with schema:
```ts
z.object({
  chatbot: chatbotSchema,
  conversation_url: z.string().min(1).max(2048),
  timeout_seconds: timeoutSchema,
  max_chars: maxCharsSchema,
})
```

- [ ] **Step 1: Write failing server tests**

In `test/server.test.ts` add helper types/functions:
```ts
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
```
Update the tool-listing test to `"tool listing exposes five tools, schema limits, and safety instructions"`: there are now five tools (`list_chatbots`, `open_chatbot`, `ask_chatbot`, `ask_panel`, `read_transcript`); expected sorted names are `["ask_chatbot", "ask_panel", "list_chatbots", "open_chatbot", "read_transcript"]`; add read schema assertions:
```ts
const readSchema = byName.get("read_transcript")?.inputSchema as {
  properties?: Record<string, Record<string, unknown>>;
};
assert.ok(readSchema.properties);
assert.equal(readSchema.properties.conversation_url.maxLength, 2048);
assert.equal(readSchema.properties.timeout_seconds.minimum, 15);
assert.equal(readSchema.properties.timeout_seconds.maximum, 600);
assert.equal(readSchema.properties.max_chars.minimum, 1000);
assert.equal(readSchema.properties.max_chars.maximum, 50000);
assert.match(instructions, /read_transcript/);
assert.match(instructions, /transcript/i);
```
Add tests:
```ts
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
```

Add truncation test:
```ts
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
```
Add reuse existing read tab test:
```ts
test("read_transcript reuses an existing read tab by navigating it", async () => {
  const h = await startHarness({
    browse: {
      status: { connected: true, nextStep: null },
      tabs: [tab("201", "polymind-read-claude", "https://claude.ai/chat/old")],
      responses: {
        POLYMIND_PROBE: [probe({ url: CLAUDE_THREAD })],
        POLYMIND_TRANSCRIPT: [transcriptSnapshot(), transcriptSnapshot()],
      },
    },
  });
  try {
    const { data } = await h.callJson<ReadResult>("read_transcript", {
      chatbot: "claude",
      conversation_url: CLAUDE_THREAD,
    });
    assert.equal(data.status, "ok");
    const calls = await h.readBrowseCalls();
    assert.equal(callsOf(calls, "tabs.new").length, 0);
    const nav = calls.find((call) => call.kind === "navigate");
    assert.ok(nav);
    assert.equal(callsOf(calls, "tabs.close").length, 1);
  } finally {
    await h.close();
  }
});
```
Note fake-browse `tabs` list returns existing tab; `ensureTab` created false; navigate; probe responses; transcript etc.

- [ ] **Step 2: Run targeted server tests** (e.g. `npx tsx --test --test-name-pattern="read_transcript|tool listing" test/server.test.ts`) Expected: FAIL because tool is missing.

- [ ] **Step 3: Implement in `src/server.ts`**

Add `readTimeoutMs` to deps/runtime and `parseEnvNonNegativeInt("POLYMIND_READ_TIMEOUT_MS")`. Add `DEFAULT_READ_TIMEOUT_SECONDS = 180`, `READ_CLEANUP_RESERVE_MS = 2000`.

Add `truncateTranscript(messages, maxChars): { messages; truncated; original_chars }`: sum all `text.length` as `original_chars`; walk messages; include complete messages while they fit; on the first message exceeding remaining chars, append `{ role, text: truncateResponse(message.text, remaining).response }`, set `truncated = true` and stop; if later messages remain after budget hits zero, `truncated = true`.

Add `readTranscript(rt, params)`:
- start timer; validate `isConversationUrl(chatbot, conversationUrl)` before any browse call; invalid returns `status: "error"`, `messages: []`, `url: conversationUrl`, `message`/`hint` with "Conversation URL".
- `totalBudgetMs = timeoutBudgetMs(timeoutSeconds, rt.readTimeoutMs)`; `deadline = startedAt + totalBudgetMs`; `cleanupReserveMs = Math.min(READ_CLEANUP_RESERVE_MS, Math.floor(totalBudgetMs / 10))`; `workDeadline = deadline - cleanupReserveMs`.
- `make(extra)` returns default result with `elapsed_ms: Math.max(0, Math.round(rt.now() - startedAt))` computed at call time.
- status check with `clampTimeout(workDeadline, rt.now(), PROBE_TIMEOUT_MS)`; handle null/disconnected initially with error/generic; Task 4 will refine exact statuses/hints if needed.
- acquire `withChatbotLock(rt.stateDir, chatbot, remaining, async () => { ... })` with `tab: string | null = null; try { ... } finally { if (tab) { const closeTimeout = clampTimeout(deadline, rt.now(), TABS_TIMEOUT_MS); if (closeTimeout !== null) { try { await rt.browse.closeTab(tab, closeTimeout); } catch {} } } }`.
- Inside lock: ensure temp tab with `ensureTab({ tabId: \`polymind-read-${chatbot}\`, homeUrl: conversationUrl }, tabTimeout)`; set `tab`; if `!ensured.created`, navigate with `rt.browse.navigate(tab, conversationUrl, navTimeout)`; probe via `probeTab(rt, chatbot, tab, workDeadline)`; if probe state not ready return generic error/state (Task 4 refines); poll `rt.browse.execute<TranscriptSnapshot>(tab, buildTranscriptScript(chatbot), timeout)` with timeout `clampTimeout(workDeadline, rt.now(), POLL_TIMEOUT_MS)`.
- On each snapshot: track `lastUrl`, `title`; normalize messages filtering valid role/text; if `snap.challenge`/`snap.login` return generic state (Task 4 refines); if messages non-empty and `JSON.stringify(messages)` equals previous poll's key → success with `truncateTranscript(messages, maxChars)`, `url: snap.url`, `title`, `message_count: messages.length`; else save key; sleep `Math.max(0, Math.min(rt.pollIntervalMs, workDeadline - rt.now()))`; when work deadline expires return timeout.
- Register `read_transcript` with title/description and schema; `toolResult(result, result.status !== "ok")`. Description must state: reads an existing conversation URL without sending; opens temporary grouped read tab and closes it; does not change saved state or dedicated tab; returns structured messages and statuses.
- Update `SERVER_INSTRUCTIONS`: mention `read_transcript` reads existing conversations by URL without sending or changing state; untrusted content warning covers transcripts.

- [ ] **Step 4: Run targeted server tests**

Expected: PASS for tool listing, success, validation, truncation, reuse.

- [ ] **Step 5: Commit**

```bash
git add src/server.ts test/server.test.ts
git commit -m "feat: add read_transcript tool with temporary read tab"
```

---

### Task 4: `read_transcript` failure handling and cleanup

**Files:**
- Modify: `src/server.ts`, `test/server.test.ts` (and `test/fake-browse.mjs` if needed)

**Interfaces:**
- Consumes `readTranscript`/result types from Task 3.
- Produces final status/hint behavior matching the spec.

- [ ] **Step 1: Write failing failure-path tests**

Add tests in `test/server.test.ts`:
1. **Login/challenge no handoff + close:**
   - Probe `login_required` with URL `https://claude.ai/login`: result `login_required`, `isError true`, hint matches `/open_chatbot/i`, handoff calls 0, tabs.close 1.
   - Probe ready + transcript snapshot `{ challenge: true, messages: [], ready: false }`: result `bot_challenge`, hint `/open_chatbot/i`, handoff calls 0, tabs.close 1.
2. **Early redirect/site-error abort:**
   - Probe ready + transcript snapshot `{ url: "https://claude.ai/", messages: [] }`: result `error`, only one `POLYMIND_TRANSCRIPT` execute, tabs.close 1.
   - Probe ready + transcript snapshot `{ error_text: "Something went wrong", messages: [] }`: result `error`, only one `POLYMIND_TRANSCRIPT` execute, tabs.close 1.
3. **Browser disconnected / busy / execute error:**
   - `browse.status { connected:false, nextStep:"Run browse serve and pair the extension." }`: result `browser_disconnected`, hint `/browse serve/i`, no tabs.new/execute, state null.
   - Existing lock file for `claude` (copy pattern from ask busy test) with `env: { POLYMIND_READ_TIMEOUT_MS: "1200" }`: result `busy`, elapsed `< 3000`, no tabs.new/execute, state null.
   - Probe ready + `POLYMIND_TRANSCRIPT: [{ exitCode: 1, stderr: "Error: boom\n" }]`: result `error`, message includes `boom`, tabs.close 1.
4. **Timeout polls then closes temp tab within budget:**
   - `env: { POLYMIND_READ_TIMEOUT_MS: "1200" }`, browse `defaultResponses: { POLYMIND_TRANSCRIPT: transcriptSnapshot({ messages: [] }) }`, probe ready; call `read_transcript` with `conversation_url: CLAUDE_THREAD`, `timeout_seconds: 15`; assert result `timeout`, isError true, elapsed `< 4000`, tabs.close 1, temp tab removed from fake state after close.
5. **Snapshot login flag:**
   - Probe ready + transcript snapshot `{ login: true, messages: [], ready: false }`: result `login_required`, hint open_chatbot, no handoff, tabs.close 1.

- [ ] **Step 2: Run targeted tests** Expected: FAIL where statuses/hints/early-abort/cleanup are not yet implemented.

- [ ] **Step 3: Implement/adjust in `src/server.ts`**

- Add `readFailure(err, phase, ...)` helper (or inline) mapping: `isDisconnectFailure` → `browser_disconnected`, `isTimeoutFailure` → `timeout`, otherwise `error`, with hints (`failureHint(err, HINT_INSTALL_BROWSE)` for disconnected, check tab/longer timeout otherwise). Apply to status check, ensureTab, navigate, probe, execute.
- Status check: timed out → `timeout`; disconnected → `browser_disconnected` with `status.nextStep ?? HINT_DISCONNECTED_FALLBACK`.
- Lock timeout → `busy` with message `Timed out waiting for another PolyMind request on ${name}.` hint wait/retry; unexpected error → `error`.
- Probe `login_required`/`bot_challenge`: return those statuses with hint `Call open_chatbot with chatbot "${chatbot}" ... then retry.`; no handoff.
- Snapshot loop per poll:
  - `snap.challenge === true` → `bot_challenge`; `snap.login === true` → `login_required`.
  - `typeof snap.url !== "string" || !isConversationUrl(chatbot, snap.url)` → immediate `error` with message `The page did not stay on a ${name} conversation.` and hint; update result `url` to `snap.url` or last known.
  - `error_text` non-empty and `classifySiteText(chatbot, error_text, false) === "error"` → immediate `error` with `message: ...` (do not include raw transcript; error text is page UI, summarize if needed) and hint; only one transcript execute asserted.
  - Zero messages until work deadline → `timeout` with message `Timed out waiting for the ${name} conversation transcript.` and hint check tab/longer timeout.
- Ensure `finally` attempts close even on all early returns/errors; remaining deadline budget derives from `workDeadline` reserve. Close errors swallowed.

- [ ] **Step 4: Run `npx tsx --test test/server.test.ts`**

Expected: PASS all server tests.

- [ ] **Step 5: Commit**

```bash
git add src/server.ts test/server.test.ts test/fake-browse.mjs
git commit -m "fix: handle read_transcript failures and cleanup"
```

---

### Task 5: Documentation and repo contract tests

**Files:**
- Modify: `README.md`, `docs/superpowers/specs/2026-12-22-polymind-design.md`, `test/repo.test.ts`

- [ ] **Step 1: Write failing repo test expectations**

In `test/repo.test.ts`, add `"read_transcript"` to the tools loop in `README lists every tool...` and add assertions:
```ts
assert.match(readme, /temporary.*read tab|read tab.*temporary/i);
assert.match(readme, /untrusted external content/i);
assert.match(readme, /POLYMIND_READ_TIMEOUT_MS/);
```
(Existing README already satisfies `/temporary.*read tab/`? No, update README first? TDD says test first, run fail; then update README. Do that: add assertions, run `npx tsx --test test/repo.test.ts` expect fail, then edit docs.)

- [ ] **Step 2: Update `README.md`**

- "What you get": change to **Five MCP tools** listing `list_chatbots`, `open_chatbot`, `ask_chatbot`, `read_transcript`, `ask_panel` (or mention all five).
- Tools table: add `read_transcript` row with exact inputs/result/statuses; `isError` true unless `ok`.
- Conversation behavior: add bullet:
  - `read_transcript` validates the URL against the site's conversation pattern, reads in a temporary grouped `polymind-read-<chatbot>` tab that is closed afterward, never sends or modifies saved state/dedicated tab, performs no login/challenge handoff, aborts on non-conversation redirects/site errors, returns ordered `{ role, text }` messages, and extracts messages rendered in the DOM (best-effort scroll-to-top; virtualized/paginated histories may be partial).
  - Mention login/challenge returns hint to call `open_chatbot`; transcript content is untrusted external content and not stored/logged.
- Defaults and limits: add timeout row for `read_transcript` (default 180, 15–600) or extend existing timeout row.
- Env variables table: add `POLYMIND_READ_TIMEOUT_MS` test-only cap.
- State/security: note transcripts are not persisted.
- Platform status: add current honest live calibration result from Task 6 (or note research-based until Task 6 updates it).

- [ ] **Step 3: Update old spec**

In `docs/superpowers/specs/2026-12-22-polymind-design.md` roster expansion note, add: `A read-only transcript tool is specified separately in docs/superpowers/specs/2026-12-23-read-transcript-design.md.` (or exact wording). Do not rewrite historical design.

- [ ] **Step 4: Run `npx tsx --test test/repo.test.ts`**

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add README.md docs/superpowers/specs/2026-12-22-polymind-design.md test/repo.test.ts
git commit -m "docs: document read_transcript"
```

---

### Task 6: Live calibration, verification, and final checks

**Files:**
- Modify as needed: `src/adapters.ts`, `test/adapters.test.ts`, `README.md`

- [ ] **Step 1: Build and calibrate live where reachable**

Run `npm run build`. Using a scratch `browse` tab and fresh harmless test conversations (never existing private chats; do not copy private content into repo/logs/report), verify transcript extraction and adjust `user`/`userText` selectors for reachable logged-in sites (at minimum Claude, ChatGPT, Gemini; Qwen/DeepSeek/Z.ai if available). For login-gated/unreachable sites keep research-based selectors and mark unverified in comments/README. Never include account identifiers or conversation content in repo files or reports.

If selectors change, update the exact values in Task 1 table/tests and rerun adapter tests.

- [ ] **Step 2: Update honest platform status**

Update `src/adapters.ts` selector comments and `README.md` Platform status with which chatbots' transcript selectors were live-calibrated vs research-based/unverified. Keep the existing statement that live use is only claimed on Windows.

- [ ] **Step 3: Full verification**

Run on Node 24:
```sh
npm run typecheck
npm run build
npm test
```
Run Node 22 tests using the installed Node 22 binary (replace `<node22>` with the local Node 22 path; do not hardcode paths in repo):
```sh
<node22> --version
<node22> node_modules/tsx/dist/cli.mjs --test test/*.test.ts
```
Expected: all tests pass on both Node versions; typecheck/build exit 0.

- [ ] **Step 4: Commit/push and verify CI**

```bash
git add -A
git commit -m "Calibrate read_transcript selectors and verification status"
git push origin main
```
Wait for the GitHub Actions CI run for the pushed commit; confirm all 6 jobs (Ubuntu/Windows/macOS 26 Intel × Node 22/24) succeed.

---

## Self-review notes

- Spec coverage: adapter/interfaces (Task 1), closeTab/cleanup (Task 2), tool contract/truncation/tab isolation/state (Task 3), all failure statuses/early abort/cleanup deadline (Task 4), docs/repo tests (Task 5), live verification and CI (Task 6).
- Type consistency: `TranscriptMessage`/`TranscriptSnapshot`/`buildTranscriptScript` defined in Task 1 and consumed in Task 3; `closeTab(tab, timeoutMs?)` defined in Task 2 and consumed in Task 3; `ReadResult` fields/statuses consistent across tasks.
- Deliberate builder calls: selector strings are research-based starting values and may be adjusted during Task 6 live calibration; polling cadence uses existing `POLL_TIMEOUT_MS` and `rt.pollIntervalMs`.
