// 知意 · 消息气泡安装器（App 侧）
//
// App 自己的进程写不了 Hana 的 renderer 目录，真正的文件操作交给独立进程
// assets/exec/zhiyi-bubble-install.mjs。这里负责：
//   1. 需要时（Hana 升级换了 renderer、必备文件缺失）把它跑一次 install
//   2. 每 8 秒看一眼 artifacts/desktop-target.json，版本目录一变就重新检查
//
// 与 小妆匣 lib/exec.js 同一套路数（Node 权限模型按真实路径算，roots 要 original + realpath 都给）。

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(here, "..");
const EXEC_PATH = path.join(APP_ROOT, "assets", "exec", "zhiyi-bubble-install.mjs");

function hanaHome() {
  if (process.env.HANA_HOME) return path.resolve(process.env.HANA_HOME);
  return path.resolve(APP_ROOT, "..", "..");
}

async function resolveNode(sdk) {
  try {
    const found = await sdk?.process?.resolveExecutable?.({ candidates: ["node", "node.exe"] });
    if (found && found.path) return found.path;
  } catch { /* 拿不到就用当前进程的路径 */ }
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
    } catch { /* 解析不了就只留原路径 */ }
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
      try { json = JSON.parse(stdout.trim()); } catch { /* 不是 JSON 就留原文 */ }
      finish({ ok: code === 0, action, code, json, stdout: stdout.slice(0, 4000), stderr: stderr.slice(0, 4000) });
    });
    const timer = setTimeout(() => {
      try { child.kill(); } catch { /* 忽略 */ }
      finish({ ok: false, action, error: "执行器超时" });
    }, 30000);
    timer.unref?.();
  });
}

/**
 * 创建气泡安装器并开始自检。
 * 返回 { state, check, install, uninstall }。
 */
export function createBubbleInstaller(sdk) {
  const log = sdk?.logger;
  let last = { at: null, action: null, ok: null, message: "还没检查过" };

  async function check() {
    const r = await runExecutor(sdk, "check");
    if (r.json) last = { at: Date.now(), action: "check", ok: !!r.json.ok, message: r.json.ok ? "已就位" : "尚未安装", rendererVersion: r.json.rendererVersion };
    else last = { at: Date.now(), action: "check", ok: false, message: r.error || r.stderr || "执行器没回话" };
    return r;
  }

  async function install() {
    const r = await runExecutor(sdk, "install");
    const ok = !!(r.json && r.json.ok);
    last = { at: Date.now(), action: "install", ok, message: ok ? "已装好（重开 Hana 才生效）" : (r.json?.error || r.error || r.stderr || "安装没有成功"), rendererVersion: r.json?.rendererVersion };
    return r;
  }

  async function uninstall() {
    const r = await runExecutor(sdk, "uninstall");
    last = { at: Date.now(), action: "uninstall", ok: !!(r.json && r.json.ok), message: r.json?.ok ? "已卸下" : (r.error || r.stderr || "卸载没有成功") };
    return r;
  }

  async function selfHeal() {
    try {
      const c = await check();
      if (c.json && c.json.ok) return;
      log?.info?.("[知意·气泡] 还没装好，开始安装");
      const i = await install();
      if (i.json && i.json.ok) log?.info?.("[知意·气泡] 已装好，重开 Hana 生效");
      else log?.warn?.("[知意·气泡] 安装没成功：" + (i.json?.error || i.error || i.stderr || "").toString().slice(0, 160));
    } catch (error) {
      last = { at: Date.now(), action: "check", ok: false, message: String(error?.message || error) };
    }
  }

  function start() {
    void selfHeal();
    const home = hanaHome();
    const targetFile = path.join(home, "artifacts", "desktop-target.json");
    let lastFingerprint = null;
    const timer = setInterval(() => {
      let raw = null;
      try { raw = fs.readFileSync(targetFile, "utf8"); } catch { return; }
      if (raw === lastFingerprint) return;
      const first = lastFingerprint === null;
      lastFingerprint = raw;
      if (!first) {
        log?.info?.("[知意·气泡] 发现 Hana 版本目录变了，重新检查");
        void selfHeal();
      }
    }, 8000);
    timer.unref?.();
    return { stop: () => clearInterval(timer) };
  }

  return { state: () => ({ ...last }), check, install, uninstall, selfHeal, start };
}
