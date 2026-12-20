// 知意 · 消息气泡安装执行器（独立进程）
//
// 为什么要有这个文件：App 自己的进程跑在 Node 权限模型里，只能写自己的 dataDir，
// 碰不到 Hana 的 renderer 目录。所以 App 只负责「发现没了 / 要更新」，真正的安装交给这个独立进程——它启动时自带 --allow-fs-read/write。
//
// 装什么：
//   renderer/themes/zhiyi-bubbles.css          （气泡皮肤样式表，来自知意 assets/bubbles-host.css）
//   renderer/themes/zhiyi-bubbles/…            （样式表引用的气泡素材，来自知意 ui/assets/bubble-art/）
//   renderer/themes/zy-reactions/…             （右键贴表情的茶话会图，来自知意 ui/assets/reactions/）
//   renderer/modules/zhiyi-bubbles.js          （属性同步小脚本，来自知意 assets/renderer/zhiyi-bubbles.js）
//   index.html / quick-chat.html 里各加一行 <link> 和一行 <script>（都带 data-zhiyi-bubbles="1" 标记）
//   闲聊页的 VoiceCallStage-*.js 里给 fi(e,t,a) 包一层右键回应钩子（带 __zyFiOrig 标记，可还原）
//
// 用法（由 App 或人手调用）：
//   node --permission --allow-fs-read=<hanaHome> --allow-fs-write=<hanaHome> zhiyi-bubble-install.mjs check
//   ... install / uninstall

import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, "..", "..");
const srcCss = path.join(appRoot, "assets", "bubbles-host.css");
// 气泡素材和贴表情素材都只有一份：设置页样张和安装器共用 ui/assets/ 里的那份，包里不再存两份
const srcAssets = path.join(appRoot, "ui", "assets", "bubble-art");
const srcScript = path.join(appRoot, "assets", "renderer", "zhiyi-bubbles.js");
const srcReactions = path.join(appRoot, "ui", "assets", "reactions");

const CSS_NAME = "zhiyi-bubbles.css";
const ASSET_DIR_NAME = "zhiyi-bubbles";
const REACTION_DIR_NAME = "zy-reactions";
const SCRIPT_NAME = "zhiyi-bubbles.js";
const MARK = 'data-zhiyi-bubbles="1"';
const LINK_TAG = `<link rel="stylesheet" href="themes/${CSS_NAME}" ${MARK}>`;
const SCRIPT_TAG = `<script src="modules/${SCRIPT_NAME}" ${MARK}></script>`;
const HTML_FILES = ["index.html", "quick-chat.html"];

// 闲聊页右键回应宿主的锚点（混淆后的 bundle 里写死的函数形状）
const FI_HEAD = "function fi(e,t,a){";
const CP_HEAD = "}function cp(e){";
const ORIG_HEAD = "function __zyFiOrig(e,t,a){";
const PATCH_HEAD = "function fi(e,t,a){var H=window.__zyReactions;";

function hanaHome() {
  if (process.env.HANA_HOME) return path.resolve(process.env.HANA_HOME);
  // 执行器在 <hanaHome>/apps/<id>/assets/exec 下，从 appRoot 上推两级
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

function listFiles(dir, base = dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) listFiles(full, base, out);
    else out.push(path.relative(base, full).split(path.sep).join("/"));
  }
  return out;
}

function sameDir(src, dst) {
  let a, b;
  try {
    a = listFiles(src).sort();
    b = listFiles(dst).sort();
  } catch { return false; }
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
    if (!sameFile(path.join(src, a[i]), path.join(dst, b[i]))) return false;
  }
  return true;
}

// 找闲聊右键菜单 bundle（VoiceCallStage-*.js）：里面有一段 fi(e,t,a) 建快捷回应列表。
// 返回 [{ file, text, patched }]；找不到锚点就是空数组（当前 Hana 版本认不出）。
function reactionBundles(renderer) {
  const dir = path.join(renderer, "assets");
  let names = [];
  try { names = fs.readdirSync(dir).filter((n) => n.endsWith(".js")); } catch { return []; }
  const out = [];
  for (const name of names) {
    const file = path.join(dir, name);
    let text;
    try { text = fs.readFileSync(file, "utf8"); } catch { continue; }
    if (!text.includes(FI_HEAD) || !text.includes(CP_HEAD)) continue;
    out.push({ file, text, patched: text.includes(ORIG_HEAD) });
  }
  return out;
}

