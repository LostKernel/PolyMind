import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CHATBOT_IDS } from "../src/chatbots.js";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));

async function readRepoFile(relativePath: string): Promise<string> {
  return fs.readFile(path.join(repoRoot, relativePath), "utf8");
}

const EXCLUDED_DIRS = new Set([
  "node_modules",
  "dist",
  ".git",
  ".superpowers",
  "coverage",
  "docs",
]);

async function listRepoFiles(dir: string, out: string[] = []): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    // In a linked worktree `.git` is a file holding the worktree pointer path,
    // not repository source, so skip it like the excluded `.git` directory.
    if (entry.name === ".git" && entry.isFile()) continue;
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name)) continue;
      await listRepoFiles(path.join(dir, entry.name), out);
    } else if (entry.isFile()) {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

test("README leads with the terms and account risk warning", async () => {
  const readme = await readRepoFile("README.md");
  const warningStart = readme.search(/terms of service/i);
  const firstSection = readme.search(/\r?\n## /);
  assert.ok(warningStart >= 0, "README must mention terms of service");
  assert.ok(firstSection >= 0, "README must have section headings");
  assert.ok(
    warningStart < firstSection,
    "the risk warning must appear before the first major section",
  );
  assert.match(readme, /rate limits?/i);
  assert.match(readme, /feature restrictions|account (suspension|restrictions)/i);
  assert.match(readme, /bans?\b/i);
  assert.match(readme, /use at your own risk/i);
  assert.match(readme, /official API/i);
});

test("README documents public browse availability and install steps for every OS", async () => {
  const readme = await readRepoFile("README.md");
  assert.match(readme, /https:\/\/github\.com\/anomalyco\/browse/);
  assert.match(readme, /@opencode\/browse/);
  assert.match(readme, /opencode\.ai\/browse\/install\.ps1/);
  assert.match(readme, /irm https:\/\/opencode\.ai\/browse\/install\.ps1 \| iex/);
  assert.match(readme, /curl -fsSL https:\/\/opencode\.ai\/browse\/install \| bash/);
  assert.match(readme, /npx @opencode\/browse install/);
  assert.match(readme, /opencode-browse-bin/);
  assert.match(readme, /Chrome Web Store/i);
  assert.match(readme, /Firefox/i);
  assert.match(readme, /browse status --json/);
  assert.match(readme, /browse serve/);
  assert.match(readme, /browse pair/);
  assert.match(readme, /Smart App Control/i);
});

test("README documents Node 22, build steps, and the OpenCode server config", async () => {
  const readme = await readRepoFile("README.md");
  assert.match(readme, /Node(?:\.js)?\s*(?:>=|≥|\+)?\s*22/i);
  assert.match(readme, /git clone https:\/\/github\.com\/LostKernel\/PolyMind\.git/);
  assert.match(readme, /npm ci/);
  assert.match(readme, /npm run build/);
  assert.match(readme, /npm test/);
  assert.match(readme, /mcp\.servers\.polymind/);
  assert.match(readme, /"mcp":\s*{\s*"servers":\s*{\s*"polymind":/s);
  assert.match(readme, /"type":\s*"local"/);
  assert.match(readme, /"command":\s*\[\s*"<[^"]+>",\s*"<[^"]+>[^"]*"\s*\]/s);
  assert.match(readme, /"cwd":\s*"<[^"]+>"/);
  assert.match(readme, /"pool":\s*true/);
  assert.match(readme, /"startup":\s*30000/);
  assert.match(readme, /"catalog":\s*30000/);
  assert.match(readme, /"execution":\s*660000/);
  assert.match(readme, /POLYMIND_BROWSE_BIN/);
  assert.match(readme, /POLYMIND_OPENCODE_BIN/);
});

test("README is titled PolyMind MCP, explains why to use it, and marks experimental chatbots", async () => {
  const readme = await readRepoFile("README.md");
  assert.match(readme, /^# PolyMind MCP\s*$/m);
  const whyIndex = readme.search(/^## Why use this\?/m);
  const whatIndex = readme.search(/^## What you get/m);
  assert.ok(whyIndex >= 0, "README must include a Why use this? section");
  assert.ok(whatIndex > whyIndex, "Why use this? must appear near the top before What you get");
  assert.match(readme, /Ask Claude to propose a design, ask ChatGPT for two alternatives, and ask Gemini to review the edge cases/);

  for (const id of [
    "claude",
    "chatgpt",
    "gemini",
    "qwen",
    "deepseek",
    "aistudio",
    "kimiai",
    "grok",
  ]) {
    assert.match(
      readme,
      new RegExp(`^\\| \`${id}\` \\| [^|]+ \\| supported \\|`, "m"),
      `${id} must be marked supported`,
    );
  }
  for (const id of ["zai", "kimi", "perplexity", "mistral", "copilot", "suno"]) {
    assert.match(
      readme,
      new RegExp(`^\\| \`${id}\` \\| [^|]+ \\| experimental \\|`, "m"),
      `${id} must be marked experimental`,
    );
  }
});

test("README panel limits match the chatbot roster", async () => {
  const readme = await readRepoFile("README.md");
  const count = CHATBOT_IDS.length;
  const dash = "\u2013";
  assert.equal(count, 14);
  assert.ok(readme.includes(`Ask 1${dash}${count} unique chatbots`));
  assert.ok(readme.includes(`\`chatbots\` (1${dash}${count} unique ids)`));
  assert.ok(readme.includes(`up to ${count} unique chatbots`));
  assert.doesNotMatch(readme, /1\u201312 unique|up to 12 unique/i);
});

test("package metadata is prepared for npm as polymind-mcp", async () => {
  const pkg = JSON.parse(await readRepoFile("package.json")) as {
    name?: string;
    version?: string;
    private?: boolean;
    bin?: Record<string, string>;
    repository?: { type?: string; url?: string };
    scripts?: Record<string, string>;
    files?: string[];
  };
  assert.equal(pkg.name, "polymind-mcp");
  assert.equal(Object.prototype.hasOwnProperty.call(pkg, "private"), false);
  assert.deepEqual(pkg.bin, { polymind: "dist/index.js" });
  assert.deepEqual(pkg.repository, {
    type: "git",
    url: "git+https://github.com/LostKernel/PolyMind.git",
  });
  assert.equal(pkg.scripts?.prepublishOnly, "npm run build");
  assert.ok(pkg.files?.includes("dist"));

  const lock = JSON.parse(await readRepoFile("package-lock.json")) as {
    name?: string;
    packages?: Record<string, { name?: string }>;
  };
  assert.equal(lock.name, "polymind-mcp");
  assert.equal(lock.packages?.[""]?.name, "polymind-mcp");
});

test("README documents npx install instructions for the published package", async () => {
  const readme = await readRepoFile("README.md");
  const pkg = JSON.parse(await readRepoFile("package.json")) as { version?: string };
  assert.ok(pkg.version, "package.json must have a version");
  const spec = `polymind-mcp@${pkg.version}`;
  assert.match(readme, /^### 2\. Run PolyMind with npx \(recommended\)/m);
  assert.ok(
    readme.includes(`"command": ["npx", "-y", "${spec}"]`),
    "README must show OpenCode launching the pinned npm package with npx",
  );
  assert.ok(
    readme.includes(`OpenCode launches \`npx -y ${spec}\``),
    "README must document the npx launch command",
  );
  assert.match(readme, /"cwd":\s*"~/);
  assert.match(readme, /first run downloads the package/i);
});

test("README lists every tool, chatbot, state locations, and honest platform status", async () => {
  const readme = await readRepoFile("README.md");
  for (const tool of [
    "list_chatbots",
    "open_chatbot",
    "ask_chatbot",
    "read_transcript",
    "ask_panel",
  ]) {
    assert.ok(readme.includes(tool), `README must mention ${tool}`);
  }
  for (const chatbot of [
    "Claude",
    "ChatGPT",
    "Gemini",
    "Qwen",
    "Z.ai",
    "DeepSeek",
    "Kimi",
    "Kimi AI",
    "Grok",
    "Perplexity",
    "Mistral",
    "Copilot",
    "Google AI Studio",
    "Suno",
  ]) {
    assert.ok(readme.includes(chatbot), `README must mention ${chatbot}`);
  }
  assert.match(readme, /\*\*Suno:\*\*.*unverified live/i);
  assert.match(readme, /new_chat/);
  assert.match(readme, /temporary.*read tab|read tab.*temporary/i);
  assert.match(readme, /untrusted external content/i);
  assert.match(readme, /POLYMIND_READ_TIMEOUT_MS/);
  assert.match(readme, /state directory/i);
  assert.match(readme, /POLYMIND_STATE_DIR/);
  assert.match(readme, /LOCALAPPDATA/);
  assert.match(readme, /Application Support\/PolyMind/);
  assert.match(readme, /\.local\/state\/polymind/);
  assert.match(readme, /XDG_STATE_HOME/);
  assert.match(readme, /POLYMIND_PROJECT/);
  assert.match(readme, /locks/);
  assert.match(readme, /only been tested on Windows/i);
  assert.match(readme, /not verified with the real (chatbot )?(sites|websites)/i);
  assert.match(readme, /2026-12-22/);
  assert.match(readme, /CI/);
  assert.match(readme, /MIT/);
});

test("CI workflow tests Node 22 and 24 on Linux, Windows, and macOS", async () => {
  const ci = await readRepoFile(".github/workflows/ci.yml");
  assert.match(ci, /runs-on:\s*\$\{\{\s*matrix\.os\s*\}\}/);
  assert.match(ci, /os:\s*\[.*ubuntu-latest.*windows-latest.*macos-26-intel.*\]/);
  assert.match(ci, /node:\s*\[.*22.*24.*\]/);
  assert.match(ci, /actions\/checkout@/);
  assert.match(ci, /actions\/setup-node@/);
  assert.match(ci, /cache:\s*['"]?npm['"]?/);
  assert.match(ci, /run:\s*npm ci/);
  assert.match(ci, /run:\s*npm test/);
  assert.match(ci, /run:\s*npm run build/);
  assert.match(ci, /push:/);
  assert.match(ci, /pull_request:/);
});

test("repository contains no personal or hardcoded user-home paths", async () => {
  const files = await listRepoFiles(repoRoot);
  const windowsUserHome = new RegExp("C:" + "[\\\\/]+Users[\\\\/]", "i");
  const posixUserHome = /\/(?:home|Users)\/[A-Za-z0-9._-]+/;

  for (const file of files) {
    const relative = path.relative(repoRoot, file).split(path.sep).join("/");
    if (relative === "package-lock.json") continue;
    if (relative === "LICENSE") continue;
    const text = await fs.readFile(file, "utf8");
    assert.doesNotMatch(
      text,
      windowsUserHome,
      `${relative} must not contain a Windows user-home path`,
    );
  }

  const strictFiles = [
    "README.md",
    ".github/workflows/ci.yml",
    "package.json",
    "tsconfig.json",
    "src/adapters.ts",
    "src/browse.ts",
    "src/chatbots.ts",
    "src/controls.ts",
    "src/index.ts",
    "src/locks.ts",
    "src/opencode.ts",
    "src/process.ts",
    "src/server.ts",
    "src/state.ts",
    "test/controls.test.ts",
    "test/helpers.ts",
    "test/server.test.ts",
    "test/fake-browse.mjs",
    "test/fake-opencode.mjs",
    "test/repo.test.ts",
  ];
  for (const relative of strictFiles) {
    const text = await readRepoFile(relative);
    assert.doesNotMatch(
      text,
      posixUserHome,
      `${relative} must not contain a hardcoded POSIX user-home path`,
    );
  }
});

test("LICENSE is MIT and .gitignore excludes build and dependency output", async () => {
  const license = await readRepoFile("LICENSE");
  assert.match(license, /^MIT License/m);
  assert.match(license, /Copyright \(c\) 2026 PolyMind contributors/);
  const gitignore = await readRepoFile(".gitignore");
  for (const entry of ["node_modules/", "dist/", "coverage/", ".env", ".DS_Store", "Thumbs.db"]) {
    assert.ok(gitignore.includes(entry), `.gitignore must include ${entry}`);
  }
});

test("README documents Kimi AI as a separate site with Google/Gmail sign-in", async () => {
  const readme = await readRepoFile("README.md");
  assert.match(readme, /`kimi` is `https:\/\/www\.kimi\.com\/` \(Kimi\)/);
  assert.match(readme, /`kimiai` is `https:\/\/www\.kimi\.ai\/` \(Kimi AI\)/);
  assert.match(readme, /separate official sites with separate (?:browser )?origins and dedicated tabs/i);
  assert.match(readme, /`polymind-kimi` and `polymind-kimiai`/);
  assert.match(readme, /both are login-gated/i);
  assert.match(readme, /Kimi AI offers Google\/Gmail sign-in/i);
  assert.match(
    readme,
    /Kimi AI offers Google\/Gmail sign-in[^.]*is \*\*supported\*\* after live end-to-end checks, while Kimi remains \*\*experimental\*\*/i,
  );
  assert.match(
    readme,
    /Claude, ChatGPT, Gemini, Qwen, DeepSeek, Google AI Studio, Grok, and Kimi AI are supported; every other chatbot is experimental/i,
  );
});

test("README documents model and thinking selection metadata, statuses, and semantics", async () => {
  const readme = await readRepoFile("README.md");
  assert.match(readme, /^### Model and thinking selection\s*$/m);
  assert.doesNotMatch(readme, /PolyMind does not automate model or reasoning-level pickers/i);
  assert.match(readme, /`?controls`? metadata in every entry/i);
  assert.match(readme, /optional `model` \(1–100 chars/);
  assert.match(readme, /exact advertised id/i);
  assert.match(readme, /`thinking` \(`off\\?\|low\\?\|medium\\?\|high`\)/);
  assert.match(readme, /`off`, `low`, `medium`, `high`/);
  assert.match(readme, /controls\.model\.options\[\]\.id/);
  assert.match(readme, /controls\.model\.options\[\]\.thinking/);
  assert.match(readme, /controls\.thinking\b/);
  assert.match(readme, /exact,? case-sensitive advertised model id/i);
  assert.match(readme, /per-model thinking/i);
  assert.match(readme, /never opens tabs or scrapes live menus/i);
  assert.match(readme, /observed UI controls, not account\/plan availability/i);
  assert.match(readme, /observed in the live browser UI/i);
  assert.match(readme, /public bundles\/docs or partial observations/i);
  assert.match(readme, /no real control for that kind/i);
  assert.match(readme, /empty arrays reject requests/i);
  assert.match(readme, /PolyMind never auto-selects/i);
  assert.match(
    readme,
    /stronger models and higher thinking for complex reasoning, coding, design, and analysis/i,
  );
  assert.match(readme, /faster models and lower thinking for simple tasks/i);
  assert.match(readme, /site's current selection is unchanged and no control script is run/i);
  assert.match(readme, /model is applied first and thinking next/i);
  assert.match(readme, /both final states are re-verified/i);
  assert.match(readme, /fail-closed/i);
  assert.match(readme, /prompt is \*\*not\*\* filled or sent/i);
  assert.match(readme, /control timeout is distinct from a post-send poll timeout/i);
  assert.match(readme, /never stored in state files/i);
  assert.match(readme, /No model capability is `unsupported` in the current catalog/i);
});

test("README documents panel selections, site calibration table, and control troubleshooting", async () => {
  const readme = await readRepoFile("README.md");
  assert.match(readme, /optional `selections` \(map of requested chatbot id/);
  assert.match(readme, /all-or-nothing/i);
  assert.match(readme, /keyed by requested chatbot id/i);
  assert.match(readme, /`overall: "failed"`/);
  assert.match(readme, /zero prompts are sent/i);
  assert.match(readme, /runtime failures stay per-chatbot/i);
  assert.match(readme, /Unknown or `unsupported` selection/i);
  assert.match(readme, /Control verification failed/i);
  assert.match(readme, /will not auto-resend/i);
  assert.match(readme, /update the control catalog/i);
  for (const id of [
    "sonnet-5.6",
    "haiku-5.5",
    "sonnet-5.5",
    "sonnet-5",
    "helium",
    "neon",
    "carbon",
    "qwen3.7-plus",
    "qwen3.8-max",
    "glm-5.4",
    "glm-5.3-flash",
    "glm-5.3",
    "gemini-3.8-flash",
    "expert",
    "heavy",
  ]) {
    assert.ok(readme.includes(`\`${id}\``), `README control table must advertise \`${id}\``);
  }
  assert.match(readme, /Kimi AI offers Google\/Gmail sign-in|Google\/Gmail login/i);
  assert.match(readme, /plan-gated model options fail verification safely before send/i);
  assert.match(readme, /If signed-in calibration confirms absence, mark `unsupported`/i);
});

test("README records the 2026-12-26 read-only control inspection honestly", async () => {
  const readme = await readRepoFile("README.md");
  assert.match(readme, /2026-12-26/);
  assert.match(readme, /live read-only UI observations/i);
  assert.match(
    readme,
    /Claude.*ChatGPT.*Gemini.*Qwen.*Z\.ai.*Grok.*Google AI Studio/,
  );
  assert.match(readme, /public app bundle strings/i);
  assert.match(readme, /signed-in pickers were \*\*not\*\* live-verified/i);
  assert.match(readme, /research\/unverified/i);
  assert.match(readme, /Gemini.*Grok.*thinking are `unsupported`/i);
  assert.match(
    readme,
    /No live prompts were sent during (?:this|that) control inspection/i,
  );
});

test("README records the 2026-12-26 live support check honestly", async () => {
  const readme = await readRepoFile("README.md");
  assert.match(readme, /Live support check on 2026-12-26/i);
  assert.match(
    readme,
    /DeepSeek, Google AI Studio, and Qwen passed a live one-turn `ask_chatbot` round trip/i,
  );
  assert.match(
    readme,
    /Qwen's first attempt failed safely with `error` \(`send button not found`\) and a retry passed/i,
  );
  assert.match(
    readme,
    /Kimi AI's old assistant-text selector missed the current `\.process-flow` DOM/i,
  );
  assert.match(
    readme,
    /fresh built-MCP `ask_chatbot` round trip returned `ok`, reply `4`, and a `\/chat\/<id>` URL/i,
  );
  assert.match(
    readme,
    /Grok's heavy page took longer than the old 4 s probe wait and was misclassified as `login_required`/i,
  );
  assert.match(readme, /probe composer wait was raised to 12 s \(probe timeout 25 s\)/i);
  assert.match(
    readme,
    /live `ask_chatbot` round trip returned `ok`, reply `4`, and a `\/c\/<id>` URL/i,
  );
  assert.match(
    readme,
    /Cloudflare `Just a moment\.\.\.` verification page, which was reported as `bot_challenge` and not bypassed/i,
  );
  assert.match(readme, /Z\.ai \(GLM\)\*\* remains \*\*experimental\*\*/i);
  assert.match(
    readme,
    /initial prompt returned `Model is currently at capacity` during peak hours/i,
  );
  assert.match(
    readme,
    /old error selector missed it and `ask_chatbot` reported `timeout` instead of `rate_limited`/i,
  );
  assert.match(
    readme,
    /Aliyun slider challenge \(verified live as `bot_challenge` with no new prompt sent\)/i,
  );
  assert.match(readme, /Kimi\*\* was signed out at `https:\/\/www\.kimi\.com\/`/i);
  assert.match(
    readme,
    /Mistral\*\* redirected `https:\/\/chat\.mistral\.ai\/` to a signed-out `\/work` page/i,
  );
  assert.match(readme, /Copilot\*\* did not finish loading/i);
  assert.match(readme, /Perplexity\*\* navigation\/evaluation hung and timed out/i);
  assert.match(
    readme,
    /Suno\*\* was not verified because the browser extension connection dropped/i,
  );
});
