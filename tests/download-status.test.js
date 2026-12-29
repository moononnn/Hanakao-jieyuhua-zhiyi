import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  DOWNLOAD_BAR_SLOTS,
  DOWNLOAD_INPUT_STATUS_ID,
  buildDownloadAggregateView,
  buildDownloadStatusText,
  buildDownloadTooltip,
  downloadFlowerBar,
  formatDownloadEta,
  formatDownloadSpeed,
} from "../lib/download-status.js";
import {
  createDownloadWatcher,
  looksLikeDownloadCommand,
  parseDownloadProgress,
} from "../lib/download-watch.js";

test("八朵樱：每朵 12.5%，99.9% 也只开七朵（输入栏只剩 ~128px，十朵放不下）", () => {
  assert.equal(DOWNLOAD_BAR_SLOTS, 8);
  assert.equal(downloadFlowerBar(0), "❀❀❀❀❀❀❀❀");
  assert.equal(downloadFlowerBar(12.4), "❀❀❀❀❀❀❀❀");
  assert.equal(downloadFlowerBar(12.5), "✿❀❀❀❀❀❀❀");
  assert.equal(downloadFlowerBar(76.4), "✿✿✿✿✿✿❀❀");
  assert.equal(downloadFlowerBar(99.9), "✿✿✿✿✿✿✿❀");
  assert.equal(downloadFlowerBar(100), "✿✿✿✿✿✿✿✿");
  assert.equal(downloadFlowerBar("oops"), "❀❀❀❀❀❀❀❀");
});

test("剩余时间和速度的折算", () => {
  assert.equal(formatDownloadEta(45), "45 秒");
  assert.equal(formatDownloadEta(1523), "25 分");
  assert.equal(formatDownloadEta(3599), "1 小时");
  assert.equal(formatDownloadEta(3900), "1 小时 5 分");
  assert.equal(formatDownloadEta(-1), "");
  assert.equal(formatDownloadEta(0), "");
  assert.equal(formatDownloadSpeed(716727), "700 KB/s");
  assert.equal(formatDownloadSpeed(7073247), "6.7 MB/s");
  assert.equal(formatDownloadSpeed(0), "");
});

test("一行字按状态换尾巴：下载中只有八朵加百分比，剩时间进悬停提示", () => {
  const downloading = { title: "Qwen3.5-9B", status: "downloading", percent: 76, speed: 716727, eta: 1523 };
  assert.equal(buildDownloadStatusText(downloading), "✿✿✿✿✿✿❀❀ 76%");
  assert.equal(buildDownloadTooltip(downloading), "正在下载：Qwen3.5-9B · 700 KB/s · 剩 25 分");

  const noEta = { status: "downloading", percent: 76, eta: -1 };
  assert.equal(buildDownloadStatusText(noEta), "✿✿✿✿✿✿❀❀ 76%");
  assert.equal(buildDownloadTooltip(noEta), "正在下载：下载");

  const stalled = { title: "Qwen3.5-9B", status: "stalled", percent: 76 };
  assert.equal(buildDownloadStatusText(stalled), "✿✿✿✿✿✿❀❀ 停住啦");
  assert.equal(buildDownloadTooltip(stalled), "下载停住啦：Qwen3.5-9B");

  const done = { title: "Qwen3.5-9B", status: "done", percent: 100 };
  assert.equal(buildDownloadStatusText(done), "✿✿✿✿✿✿✿ 下好咯");
  assert.equal(buildDownloadTooltip(done), "下载完成：Qwen3.5-9B");

  // 75.999… 不取小数会显示成 75%
  assert.equal(buildDownloadStatusText({ status: "downloading", percent: 75.999 }), "✿✿✿✿✿✿❀❀ 75%");
});

