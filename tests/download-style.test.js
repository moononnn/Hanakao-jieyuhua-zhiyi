import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDownloadStatusText,
  buildDownloadAggregateView,
  listDownloadStyles,
  normalizeDownloadStyle,
} from "../lib/download-status.js";

test("进度签样式：默认樱花保持原样", () => {
  assert.equal(buildDownloadStatusText({ status: "downloading", percent: 76 }), "✿✿✿✿✿✿❀❀ 76%");
  assert.equal(buildDownloadStatusText({ status: "stalled", percent: 76 }), "✿✿✿✿✿✿❀❀ 停住啦");
  assert.equal(buildDownloadStatusText({ status: "done" }), "✿✿✿✿✿✿✿ 下好咯");
});

test("进度签样式：圆点、纯文字", () => {
  assert.equal(buildDownloadStatusText({ status: "downloading", percent: 76 }, "dots"), "●●●●●●○○ 76%");
  assert.equal(buildDownloadStatusText({ status: "done" }, "dots"), "●●●●●●● 下好咯");
  assert.equal(buildDownloadStatusText({ status: "downloading", percent: 76 }, "plain"), "来咯，下载中 76%");
  assert.equal(buildDownloadStatusText({ status: "stalled", percent: 76 }, "plain"), "哦豁，下载停住啦 76%");
  assert.equal(buildDownloadStatusText({ status: "done" }, "plain"), "安逸，下载好啦");
});

test("进度签样式：月相、星星、音符", () => {
  assert.equal(buildDownloadStatusText({ status: "downloading", percent: 76 }, "moon"), "●●●●●●◐○ 76%");
  assert.equal(buildDownloadStatusText({ status: "stalled", percent: 76 }, "moon"), "●●●●●●◐○ 停住啦");
  assert.equal(buildDownloadStatusText({ status: "done" }, "moon"), "●●●●●●● 下好咯");
  assert.equal(buildDownloadStatusText({ status: "downloading", percent: 76 }, "stars"), "✦✦✦✦✦✧✧ 76%");
  assert.equal(buildDownloadStatusText({ status: "stalled", percent: 76 }, "stars"), "✦✦✦✦✦✧✧ 停住啦");
  assert.equal(buildDownloadStatusText({ status: "done" }, "stars"), "✦✦✦✦✦✦✦ 下好咯");
  assert.equal(buildDownloadStatusText({ status: "downloading", percent: 76 }, "notes"), "♪♪♪♪♪♪♩♩ 76%");
  assert.equal(buildDownloadStatusText({ status: "done" }, "notes"), "♪♪♪♪♪♪♪ 下好咯");
});

test("进度签样式：盲文点阵与花径", () => {
  assert.equal(buildDownloadStatusText({ status: "downloading", percent: 76 }, "braille"), "⣿⣿⣿⣿⣿⣦⣀ 76%");
  assert.equal(buildDownloadStatusText({ status: "stalled", percent: 76 }, "braille"), "⣿⣿⣿⣿⣿⣦⣀ 停住啦");
  assert.equal(buildDownloadStatusText({ status: "done" }, "braille"), "⣿⣿⣿⣿⣿⣿⣿ 下好咯");
  assert.equal(buildDownloadStatusText({ status: "downloading", percent: 12 }, "braille"), "⣦⣀⣀⣀⣀⣀⣀ 12%");
  assert.equal(buildDownloadStatusText({ status: "downloading", percent: 100 }, "braille"), "⣿⣿⣿⣿⣿⣿⣿ 100%");
  assert.equal(buildDownloadStatusText({ status: "downloading", percent: 76 }, "trail"), "━━━━━❀┄┄ 76%");
  assert.equal(buildDownloadStatusText({ status: "stalled", percent: 76 }, "trail"), "━━━━━❀┄┄ 停住啦");
  assert.equal(buildDownloadStatusText({ status: "done" }, "trail"), "━━━━━━❀ 下好咯");
  assert.equal(buildDownloadStatusText({ status: "downloading", percent: 0 }, "trail"), "❀┄┄┄┄┄┄┄ 0%");
  assert.equal(buildDownloadStatusText({ status: "downloading", percent: 100 }, "trail"), "━━━━━━━❀ 100%");
});

test("台阶：六级逐级升高，没走到的是小点，登顶用六级全亮", () => {
  assert.equal(buildDownloadStatusText({ status: "downloading", percent: 76 }, "stairs"), "▁▂▃▅·· 76%");
  assert.equal(buildDownloadStatusText({ status: "stalled", percent: 76 }, "stairs"), "▁▂▃▅·· 停住啦");
  assert.equal(buildDownloadStatusText({ status: "done" }, "stairs"), "▁▂▃▅▆▇ 下好咯");
  assert.equal(buildDownloadStatusText({ status: "downloading", percent: 0 }, "stairs"), "······ 0%");
  assert.equal(buildDownloadStatusText({ status: "downloading", percent: 100 }, "stairs"), "▁▂▃▅▆▇ 100%");
});

test("未知样式退回樱花，样式列表带三种状态小样", () => {
  assert.equal(normalizeDownloadStyle("nope"), "sakura");
  assert.equal(normalizeDownloadStyle(null), "sakura");
  assert.equal(normalizeDownloadStyle("plain"), "plain");
  assert.equal(normalizeDownloadStyle("braille"), "braille");
  assert.equal(normalizeDownloadStyle("trail"), "trail");
  assert.equal(normalizeDownloadStyle("stairs"), "stairs");
  const styles = listDownloadStyles();
  assert.equal(styles.length, 9);
  assert.equal(styles[0].id, "sakura");
  assert.equal(styles[0].isDefault, true);
  assert.deepEqual(styles.map((item) => item.id), ["sakura", "dots", "braille", "moon", "stars", "notes", "trail", "stairs", "plain"]);
  for (const gone of ["blocks", "hearts", "line", "ascii"]) {
    assert.equal(normalizeDownloadStyle(gone), "sakura");
  }
  for (const item of styles) {
    assert.ok(item.samples.downloading && item.samples.stalled && item.samples.done);
  }
});

test("汇总视图跟所选样式走", () => {
  const done = buildDownloadAggregateView([{ status: "done", sessionPath: "C:/a.jsonl", title: "a.bin" }], "plain");
  assert.equal(done.text, "安逸，下载好啦");
  const down = buildDownloadAggregateView([{ status: "downloading", percent: 76, sessionPath: "C:/a.jsonl", title: "a.bin" }], "dots");
  assert.equal(down.text, "●●●●●●○○ 76%");
});
