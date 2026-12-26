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

export interface TranscriptMessage {
  role: "user" | "assistant";
  text: string;
}

export interface TranscriptSnapshot {
  url: string;
  title: string;
  messages: TranscriptMessage[];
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
  user: string;
  userText: string;
  fallbackToMessageText: boolean;
  streamingAttr: string;
  stopSelectors: string[];
  challengeSelectors: string[];
  challengeTextPattern: string;
  loginUrlPattern: string;
  loginSelectors: string[];
  loginTextPattern: string;
  // Some sites render a composer while signed out and only open a login modal
  // or redirect on send. When true, login markers win even if a composer exists.
  loginOverridesComposer: boolean;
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
// - Qwen: live-calibrated 2026-12-22 (guest send/reply confirmed; guest URLs are not stable
//   thread identities, so only /c/<id> counts as a conversation).
// - Z.ai/GLM: live-calibrated 2026-12-22 (signed-in send and conversation URL confirmed).
//   The observed reply was a model-capacity error; 2026-12-26 added the response error block
//   selector and Aliyun slider challenge detection, but a normal answer is still unverified.
// - DeepSeek: live-calibrated 2026-12-22 (signed-in send/reply and conversation URL confirmed).
// - Kimi AI: live-calibrated 2026-12-26 (signed-in send/reply and /chat/<id> URL confirmed).
//   Current replies nest `.markdown-container > .markdown` under `.segment-content-box`
//   `.process-flow`, so the assistant-text selector uses a descendant match.
// - Kimi, Perplexity, Mistral: live login-gated 2026-12-22; logged-out composers and
//   login markers were inspected, while logged-in answer selectors remain unverified.
//   Kimi mirrors the Kimi AI selector update but its signed-in reply path is untested.
// - Grok: live-calibrated 2026-12-26 (signed-in send/reply and /c/<id> URL confirmed).
//   The page hydrates slowly, so the probe waits up to 12 s for the composer; Cloudflare
//   verification pages are reported as challenges and never bypassed.
// - Copilot: official copilot.microsoft.com redirects to copilot.com; selectors are
//   research-based because the calibration browser could not reach the site (unverified live).
// - Google AI Studio: live-calibrated 2026-12-26 (signed-in send/reply and /prompts/<id> URL
//   confirmed after the 2026-12-22 available-regions docs redirect).
// - Transcript extraction was live-calibrated on 2026-12-23 using fresh, harmless one-turn
//   scratch conversations. End-to-end user/assistant extraction returned the exact test prompt and
//   reply for Claude, ChatGPT, Gemini, DeepSeek, and Google AI Studio. Gemini uses
//   `.query-text-line` for user text to avoid the wrapper's "You said" label and duplicate prompt.
// - Z.ai's transcript user selector was live-verified, but its assistant selector remains
//   unverified because the site returned a model-capacity error instead of a normal answer.
// - Qwen was signed out (`/c/guest` is not a stable thread URL), Kimi, Mistral, and Copilot were
//   login-gated, and Grok and Perplexity showed verification challenges. Their transcript
//   selectors remain research-based from public adapter configs and unverified live; README
//   records the verification status.
// - Suno: suno.com/chat was sign-in-gated on public access 2026-12-25; its Chat composer,
//   send, and message selectors are research-based and unverified live.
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
    user: '[data-testid="user-message"]',
    userText: "p.whitespace-pre-wrap",
    fallbackToMessageText: false,
    streamingAttr: "data-is-streaming",
    stopSelectors: ['button[aria-label*="Stop" i]', 'button[data-testid*="stop" i]'],
    challengeSelectors: [...COMMON_CHALLENGE_SELECTORS],
    challengeTextPattern: COMMON_CHALLENGE_TEXT,
    loginUrlPattern: "claude\\.ai/(login|signin|sign-in)",
    loginSelectors: ['input[type="email"]', 'input[name="email"]', 'input[type="password"]'],
    loginTextPattern:
      "sign in to claude|log in to claude|continue with google|continue with email|enter your email",
    loginOverridesComposer: false,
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
    user: '[data-message-author-role="user"], [data-content-search-unit-key$=":user"]',
    userText: ".whitespace-pre-wrap",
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
    loginOverridesComposer: false,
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
    user: 'user-query, section[data-test-id="user-query"]',
    userText: ".query-text-line",
    fallbackToMessageText: false,
    streamingAttr: "",
    stopSelectors: ['button[aria-label*="Stop" i]', 'button[aria-label*="Stop response" i]'],
    challengeSelectors: [...COMMON_CHALLENGE_SELECTORS, "form#captcha-form"],
    challengeTextPattern: COMMON_CHALLENGE_TEXT,
    loginUrlPattern: "(accounts\\.google\\.com|gemini\\.google\\.com/.*(signin|login))",
    loginSelectors: ['input[type="email"]', 'input[type="password"]'],
    loginTextPattern:
      "sign in to gemini|choose an account|use your google account|welcome to gemini|sign in to continue",
    loginOverridesComposer: false,
    errorSelectors: [...COMMON_ERROR_SELECTORS, "error-banner"],
    rateLimitPatterns: COMMON_RATE_LIMIT,
    errorPatterns: COMMON_ERROR_TEXT,
    fillSettleMs: 300,
    afterSendMs: 800,
  },
  qwen: {
    id: "qwen",
    name: "Qwen",
    homeUrl: "https://chat.qwen.ai/",
    conversationPath: "^/c/(?!guest/?$)[^/]+/?$",
    composer: "textarea.message-input-textarea",
    send: 'button[aria-label="Send"], button.send-button',
    assistant: ".qwen-chat-message-assistant",
    assistantText: ".custom-qwen-markdown",
    user: ".qwen-chat-message-user, .chat-user-message-wrapper, .chat-user-message",
    userText: ".qwen-chat-message-user, .chat-user-message-wrapper, .chat-user-message",
    fallbackToMessageText: false,
    streamingAttr: "",
    stopSelectors: ['button[aria-label="Stop"]', 'button[aria-label*="Stop" i]'],
    challengeSelectors: [...COMMON_CHALLENGE_SELECTORS],
    challengeTextPattern: COMMON_CHALLENGE_TEXT,
    loginUrlPattern: "chat\\.qwen\\.ai/(?:auth|login|signin)",
    loginSelectors: ['input[type="email"]', 'input[type="password"]'],
    loginTextPattern:
      "sign in to qwen|log in to qwen|continue with google|welcome back|sign in|log in",
    loginOverridesComposer: false,
    errorSelectors: [...COMMON_ERROR_SELECTORS],
    rateLimitPatterns: COMMON_RATE_LIMIT,
    errorPatterns: COMMON_ERROR_TEXT,
    fillSettleMs: 300,
    afterSendMs: 800,
  },
  zai: {
    id: "zai",
    name: "Z.ai",
    homeUrl: "https://chat.z.ai/",
    conversationPath: "^/c/[^/]+/?$",
    composer: "textarea#chat-input",
    send: '#send-message-button, button[aria-label="Send Message"]',
    assistant: ".chat-assistant",
    assistantText: "#response-content-container .markdown-prose",
    user: '[id^="message-"].user-message, .user-message .chat-user, .chat-user.markdown-prose, .chat-user, [data-message-author-role="user"], [data-role="user"]',
    userText: ".chat-user.markdown-prose, .chat-user, [data-user-content]",
    fallbackToMessageText: false,
    streamingAttr: "",
    stopSelectors: ['button[aria-label="Stop"]', 'button[aria-label*="Stop" i]'],
    challengeSelectors: [
      ...COMMON_CHALLENGE_SELECTORS,
      "#aliyunCaptcha-window-popup",
      "#aliyunCaptcha-sliding-slider",
    ],
    challengeTextPattern: `${COMMON_CHALLENGE_TEXT}|complete security verification|drag the slider to complete the puzzle|aliyun captcha`,
    loginUrlPattern: "chat\\.z\\.ai/(?:login|signin|auth)",
    loginSelectors: ['input[type="email"]', 'input[type="password"]'],
    loginTextPattern: "sign in to z\\.ai|log in to z\\.ai|continue with google|sign in|log in",
    loginOverridesComposer: false,
    errorSelectors: [
      ...COMMON_ERROR_SELECTORS,
      '#response-content-container [class*="border-red"]',
    ],
    rateLimitPatterns: `${COMMON_RATE_LIMIT}|model is currently at capacity|currently at capacity`,
    errorPatterns: COMMON_ERROR_TEXT,
    fillSettleMs: 300,
    afterSendMs: 800,
  },
  deepseek: {
    id: "deepseek",
    name: "DeepSeek",
    homeUrl: "https://chat.deepseek.com/",
    conversationPath: "^/a/chat/s/[^/]+/?$",
    composer: 'textarea[placeholder="Message DeepSeek"], textarea#chat-input',
    send: '[role="button"].ds-button--primary.ds-button--circle',
    assistant: ".ds-message:has(.ds-markdown)",
    assistantText: ".ds-markdown.ds-assistant-message-main-content",
    user: ".ds-message:not(:has(.ds-markdown))",
    userText: ".ds-message:not(:has(.ds-markdown))",
    fallbackToMessageText: false,
    streamingAttr: "",
    stopSelectors: [
      '[role="button"]:has(svg path[d^="M2 4.88"])',
      'button:has(svg path[d^="M2 4.88"])',
      'svg path[d^="M2 4.88"]',
      'button[aria-label*="Stop" i]',
    ],
    challengeSelectors: [...COMMON_CHALLENGE_SELECTORS],
    challengeTextPattern: COMMON_CHALLENGE_TEXT,
    loginUrlPattern: "chat\\.deepseek\\.com/(?:sign_in|signin|login|sign-up)",
    loginSelectors: [
      'a[href*="/sign_in"]',
      '[class*="ds-sign-up-form"]',
      'input[type="email"]',
      'input[type="password"]',
      'input[type="tel"]',
    ],
    loginTextPattern:
      "log in to deepseek|sign in to deepseek|welcome back|continue with google|sign in|log in|sign up|登录|注册",
    loginOverridesComposer: true,
    errorSelectors: [...COMMON_ERROR_SELECTORS],
    rateLimitPatterns: COMMON_RATE_LIMIT,
    errorPatterns: `${COMMON_ERROR_TEXT}|server is busy|server busy|service is busy|服务器繁忙`,
    fillSettleMs: 300,
    afterSendMs: 900,
  },
  kimi: {
    id: "kimi",
    name: "Kimi",
    homeUrl: "https://www.kimi.com/",
    conversationPath: "^/chat/[^/]+/?$",
    composer:
      '.chat-input-editor[data-lexical-editor="true"], [data-lexical-editor="true"][contenteditable="true"]',
    send: 'div.send-button-container:has(svg[name="Send"]), div.send-button-container',
    assistant: ".chat-content-item-assistant",
    assistantText:
      ".toolcall-rollup__tail-in > .markdown-container > .markdown, .segment-content-box .markdown-container > .markdown",
    user: ".segment.segment-user, .chat-content-item-user",
    userText: ".segment-content-box, .user-content",
    fallbackToMessageText: false,
    streamingAttr: "",
    stopSelectors: [
      ".send-button-container.stop",
      'div.send-button-container:has(svg[name="stop"])',
      'div.send-button-container:has(svg[name="Stop"])',
      'svg[name="stop"]',
      'svg[name="Stop"]',
    ],
    challengeSelectors: [...COMMON_CHALLENGE_SELECTORS],
    challengeTextPattern: COMMON_CHALLENGE_TEXT,
    loginUrlPattern: "kimi\\.(?:com|ai)/(?:login|signin|sign-in|auth)",
    loginSelectors: [
      ".login-button",
      ".next-sidebar-history-list__login",
      'input[type="email"]',
      'input[type="password"]',
    ],
    loginTextPattern:
      "log in to kimi|sign in to kimi|wechat qr login|sign in|log in|sign up",
    loginOverridesComposer: true,
    errorSelectors: [...COMMON_ERROR_SELECTORS],
    rateLimitPatterns: COMMON_RATE_LIMIT,
    errorPatterns: COMMON_ERROR_TEXT,
    fillSettleMs: 300,
    afterSendMs: 800,
  },
  // Kimi AI (kimi.ai) is a separate official site for the same Kimi app and is
  // login-gated with Google/Gmail sign-in. Its Kimi selectors remain
  // research-based and unverified live.
  kimiai: {
    id: "kimiai",
    name: "Kimi AI",
    homeUrl: "https://www.kimi.ai/",
    conversationPath: "^/chat/(?!history/?$)[^/]+/?$",
    composer:
      '.chat-input-editor[data-lexical-editor="true"], [data-lexical-editor="true"][contenteditable="true"]',
    send: 'div.send-button-container:has(svg[name="Send"]), div.send-button-container',
    assistant: ".chat-content-item-assistant",
    assistantText:
      ".toolcall-rollup__tail-in > .markdown-container > .markdown, .segment-content-box .markdown-container > .markdown",
    user: ".segment.segment-user, .chat-content-item-user",
    userText: ".segment-content-box, .user-content",
    fallbackToMessageText: false,
    streamingAttr: "",
    stopSelectors: [
      ".send-button-container.stop",
      'div.send-button-container:has(svg[name="stop"])',
      'div.send-button-container:has(svg[name="Stop"])',
      'svg[name="stop"]',
      'svg[name="Stop"]',
    ],
    challengeSelectors: [...COMMON_CHALLENGE_SELECTORS],
    challengeTextPattern: COMMON_CHALLENGE_TEXT,
    loginUrlPattern: "(accounts\\.google\\.com|(?:www\\.)?kimi\\.ai/(?:login|signin|sign-in|auth))",
    loginSelectors: [
      ".login-button",
      ".next-sidebar-history-list__login",
      'input[type="email"]',
      'input[type="password"]',
      'a[href*="accounts.google.com"]',
    ],
    loginTextPattern:
      "log in to kimi|sign in to kimi|continue with google|log in with google|continue with gmail|log in with gmail|wechat qr login|sign in|log in|sign up",
    loginOverridesComposer: true,
    errorSelectors: [...COMMON_ERROR_SELECTORS],
    rateLimitPatterns: COMMON_RATE_LIMIT,
    errorPatterns: COMMON_ERROR_TEXT,
    fillSettleMs: 300,
    afterSendMs: 800,
  },
  grok: {
    id: "grok",
    name: "Grok",
    homeUrl: "https://grok.com/",
    conversationPath: "^/c/[^/]+/?$",
    composer:
      'div.tiptap.ProseMirror[contenteditable="true"], .ProseMirror[contenteditable="true"]',
    send: 'button[data-testid="chat-submit"]',
    assistant: '[data-testid="assistant-message"]',
    assistantText: '[data-response-markdown="true"], .response-content-markdown',
    user: '[data-testid="user-message"]',
    userText: '[data-testid="user-message"]',
    fallbackToMessageText: false,
    streamingAttr: "",
    stopSelectors: ['button[aria-label*="Stop" i]', 'button[aria-label*="停止"]'],
    challengeSelectors: [...COMMON_CHALLENGE_SELECTORS],
    challengeTextPattern: COMMON_CHALLENGE_TEXT,
    loginUrlPattern:
      "(accounts\\.google\\.com|accounts\\.x\\.ai|grok\\.com/(?:sign-in|signin|login|signup))",
    loginSelectors: [
      'a[href*="sign-in"]',
      'a[href*="login"]',
      'button[data-testid*="signin"]',
      'input[type="email"]',
    ],
    loginTextPattern: "sign in to grok|log in to grok|sign in|log in|sign up",
    loginOverridesComposer: true,
    errorSelectors: [...COMMON_ERROR_SELECTORS],
    rateLimitPatterns: COMMON_RATE_LIMIT,
    errorPatterns: COMMON_ERROR_TEXT,
    fillSettleMs: 300,
    afterSendMs: 800,
  },
  perplexity: {
    id: "perplexity",
    name: "Perplexity",
    homeUrl: "https://www.perplexity.ai/",
    conversationPath: "^/search/(?!new(?:/|$))[^/]+/?$",
    composer:
      '[data-lexical-editor="true"], div[contenteditable="true"][role="textbox"]',
    send: 'button[aria-label="Submit"]',
    assistant: '.prose[data-renderer="lm"]',
    assistantText: '.prose[data-renderer="lm"]',
    user: '.font-user-message, [data-testid="user-message"], [class*="group/query"]',
    userText: '.font-user-message, [data-testid="user-message"], [class*="group/query"]',
    fallbackToMessageText: false,
    streamingAttr: "",
    stopSelectors: ['button[aria-label*="Stop" i]', 'button[data-testid="stop-button"]'],
    challengeSelectors: [...COMMON_CHALLENGE_SELECTORS],
    challengeTextPattern: COMMON_CHALLENGE_TEXT,
    loginUrlPattern: "perplexity\\.ai/(?:login|signin|sign-in|auth)",
    loginSelectors: [
      '[data-testid="login-modal"]',
      'input[type="email"]',
      'input[type="password"]',
    ],
    loginTextPattern:
      "login or sign up for free|sign in to perplexity|log in to perplexity|continue with google|continue with email|single sign-on|sign in",
    loginOverridesComposer: true,
    errorSelectors: [...COMMON_ERROR_SELECTORS],
    rateLimitPatterns: COMMON_RATE_LIMIT,
    errorPatterns: COMMON_ERROR_TEXT,
    fillSettleMs: 300,
    afterSendMs: 800,
  },
  mistral: {
    id: "mistral",
    name: "Mistral",
    homeUrl: "https://chat.mistral.ai/",
    conversationPath: "^/(?:chat|work)/[^/]+/?$",
    composer:
      'div.ProseMirror[contenteditable="true"], #chat-input, textarea[name="message.text"]',
    send: 'button[aria-label="Send"]',
    assistant:
      '[data-message-author-role="assistant"], [data-testid="assistant-message"]',
    assistantText:
      '[data-message-part-type="answer"], [data-testid="assistant-message"]',
    user: '[data-message-author-role="user"], .user-message, [data-role="user"]',
    userText: '[data-message-author-role="user"], .user-message, [data-role="user"]',
    fallbackToMessageText: false,
    streamingAttr: "",
    stopSelectors: ['[data-testid="stop-generation"]', 'button[aria-label*="Stop" i]'],
    challengeSelectors: [...COMMON_CHALLENGE_SELECTORS],
    challengeTextPattern: COMMON_CHALLENGE_TEXT,
    loginUrlPattern:
      "(auth\\.mistral\\.ai|chat\\.mistral\\.ai/(?:login|signin|sign-in))",
    loginSelectors: [
      'a[href*="auth.mistral.ai"]',
      'a[href*="/login"]',
      'input[type="email"]',
      'input[type="password"]',
    ],
    loginTextPattern: "sign in to mistral|log in to mistral|sign in|log in|sign up",
    loginOverridesComposer: true,
    errorSelectors: [...COMMON_ERROR_SELECTORS],
    rateLimitPatterns: COMMON_RATE_LIMIT,
    errorPatterns: COMMON_ERROR_TEXT,
    fillSettleMs: 500,
    afterSendMs: 800,
  },
  copilot: {
    id: "copilot",
    name: "Copilot",
    homeUrl: "https://copilot.com/",
    conversationPath: "^/(?:chat/conversation|chats)/[^/]+/?$",
    composer:
      '#m365-chat-editor-target-element[contenteditable="true"][role="textbox"], [data-testid="composer-input"], textarea[placeholder*="Ask"], textarea[aria-label*="Ask"], textarea[aria-label*="Message"], textarea#userInput, [contenteditable="true"][role="textbox"]',
    send:
      'button[data-testid="submit-button"], button[aria-label="Submit"], button[aria-label="Send message"], button[aria-label="Send"], button[aria-label="Submit message"], button[title="Submit"]',
    assistant:
      '[data-testid="markdown-reply"], [data-content="ai-message"], [data-testid="ai-message-body"]',
    assistantText:
      '[data-testid="markdown-reply"], [data-content="ai-message"], [data-testid="ai-message-body"]',
    user: '[data-content="user"], .user-turn, [data-testid="user-message"], [class*="group/user-message"], [class*="user-message"]',
    userText: '[data-content="user"], .user-turn, [data-testid="user-message"], [class*="group/user-message"], [class*="user-message"]',
    fallbackToMessageText: false,
    streamingAttr: "",
    stopSelectors: [
      'button[data-testid="stop-button"]',
      'button[aria-label="Stop response"]',
      'button[aria-label="Stop generating"]',
      'button[aria-label*="Stop" i]',
    ],
    challengeSelectors: [...COMMON_CHALLENGE_SELECTORS, "form#captcha-form"],
    challengeTextPattern: COMMON_CHALLENGE_TEXT,
    loginUrlPattern:
      "(login\\.live\\.com|login\\.microsoftonline\\.com|accounts\\.google\\.com|copilot\\.com/login|copilot\\.microsoft\\.com/login)",
    loginSelectors: [
      '[data-testid="sidebar-guest-sign-in-button"]',
      '[data-testid="sign-in-exp-landing-header-button"]',
      '[data-testid="anonymous-block-page-title"]',
      'input[type="email"]',
    ],
    loginTextPattern: "sign in to copilot|sign in with microsoft|sign in|log in",
    loginOverridesComposer: true,
    errorSelectors: [...COMMON_ERROR_SELECTORS],
    rateLimitPatterns: `${COMMON_RATE_LIMIT}|daily limit`,
    errorPatterns: `${COMMON_ERROR_TEXT}|unable to respond`,
    fillSettleMs: 300,
    afterSendMs: 800,
  },
  aistudio: {
    id: "aistudio",
    name: "Google AI Studio",
    homeUrl: "https://aistudio.google.com/prompts/new_chat",
    conversationPath: "^(?:/u/\\d+)?(?:/app)?/prompts/(?!new_chat(?:/|$))[^/]+/?$",
    composer:
      'textarea.textarea[formcontrolname="promptText"], textarea.textarea[aria-label="Enter a prompt"], textarea.textarea[placeholder^="Start typing a prompt"], .prompt-box-container textarea.textarea, textarea[aria-label="Start typing a prompt"], textarea[aria-label="Type something or tab to choose an example prompt"], textarea[placeholder*="Start typing a prompt"], textarea.cdk-textarea-autosize',
    send:
      'ms-run-button button[type="submit"], button.ctrl-enter-submits.ms-button-primary[type="submit"], button.ctrl-enter-submits, button[mattooltipclass="run-button-tooltip"], button[aria-label*="Run"]',
    assistant: ".chat-turn-container.model",
    assistantText:
      "ms-text-chunk ms-cmark-node.cmark-node, ms-prompt-chunk:not(:has(ms-thought-chunk)) ms-cmark-node.cmark-node",
    user: ".chat-turn-container.user",
    userText: "ms-prompt-chunk ms-cmark-node.cmark-node",
    fallbackToMessageText: false,
    streamingAttr: "",
    stopSelectors: [
      "ms-stop-button",
      'ms-run-button button[type="button"]',
      'button[aria-label*="Stop" i]',
    ],
    challengeSelectors: [...COMMON_CHALLENGE_SELECTORS, "form#captcha-form"],
    challengeTextPattern: COMMON_CHALLENGE_TEXT,
    loginUrlPattern:
      "(accounts\\.google\\.com|aistudio\\.google\\.com/.*(?:signin|sign-in|login))",
    loginSelectors: [
      "#identifierId",
      'input[type="email"]',
      'input[type="password"]',
      'a[href*="accounts.google.com/ServiceLogin"]',
      'button[data-testid*="signin"]',
    ],
    loginTextPattern:
      "sign in to google ai studio|sign in to ai studio|sign in with google|choose an account|use your google account|welcome to google ai studio",
    loginOverridesComposer: true,
    errorSelectors: [...COMMON_ERROR_SELECTORS, "ms-error-banner", ".error-banner"],
    rateLimitPatterns: `${COMMON_RATE_LIMIT}|resource exhausted|model is overloaded`,
    errorPatterns: `${COMMON_ERROR_TEXT}|failed to generate`,
    fillSettleMs: 300,
    afterSendMs: 800,
  },
  suno: {
    id: "suno",
    name: "Suno",
    homeUrl: "https://suno.com/chat",
    conversationPath: "^/chat/[^/]+/?$",
    composer:
      'textarea[placeholder*="chat" i], textarea[placeholder*="song" i], textarea[placeholder*="music" i], textarea[placeholder*="create" i], textarea[placeholder*="prompt" i], div[contenteditable="true"][role="textbox"], [data-lexical-editor="true"][contenteditable="true"], .ProseMirror[contenteditable="true"], textarea',
    send: 'button[aria-label*="Send" i], button[aria-label*="Submit" i], button[data-testid*="send" i], button[data-testid*="submit" i], button[type="submit"]',
    assistant:
      '[data-message-author-role="assistant"], [data-role="assistant"], [data-testid*="assistant-message" i], [data-testid*="assistant" i], .chat-message-assistant, .chat-assistant, .assistant-message',
    assistantText:
      '[data-message-author-role="assistant"], [data-role="assistant"], [data-testid*="assistant-message" i], [data-testid*="assistant" i], .chat-message-assistant, .chat-assistant, .assistant-message',
    user: '[data-message-author-role="user"], [data-role="user"], [data-testid*="user-message" i], .chat-message-user, .chat-user, .user-message',
    userText:
      '[data-message-author-role="user"], [data-role="user"], [data-testid*="user-message" i], .chat-message-user, .chat-user, .user-message',
    fallbackToMessageText: false,
    streamingAttr: "",
    stopSelectors: ['button[aria-label*="Stop" i]', 'button[data-testid*="stop" i]'],
    challengeSelectors: [...COMMON_CHALLENGE_SELECTORS, "form#captcha-form", ".cf-turnstile"],
    challengeTextPattern: COMMON_CHALLENGE_TEXT,
    loginUrlPattern:
      "(suno\\.com/(?:auth|login|signin|sign-in|signup|sign-up)|accounts\\.suno\\.com|auth\\.suno\\.com)",
    loginSelectors: [
      'input[type="email"]',
      'input[type="password"]',
      'button[data-testid*="signin" i]',
      'a[href*="sign-in"]',
      'a[href*="login"]',
    ],
    loginTextPattern:
      "sign in to suno|log in to suno|continue with google|continue with apple|continue with discord|continue with microsoft|sign in|log in|sign up",
    loginOverridesComposer: true,
    errorSelectors: [...COMMON_ERROR_SELECTORS, ".error-message"],
    rateLimitPatterns: `${COMMON_RATE_LIMIT}|out of credits|not enough credits|insufficient credits|credits? (?:exhausted|depleted)|upgrade to (?:pro|premier)|daily limit`,
    errorPatterns: `${COMMON_ERROR_TEXT}|generation failed|failed to generate|could not generate`,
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
    if (composerPresent && !cfg.loginOverridesComposer) return false;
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
      let selfMatches = false;
      try { selfMatches = typeof message.matches === "function" && message.matches(cfg.assistantText); } catch (e) { selfMatches = false; }
      let blocks = [];
      if (selfMatches) {
        blocks = [message];
      } else {
        try { blocks = Array.from(message.querySelectorAll(cfg.assistantText)); } catch (e) { blocks = []; }
      }
      const parts = blocks.map((el) => (el.innerText || "").trim()).filter(Boolean);
      if (parts.length > 0) return parts.join("\\n\\n");
      if (!cfg.fallbackToMessageText) return "";
    }
    return (message.innerText || "").trim();
  };
  const outermostMatches = (selector, root) => {
    let nodes = [];
    const scope = root || document;
    try { nodes = Array.from(scope.querySelectorAll(selector)); } catch (e) { nodes = []; }
    const kept = [];
    for (const node of nodes) {
      if (kept.some((el) => el === node || el.contains(node))) continue;
      kept.push(node);
    }
    return kept;
  };
  const extractUserText = (cfg, message) => {
    if (!message) return "";
    if (cfg.userText) {
      let selfMatches = false;
      try { selfMatches = typeof message.matches === "function" && message.matches(cfg.userText); } catch (e) { selfMatches = false; }
      let blocks = [];
      if (selfMatches) {
        blocks = [message];
      } else {
        try { blocks = outermostMatches(cfg.userText, message); } catch (e) { blocks = []; }
      }
      const parts = blocks.map((el) => (el.innerText || "").trim()).filter(Boolean);
      if (parts.length > 0) return parts.join("\\n\\n");
    }
    return "";
  };
  const transcriptMessages = (cfg) => {
    const entries = [];
    for (const node of outermostMatches(cfg.user)) entries.push({ node: node, role: "user" });
    for (const node of outermostMatches(cfg.assistant)) entries.push({ node: node, role: "assistant" });
    entries.sort((a, b) => {
      if (a.node === b.node) return 0;
      const pos = a.node.compareDocumentPosition(b.node);
      if (pos & 4) return -1;
      if (pos & 2) return 1;
      return 0;
    });
    const out = [];
    const seenNodes = new Set();
    for (const entry of entries) {
      if (seenNodes.has(entry.node)) continue;
      seenNodes.add(entry.node);
      if (entry.role === "user") {
        const text = extractUserText(cfg, entry.node);
        if (text) out.push({ role: "user", text: text });
      } else {
        const text = extractAssistantText(cfg, entry.node);
        if (text) out.push({ role: "assistant", text: text });
      }
    }
    return out;
  };
  const scrollTranscriptTop = (cfg) => {
    const nodes = [];
    for (const selector of [cfg.user, cfg.assistant]) {
      try { nodes.push(...Array.from(document.querySelectorAll(selector))); } catch (e) {}
    }
    for (const node of nodes) {
      let parent = node.parentElement;
      while (parent && parent !== document.body && parent !== document.documentElement) {
        try {
          const style = getComputedStyle(parent);
          if (/(auto|scroll)/.test(style.overflowY || "") && parent.scrollHeight > parent.clientHeight + 4) {
            parent.scrollTop = 0;
          }
        } catch (e) {}
        parent = parent.parentElement;
      }
    }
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
try { await page.locator(CONFIG.composer).first().waitFor({ state: "visible", timeout: 12000 }); } catch (e) {}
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
  } else if (login) {
    state = "login_required";
    detail = "Sign in required";
  } else if (composerPresent) {
    state = "ready";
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