test("认得出哪些命令算下载", () => {
  assert.ok(looksLikeDownloadCommand("curl.exe -L -o model.gguf https://example.com/model.gguf"));
  assert.ok(looksLikeDownloadCommand("wget https://example.com/a.tar.gz"));
  assert.ok(looksLikeDownloadCommand("hf download Qwen/Qwen3-8B --local-dir models/qwen"));
  assert.ok(looksLikeDownloadCommand("huggingface-cli download org/repo --local-dir d"));
  assert.ok(looksLikeDownloadCommand("git clone https://github.com/foo/bar.git"));
  assert.ok(looksLikeDownloadCommand("pip install torch"));
  assert.ok(looksLikeDownloadCommand("yt-dlp https://www.youtube.com/watch?v=xxx"));
  assert.ok(looksLikeDownloadCommand("aria2c -x 8 https://example.com/x.iso"));
  assert.equal(looksLikeDownloadCommand("git status"), false);
  assert.equal(looksLikeDownloadCommand("echo hello"), false);
  assert.equal(looksLikeDownloadCommand(""), false);
});

test("从各家下载输出里认百分比、速度和剩余时间", () => {
  const curlHash = "\r 12.5%######## 34.0M  7.5M  1.2M/s 00:00 12:30 00:30 1.2M/s";
  assert.deepEqual(pick(parseDownloadProgress(curlHash), ["percent"]), { percent: 12.5 });

  const wget = "\r 45% [=========>            ] 45.0M  1.20MB/s    eta 45s";
  const w = parseDownloadProgress(wget);
  assert.equal(w.percent, 45);
  assert.equal(Math.round(w.speed), Math.round(1.2 * 1024 * 1024));

  const tqdm = "Downloading model.safetensors:  76%|██████▌   | 1.9G/2.5G [00:10<00:20, 1.2GB/s]";
  const t = parseDownloadProgress(tqdm);
  assert.equal(t.percent, 76);
  assert.equal(Math.round(t.speed), Math.round(1.2 * 1024 ** 3));

  const ytdlp = "[download]  23.5% of  100.00MiB at  6.66MiB/s ETA 00:01:10";
  const y = parseDownloadProgress(ytdlp);
  assert.equal(y.percent, 23.5);
  assert.equal(y.eta, 70);

  const aria = "[#a1b2 45MiB/100MiB(45%) CN:1 DL:1.2MiB]";
  const a = parseDownloadProgress(aria);
  assert.equal(a.percent, 45);
  assert.equal(Math.round(a.speed), Math.round(1.2 * 1024 * 1024));

  const git = "Receiving objects:  45% (450/1000), 1.20 MiB | 300 KiB/s";
  assert.equal(parseDownloadProgress(git).percent, 45);

  // curl 默认进度表：没有 % 号，十二列
  const curlMeter = "  % Total    % Received % Xferd  Average Speed   Time    Time     Time  Current\n                                 Dload  Upload   Total   Spent    Left  Speed\n\r 45  100M   45  45.0M    0     0  1024k      0  00:45  00:45 --:-- 1024k";
  const c = parseDownloadProgress(curlMeter);
  assert.equal(c.percent, 45);
  assert.ok(c.speed > 0);
  assert.equal(c.eta, -1);

  assert.equal(parseDownloadProgress("something totally unrelated\nok"), null);
  assert.equal(parseDownloadProgress(""), null);
  assert.equal(parseDownloadProgress(null), null);
});

function pick(value, keys) {
  const out = {};
  for (const key of keys) out[key] = value?.[key];
  return out;
}

function ev(type, extra = {}) {
  return { type, ...extra };
}

