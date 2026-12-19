import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, '..');
const css = fs.readFileSync(path.join(appRoot, 'ui/assets/bubble-preview.css'), 'utf8');
const panel = fs.readFileSync(path.join(appRoot, 'ui/panel.html'), 'utf8');
const picker = fs.readFileSync(path.join(appRoot, 'ui/assets/bubble-panel.js'), 'utf8');

test('预览样式：素材走同目录的 bubble-art/，不带 /api 绝对地址', () => {
  assert.ok(css.includes('url("bubble-art/illustrated-bubbles/'));
  assert.ok(css.includes('url("bubble-art/light-bubbles/'));
  assert.ok(!/url\("\/(?:api|assets)/.test(css));
  assert.ok(!/url\("(?:illustrated|light)-bubbles\//.test(css));
});

test('预览样式：几类皮肤都有样张规则', () => {
  for (const id of ['art-mossdeer', 'art-paperduck', 'xinghe', 'zhubei', 'rainbow', 'ill-croc', 'ill-fox', 'ill-berry', 'ill-whale']) {
    assert.ok(css.includes(`[data-me-skin="${id}"]`), id);
  }
  assert.ok(css.includes('.skin-sample-bubble[data-me-skin="art-mossdeer"]'));
  assert.ok(css.includes('.skin-sample-bubble:is([data-me-skin="ill-croc"]'));
});

test('设置页用样张网格，不再用原来的下拉', () => {
  assert.ok(panel.includes('./assets/bubble-preview.css'));
  assert.ok(panel.includes('class="skin-grid"'));
  assert.ok(!panel.includes('class="bubble-pick"'));
  assert.ok(picker.includes('skin-sample-bubble'));
  assert.ok(picker.includes('taSkin') && picker.includes('meSkin'));
});

test('气泡网格：每个分类第一格固定「原版」，点一下就不换气泡', () => {
  assert.ok(picker.includes("const original = findSkin('plain')"));
  assert.ok(picker.includes('const gridSkins = original ? [original, ...shown] : shown;'));
});

test('渲染层 CSS：不用 inset 简写，九宫格壳的 ::before 带显式 border-width', () => {
  const host = fs.readFileSync(path.join(appRoot, 'assets/bubbles-host.css'), 'utf8');
  for (const text of [css, host]) {
    assert.ok(!/^[ \t]*inset:/m.test(text));
  }
  assert.ok(host.includes('border-style: solid !important; border-width: 24px !important;'));
  assert.ok(host.includes('top: 0 !important;'));
});

test('渲染层 CSS：插画四款的 :is(...) 并列选择器没被重复插目标选择器', () => {
  const host = fs.readFileSync(path.join(appRoot, 'assets/bubbles-host.css'), 'utf8');
  // 正确：:is(html[data-zy-casual-me="ill-croc"], …) [data-chat-surface-pane="casual"] …
  assert.ok(host.includes(':is(html[data-zy-casual-me="ill-croc"], html[data-zy-casual-me="ill-fox"], html[data-zy-casual-me="ill-berry"], html[data-zy-casual-me="ill-whale"]) [data-chat-surface-pane="casual"] [data-bubble] > [class*="_bubbleUser_"]:not([data-zy-host-never])'));
  // 坏写法：:is( 里第一项属性后面直接跟了一段目标选择器再接逗号
  assert.equal(/:is\(html\[data-zy-[a-z]+-(?:me|ta)="[^"]+"\] \[[^\n]*, html\[/.test(host), false);
});

test('渲染层 CSS：me / ta 目标选择器特异性配平，me 覆盖规则压得住 :is(me, ta) 分组', () => {
  const host = fs.readFileSync(path.join(appRoot, 'assets/bubbles-host.css'), 'utf8');
  assert.ok(host.includes('[class*="_bubbleUser_"]:not([data-zy-host-never])'));
  assert.ok(host.includes('[data-user-bubble]:not([data-zy-host-never])'));
  // ta 侧原来那枚排除自身气泡的 :not 还在（正是它把 ta 分支的特异性抬高了一格）
  assert.ok(host.includes('[class*="_bubble_"]:not([class*="_bubbleUser_"])'));
});

test('渲染层 CSS：@property 不再被塞 !important，珠贝细粉五组与星芒可用', () => {
  const host = fs.readFileSync(path.join(appRoot, 'assets/bubbles-host.css'), 'utf8');
  assert.equal(/syntax: "<number>"[^;]*!important/.test(host), false, '@property 描述符不能带 !important，否则动画插值失效');
  for (const v of ['--zhubei-p1', '--zhubei-p2', '--zhubei-p3', '--zhubei-p4', '--zhubei-p5', '--zhubei-g1', '--zhubei-g2']) {
    assert.ok(host.includes(`@property ${v} { syntax: "<number>"; inherits: false;`), `缺注册 ${v}`);
  }
  assert.ok(host.includes('@keyframes zhubei-dust-a'));
  assert.ok(host.includes('@keyframes zhubei-star-a'));
  assert.ok(host.includes('@keyframes zhubei-star-b'));
  assert.ok(host.includes('.zb-glint'));
  assert.equal(host.includes('zhubei-glitter.webp'), false, '宿主样式不再引用循环闪粉图');
  assert.ok(host.includes('rgba(255, 186, 222, var(--zhubei-p4))'), '逐点配色应保留在宿主样式里');
  assert.ok(css.includes('@property --zhubei-p1'), '设置页预览样式也要注册珠贝细粉变量');
});
