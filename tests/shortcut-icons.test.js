// 快捷图标：桌面 / 开始菜单 / 任务栏里指向 HanaAgent.exe 的快捷方式，换成 Hana 自带那几款图标。
// 测试用 ZHIYI_SHORTCUT_ROOTS 把查找范围指到临时目录，绝不碰真实快捷方式。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createShortcutIcons } from "../lib/shortcut-icons.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, "..");
const helper = path.join(appRoot, "assets", "exec", "zhiyi-shortcut-icons.mjs");
const panel = fs.readFileSync(path.join(appRoot, "ui/panel.html"), "utf8");
const nav = fs.readFileSync(path.join(appRoot, "ui/permission-panel.html"), "utf8");
const pageJs = fs.readFileSync(path.join(appRoot, "ui/assets/shortcut-icons.js"), "utf8");
const indexJs = fs.readFileSync(path.join(appRoot, "index.js"), "utf8");

const ICON_IDS = ["orchid", "classic", "plum", "bot"];

function ps(command) {
  const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", command], {
    encoding: "utf8",
    windowsHide: true,
  });
  if (r.status !== 0) throw new Error(r.stderr || r.stdout);
  return r.stdout.trim();
}

function quote(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function makeShortcut(file, target) {
  ps(`$s=(New-Object -ComObject WScript.Shell).CreateShortcut(${quote(file)}); $s.TargetPath=${quote(target)}; $s.Save()`);
}

function readIcon(file) {
  return ps(`$s=(New-Object -ComObject WScript.Shell).CreateShortcut(${quote(file)}); Write-Output $s.IconLocation`);
}

function runHelper(args, env) {
  const r = spawnSync(process.execPath, [helper, ...args], {
    env: { ...process.env, ...env },
    encoding: "utf8",
    windowsHide: true,
  });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch { /* 留给断言看原文 */ }
  return { status: r.status, json, raw: r.stdout, err: r.stderr };
}

function makeTempRoots(prefix) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const roots = { desktop: path.join(tmp, "desktop"), taskbar: path.join(tmp, "taskbar"), start: path.join(tmp, "start") };
  for (const dir of Object.values(roots)) fs.mkdirSync(dir, { recursive: true });
  const target = path.join(tmp, "HanaAgent.exe");
  const rootsEnv = `desktop=${roots.desktop}|taskbar=${roots.taskbar}|start=${roots.start}`;
  return { tmp, roots, target, rootsEnv };
}

test("快捷图标设置页：新视图、导航、脚本、样式都接上", () => {
  assert.ok(panel.includes('id="view-shortcut-icons"'));
  assert.ok(panel.includes('class="view-head"'));
  assert.ok(panel.includes('class="settings-section"'));
  assert.ok(panel.includes('./assets/shortcut-icons.css'));
  assert.ok(panel.includes('./assets/shortcut-icons.js'));
  assert.match(nav, /data-view="shortcut-icons"[\s\S]*?<span class="text">快捷图标<\/span>/);
  assert.ok(indexJs.includes('app.get("/shortcut-icons"'));
  assert.ok(indexJs.includes('app.post("/shortcut-icons/apply"'));
  assert.ok(pageJs.includes("/shortcut-icons/apply"));
});

test("快捷图标：四款素材齐（预览图 + 三个 ico），页面与后端名单一致", () => {
  const dir = path.join(appRoot, "ui/assets/shortcut-icons");
  for (const id of ICON_IDS) {
    assert.ok(fs.existsSync(path.join(dir, `${id}.png`)), `${id}.png`);
    assert.ok(pageJs.includes(`id: '${id}'`), `页面名单缺 ${id}`);
    assert.ok(indexJs.includes("from \"./lib/shortcut-icons.js\""), "index.js 没引入快捷图标模块");
  }
  for (const id of ["classic", "plum", "bot"]) {
    assert.ok(fs.existsSync(path.join(dir, `hana-${id}.ico`)), `hana-${id}.ico`);
  }
});

test("快捷图标 helper：只在测试根目录里找指向 HanaAgent.exe 的快捷方式，换图标再换回默认", () => {
  if (process.platform !== "win32") return;
  const { tmp, roots, rootsEnv } = makeTempRoots("zy-shortcut-");
  const dataDir = path.join(tmp, "data");
  try {
    const target = path.join(tmp, "HanaAgent.exe");
    makeShortcut(path.join(roots.desktop, "HanaAgent.lnk"), target);
    makeShortcut(path.join(roots.taskbar, "HanaAgent (2).lnk"), target);
    makeShortcut(path.join(roots.start, "Notepad.lnk"), path.join(tmp, "notepad.exe"));
    const env = { ZHIYI_SHORTCUT_ROOTS: rootsEnv };

    const st = runHelper(["status", "--data-dir", dataDir], env);
    assert.equal(st.json.ok, true, st.raw || st.err);
    assert.equal(st.json.total, 2, "只认 HanaAgent.exe，不认识的快捷方式不算");
    assert.equal(st.json.current, "orchid", "默认图标算兰");
    assert.equal(st.json.places.desktop, 1);
    assert.equal(st.json.places.taskbar, 1);

    const applied = runHelper(["apply", "classic", "--data-dir", dataDir], env);
    assert.equal(applied.json.ok, true, applied.raw || applied.err);
    assert.equal(applied.json.current, "classic");
    assert.equal(applied.json.changed, 2);
    assert.equal(applied.json.mixed, false);
    const ico = path.join(dataDir, "shortcut-icons", "hana-classic.ico");
    assert.ok(fs.existsSync(ico), "选中的 ico 要落到数据目录");
    assert.ok(readIcon(path.join(roots.desktop, "HanaAgent.lnk")).toLowerCase().startsWith(ico.toLowerCase()));
    assert.ok(readIcon(path.join(roots.taskbar, "HanaAgent (2).lnk")).toLowerCase().startsWith(ico.toLowerCase()));

    const reset = runHelper(["apply", "orchid", "--data-dir", dataDir], env);
    assert.equal(reset.json.ok, true, reset.raw || reset.err);
    assert.equal(reset.json.current, "orchid");
    assert.match(readIcon(path.join(roots.desktop, "HanaAgent.lnk")), /HanaAgent\.exe,0$/i);

    const bad = runHelper(["apply", "nope", "--data-dir", dataDir], env);
    assert.equal(bad.json.ok, false);
    assert.equal(bad.json.error, "unknown_icon");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("快捷图标 App 侧：带权限的子进程链路能跑通 status", async () => {
  if (process.platform !== "win32") return;
  const { tmp, roots, rootsEnv } = makeTempRoots("zy-shortcut-app-");
  const dataDir = path.join(appRoot, "..", "..", "app-data", "jiegehua-zhiyi", `_shortcut-test-${process.pid}`);
  try {
    makeShortcut(path.join(roots.desktop, "HanaAgent.lnk"), path.join(tmp, "HanaAgent.exe"));
    process.env.ZHIYI_SHORTCUT_ROOTS = rootsEnv;
    const sdk = {
      dataDir,
      process: { resolveExecutable: async () => ({ path: process.execPath }) },
    };
    const state = await createShortcutIcons(sdk).status();
    assert.equal(state.ok, true, JSON.stringify(state));
    assert.equal(state.total, 1);
    assert.equal(state.current, "orchid");
  } finally {
    delete process.env.ZHIYI_SHORTCUT_ROOTS;
    fs.rmSync(tmp, { recursive: true, force: true });
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* 忽略 */ }
  }
});