// patched / unpatched / unsupported
function patchState(renderer) {
  const bundles = reactionBundles(renderer);
  if (bundles.length === 0) return "unsupported";
  return bundles.every((b) => b.patched) ? "patched" : "unpatched";
}

function patchedText(text) {
  const start = text.indexOf(FI_HEAD);
  const endKey = text.indexOf(CP_HEAD, start);
  if (start < 0 || endKey < 0) return null;
  const original = text.slice(start, endKey + 1);
  const wrapped = original.replace(FI_HEAD, ORIG_HEAD) +
    "function fi(e,t,a){" +
    "var H=window.__zyReactions;" +
    "if(H&&H.build&&e&&e.canReact){try{" +
    "var send=function(c){var cur=((e.reactions||[]).filter(function(r){return r&&r.actor==='user';})[0]||{}).emoji||null;Dn(e.agentId,e.sourceEntryId,cur===c?null:c);};" +
    "var r=H.build(e,t,a,send,function(){return __zyFiOrig(e,t,a);});" +
    "if(Array.isArray(r))return r;" +
    "}catch(err){}}" +
    "return __zyFiOrig(e,t,a);}";
  return text.slice(0, start) + wrapped + text.slice(endKey + 1);
}

function restoredText(text) {
  const i = text.indexOf(ORIG_HEAD);
  if (i < 0) return text;
  const w = text.indexOf(PATCH_HEAD, i);
  if (w < 0) return text;
  const e = text.indexOf(CP_HEAD, w);
  if (e < 0) return text;
  const body = text.slice(i + ORIG_HEAD.length, w);
  return text.slice(0, i) + FI_HEAD + body + text.slice(e + 1);
}

function patchReactionBundles(renderer) {
  let changed = false;
  for (const item of reactionBundles(renderer)) {
    if (item.patched) continue;
    const next = patchedText(item.text);
    if (!next) continue;
    fs.writeFileSync(item.file, next, "utf8");
    changed = true;
  }
  return changed;
}

function unpatchReactionBundles(renderer) {
  let changed = false;
  for (const item of reactionBundles(renderer)) {
    if (!item.patched) continue;
    const next = restoredText(item.text);
    if (next === item.text) continue;
    fs.writeFileSync(item.file, next, "utf8");
    changed = true;
  }
  return changed;
}

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, entry.name);
    const b = path.join(to, entry.name);
    if (entry.isDirectory()) copyDir(a, b);
    else fs.copyFileSync(a, b);
  }
}

function patchHtml(file, on) {
  if (!fs.existsSync(file)) return false;
  const html = fs.readFileSync(file, "utf8");
  let next = html;
  if (on) {
    if (!next.includes(LINK_TAG)) {
      if (!next.includes("</head>")) return false;
      next = next.replace("</head>", `    ${LINK_TAG}\n</head>`);
    }
    if (!next.includes(SCRIPT_TAG)) {
      if (!next.includes("</head>")) return false;
      next = next.replace("</head>", `    ${SCRIPT_TAG}\n</head>`);
    }
  } else {
    // 只拆掉我们插的那两段（连同缩进和换行），不整行删，免得把单行 HTML 一起带走
    next = next.split(`    ${LINK_TAG}\n`).join("");
    next = next.split(`    ${SCRIPT_TAG}\n`).join("");
    next = next.split(LINK_TAG).join("");
    next = next.split(SCRIPT_TAG).join("");
  }
  if (next !== html) fs.writeFileSync(file, next, "utf8");
  return true;
}

function inspect(renderer) {
  const cssOk = sameFile(srcCss, path.join(renderer, "themes", CSS_NAME));
  const assetsOk = sameDir(srcAssets, path.join(renderer, "themes", ASSET_DIR_NAME));
  const reactionsOk = sameDir(srcReactions, path.join(renderer, "themes", REACTION_DIR_NAME));
  const scriptOk = sameFile(srcScript, path.join(renderer, "modules", SCRIPT_NAME));
  let htmlOk = true;
  for (const name of HTML_FILES) {
    try {
      const html = fs.readFileSync(path.join(renderer, name), "utf8");
      if (!html.includes(LINK_TAG) || !html.includes(SCRIPT_TAG)) { htmlOk = false; break; }
    } catch { htmlOk = false; break; }
  }
  const patch = patchState(renderer);
  const baseOk = cssOk && assetsOk && reactionsOk && scriptOk && htmlOk;
  return {
    ok: baseOk && patch === "patched",
    baseOk,
    patch,
    checks: { cssOk, assetsOk, reactionsOk, scriptOk, htmlOk },
  };
}