test("状态机：start 不亮，看到进度才亮，只盖那一段对话", () => {
  const watcher = createDownloadWatcher({ now: () => 1000 });
  const pathA = "C:/sessions/a.jsonl";
  const pathB = "C:/sessions/b.jsonl";
  const start = ev("tool_execution_start", {
    toolCallId: "t1", toolName: "exec_command", args: { cmd: "curl.exe -L -o x.bin https://example.com/x.bin" },
  });
  assert.equal(watcher.noteEvent(start, pathA), false, "刚开跑还不知道百分比，先不冒头");
  assert.equal(watcher.viewFor(pathA), null);

  const update = ev("tool_execution_update", {
    toolCallId: "t1", toolName: "exec_command", partialResult: { content: [{ type: "text", text: "  50% [====>   ] 5M 1.0MB/s" }] },
  });
  assert.equal(watcher.noteEvent(update, pathA), true);
  assert.equal(watcher.viewFor(pathA).text, "✿✿✿✿❀❀❀❀ 50%");
  assert.equal(watcher.viewFor(pathB), null, "别的对话不受影响");

  // 同一整数百分比里的抖动不算变化
  const same = ev("tool_execution_update", {
    toolCallId: "t1", partialResult: { content: [{ type: "text", text: " 50.4% [====>   ] 5M 1.0MB/s" }] },
  });
  assert.equal(watcher.noteEvent(same, pathA), false);

  const done = ev("tool_execution_end", { toolCallId: "t1", toolName: "exec_command", isError: false, result: { content: [{ type: "text", text: "100%" }] } });
  assert.equal(watcher.noteEvent(done, pathA), true);
  assert.equal(watcher.viewFor(pathA).text, "✿✿✿✿✿✿✿ 下好咯");

  // 点一下收走
  watcher.dismiss(pathA);
  assert.equal(watcher.viewFor(pathA), null);
});

test("update 里没露过脸、结尾也认不出百分比：不冒头；结尾带 100% 才算下完", () => {
  const watcher = createDownloadWatcher();
  const pathA = "C:/sessions/small-a.jsonl";
  watcher.noteEvent(ev("tool_execution_start", { toolCallId: "t2a", toolName: "exec_command", args: { cmd: "curl -O https://example.com/tiny.zip" } }), pathA);
  // 这种输出既没有 % 号也不是 curl 十二列进度表，认不出 → 不冒头
  assert.equal(watcher.noteEvent(ev("tool_execution_end", {
    toolCallId: "t2a", isError: false,
    result: { content: [{ type: "text", text: "  % Total    % Received % Xferd\n100  10k  100 10k" }] },
  }), pathA), false);
  assert.equal(watcher.viewFor(pathA), null);

  const pathB = "C:/sessions/small-b.jsonl";
  watcher.noteEvent(ev("tool_execution_start", { toolCallId: "t2b", toolName: "exec_command", args: { cmd: "wget https://example.com/tiny.zip" } }), pathB);
  assert.equal(watcher.noteEvent(ev("tool_execution_end", {
    toolCallId: "t2b", isError: false,
    result: { content: [{ type: "text", text: "100% [=====>] 10k 1.0MB/s" }] },
  }), pathB), true);
  assert.equal(watcher.viewFor(pathB).text, "✿✿✿✿✿✿✿ 下好咯");
});

test("调 API 的 curl 没有百分比：不亮也不留痕", () => {
  const watcher = createDownloadWatcher();
  const path = "C:/sessions/api.jsonl";
  watcher.noteEvent(ev("tool_execution_start", { toolCallId: "t3", toolName: "exec_command", args: { cmd: "curl -s https://api.github.com/repos/foo/bar" } }), path);
  const update = ev("tool_execution_update", { toolCallId: "t3", partialResult: { content: [{ type: "text", text: '{"full_name":"foo/bar"}' }] } });
  assert.equal(watcher.noteEvent(update, path), false);
  const done = ev("tool_execution_end", { toolCallId: "t3", isError: false, result: { content: [{ type: "text", text: '{"full_name":"foo/bar"}' }] } });
  assert.equal(watcher.noteEvent(done, path), false);
  assert.equal(watcher.viewFor(path), null);
});

test("下失败了：已经亮过的进度签直接收回去", () => {
  const watcher = createDownloadWatcher();
  const path = "C:/sessions/fail.jsonl";
  watcher.noteEvent(ev("tool_execution_start", { toolCallId: "t4", toolName: "exec_command", args: { cmd: "wget https://example.com/a.io" } }), path);
  watcher.noteEvent(ev("tool_execution_update", { toolCallId: "t4", partialResult: { content: [{ type: "text", text: " 30% [=====>   ] 3M 1.0MB/s" }] } }), path);
  assert.ok(watcher.viewFor(path));
  const fail = ev("tool_execution_end", { toolCallId: "t4", isError: true, result: { content: [{ type: "text", text: "Connection reset by peer" }] } });
  assert.equal(watcher.noteEvent(fail, path), true);
  assert.equal(watcher.viewFor(path), null);
});

