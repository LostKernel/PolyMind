export const CHATBOT_IDS = [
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
] as const;

export type ChatbotId = (typeof CHATBOT_IDS)[number];

export interface ChatbotSpec {
  id: ChatbotId;
  name: string;
  homeUrl: string;
  tabId: string;
  conversationPath: RegExp;
}

export const CHATBOTS: Record<ChatbotId, ChatbotSpec> = {
  claude: {
    id: "claude",
    name: "Claude",
    homeUrl: "https://claude.ai/new",
    tabId: "polymind-claude",
    conversationPath: /^\/chat\/[^/]+\/?$/,
  },
  chatgpt: {
    id: "chatgpt",
    name: "ChatGPT",
    homeUrl: "https://chatgpt.com/",
    tabId: "polymind-chatgpt",
    conversationPath: /^\/c\/[^/]+\/?$/,
  },
  gemini: {
    id: "gemini",
    name: "Gemini",
    homeUrl: "https://gemini.google.com/app",
    tabId: "polymind-gemini",
    conversationPath: /^\/app\/[^/]+\/?$/,
  },
  qwen: {
    id: "qwen",
    name: "Qwen",
    homeUrl: "https://chat.qwen.ai/",
    tabId: "polymind-qwen",
    conversationPath: /^\/c\/(?!guest\/?$)[^/]+\/?$/,
  },
  zai: {
    id: "zai",
    name: "Z.ai",
    homeUrl: "https://chat.z.ai/",
    tabId: "polymind-zai",
    conversationPath: /^\/c\/[^/]+\/?$/,
  },
  deepseek: {
    id: "deepseek",
    name: "DeepSeek",
    homeUrl: "https://chat.deepseek.com/",
    tabId: "polymind-deepseek",
    conversationPath: /^\/a\/chat\/s\/[^/]+\/?$/,
  },
  kimi: {
    id: "kimi",
    name: "Kimi",
    homeUrl: "https://www.kimi.com/",
    tabId: "polymind-kimi",
    conversationPath: /^\/chat\/[^/]+\/?$/,
  },
  kimiai: {
    id: "kimiai",
    name: "Kimi AI",
    homeUrl: "https://www.kimi.ai/",
    tabId: "polymind-kimiai",
    conversationPath: /^\/chat\/(?!history\/?$)[^/]+\/?$/,
  },
  grok: {
    id: "grok",
    name: "Grok",
    homeUrl: "https://grok.com/",
    tabId: "polymind-grok",
    conversationPath: /^\/c\/[^/]+\/?$/,
  },
  perplexity: {
    id: "perplexity",
    name: "Perplexity",
    homeUrl: "https://www.perplexity.ai/",
    tabId: "polymind-perplexity",
    conversationPath: /^\/search\/(?!new(?:\/|$))[^/]+\/?$/,
  },
  mistral: {
    id: "mistral",
    name: "Mistral",
    homeUrl: "https://chat.mistral.ai/",
    tabId: "polymind-mistral",
    conversationPath: /^\/(?:chat|work)\/[^/]+\/?$/,
  },
  copilot: {
    id: "copilot",
    name: "Copilot",
    homeUrl: "https://copilot.com/",
    tabId: "polymind-copilot",
    conversationPath: /^\/(?:chat\/conversation|chats)\/[^/]+\/?$/,
  },
  aistudio: {
    id: "aistudio",
    name: "Google AI Studio",
    homeUrl: "https://aistudio.google.com/prompts/new_chat",
    tabId: "polymind-aistudio",
    conversationPath: /^(?:\/u\/\d+)?(?:\/app)?\/prompts\/(?!new_chat(?:\/|$))[^/]+\/?$/,
  },
  suno: {
    id: "suno",
    name: "Suno",
    homeUrl: "https://suno.com/chat",
    tabId: "polymind-suno",
    conversationPath: /^\/chat\/[^/]+\/?$/,
  },
};

const ORIGINS: Record<ChatbotId, string> = {
  claude: "https://claude.ai",
  chatgpt: "https://chatgpt.com",
  gemini: "https://gemini.google.com",
  qwen: "https://chat.qwen.ai",
  zai: "https://chat.z.ai",
  deepseek: "https://chat.deepseek.com",
  kimi: "https://www.kimi.com",
  kimiai: "https://www.kimi.ai",
  grok: "https://grok.com",
  perplexity: "https://www.perplexity.ai",
  mistral: "https://chat.mistral.ai",
  copilot: "https://copilot.com",
  aistudio: "https://aistudio.google.com",
  suno: "https://suno.com",
};

export function threadIdentity(id: ChatbotId, url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.origin !== ORIGINS[id]) return null;
  if (!CHATBOTS[id].conversationPath.test(parsed.pathname)) return null;
  return `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}`;
}

export function isConversationUrl(id: ChatbotId, url: string): boolean {
  return threadIdentity(id, url) !== null;
}

export function sameThread(id: ChatbotId, a: string, b: string): boolean {
  const left = threadIdentity(id, a);
  const right = threadIdentity(id, b);
  return left !== null && right !== null && left === right;
}
