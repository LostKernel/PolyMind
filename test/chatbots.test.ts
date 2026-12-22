import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHATBOT_IDS,
  CHATBOTS,
  isConversationUrl,
  sameThread,
  threadIdentity,
} from "../src/chatbots.js";

test("registry lists all three chatbots with stable tab ids and home urls", () => {
  assert.deepEqual(CHATBOT_IDS, ["claude", "chatgpt", "gemini"]);
  assert.equal(CHATBOTS.claude.tabId, "polymind-claude");
  assert.equal(CHATBOTS.claude.homeUrl, "https://claude.ai/new");
  assert.equal(CHATBOTS.chatgpt.tabId, "polymind-chatgpt");
  assert.equal(CHATBOTS.chatgpt.homeUrl, "https://chatgpt.com/");
  assert.equal(CHATBOTS.gemini.tabId, "polymind-gemini");
  assert.equal(CHATBOTS.gemini.homeUrl, "https://gemini.google.com/app");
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
