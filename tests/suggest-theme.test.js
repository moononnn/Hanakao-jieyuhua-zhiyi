import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { derivePanelPalette, parseThemeColor } from "../ui/assets/suggest-theme.js";

const appRoot = new URL("../", import.meta.url);

test("解析宿主主题颜色：hex / 8 位 hex / rgba 都认", () => {
  assert.deepEqual(parseThemeColor("#F8F4ED"), { r: 248, g: 244, b: 237, a: 1 });
  assert.deepEqual(parseThemeColor("#4B3A2814"), { r: 75, g: 58, b: 40, a: 0x14 / 255 });
  assert.deepEqual(parseThemeColor("rgba(83, 125, 150, 0.08)"), { r: 83, g: 125, b: 150, a: 0.08 });
  assert.equal(parseThemeColor(""), null);
});

test("浅色主题整套面板颜色跟着宿主主题走", () => {
  const palette = derivePanelPalette({
    bg: "#F8F4ED",
    card: "#FCFAF5",
    accent: "#537D96",
    accentHover: "#456A80",
    text: "#3B3D3F",
    muted: "#6B6F73",
    border: "rgba(122, 96, 88, 0.18)",
    coral: "#EC8F8D",
    shadow: "rgba(59, 61, 63, 0.09)",
  });
  assert.equal(palette["--primary"], "rgb(83, 125, 150)");
  assert.equal(palette["--primary-deep"], "rgb(69, 106, 128)");
  assert.equal(palette["--primary-ink"], "rgb(255, 255, 255)");
  assert.equal(palette["--card"], "rgb(252, 250, 245)");
  assert.equal(palette["--ink"], "rgb(59, 61, 63)");
  assert.equal(palette["--line"], "rgb(225, 217, 210)");
  assert.equal(palette["--pink"], "rgb(236, 143, 141)");
  assert.match(palette["--panel-shadow"], /^0 1px 2px rgba\(/);
  assert.equal(palette["--primary-soft"], "rgb(228, 230, 227)");
});

test("浅色主题主色不够深时，压暗到白字读得清", () => {
  const palette = derivePanelPalette({
    bg: "#F5F8F3",
    card: "#F9FBF7",
    accent: "#5BA88C",
    accentHover: "#4D9179",
    text: "#2E3832",
    muted: "#5E6B63",
    border: "rgba(91, 168, 140, 0.22)",
    coral: "#D4887A",
    shadow: "rgba(46, 56, 50, 0.09)",
  });
  assert.equal(palette["--primary"], "rgb(91, 168, 140)");
  assert.equal(palette["--primary-deep"], "rgb(69, 129, 108)");
  assert.equal(palette["--primary-ink"], "rgb(255, 255, 255)");
});

test("深色主题实心按钮上的字翻成深墨，阴影收掉", () => {
  const palette = derivePanelPalette({
    bg: "#383E43",
    card: "#41484E",
    accent: "#93BCD8",
    accentHover: "#A6C8DF",
    text: "#EBEEF0",
    muted: "#C5CACE",
    border: "rgba(225, 234, 240, 0.18)",
    coral: "#EAB2A0",
    shadow: "rgba(0, 0, 0, 0.36)",
  });
  assert.equal(palette["--primary"], "rgb(147, 188, 216)");
  assert.equal(palette["--primary-deep"], "rgb(166, 200, 223)");
  assert.equal(palette["--primary-ink"], "rgb(56, 62, 67)");
  assert.equal(palette["--panel-shadow"], "none");
  assert.equal(palette["--ink"], "rgb(235, 238, 240)");
});

test("宿主主题变量还没到时不出面板色板，保住 CSS 兜底", () => {
  assert.equal(derivePanelPalette({ bg: "#F8F1DF", accent: "" }), null);
  assert.equal(derivePanelPalette({}), null);
});

test("输入框面板接上主题换算，兜底不再压住宿主 --bg", async () => {
  const script = await readFile(new URL("ui/assets/suggest-panel.js", appRoot), "utf8");
  const themeScript = await readFile(new URL("ui/assets/suggest-theme.js", appRoot), "utf8");
  const css = await readFile(new URL("ui/assets/suggest-panel.css", appRoot), "utf8");
  assert.match(script, /from '\.\/suggest-theme\.js'/);
  assert.match(script, /followPanelPalette\(\)/);
  // SDK 的 <style data-hana-theme-style> 和在 link 的换主题更新有先后，必须观察 head 重新取色
  assert.match(themeScript, /MutationObserver/);
  assert.match(themeScript, /document\.head/);
  assert.match(themeScript, /hana\.theme\?\.subscribe/);
  // 兜底色板用 :where 把特异性降到 0，宿主主题的 :root 变量才压得住
  assert.match(css, /:where\(:root\)/);
  assert.match(css, /:where\(html\[data-appearance="dark"\]\)/);
  assert.doesNotMatch(css, /^:root,\s*\.panel\s*\{/m);
  // 面板自己的阴影变量改名，别跟宿主同名的 --shadow（颜色值）撞
  assert.doesNotMatch(css, /box-shadow:\s*var\(--shadow\)/);
  assert.match(css, /--panel-shadow:/);
});