test("命令转到后台（60 秒超时）：不假装下完，没动静就变停住了", () => {
  let clock = 10_000;
  const watcher = createDownloadWatcher({ now: () => clock, stallMs: 20_000 });
  const path = "C:/sessions/bg.jsonl";
  watcher.noteEvent(ev("tool_execution_start", { toolCallId: "t5", toolName: "exec_command", args: { cmd: "hf download org/big-model --local-dir D:/m" } }), path);
  watcher.noteEvent(ev("tool_execution_update", { toolCallId: "t5", partialResult: { content: [{ type: "text", text: "Downloading model.safetensors:  40%|████ | 1.5G/3.8G" }] } }), path);
  assert.equal(watcher.viewFor(path).text, "✿✿✿❀❀❀❀❀ 40%");

  const handoff = ev("tool_execution_end", {
    toolCallId: "t5", isError: false,
    result: { content: [{ type: "text", text: '{"process_id":"proc_1","background_task":{"task_id":"proc_1"}}' }] },
  });
  assert.equal(watcher.noteEvent(handoff, path), false);
  assert.equal(watcher.viewFor(path).text, "✿✿✿❀❀❀❀❀ 40%", "转后台那一刻不装下完");

  clock += 10_000;
  assert.deepEqual(watcher.sweep(), [], "还没到停住的阈值");
  clock += 15_000;
  assert.deepEqual(watcher.sweep(), [path]);
  assert.equal(watcher.viewFor(path).text, "✿✿✿❀❀❀❀❀ 停住啦");
});

test("同对话重新下载会顶掉旧的 done；会话关掉就忘掉", () => {
  const watcher = createDownloadWatcher();
  const path = "C:/sessions/again.jsonl";
  watcher.noteEvent(ev("tool_execution_start", { toolCallId: "a", toolName: "exec_command", args: { cmd: "curl -O https://example.com/one.bin" } }), path);
  watcher.noteEvent(ev("tool_execution_update", { toolCallId: "a", partialResult: { content: [{ type: "text", text: " 20% [> ] 2M 1MB/s" }] } }), path);
  watcher.noteEvent(ev("tool_execution_end", { toolCallId: "a", isError: false, result: { content: [{ type: "text", text: "100%" }] } }), path);
  assert.equal(watcher.viewFor(path).text, "✿✿✿✿✿✿✿ 下好咯");

  watcher.noteEvent(ev("tool_execution_start", { toolCallId: "b", toolName: "exec_command", args: { cmd: "curl -O https://example.com/two.bin" } }), path);
  watcher.noteEvent(ev("tool_execution_update", { toolCallId: "b", partialResult: { content: [{ type: "text", text: " 12.5% [> ] 2M 1MB/s" }] } }), path);
  assert.equal(watcher.viewFor(path).text, "✿❀❀❀❀❀❀❀ 12%");

  watcher.forget(path);
  assert.equal(watcher.viewFor(path), null);
});

test("manifest 声明了下载状态位：能隐能显，点了走 jiegehua.zhiyi_download_clear 收走", async () => {
  const manifest = JSON.parse(await readFile(new URL("../manifest.json", import.meta.url), "utf8"));
  const item = manifest.contributes.ui.inputStatus.find((entry) => entry.id === DOWNLOAD_INPUT_STATUS_ID);
  assert.ok(item, "要找得到 zhiyi-download 这一项");
  assert.equal(item.title, "下载进度");
  assert.equal(item.toolName, "jiegehua.zhiyi_download_clear");
  assert.ok(String(item.text || "").length <= 80, "默认字不能把输入栏撑开");
  assert.ok(manifest.capabilities.includes("app/input.status"));

  const index = await readFile(new URL("../index.js", import.meta.url), "utf8");
  assert.ok(index.includes('name: "jiegehua.zhiyi_download_clear"'), "点击工具要注册");
  assert.equal(/DOWNLOAD_PROGRESS_FILE|download-progress/.test(index), false, "分享版不能写死本机进度文件路径");
});

