import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHATBOT_IDS,
  CHATBOTS,
  isConversationUrl,
  sameThread,
  threadIdentity,
} from "../src/chatbots.js";

test("registry lists all official chatbots with stable tab ids and home urls", () => {
  assert.deepEqual(CHATBOT_IDS, [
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
  ]);
  const expected: Record<(typeof CHATBOT_IDS)[number], { homeUrl: string; tabId: string }> = {
    claude: { homeUrl: "https://claude.ai/new", tabId: "polymind-claude" },
    chatgpt: { homeUrl: "https://chatgpt.com/", tabId: "polymind-chatgpt" },
    gemini: { homeUrl: "https://gemini.google.com/app", tabId: "polymind-gemini" },
    qwen: { homeUrl: "https://chat.qwen.ai/", tabId: "polymind-qwen" },
    zai: { homeUrl: "https://chat.z.ai/", tabId: "polymind-zai" },
    deepseek: { homeUrl: "https://chat.deepseek.com/", tabId: "polymind-deepseek" },
    kimi: { homeUrl: "https://www.kimi.com/", tabId: "polymind-kimi" },
    kimiai: { homeUrl: "https://www.kimi.ai/", tabId: "polymind-kimiai" },
    grok: { homeUrl: "https://grok.com/", tabId: "polymind-grok" },
    perplexity: { homeUrl: "https://www.perplexity.ai/", tabId: "polymind-perplexity" },
    mistral: { homeUrl: "https://chat.mistral.ai/", tabId: "polymind-mistral" },
    copilot: { homeUrl: "https://copilot.com/", tabId: "polymind-copilot" },
    aistudio: {
      homeUrl: "https://aistudio.google.com/prompts/new_chat",
      tabId: "polymind-aistudio",
    },
    suno: { homeUrl: "https://suno.com/chat", tabId: "polymind-suno" },
  };
  for (const id of CHATBOT_IDS) {
    assert.equal(CHATBOTS[id].id, id);
    assert.equal(CHATBOTS[id].tabId, expected[id].tabId);
    assert.equal(CHATBOTS[id].homeUrl, expected[id].homeUrl);
  }
});

test("Claude conversation URLs are distinguished from the new-chat URL", () => {
  assert.equal(isConversationUrl("claude", "https://claude.ai/chat/abc"), true);
  assert.equal(isConversationUrl("claude", "https://claude.ai/new"), false);
  assert.equal(isConversationUrl("claude", "https://claude.ai/chat/abc/"), true);
  assert.equal(isConversationUrl("claude", "https://claude.ai/chat/"), false);
});

test("ChatGPT and Gemini conversation URLs require an id", () => {
  assert.equal(isConversationUrl("chatgpt", "https://chatgpt.com/c/xyz"), true);
  assert.equal(isConversationUrl("chatgpt", "https://chatgpt.com/"), false);
  assert.equal(isConversationUrl("gemini", "https://gemini.google.com/app/xyz"), true);
  assert.equal(isConversationUrl("gemini", "https://gemini.google.com/app"), false);
});

test("Qwen excludes the unstable guest conversation URL", () => {
  assert.equal(isConversationUrl("qwen", "https://chat.qwen.ai/c/abc"), true);
  assert.equal(isConversationUrl("qwen", "https://chat.qwen.ai/c/abc/"), true);
  assert.equal(isConversationUrl("qwen", "https://chat.qwen.ai/c/guest"), false);
  assert.equal(isConversationUrl("qwen", "https://chat.qwen.ai/c/guest/"), false);
  assert.equal(isConversationUrl("qwen", "https://chat.qwen.ai/"), false);
  assert.equal(isConversationUrl("qwen", "https://evil.example/c/abc"), false);
});

test("Kimi AI uses /chat/<id> and excludes /chat/history", () => {
  assert.equal(isConversationUrl("kimiai", "https://www.kimi.ai/chat/abc"), true);
  assert.equal(isConversationUrl("kimiai", "https://www.kimi.ai/chat/abc/"), true);
  assert.equal(isConversationUrl("kimiai", "https://www.kimi.ai/chat/history"), false);
  assert.equal(isConversationUrl("kimiai", "https://www.kimi.ai/chat/history/"), false);
  assert.equal(isConversationUrl("kimiai", "https://www.kimi.ai/"), false);
  assert.equal(isConversationUrl("kimiai", "https://www.kimi.com/chat/abc"), false);
  assert.equal(isConversationUrl("kimi", "https://www.kimi.ai/chat/abc"), false);
  assert.equal(
    sameThread("kimiai", "https://www.kimi.ai/chat/abc?x=1#y", "https://www.kimi.ai/chat/abc/"),
    true,
  );
});

