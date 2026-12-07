// panel-layout.js — 新骨架的交互层：左栏切页、概览总开关、打开页面自动开球。
//
// 这里不重写任何设置逻辑。概览上的拨杆只是去点对应页面里那个真实控件，
// 让 panel.js 本来那套保存流程照常跑，避免两套状态各说各话。

import { hana } from './sdk.js';

const VIEW_KEY = 'zhiyiPanelView';
const BALL_AUTO_KEY = 'ballAutoOpenOnPage';

const railItems = [...document.querySelectorAll('.rail-item[data-view]')];
const views = [...document.querySelectorAll('.view')];
const channel = ('BroadcastChannel' in window) ? new BroadcastChannel('zhiyi-panel-view') : null;

/* ── 切页 ── */
function showView(id, { focus = false } = {}) {
  if (!views.some((view) => view.id === `view-${id}`)) id = 'overview';
  for (const item of railItems) {
    item.setAttribute('aria-current', item.dataset.view === id ? 'page' : 'false');
  }
  for (const view of views) {
    view.classList.toggle('on', view.id === `view-${id}`);
  }
  try { localStorage.setItem(VIEW_KEY, id); } catch {}
  channel?.postMessage({ view: id, from: 'panel' });
  document.querySelector('.workspace')?.scrollTo({ top: 0 });
  if (id === 'overview') syncOverview();
  if (focus) document.querySelector(`.rail-item[data-view="${id}"]`)?.focus();
  window.dispatchEvent(new CustomEvent('zhiyi:view-change', { detail: { view: id } }));
}

for (const item of railItems) {
  item.addEventListener('click', () => showView(item.dataset.view));
}

// 左栏（nav.html）点一下，主页面跟着切。只认 nav 发来的，避开自己广播回来那圈。
channel?.addEventListener('message', (event) => {
  const view = event.data?.view;
  if (event.data?.from === 'nav' && typeof view === 'string' && view) showView(view);
});
window.addEventListener('message', (event) => {
  if (event.data?.type === 'zhiyi-view' && typeof event.data.view === 'string') showView(event.data.view);
});

/* ── 概览：读真实控件，点一下就转过去 ── */
const ov = {
  ask: () => pressedValue('#ask-display'),
  rec: () => pressedValue('#rec-display'),
  summary: () => toggleValue('#summary-enabled'),
  voice: () => pressedValue('#voice-enabled'),
};

// 各处分段的「开」值不统一（推荐用的是 ball），所以只看 off，其余一律算开。
function pressedValue(selector) {
  const host = document.querySelector(selector);
  if (!host) return null;
  const active = host.querySelector('button[aria-pressed="true"]');
  if (!active) return null;
  return active.dataset.value !== 'off';
}

// 拨杆的状态只能从控件身上读，不在别处另存一份。
// 只判元素在不在，不看 disabled：保存那一秒它也会临时灰上，
// 那颗拨杆自己已经先画成新值了，别让概览跟着闪。
function toggleValue(selector) {
  const el = document.querySelector(selector);
  if (!el) return null;
  return el.classList.contains('on');
}

// 拨杆的状态只落在两处：.on 给样式看，aria-checked 给读屏看。所有拨杆都走这里，
// 别再单写 classList.toggle('on')，否则读屏那一半会漏掉。
function paintToggle(el, on) {
  if (!el) return;
  el.classList.toggle('on', on === true);
  el.setAttribute('aria-checked', String(on === true));
}

function toggleOn(el) {
  return el?.classList.contains('on') === true;
}

const OVERVIEW_MAP = [
  { key: 'ask', row: 'ov-ask' },
  { key: 'rec', row: 'ov-rec' },
  { key: 'summary', row: 'ov-summary' },
  { key: 'voice', row: 'ov-voice' },
];

function syncOverview() {
  for (const { key, row } of OVERVIEW_MAP) {
    const el = document.querySelector(`#${row}`);
    if (!el) continue;
    const value = ov[key]();
    const tg = el.querySelector('.zy-tg');
    const ready = value !== null;
    el.classList.toggle('is-off', value === false);
    if (tg) {
      paintToggle(tg, value === true);
      tg.disabled = !ready;
      tg.title = ready ? '' : '还没读到这个设置';
    }
  }
  // 关机不是常驻开关，只看它现在是不是在守着。
  const sgRow = document.querySelector('#ov-sleep');
  if (sgRow) {
    sgRow.classList.toggle('is-off', !sleepWatching);
    const go = sgRow.querySelector('.zy-ov-go');
    if (go) go.textContent = sleepWatching ? '关机中 · 去看看' : '去看看';
    paintSleepAction();
  }
}

function clickReal(selector, value) {
  const host = document.querySelector(selector);
  const button = host?.querySelector(`button[data-value="${value}"]`);
  if (!button || button.disabled) return false;
  button.click();
  return true;
}

