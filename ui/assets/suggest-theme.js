// suggest-theme.js — 输入框面板的整套配色跟着 Hana 当前主题走。
//
// 宿主主题样式表由 theme-report.js 挂到 link[data-host-theme] 上，加载会把
// 当前主题的 --bg / --bg-card / --accent / --text / --border 等变量写到 :root。
// 面板自己的变量（--primary、--card、--ink…）原本是一套固定暖奶油，这里等
// 宿主样式表就位后读出这些颜色，换算成面板变量写回 <html> 的行内样式。
// 拿不到宿主变量（本地预览、静态页）时什么都不写，CSS 里的暖奶油兜底继续生效。
//
// 深色主题的 --accent 是浅色，底色上的字、实心按钮上的字要按实际底色深浅翻过来。

import { hana } from './sdk.js';

const WHITE = { r: 255, g: 255, b: 255 };
const BLACK = { r: 0, g: 0, b: 0 };
const CONTRAST_ON_WHITE = 4.5;

// 我们写到 <html> 行内的变量名。--bg 不在这里：它跟宿主同名，
// 直接让宿主的 :root 值生效（兜底规则用了 :where，压不住宿主）。
export const MANAGED_VARS = [
  '--primary',
  '--primary-deep',
  '--primary-ink',
  '--primary-soft',
  '--primary-soft-2',
  '--pink',
  '--card',
  '--ink',
  '--muted',
  '--line',
  '--panel-shadow',
  '--warn',
];

export function parseThemeColor(input) {
  const text = String(input || '').trim();
  if (!text) return null;
  let match = /^#([0-9a-f]{3,8})$/i.exec(text);
  if (match) {
    let hex = match[1];
    if (hex.length === 3 || hex.length === 4) hex = hex.split('').map((c) => c + c).join('');
    if (hex.length !== 6 && hex.length !== 8) return null;
    return {
      r: parseInt(hex.slice(0, 2), 16),
      g: parseInt(hex.slice(2, 4), 16),
      b: parseInt(hex.slice(4, 6), 16),
      a: hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1,
    };
  }
  match = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\s*\)$/i.exec(text);
  if (!match) return null;
  const alpha = match[4] === undefined
    ? 1
    : match[4].endsWith('%') ? parseFloat(match[4]) / 100 : parseFloat(match[4]);
  return { r: Number(match[1]), g: Number(match[2]), b: Number(match[3]), a: Number.isFinite(alpha) ? alpha : 1 };
}

function flatten(color, backdrop) {
  const a = color.a === undefined ? 1 : Math.max(0, Math.min(1, color.a));
  if (a >= 1) return { r: color.r, g: color.g, b: color.b, a: 1 };
  return {
    r: color.r * a + backdrop.r * (1 - a),
    g: color.g * a + backdrop.g * (1 - a),
    b: color.b * a + backdrop.b * (1 - a),
    a: 1,
  };
}

function mix(color, backdrop, weight) {
  return {
    r: color.r * weight + backdrop.r * (1 - weight),
    g: color.g * weight + backdrop.g * (1 - weight),
    b: color.b * weight + backdrop.b * (1 - weight),
    a: 1,
  };
}

function rgb(color) {
  return `rgb(${Math.round(color.r)}, ${Math.round(color.g)}, ${Math.round(color.b)})`;
}

function rgba(color) {
  const a = color.a === undefined ? 1 : color.a;
  return `rgba(${Math.round(color.r)}, ${Math.round(color.g)}, ${Math.round(color.b)}, ${Number(a.toFixed(3))})`;
}