test("Z.ai, DeepSeek, Kimi, and Grok conversation URLs require their path ids", () => {
  assert.equal(isConversationUrl("zai", "https://chat.z.ai/c/abc"), true);
  assert.equal(isConversationUrl("zai", "https://chat.z.ai/"), false);
  assert.equal(isConversationUrl("deepseek", "https://chat.deepseek.com/a/chat/s/abc"), true);
  assert.equal(isConversationUrl("deepseek", "https://chat.deepseek.com/"), false);
  assert.equal(isConversationUrl("kimi", "https://www.kimi.com/chat/abc"), true);
  assert.equal(isConversationUrl("kimi", "https://www.kimi.com/"), false);
  assert.equal(isConversationUrl("kimi", "https://kimi.com/chat/abc"), false);
  assert.equal(isConversationUrl("grok", "https://grok.com/c/abc"), true);
  assert.equal(isConversationUrl("grok", "https://grok.com/"), false);
});

test("Perplexity excludes ephemeral new-session URLs", () => {
  assert.equal(isConversationUrl("perplexity", "https://www.perplexity.ai/search/abc"), true);
  assert.equal(isConversationUrl("perplexity", "https://www.perplexity.ai/search/abc/"), true);
  assert.equal(
    isConversationUrl("perplexity", "https://www.perplexity.ai/search/new/27c124f1-0829"),
    false,
  );
  assert.equal(isConversationUrl("perplexity", "https://www.perplexity.ai/search/new"), false);
  assert.equal(isConversationUrl("perplexity", "https://www.perplexity.ai/"), false);
});

test("Mistral and Copilot support their current and legacy conversation paths", () => {
  assert.equal(isConversationUrl("mistral", "https://chat.mistral.ai/chat/abc"), true);
  assert.equal(isConversationUrl("mistral", "https://chat.mistral.ai/work/abc"), true);
  assert.equal(isConversationUrl("mistral", "https://chat.mistral.ai/work"), false);
  assert.equal(isConversationUrl("mistral", "https://chat.mistral.ai/"), false);
  assert.equal(isConversationUrl("copilot", "https://copilot.com/chat/conversation/abc"), true);
  assert.equal(isConversationUrl("copilot", "https://copilot.com/chats/abc"), true);
  assert.equal(isConversationUrl("copilot", "https://copilot.com/chat"), false);
  assert.equal(isConversationUrl("copilot", "https://copilot.com/"), false);
  assert.equal(isConversationUrl("copilot", "https://copilot.microsoft.com/chats/abc"), false);
});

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

test("AI Studio conversation URLs accept prompt routes and exclude new-chat routes", () => {
  assert.equal(isConversationUrl("aistudio", "https://aistudio.google.com/prompts/abc"), true);
  assert.equal(isConversationUrl("aistudio", "https://aistudio.google.com/prompts/abc/"), true);
  assert.equal(isConversationUrl("aistudio", "https://aistudio.google.com/app/prompts/abc"), true);
  assert.equal(isConversationUrl("aistudio", "https://aistudio.google.com/u/0/prompts/abc"), true);
  assert.equal(isConversationUrl("aistudio", "https://aistudio.google.com/prompts/new_chat"), false);
  assert.equal(isConversationUrl("aistudio", "https://aistudio.google.com/prompts/new_chat/"), false);
  assert.equal(isConversationUrl("aistudio", "https://aistudio.google.com/app/prompts/new_chat"), false);
  assert.equal(isConversationUrl("aistudio", "https://aistudio.google.com/u/0/prompts/new_chat"), false);
  assert.equal(isConversationUrl("aistudio", "https://aistudio.google.com/prompts/"), false);
  assert.equal(isConversationUrl("aistudio", "https://aistudio.google.com/"), false);
  assert.equal(isConversationUrl("aistudio", "https://evil.example/prompts/abc"), false);
  assert.equal(
    sameThread(
      "aistudio",
      "https://aistudio.google.com/prompts/abc?model=gemini",
      "https://aistudio.google.com/prompts/abc#tail",
    ),
    true,
  );
});

test("sameThread ignores query and hash but rejects different ids and origins", () => {
  assert.equal(
    sameThread("claude", "https://claude.ai/chat/abc?x=1#y", "https://claude.ai/chat/abc"),
    true,
  );
  assert.equal(
    sameThread("chatgpt", "https://chatgpt.com/c/one?model=x", "https://chatgpt.com/c/one#tail"),
    true,
  );
  assert.equal(
    sameThread("deepseek", "https://chat.deepseek.com/a/chat/s/one?x=1", "https://chat.deepseek.com/a/chat/s/one"),
    true,
  );
  assert.equal(
    sameThread("gemini", "https://gemini.google.com/app/one", "https://gemini.google.com/app/two"),
    false,
  );
  assert.equal(
    sameThread("claude", "https://claude.ai/chat/abc", "https://evil.example/chat/abc"),
    false,
  );
  assert.equal(
    sameThread("claude", "https://claude.ai/new", "https://claude.ai/new"),
    false,
  );
});

test("threadIdentity is null for non-conversation or malformed URLs", () => {
  assert.equal(threadIdentity("claude", "https://claude.ai/new"), null);
  assert.equal(threadIdentity("claude", "not a url"), null);
  assert.equal(
    threadIdentity("gemini", "https://gemini.google.com/app/xyz?q=1"),
    "https://gemini.google.com/app/xyz",
  );
});
