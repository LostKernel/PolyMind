export type ChatbotId = "claude" | "chatgpt" | "gemini";

export const CHATBOT_IDS: readonly ChatbotId[] = ["claude", "chatgpt", "gemini"] as const;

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
};

const ORIGINS: Record<ChatbotId, string> = {
  claude: "https://claude.ai",
  chatgpt: "https://chatgpt.com",
  gemini: "https://gemini.google.com",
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
