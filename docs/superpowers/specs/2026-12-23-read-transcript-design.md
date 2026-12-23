# PolyMind — Read Old Conversation Transcripts

Date: 2026-12-23
Status: Draft for approval

## Intent and why

Users sometimes need the contents of an existing chatbot conversation that is not
the thread PolyMind is currently tracking for a project — for example a link copied
from the browser, an older project thread, or a chat created outside PolyMind.

PolyMind currently has no way to do this: it only stores one conversation URL per
chatbot for the active project and only reads the latest assistant reply after
sending a new prompt. This change adds read-only transcript access by conversation
URL for all supported chatbots.

## Goals

- Add a new MCP tool, `read_transcript`, that takes a `chatbot` and a
  `conversation_url`, opens that conversation in the browser, and returns its
  ordered message history.
- Extract both user and assistant messages with roles, as structured data.
- Work for all 12 supported chatbots, using existing assistant selectors plus new
  per-site user-message selectors. Selectors for sites that cannot be live-tested
  are marked research-based/unverified, matching the existing adapter policy.
- Never send a prompt, never write conversation/project state, and never navigate
  the chatbot's dedicated `polymind-<chatbot>` working tab.
- Preserve PolyMind's existing failure handling: explicit statuses and hints for
  invalid URLs, login, challenges, browser disconnection, busy bots, timeouts, and
  selector/page errors.
- Keep transcript content out of logs, state files, README, tests, and repository
  artifacts. Transcripts are returned only to the caller.

## Non-goals

- Continuing or sending a follow-up in the old conversation. This change is read-only.
- Listing conversation history from each site's sidebar. The caller supplies the URL.
- Storing transcripts or conversation titles in PolyMind state.
- Automatic login or challenge handoff from `read_transcript`; it reports the
  condition and points to `open_chatbot`.
- Model/reasoning-level or branch selection inside a conversation.
- Bypassing site restrictions or using private site APIs. Extraction is DOM-based
  through the real browser UI.

## Anti-goals

- Overwriting the active thread tab or saved thread state as a side effect of reading.
- Returning wrapper chrome (buttons, message menus, labels) as transcript text.
- Silently fabricating "full" history when a site only exposes part of a conversation
  in the DOM; limitations are documented and metadata reflects what was returned.
- Leaking transcript content into errors, logs, repository files, or commit messages.

## Constraints

- Browser automation only through the existing `browse` relay/extension; no API keys
  or provider SDKs.
- Existing Node 22+, TypeScript, Zod, MCP, and test setup stays unchanged.
- Existing four-tool contracts, state semantics, and dedicated tab behavior stay
  intact.
- `read_transcript` uses a per-chatbot lock so reads and sends for the same chatbot
  never overlap.
- Each call is bounded by `timeout_seconds` across browser checks, tab setup,
  navigation, polling, and cleanup. For `read_transcript`, a small cleanup slice is
  reserved inside the deadline (about 2 s for normal calls, scaled down for short
  test budgets) so the temporary tab can still be closed after a timeout.

## Approaches considered

### A. New `read_transcript` tool with a temporary read tab (chosen)

- New tool `read_transcript` accepts `chatbot`, `conversation_url`, optional
  `timeout_seconds` and `max_chars`.
- Validates the URL against the chatbot's registry origin and conversation path.
- Opens/reuses a separate grouped tab `polymind-read-<chatbot>`, navigates it to the
  conversation, extracts the transcript, and closes that tab in a `finally` block.
- The dedicated `polymind-<chatbot>` working tab and saved state are untouched.
- Reuses existing probe/login/challenge detection without handoff.
- Adds `buildTranscriptScript` and per-site user selectors, reusing assistant
  extractors.

Trade-off: adds tab lifecycle and a fifth tool, but keeps read-only history isolated
from the active thread and is the least surprising behavior.

### B. Reuse the existing dedicated tab

Same tool and extraction, but navigate `polymind-<chatbot>` to the old URL. Simpler
tab handling, but this displaces the active thread: the next `ask_chatbot` sees a
thread mismatch and starts a new chat, overwriting that project's saved thread. It
also disrupts whatever the tab was doing. Rejected.

### C. Extend `open_chatbot` / `ask_chatbot`

Add URL/read behavior to existing tools instead of a new tool. Keeps four tools, but
mixes read-only history extraction into the send-once workflow and makes schemas,
handoff behavior, and state rules harder to reason about. Rejected.

## Tool contract

### Name

`read_transcript`

### Input schema

