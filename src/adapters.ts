import type { ChatbotId } from "./chatbots.js";

export interface ProbeResult {
  state: "ready" | "login_required" | "bot_challenge";
  url: string;
  title: string;
  detail?: string;
  streaming?: boolean;
}

export interface SendResult {
  sent: boolean;
  url: string;
  title: string;
  url_before: string;
  baseline_count: number;
  baseline_text: string;
  reason?: string;
}

export interface PollSnapshot {
  url: string;
  title: string;
  count: number;
  assistant_text: string;
  streaming: boolean;
  stop_visible: boolean;
  challenge: boolean;
  login: boolean;
  error_text: string;
  ready: boolean;
}

export interface SiteConfig {
  id: ChatbotId;
  name: string;
  homeUrl: string;
  conversationPath: string;
  composer: string;
  send: string;
  assistant: string;
  assistantText: string;
  fallbackToMessageText: boolean;
  streamingAttr: string;
  stopSelectors: string[];
  challengeSelectors: string[];
  challengeTextPattern: string;
  loginUrlPattern: string;
  loginSelectors: string[];
  loginTextPattern: string;
  errorSelectors: string[];
  rateLimitPatterns: string;
  errorPatterns: string;
  fillSettleMs: number;
  afterSendMs: number;
}

const COMMON_CHALLENGE_SELECTORS = [
  'iframe[src*="challenges.cloudflare.com"]',
  'iframe[title*="challenge" i]',
  'iframe[src*="recaptcha"]',
  'iframe[src*="hcaptcha"]',
  "#challenge-form",
  '[data-testid*="challenge"]',
];

const COMMON_ERROR_SELECTORS = ['[role="alert"]', '[data-testid*="error"]'];

const COMMON_CHALLENGE_TEXT =
  "just a moment|verify you are human|checking your browser|attention required|complete the security check|security verification|unusual traffic";

const COMMON_RATE_LIMIT =
  "usage limit|message limit|rate limit|too many requests|reached your limit|hit your limit|limit resets|out of extra usage|try again in [0-9]+ (hours?|minutes?|seconds?|days?)|limit reached|quota exceeded|out of messages|message cap";

const COMMON_ERROR_TEXT =
  "something went wrong|unable to complete|error generating|an error occurred|failed to respond|network error|there was an error";

// Site-specific selectors live here so they are easy to update when a web UI changes.
// - Claude: live-verified 2026-12-22 in the setup spike (composer, send, assistant, streaming attr, markdown).
// - ChatGPT: live-calibrated 2026-12-22 against the current web UI, which uses a ProseMirror
//   composer instead of #prompt-textarea, a button[aria-label="Send"] send control, a
//   [data-chatgpt-assistant-response] wrapper with [data-markdown-text-style="assistant-message"]
//   content, and a button[aria-label="Stop"] streaming control. Legacy selectors are kept in
//   the comma lists for older UI variants.
// - Gemini: live-calibrated 2026-12-22 (rich-textarea contenteditable composer, "Send message"
//   button, model-response + message-content answer, stop button while streaming).
export const SITE_CONFIGS: Record<ChatbotId, SiteConfig> = {
  claude: {
    id: "claude",
    name: "Claude",
    homeUrl: "https://claude.ai/new",
    conversationPath: "^/chat/[^/]+/?$",
    composer: '[data-testid="chat-input"]',
    send: '[data-testid="chat-input-send"]',
    assistant: '[data-testid="assistant-message"]',
    assistantText: ".standard-markdown",
    fallbackToMessageText: false,
    streamingAttr: "data-is-streaming",
    stopSelectors: ['button[aria-label*="Stop" i]', 'button[data-testid*="stop" i]'],
    challengeSelectors: [...COMMON_CHALLENGE_SELECTORS],
    challengeTextPattern: COMMON_CHALLENGE_TEXT,
    loginUrlPattern: "claude\\.ai/(login|signin|sign-in)",
    loginSelectors: ['input[type="email"]', 'input[name="email"]', 'input[type="password"]'],
    loginTextPattern:
      "sign in to claude|log in to claude|continue with google|continue with email|enter your email",
    errorSelectors: [...COMMON_ERROR_SELECTORS],
    rateLimitPatterns: COMMON_RATE_LIMIT,
    errorPatterns: COMMON_ERROR_TEXT,
    fillSettleMs: 300,
    afterSendMs: 800,
  },
  chatgpt: {
    id: "chatgpt",
    name: "ChatGPT",
    homeUrl: "https://chatgpt.com/",
    conversationPath: "^/c/[^/]+/?$",
    composer: '#prompt-textarea, div.ProseMirror[contenteditable="true"]',
    send: 'button[aria-label="Send"], button[data-testid="send-button"]',
    assistant:
      '[data-chatgpt-assistant-response], [data-message-author-role="assistant"]',
    assistantText: '[data-markdown-text-style="assistant-message"], .markdown',
    fallbackToMessageText: false,
    streamingAttr: "",
    stopSelectors: ['[data-testid="stop-button"]', 'button[aria-label*="Stop" i]'],
    challengeSelectors: [...COMMON_CHALLENGE_SELECTORS],
    challengeTextPattern: COMMON_CHALLENGE_TEXT,
    loginUrlPattern: "(auth\\.openai\\.com|chatgpt\\.com/(auth|login|signin))",
    loginSelectors: [
      'input[type="email"]',
      'input[name="email"]',
      'input[type="password"]',
      '[data-testid="login-button"]',
    ],
    loginTextPattern:
      "log in to chatgpt|sign in to chatgpt|welcome back|create an account|continue with google|log in|sign up",
    errorSelectors: [...COMMON_ERROR_SELECTORS, ".text-token-text-error"],
    rateLimitPatterns: `${COMMON_RATE_LIMIT}|upgrade to plus`,
    errorPatterns: COMMON_ERROR_TEXT,
    fillSettleMs: 300,
    afterSendMs: 800,
  },
  gemini: {
    id: "gemini",
    name: "Gemini",
    homeUrl: "https://gemini.google.com/app",
    conversationPath: "^/app/[^/]+/?$",
    composer: 'rich-textarea [contenteditable="true"]',
    send: 'button[aria-label*="Send"]',
    assistant: "model-response",
    assistantText: "message-content",
    fallbackToMessageText: false,
    streamingAttr: "",
    stopSelectors: ['button[aria-label*="Stop" i]', 'button[aria-label*="Stop response" i]'],
    challengeSelectors: [...COMMON_CHALLENGE_SELECTORS, "form#captcha-form"],
    challengeTextPattern: COMMON_CHALLENGE_TEXT,
    loginUrlPattern: "(accounts\\.google\\.com|gemini\\.google\\.com/.*(signin|login))",
    loginSelectors: ['input[type="email"]', 'input[type="password"]'],
    loginTextPattern:
      "sign in to gemini|choose an account|use your google account|welcome to gemini|sign in to continue",
    errorSelectors: [...COMMON_ERROR_SELECTORS, "error-banner"],
    rateLimitPatterns: COMMON_RATE_LIMIT,
    errorPatterns: COMMON_ERROR_TEXT,
    fillSettleMs: 300,
    afterSendMs: 800,
  },
};

