# Suno AI Chat Adapter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Suno AI as PolyMind's 13th chatbot, mapped to Suno Chat, so OpenCode can request lyrics and style text through the existing five MCP tools.

**Architecture:** Register `suno` in `CHATBOT_IDS`, `CHATBOTS`, and `ORIGINS`, and add a research-based, unverified `SiteConfig` in `SITE_CONFIGS`. Existing server code derives its enum, instructions, panel limit, probe/poll/send/transcript scripts, and tab handling from those tables, so `src/server.ts` needs no behavioral edits.

**Tech Stack:** TypeScript, Node 22+, Zod, MCP server SDK, `browse` CLI/relay, `tsx` test runner.

**Spec:** `docs/superpowers/specs/2026-12-25-suno-adapter-design.md`

## Global Constraints

- Official provider websites only; browser automation only through `browse`; no site APIs, private endpoints, API keys, or provider SDKs.
- Mark Suno **experimental** in the README and state honestly that `https://suno.com/chat` was sign-in-gated on public access on 2026-12-25, so its selectors are research-based and **unverified live**.
- Return only the text chat reply that contains lyrics/style; do not download, play, or return generated audio, and do not add structured song-card fields or change transcript/ask result schemas.
- Add `suno` through the existing `CHATBOT_IDS`, `CHATBOTS`, `ORIGINS`, and `SITE_CONFIGS` maps. Do not make behavioral changes to `src/server.ts`.
- Keep Node 22+, existing tool contracts, state semantics, package version `0.1.0`, npx docs, and the CI matrix unchanged.
- No package version bump, tag, release, or npm publish.
- Never log or persist prompts, replies, lyrics, style text, transcripts, or generated audio; no private conversation content in tests/docs/commits.

## Review Focus

- `/chat/<slug>` URLs are accepted as conversation identities for `suno`; `/chat`, `/chat/`, and foreign origins are rejected.
- `list_chatbots`, `ask_chatbot`, `open_chatbot`, `ask_panel`, and `read_transcript` include `suno` through the shared registry; panel schema `maxItems` and instructions say 13.
- Suno is marked `experimental` and its platform-status caveat says unverified live.
- Existing chatbot IDs, URLs, selectors, and tests remain unchanged except for roster counts and the new Suno assertions.

---

### Task 1: Register Suno and conversation URLs

**Files:**
- Modify: `src/chatbots.ts`
- Test: `test/chatbots.test.ts`

**Interfaces:**
- `ChatbotId` gains `"suno"`.
- `CHATBOTS.suno = { id: "suno", name: "Suno", homeUrl: "https://suno.com/chat", tabId: "polymind-suno", conversationPath: /^\/chat\/[^/]+\/?$/ }`.
- `ORIGINS.suno = "https://suno.com"`.

- [ ] **Step 1: Write failing registry and URL tests**

In `test/chatbots.test.ts`:
- Append `"suno"` to the expected `CHATBOT_IDS` array.
- Add `suno: { homeUrl: "https://suno.com/chat", tabId: "polymind-suno" }` to the `expected` record.
- Add a Suno URL test:

```ts
test("Suno chat conversation URLs require a slug under suno.com", () => {
  assert.equal(isConversationUrl("suno", "https://suno.com/chat/abc"), true);
  assert.equal(isConversationUrl("suno", "https://suno.com/chat/abc/"), true);
  assert.equal(isConversationUrl("suno", "https://suno.com/chat"), false);
  assert.equal(isConversationUrl("suno", "https://suno.com/chat/"), false);
  assert.equal(isConversationUrl("suno", "https://suno.com/"), false);
  assert.equal(isConversationUrl("suno", "https://evil.example/chat/abc"), false);
  assert.equal(
    sameThread("suno", "https://suno.com/chat/abc?x=1#tail", "https://suno.com/chat/abc"),
    true,
  );
  assert.equal(
    sameThread("suno", "https://suno.com/chat/one", "https://suno.com/chat/two"),
    false,
  );
});
```

- [ ] **Step 2: Run the chatbot tests and confirm failure**

