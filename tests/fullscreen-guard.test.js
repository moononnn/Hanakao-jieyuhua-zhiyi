// lib/fullscreen-guard.js 的单元测试。
//
// 这里不真起探针进程：假 spawnProcess 塞一个 PassThrough 当 stdout，直接喂行。
// 但 binPath 指向真实的 fsprobe.exe——start() 会先查文件在不在，这是它拒绝在
// 缺文件时瞎跑的一道保护，测试不该绕过它。

import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  CHECK_NOW_TIMEOUT_MS,
  PROBE_STALE_MS,
  createFullscreenGuard,
  describeFullscreen,
  normalizeFullscreenGuardConfig,
  parseProbeLine,
  readFullscreenGuardConfig,
  saveFullscreenGuardConfig,
} from "../lib/fullscreen-guard.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.join(HERE, "..", "lib", "fsprobe", "fsprobe.exe");

function fakeProbe() {
  const stdout = new PassThrough();
  const stdin = new PassThrough();
  const proc = new EventEmitter();
  proc.stdout = stdout;
  proc.stdin = stdin;
  proc.kill = () => {
    proc.emit("exit", 0);
  };
  return { proc, stdout, stdin };
}

/** 喂一行并给 readline 一拍时间把 line 事件吐出来。 */
async function feed(stdout, obj) {
  stdout.write((typeof obj === "string" ? obj : JSON.stringify(obj)) + "\n");
  await new Promise((resolve) => setTimeout(resolve, 5));
}

function makeGuard(extra = {}) {
  const fake = fakeProbe();
  const releases = [];
  const events = [];
  const guard = createFullscreenGuard({
    platform: "win32",
    binPath: BIN,
    spawnProcess: () => fake.proc,
    onEvent: (snap) => events.push(snap),
    ...extra,
  });
  guard.onRelease((snap) => releases.push(snap));
  return { guard, fake, releases, events };
}

const FULL = { fullscreen: true, level: 2, quns: 3, app: "Project_Plague-Win64-Shipping", title: "黑神话", reason: "系统报告 Direct3D 独占全屏" };
const IDLE = { fullscreen: false, level: 0, quns: 5, app: "HanaAgent", title: "HanaAgent", reason: "前台是普通窗口" };

test("配置默认开着，只有明确写 false 才关", () => {
  assert.equal(normalizeFullscreenGuardConfig({}).enabled, true);
  assert.equal(normalizeFullscreenGuardConfig(null).enabled, true);
  assert.equal(normalizeFullscreenGuardConfig({ enabled: false }).enabled, false);
  assert.equal(normalizeFullscreenGuardConfig({ enabled: "yes" }).enabled, true);
});

test("坏行不进判定，不能拿脏数据去拦人", () => {
  assert.equal(parseProbeLine(""), null);
  assert.equal(parseProbeLine("not json"), null);
  assert.equal(parseProbeLine("{broken"), null);
  assert.equal(parseProbeLine('{"level":2}'), null);
  assert.equal(parseProbeLine('{"fullscreen":"yes"}'), null);
  assert.equal(parseProbeLine("[]"), null);
});

test("正常行解析出判定要用的字段", () => {
  const snap = parseProbeLine(JSON.stringify(FULL));
  assert.equal(snap.fullscreen, true);
  assert.equal(snap.level, 2);
  assert.equal(snap.quns, 3);
  assert.equal(snap.app, "Project_Plague-Win64-Shipping");
  assert.equal(snap.reason, "系统报告 Direct3D 独占全屏");

  const idle = parseProbeLine(JSON.stringify(IDLE));
  assert.equal(idle.fullscreen, false);
  assert.equal(idle.level, 0);
});

test("描述文案说人话", () => {
  assert.equal(describeFullscreen(null), "拿不到全屏状态");
  assert.equal(describeFullscreen(parseProbeLine(JSON.stringify(IDLE))), "没在全屏");
  const text = describeFullscreen(parseProbeLine(JSON.stringify(FULL)));
  assert.match(text, /全屏中/);
  assert.match(text, /Project_Plague/);
});

test("非 Windows 平台不支持，而且不拦", async () => {
  const guard = createFullscreenGuard({ platform: "darwin", binPath: "anything.exe" });
  assert.equal(guard.supported, false);
  const verdict = await guard.shouldHold();
  assert.equal(verdict.hold, false);
  assert.equal(verdict.reason, "unsupported");
  assert.match(guard.describe(), /不支持/);
});

