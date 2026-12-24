# PolyMind — Suno AI Chat Adapter

Date: 2026-12-25
Status: Draft for approval

## Intent and why

Add Suno AI to PolyMind so OpenCode can ask Suno's web Chat to create song lyrics
and a style/music prompt, and receive that assistant text through the existing MCP
tools alongside the other chatbots.

The chosen scope is a standard experimental chat adapter. Suno's Chat page is
login-gated, and the generated audio is out of scope; this change focuses on the
text response containing the lyrics and style.

## Goals

- Add a 13th chatbot id, `suno`, named `Suno`, with home URL
  `https://suno.com/chat`, dedicated tab `polymind-suno`, and origin
  `https://suno.com`.
- Recognize Suno chat conversation URLs matching `/chat/<slug>` (the route pattern
  exposed by Suno's public client bundle) while rejecting `/chat` itself as a
  saved conversation URL.
- Add a Suno `SiteConfig` with composer, send, assistant/user message, login,
  challenge, error, and rate-limit selectors so existing `list_chatbots`,
  `open_chatbot`, `ask_chatbot`, `ask_panel`, and `read_transcript` flows include
  Suno.
- Return the text chat response that contains the requested lyrics and style as
  the existing assistant text string. No schema changes to existing tool results.
- Mark Suno **experimental** in the README and record honestly whether its chat
  selectors were live-calibrated against a signed-in Suno session or remain
  research-based/unverified.
- Update automated tests for the new id, URL rules, adapter table, tool enums,
  panel limits, instructions, and README status.

## Non-goals

- Downloading, playing, or returning generated audio files.
- Extracting song cards into structured fields such as `title`, `audio_url`,
  `lyrics`, or `style`, or changing `ask_chatbot`/`read_transcript` result schemas.
- Supporting Suno Create, Studio, library, playlists, or song-editing pages.
- Adding a Suno-only MCP tool.
- Bypassing sign-in, CAPTCHAs, verification challenges, rate limits, or site
  restrictions; extraction remains DOM-based through the existing `browse` relay.
- Bumping the package version or publishing a new npm release in this change.

## Anti-goals

- Returning a fake success or unrelated text when Suno renders only cards/audio
  without the requested text.
- Logging or storing prompts, lyrics, style text, transcripts, or generated audio.
- Claiming live Suno support based only on fake-browser tests.
- Disturbing the active `polymind-suno` tab while `read_transcript` reads a
  conversation URL.

## Constraints

- Browser automation must continue through `browse`; no site APIs, private
  endpoints, or API keys.
- Keep the existing generic tool contracts and state semantics unchanged.
- Add Suno through the existing `CHATBOT_IDS`, `CHATBOTS`, `ORIGINS`, and
  `SITE_CONFIGS` maps. `src/server.ts` should not need behavioral changes because
  its chatbot enum, instructions, and panel limits are derived from those maps.
- Public access to `https://suno.com/chat` is signed-out/sign-in-gated; live
  selector calibration requires an already signed-in browser session. If no
  signed-in session is available, use best-effort selectors and mark them
  unverified.
- Existing Node 22+, TypeScript, Zod, MCP, and test setup stays unchanged.

## Approaches considered

### A. Standard experimental chat adapter (chosen)

Add `suno` to the existing chatbot registry and `SiteConfig` table, targeting
Suno Chat's text conversation UI. It participates in all five generic tools and
returns Suno's assistant text containing lyrics and style.

Trade-off: no structured audio/song output, but it fits the current architecture
and keeps the change small and testable.

### B. Adapter plus song-card extraction

Also parse generated song cards for titles, links, lyrics, and style metadata.
Rejected for now because it would require new result fields and broader polling
semantics beyond the chosen lyrics/style text scope.

### C. Suno-specific tool

Add a separate `create_suno_song` tool. Rejected because it duplicates the generic
multi-chatbot workflow and breaks the consistency of `ask_panel` and the shared
tool model.

## Design decisions

- **Chatbot definition:** `id: "suno"`, `name: "Suno"`, `homeUrl:
  "https://suno.com/chat"`, `tabId: "polymind-suno"`, `conversationPath:
  /^\/chat\/[^/]+\/?$/`.
- **Text result:** Prompt Suno with the user's text; the assistant selector and
  text extractor capture the rendered chat reply where Suno provides lyrics and
  style. Audio elements and song cards are not added as separate result fields.
- **Login behavior:** Suno's composer/chat is assumed to require sign-in. Login
  detection must return `login_required` so `open_chatbot` can hand off sign-in
  before sending the prompt.
- **Thread behavior:** `/chat/<slug>` URLs are saved and matched for follow-ups;
  `/chat` and unrelated paths are not treated as saved conversations. If live
  testing shows Suno does not expose conversation URLs in the address bar, stop
  and report that mismatch rather than inventing thread identity rules.
- **Experimental status:** README table row marks `suno` as experimental. Platform
  status notes whether selectors were live-tested with a signed-in browser; if
  not, it says Suno remains research-based and unverified live.
- **Failure behavior:** Reuse explicit statuses (`login_required`,
  `bot_challenge`, `rate_limited`, `browser_disconnected`, `busy`, `timeout`,
  `error`) and standard hint patterns. Do not extract audio or attempt private
  site APIs.

## Touchpoints

- `src/chatbots.ts`: add id, spec, and origin.
- `src/adapters.ts`: add Suno `SiteConfig` and calibration/unverified comments.
- `README.md`: supported chatbots table row, experimental prose, platform status,
  and any relevant tool notes about text-only lyrics/style extraction.
- Tests:
  - `test/chatbots.test.ts`: expected ids and home URL/tab, `/chat/<slug>` accepted,
    `/chat` and foreign URLs rejected.
  - `test/adapters.test.ts`: Suno adapter config expectations and gated/unverified
    classification.
  - `test/server.test.ts`: schema enum, panel max/list count now 13, Suno in
    instructions.
  - `test/repo.test.ts`: Suno marked experimental and documented in README.
- No package version bump, tag, release, or npm publish.

## Verification

- `npm run typecheck`
- `npm test` (including new Suno URL and adapter coverage)
- `npm run build`
- `npm pack --dry-run` to confirm the built package still contains the expected
  files without publishing
- If a signed-in Suno browser session is available, live-calibrate the Chat
  composer/send/reply flow and report exactly what was verified; otherwise state
  clearly that selectors are research-based/unverified live.
