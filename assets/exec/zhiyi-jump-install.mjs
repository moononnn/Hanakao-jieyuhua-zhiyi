// 知意 · 下载签跳转补丁执行器（独立进程）
//
// 为什么要有它：点「下好咯」要跳到下载那段对话，得在主窗口渲染层里拿到宿主的会话导航器。
// 提个醒的补丁已经挂好了 window.__hanaSessionNavigator / __hanaStore / skipTab 开关；
// 没装提个醒时，这里照着提个醒那套锚点给 Hana 窗口文件打一份等价的小补丁，再装上知意的小脚本。
//
// 用法：
//   node --permission --allow-fs-read=<hanaHome> --allow-fs-write=<hanaHome> zhiyi-jump-install.mjs check|install|install-module-only|uninstall

import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, "..", "..");
const srcScript = path.join(appRoot, "assets", "renderer", "zhiyi-jump.js");

const SCRIPT_NAME = "zhiyi-jump.js";
const TAG = '<script src="modules/zhiyi-jump.js" data-zhiyi-jump="1"></script>';
const NAV_MARK = "window.__hanaSessionNavigator";
const TAB_MARK = "window.__tigexingSkipTab";
const STORE_MARK = "window.__hanaStore";
const LEGACY_NAV = "gs(window,vs())";
const TAG_TIGEXING = '<script src="modules/tigexing-jump.js"></script>';

function hanaHome() {
  if (process.env.HANA_HOME) return path.resolve(process.env.HANA_HOME);
  return path.resolve(appRoot, "..", "..");
}