const DOM_HELPERS = `
  const visible = (el) => {
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    const style = getComputedStyle(el);
    return style.display !== "none" && style.visibility !== "hidden" && style.opacity !== "0";
  };
  const anyVisible = (selectors) => {
    for (const selector of selectors || []) {
      let nodes = [];
      try { nodes = Array.from(document.querySelectorAll(selector)); } catch (e) { nodes = []; }
      if (nodes.some(visible)) return true;
    }
    return false;
  };
  const patternMatches = (pattern, elements) => {
    if (!pattern) return false;
    let re;
    try { re = new RegExp(pattern, "i"); } catch (e) { return false; }
    return elements.some((el) => visible(el) && re.test((el.innerText || el.textContent || "").trim()));
  };
  const textMatches = (pattern) => {
    if (!pattern) return false;
    let re;
    try { re = new RegExp(pattern, "i"); } catch (e) { return false; }
    if (re.test(document.title || "")) return true;
    const nodes = Array.from(document.querySelectorAll("h1, h2, h3, [role='heading'], [role='alert'], button, a"));
    return patternMatches(pattern, nodes);
  };
  const hasChallenge = (cfg) => anyVisible(cfg.challengeSelectors) || textMatches(cfg.challengeTextPattern);
  const hasComposer = (cfg) => {
    let nodes = [];
    try { nodes = Array.from(document.querySelectorAll(cfg.composer)); } catch (e) { nodes = []; }
    return nodes.some(visible);
  };
  const isLogin = (cfg, composerPresent) => {
    if (composerPresent) return false;
    let urlHit = false;
    try { urlHit = new RegExp(cfg.loginUrlPattern, "i").test(location.href); } catch (e) { urlHit = false; }
    return urlHit || anyVisible(cfg.loginSelectors) || textMatches(cfg.loginTextPattern);
  };
  const assistantMessages = (cfg) => {
    try { return Array.from(document.querySelectorAll(cfg.assistant)); } catch (e) { return []; }
  };
  const extractAssistantText = (cfg, message) => {
    if (!message) return "";
    if (cfg.assistantText) {
      let blocks = [];
      try { blocks = Array.from(message.querySelectorAll(cfg.assistantText)); } catch (e) { blocks = []; }
      const parts = blocks.map((el) => (el.innerText || "").trim()).filter(Boolean);
      if (parts.length > 0) return parts.join("\\n\\n");
      if (!cfg.fallbackToMessageText) return "";
    }
    return (message.innerText || "").trim();
  };
  const stopVisible = (cfg) => anyVisible(cfg.stopSelectors);
  const isStreaming = (cfg, message) => {
    if (cfg.streamingAttr && message) {
      const value = message.getAttribute(cfg.streamingAttr);
      if (value === "true" || value === "1") return true;
    }
    return stopVisible(cfg);
  };
  const collectErrorText = (cfg) => {
    const parts = [];
    for (const selector of cfg.errorSelectors || []) {
      let nodes = [];
      try { nodes = Array.from(document.querySelectorAll(selector)); } catch (e) { nodes = []; }
      for (const node of nodes) {
        if (!visible(node)) continue;
        const text = (node.innerText || "").trim();
        if (text && !parts.includes(text)) parts.push(text);
      }
    }
    return parts.join("\\n").slice(0, 2000);
  };
`;

