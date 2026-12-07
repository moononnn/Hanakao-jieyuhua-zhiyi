// lib/fullscreen-guard.js — 全屏保护：判断用户此刻是不是在全屏，决定要不要停手
//
// 为什么需要这个模块
//   宿主 SDK 没有「用户是否全屏」这个状态。桌面观察（ctx.desktopObserve）只给
//   前台应用名、窗口标题、去掉查询串的网址、空闲秒数和锁屏，没有窗口尺寸，也
//   没有全屏标记；我翻遍宿主包，`fullscreen` 只出现在 UI 工具那个窗口按钮的枚举里。
//   所以判定只能自己问 Windows：见 lib/fsprobe/Program.cs 里那两条判据。
//
// 为什么不自己判、要外挂一个进程
//   Node 没有 Win32 绑定，装原生模块不适合随 Hana App 分发；PowerShell 每次冷启动
//   带 Add-Type 要 1.2–1.5 秒，来不及。编译成 7 KB 的 .NET Framework 小程序常驻，
//   单次判定是微秒级，Windows 10/11 自带运行时。App 早就有 app/process.spawn 授权
//   （传音樱球那个 app_bridge.py 就是这么跑的），不加新的权限负担。
//
// 取不到判定时放行，绝不拦
//   平台不是 Windows、探针没起来、探针卡住、配置关着——这些情况下 shouldHold()
//   一律回 false。全屏保护只该锦上添花；它自己坏掉时不能把用户点名要的关机卡死，
//   那是更糟的错。每次降级都带得出原因，让人能看见「它现在瞎了」。
//
// 判定取向跟 sleep-guard 相反，这里是「宁可放，不可误拦」：
//   拦错的代价是用户明明要关机却没关，还会以为坏了；放错的代价是少保护一次。
//   所以只有拿到新鲜、明确的 fullscreen=true 才拦。

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createInterface } from "node:readline";

export const FULLSCREEN_GUARD_CONFIG_KEY = "fullscreenGuardConfig";

/** 探针没变状态时也隔这么久吐一行心跳，父进程据此判断它还活着。 */
export const PROBE_HEARTBEAT_MS = 2000;
/** 超过这么久没收到任何一行，就当它卡住了，判定作废。 */
export const PROBE_STALE_MS = 6000;
/** 即时问一次的最长等待；探针 400 ms 一轮，留两倍余量。 */
export const CHECK_NOW_TIMEOUT_MS = 900;

/** 重启退避：探针反复崩掉时不要打成死循环。 */
const RESTART_STEPS_MS = [1000, 2000, 5000, 15000];

export function normalizeFullscreenGuardConfig(raw = {}) {
  return { enabled: raw?.enabled !== false };
}

export async function readFullscreenGuardConfig(sdk) {
  try {
    return normalizeFullscreenGuardConfig(await sdk.storage.global.get(FULLSCREEN_GUARD_CONFIG_KEY, {}));
  } catch {
    return normalizeFullscreenGuardConfig({});
  }
}

export async function saveFullscreenGuardConfig(sdk, patch = {}) {
  const next = normalizeFullscreenGuardConfig({ ...(await readFullscreenGuardConfig(sdk)), ...patch });
  await sdk.storage.global.set(FULLSCREEN_GUARD_CONFIG_KEY, next);
  return next;
}

/** 解析探针吐的一行；不合法就返回 null，不拿坏数据去拦人。 */
export function parseProbeLine(line) {
  const text = String(line || "").trim();
  if (!text.startsWith("{")) return null;
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object") return null;
  if (typeof raw.fullscreen !== "boolean") return null;
  const level = Number(raw.level);
  return {
    fullscreen: raw.fullscreen === true,
    level: Number.isFinite(level) ? level : raw.fullscreen ? 1 : 0,
    quns: Number.isFinite(Number(raw.quns)) ? Number(raw.quns) : null,
    covers: raw.covers === true,
    caption: raw.caption === true,
    app: typeof raw.app === "string" ? raw.app : "",
    title: typeof raw.title === "string" ? raw.title : "",
    reason: typeof raw.reason === "string" ? raw.reason : "",
  };
}

/** 一句话描述当前状态，给日志和面板用。 */
export function describeFullscreen(snapshot) {
  if (!snapshot) return "拿不到全屏状态";
  if (!snapshot.fullscreen) return "没在全屏";
  const who = snapshot.app || "未知应用";
  return `全屏中（${who}）· ${snapshot.reason || "判为全屏"}`;
}

/**
 * 探针管理器。测试时注入 spawnProcess / now，别真的起进程。
 *
 * options:
 *   binPath        fsprobe.exe 的绝对路径
 *   platform       默认 process.platform
 *   spawnProcess   默认 node:child_process 的 spawn
 *   now            默认 Date.now
 *   onEvent(snap)  每次拿到新样本时回调（含心跳）
 */
