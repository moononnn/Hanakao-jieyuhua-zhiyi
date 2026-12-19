import test from "node:test";
import assert from "node:assert/strict";
import {
  BUBBLE_SKINS,
  BUBBLE_SURFACES,
  BUBBLE_GROUPS,
  normalizeBubbleConfig,
  bubbleConfigHasSkin,
  bubbleHostAttributes,
} from "../lib/bubble-skins.js";

test("气泡配置：空值 / 乱填都收成「原版」", () => {
  const cfg = normalizeBubbleConfig(null);
  for (const surface of BUBBLE_SURFACES) assert.deepEqual(cfg[surface.id], { me: "plain", ta: "plain" });
  const weird = normalizeBubbleConfig({ chat: { me: "不存在的皮肤", ta: 123 }, nope: { me: "art-mossdeer" } });
  assert.equal(weird.chat.me, "plain");
  assert.equal(weird.chat.ta, "plain");
  assert.equal(weird.casual.me, "plain");
});

test("气泡配置：认得的 id 保留，三处各自独立", () => {
  const cfg = normalizeBubbleConfig({ casual: { me: "art-mossdeer" }, code: { ta: "xinghe" } });
  assert.equal(cfg.casual.me, "art-mossdeer");
  assert.equal(cfg.casual.ta, "plain");
  assert.equal(cfg.chat.me, "plain");
  assert.equal(cfg.code.ta, "xinghe");
  assert.equal(bubbleConfigHasSkin(cfg), true);
  assert.equal(bubbleConfigHasSkin(normalizeBubbleConfig(null)), false);
});

test("宿主属性快照：原样不挂属性，其余六枚按位置给", () => {
  const attrs = bubbleHostAttributes({ casual: { me: "art-mossdeer", ta: "plain" }, code: { me: "plain", ta: "zhubei" } });
  assert.equal(attrs["data-zy-casual-me"], "art-mossdeer");
  assert.equal(attrs["data-zy-casual-ta"], "");
  assert.equal(attrs["data-zy-code-ta"], "zhubei");
  assert.equal(attrs["data-zy-chat-me"], "");
  assert.equal(Object.keys(attrs).length, 6);
});

test("皮肤清单来自茶话会且 id 不重复", () => {
  assert.ok(BUBBLE_SKINS.length >= 30);
  assert.equal(new Set(BUBBLE_SKINS.map((s) => s.id)).size, BUBBLE_SKINS.length);
  assert.ok(BUBBLE_SKINS.some((s) => s.id === "plain" && s.label === "原版"));
  assert.equal(BUBBLE_SKINS.filter((s) => s.id !== "plain").length, 32);
});

test("分组：每款皮肤都落进某组，插画小类在组定义里认得到", () => {
  const groupIds = new Set(BUBBLE_GROUPS.map((g) => g.id));
  const subIds = new Set(BUBBLE_GROUPS.flatMap((g) => (g.subs || []).map((s) => s.id)));
  for (const skin of BUBBLE_SKINS) {
    assert.ok(groupIds.has(skin.group), skin.id);
    if (skin.sub) assert.ok(subIds.has(skin.sub), skin.id);
  }
  assert.equal(BUBBLE_GROUPS.length, 3);
  assert.ok(BUBBLE_GROUPS.some((g) => g.id === "illustrated" && g.subs.length === 4));
});
