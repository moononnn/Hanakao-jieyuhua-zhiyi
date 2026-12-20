// 知意 · 快捷方式图标（App 侧）
//
// 桌面、开始菜单和任务栏里的 HanaAgent 快捷方式在 App 能写的目录之外，
// 真正的读写交给独立进程 assets/exec/zhiyi-shortcut-icons.mjs：
//   status → 找出所有指向 HanaAgent.exe 的快捷方式，读出各自图标
//   apply  → 把它们的图标换成 Hana 自带那几款之一（兰 / 经典 / 梅 / Bot），或换回默认
//
// 套路同 lib/bubble-install.js：Node 权限模型按真实路径算，roots 要 original + realpath 都给。

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(here, "..");
const EXEC_PATH = path.join(APP_ROOT, "assets", "exec", "zhiyi-shortcut-icons.mjs");

export const SHORTCUT_ICONS = [
  { id: "orchid", name: "兰" },
  { id: "classic", name: "经典" },
  { id: "plum", name: "梅" },
  { id: "bot", name: "Bot" },
];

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

function writableRoots(home, extra = []) {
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
  // 助手自己所在的应用目录和数据目录：真实安装时多半已在 HANA_HOME 里面，
  // 但副本目录（验证沙箱）或自定义数据目录可能在别处，Node 权限模型只认显式放行的路径。
  add(APP_ROOT);
  for (const p of extra) add(p);
  return [...roots];
}

function runExecutor(sdk, args) {
  return new Promise(async (resolve) => {
    const node = await resolveNode(sdk);
    const home = hanaHome();
    const roots = writableRoots(home, [APP_ROOT, sdk?.dataDir]);
    const argv = [
      "--permission",
      ...roots.map((r) => `--allow-fs-read=${r}`),
      ...roots.map((r) => `--allow-fs-write=${r}`),
      "--allow-child-process",
      EXEC_PATH,
      ...args,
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
      child = spawn(node, argv, {
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
        env: { ...process.env, HANA_HOME: home },
      });
    } catch (error) {
      finish({ ok: false, error: String(error?.message || error) });
      return;
    }
    child.stdout?.on("data", (d) => { stdout += d.toString(); });
    child.stderr?.on("data", (d) => { stderr += d.toString(); });
    child.on("error", (error) => finish({ ok: false, error: String(error?.message || error) }));
    child.on("close", (code) => {
      let json = null;
      try { json = JSON.parse(stdout.trim()); } catch { /* 不是 JSON 就留原文 */ }
      finish({ ok: code === 0, code, json, stdout: stdout.slice(0, 4000), stderr: stderr.slice(0, 4000) });
    });
    const timer = setTimeout(() => {
      try { child.kill(); } catch { /* 忽略 */ }
      finish({ ok: false, error: "助手超时" });
    }, 30000);
    timer.unref?.();
  });
}

export function createShortcutIcons(sdk) {
  let chain = Promise.resolve();
  const dataDir = () => String(sdk?.dataDir || "");

  // 串行跑：连点两下时第二次等第一次换完再动，免得两个进程同时改同一批 .lnk
  function enqueue(task) {
    const next = chain.then(task, task);
    chain = next.catch(() => {});
    return next;
  }

  async function run(args) {
    const r = await runExecutor(sdk, args);
    if (r.json && typeof r.json === "object") return r.json;
    return {
      ok: false,
      error: r.error || r.stderr || "快捷方式助手没回话",
      icons: SHORTCUT_ICONS,
    };
  }

  function status() {
    return enqueue(() => run(["status", "--data-dir", dataDir()]));
  }

  function apply(id) {
    const iconId = String(id || "");
    if (!SHORTCUT_ICONS.some((icon) => icon.id === iconId)) {
      return Promise.resolve({ ok: false, error: "unknown_icon", icons: SHORTCUT_ICONS });
    }
    return enqueue(() => run(["apply", iconId, "--data-dir", dataDir()]));
  }

  return { status, apply, icons: SHORTCUT_ICONS };
}
