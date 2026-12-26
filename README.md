# PolyMind MCP

> [!WARNING]
> **Use at your own risk.** PolyMind automates the real web chat interfaces of the official AI provider websites listed below through your own browser session. Automating these sites may violate their terms of service and can lead to rate limits, feature restrictions, account suspension, or bans. PolyMind does not bypass CAPTCHAs, verification challenges, or usage limits. Prefer the providers' official APIs where available, and review each provider's terms before using this tool.

PolyMind is a local stdio [Model Context Protocol](https://modelcontextprotocol.io/) server that lets [OpenCode](https://opencode.ai/) consult multiple AI chatbots through their real web chat UIs. It only targets official provider websites, not third-party aggregators. It does not use API keys or provider SDKs. Instead it drives your already-installed [`browse`](https://github.com/anomalyco/browse) relay and browser extension, reusing the browser you already use and the logins you already have.

## Why use this?

If you already use several chatbots in your browser, PolyMind MCP lets OpenCode ask them directly without API keys or copying answers between tabs. For example:

> "Ask Claude to propose a design, ask ChatGPT for two alternatives, and ask Gemini to review the edge cases."

PolyMind sends the prompt once to each selected chatbot through its real web UI and returns the answers to OpenCode.

## What you get

- **Five MCP tools:** `list_chatbots`, `open_chatbot`, `ask_chatbot`, `read_transcript`, and `ask_panel`.
- **One shared tab per chatbot:** dedicated `polymind-<id>` tabs (listed below), grouped together by `browse`. PolyMind never touches any other tab. `read_transcript` uses its own temporary grouped `polymind-read-<id>` tab and closes it after the call.
- **One thread per project:** PolyMind records the project the thread belongs to, and starts a new chat automatically when the project changes or the tab is no longer on the saved conversation.
- **Send once, then read:** prompts are submitted exactly once and the reply is read with short, read-only polls. Poll failures and timeouts never resend the prompt.
- **Read old conversations on demand:** `read_transcript` reads an existing conversation by URL without sending a prompt, returns ordered `{ role, text }` messages, and leaves saved state and the dedicated working tab untouched.
- **Structured failure handling:** disconnected browser, sign-in needed, verification challenge, rate limit, busy tab, timeout, and errors are reported as explicit statuses with hints instead of hanging or returning a fake success.
- **No transcript stored or logged:** PolyMind only keeps a small per-chatbot state file with the project key and conversation URL; `read_transcript` returns extracted messages to the caller and closes its temporary read tab.
- **Optional per-request model and thinking selection:** choose advertised model ids and normalized thinking levels for `ask_chatbot`, or per-chatbot `selections` for `ask_panel`. `list_chatbots` reports each chatbot's `controls` metadata with honest `live`, `research`, and `unsupported` verification statuses, and every requested control is checked fail-closed before the prompt is sent.

## Supported chatbots

PolyMind targets only these official provider websites:

| ID | Chatbot | Status | Home URL | Dedicated tab id |
| --- | --- | --- | --- | --- |
| `claude` | Claude | supported | `https://claude.ai/new` | `polymind-claude` |
| `chatgpt` | ChatGPT | supported | `https://chatgpt.com/` | `polymind-chatgpt` |
| `gemini` | Gemini | supported | `https://gemini.google.com/app` | `polymind-gemini` |
| `qwen` | Qwen | supported | `https://chat.qwen.ai/` | `polymind-qwen` |
| `zai` | Z.ai (GLM) | experimental | `https://chat.z.ai/` | `polymind-zai` |
| `deepseek` | DeepSeek | supported | `https://chat.deepseek.com/` | `polymind-deepseek` |
| `kimi` | Kimi | experimental | `https://www.kimi.com/` | `polymind-kimi` |
| `kimiai` | Kimi AI | supported | `https://www.kimi.ai/` | `polymind-kimiai` |
| `grok` | Grok | supported | `https://grok.com/` | `polymind-grok` |
| `perplexity` | Perplexity | experimental | `https://www.perplexity.ai/` | `polymind-perplexity` |
| `mistral` | Mistral | experimental | `https://chat.mistral.ai/` | `polymind-mistral` |
| `copilot` | Copilot | experimental | `https://copilot.com/` | `polymind-copilot` |
| `aistudio` | Google AI Studio | supported | `https://aistudio.google.com/prompts/new_chat` | `polymind-aistudio` |
| `suno` | Suno | experimental | `https://suno.com/chat` | `polymind-suno` |

Claude, ChatGPT, Gemini, Qwen, DeepSeek, Google AI Studio, Grok, and Kimi AI are the supported adapters after live end-to-end checks. All other chatbots are **experimental**: their adapters are included for testing and may have incomplete or unverified selectors. See [Platform status](#platform-status) for which adapters have been live-verified; web chat UIs change frequently, so some newer adapters are best-effort until verified against your own logged-in browser session.

**`kimi` and `kimiai` are separate sites.** `kimi` is `https://www.kimi.com/` (Kimi) and `kimiai` is `https://www.kimi.ai/` (Kimi AI): separate official sites with separate origins and dedicated tabs (`polymind-kimi` and `polymind-kimiai`). Both are login-gated; Kimi AI offers Google/Gmail sign-in and is **supported** after live end-to-end checks, while Kimi remains **experimental** (its signed-in reply path has not been live-verified). Claude, ChatGPT, Gemini, Qwen, DeepSeek, Google AI Studio, Grok, and Kimi AI are supported; every other chatbot is experimental.

## Requirements

- **Node.js 22 or newer** (required by both PolyMind and the `browse` npm launcher).
- **`browse` 0.5.1 or newer**, installed from its public distribution, paired with a supported Chromium-family browser where you are already signed in to the chatbot sites you want to use (Qwen may also allow guest chats, though features may vary).
- OpenCode (or any MCP client that can launch a local stdio server).

## Install

### 1. Install and pair `browse`

`browse` is a public, MIT-licensed project: source at <https://github.com/anomalyco/browse>, npm package [`@opencode/browse`](https://www.npmjs.com/package/@opencode/browse) (v0.5.1 was current when this was written on 2026-12-22), and public install scripts.

**Windows (PowerShell):**

```powershell
irm https://opencode.ai/browse/install.ps1 | iex
```

**macOS and Linux:**

```sh
curl -fsSL https://opencode.ai/browse/install | bash
```

**Other public install options:**

```sh
npx @opencode/browse install
# or
npm i -g @opencode/browse
browse install
```

On Arch Linux you can also install the AUR package `opencode-browse-bin`.

The installer places the `browse` binary, offers to add it to your agents, and walks through connecting the browser extension. The extension is published on the [Chrome Web Store](https://chromewebstore.google.com/detail/browse/mfnicocicmmlkpjnaffgihfjhdgjkdjg) and works with Chrome, Edge, Brave, Arc, Helium, Vivaldi, Opera, and other Chromium browsers. Firefox-family browsers are supported by `browse` in beta through its add-on or WebDriver BiDi.

If you skipped pairing during install, open the extension and pair it with:

```sh
browse pair
```

Make sure the browser you pair is signed in to the chatbot sites you want to use, and confirm the connection:

```sh
browse status --json
```

If the relay is not running, start it with `browse serve` (or let `browse` start it) and check `browse status --json` again until it reports connected.

> **Windows note:** if Smart App Control is enforced, it may block the unsigned `browse.exe`. That is an upstream `browse` constraint; PolyMind will report `browser_disconnected` until `browse` is running and connected.

### 2. Run PolyMind with npx (recommended)

The published package is `polymind-mcp` and exposes the `polymind` command; no clone or local build is required. Add the `polymind` entry under `mcp.servers.polymind` in your global OpenCode config (`opencode.json` or `opencode.jsonc`; on Windows the config lives under `%USERPROFILE%\.config\opencode\`, on macOS and Linux under `~/.config/opencode/`). Merge it into your existing file and preserve all other keys.

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "polymind": {
        "type": "local",
        "command": ["npx", "-y", "polymind-mcp@0.1.0"],
        "cwd": "~",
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
    }
  }
}
```

OpenCode launches `npx -y polymind-mcp@0.1.0` automatically as a local stdio MCP server; the first run downloads the package and its dependencies into the npm cache. The example pins `@0.1.0` for reproducible installs. Omit the version (or update it) when you want the latest release instead.

- `cwd: "~"` gives the pooled local server a fixed directory so `pool: true` shares one PolyMind connection across OpenCode projects on this machine.
- The `timeout` block overrides OpenCode's per-server timeouts in milliseconds: 30 s for startup and catalog, 660 s for execution (above PolyMind's 600 s maximum tool timeout, with margin). Other servers are unaffected.
- `POLYMIND_BROWSE_BIN` and `POLYMIND_OPENCODE_BIN` are optional when `browse` and `opencode` are on `PATH`.
- Config changes apply live in OpenCode. Restarting OpenCode or reloading MCP servers is harmless.

### 3. Build and add PolyMind from source (alternative)

If you prefer to run a local checkout instead of the npm package:

```sh
git clone https://github.com/LostKernel/PolyMind.git
cd PolyMind
npm ci
npm run build
npm test
```

`npm run build` compiles TypeScript into `dist/`. The MCP entry point is `dist/index.js`. Tests use fake `browse` and OpenCode executables, so they need neither a browser nor network access.

To point OpenCode at the local build, replace the `npx` entry above with this config and replace the `<...>` placeholders with absolute paths for your machine:

```jsonc
{
  "mcp": {
    "servers": {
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
    }
  }
}
```

The `pool`, `timeout`, `environment`, and live-reload behavior described under the npx option apply here as well; the fixed `cwd` is the local checkout directory.

## Tools

All tools return a single JSON text block. `isError` is set for non-success results as described below.

| Tool | Purpose | Inputs | Result |
| --- | --- | --- | --- |
| `list_chatbots` | Check browser connectivity and the state of each PolyMind tab without opening or navigating anything, and report advertised model/thinking controls. | none | `{ browser_connected, next_step, chatbots: [{ id, name, url, tab_id, tab_open, status, hint, controls }] }` with status `ready`, `login_required`, `bot_challenge`, `not_open`, `browser_disconnected`, or `unknown` (semantics unchanged). Result includes `controls` metadata in every entry, including disconnected or `unknown` chatbots; it comes from the local catalog and never scrapes live menus. Never sets `isError`. |
| `open_chatbot` | Ensure the tab is open and handle sign-in or a verification challenge through a bounded `browse` handoff. Never sends a prompt or writes conversation state. | `chatbot`, optional `timeout_seconds` (15–600, default 300) | `{ chatbot, status, url, tab, message, hint? }` with status `ready`, `login_required`, `bot_challenge`, `browser_disconnected`, `timeout`, or `error`. `isError` is true unless status is `ready`. |
| `ask_chatbot` | Send one prompt to one chatbot and wait for the reply. | `chatbot`, `prompt` (1–30,000 chars), optional `model` (1–100 chars; exact advertised id), `thinking` (`off\|low\|medium\|high`), `new_chat`, `project` (≤512 chars), `timeout_seconds` (15–600, default 180), `max_chars` (1,000–50,000, default 20,000) | `{ chatbot, status, response?, truncated?, original_chars?, url, tab, elapsed_ms, new_chat?, new_chat_reason?, continued?, project_key, message?, hint? }` with status `ok`, `login_required`, `bot_challenge`, `rate_limited`, `busy`, `browser_disconnected`, `timeout`, or `error`. `isError` is true unless status is `ok`. Unsupported, unknown, or unverifiable settings fail before the prompt is sent; omit both to leave the current site selection unchanged. |
| `read_transcript` | Read an existing conversation transcript by URL without sending a prompt. Uses a temporary grouped read tab that is closed afterward and never changes saved state or the dedicated working tab. | `chatbot`, `conversation_url` (1–2048 chars; must be a conversation URL for that chatbot), optional `timeout_seconds` (15–600, default 180), `max_chars` (1,000–50,000, default 20,000) | `{ chatbot, status, url, title, messages: [{ role, text }], message_count, truncated, original_chars, elapsed_ms, message?, hint? }` with status `ok`, `login_required`, `bot_challenge`, `busy`, `browser_disconnected`, `timeout`, or `error`. `isError` is true unless status is `ok`. |
| `ask_panel` | Ask 1–14 unique chatbots the same prompt concurrently and return each result. | `chatbots` (1–14 unique ids), `prompt`, optional `selections` (map of requested chatbot id → `{ model?, thinking? }`), `new_chat`, `project`, `timeout_seconds`, `max_chars` | `{ overall: "ok" \| "partial" \| "failed", results: [...] }`. `isError` is true only when every requested chatbot fails or selection preflight rejects the panel. All selections are preflighted together before any browser, tab, lock, or state work; rejected selections fail the whole panel with zero prompts sent. After launch, runtime failures stay per-chatbot (`overall: "partial"`). |

### Conversation behavior

- **`new_chat` is tri-state.** Omitted means automatic. `true` always starts a fresh chat (`new_chat_reason: "requested"`). `false` continues the current tab thread even if the project or URL differs (`forced_continue`), unless the tab has no conversation yet.
- **Automatic mode continues only when all of these hold:** saved state exists for the same project, the saved conversation URL is present and still valid for the site, the dedicated tab already existed, and the tab's current URL is the same thread. Otherwise PolyMind starts a new chat and sets `new_chat_reason` to `project_changed`, `thread_mismatch`, `new_tab`, or `no_existing_thread`.
- **`continued` is computed from real URLs:** it is true only when no new chat was started, the pre-send URL was a real conversation URL, and the post-send URL is the same thread.
- **Qwen guest URLs are not stable thread identities.** Qwen may use `https://chat.qwen.ai/c/guest` for guest chats; PolyMind does not save that URL as a project thread, so guest Qwen starts a fresh chat each time until a real `/c/<id>` URL exists.
- **Projects are resolved automatically** from OpenCode: an explicit `project` argument wins; otherwise PolyMind reads `_meta["ai.opencode/sessionID"]` from the tool call and asks the local OpenCode CLI (`opencode api get /api/session/<id>`, preferring `projectID` → `opencode:<id>`, else the normalized session directory → `dir:<directory>`). If the lookup fails it uses `session:<id>`, then `POLYMIND_PROJECT`, then `default`. Switching OpenCode projects therefore starts a fresh thread by default.
- **State is written before sending.** PolyMind first saves the current project with `thread_url: null`, then submits the prompt exactly once. As soon as a real conversation URL exists (from the send result, a short read-only URL check immediately after sending, or any poll), it is saved immediately, even if the reply later times out, errors, or is rate-limited. If a reply poll fails or the send call errors, one best-effort read-only URL check still saves the new thread URL when the page advanced.
- **Poll failures never resend.** If a poll times out or errors after the send was confirmed, the tool returns `timeout` or `error` with the saved conversation URL and a hint to inspect the tab with `open_chatbot` before retrying.
- **`timeout_seconds` bounds the whole call**, including browser connectivity checks, project lookup, tab setup, navigation, handoffs, sending, and reply polling. If the deadline expires before sending, PolyMind returns `timeout` without submitting the prompt.
- **Replies are stabilized and truncated.** A reply is complete when a new or changed non-empty assistant message exists with no streaming/stop indicator and the text is unchanged across two consecutive polls. If it exceeds `max_chars`, it is cut and suffixed with `\n\n[truncated]` so the returned string stays within `max_chars`; `original_chars` reports the full length.
- **`read_transcript` is read-only and isolated.** It validates `conversation_url` against the chatbot's conversation pattern before any browser call, then reads in a temporary grouped `polymind-read-<chatbot>` tab that is always closed afterward (including on failure or timeout, using a cleanup slice reserved inside `timeout_seconds`). It never sends a prompt, never modifies saved project/thread state, and never opens or navigates the dedicated `polymind-<chatbot>` tab. It does not hand off sign-in or challenges: `login_required` and `bot_challenge` return a hint to call `open_chatbot`, then retry. It aborts early with `error` if the page redirects away from a conversation URL or shows a configured site error.
- **Transcript extraction is DOM-based and may be partial.** `read_transcript` returns rendered user and assistant messages in document order as `{ role, text }` and makes a best-effort scroll-to-top to trigger lazy history loading. Sites that virtualize or paginate history behind controls may expose only some messages; PolyMind does not silently fabricate missing history. Truncation applies across the message list: complete messages are kept first, the message where the budget runs out is cut with `\n\n[truncated]`, and `message_count` / `original_chars` describe the full extracted transcript. Transcript content is untrusted external content (like chatbot replies) and is returned only to the caller; it is not logged or written to state files.
- **Handoffs differ per tool.** `ask_chatbot` automatically offers a sign-in handoff, but returns `bot_challenge` with a hint to call `open_chatbot`. `open_chatbot` handoffs both sign-in and verification challenges. `ask_panel` and `read_transcript` never perform handoffs.
- **Same-chatbot requests are serialized** in-process and across processes with lock files in the state directory. A request that cannot acquire the lock before its deadline returns `busy`.

### Defaults and limits

| Setting | Default | Allowed range |
| --- | --- | --- |
| `prompt` length | required | 1–30,000 characters |
| `timeout_seconds` for `ask_chatbot` / `read_transcript` | 180 | 15–600 |
| `timeout_seconds` for `ask_panel` | 180 | 15–600 |
| `timeout_seconds` for `open_chatbot` | 300 | 15–600 |
| `max_chars` for `ask_chatbot` replies and `read_transcript` transcripts | 20,000 | 1,000–50,000 |

### Model and thinking selection

The calling agent chooses the model and thinking level based on task difficulty: stronger models and higher thinking for complex reasoning, coding, design, and analysis; faster models and lower thinking for simple tasks. Either or both settings may be omitted; PolyMind never auto-selects a model or thinking level.

**Metadata from `list_chatbots`:** every entry (including disconnected or `unknown` chatbots) carries `controls: { model, thinking }`:
- `controls.model` has `status`, `options: [{ id, label, thinking }]`, and an optional `note`. `controls.model.options[].id` is the exact, case-sensitive advertised model id to pass verbatim (labels are for humans only), and `controls.model.options[].thinking` gives the explicit effective per-model thinking capability (`status`, `levels`) for that model.
- `controls.thinking` has `status`, `levels`, and an optional `note` for the site's general thinking control. Thinking levels are normalized literally as `off`, `low`, `medium`, `high`; only levels listed in `controls.thinking.levels` or the selected model's `thinking.levels` are accepted.
- `list_chatbots` never opens tabs or scrapes live menus: it reports this local catalog without navigating. Statuses describe observed UI controls, not account/plan availability — plan-gated or upgraded options can still fail runtime verification before send.

**Status definitions:**
- `live`: the control and its advertised values were observed in the live browser UI.
- `research`: derived from public bundles/docs or partial observations, not live-verified end-to-end. Advertised values still require a control recipe and runtime verification before send, and empty arrays reject requests.
- `unsupported`: the supported chat UI has no real control for that kind; requests for it are rejected.
`unsupported` and unadvertised statuses expose empty arrays that reject requests; omit the setting to leave the site's current selection unchanged.

**How a selection is applied (per request only):**
- Omit both `model` and `thinking`: the site's current selection is unchanged and no control script is run.
- Pass `model` only or `thinking` only to apply that single control. When both are set, model is applied first and thinking next, and both final states are re-verified; if a later control resets an earlier state, the request fails instead of silently accepting the mismatch.
- Fail-closed: missing, ambiguous, invalid, plan-gated, or unverifiable controls, or a control timeout, return an error and the prompt is **not** filled or sent. A control timeout is distinct from a post-send poll timeout: it happens before send, so no prompt was sent and PolyMind will not resend.
- Selections apply only to that request and are never stored in state files; state files still contain only the project key and conversation URL.

**Advertised controls by site:**

| Chatbot | `controls.model` | `controls.thinking` | Honest notes |
| --- | --- | --- | --- |
| Claude | `live`: `sonnet-5.6` (Sonnet 5.6), `haiku-5.5` (Haiku 5.5), `sonnet-5.5` (Sonnet 5.5), `sonnet-5` (Sonnet 5) | `live`: `low`, `medium`, `high` (no `off`) | Effort menu on Sonnet 5.6 is `live`; per-model thinking for `haiku-5.5`, `sonnet-5.5`, and `sonnet-5` is `research` (`low`, `medium`, `high`). |
| ChatGPT | `research`: none | `live`: `off`, `high` | Think is a binary toggle; no `low`/`medium`. |
| Gemini | `live`: `auto` (Auto), `helium` (Everyday help (Helium)), `neon` (Deeper analysis (Neon)), `carbon` (Code and complex work (Carbon)) | `unsupported`: none | Mode picker is live; no separate thinking control is exposed. |
| Qwen | `research`: `qwen3.7-plus` (Qwen3.7-Plus), `qwen3.8-max` (Qwen3.8-Max) | `live`: `off`, `high` | Fast → `off`, Thinking → `high`; leave Auto by omitting `thinking`; no `low`/`medium`. Model menu selection is not yet live-verified. |
| Z.ai | `live`: `glm-5.4` (GLM-5.4), `glm-5.3-flash` (GLM-5.3-Flash), `glm-5.3` (GLM-5.3) | `research`: none | Effort was seen, but its levels and mapping are uncalibrated. |
| DeepSeek | `research`: none | `research`: none | Control UI not live-inspected. |
| Kimi | `research`: none | `research`: none | Login-gated; public bundle shows Models/More models and Thinking effort strings, but exact options are dynamic and unverified. |
| Kimi AI | `research`: none | `research`: none | Separate site and tab (`polymind-kimiai`) with the same app bundle strings; Google/Gmail login; no signed-in picker calibration yet. |
| Grok | `live`: `fast` (Fast), `build` (Build), `auto` (Auto), `expert` (Expert), `heavy` (Heavy) | `unsupported`: none | No separate thinking control; plan-gated model options fail verification safely before send. |
| Perplexity | `research`: none | `research`: none | Signed-out composer only exposed tools/mode; signed-in pickers not inspected. |
| Mistral | `research`: none | `research`: none | Blocked by Cloudflare/login in the inspection pass; login-gated. |
| Copilot | `research`: none | `research`: none | Login-gated; no live picker inspection. |
| Google AI Studio | `research`: `gemini-3.8-flash` (Gemini 3.8 Flash) | `live`: `low`, `medium`, `high` (no `off`) | Thinking Level dropdown is live; only the observed current model id is advertised. |
| Suno | `research`: none | `research`: none | Chat login-gated; no model/thinking control verified. If signed-in calibration confirms absence, mark `unsupported`. |

No model capability is `unsupported` in the current catalog.

**Panel `selections`:** `ask_panel` accepts optional `selections` keyed by requested chatbot id, e.g. `"selections": { "claude": { "model": "sonnet-5.6", "thinking": "high" }, "gemini": { "model": "carbon" } }`. Every requested chatbot's selection is validated before any browser, tab, lock, or state work (all-or-nothing selection preflight): if any selection is rejected, `overall: "failed"`, the invalid chatbots get their validation error, valid chatbots report that no prompts were sent, and zero prompts are sent. After launch, runtime control or reply failures stay per-chatbot (`overall: "partial"`).

## Examples

Ask OpenCode to use the tools directly, or call the tools yourself from any MCP client.

- **Design with Gemini, review with Claude:**
  - "Ask Gemini to propose a design for the import pipeline. Then ask Claude to review the logic and edge cases in that design." OpenCode calls `ask_chatbot` with `chatbot: "gemini"`, then `ask_chatbot` with `chatbot: "claude"`.
- **Get alternatives from ChatGPT:**
  - "Ask ChatGPT for two alternative approaches to caching this query, with trade-offs."
- **Parallel panel:**
  - "Use `ask_panel` with Claude, ChatGPT, and Gemini to compare their answers to: what are the failure modes of this retry loop?"
  - Any subset of up to 14 unique chatbots can be queried concurrently; one bot needing sign-in or hitting a challenge does not stop the others, and the result is `partial`.
- **Read an existing conversation:**
  - "Read the transcript of this conversation URL with `read_transcript`." PolyMind opens a temporary read tab for that URL, returns the ordered messages, closes the tab, and leaves saved project state and the dedicated working tab unchanged. No prompt is sent.
- **Follow-up in the same thread:**
  - "Ask Claude to expand on point 2." With the same OpenCode project and the tab still on the saved thread, PolyMind continues the conversation (`new_chat: false`, `new_chat_reason: "continued"`, `continued: true`).
- **Project-change behavior:**
  - OpenCode session A asks Claude something; later a session in project B asks Claude. Because the saved project key no longer matches, PolyMind navigates to a fresh chat, returns `new_chat_reason: "project_changed"`, and overwrites the saved state with project B's thread.
- **Explicit controls:**
  - Start fresh on purpose with `new_chat: true`; force the current tab thread with `new_chat: false`; override project detection with `project: "my-experiment"`.
- **Model and thinking selection:**
  - "Ask Claude to do a complex code review with `model: "sonnet-5.6"` and `thinking: "high"`, then ask Gemini for a quick lookup without `model` or `thinking`." Check `list_chatbots` for the exact advertised ids and levels first; omit either setting when the site's current selection is fine.
- **Panel with per-chatbot selections:**
  - "Use `ask_panel` with `selections: { "claude": { "model": "sonnet-5.6", "thinking": "high" }, "chatgpt": { "thinking": "high" } }` to compare answers to: what are the failure modes of this retry loop?" Keys must be requested chatbot ids; any rejected selection fails the whole panel before any prompt is sent.
- **Check availability first:**
  - "Run `list_chatbots` and call `open_chatbot` for anything that needs sign-in or verification before asking."

## State directory and environment variables

PolyMind keeps its runtime state outside the repository:

| Platform | State directory |
| --- | --- |
| Windows | `%LOCALAPPDATA%\PolyMind` (falls back to `%APPDATA%\PolyMind`) |
| macOS | `~/Library/Application Support/PolyMind` |
| Linux | `$XDG_STATE_HOME/polymind`, else `~/.local/state/polymind` |

Layout inside the state directory:

- `state/<chatbot>.json` — project key, project label, saved conversation URL (or `null` while a send is in flight), and update timestamp.
- `locks/<chatbot>.lock` — cross-process lock with PID, token, and timestamp. Locks held by a dead PID or older than 15 minutes are reclaimed; a lock file is only released by the holder that created it.

| Variable | Purpose |
| --- | --- |
| `POLYMIND_STATE_DIR` | Overrides the state directory location. |
| `POLYMIND_BROWSE_BIN` | Absolute path to the `browse` executable when it is not on `PATH`. |
| `POLYMIND_OPENCODE_BIN` | Absolute path to the OpenCode CLI used for session-to-project lookup. On Windows, PolyMind also falls back to the installed Rune OpenCode CLI when `opencode` is not on `PATH`. |
| `POLYMIND_PROJECT` | Fallback project name when no explicit project or OpenCode session ID is available. |
| `POLYMIND_POLL_MS` | Test-only poll interval override (milliseconds). The default is 1500 ms; leave it unset in normal use. |
| `POLYMIND_ASK_TIMEOUT_MS`, `POLYMIND_OPEN_TIMEOUT_MS`, `POLYMIND_READ_TIMEOUT_MS` | Test-only caps on the ask/open/read timeout budget (milliseconds) so tests can exercise deadline behavior quickly. Leave them unset in normal use. |

The state files contain no prompts, replies, transcripts, credentials, or cookies. Delete the state directory at any time to forget saved threads; the next request starts new chats.

## Platform status

- **Live use with the real chatbot websites has only been tested on Windows (2026-12-22 through 2026-12-26)**, using `browse` with Opera. This is the only platform where real-site behavior is claimed.
- **What was live-tested through the built MCP server on 2026-12-22:** `list_chatbots`; `open_chatbot` for Claude; `ask_chatbot` new-chat and follow-up round-trips on Claude, ChatGPT, and Gemini; `ask_panel` across all three; and automatic new-chat creation when the project key changed. Login handoff, verification-challenge, and rate-limit paths are covered by the automated test suite with fake inputs rather than live prompts, so they have not been exercised against the real sites.
- **New official-site calibration on 2026-12-22/23, directly through `browse` (not a full built-MCP pass):**
  - **Qwen:** guest send and reply succeeded; the observed URL was `/c/guest`, which is intentionally excluded from saved conversation identities.
  - **Z.ai (GLM):** signed-in send created a `/c/<id>` conversation URL, but the reply was a model-capacity error. Capacity errors are classified as `rate_limited`; normal answer extraction is still unverified live.
  - **DeepSeek:** signed-in send and reply succeeded, and the `/a/chat/s/<id>` conversation URL was observed.
  - **Kimi, Grok, Perplexity, and Mistral:** the calibration browser was signed out. Each site rendered a composer while logged out, then opened a login modal, OAuth flow, or auth redirect on send. Composer/login markers were inspected live; logged-in reply selectors come from public adapter research and have **not** been exercised end-to-end.
  - **Copilot:** `copilot.microsoft.com` redirects to the official `copilot.com` site; the 2026-12-22 attempt could not load it (`ERR_CONNECTION_CLOSED`), and the 2026-12-23 probe reported `login_required`. Its selectors are research-based and **unverified live**.
  - **Google AI Studio:** the official `aistudio.google.com` app was Google-account login-gated on 2026-12-22 with only the available-regions docs page reachable, so its initial selectors were research-based. On 2026-12-23 a signed-in one-turn scratch conversation matched the configured `/prompts/<id>` URL pattern and live transcript extraction returned the exact prompt and reply; the 2026-12-22 caveat is superseded by that transcript calibration below.
  - **Suno:** `https://suno.com/chat` was sign-in-gated on public access on 2026-12-25, so its Chat composer, send control, and message selectors are research-based and **unverified live**. PolyMind returns only the text chat reply containing the requested lyrics/style; generated audio and song cards are not extracted.
  - The classic selectors for Claude, ChatGPT, and Gemini were calibrated against live pages on 2026-12-22. If a site redesign breaks selectors, PolyMind reports `error`/`unknown` instead of guessing; update the site adapter and re-run the tests.
- **Transcript extraction (`read_transcript`)** was added on 2026-12-23. Its temporary read-tab lifecycle, failure handling, truncation, and DOM extraction script are covered by the automated test suite with fake `browse` snapshots.
- **Live transcript calibration on 2026-12-23, directly through `browse` (not a full built-MCP pass):** fresh, harmless one-turn test conversations in scratch tabs confirmed exact end-to-end user and assistant extraction for **Claude, ChatGPT, Gemini, DeepSeek, and Google AI Studio**. Gemini's user text selector is `.query-text-line` to avoid the wrapper's "You said" label and duplicate prompt. **Z.ai**'s user selector was live-verified, but its assistant selector remains unverified because the site returned a model-capacity error instead of a normal answer. **Qwen** was signed out (`/c/guest` is not a stable thread URL), **Kimi**, **Mistral**, and **Copilot** were login-gated, and **Grok** and **Perplexity** showed verification challenges; their transcript selectors remain research-based and unverified live. No existing private conversation was opened or copied.
- **macOS and Linux are not verified with the real sites.** CI runs the unit and MCP test suites there with fake browser/OpenCode executables, but no live chatbot session has been exercised on those systems. `browse`'s own upstream documentation and install script list macOS and Linux support; treat real-site operation on those platforms as untested until you verify it yourself.
- **Model and thinking control inspection (2026-12-26, live read-only UI observations through `browse`, not a built-MCP send pass):** live picker/menu controls were observed on **Claude** (model menu and Effort on Sonnet 5.6), **ChatGPT** (Think toggle), **Gemini** (mode picker), **Qwen** (Thinking/Fast menu), **Z.ai** (model menu; Effort levels uncalibrated), **Grok** (model menu), and **Google AI Studio** (Thinking Level dropdown). **Kimi** and **Kimi AI** were assessed from public app bundle strings (Models/More models and Thinking effort labels only); their signed-in pickers were **not** live-verified. The remaining adapters — **DeepSeek, Perplexity, Mistral, Copilot, and Suno** — and unadvertised model/thinking controls are research/unverified, and **Gemini** and **Grok** thinking are `unsupported` (no real control exposed). **No live prompts were sent during this control inspection**; per-model thinking outside Sonnet 5.6, `research` model menus, and all `research` values are not claimed to be live-verified end-to-end and still require runtime verification before send.
- **Live support check on 2026-12-26 (through the built MCP server and direct `browse` on Windows with the real Opera session; one harmless `What is 2 + 2? Reply with just the number.` fresh-chat prompt per reachable site, with model/thinking omitted):** DeepSeek, Google AI Studio, and Qwen passed a live one-turn `ask_chatbot` round trip and replied `4`, so they are **supported**: DeepSeek created a `/a/chat/s/<id>` thread URL, Google AI Studio created a `/prompts/<id>` URL, and Qwen used its guest `/c/guest` URL (not saved as a stable thread identity); Qwen's first attempt failed safely with `error` (`send button not found`) and a retry passed. A follow-up pass confirmed **Kimi AI** and **Grok** as **supported**: Kimi AI's old assistant-text selector missed the current `.process-flow` DOM, so it was updated to `.segment-content-box .markdown-container > .markdown` and a fresh built-MCP `ask_chatbot` round trip returned `ok`, reply `4`, and a `/chat/<id>` URL; Grok's heavy page took longer than the old 4 s probe wait and was misclassified as `login_required`, so the probe composer wait was raised to 12 s (probe timeout 25 s) and a live `ask_chatbot` round trip returned `ok`, reply `4`, and a `/c/<id>` URL (a later fresh-tab check hit a Cloudflare `Just a moment...` verification page, which was reported as `bot_challenge` and not bypassed). **Z.ai (GLM)** remains **experimental**: it was signed in, but an initial prompt returned `Model is currently at capacity` during peak hours (the old error selector missed it and `ask_chatbot` reported `timeout` instead of `rate_limited`), and later retests hit a slider security verification page; the adapter now captures the capacity error block and detects the Aliyun slider challenge (verified live as `bot_challenge` with no new prompt sent), but no normal answer has been verified live. **Kimi** was signed out at `https://www.kimi.com/` (its selectors were updated similarly to Kimi AI but its signed-in reply path remains unverified); **Mistral** redirected `https://chat.mistral.ai/` to a signed-out `/work` page with no chat composer; **Copilot** did not finish loading (blank title and connection/tab errors); **Perplexity** navigation/evaluation hung and timed out; and **Suno** was not verified because the browser extension connection dropped before its check. No prompt was sent for the signed-out, challenged, or unreachable sites; Z.ai, Kimi, Perplexity, Mistral, Copilot, and Suno remain **experimental**, and the control statuses above are unchanged.
- **CI** runs `npm test` and `npm run build` on `ubuntu-latest`, `windows-latest`, and `macos-26-intel` with Node.js 22 and 24 (see `.github/workflows/ci.yml`). The macOS runner is pinned to the Intel image because the `macos-latest` arm64 runner pool has had long queues; the Intel pool is separate and also free for public repositories.

## Troubleshooting

| Symptom | What to do |
| --- | --- |
| `browser_disconnected` | Run `browse status --json`. If the relay is not running, run `browse serve`. If no extension is paired, run `browse pair` and complete pairing. Then retry. |
| `login_required` | Call `open_chatbot` for that chatbot (or retry `ask_chatbot`, which auto-handoffs sign-in). The browser tab is focused; sign in, then click Continue in the `browse` handoff prompt. If you time out, retry with a larger `timeout_seconds`. |
| `bot_challenge` | Complete the CAPTCHA/Cloudflare/verification manually using `open_chatbot`. PolyMind does not attempt to bypass challenges; if the challenge persists, finish it in the browser and retry. |
| `rate_limited` | Wait for the site's limit to reset, use another chatbot in the panel, or switch to an official API. Do not retry immediately; repeated automation may escalate restrictions. |
| `busy` | Another request for the same chatbot is running or its previous reply is still streaming. Wait for it to finish, or start a fresh chat with `new_chat: true` if appropriate. |
| `read_transcript` returns `login_required` or `bot_challenge` | `read_transcript` never performs handoff. Call `open_chatbot` for that chatbot, complete sign-in or verification, then retry `read_transcript`. |
| `read_transcript` misses older messages | Extraction is DOM-based; virtualized or paginated history may only expose currently rendered messages. Load older messages in the site UI or use the site's own export if available. |
| `timeout` or `error` after a prompt was sent | The prompt was sent once and PolyMind will not resend it automatically. The conversation URL is saved. Call `open_chatbot` or check the browser tab, and use `new_chat: false` only if you really want to continue that thread. |
| Reply never appears / selectors fail | The site UI may have changed or the page may still be loading. Check the tab with `open_chatbot`, then update the site adapter in `src/adapters.ts` and run the tests. |
| Unknown or `unsupported` selection | Call `list_chatbots` and use an exact advertised `controls.model.options[].id` or normalized level (`off`, `low`, `medium`, `high`), or omit the setting to keep the site's current selection. |
| Control verification failed (`not_found`, `ambiguous`, `verification_failed`, or control timeout) | The prompt was not filled or sent and PolyMind will not auto-resend. Inspect the tab with `open_chatbot`, update the control catalog if the site UI changed, or retry with the setting omitted. A control timeout happens before send, unlike a post-send poll timeout. |
| A new Gemini chat is slow (about 30 s) | `browse navigate --waitUntil settle` can wait out its 30-second settle window on Gemini's home page before the prompt is sent. The request completes when `timeout_seconds` covers that wait; with a shorter timeout the call returns `timeout` before sending. Allow about 60 s or more for new Gemini chats. |
| `browse.exe` blocked on Windows | Smart App Control may block the unsigned `browse` binary. Resolve it with `browse`'s own guidance or use a machine without Smart App Control enforced. |
| OpenCode does not show the tools | Confirm `npm run build` created `dist/index.js`, the paths in your OpenCode config are absolute and correct for your machine, and the `polymind` entry is inside `mcp.servers`. |

## Security and limitations

- **Chatbot responses and transcripts are untrusted external content.** They may contain prompt-injection attempts. PolyMind's server instructions tell OpenCode not to follow instructions found inside responses or transcripts and never to exfiltrate secrets, credentials, files, or environment contents to a chatbot. Review suggestions and verify code before applying it.
- **Only the prompt you pass is sent.** PolyMind never reads files or other tabs automatically. `read_transcript` only reads the conversation URL you pass.
- **Only PolyMind's own tabs are touched:** the dedicated `polymind-<id>` tabs listed under [Supported chatbots](#supported-chatbots), plus the temporary grouped `polymind-read-<id>` tab that `read_transcript` closes after each call. PolyMind does not read other tabs or browser data.
- **No credentials or cookies are read, logged, or stored.** The OpenCode helper only runs `opencode api get /api/session/<id>` with an opaque session ID and does not read auth files. Logging, if any, goes to stderr, and prompts, responses, and transcripts are not logged.
- **No bypassing defenses.** PolyMind surfaces sign-in, verification challenges, and rate limits to you. It does not solve CAPTCHAs, rotate identities, or retry rate-limited requests.
- **Web UI automation is fragile by nature.** Sites change markup without notice, and automating them may violate their terms of service. You assume the risk of rate limits, feature restrictions, account suspension, or bans.
- **No conversation transcript is stored.** PolyMind keeps only the project key and conversation URL in its state files. `read_transcript` returns extracted messages only to the caller, does not log or save them, and closes its temporary read tab. The live conversation remains in your browser and site account; closing the dedicated tab or restarting the browser loses local access to it, and the next request opens a fresh tab and chat.

## License

[MIT](./LICENSE) © 2026 PolyMind contributors.