export function createFullscreenGuard(options = {}) {
  const {
    platform = process.platform,
    binPath = "",
    spawnProcess = spawn,
    now = () => Date.now(),
    onEvent = () => {},
  } = options;

  const supported = platform === "win32" && typeof binPath === "string" && binPath.length > 0;

  let child = null;
  let rl = null;
  let current = null;
  let waiters = [];
  const releaseHandlers = new Set();
  let stopped = false;
  let restartTimer = null;
  let restartStep = 0;
  let started = false;
  let lastError = "";

  function isStale() {
    if (!current) return true;
    return now() - current.at > PROBE_STALE_MS;
  }

  function settleWaiters(snap) {
    const list = waiters;
    waiters = [];
    for (const resolve of list) resolve(snap);
  }

  function handleLine(line) {
    const snap = parseProbeLine(line);
    if (!snap) return;
    const wasFullscreen = current?.fullscreen === true;
    current = { ...snap, at: now() };
    settleWaiters(current);
    try {
      onEvent(current);
    } catch {}
    if (wasFullscreen && !current.fullscreen) {
      for (const fn of releaseHandlers) {
        try {
          fn(current);
        } catch {}
      }
    }
  }

  function scheduleRestart() {
    if (stopped || restartTimer) return;
    const delay = RESTART_STEPS_MS[Math.min(restartStep, RESTART_STEPS_MS.length - 1)];
    restartStep += 1;
    restartTimer = setTimeout(() => {
      restartTimer = null;
      start();
    }, delay);
    restartTimer.unref?.();
  }

  function start() {
    if (!supported || stopped) return;
    if (child) return;
    if (binPath && !existsSync(binPath)) {
      lastError = `找不到探针：${binPath}`;
      return;
    }
    let proc;
    try {
      proc = spawnProcess(binPath, [], {
        stdio: ["pipe", "pipe", "ignore"],
        windowsHide: true,
      });
    } catch (error) {
      lastError = String(error?.message || error).slice(0, 160);
      scheduleRestart();
      return;
    }
    child = proc;
    started = true;
    // 不阻止父进程退出；探针自己的退出靠 stdin 管道关闭（见 Program.cs）。
    try {
      proc.unref?.();
    } catch {}

    try {
      rl = createInterface({ input: proc.stdout });
      rl.on("line", handleLine);
    } catch (error) {
      lastError = String(error?.message || error).slice(0, 160);
    }

    proc.on?.("error", (error) => {
      lastError = String(error?.message || error).slice(0, 160);
    });

    proc.on?.("exit", () => {
      child = null;
      try {
        rl?.close();
      } catch {}
      rl = null;
      // 进程没了，手上的旧判定立刻作废：宁可放行，不拿过期状态拦人
      current = null;
      settleWaiters(null);
      if (!stopped) scheduleRestart();
    });
  }

  function stop() {
    stopped = true;
    if (restartTimer) {
      clearTimeout(restartTimer);
      restartTimer = null;
    }
    try {
      child?.stdin?.write("quit\n");
    } catch {}
    try {
      rl?.close();
    } catch {}
    try {
      child?.kill?.();
    } catch {}
    child = null;
    current = null;
    settleWaiters(null);
  }

  /** 立刻要一次真实判定；探针不在或超时就回 null，绝不猜。 */
  function checkNow() {
    if (!supported || stopped) return Promise.resolve(null);
    if (!child) return Promise.resolve(null);
    return new Promise((resolve) => {
      const done = (snap) => {
        clearTimeout(timer);
        resolve(snap);
      };
      const timer = setTimeout(() => {
        waiters = waiters.filter((fn) => fn !== done);
        resolve(isStale() ? null : current);
      }, CHECK_NOW_TIMEOUT_MS);
      waiters.push(done);
      try {
        child.stdin?.write("probe\n");
      } catch {
        done(null);
      }
    });
  }

  /**
   * 要不要为了全屏停手。放行的每一种情况都带原因，方便往上记。
   * 返回 { hold: boolean, reason: string, snapshot?: object }
   */
  async function shouldHold({ enabled = true } = {}) {
    if (!supported) return { hold: false, reason: "unsupported" };
    if (!enabled) return { hold: false, reason: "disabled" };
    if (!child) return { hold: false, reason: "probe-down" };
    const snap = await checkNow();
    if (!snap) return { hold: false, reason: "no-answer" };
    if (now() - snap.at > PROBE_STALE_MS) return { hold: false, reason: "stale" };
    if (snap.fullscreen === true) return { hold: true, reason: "fullscreen", snapshot: snap };
    return { hold: false, reason: "not-fullscreen", snapshot: snap };
  }

  /** 从全屏回到非全屏时回调一次；用来把攒下的事在那时候问出来。 */
  function onRelease(fn) {
    if (typeof fn !== "function") return () => {};
    releaseHandlers.add(fn);
    return () => releaseHandlers.delete(fn);
  }

  function snapshot() {
    if (isStale()) return null;
    return current;
  }

  return {
    supported,
    start,
    stop,
    checkNow,
    shouldHold,
    onRelease,
    snapshot,
    describe() {
      if (!supported) return "这个平台不支持全屏判定";
      if (!child) return lastError ? `探针没跑起来：${lastError}` : "探针还没启动";
      const snap = snapshot();
      if (!snap) return "探针还在等第一份样本";
      return describeFullscreen(snap);
    },
    get started() {
      return started;
    },
    get error() {
      return lastError;
    },
  };
}
