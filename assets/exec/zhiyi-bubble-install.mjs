// 知意 · 消息气泡安装执行器（独立进程）
//
// 为什么要有这个文件：App 自己的进程跑在 Node 权限模型里，只能写自己的 dataDir，
// 碰不到 Hana 的 renderer 目录。所以 App 只负责「发现没了 / 要更新」，
// 真正的安装交给这个独立进程——它启动时自带 --allow-fs-read/write。
//
// 装什么：
//   renderer/themes/zhiyi-bubbles.css          （气泡皮肤样式表，来自知意 assets/bubbles-host.css）
//   renderer/themes/zhiyi-bubbles/…            （样式表引用的气泡素材，来自知意 assets/bubbles/）
//   renderer/modules/zhiyi-bubbles.js          （属性同步小脚本，来自知意 assets/renderer/zhiyi-bubbles.js）
//   index.html / quick-chat.html 里各加一行 <link> 和一行 <script>（都带 data-zhiyi-bubbles="1" 标记）
//
// 用法（由 App 或人手调用）：
//   node --permission --allow-fs-read=<hanaHome> --allow-fs-write=<hanaHome> zhiyi-bubble-install.mjs check
//   ... install / uninstall

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, "..", "..");
const srcCss = path.join(appRoot, "assets", "bubbles-host.css");
const srcAssets = path.join(appRoot, "assets", "bubbles");
const srcScript = path.join(appRoot, "assets", "renderer", "zhiyi-bubbles.js");

const CSS_NAME = "zhiyi-bubbles.css";
const ASSET_DIR_NAME = "zhiyi-bubbles";
const SCRIPT_NAME = "zhiyi-bubbles.js";
const MARK = 'data-zhiyi-bubbles="1"';
const LINK_TAG = `<link rel="stylesheet" href="themes/${CSS_NAME}" ${MARK}>`;
const SCRIPT_TAG = `<script src="modules/${SCRIPT_NAME}" ${MARK}></script>`;
const HTML_FILES = ["index.html", "quick-chat.html"];

function hanaHome() {
  if (process.env.HANA_HOME) return path.resolve(process.env.HANA_HOME);
  // 执行器在 <hanaHome>/apps/<id>/assets/exec 下，从 appRoot 上推两级
  return path.resolve(appRoot, "..", "..");
}

async function main() {
  const action = process.argv[2] || "check";
  const hana = hanaHome();
  const target = JSON.parse(fs.readFileSync(path.join(hana, "artifacts", "desktop-target.json"), "utf8")).current;
  const renderer = target.renderer.versionDir;
  const rendererVersion = target.renderer.version;

  if (action === "check") {
    const status = inspect(renderer);
    return { ok: status.ok, action, rendererVersion, ...status };
  }
  if (action === "install") {
    const before = inspect(renderer);
    if (before.ok) return { ok: true, action, changed: false, rendererVersion };
    install(renderer);
    const after = inspect(renderer);
    return { ok: after.ok, action, changed: true, rendererVersion, after: { rendererVersion } };
  }
  if (action === "uninstall") {
    uninstall(renderer);
    return { ok: true, action, changed: true, rendererVersion };
  }
  throw new Error(`unknown action: ${action}`);
}

function inspect(renderer) {
  const css = path.join(renderer, "themes", CSS_NAME);
  const assetsDir = path.join(renderer, "themes", ASSET_DIR_NAME);
  const script = path.join(renderer, "modules", SCRIPT_NAME);
  let ok = fs.existsSync(css) && fs.existsSync(assetsDir) && fs.existsSync(script);
  if (ok) {
    try {
      // 源样式变了（知意更新）也算没装好
      if (fs.statSync(css).size !== fs.statSync(srcCss).size) ok = false;
    } catch { ok = false; }
  }
  if (ok) {
    for (const name of HTML_FILES) {
      try {
        const html = fs.readFileSync(path.join(renderer, name), "utf8");
        if (!html.includes(LINK_TAG) || !html.includes(SCRIPT_TAG)) { ok = false; break; }
      } catch { ok = false; break; }
    }
  }
  return { ok, renderer };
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
  const html = fs.readFileSync(file, "utf8");
  if (on) {
    const lines = html.split("\n");
    let next = html;
    if (!html.includes(LINK_TAG)) {
      if (!html.includes("</head>")) return;
      next = next.replace("</head>", `    ${LINK_TAG}\n</head>`);
    }
    if (!html.includes(SCRIPT_TAG)) {
      if (!next.includes("</head>")) return;
      next = next.replace("</head>", `    ${SCRIPT_TAG}\n</head>`);
    }
    if (next !== html) fs.writeFileSync(file, next, "utf8");
    void lines;
  } else {
    const kept = html.split("\n").filter((line) => !line.includes(MARK)).join("\n");
    if (kept !== html) fs.writeFileSync(file, kept, "utf8");
  }
}

function install(renderer) {
  const themes = path.join(renderer, "themes");
  fs.mkdirSync(themes, { recursive: true });
  fs.copyFileSync(srcCss, path.join(themes, CSS_NAME));
  copyDir(srcAssets, path.join(themes, ASSET_DIR_NAME));
  fs.mkdirSync(path.join(renderer, "modules"), { recursive: true });
  fs.copyFileSync(srcScript, path.join(renderer, "modules", SCRIPT_NAME));
  for (const name of HTML_FILES) {
    const file = path.join(renderer, name);
    if (fs.existsSync(file)) patchHtml(file, true);
  }
}

function uninstall(renderer) {
  for (const name of HTML_FILES) {
    const file = path.join(renderer, name);
    if (fs.existsSync(file)) patchHtml(file, false);
  }
  for (const p of [
    path.join(renderer, "themes", CSS_NAME),
    path.join(renderer, "modules", SCRIPT_NAME),
  ]) { try { fs.rmSync(p, { force: true }); } catch { /* 忽略 */ } }
  try { fs.rmSync(path.join(renderer, "themes", ASSET_DIR_NAME), { recursive: true, force: true }); } catch { /* 忽略 */ }
}

main().then((result) => {
  process.stdout.write(JSON.stringify(result));
}).catch((error) => {
  process.stdout.write(JSON.stringify({ ok: false, error: String(error?.message || error) }));
  process.exitCode = 1;
});
