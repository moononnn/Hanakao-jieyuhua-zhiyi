// 右键贴表情的预览：设置页摊开茶话会那套图，鼠标停上去浮出一张大图。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, "..");
const panel = fs.readFileSync(path.join(appRoot, "ui/panel.html"), "utf8");
const picker = fs.readFileSync(path.join(appRoot, "ui/assets/bubble-panel.js"), "utf8");
const pickerCss = fs.readFileSync(path.join(appRoot, "ui/assets/bubble-panel.css"), "utf8");
const renderer = fs.readFileSync(path.join(appRoot, "assets/renderer/zhiyi-bubbles.js"), "utf8");

function table(src, name) {
  const m = src.match(new RegExp(`${name} = (\\[\\[.*?\\]\\]);`));
  assert.ok(m, `找不到 ${name}`);
  return new Function(`return ${m[1]}`)();
}

test("右键贴表情的预览：设置页有小图容器，脚本把两组图摊开", () => {
  assert.ok(panel.includes('id="reaction-preview"'));
  assert.ok(picker.includes("view.querySelector('#reaction-preview')"));
  assert.ok(picker.includes("grid.className = 'reaction-preview-grid'"));
});

test("右键贴表情的预览：投喂与情绪图的顺序、名字跟渲染层那份一致", () => {
  assert.deepEqual(table(picker, "REACTION_FOOD"), table(renderer, "FOOD"));
  assert.deepEqual(table(picker, "REACTION_MOODS"), table(renderer, "MOODS"));
});

test("右键贴表情的预览：素材只在 ui/assets/reactions，四十四张都在", () => {
  const dir = path.join(appRoot, "ui/assets/reactions");
  assert.equal(fs.existsSync(path.join(appRoot, "assets/reactions")), false);
  const food = table(picker, "REACTION_FOOD");
  const moods = table(picker, "REACTION_MOODS");
  assert.equal(food.length, 8);
  assert.equal(moods.length, 18);
  for (const [name, items] of [["food", food], ["teacup", moods], ["oc", moods]]) {
    for (const [slug] of items) {
      assert.ok(fs.existsSync(path.join(dir, name, `${slug}.png`)), `${name}/${slug}.png`);
    }
  }
});

test("右键贴表情的预览：大图浮层挂 body、fixed 定位、滚轮一动就收起", () => {
  assert.ok(picker.includes("document.body.appendChild(reactionHover)"));
  assert.ok(picker.includes("reactionHover.className = 'reaction-hover-preview'"));
  assert.ok(picker.includes("window.addEventListener('scroll', hideReactionHover, true)"));
  assert.match(pickerCss, /\.reaction-hover-preview \{[^}]*position: fixed;/s);
  assert.ok(pickerCss.includes(".reaction-hover-preview[hidden] { display: none; }"));
});