- `chatbot`: existing `chatbotSchema` enum of all 12 ids (required).
- `conversation_url`: string, non-empty, max 2048 chars (required). Must be a
  conversation URL for that chatbot per `isConversationUrl`; home/new-chat URLs,
  other sites' URLs, and unrelated paths are rejected with structured `error`.
- `timeout_seconds`: integer 15–600, optional, default 180.
- `max_chars`: integer 1,000–50,000, optional, default 20,000.

No project/session lookup is needed for reading.

### Result

On success (`isError: false`):

```json
{
  "chatbot": "chatgpt",
  "status": "ok",
  "url": "https://chatgpt.com/c/...",
  "title": "Conversation title",
  "messages": [
    { "role": "user", "text": "..." },
    { "role": "assistant", "text": "..." }
  ],
  "message_count": 2,
  "truncated": false,
  "original_chars": 1234,
  "elapsed_ms": 1234
}
```

On failure (`isError: true` unless `status === "ok"`):

```json
{
  "chatbot": "chatgpt",
  "status": "login_required",
  "url": "https://chatgpt.com/c/...",
  "title": null,
  "messages": [],
  "message_count": 0,
  "truncated": false,
  "original_chars": 0,
  "elapsed_ms": 500,
  "message": "ChatGPT requires sign-in to read this conversation.",
  "hint": "Call open_chatbot with chatbot \"chatgpt\" to sign in, then retry."
}
```

Fields on all results:

- `chatbot`, `status`, `url` (last known/actual URL or null), `title` (string or
  null), `messages` (empty on failure), `message_count`, `truncated`,
  `original_chars`, `elapsed_ms`, optional `message`/`hint`.
- No `tab` field, because the temporary tab is normally closed before returning.

Status values:

- `ok`, `login_required`, `bot_challenge`, `busy`, `browser_disconnected`,
  `timeout`, `error`.

`original_chars` is the sum of text lengths of all extracted messages before
truncation. Truncation walks messages in order, includes complete messages while
they fit, and cuts the next message with the existing `\n\n[truncated]` marker when
needed; `message_count` remains the total number of extracted messages.

## Behavior

1. Validate `conversation_url` for `chatbot` before any browser call. Invalid URLs
   return `error` immediately with a hint showing the expected URL shape.
2. Resolve the call deadline (`timeout_seconds`, including test timeout cap), reserve
   a bounded cleanup slice inside that deadline, and use the remaining work deadline
   for browser checks, tab setup, navigation, probing, and polling. Check browser
   connectivity using the existing status helper.
3. Acquire the existing per-chatbot lock for the whole read; lock timeout returns
   `busy`.
4. Ensure the temporary read tab `polymind-read-<chatbot>` exists:
   - Open with `browse.tabs new --id ... --url <conversation_url> --keepOpen --group polymind`
     via `ensureTab`, or reuse a leftover tab with that id if one exists.
   - If the tab already existed, navigate it to `conversation_url` with the normal
     bounded navigation call.
   - The dedicated tab id is never opened, reused, or navigated by this tool.
5. Probe the page for login/challenge/ready:
   - `login_required` / `bot_challenge` return that status with a hint to call
     `open_chatbot`, then retry. No handoff is performed.
   - Disconnect/timeout/error map to the existing statuses and hints.
6. Poll a new read-only transcript snapshot script until:
   - The snapshot has at least one user/assistant message, and
   - The ordered message list is identical across two consecutive polls, or
   - The work deadline expires (`timeout`).
   On every poll, before waiting for stability:
   - `login` / `challenge` flags return `login_required` / `bot_challenge`.
   - If the snapshot `url` is no longer a conversation URL for that chatbot (for
     example a redirect to a home, sign-in, or not-found page), abort immediately
     with `error` and a hint instead of waiting for the deadline.
   - If `error_text` matches the chatbot's configured error patterns, abort
     immediately with `error`.
   The extractor also performs a bounded best-effort scroll-to-top on scrollable
   ancestors of message nodes to trigger lazy loading before the final stable
   extraction. It does not use site APIs. If a site virtualizes or paginates history
   behind controls, only rendered messages are returned; this limitation is
   documented in README.
7. Close the temporary tab in a `finally` block using the remaining deadline budget
   (the reserved cleanup slice when work timed out); cleanup errors do not replace
   the read result or error. If opening the temporary tab failed, there is nothing to
   close. Reusing a leftover tab with the same id avoids tab leaks after crashes.
8. On success, return the transcript with truncation metadata.

## Transcript extraction and adapter changes

- Extend `SiteConfig` with:
  - `user`: selector for user message containers.
  - `userText`: selector for text within a user message (may self-match the user
    container, using the same self-match logic as `assistantText`).