Run: `npx tsx --test test/chatbots.test.ts`
Expected: FAIL because `"suno"` is missing from the registry and URL type.

- [ ] **Step 3: Add the Suno registry entry**

In `src/chatbots.ts`:
- Append `"suno"` to `CHATBOT_IDS`.
- Add the `suno` spec to `CHATBOTS` after `aistudio` with the exact values from Interfaces.
- Add `suno: "https://suno.com"` to `ORIGINS`.

- [ ] **Step 4: Run the chatbot tests and confirm pass**

Run: `npx tsx --test test/chatbots.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```sh
git add src/chatbots.ts test/chatbots.test.ts
git commit -m "feat: register Suno chatbot and conversation URLs"
```

---

### Task 2: Add the research-based Suno site adapter

**Files:**
- Modify: `src/adapters.ts`
- Test: `test/adapters.test.ts`

**Interfaces:**
- `SITE_CONFIGS.suno` is a full `SiteConfig`:
  - `id: "suno"`, `name: "Suno"`, `homeUrl: "https://suno.com/chat"`, `conversationPath: "^/chat/[^/]+/?$"`.
  - `composer: 'textarea[placeholder*="chat" i], textarea[placeholder*="song" i], textarea[placeholder*="music" i], textarea[placeholder*="create" i], textarea[placeholder*="prompt" i], div[contenteditable="true"][role="textbox"], [data-lexical-editor="true"][contenteditable="true"], .ProseMirror[contenteditable="true"], textarea'`.
  - `send: 'button[aria-label*="Send" i], button[aria-label*="Submit" i], button[data-testid*="send" i], button[data-testid*="submit" i], button[type="submit"]'`.
  - `assistant` and `assistantText`: `'[data-message-author-role="assistant"], [data-role="assistant"], [data-testid*="assistant-message" i], [data-testid*="assistant" i], .chat-message-assistant, .chat-assistant, .assistant-message'`.
  - `user` and `userText`: `'[data-message-author-role="user"], [data-role="user"], [data-testid*="user-message" i], .chat-message-user, .chat-user, .user-message'`.
  - `fallbackToMessageText: false`, `streamingAttr: ""`.
  - `stopSelectors: ['button[aria-label*="Stop" i]', 'button[data-testid*="stop" i]']`.
  - `challengeSelectors: [...COMMON_CHALLENGE_SELECTORS, "form#captcha-form", ".cf-turnstile"]`, `challengeTextPattern: COMMON_CHALLENGE_TEXT`.
  - `loginUrlPattern: "(suno\\.com/(?:auth|login|signin|sign-in|signup|sign-up)|accounts\\.suno\\.com|auth\\.suno\\.com)"`.
  - `loginSelectors: ['input[type="email"]', 'input[type="password"]', 'button[data-testid*="signin" i]', 'a[href*="sign-in"]', 'a[href*="login"]']`.
  - `loginTextPattern: "sign in to suno|log in to suno|continue with google|continue with apple|continue with discord|continue with microsoft|sign in|log in|sign up"`.
  - `loginOverridesComposer: true`.
  - `errorSelectors: [...COMMON_ERROR_SELECTORS, ".error-message"]`.
  - `rateLimitPatterns: `${COMMON_RATE_LIMIT}|out of credits|not enough credits|insufficient credits|credits? (?:exhausted|depleted)|upgrade to (?:pro|premier)|daily limit``.
  - `errorPatterns: `${COMMON_ERROR_TEXT}|generation failed|failed to generate|could not generate``.
  - `fillSettleMs: 300`, `afterSendMs: 800`.

- [ ] **Step 1: Write failing adapter tests**

In `test/adapters.test.ts`:
- Add `"suno"` to the `ChatbotId[]` roster in the final test (at the end).
- Add `"suno"` to the `gated` set in the login-gating test.
- Add a focused config test:

```ts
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
```

- Add a fake-DOM transcript test for Suno:

```ts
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
```

- [ ] **Step 2: Run the adapter tests and confirm failure**

Run: `npx tsx --test test/adapters.test.ts`
Expected: FAIL because `SITE_CONFIGS.suno` is missing.

- [ ] **Step 3: Add the Suno `SiteConfig` and calibration comment**

In `src/adapters.ts`:
- Add a short comment line above `SITE_CONFIGS` noting Suno's public `https://suno.com/chat` was sign-in-gated on 2026-12-25, so its Chat selectors are research-based and unverified live.
- Add the `suno` entry at the end of `SITE_CONFIGS` with the exact values from Interfaces.