test("探针吐一行，判定跟着变", async () => {
  const { guard, fake } = makeGuard();
  guard.start();
  assert.equal(guard.snapshot(), null);

  await feed(fake.stdout, FULL);
  const snap = guard.snapshot();
  assert.equal(snap.fullscreen, true);
  assert.equal(snap.level, 2);

  const verdict = await guard.shouldHold();
  assert.equal(verdict.hold, true);
  assert.equal(verdict.reason, "fullscreen");
});

test("没在全屏时不拦", async () => {
  const { guard, fake } = makeGuard();
  guard.start();
  await feed(fake.stdout, IDLE);
  const verdict = await guard.shouldHold();
  assert.equal(verdict.hold, false);
  assert.equal(verdict.reason, "not-fullscreen");
  assert.equal(verdict.snapshot.app, "HanaAgent");
});

test("从全屏回到桌面时回调一次释放", async () => {
  const { guard, fake, releases } = makeGuard();
  guard.start();
  await feed(fake.stdout, FULL);
  await feed(fake.stdout, FULL);
  assert.equal(releases.length, 0, "一直在全屏不该反复回调");
  await feed(fake.stdout, IDLE);
  assert.equal(releases.length, 1);
  assert.equal(releases[0].app, "HanaAgent");
});

test("探针死了立刻放行，不拿过期状态拦人", async () => {
  const { guard, fake } = makeGuard();
  guard.start();
  await feed(fake.stdout, FULL);
  assert.equal((await guard.shouldHold()).hold, true);

  fake.proc.emit("exit", 1);
  const verdict = await guard.shouldHold();
  assert.equal(verdict.hold, false);
  assert.equal(verdict.reason, "probe-down");
  assert.equal(guard.snapshot(), null);
});

test("配置关着时一次都不问探针", async () => {
  const { guard, fake } = makeGuard();
  guard.start();
  await feed(fake.stdout, FULL);
  const verdict = await guard.shouldHold({ enabled: false });
  assert.equal(verdict.hold, false);
  assert.equal(verdict.reason, "disabled");
});

test("探针文件不在就不启动，也不拦", async () => {
  const guard = createFullscreenGuard({
    platform: "win32",
    binPath: path.join(HERE, "definitely-not-here.exe"),
    spawnProcess: () => {
      throw new Error("不该被调用");
    },
  });
  guard.start();
  assert.equal(guard.started, false);
  const verdict = await guard.shouldHold();
  assert.equal(verdict.hold, false);
  assert.equal(verdict.reason, "probe-down");
  assert.match(guard.describe(), /探针没跑起来/);
});

test("探针卡住不回话时，等它一个超时就放行", async () => {
  const { guard } = makeGuard();
  guard.start();
  const started = Date.now();
  const verdict = await guard.shouldHold();
  const waited = Date.now() - started;
  assert.equal(verdict.hold, false);
  assert.equal(verdict.reason, "no-answer");
  assert.ok(waited >= CHECK_NOW_TIMEOUT_MS - 50, `应该等满超时，实际 ${waited}ms`);
});

test("停掉之后不再回复判定", async () => {
  const { guard, fake } = makeGuard();
  guard.start();
  await feed(fake.stdout, FULL);
  guard.stop();
  const verdict = await guard.shouldHold();
  assert.equal(verdict.hold, false);
  assert.ok(PROBE_STALE_MS > CHECK_NOW_TIMEOUT_MS, "过期阈值要长于单次询问超时，否则每次都会判过期");
});

test("开关存在 App 的 storage 里，重读能拿回同一份", async () => {
  const store = new Map();
  const sdk = {
    storage: {
      global: {
        get: async (key, fallback) => (store.has(key) ? store.get(key) : fallback),
        set: async (key, value) => {
          store.set(key, value);
        },
      },
    },
  };
  assert.equal((await readFullscreenGuardConfig(sdk)).enabled, true, "没存过时默认开着");
  assert.equal(await saveFullscreenGuardConfig(sdk, { enabled: false }).then((c) => c.enabled), false);
  assert.equal((await readFullscreenGuardConfig(sdk)).enabled, false);
  await saveFullscreenGuardConfig(sdk, { enabled: true });
  assert.equal((await readFullscreenGuardConfig(sdk)).enabled, true);
});