function sha256File(file) {
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function sameFile(a, b) {
  try {
    if (fs.statSync(a).size !== fs.statSync(b).size) return false;
    return sha256File(a) === sha256File(b);
  } catch { return false; }
}

function readText(file) {
  try { return fs.readFileSync(file, "utf8"); } catch { return ""; }
}

function writeText(file, text) {
  fs.writeFileSync(file, text, "utf8");
}

function backupOnce(file) {
  const bak = file + ".bak-zhiyi-jump";
  if (!fs.existsSync(bak)) {
    try { fs.copyFileSync(file, bak); } catch { /* 备份失败也不拦安装 */ }
  }
}

function assetFiles(renderer) {
  const dir = path.join(renderer, "assets");
  try {
    return fs.readdirSync(dir).filter((n) => n.endsWith(".js")).map((n) => path.join(dir, n));
  } catch { return []; }
}

function escapeRe(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function findNavMatch(text) {
  let aliases = [];
  const imp = text.match(/import\{([^}]*)\}from"\.\/MediaPlaybackControls-[^"]+\.js"/);
  if (imp) {
    for (const part of imp[1].split(",")) {
      const p = part.trim();
      if (!p) continue;
      const bits = p.split(/\s+as\s+/);
      const al = bits.length === 2 ? bits[1].trim() : p;
      if (al && !aliases.includes(al)) aliases.push(al);
    }
  }
  const hits = [];
  for (const g of aliases) {
    for (const d of aliases) {
      if (g === d) continue;
      const rx = new RegExp("(?<![\\w$])" + escapeRe(g) + "\\(window,\\s*" + escapeRe(d) + "\\(\\)\\)", "g");
      for (const m of text.matchAll(rx)) {
        hits.push({ g, d, value: m[0], index: m.index });
      }
    }
  }
  if (hits.length === 1) return hits[0];
  if (hits.length > 1) return { ambiguous: true };
  const legacyCount = text.split(LEGACY_NAV).length - 1;
  if (legacyCount === 1) {
    return { g: "gs", d: "vs", value: LEGACY_NAV, index: text.indexOf(LEGACY_NAV) };
  }
  if (legacyCount > 1) return { ambiguous: true };
  return null;
}

function findTabMatch(text) {
  const rx = /return ([A-Za-z_$][A-Za-z0-9_$]*)\.uiSurfaceMode==="infinity"\?\1\.setChalkboardActivePage\([^()]*\):\1\.setCurrentTab\("chat"\),\{\.\.\./g;
  const ms = [...text.matchAll(rx)];
  if (ms.length === 1) return { value: ms[0][0], index: ms[0].index };
  if (ms.length > 1) return { ambiguous: true };
  return null;
}

function findStoreMatch(text) {
  let anchor = text.indexOf(TAB_MARK);
  if (anchor < 0) {
    const tm = findTabMatch(text);
    if (!tm || tm.ambiguous) return tm && tm.ambiguous ? { ambiguous: true } : null;
    anchor = text.indexOf(tm.value);
    if (anchor < 0) return null;
  }
  const rx = /function ([A-Za-z_$][A-Za-z0-9_$]*)\(([A-Za-z_$][A-Za-z0-9_$]*)=([A-Za-z_$][A-Za-z0-9_$]*),([A-Za-z_$][A-Za-z0-9_$]*)=([A-Za-z_$][A-Za-z0-9_$]*)\)\{/g;
  let best = null;
  for (const m of text.matchAll(rx)) {
    if (m.index >= anchor) break;
    best = m;
  }
  if (!best) return null;
  const seg = text.slice(best.index, anchor);
  if (!seg.includes("getState()")) return null;
  if (!seg.includes(".activeServerConnection")) return null;
  if (!seg.includes("async focus(")) return null;
  return { value: best[0], param: best[2], index: best.index };
}

function findPart(renderer, mark, finder) {
  const out = { patched: false, file: null, match: null, ambiguous: false, notFound: false };
  for (const file of assetFiles(renderer)) {
    const text = readText(file);
    if (text.includes(mark)) { out.patched = true; out.file = file; return out; }
    if (out.file) continue;
    const m = finder(text);
    if (m && m.ambiguous) { out.ambiguous = true; return out; }
    if (m) { out.file = file; out.match = m; }
  }
  if (!out.file) out.notFound = true;
  return out;
}

function inspect(renderer) {
  const nav = findPart(renderer, NAV_MARK, findNavMatch);
  const tab = findPart(renderer, TAB_MARK, findTabMatch);
  const store = findPart(renderer, STORE_MARK, findStoreMatch);
  const moduleOk = sameFile(srcScript, path.join(renderer, "modules", SCRIPT_NAME));
  const html = readText(path.join(renderer, "index.html"));
  const htmlOk = html.includes(TAG);
  const borrowed = html.includes(TAG_TIGEXING) && fs.existsSync(path.join(renderer, "modules", "tigexing-jump.js"));
  const parts = {
    navigator: nav.patched,
    skipTab: tab.patched,
    store: store.patched,
    module: moduleOk,
    html: htmlOk,
  };
  const bundlesReady = parts.navigator && parts.skipTab && parts.store;
  const unsupported = Boolean((nav.ambiguous || nav.notFound) || (tab.ambiguous || tab.notFound) || (store.ambiguous || store.notFound)) && !bundlesReady;
  const ok = bundlesReady && moduleOk && htmlOk;
  return {
    ok,
    bundlesReady,
    unsupported,
    borrowedFromTigexing: borrowed,
    mode: ok ? (borrowed ? "tigexing" : "self") : null,
    parts,
    nav, tab, store,
  };
}

function publicState(r) {
  return {
    ok: r.ok,
    bundlesReady: r.bundlesReady,
    unsupported: r.unsupported,
    borrowedFromTigexing: r.borrowedFromTigexing,
    mode: r.mode,
    parts: r.parts,
  };
}

function patchBundles(renderer) {
  const state = inspect(renderer);
  if (state.bundlesReady) return { ok: true };
  if (state.unsupported) {
    return {
      ok: false,
      error: state.nav.ambiguous || state.nav.notFound
        ? "navigator hook target not found"
        : state.tab.ambiguous || state.tab.notFound
          ? "skip-tab hook target not found"
          : "store hook target not found",
    };
  }
  if (state.nav.ambiguous || state.nav.notFound) return { ok: false, error: "navigator hook target not found" };
  if (state.tab.ambiguous || state.tab.notFound) return { ok: false, error: "skip-tab hook target not found" };
  if (state.store.ambiguous || state.store.notFound) return { ok: false, error: "store hook target not found" };

  // 1) 暴露导航器
  if (!state.nav.patched) {
    const file = state.nav.file;
    const text = readText(file);
    const v = state.nav.match.value;
    if (text.split(v).length - 1 !== 1) return { ok: false, error: "navigator hook target count changed" };
    backupOnce(file);
    const next = text.replace(v, `(window.__hanaSessionNavigator=${state.nav.match.d}(),${state.nav.match.g}(window,window.__hanaSessionNavigator))`);
    writeText(file, next);
  }

  // 2) focus() 的切页让它自己来（与提个醒共用同一个开关名，两个补丁能互相认出来）
  let tabNow = findPart(renderer, TAB_MARK, findTabMatch);
  if (!tabNow.patched) {
    const file = tabNow.file;
    const text = readText(file);
    const v = tabNow.match.value;
    if (!v.startsWith("return ") || !v.endsWith(",{...")) return { ok: false, error: "skip-tab hook shape unexpected" };
    if (text.split(v).length - 1 !== 1) return { ok: false, error: "skip-tab hook target count changed" };
    const expr = v.slice("return ".length, v.length - ",{...".length);
    backupOnce(file);
    writeText(file, text.replace(v, `return(window.__tigexingSkipTab?0:(${expr})),{...`));
  }

  // 3) 暴露宿主 store（切 Code 页 / 聊天页要用）
  let storeNow = findPart(renderer, STORE_MARK, findStoreMatch);
  if (!storeNow.patched) {
    const file = storeNow.file;
    const text = readText(file);
    const v = storeNow.match.value;
    if (text.split(v).length - 1 !== 1) return { ok: false, error: "store hook target count changed" };
    backupOnce(file);
    writeText(file, text.replace(v, v + `window.__hanaStore=${storeNow.match.param};`));
  }
  return { ok: true };
}

function installModule(renderer) {
  const modDir = path.join(renderer, "modules");
  fs.mkdirSync(modDir, { recursive: true });
  const dst = path.join(modDir, SCRIPT_NAME);
  if (!sameFile(srcScript, dst)) fs.copyFileSync(srcScript, dst);
  const htmlFile = path.join(renderer, "index.html");
  const html = readText(htmlFile);
  if (!html.includes(TAG)) {
    backupOnce(htmlFile);
    const next = html.includes("</body>")
      ? html.replace("</body>", `    ${TAG}\n</body>`)
      : html + `\n${TAG}\n`;
    writeText(htmlFile, next);
  }
}

function removeModule(renderer) {
  const file = path.join(renderer, "index.html");
  const html = readText(file);
  if (html.includes(TAG)) {
    let next = html.split(`    ${TAG}\n`).join("");
    next = next.split(TAG).join("");
    writeText(file, next);
  }
  try { fs.rmSync(path.join(renderer, "modules", SCRIPT_NAME), { force: true }); } catch { /* 忽略 */ }
}

function rendererDir() {
  const home = hanaHome();
  try {
    const target = JSON.parse(fs.readFileSync(path.join(home, "artifacts", "desktop-target.json"), "utf8")).current;
    if (target?.renderer?.versionDir) return { dir: target.renderer.versionDir, version: target.renderer.version };
  } catch { /* 回退：挑最新渲染层目录 */ }
  const root = path.join(home, "artifacts", "renderer");
  const dirs = fs.existsSync(root)
    ? fs.readdirSync(root).map((n) => path.join(root, n)).filter((d) => fs.existsSync(path.join(d, "index.html")))
    : [];
  if (!dirs.length) throw new Error("renderer directory not found");
  return { dir: dirs[0], version: path.basename(dirs[0]) };
}

function main() {
  const action = process.argv[2] || "check";
  const { dir, version } = rendererDir();
  if (action === "check") {
    const r = inspect(dir);
    return { action, rendererVersion: version, ...publicState(r) };
  }
  if (action === "install" || action === "install-module-only") {
    const before = inspect(dir);
    if (action === "install-module-only" && !before.bundlesReady) {
      return { action, rendererVersion: version, ...publicState(before), error: "跳转补丁还不在这版 Hana 里，需要在知意页面点一下安装" };
    }
    const patched = patchBundles(dir);
    if (!patched.ok) {
      const now = inspect(dir);
      return { action, rendererVersion: version, ...publicState(now), ok: false, error: patched.error };
    }
    installModule(dir);
    const after = inspect(dir);
    return { action, rendererVersion: version, ...publicState(after) };
  }
  if (action === "uninstall") {
    removeModule(dir);
    const after = inspect(dir);
    return { action, rendererVersion: version, ...publicState(after), ok: false };
  }
  throw new Error(`unknown action: ${action}`);
}

try {
  process.stdout.write(JSON.stringify(main()));
} catch (error) {
  process.stdout.write(JSON.stringify({ ok: false, error: String(error?.message || error) }));
  process.exitCode = 1;
}
