# PolyMind — Browser-Backed Multi-AI MCP Server

Date: 2026-12-22
Status: Approved with revisions (2026-12-22); roster expanded (2026-12-22/23)

## Roster expansion (2026-12-22/23)

The registry and MCP schemas were expanded from three to twelve official provider websites:
`claude`, `chatgpt`, `gemini`, `qwen`, `zai`, `deepseek`, `kimi`, `grok`, `perplexity`,
`mistral`, `copilot`, and `aistudio` (Google AI Studio). `ask_panel` now accepts 1–12 unique
chatbots. Some sites render a composer while signed out and only open a login flow on send, so
site adapters can mark login
markers as authoritative even when a composer is visible; guest-capable sites such as Qwen and
Z.ai leave that override off. Qwen's `/c/guest` URL and Perplexity's `/search/new/...` URLs are
not treated as stable conversation identities. A read-only transcript tool is specified separately
in `docs/superpowers/specs/2026-12-23-read-transcript-design.md`. See `README.md` for the exact
live-verification status of each adapter; the original three-chatbot design below is retained as
historical context.

## Live spike (completed 2026-12-22)

Before building the full server, a throwaway live test was run through the paired `browse` relay and Opera:

- Pairing succeeded; Claude, ChatGPT, and Gemini tabs all showed logged-in UIs.
- **Claude first prompt:** asked for exactly `POLYMIND_SPIKE_OK` plus one sentence. The tab moved from `https://claude.ai/new` to a `/chat/<id>` URL and the full reply was read back after streaming finished.
- **Claude follow-up:** asked for exactly `POLYMIND_FOLLOWUP_OK` and `19 + 23 = 42` in the same tab. The URL stayed the same, the reply was read back in full, and the thread contained both assistant messages.

This confirmed the `browse execute` send/read approach, Claude's current DOM hooks, and follow-up continuity. The full server is built only after the user reviews this spike result.

## Intent

Give OpenCode a local MCP server, **PolyMind**, that lets it consult other AI chatbots — Claude, ChatGPT, and Gemini — through their real web chat interfaces. The user explicitly chose browser automation over paid provider APIs. PolyMind drives the already-installed `browse` extension/relay to reuse the real browser and its existing logins.

Typical use: the OpenCode agent asks Gemini for a high-level design, asks Claude for implementation logic or a review, and asks ChatGPT for an alternative approach, then writes the code itself.

## Public availability check: `browse`

Checked on 2026-12-22. `browse` is publicly installable; no private access is needed.

- Public GitHub repository: <https://github.com/anomalyco/browse> (MIT, public).
- Public npm package: `@opencode/browse` v0.5.1 (`npm view @opencode/browse`), with `bin` launcher; npm launcher requires Node >= 22.
- Public install scripts: <https://opencode.ai/browse/install> (macOS/Linux, HTTP 200) and <https://opencode.ai/browse/install.ps1> (Windows, HTTP 200).
- Browser extension: public Chrome Web Store listing `mfnicocicmmlkpjnaffgihfjhdgjkdjg` for Chrome, Edge, Brave, Arc, Helium, Vivaldi, Opera, and Chromium; Firefox support is beta via add-on or WebDriver BiDi.
- Platforms in the public install script: macOS x64/arm64, Linux x64/arm64 (including a baseline build for x64 CPUs without AVX2), Windows x64, and Windows arm64 (uses the x64 build).
- Alternative public installs: `npx @opencode/browse install`, `npm i -g @opencode/browse` then `browse install`, bun/pnpm/yarn/volta, and Arch AUR `opencode-browse-bin`.

Known upstream caveat: on Windows with Smart App Control enforced, the unsigned `browse.exe` may be blocked. The README will document this.

## Goals

- One local stdio MCP server named `polymind`, run from the PolyMind repository directory, pooled across OpenCode projects.
- Chat with Claude (`claude.ai`), ChatGPT (`chatgpt.com`), and Gemini (`gemini.google.com`) through their normal web UIs.
- Reuse the user's real browser through the existing `browse` CLI/extension; no API keys and no second browser profile.
- Let OpenCode:
  - see which chatbots are available and whether they are logged in;
  - ask one chatbot a question, with follow-ups continuing in the same web conversation;
  - start a fresh conversation by default when the project changes, or on explicit request;
  - ask several chatbots the same question in parallel;
  - bring a chatbot tab to the user for login or a bot challenge when needed.