const OVERVIEW_ACTIONS = {
  ask: () => clickReal('#ask-display', ov.ask() ? 'off' : 'on'),
  // 推荐那条开着的时候用的是「在球里展示」，关掉就是 off；再打开回到 ball。
  rec: () => clickReal('#rec-display', ov.rec() ? 'off' : 'ball'),
  summary: () => {
    const toggle = document.querySelector('#summary-enabled');
    if (!toggle || toggle.disabled) return false;
    toggle.click();
    return true;
  },
  voice: () => clickReal('#voice-enabled', ov.voice() ? 'off' : 'on'),
};

for (const { key, row } of OVERVIEW_MAP) {
  const el = document.querySelector(`#${row}`);
  if (!el) continue;
  const run = (event) => {
    event.preventDefault();
    OVERVIEW_ACTIONS[key]?.();
    // 让 panel.js 的异步保存先落地，再回读一次真实状态
    setTimeout(syncOverview, 450);
  };
  el.addEventListener('click', run);
  el.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') run(event);
  });
}

// 总览的读取与保存都发生在 panel.js，那边画完会悄一声；概览这颗拨杆跟着重画。
// 不监听的话，页面加载早于设置读取完成时，概览会一直停在「关」。
window.addEventListener('zhiyi:summary-state', syncOverview);

document.querySelector('#ov-sleep')?.addEventListener('click', () => showView('auto'));
document.querySelector('#ov-sleep')?.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' || event.key === ' ') showView('auto');
});

/* ── 概览上的关机按钮：点一下就直接挂上，不用先去另一页 ── */
let sleepWatching = false;
const sleepAction = document.querySelector('#ov-sleep-action');

function paintSleepAction() {
  if (!sleepAction) return;
  sleepAction.textContent = sleepWatching ? '取消关机' : '开启关机';
  sleepAction.dataset.armed = sleepWatching ? '1' : '0';
  sleepAction.title = sleepWatching ? '取消这次关机' : '开启以后，全部停下来就关掉电脑';
}

sleepAction?.addEventListener('click', async (event) => {
  // 按钮在整行里面，不拦住就会连着“去看看”一起跳页。
  event.stopPropagation();
  sleepAction.disabled = true;
  const previous = sleepAction.textContent;
  sleepAction.textContent = sleepWatching ? '正在撤…' : '正在挂…';
  try {
    const path = sleepWatching ? '/sleep-guard/cancel' : '/sleep-guard/arm';
    const response = await hana.api.fetch(path, { method: 'POST' });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload?.ok !== true) throw new Error(payload?.error || '没成，再试一次。');
    await new Promise((resolve) => setTimeout(resolve, 400));
    await refreshSleepState();
  } catch (error) {
    sleepAction.textContent = previous;
    sleepAction.title = error?.message || '没成，再试一次。';
  } finally {
    sleepAction.disabled = false;
  }
});

// 概览上的状态自己读，不依赖另一页的文本。
async function refreshSleepState() {
  try {
    const response = await hana.api.fetch('/sleep-guard');
    const snapshot = await response.json();
    sleepWatching = snapshot?.armed === true;
    const sgRow = document.querySelector('#ov-sleep');
    sgRow?.classList.toggle('is-off', !sleepWatching);
    const go = sgRow?.querySelector('.zy-ov-go');
    if (go) go.textContent = sleepWatching ? '关机中 · 去看看' : '去看看';
    paintSleepAction();
  } catch {
    // 读不到就维持现状，不要把按钮弄乱
  }
}

// 停在概览上时，状态变了要跟着变（球可能被别处开关）。
setInterval(() => {
  if (document.querySelector('#view-overview')?.classList.contains('on')) syncOverview();
}, 3000);

// 关机状态跟别的开关不一样，自己拉一次，以免错过另一边动的时机。
setInterval(() => {
  if (document.querySelector('#view-overview')?.classList.contains('on')) void refreshSleepState();
}, 6000);

/* ── 打开页面自动开球 ── */
let manualBallOff = false;
let autoKickDone = false;

// 页头那个传音樱胶囊就是真开关（开关动作归 panel.js），这里只记一笔
// 「这次是不是手动关的」，免得切回窗口时又被「自动开球」拉起来。
document.querySelector('#ball-toggle')?.addEventListener('click', (event) => {
  manualBallOff = event.currentTarget.getAttribute('aria-pressed') === 'true';
});

async function readAutoOpen() {
  try {
    const response = await hana.api.fetch('/ball-auto-open');
    if (!response.ok) return false;
    const payload = await response.json();
    return payload?.enabled === true;
  } catch {
    return false;
  }
}

async function writeAutoOpen(enabled) {
  const response = await hana.api.fetch('/ball-auto-open', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ enabled }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload?.ok === false) throw new Error(payload?.error || '没存上');
  return payload?.enabled === true;
}

const autoToggle = document.querySelector('#ball-auto-open');