test("全局汇总：单个照常显示；多个取平均、悬停列全部；全完显七朵下好咯", () => {
  const one = buildDownloadAggregateView([{ status: "downloading", percent: 76, title: "Qwen3-8B.gguf", speed: 716727, eta: 1523 }]);
  assert.equal(one.text, "✿✿✿✿✿✿❀❀ 76%");
  assert.equal(one.tooltip, "正在下载：Qwen3-8B.gguf · 700 KB/s · 剩 25 分");

  const two = buildDownloadAggregateView([
    { status: "downloading", percent: 80, title: "Qwen3-8B.gguf", speed: 2 * 1024 * 1024, eta: 60 },
    { status: "downloading", percent: 20, title: "model.safetensors", speed: 0, eta: 240 },
  ]);
  assert.equal(two.text, "✿✿✿✿❀❀❀❀ 50%");
  assert.match(two.tooltip, /^正在下载 2 个：\n/);
  assert.match(two.tooltip, /· Qwen3-8B\.gguf 80% · 2\.0 MB\/s · 剩 1 分/);
  assert.match(two.tooltip, /· model\.safetensors 20% · 剩 4 分/);

  const stalled = buildDownloadAggregateView([{ status: "stalled", percent: 40, title: "a.bin" }]);
  assert.equal(stalled.text, "✿✿✿❀❀❀❀❀ 停住啦");

  const done = buildDownloadAggregateView([
    { status: "done", percent: 100, title: "a.bin" },
    { status: "done", percent: 100, title: "b.bin" },
  ]);
  assert.equal(done.text, "✿✿✿✿✿✿✿ 下好咯");
  assert.equal(done.tooltip, "下载完成 2 个：a.bin、b.bin");

  assert.equal(buildDownloadAggregateView([]), null);

  const many = buildDownloadAggregateView(Array.from({ length: 7 }, (_, i) => ({ status: "downloading", percent: 10, title: "f" + i })));
  assert.match(many.tooltip, /…还有 2 个$/);
  assert.ok(many.tooltip.length <= 500);
});

test("全局池：多个会话的快照汇总得出来，新下载顶掉旧 done，点一下 dismissDone 收完", () => {
  const watcher = createDownloadWatcher();
  const a = "C:/sessions/a.jsonl";
  const b = "C:/sessions/b.jsonl";

  watcher.noteEvent(ev("tool_execution_start", { toolCallId: "g1", toolName: "exec_command", args: { cmd: "curl -O https://example.com/a.bin" } }), a);
  watcher.noteEvent(ev("tool_execution_update", { toolCallId: "g1", partialResult: { content: [{ type: "text", text: " 30% [==> ] 3M 1MB/s" }] } }), a);
  watcher.noteEvent(ev("tool_execution_end", { toolCallId: "g1", isError: false, result: { content: [{ type: "text", text: "100%" }] } }), a);
  assert.equal(watcher.hasActive(), false);
  assert.equal(watcher.snapshots().length, 1);
  assert.equal(watcher.snapshots()[0].status, "done");

  watcher.noteEvent(ev("tool_execution_start", { toolCallId: "g2", toolName: "exec_command", args: { cmd: "wget https://example.com/b.bin" } }), b);
  watcher.noteEvent(ev("tool_execution_update", { toolCallId: "g2", partialResult: { content: [{ type: "text", text: " 50% [====> ] 5M 1MB/s" }] } }), b);
  assert.equal(watcher.hasActive(), true);
  assert.equal(watcher.snapshots().length, 1, "新下载开跑时旧 done 已经清掉");
  assert.equal(watcher.snapshots()[0].status, "downloading");
  assert.equal(watcher.dismissDone(), false, "还在下的时候 dismissDone 不动它");

  watcher.noteEvent(ev("tool_execution_end", { toolCallId: "g2", isError: false, result: { content: [{ type: "text", text: "100%" }] } }), b);
  assert.equal(watcher.dismissDone(), true);
  assert.equal(watcher.snapshots().length, 0);
});