function luminance(color) {
  const channel = (value) => {
    const v = value / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
}

function contrast(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** 浅色主题的白字实心按钮：主色不够深就按比例压暗到白字至少 4.5:1。 */
function deepEnoughForWhite(color) {
  if (contrast(color, WHITE) >= CONTRAST_ON_WHITE) return color;
  let keep = 1;
  while (keep > 0 && contrast(mix(color, BLACK, keep), WHITE) < CONTRAST_ON_WHITE) keep -= 0.01;
  return mix(color, BLACK, Math.max(0, keep));
}

/**
 * 把宿主主题变量（字符串）换算成面板变量。
 * raw: { bg, card, accent, accentHover, text, muted, border, coral, shadow }
 * 缺 bg 或 accent 返回 null（说明宿主主题样式还没就位）。
 */
export function derivePanelPalette(raw) {
  const bgParsed = parseThemeColor(raw?.bg);
  const accentParsed = parseThemeColor(raw?.accent);
  if (!bgParsed || !accentParsed) return null;

  const bg = flatten(bgParsed, WHITE);
  const accent = flatten(accentParsed, bg);
  const accentHover = parseThemeColor(raw.accentHover);
  const cardParsed = parseThemeColor(raw.card);
  const textParsed = parseThemeColor(raw.text);
  const mutedParsed = parseThemeColor(raw.muted) || textParsed;
  const borderParsed = parseThemeColor(raw.border);
  const coralParsed = parseThemeColor(raw.coral) || { r: 232, g: 155, b: 176, a: 1 };
  const shadowParsed = parseThemeColor(raw.shadow);
  const isDark = luminance(bg) < 0.45;

  const deepSource = accentHover ? flatten(accentHover, bg) : accent;
  const deep = isDark ? deepSource : deepEnoughForWhite(deepSource);
  const inkOnAccent = isDark ? bg : WHITE;
  const softWeight = isDark ? 0.17 : 0.12;
  const soft2Weight = isDark ? 0.28 : 0.20;
  const text = textParsed ? flatten(textParsed, bg) : (isDark ? WHITE : BLACK);
  const muted = mutedParsed ? flatten(mutedParsed, bg) : mix(text, bg, 0.62);
  const line = borderParsed ? flatten(borderParsed, bg) : mix(text, bg, 0.16);

  const palette = {
    '--primary': rgb(accent),
    '--primary-deep': rgb(deep),
    '--primary-ink': rgb(inkOnAccent),
    '--primary-soft': rgb(mix(accent, bg, softWeight)),
    '--primary-soft-2': rgb(mix(accent, bg, soft2Weight)),
    '--pink': rgb(flatten(coralParsed, bg)),
    '--card': rgb(cardParsed ? flatten(cardParsed, bg) : bg),
    '--ink': rgb(text),
    '--muted': rgb(muted),
    '--line': rgb(line),
    '--panel-shadow': isDark ? 'none' : `0 1px 2px ${shadowParsed ? rgba(shadowParsed) : 'rgba(0, 0, 0, 0.06)'}`,
    '--warn': isDark ? '#e0a341' : '#b8730b',
  };
  return palette;
}

function readHostVars() {
  const style = getComputedStyle(document.documentElement);
  const read = (name) => style.getPropertyValue(name).trim();
  return {
    bg: read('--bg'),
    card: read('--bg-card'),
    accent: read('--accent'),
    accentHover: read('--accent-hover'),
    text: read('--text'),
    muted: read('--text-muted') || read('--text-light'),
    border: read('--border'),
    coral: read('--coral'),
    shadow: read('--shadow'),
  };
}

/** 读一次宿主主题变量写进面板变量；宿主样式表还没到就返回 false。 */
export function applyHostPalette() {
  const palette = derivePanelPalette(readHostVars());
  if (!palette) return false;
  const root = document.documentElement;
  for (const [name, value] of Object.entries(palette)) root.style.setProperty(name, value);
  root.dataset.panelPalette = 'host';
  return true;
}

let paletteApplyQueued = false;
/** 把多次变更并成一轮；等浏览器/fetch 把新样式真正写进去后再读计算值。 */
function scheduleApply() {
  if (paletteApplyQueued) return;
  paletteApplyQueued = true;
  setTimeout(() => {
    paletteApplyQueued = false;
    applyHostPalette();
  }, 0);
}

/**
 * 等宿主主题样式表挂上后同步面板配色；之后宿主换主题时样式表 href 会变，
 * 重新加载完成会再触发 link 的 load 事件，跟着再同步一遍。
 */
export function followPanelPalette() {
  const link = document.querySelector('link[data-host-theme="true"]');
  if (link) {
    link.addEventListener('load', scheduleApply);
    if (link.sheet) scheduleApply();
  }

  // 宿主 SDK 自己还会往 head 里塞一份 <style data-hana-theme-style>，而且它在
  // link 后面，同名 :root 变量谁在后面谁赢。换主题时这两份更新有先后，
  // 只盯着 link 的 load 可能读到 SDK 还没换掉的旧变量（黑底配亮卡片就是这么来的）。
  // 直接盯住 head：SDK 把新样式写进去的那一刻再算一遍，先后顺序怎么变都不会卡住。
  if (typeof MutationObserver === 'function' && document.head) {
    const observer = new MutationObserver(scheduleApply);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
  }

  // 订阅宿主主题事件：收到后先排一次，后续还有样式表/样式标签的观察兜底。
  try {
    hana.theme?.subscribe?.(scheduleApply);
  } catch {
    // 拿不到订阅也不影响样式表加载时的同步。
  }

  let tries = 0;
  const retry = () => {
    if (applyHostPalette()) return;
    if (tries++ < 40) setTimeout(retry, 50);
  };
  retry();
}