async function paintAutoToggle() {
  if (!autoToggle) return;
  paintToggle(autoToggle, await readAutoOpen());
}

async function announceAutoOpen() {
  const note = document.querySelector('#ball-auto-open-status');
  if (!note) return;
  try {
    note.textContent = (await readAutoOpen())
      ? '开着：下次进这个页面会顺手把球亮起来。'
      : '关着：进这个页面不会动球，要用请自己开。';
  } catch {
    note.textContent = '';
  }
}

autoToggle?.addEventListener('click', async () => {
  const next = !toggleOn(autoToggle);
  paintToggle(autoToggle, next);
  try {
    await writeAutoOpen(next);
  } catch (error) {
    paintToggle(autoToggle, !next);
    const note = document.querySelector('#ball-auto-open-status');
    if (note) note.textContent = String(error?.message || '没存上，再点一次。');
    return;
  }
  await announceAutoOpen();
});

/* ── 全屏时弹窗也浮上来 ── */
// 关着的时候，球在全屏应用面前会自已躲起来，有事要弹的窗也一起让到后面；
// 开着就一律压在最上面，打游戏、看视频也能看到。
const popupToggle = document.querySelector('#popup-on-top');

async function readPopupOnTop() {
  try {
    const response = await hana.api.fetch('/popup-on-top');
    if (!response.ok) return false;
    const payload = await response.json();
    return payload?.enabled === true;
  } catch {
    return false;
  }
}

async function writePopupOnTop(enabled) {
  const response = await hana.api.fetch('/popup-on-top', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ enabled }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload?.ok === false) throw new Error(payload?.error || '没存上');
  return payload?.enabled === true;
}

async function paintPopupToggle() {
  if (!popupToggle) return;
  paintToggle(popupToggle, await readPopupOnTop());
}

popupToggle?.addEventListener('click', async () => {
  const next = !toggleOn(popupToggle);
  paintToggle(popupToggle, next);
  try {
    await writePopupOnTop(next);
  } catch {
    paintToggle(popupToggle, !next);
  }
});

void paintPopupToggle();

/* ── 全屏时先别关机 ── */
// 开着：守门人每轮采样前先问探针「他是不是在全屏」，是就把这次当忙，不进倒计时；
// 倒计时走完那一刻正在全屏，也会撤回来。关着：一次都不问，跟没这功能一样。
const fullscreenToggle = document.querySelector('#fullscreen-guard');

async function readFullscreenGuard() {
  try {
    const response = await hana.api.fetch('/fullscreen-guard');
    if (!response.ok) return { enabled: true, supported: true, describe: '' };
    const payload = await response.json();
    return {
      enabled: payload?.enabled !== false,
      supported: payload?.supported !== false,
      describe: String(payload?.describe || ''),
    };
  } catch {
    return { enabled: true, supported: true, describe: '' };
  }
}

async function writeFullscreenGuard(enabled) {
  const response = await hana.api.fetch('/fullscreen-guard', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ enabled }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload?.ok === false) throw new Error(payload?.error || '没存上');
  return payload?.enabled === true;
}

async function paintFullscreenToggle() {
  if (!fullscreenToggle) return;
  const state = await readFullscreenGuard();
  paintToggle(fullscreenToggle, state.enabled);
  // 判定拿不到时把开关置灰，免得人以为开着就真的在保护。
  if (!state.supported) {
    fullscreenToggle.disabled = true;
    fullscreenToggle.setAttribute('aria-label', '这个平台不支持全屏判定');
  }
}

fullscreenToggle?.addEventListener('click', async () => {
  const next = !toggleOn(fullscreenToggle);
  paintToggle(fullscreenToggle, next);
  try {
    await writeFullscreenGuard(next);
  } catch {
    paintToggle(fullscreenToggle, !next);
  }
});

void paintFullscreenToggle();

async function kickBallIfWanted() {
  if (manualBallOff || autoKickDone) return;
  autoKickDone = true;
  try {
    if (!(await readAutoOpen())) return;
    const status = await hana.api.fetch('/ball/status');
    const state = await status.json().catch(() => ({}));
    if (state?.running === true || state?.stopping === true) return;
    await hana.api.fetch('/ball/start', { method: 'POST' });
  } catch {
    // 球起不来不该把页面拖住，面板上本来就会显示状态。
  }
}

// 页面刚打开
void kickBallIfWanted();
// 从别的窗口切回来也算"打开一次"
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    autoKickDone = false;
    manualBallOff = false;
    void kickBallIfWanted();
    void paintAutoToggle();
  }
});

/* ── 启动 ── */
let remembered = '';
try { remembered = localStorage.getItem(VIEW_KEY) || ''; } catch {}
if (location.hash.startsWith('#view=')) remembered = location.hash.slice(6);
showView(remembered || 'overview');
void paintAutoToggle();
void announceAutoOpen();
void refreshSleepState();
