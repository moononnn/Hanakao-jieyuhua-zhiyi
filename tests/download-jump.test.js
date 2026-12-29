import test from "node:test";
import assert from "node:assert/strict";
import { pickDownloadJumpTarget, pageForSessionRow, describeJumpState } from "../lib/download-jump.js";

test("点下好咯跳最近完成的那段对话", () => {
  const target = pickDownloadJumpTarget([
    { status: "done", sessionPath: "C:/a.jsonl", title: "a.bin", updatedAt: 100 },
    { status: "done", sessionPath: "C:/b.jsonl", title: "b.bin", updatedAt: 300 },
    { status: "stalled", sessionPath: "C:/c.jsonl", title: "c.bin", updatedAt: 999 },
  ]);
  assert.deepEqual(target, { sessionPath: "C:/b.jsonl", title: "b.bin" });
});

test("没有完成的下载就没有跳转目标", () => {
  assert.equal(pickDownloadJumpTarget([]), null);
  assert.equal(pickDownloadJumpTarget([{ status: "downloading", sessionPath: "C:/a.jsonl", updatedAt: 5 }]), null);
  assert.equal(pickDownloadJumpTarget([{ status: "done", sessionPath: "" }]), null);
});

test("Code 会话跳 Code 页，其余回聊天页", () => {
  assert.equal(pageForSessionRow({ namespace: "code" }), "page-code");
  assert.equal(pageForSessionRow({ namespace: "home" }), "page-chat");
  assert.equal(pageForSessionRow({ kind: "code" }), "page-code");
  assert.equal(pageForSessionRow(null), "page-chat");
});

test("跳转补丁的状态文案分清提个醒通道和自装补丁", () => {
  assert.match(describeJumpState({ ok: true, mode: "tigexing" }), /提个醒/);
  assert.equal(describeJumpState({ ok: true, mode: "self" }), "已就绪");
  assert.match(describeJumpState({ ok: false, bundlesReady: true }), /差知意/);
  assert.match(describeJumpState({ ok: false, unsupported: true }), /认不出/);
  assert.equal(describeJumpState({ ok: false }), "还没装");
});