- [ ] **Step 4: Run the adapter tests and confirm pass**

Run: `npx tsx --test test/adapters.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```sh
git add src/adapters.ts test/adapters.test.ts
git commit -m "feat: add experimental Suno site adapter"
```

---

### Task 3: Update MCP schema, roster counts, and README status

**Files:**
- Modify: `README.md`
- Test: `test/server.test.ts`
- Test: `test/repo.test.ts`

**Interfaces:**
- No `src/server.ts` changes; its enum, instructions, and panel limit derive from `CHATBOT_IDS`.
- README table row: `| \`suno\` | Suno | experimental | \`https://suno.com/chat\` | \`polymind-suno\` |`.
- README platform status bullet states Suno is login-gated on public access, selectors are research-based/unverified live, and only text chat replies (lyrics/style) are returned; audio/song cards are not extracted.

- [ ] **Step 1: Write failing server and repo contract tests**

In `test/server.test.ts`:
- Append `"suno"` to the expected `askSchema.properties.chatbot.enum` array.
- Change `panelSchema.properties.chatbots.maxItems` expectation from `12` to `13`.
- Add `"Suno"` to the instructions name-list assertion loop and change `/up to 12 unique chatbots/i` to `/up to 13 unique chatbots/i`.
- Change the disconnected `list_chatbots` expectation from `12` to `13`.
- Append `"suno"` to the `all` roster in the full-panel test, rename that test to say "rejects more than 13 entries", and change `data.results.length` expectation from `12` to `13`.

In `test/repo.test.ts`:
- Add `"suno"` to the experimental ID loop.
- Add `"Suno"` to the README chatbot mention list.
- Add an honesty assertion: `assert.match(readme, /\*\*Suno:\*\*.*unverified live/i);`.

- [ ] **Step 2: Run server and repo tests and confirm failure**

Run: `npx tsx --test test/server.test.ts test/repo.test.ts`
Expected: FAIL because the 13th chatbot changes schema counts and README lacks Suno status.

- [ ] **Step 3: Update README**

In `README.md`:
- Add the `suno` row at the end of the Supported chatbots table.
- Add a Platform status bullet under the new official-site calibration list:

```md
  - **Suno:** `https://suno.com/chat` was sign-in-gated on public access on 2026-12-25, so its Chat composer, send control, and message selectors are research-based and **unverified live**. PolyMind returns only the text chat reply containing the requested lyrics/style; generated audio and song cards are not extracted.
```

- [ ] **Step 4: Run server and repo tests and confirm pass**

Run: `npx tsx --test test/server.test.ts test/repo.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```sh
git add README.md test/server.test.ts test/repo.test.ts
git commit -m "docs: document experimental Suno chatbot"
```

---

### Task 4: Full verification and publish-safe cleanup

**Files:**
- Verify only; no source changes expected.

- [ ] **Step 1: Run typecheck, full tests, build, and package dry-run**

Run:
```sh
npm run typecheck
npm test
npm run build
npm pack --dry-run
```
Expected:
- TypeScript reports no errors.
- All tests pass (131 previous tests plus new Suno coverage).
- Build succeeds.
- Dry-run tarball still contains only the expected package files; no publish occurs.

- [ ] **Step 2: Check scope and CI workflow untouched**

Run:
```sh
git status --short
git diff 4fadebe..HEAD --stat
git diff 4fadebe..HEAD -- .github/workflows/ci.yml package.json package-lock.json src/server.ts
```
Expected: clean worktree, no changes to CI, package metadata/version, or `src/server.ts`.

- [ ] **Step 3: Push and monitor CI**

Push the commits to `origin/main`. If CI fails only because hosted macOS runners could not be acquired, rerun only the failed jobs later; do not change the CI matrix. Do not create a tag, release, or npm publish.
