import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const code = fs.readFileSync(path.join(here, '..', 'assets', 'renderer', 'zhiyi-bubbles.js'), 'utf8');

const tick = () => new Promise((resolve) => setImmediate(resolve));
async function settle() {
  await tick();
  await tick();
  await tick();
}

function createHarness(first) {
  let current = first || { ok: true, config: {}, reactionMode: 'off', reactionTheme: 'teacup' };
  const observers = [];
  const rafJobs = [];
  const docListeners = {};
  const winListeners = {};
  const document = {
    currentScript: null,
    readyState: 'complete',
    hidden: false,
    body: {},
    documentElement: { setAttribute() {}, removeAttribute() {} },
    head: { appendChild() {} },
    addEventListener(type, fn) { docListeners[type] = fn; },
    getElementById() { return null; },
    querySelectorAll() { return []; },
    createElement() {
      return {
        style: {}, id: '', textContent: '',
        setAttribute() {}, removeAttribute() {}, appendChild() {}, removeChild() {},
        querySelector() { return null; }, parentElement: null,
      };
    },
    createTextNode(text) { return { nodeValue: text }; },
    createTreeWalker() { return { nextNode() { return null; } }; },
  };
  const window = {
    hana: { getServerPort: () => 1234, getServerToken: () => 'tok' },
    innerWidth: 1024,
    addEventListener(type, fn) { winListeners[type] = fn; },
    fetch: async () => ({ ok: true, json: async () => current }),
  };
  class MutationObserver {
    constructor(cb) { this.cb = cb; this.observed = false; this.disconnects = 0; observers.push(this); }
    observe() { this.observed = true; }
    disconnect() { this.observed = false; this.disconnects += 1; }
    takeRecords() { return []; }
  }
  const context = vm.createContext({
    window, document, URL, MutationObserver, Promise, Date, console,
    setTimeout, clearTimeout,
    setInterval: () => 1, clearInterval: () => {},
    requestAnimationFrame: (fn) => { rafJobs.push(fn); return rafJobs.length; },
    NodeFilter: { SHOW_TEXT: 4 },
  });
  vm.runInContext(code, context);
  return {
    observers, rafJobs, winListeners, docListeners,
    setResponse(next) { current = next; },
    flushRaf() { while (rafJobs.length) rafJobs.shift()(); },
  };
}

test('渲染层贴表情：默认关着时不挂 MutationObserver、不排重画', async () => {
  const h = createHarness();
  await settle();
  assert.equal(h.observers.length, 0);
  assert.equal(h.rafJobs.length, 0);
});

test('渲染层贴表情：开着才监听，变化节流到一帧一次；关掉就断开', async () => {
  const h = createHarness({ ok: true, config: {}, reactionMode: 'replace', reactionTheme: 'teacup' });
  await settle();
  assert.equal(h.observers.length, 1);
  assert.equal(h.observers[0].observed, true);
  assert.ok(h.rafJobs.length >= 1);
  h.flushRaf();

  // 同一帧内连着几次 DOM 变动只排一次重画
  const queuedBefore = h.rafJobs.length;
  h.observers[0].cb();
  h.observers[0].cb();
  h.observers[0].cb();
  assert.equal(h.rafJobs.length - queuedBefore, 1);
  h.flushRaf();

  // 关掉后：断开 observer，页面自己再触发 focus 轮询也不会重挂
  h.setResponse({ ok: true, config: {}, reactionMode: 'off', reactionTheme: 'teacup' });
  h.winListeners.focus();
  await settle();
  assert.equal(h.observers[0].observed, false);
  assert.ok(h.observers[0].disconnects >= 1);
  const countAfterOff = h.observers.length;
  h.winListeners.focus();
  await settle();
  assert.equal(h.observers.length, countAfterOff);

  // 再打开：新挂一个
  h.setResponse({ ok: true, config: {}, reactionMode: 'both', reactionTheme: 'oc' });
  h.winListeners.focus();
  await settle();
  assert.equal(h.observers.length, countAfterOff + 1);
  assert.equal(h.observers[h.observers.length - 1].observed, true);
});