function jsonLiteral(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/`/g, "\\u0060")
    .replace(/\$/g, "\\u0024")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export function buildProbeScript(chatbot: ChatbotId): string {
  const config = SITE_CONFIGS[chatbot];
  return `/* POLYMIND_PROBE */
const CONFIG = ${jsonLiteral(config)};
try { await page.locator(CONFIG.composer).first().waitFor({ state: "visible", timeout: 4000 }); } catch (e) {}
return await page.evaluate((cfg) => {
${DOM_HELPERS}
  const composerPresent = hasComposer(cfg);
  const challenge = hasChallenge(cfg);
  const login = isLogin(cfg, composerPresent);
  const messages = assistantMessages(cfg);
  const last = messages[messages.length - 1];
  const streaming = isStreaming(cfg, last);
  let state = "ready";
  let detail = "";
  if (challenge) {
    state = "bot_challenge";
    detail = "Bot challenge detected";
  } else if (composerPresent) {
    state = "ready";
  } else if (login) {
    state = "login_required";
    detail = "Sign in required";
  } else {
    state = "login_required";
    detail = "Composer not found; sign in or check the page";
  }
  const result = { state: state, url: location.href, title: document.title, streaming: streaming };
  if (detail) result.detail = detail;
  return result;
}, CONFIG);
`;
}

export function buildPollScript(chatbot: ChatbotId): string {
  const config = SITE_CONFIGS[chatbot];
  return `/* POLYMIND_POLL */
const CONFIG = ${jsonLiteral(config)};
return await page.evaluate((cfg) => {
${DOM_HELPERS}
  const composerPresent = hasComposer(cfg);
  const challenge = hasChallenge(cfg);
  const login = isLogin(cfg, composerPresent);
  const messages = assistantMessages(cfg);
  const last = messages[messages.length - 1];
  const stop = stopVisible(cfg);
  return {
    url: location.href,
    title: document.title,
    count: messages.length,
    assistant_text: extractAssistantText(cfg, last),
    streaming: isStreaming(cfg, last),
    stop_visible: stop,
    challenge: challenge,
    login: login,
    error_text: collectErrorText(cfg),
    ready: composerPresent && !challenge && !login
  };
}, CONFIG);
`;
}

export function buildUrlScript(chatbot: ChatbotId): string {
  const config = SITE_CONFIGS[chatbot];
  return `/* POLYMIND_URL */
const CONFIG = ${jsonLiteral(config)};
return await page.evaluate(() => ({ url: location.href, title: document.title }));
`;
}

export function buildSendScript(chatbot: ChatbotId, prompt: string): string {
  const config = { ...SITE_CONFIGS[chatbot], prompt };
  return `/* POLYMIND_SEND */
const CONFIG = ${jsonLiteral(config)};
const baseline = await page.evaluate((cfg) => {
${DOM_HELPERS}
  const messages = assistantMessages(cfg);
  const last = messages[messages.length - 1];
  return { count: messages.length, text: extractAssistantText(cfg, last) };
}, CONFIG);
const url_before = page.url();
const composer = page.locator(CONFIG.composer).first();
await composer.waitFor({ state: "visible", timeout: 8000 });
await composer.fill(CONFIG.prompt);
await page.waitForTimeout(CONFIG.fillSettleMs);
const send = page.locator(CONFIG.send).first();
let sendVisible = false;
try {
  await send.waitFor({ state: "visible", timeout: 3000 });
  sendVisible = true;
} catch (e) {
  sendVisible = false;
}
if (!sendVisible) {
  return {
    sent: false,
    url: page.url(),
    title: await page.title(),
    url_before: url_before,
    baseline_count: baseline.count,
    baseline_text: baseline.text,
    reason: "send button not found"
  };
}
let disabled = false;
try {
  disabled = await send.isDisabled();
} catch (e) {
  disabled = false;
}
if (disabled) {
  return {
    sent: false,
    url: page.url(),
    title: await page.title(),
    url_before: url_before,
    baseline_count: baseline.count,
    baseline_text: baseline.text,
    reason: "send button disabled"
  };
}
await send.click();
await page.waitForTimeout(CONFIG.afterSendMs);
return {
  sent: true,
  url: page.url(),
  title: await page.title(),
  url_before: url_before,
  baseline_count: baseline.count,
  baseline_text: baseline.text
};
`;
}
