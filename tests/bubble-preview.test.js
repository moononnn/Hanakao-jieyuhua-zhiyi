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