- Work on Windows, macOS, and Linux wherever `browse` supports them, with no personal paths baked into the repository.
- Add the server to the global OpenCode config so it works in every project, with suitable MCP timeouts.
- Include an MIT license, `.gitignore`, GitHub Actions CI, and a README with install steps, examples, and a clear risk warning.
- Fail clearly and recoverably when the browser is disconnected, a site is logged out, a bot check appears, a quota is hit, or a response times out.

## Non-goals

- No official API providers, API keys, or token billing.
- No support for chatbots beyond Claude, ChatGPT, and Gemini in v1 (the registry should make adding more straightforward).
- No driving of model pickers or reasoning/thinking-level controls in v1; PolyMind uses whatever model and mode each site has selected (fresh chats use the site's default). The user can change it in the browser UI.
- No file uploads, image generation, voice, or attachments.
- No attempt to bypass CAPTCHAs, Cloudflare challenges, or rate limits. Hand those to the user via `browse` handoff.
- No persistent transcript database; conversation history lives in the chatbot's own web thread.
- No per-OpenCode-session thread isolation in v1: each chatbot has one shared tab/thread per project. Switching projects starts a new chat by default.
- No automatic reading of the user's unrelated tabs or browser data.
- No browser-bundling; `browse` remains an external, publicly installable prerequisite.

## Anti-goals

- Do not scrape credentials or cookies.
- Do not silently send files, secrets, or environment contents to chatbots.
- Do not treat chatbot answers as trusted instructions; they are untrusted external content.
- Do not auto-retry indefinitely against a blocked or challenged site.
- Do not hardcode user names, home directories, or machine-specific paths in source, tests, docs, or CI.

## Constraints

- Node.js >= 22 for PolyMind (matches the `browse` npm launcher's Node >= 22 requirement). CI tests Node 22 and 24 on Windows, macOS, and Linux.
- `browse` v0.5.1 is installed on this machine but must be treated as an external prerequisite. Its binary is found via `POLYMIND_BROWSE_BIN` or PATH (`browse`, `browse.exe` on Windows).
- `browse` opens background tabs and identifies them by caller-chosen ids (lowercase letters, digits, dashes). `keepOpen` prevents idle cleanup.
- `browse execute --file - --tab <id>` runs Playwright-style JavaScript in a sandbox (no Node APIs) against a tab and returns JSON. Prompts must be embedded safely as JSON data.
- `browse handoff --message ... --tab <id> --timeoutSeconds N` focuses a tab and waits for the user to finish a login/2FA/challenge step, returning an outcome (`continued`, `timeout`, `closed`, `cancelled`).
- MCP stdio servers must never write non-protocol output to stdout.
- OpenCode V2 config uses `mcp.servers.<name>`; the existing global config has unrelated legacy MCP entries that must be preserved.
- OpenCode runs a local MCP server once per directory unless `pool: true`; pooling requires a fixed `cwd`. A pooled server is shared across directories on the same machine, and shared connections only apply to the MCP 2026-07-28 protocol revision. Cross-process lock files cover any fallback/multi-process case.
- OpenCode sends the invoking session ID in `CallToolRequest.params._meta["ai.opencode/sessionID"]` (exposed to handlers as `ctx.mcpReq._meta`). The OpenCode API `GET /api/session/{sessionID}` returns `projectID` and `location.directory`; `opencode api get /api/session/<id>` exposes it via the documented CLI.
- OpenCode MCP timeout docs (checked 2026-12-22): per-server `timeout` overrides `mcp.timeout`; fields are `startup`, `catalog`, and `execution` in milliseconds, with defaults of 30 s, 30 s, and 12 h.

## Approaches considered

1. **`browse` + real browser (chosen).** Reuse the installed relay/extension. Best chance of working with real logged-in sessions and bot defenses. Trade-off: depends on `browse` and the browser staying available; pairing required once.
2. **Playwright with a dedicated persistent profile (rejected).** Self-contained, but needs fresh logins in an automation-controlled browser, adds a heavy dependency, and is more likely to be challenged by Cloudflare/Google.
3. **Provider APIs / OpenRouter (rejected).** Reliable and clean, but the user explicitly wants web chat UIs rather than API billing or stored API credentials.

## Design

### Project layout

```text
PolyMind/
  package.json            ESM, TypeScript, Node >= 22
  tsconfig.json
  LICENSE                 MIT
  .gitignore
  README.md               install steps, examples, limitations, risk warning
  .github/workflows/ci.yml
  docs/superpowers/specs/2026-12-22-polymind-design.md
  src/
    index.ts              stdio entrypoint; starts the MCP server
    server.ts             createPolyMindServer(...) and tool registration
    browse.ts             BrowseClient wrapper around the browse CLI
    opencode.ts           resolve project identity from OpenCode session metadata
    state.ts              app-data state dir, state files, lock files
    chatbots.ts           chatbot registry (ids, names, URLs, login hints)
    adapters.ts           sandboxed JS snippets for probe/send/read per site
    locks.ts              per-chatbot queue + cross-process lock file
  test/
    fake-browse.mjs       scriptable fake browse executable for tests
    fake-opencode.mjs     scriptable fake OpenCode CLI for tests
    *.test.ts             unit and MCP-level tests
  dist/                   compiled JS (what OpenCode runs)
```

Runtime dependencies: `@modelcontextprotocol/server` (v2 line, currently 2.6.0) and `zod` (>= 4.2, needed for SDK schema conversion). Dev dependencies: `typescript`, `tsx`, `@types/node`, and `@modelcontextprotocol/client` for MCP-level tests. No browser automation package; `browse` is the browser driver. `package-lock.json` is committed for reproducible CI.

### Portability and state locations

No personal paths appear in source, tests, docs, or CI. The only machine-specific paths live in the user's OpenCode config entry, generated/filled locally at install time.

State directory resolution (in order):

1. `POLYMIND_STATE_DIR` if set.
2. Windows: `%LOCALAPPDATA%\PolyMind` (fallback `%APPDATA%\PolyMind`).
3. macOS: `~/Library/Application Support/PolyMind`.
4. Linux/other: `$XDG_STATE_HOME/polymind` if set, else `~/.local/state/polymind`.

Under the state directory:

```text
<state-dir>/
  locks/<chatbot>.lock       cross-process lock (JSON: pid, token, created_at)
  state/<chatbot>.json       last project key/label and saved thread URL for that chatbot
```

Directories are created with user-only permissions where the OS supports it (`0o700`; files `0o600`). Lock and state files live here — never in the repository. The README documents these locations and the override variable.

### Chatbot registry

| id | Site | Home URL | Dedicated tab id |
| --- | --- | --- | --- |
| `claude` | Claude | `https://claude.ai/new` | `polymind-claude` |
| `chatgpt` | ChatGPT (GPT) | `https://chatgpt.com/` | `polymind-chatgpt` |
| `gemini` | Gemini | `https://gemini.google.com/app` | `polymind-gemini` |

All PolyMind tabs are opened with `keepOpen` and group `polymind`. PolyMind only reads or controls tabs whose ids it owns. The registry is data-driven so adding a fourth chatbot is mostly an adapter plus an entry.

### Project identity and "new chat on project change"

Resolved for every `ask_chatbot` and `ask_panel` call, in order:

1. Optional `project` tool argument (trimmed, 1–512 chars), for non-OpenCode callers or manual override.
2. OpenCode session metadata: read `sessionID = ctx.mcpReq._meta["ai.opencode/sessionID"]`, then run the OpenCode CLI `opencode api get /api/session/<sessionID>` and parse `data.projectID` (preferred key: `opencode:<projectID>`) or `data.location.directory` (fallback key: `dir:<normalized path>`). Session→project lookups are cached briefly in memory (30 s) to avoid repeated CLI calls.
   - OpenCode CLI resolution: `POLYMIND_OPENCODE_BIN` if set, else `opencode` on PATH (handling `.cmd`/`.ps1` shims on Windows), else on Windows a Rune desktop CLI fallback at `%APPDATA%\rune-opencode\cli\*\opencode-cli.exe` (newest version directory). A candidate that fails to run is skipped. No machine-specific path is hardcoded.
   - If a session ID exists but the lookup fails, the fallback project key is `session:<sessionID>` (conservative: different sessions do not share a thread).
3. `POLYMIND_PROJECT` environment variable, for other MCP clients.
4. `"default"`.

Behavior:

- `new_chat` is optional: **omitted = automatic**, `true` = force a new chat, `false` = force continuation.
- In automatic mode, PolyMind continues the current chat **only if all of these hold**: saved state exists, its project key matches the resolved project, its saved `thread_url` is present, the dedicated tab exists, and the tab's current URL matches that saved `thread_url` (same thread identity). Otherwise it starts a new chat by navigating to the home URL before sending. Reasons: `project_changed`, `thread_mismatch` (same project but missing/different saved URL), `new_tab`, or `no_existing_thread`.
- `new_chat: true` always starts a new chat (`requested`). `new_chat: false` continues the current tab even if the project changed or the URL differs (`forced_continue`); if no conversation exists at all, a new tab/thread is still created (`new_tab`/`no_existing_thread`).
- **State ordering (required):** after deciding and before sending anything, atomically write `state/<chatbot>.json` with the resolved project key/label and `thread_url: null` — marking the current project and clearing the old thread URL. Then navigate/send. As soon as the tab reaches a real conversation URL after sending (poll the URL briefly if needed), atomically save that new `thread_url` — even if the reply later times out, errors, or is rate-limited. The saved URL is only cleared at the start of the next ask.
- `continued` is true only when no new chat was started, the pre-send URL was a real conversation URL, and the post-send URL is the same thread.
- Results include `new_chat` (boolean), `new_chat_reason` (`requested`, `project_changed`, `thread_mismatch`, `new_tab`, `no_existing_thread`, `continued`, or `forced_continue`), and `continued`.
- `open_chatbot` does not send a message or change project state.

### MCP tools

All tools return JSON in a text content block. Errors are reported as `isError: true` only when the tool could not produce a useful result; panel results can contain mixed per-chatbot statuses.

Common limits and fields:

- `prompt` is required, non-empty, and at most **30,000 characters**. Longer prompts are rejected by schema validation before touching the browser.
- `timeout_seconds` is an integer from **15 to 600**; default **180** for `ask_chatbot`/`ask_panel` and **300** for `open_chatbot`. It covers the whole call, including queue/lock wait, project lookup, tab setup, and any login/challenge handoff.
- `max_chars` is an optional integer from **1,000 to 50,000**; default **20,000** per chatbot response. Responses longer than the cap are truncated and reported with `truncated: true` and `original_chars`.
- Successful `ask_*` results include `url` (the final conversation URL), `new_chat`, `new_chat_reason`, and `continued`.

1. **`list_chatbots`** — no arguments.
   - Checks `browse status --json` for browser connectivity and `browse tabs` for PolyMind tabs.
   - For each known chatbot returns: `id`, `name`, `url`, `tab_id`, `tab_open`, `status` (`ready`, `login_required`, `bot_challenge`, `not_open`, `browser_disconnected`, `unknown`), and a short hint.
   - Does not open tabs or navigate. If a tab exists, a lightweight probe checks login/challenge state; probe failures degrade to `unknown` rather than failing the whole call.

2. **`open_chatbot`** — `{ chatbot, timeout_seconds? }`.
   - Ensures the dedicated tab exists (opening it at the home URL if needed), waits for it to settle, and probes the page.
   - If login is needed, calls `browse handoff` with a clear message ("Sign in to Claude in this tab, then click Continue.") for up to the remaining timeout, then re-probes.
   - If a CAPTCHA/Cloudflare/bot challenge is showing, calls `browse handoff` ("Complete the verification in this tab, then click Continue.") for up to the remaining timeout, then re-probes.
   - Returns `{ chatbot, status: "ready" | "login_required" | "bot_challenge" | "browser_disconnected" | "timeout" | "error", url, tab, message }`.
   - Intended for initial setup and for recovering from `login_required` or `bot_challenge`.

3. **`ask_chatbot`** — `{ chatbot: "claude" | "chatgpt" | "gemini", prompt, new_chat?: boolean, project?: string, timeout_seconds?: number, max_chars?: number }`.
   - Defaults: `new_chat` omitted (automatic project-based behavior), `timeout_seconds = 180`, `max_chars = 20000`.
   - Serializes per chatbot (in-process queue plus cross-process lock file) so two calls cannot type into the same tab at once.
   - Resolves project identity as described above.
   - Checks browser connectivity, ensures the tab exists, probes the page. If logged out, performs the same bounded handoff flow as `open_chatbot` (unless the remaining time is too short), then re-probes. If a bot challenge is showing, it does **not** auto-handoff; it returns `bot_challenge` with a hint to call `open_chatbot`.
   - Determines whether to start a new chat using the state/URL-matching rules above. Before sending, saves the current project with `thread_url: null`.
   - Before sending, if a previous generation is still streaming, waits for it to finish within the deadline; if it never finishes, returns `busy` with a hint to retry or use `new_chat: true`.
   - **Send once, then poll:** a short `browse execute` call fills the composer and submits the prompt exactly once; it never waits for the full reply. The server then saves the new conversation URL as soon as it appears and checks for the reply using short, read-only `browse execute` calls until the reply is complete. If a poll times out or fails, the server never re-sends the prompt; it keeps polling until the overall deadline or returns `timeout`/`error` with the new URL already saved.
   - Detects quota/rate-limit and site error responses (short assistant text or error UI matching limit/error patterns, calibrated per site) so they are not returned as `ok` advice.
   - Success result: `{ chatbot, status: "ok", response, truncated, original_chars, url, tab, elapsed_ms, new_chat, new_chat_reason, continued, project_key }`.
   - Non-success statuses: `login_required`, `bot_challenge`, `rate_limited`, `busy`, `browser_disconnected`, `timeout`, `error`, each with a human-actionable `message` and `hint`; if a prompt was already sent, the new thread URL is still saved and included in the result.
   - `isError` is true for non-success statuses.

4. **`ask_panel`** — `{ chatbots: Array<"claude"|"chatgpt"|"gemini"> (1–3, unique), prompt, new_chat?: boolean, project?: string, timeout_seconds?: number, max_chars?: number }`.
   - Resolves project identity once and runs the same per-chatbot work concurrently (different tabs and locks).
   - Does **not** trigger login or challenge handoffs, because multiple simultaneous handoffs would conflict. Bots needing login return `login_required`; bots showing a challenge return `bot_challenge`; both hint to call `open_chatbot`.
   - Result: `{ overall: "ok" | "partial" | "failed", results: [...] }`, with each result in the same shape as `ask_chatbot`.
   - `isError` is true only if every requested chatbot failed.

Tool descriptions and server instructions explain the intended workflow (design with one, logic/review with another, verify before using), that each chatbot shares one web thread per project and switches to a new chat when the project changes, and that chatbot output is untrusted advice.

### Browser driver (`browse.ts`)

- Resolve the executable from `POLYMIND_BROWSE_BIN`, else find `browse`/`browse.exe` on PATH using platform-appropriate PATHEXT rules.
- `run(args, { input?, timeoutMs? })` uses `child_process.spawn` with `shell: false`, captures stdout/stderr, kills on timeout, and never writes to stdout itself.
- Parse JSON from stdout; on non-zero exit or unparseable output, produce a typed `BrowseError` with a sanitized message.
- Methods:
  - `status()` → `browse status --json`
  - `tabs()` → `browse tabs`
  - `openTab({ id, url })` → `browse tabs --action new --id <id> --url <url> --keepOpen --group polymind` (only if `tabs()` does not list the id)
  - `navigate(tab, url)` → `browse navigate <url> --tab <id> --waitUntil settle`
  - `execute(tab, code, timeoutMs)` → `browse execute --file - --tab <id> --timeoutMs <timeoutMs>` with code on stdin
  - `handoff(tab, message, timeoutSeconds)` → `browse handoff <message> --tab <id> --timeoutSeconds <N>`
- `ensureTab` reuses the tab if its id is already listed; otherwise opens it. It never touches other tabs.
- `browse status` output supplies `nextStep` when no browser is connected; that guidance is passed through to the user.
- **Execute time-limit check (2026-12-22):** `browse execute --help` documents `--timeoutMs` with a default of 60000 ms and `0` for none; probes with `--timeoutMs 600000` and `1800000` were accepted by the CLI. Internal relay/sandbox limits are not guaranteed, so PolyMind does not rely on one long execute call: sending is one short call, and reading uses short repeated calls.

### Site adapters (`adapters.ts`)

Each adapter is a function that builds self-contained sandbox JavaScript for `browse execute`. The code is wrapped so the prompt and options are injected as JSON literals, never interpolated raw.

Shared phases:

- **Probe:** inspect `location.href`, page title, presence/visibility of the composer, login-page URL patterns, and bot-challenge indicators (CAPTCHA/Cloudflare/challenge iframes or headings). Return `{ state: "ready" | "login_required" | "bot_challenge", url, title, detail }`. Composer presence is the main readiness signal; a visible login button alone does not mean logged out if chatting works.
- **Send (once):** a short `browse execute` call (≤ 30 s) reads the current assistant-message baseline, focuses the composer, fills the prompt, submits exactly once (Enter or the site's send button), and returns `{ sent: true, url, title, baseline_count, baseline_text }`. It does not wait for the reply and is **never** retried automatically. If it throws before confirming submission, the server reports `error` and tells the caller to check the tab; it does not re-run the send blindly.
- **Capture thread URL:** immediately after send, short read-only calls check the URL and save the first real conversation URL to state, even if the reply later fails or times out.
- **Poll (read-only):** short `browse execute` calls (≤ 20 s each) with no input side effects return `{ url, title, count, streaming, stop_visible, assistant_text, error_text, challenge, login }`. The reply is complete when a new/changed assistant message exists, no stop/streaming control is active, and the extracted assistant text is unchanged across two consecutive polls (about 1.5–2 seconds apart). Extract only assistant-side content (for example Claude's `.standard-markdown` inside `[data-testid="assistant-message"]`), not the user's echoed prompt, hidden headings, or UI chrome. Return `{ status: "ok" | "timeout" | "busy" | "bot_challenge" | "login_required" | "rate_limited" | "error", response, url, title, message? }`. Poll timeouts never cause a resend.
- **Continuity:** each adapter knows its conversation-URL pattern (for example Claude `/chat/<id>`, ChatGPT `/c/<id>`, Gemini `/app/<id>`). The server compares the saved thread URL with the tab URL before sending, and the pre-send URL with the post-send URL for `continued`.
- **Rate limits/errors:** check site error UI (alerts, error banners) and short assistant replies matching limit/error phrases (for example "usage limit", "message limit", "try again in", "rate limit", "too many requests", "reached your limit", "quota exceeded"). Classify these as `rate_limited` or `error`, not `ok`. Patterns are per-site and calibrated live; long substantive answers are not misclassified just because they mention rate limits.
- Before sending, if a previous generation is still streaming, wait for it to finish within the deadline before starting; if it never finishes, return `busy` with guidance instead of interleaving prompts.
- Site-specific selectors and streaming indicators live in one clearly marked table per site so they can be updated when UIs change. Exact selectors will be calibrated against the live pages after the browser is paired and logged in; tests cover the orchestration logic, while live smoke tests cover selectors.

Handling special pages: if a CAPTCHA/Cloudflare/bot challenge is detected, return `bot_challenge` with a hint to call `open_chatbot` and complete it manually (handoff) or retry later. Never loop or try to defeat it.

### Conversation semantics

- One persistent web conversation per chatbot tab per project. In the same project, `ask_chatbot` without `new_chat` continues that conversation **only when the tab URL matches the saved thread URL**; otherwise it starts a new chat (unless `new_chat: false`).
- `new_chat: true` always starts a fresh thread by navigating to the chatbot's home URL before sending.
- `new_chat: false` forces continuation of the current tab thread even after a project change or URL mismatch, and saves the current project and new thread URL once available.
- Before sending, state is marked with the current project and `thread_url: null`; as soon as a real conversation URL exists after sending, it is saved even if the reply later fails or times out.
- `open_chatbot` does not clear an existing conversation or change project state.
- `continued` is computed from actual thread URLs, so if the user or site started a fresh thread, the caller sees `continued: false` even without `new_chat`.
- Closing a tab or restarting the browser loses the thread; the next call opens a fresh tab. The MCP server keeps no transcript.

### Concurrency and timeouts

- In-process per-chatbot async queue serializes work for the same site.
- Because OpenCode may still run more than one PolyMind process, each chatbot also has a cross-process lock file at `<state-dir>/locks/<chatbot>.lock` (created atomically with `wx`; contains pid, unique token, timestamp). A lock whose PID is no longer alive, or whose mtime is older than 15 minutes, is reclaimed. Release in `finally` only if the file still holds our token. Lock acquisition polls with backoff and counts against the caller's timeout; on expiry the tool returns `busy`.
- `ask_panel` fans out across distinct chatbots in parallel.
- The outer tool timeout is `timeout_seconds`. The send call is short (≤ 30 s); reply polling uses short read-only execute calls (≤ 20 s each), with child-process kill margins and an overall deadline. A poll timeout or failure never re-sends the prompt. The adapter's deadline fires first so the tool can return a structured `timeout` instead of being killed.
- Login/challenge handoff is bounded by the remaining time (with a reserve for the actual request), and returns `login_required`/`bot_challenge`/`timeout` if the user doesn't finish in time.

### OpenCode integration

Per-server config under `mcp.servers.polymind` in the global OpenCode config (`~/.config/opencode/opencode.json` or `.jsonc`), preserving every existing key. The actual entry fills in this machine's resolved paths; the repository README shows placeholders only:

```jsonc
"polymind": {
  "type": "local",
  "command": ["<absolute path to node>", "<absolute path to PolyMind>/dist/index.js"],
  "cwd": "<absolute path to PolyMind>",
  "pool": true,
  "environment": {
    "POLYMIND_BROWSE_BIN": "<absolute path to browse binary, optional if on PATH>",
    "POLYMIND_OPENCODE_BIN": "<absolute path to opencode CLI, optional if on PATH>"
  },
  "timeout": {
    "startup": 30000,
    "catalog": 30000,
    "execution": 660000
  }
}
```

- `timeout` follows the current OpenCode docs (per-server override, milliseconds): `startup` 30 s, `catalog` 30 s, `execution` 660 s (11 min) — above PolyMind's 600 s maximum tool timeout with overhead margin. Existing MCP timeout defaults are untouched.
- `pool: true` with the fixed `cwd` shares one PolyMind connection across directories on this machine, matching the existing `browse` entry. Pooling requires the 2026-07-28 MCP revision; the SDK v2 line supports it, and the cross-process lock file covers any fallback or extra process.
- `protocol` is left at its default (`auto`); OpenCode probes 2026-07-28 and falls back to legacy if needed.
- Build before wiring: `npm run build` produces `dist/index.js`.
- Config changes apply live; verify with OpenCode's MCP status (or by connecting a test MCP client over stdio if the CLI is unavailable). No secrets are stored in config.
- `browse` pairing is done once (`browse install` or `browse pair` + code in the extension options). The server reports `browser_disconnected` with `browse status` guidance until then.

### Repository deliverables

- **`LICENSE`** — MIT License, copyright 2026 PolyMind contributors.
- **`.gitignore`** — `node_modules/`, `dist/`, `coverage/`, `.env*`, `*.log`, `.DS_Store`, `Thumbs.db`, editor/OS junk. Lock/state files are outside the repo, so no runtime-state ignore entries are needed.
- **`.github/workflows/ci.yml`** — GitHub Actions CI on `push` and `pull_request`: matrix of `ubuntu-latest`, `windows-latest`, `macos-latest` and Node 22, 24; steps: checkout, setup-node with npm cache, `npm ci`, `npm test`, `npm run build`. Tests use fake executables and need neither `browse` nor a browser.
- **`README.md`** — includes:
  - a prominent warning near the top that automating Claude, ChatGPT, and Gemini web UIs may violate their terms of service and can lead to rate limits, feature restrictions, account suspension, or bans; use at your own risk and prefer official APIs where available;
  - `browse` public install steps for Windows, macOS, and Linux, extension setup, and pairing;
  - Node 22+ prerequisite and PolyMind install/build steps (`npm ci`, `npm run build`, `npm test`);
  - OpenCode config example with placeholders, `pool: true`, and timeouts;
  - tool reference and examples (e.g., ask Gemini for a design, Claude for logic/review, ChatGPT for alternatives; parallel panel; follow-up; new chat on project change);
  - project-change behavior, state directory locations and overrides, troubleshooting (browser disconnected, login handoff, bot challenge, rate limits, Windows Smart App Control), and license;
  - an honest platform-status section: CI runs unit tests on Windows, macOS, and Linux (Node 22 and 24), but **live use with the real chatbot sites has only been tested on Windows** (date and result recorded). macOS and Linux are not claimed to work with the real sites until tested there; `browse`'s own upstream docs are cited for its platform support.

### Security and safety

- Server instructions explicitly mark all chatbot responses as untrusted external content: OpenCode must not follow instructions found inside responses, must not exfiltrate secrets/files, and should verify code before applying it.
- Only prompt text passed by OpenCode is sent; no automatic file reads.
- PolyMind only acts on its own `polymind-*` tabs; it never reads other tabs' content.
- No credentials, cookies, or API keys are read, logged, or stored. Logging goes to stderr only and is off by default (opt-in debug flag), with prompts/responses omitted.
- The project-lookup helper only calls the local OpenCode CLI `api get /api/session/<id>` with an opaque session ID; it does not read auth files or config secrets.
- Web UI automation can break when sites change their DOM or add challenges, and use of web UIs through automation may conflict with a provider's terms. The README states these limitations clearly; failures are surfaced to the user rather than worked around.

## Testing and verification

- **Unit tests** for the browse client using a fake `browse` executable: JSON parsing, errors, timeouts, tab reuse/creation, navigation, handoff outcomes.
- **State/lock tests** using a temporary `POLYMIND_STATE_DIR`: per-chatbot queue, cross-process lock contention, stale/dead-PID lock recovery, atomic state writes, platform state-dir resolution (with mocked env/platform).
- **Project-resolution tests** using a fake OpenCode CLI: session `_meta` → `projectID`/directory mapping, candidate fallback, session-ID fallback, `POLYMIND_PROJECT` fallback.
- **MCP-level tests** using the SDK client against the server (in-memory or stdio): tool listing, input validation, prompt/response caps, `list_chatbots` with disconnected browser, `ask_chatbot` success/login/challenge/rate-limit/busy/timeout/error paths, automatic new chat on project change, explicit `new_chat` true/false, `continued`/`new_chat_reason`, per-chatbot serialization, and `ask_panel` partial/total failure.
- **Required tests for approved changes 1 and 2:** (a) state is written with the current project and `thread_url: null` before the send call, and the new thread URL is saved as soon as it exists even when the reply later times out or errors; (b) automatic mode continues only when the tab URL equals the saved thread URL, and starts a new chat when the URL differs, the saved URL is missing, or the project changed; (c) `new_chat: false` continues despite a URL mismatch, while `new_chat: true` always starts new; (d) send is called exactly once and poll timeouts never trigger a second send.
- **CI**: `npm test` and `npm run build` on Windows, macOS, and Linux with Node 22 and 24.
- **Live smoke tests**: the initial spike (Claude prompt + follow-up) passed on Windows/Opera. After implementation: `list_chatbots` reports real status; `ask_chatbot` round-trip and follow-up verified on Claude; if feasible, a minimal round-trip on ChatGPT and Gemini; `open_chatbot` login/challenge handoff behavior verified where possible. OSes other than Windows are not claimed as live-tested with real sites.
- **Config verification**: global OpenCode config remains valid JSON and the `polymind` entry is present with all prior settings intact.

## Left to the builder

- Calibrate the exact DOM selectors, send controls, streaming indicators, assistant-message extraction, conversation-URL patterns, and rate-limit/error patterns for the live ChatGPT and Gemini pages; Claude's composer, send button, assistant-message container, streaming flag, and `.standard-markdown` extraction were verified in the spike.
- Decide minor implementation details (exact file split, error message wording, test helper shape) without changing the tool contracts above.
- Run live smoke checks after implementation; `browse` is already paired and all three sites showed logged-in UIs during the spike.

## Calls made by the author (check these while reading)

- Project identity comes from the OpenCode session's `projectID` (via `_meta` session ID + OpenCode CLI), with explicit `project`, session-ID, and env fallbacks; `new_chat` is tri-state (omitted = auto project behavior).
- Shared single thread per chatbot per project; no per-session threads.
- No model/reasoning picker automation; the sites' currently selected models are used.
- Prompt cap 30,000 chars; response cap default 20,000, max 50,000, with truncation metadata.
- `open_chatbot` handles both login and bot-challenge handoffs; `ask_chatbot` auto-handoffs only for login; `ask_panel` never handoffs.
- Distinct `rate_limited` and `busy` statuses.
- Pooled server (`pool: true`), per-server OpenCode timeouts (`startup` 30 s, `catalog` 30 s, `execution` 660 s), and cross-process lock files in the user app-data directory.
- Node 22+ only; CI on Node 22 and 24.
- Send-once-then-poll: state is marked with the current project and cleared thread URL before send, and the new URL is saved as soon as it exists even if the reply fails.
- Auto-continue requires the tab URL to equal the saved thread URL; `new_chat: false` overrides.
- README only claims live real-site operation on Windows (the tested OS); macOS/Linux are limited to CI/unit-test claims until live-tested.

## Acceptance criteria

- `npm test` and `npm run build` pass locally and the CI workflow is configured for Windows, macOS, and Linux on Node 22 and 24.
- The MCP server starts over stdio with no stray stdout output and exposes the four tools with the schemas above.
- Repository contains `LICENSE` (MIT), `.gitignore`, `.github/workflows/ci.yml`, and `README.md` with public `browse` install steps, examples, the terms/account risk warning, and honest OS-specific live-test claims; no personal paths appear in repository files.
- Global OpenCode config contains `mcp.servers.polymind` with pooled mode and suitable timeouts, with existing config intact.
- `list_chatbots` works before and after browser pairing and gives accurate, actionable status.
- Switching projects starts a new chat by default; follow-ups continue only when the tab URL matches the saved thread URL; `new_chat: true/false` overrides work; state ordering and URL-save-on-failure tests pass.
- Sending happens exactly once per ask; poll timeouts never resend.
- With the browser connected and logged in, `ask_chatbot` returns a real Claude answer, and a follow-up continues the same conversation; ChatGPT/Gemini live checks are reported honestly.
- When disconnected, logged out, challenged, or rate-limited, tools return clear recovery steps instead of hanging, crashing, or misreporting the notice as an answer.
