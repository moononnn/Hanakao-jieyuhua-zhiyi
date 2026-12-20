// 知意 · Hana 快捷方式图标助手（独立进程）
//
// App 自己的进程写不了桌面 / 开始菜单 / 任务栏里的 .lnk 快捷方式，这活儿交给这里：
// 通过 assets/exec/shortcut-icons.ps1 找到所有指向 HanaAgent.exe 的快捷方式，
// 把图标换成知意包里准备好的 .ico（Hana 自带那几款），或者换回 exe 默认图标。
//
// 用法：
//   node zhiyi-shortcut-icons.mjs status --data-dir <app 数据目录>
//   node zhiyi-shortcut-icons.mjs apply <orchid|classic|plum|bot> --data-dir <app 数据目录>
//
// 环境变量 ZHIYI_SHORTCUT_ROOTS 仅供测试，复刻给 ps1 用（不去动真实快捷方式）。

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, "..", "..");
const PS1 = path.join(here, "shortcut-icons.ps1");
const ICON_DIR = path.join(appRoot, "ui", "assets", "shortcut-icons");

const ICONS = [
  { id: "orchid", name: "兰" },
  { id: "classic", name: "经典" },
  { id: "plum", name: "梅" },
  { id: "bot", name: "Bot" },
];
const IDS = ICONS.map((i) => i.id);

function parseArgs(argv) {
  const action = argv[0] || "status";
  let id = "";
  let dataDir = "";
  for (let i = 1; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--data-dir") { dataDir = argv[i + 1] || ""; i += 1; continue; }
    if (!a.startsWith("--") && !id) id = a;
  }
  return { action, id, dataDir };
}

let psEncoded = null;
function encodedScript() {
  if (!psEncoded) psEncoded = Buffer.from(fs.readFileSync(PS1, "utf8"), "utf16le").toString("base64");
  return psEncoded;
}

function runPs(action, extraEnv = {}) {
  const env = { ...process.env, ZHIYI_SHORTCUT_ACTION: action, ...extraEnv };
  const args = ["-NoProfile", "-NonInteractive", "-OutputFormat", "Text", "-EncodedCommand", encodedScript()];
  const opts = { env, windowsHide: true, encoding: "utf8", timeout: 20000 };
  let res = spawnSync("pwsh.exe", args, opts);
  if ((res.error && res.error.code === "ENOENT") || (!res.stdout && res.status !== 0)) {
    // pwsh 7 不在的机器退回 Windows 自带的 PowerShell
    res = spawnSync("powershell.exe", args, opts);
  }
  if (res.error) return { ok: false, error: `shortcut_helper_spawn_failed: ${res.error.message}` };
  const raw = String(res.stdout || "").trim();
  if (!raw) {
    return { ok: false, error: "shortcut_helper_no_output", stderr: String(res.stderr || "").trim().slice(0, 400) };
  }
  try {
    return JSON.parse(Buffer.from(raw, "base64").toString("utf8"));
  } catch {
    return { ok: false, error: "shortcut_helper_bad_output", raw: raw.slice(0, 200), stderr: String(res.stderr || "").trim().slice(0, 400) };
  }
}

function iconIdFromLocation(location, target) {
  const raw = String(location || "").trim();
  let file = raw;
  const m = raw.match(/^(.*?),\s*(-?\d+)\s*$/);
  if (m) file = m[1];
  file = file.replace(/^"|"$/g, "").trim();
  if (!file) return "orchid";
  const base = path.basename(file).toLowerCase();
  if (base === path.basename(String(target || "HanaAgent.exe")).toLowerCase()) return "orchid";
  const mm = base.match(/^hana-([a-z]+)\.ico$/);
  if (mm && IDS.includes(mm[1])) return mm[1];
  return null;
}

function status() {
  const listed = runPs("list");
  if (!listed.ok) return { ok: false, error: listed.error || "list_failed", detail: listed };
  const items = Array.isArray(listed.shortcuts) ? listed.shortcuts : [];
  const shortcuts = items.map((it) => ({
    path: String(it.path || ""),
    place: String(it.place || ""),
    name: String(it.name || ""),
    iconId: iconIdFromLocation(it.icon, it.target),
  }));
  const iconIds = shortcuts.map((s) => s.iconId);
  const known = iconIds.filter(Boolean);
  const current = shortcuts.length > 0 && known.length === shortcuts.length && new Set(known).size === 1 ? known[0] : null;
  const places = {};
  for (const s of shortcuts) places[s.place] = (places[s.place] || 0) + 1;
  return {
    ok: true,
    icons: ICONS,
    shortcuts,
    total: shortcuts.length,
    places,
    current,
    mixed: shortcuts.length > 0 && new Set(iconIds.map((x) => x || "other")).size > 1,
  };
}

function writeLastRun(dataDir, id, result) {
  if (!dataDir) return;
  try {
    const dir = path.join(dataDir, "shortcut-icons");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, "last-run.json"),
      JSON.stringify({ at: new Date().toISOString(), id, result }, null, 2),
      "utf8",
    );
  } catch { /* 日志写不上不影响换图标 */ }
}

function apply(id, dataDir) {
  const finish = (result) => {
    writeLastRun(dataDir, id, result);
    return result;
  };
  if (!IDS.includes(id)) return finish({ ok: false, error: "unknown_icon" });
  let res;
  if (id === "orchid") {
    // 兰就是 HanaAgent.exe 自带的默认图标：直接把快捷方式指回 exe
    res = runPs("reset");
  } else {
    const src = path.join(ICON_DIR, `hana-${id}.ico`);
    if (!fs.existsSync(src)) return finish({ ok: false, error: "icon_file_missing" });
    if (!dataDir) return finish({ ok: false, error: "missing_data_dir" });
    const dir = path.join(dataDir, "shortcut-icons");
    fs.mkdirSync(dir, { recursive: true });
    const dst = path.join(dir, `hana-${id}.ico`);
    fs.copyFileSync(src, dst);
    res = runPs("set", { ZHIYI_SHORTCUT_ICON: dst });
  }
  if (!res.ok) {
    return finish({
      ok: false,
      error: res.error || "set_failed",
      failed: Array.isArray(res.failed) ? res.failed : [],
    });
  }
  const st = status();
  if (!st.ok) return finish({ ok: false, error: st.error || "status_failed" });
  return finish({ ...st, ok: true, changed: Array.isArray(res.changed) ? res.changed.length : 0 });
}

const opts = parseArgs(process.argv.slice(2));
let result;
if (opts.action === "status") result = status();
else if (opts.action === "apply") result = apply(opts.id, opts.dataDir);
else result = { ok: false, error: "unknown_action" };
process.stdout.write(JSON.stringify(result));
