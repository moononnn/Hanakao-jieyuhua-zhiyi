// 界面一致性守门测试：拦住新页面把一个 App 写成大杂烩。
//
// 这些断言不是在保护某一个功能，而是在保护「同一个意思只有一种写法」。
// 配套阅读 docs/DESIGN-SYSTEM.md；改这里之前先确认规范也跟着改了。
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (name) => readFile(new URL(`../ui/${name}`, import.meta.url), "utf8");

const [panel, permissionPanel] = await Promise.all([read("panel.html"), read("permission-panel.html")]);

test("布尔开关不用勾选框：多选勾选只出现在列表里，由 JS 生成", () => {
  // 2026-11-27 修：总览那格原来是原生 checkbox，和概览页的拨杆两副面孔。
  assert.doesNotMatch(panel, /type="checkbox"/, "panel.html 里出现了勾选框，布尔开关请用 .zy-tg 拨杆");
});

test("每颗拨杆都带 role=switch 和 aria-checked，读屏和键盘能用", () => {
  const tags = [...panel.matchAll(/<button[^>]*class="zy-tg[^"]*"[^>]*>/g)].map((m) => m[0]);
  assert.ok(tags.length >= 7, `拨杆数量少于预期（${tags.length}），检查是不是换了别名控件`);
  for (const tag of tags) {
    assert.match(tag, /role="switch"/, `拨杆缺 role=switch：${tag}`);
    assert.match(tag, /aria-checked="/, `拨杆缺 aria-checked：${tag}`);
  }
});

test("点击翻转的拨杆，保存时不能把自己当前状态当新值", async () => {
  // 2026-11-28 修：总览那颗拨杆从 checkbox 换成 button 后，点它不会自己翻，
  // 旧代码仍按 checkbox 的写法读自身状态当新值，结果每次都把旧值存回去，看着像点不动。
  const script = await readFile(new URL("../ui/assets/panel.js", import.meta.url), "utf8");
  const start = script.indexOf("async function saveSummary()");
  const end = script.indexOf("summaryEnabled?.addEventListener", start);
  assert.ok(start >= 0 && end > start, "找不到 saveSummary 的保存段，断言需要同步修改");
  const body = script.slice(start, end);
  assert.doesNotMatch(body, /const enabled = summaryEnabled\.classList\.contains\('on'\)/,
    "button 拨杆不会自己翻转，保存时必须从反面或外部值取新状态");
});

test("概览拨杆开启时跟知意主色一致，不再写死浅薄荷绿", async () => {
  const css = await readFile(new URL("../ui/assets/panel-layout.css", import.meta.url), "utf8");
  assert.match(css, /\.zy-tg\.on\s*\{[^}]*var\(--mint-deep\)/);
  assert.doesNotMatch(css, /#7cbb9f|#74b195|#6aa98d/i);
});

test("每个设置视图都有 view-head 和内容块骨架", () => {
  // market / handbook 是嵌进来的完整页面，自带页面头，不套这层壳。
  // overview 是概览型视图，内容块用 zy-ov-card 而不是 settings-section。
  const embedded = new Set(["market", "handbook"]);
  const overviewLike = new Set(["overview"]);
  const views = [...panel.matchAll(/<section class="view[^"]*" id="view-([a-z-]+)"/g)].map((m) => m[1]);
  assert.ok(views.length >= 10, `视图数量异常（${views.length}）`);
  for (const view of views) {
    if (embedded.has(view)) continue;
    const start = panel.indexOf(`id="view-${view}"`);
    const next = panel.indexOf('<section class="view', start + 1);
    const body = panel.slice(start, next === -1 ? undefined : next);
    assert.match(body, /class="view-head/, `视图 ${view} 缺 view-head`);
    if (overviewLike.has(view)) {
      assert.match(body, /class="zy-ov-card"/, `概览视图 ${view} 缺 zy-ov-card`);
      continue;
    }
    assert.match(body, /class="settings-section"/, `视图 ${view} 缺 settings-section`);
    assert.match(body, /class="section-heading"/, `视图 ${view} 缺 section-heading`);
  }
});

test("左栏导航项与视图一一对应，两边改动必须同时发生", () => {
  const navViews = new Set([...permissionPanel.matchAll(/data-view="([a-z-]+)"/g)].map((m) => m[1]));
  const pageViews = new Set([...panel.matchAll(/<section class="view[^"]*" id="view-([a-z-]+)"/g)].map((m) => m[1]));
  const missingView = [...navViews].filter((view) => !pageViews.has(view));
  const missingNav = [...pageViews].filter((view) => !navViews.has(view));
  assert.deepEqual(missingView, [], `导航里有、页面里没有：${missingView.join(", ")}`);
  assert.deepEqual(missingNav, [], `页面里有、导航里没有：${missingNav.join(", ")}`);
});