// 知意 · 下载签跳转补丁安装器（App 侧）
//
// 跟 lib/bubble-install.js 同一套路：App 进程写不了 Hana 的 renderer 目录，
// 真正的文件和补丁操作交给独立进程 assets/exec/zhiyi-jump-install.mjs。
//   - 提个醒的跳转补丁在（导航器 store 都挂好了）：只补上知意自己的小脚本，静默自动装
//   - 没装提个醒：不擅自改宿主文件，等用户在知意设置页点「安装跳转补丁」

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describeJumpState } from "./download-jump.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(here, "..");
const EXEC_PATH = path.join(APP_ROOT, "assets", "exec", "zhiyi-jump-install.mjs");

function hanaHome() {
  if (process.env.HANA_HOME) return path.resolve(process.env.HANA_HOME);
  return path.resolve(APP_ROOT, "..", "..");
}

async function resolveNode(sdk) {
  try {
    const found = await sdk?.process?.resolveExecutable?.({ candidates: ["node", "node.exe"] });
    if (found && found.path) return found.path;
  } catch { /* 拿不到就用当前进程 */ }
  return process.execPath;
}

function writableRoots(home) {
  const roots = new Set();
  const add = (p) => {
    if (!p) return;
    roots.add(p);
    try {
      const real = fs.realpathSync.native(p);
      if (real) roots.add(real);
    } catch { /* 忽略 */ }
  };
  add(home);
  add(path.join(os.homedir(), ".hanako"));
  return [...roots];
}

function runExecutor(sdk, action) {
  return new Promise(async (resolve) => {
    const node = await resolveNode(sdk);
    const home = hanaHome();
    const roots = writableRoots(home);
    const args = [
      "--permission",
      ...roots.map((r) => `--allow-fs-read=${r}`),
      ...roots.map((r) => `--allow-fs-write=${r}`),
      EXEC_PATH,
      action,
    ];
    let stdout = "";
    let stderr = "";
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    let child;
    try {
      child = spawn(node, args, {
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
        env: { ...process.env, HANA_HOME: home },
      });
    } catch (error) {
      finish({ ok: false, action, error: String(error?.message || error) });
      return;
    }
    child.stdout?.on("data", (d) => { stdout += d.toString(); });
    child.stderr?.on("data", (d) => { stderr += d.toString(); });
    child.on("error", (error) => finish({ ok: false, action, error: String(error?.message || error) }));
    child.on("close", (code) => {
      let json = null;
      try { json = JSON.parse(stdout.trim()); } catch { /* 原样留着 */ }
      finish({ ok: code === 0, action, code, json, stdout: stdout.slice(0, 4000), stderr: stderr.slice(0, 4000) });
    });
    const timer = setTimeout(() => {
      try { child.kill(); } catch { /* 忽略 */ }
      finish({ ok: false, action, error: "执行器超时" });
    }, 30000);
    timer.unref?.();
  });
}

function summarize(r) {
  const j = r.json || {};
  return {
    ok: !!j.ok,
    bundlesReady: !!j.bundlesReady,
    unsupported: !!j.unsupported,
    borrowedFromTigexing: !!j.borrowedFromTigexing,
    mode: j.mode || null,
    parts: j.parts || null,
    rendererVersion: j.rendererVersion,
  };
}

export function createJumpInstaller(sdk) {
  const log = sdk?.logger;
  let last = { at: null, action: null, ok: null, bundlesReady: false, message: "还没检查过" };
  let timer = null;

  async function check() {
    const r = await runExecutor(sdk, "check");
    const summary = summarize(r);
    last = {
      at: Date.now(), action: "check", ...summary,
      message: r.json ? describeJumpState(summary) : (r.error || r.stderr || "执行器没回话"),
    };
    return r;
  }

  async function install() {
    const r = await runExecutor(sdk, "install");
    const summary = summarize(r);
    last = {
      at: Date.now(), action: "install", ...summary,
      message: r.json
        ? (jumpReady(summary) ? "装好了，重启 Hana 后点「下好咯」就能跳回窗口" : (r.json.error || summary.message))
        : (r.error || r.stderr || "安装没有成功"),
    };
    return r;
  }

  async function selfHeal() {
    try {
      const c = await check();
      const j = c.json || {};
      if (j.ok) return;
      // 提个醒的补丁在、只差知意的小脚本：静默补上即可，不改宿主任何文件。
      if (j.bundlesReady && !j.ok) {
        const r = await runExecutor(sdk, "install-module-only");
        if (r.json?.ok) {
          last = { ...last, ok: true, message: describeJumpState(summarize(r)) };
          log?.info?.("[知意·下载跳转] 跳转通道已在，补齐了知意小脚本");
        }
      }
    } catch (error) {
      last = { at: Date.now(), action: "check", ok: false, message: String(error?.message || error) };
    }
  }

  function jumpReady(s) {
    return s.ok === true && s.bundlesReady === true;
  }

  function start(options) {
    if (timer) return { stop };
    if (!options || options.heal !== false) void selfHeal();
    const home = hanaHome();
    const targetFile = path.join(home, "artifacts", "desktop-target.json");
    let lastFingerprint = null;
    timer = setInterval(() => {
      let raw = null;
      try { raw = fs.readFileSync(targetFile, "utf8"); } catch { return; }
      if (raw === lastFingerprint) return;
      const first = lastFingerprint === null;
      lastFingerprint = raw;
      if (!first) {
        log?.info?.("[知意·下载跳转] 发现 Hana 版本目录变了，重新检查");
        void selfHeal();
      }
    }, 8000);
    timer.unref?.();
    return { stop };
  }

  function stop() {
    if (!timer) return;
    clearInterval(timer);
    timer = null;
  }

  return { state: () => ({ ...last }), check, install, selfHeal, start, stop };
}