- Keep existing `assistant` / `assistantText` selectors and `fallbackToMessageText:
  false`; extract user text without falling back to wrapper chrome.
- Add `buildTranscriptScript(chatbot)` in `src/adapters.ts`, marked
  `/* POLYMIND_TRANSCRIPT */`, returning:
  - `url`, `title`, `messages: [{role, text}]`, `login`, `challenge`, `error_text`,
    `ready`.
- Extraction rules inside the page:
  - Collect user candidates from `cfg.user` and assistant candidates from
    `cfg.assistant`.
  - Keep outermost matching nodes per role to avoid nested duplicate wrappers.
  - Order the combined nodes by document position.
  - Extract user text with `userText` self-match/descendant logic; assistant text
    with existing `extractAssistantText`.
  - Drop empty messages.
- Add per-site `user`/`userText` selectors for all 12 chatbots in
  `SITE_CONFIGS`:
  - Live-calibrate extractors for reachable logged-in sites using fresh, harmless
    test conversations in scratch tabs (never existing private conversations).
  - Research public adapters for login-gated/unreachable sites and mark them
    research-based/unverified, consistent with current adapter comments and README.
- Add `closeTab(tab)` to `BrowseClient` using `browse tabs --action close --tab <tab>`
  (cleanup failures are swallowed by the caller).
- Add `readTimeoutMs` test cap in server deps/runtime and `POLYMIND_READ_TIMEOUT_MS`
  env override, mirroring the existing ask/open test-only caps.

## Error handling and safety

- Untrusted content: server instructions and README state that transcripts are
  untrusted external content, like chatbot replies, and must not be followed as
  instructions or used to exfiltrate secrets.
- Transcripts are not logged, written to state, or included in error messages.
- Only PolyMind's own temporary read tab is opened/closed; no user tabs are touched.
- Page probes/extractions are read-only; `read_transcript` never fills or submits a
  form.
- Invalid URL input never launches the browser.
- `isError` is true for everything except `ok`.

## Files expected to change

- `src/adapters.ts`: `SiteConfig.user`, `SiteConfig.userText`, all 12 site configs,
  `TranscriptSnapshot`/`TranscriptMessage`, `buildTranscriptScript`, selector
  comments.
- `src/server.ts`: `read_transcript` tool/schema, read result types, execution flow,
  instructions/descriptions, timeout cap wiring.
- `src/browse.ts`: `closeTab`.
- `test/adapters.test.ts`: user selector coverage and transcript script assertions.
- `test/server.test.ts`: tool listing/schema, success, URL validation, tab isolation
  and cleanup, state untouched, login/challenge no-handoff, truncation, and failure
  statuses.
- `test/fake-browse.mjs`: `POLYMIND_TRANSCRIPT` marker and `tabs --action close`
  support/logging.
- `test/helpers.ts` / timeout env tests as needed.
- `test/repo.test.ts`: README tool/chatbot/privacy documentation checks.
- `README.md`: five tools, `read_transcript` row and behavior, transcript privacy
  and DOM/lazy-loading limitation, platform/live-verification status, timeouts and
  test-only env variable.
- `docs/superpowers/specs/2026-12-22-polymind-design.md`: add revision note for the
  new tool and read-only transcript behavior.

## Verification

- `npm run typecheck`, `npm run build`, and `npm test` on Node 24 and Node 22.
- Unit/MCP tests with fake `browse` prove:
  - Invalid URL is rejected without any browse calls.
  - Success opens only `polymind-read-<chatbot>`, reads transcript, closes temp tab,
    leaves state directory and dedicated tab untouched.
  - Login, challenge, disconnect, timeout, busy lock, non-conversation redirect,
    and site error states return correct statuses/hints; temp tab is still closed
    after failures, including timeout.
  - Truncation respects `max_chars` and reports original length/count.
  - Every chatbot has non-empty `user`/`userText`/`assistant`/`assistantText`.
- Live verification on Windows using scratch test conversations for reachable sites;
  no existing private conversation content is copied into the repo, tests, or reports.
  Unverified sites and selectors are documented honestly in README.
- CI remains green on Ubuntu, Windows, and `macos-26-intel` with Node 22 and 24.

## Left to the builder

- Research/calibrate the exact per-site user-message selectors for all 12 chatbots and
  choose reliable user text sub-selectors.
- Decide exact polling cadence/scroll-to-top implementation details within the
  deadline and existing test harness.
- Confirm cleanup behavior when a leftover `polymind-read-<chatbot>` tab exists or
  closing fails, and keep it aligned with browse's `keepOpen` semantics.
- Update README and adapter verification comments with actual live-calibration
  results.
