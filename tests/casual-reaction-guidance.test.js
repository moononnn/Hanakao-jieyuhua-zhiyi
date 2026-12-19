import test from "node:test";
import assert from "node:assert/strict";
import { buildReactionGuidance, injectCasualReactionGuidance, payloadHasCasualTools, REACTION_GUIDANCE_MARK } from "../lib/casual-reaction-guidance.js";

test("贴表情引导：只对带闲聊工具的请求注入，挂到最后一条用户消息，system 与前缀不动", () => {
  const casual = {
    model: "m",
    system: "你是小花",
    messages: [{ role: "system", content: "你是小花" }, { role: "user", content: "在吗" }],
    tools: [{ type: "function", function: { name: "chat_say" } }, { type: "function", function: { name: "chat_react" } }],
  };
  assert.equal(payloadHasCasualTools(casual), true);
  const once = injectCasualReactionGuidance(casual, "oc");
  assert.equal(once.system, casual.system);
  assert.equal(once.messages[0], casual.messages[0]);
  assert.ok(once.messages[1].content.includes("在吗"));
  assert.ok(once.messages[1].content.includes(REACTION_GUIDANCE_MARK));
  assert.ok(once.messages[1].content.includes("小圆子"));
  assert.ok(once.messages[1].content.includes("🫂贴贴"));
  const twice = injectCasualReactionGuidance(once, "oc");
  assert.equal(twice.messages[1].content.split(REACTION_GUIDANCE_MARK).length, 2);
  // 原对象不被原地改
  assert.equal(casual.messages[1].content, "在吗");
});

test("贴表情引导：普通 Code 请求不碰", () => {
  const code = { model: "m", system: "你是小花", messages: [{ role: "user", content: "改代码" }], tools: [{ name: "read" }, { name: "edit" }] };
  assert.equal(payloadHasCasualTools(code), false);
  const out = injectCasualReactionGuidance(code, "teacup");
  assert.equal(out, code);
});

test("贴表情引导：最后一条是工具结果时补一条用户消息在末尾；主题文案随设置换", () => {
  const body = {
    messages: [{ role: "system", content: "s" }, { role: "user", content: "hi" }, { role: "assistant", content: "" }, { role: "tool", content: "ok" }],
    tools: [{ name: "chat_react" }, { name: "chat_say" }],
  };
  const out = injectCasualReactionGuidance(body, "teacup");
  assert.equal(out.messages.length, 5);
  assert.equal(out.messages[4].role, "user");
  assert.ok(out.messages[4].content.includes("茶杯"));
  assert.ok(out.messages[4].content.includes("☕咖啡"));
  assert.equal(out.messages[3].content, "ok");
});

test("贴表情引导：Anthropic 风格 content 数组追加文本块", () => {
  const body = {
    system: [{ type: "text", text: "规则" }],
    messages: [{ role: "user", content: [{ type: "text", text: "在吗" }] }],
    tools: [{ name: "chat_react" }],
  };
  const out = injectCasualReactionGuidance(body, "oc");
  assert.equal(out.messages[0].content.length, 2);
  assert.ok(out.messages[0].content[1].text.includes(REACTION_GUIDANCE_MARK));
  assert.ok(buildReactionGuidance("oc").includes("小圆子"));
});