function install(renderer) {
  const before = inspect(renderer);
  if (before.ok) return { changed: false, ...before };
  const themes = path.join(renderer, "themes");
  fs.mkdirSync(themes, { recursive: true });

  const dstCss = path.join(themes, CSS_NAME);
  if (!sameFile(srcCss, dstCss)) fs.copyFileSync(srcCss, dstCss);

  const dstAssets = path.join(themes, ASSET_DIR_NAME);
  if (!sameDir(srcAssets, dstAssets)) {
    try { fs.rmSync(dstAssets, { recursive: true, force: true }); } catch { /* 下面会重建 */ }
    copyDir(srcAssets, dstAssets);
  }

  const dstReactions = path.join(themes, REACTION_DIR_NAME);
  if (!sameDir(srcReactions, dstReactions)) {
    try { fs.rmSync(dstReactions, { recursive: true, force: true }); } catch { /* 下面会重建 */ }
    copyDir(srcReactions, dstReactions);
  }

  fs.mkdirSync(path.join(renderer, "modules"), { recursive: true });
  const dstScript = path.join(renderer, "modules", SCRIPT_NAME);
  if (!sameFile(srcScript, dstScript)) fs.copyFileSync(srcScript, dstScript);

  for (const name of HTML_FILES) patchHtml(path.join(renderer, name), true);
  patchReactionBundles(renderer);
  return { changed: true, ...inspect(renderer) };
}

function uninstall(renderer) {
  for (const name of HTML_FILES) patchHtml(path.join(renderer, name), false);
  unpatchReactionBundles(renderer);
  for (const p of [
    path.join(renderer, "themes", CSS_NAME),
    path.join(renderer, "modules", SCRIPT_NAME),
  ]) { try { fs.rmSync(p, { force: true }); } catch { /* 忽略 */ } }
  for (const p of [
    path.join(renderer, "themes", ASSET_DIR_NAME),
    path.join(renderer, "themes", REACTION_DIR_NAME),
  ]) { try { fs.rmSync(p, { recursive: true, force: true }); } catch { /* 忽略 */ } }

  const after = inspect(renderer);
  const htmlMarked = HTML_FILES.filter((name) => {
    try { return fs.readFileSync(path.join(renderer, name), "utf8").includes(MARK); } catch { return false; }
  });
  const leftover = [];
  if (after.checks.cssOk) leftover.push("themes/" + CSS_NAME);
  if (after.checks.assetsOk) leftover.push("themes/" + ASSET_DIR_NAME);
  if (after.checks.reactionsOk) leftover.push("themes/" + REACTION_DIR_NAME);
  if (after.checks.scriptOk) leftover.push("modules/" + SCRIPT_NAME);
  if (htmlMarked.length) leftover.push(...htmlMarked);
  if (after.patch === "patched") leftover.push("闲聊菜单补丁");
  return { ...after, ok: leftover.length === 0, cleaned: leftover.length === 0, leftover };
}

async function main() {
  const action = process.argv[2] || "check";
  const hana = hanaHome();
  const target = JSON.parse(fs.readFileSync(path.join(hana, "artifacts", "desktop-target.json"), "utf8")).current;
  const renderer = target.renderer.versionDir;
  const rendererVersion = target.renderer.version;

  if (action === "check") {
    return { action, rendererVersion, renderer, ...inspect(renderer) };
  }
  if (action === "install") {
    return { action, rendererVersion, renderer, ...install(renderer) };
  }
  if (action === "uninstall") {
    return { action, rendererVersion, renderer, ...uninstall(renderer) };
  }
  throw new Error(`unknown action: ${action}`);
}

main().then((result) => {
  process.stdout.write(JSON.stringify(result));
}).catch((error) => {
  process.stdout.write(JSON.stringify({ ok: false, error: String(error?.message || error) }));
  process.exitCode = 1;
});
