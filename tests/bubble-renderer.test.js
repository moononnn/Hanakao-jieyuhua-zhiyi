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

function makeFakeBubble() {
  const styleProps = {};
  const bubble = {
    tagName: 'DIV',
    className: 'X_bubbleUser_demo',
    children: [],
    attrs: {},
    isConnected: true,
    parentNode: null,
    style: {
      setProperty(k, v) { styleProps[k] = v; },
      getPropertyValue(k) { return styleProps[k] || ''; },
      removeProperty(k) { delete styleProps[k]; },
    },
    setAttribute(k, v) { this.attrs[k] = v; },
    getAttribute(k) { return this.attrs[k] || null; },
    removeAttribute(k) { delete this.attrs[k]; },
    appendChild(child) { this.children.push(child); child.parentNode = this; return child; },
    removeChild(child) { this.children = this.children.filter((c) => c !== child); child.parentNode = null; return child; },
    querySelector() { return null; },
    contains() { return false; },
    closest(sel) { return String(sel || '').includes('_bubbleUser_') ? this : null; },
    getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 40 }; },
  };
  return bubble;
}

function createBubbleHarness(first, extra = {}) {
  let current = first;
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
    removeEventListener(type) { delete docListeners[type]; },
    getElementById() { return null; },
    querySelectorAll(sel) { return extra.match ? extra.match(sel) : []; },
    createElement() {
      return {
        tagName: 'SPAN', className: '', attrs: {}, parentNode: null, children: [],
        style: { setProperty() {} },
        setAttribute(k, v) { this.attrs[k] = v; },
        getAttribute(k) { return this.attrs[k] || null; },
        removeAttribute(k) { delete this.attrs[k]; },
        appendChild(child) { this.children.push(child); child.parentNode = this; return child; },
        removeChild(child) { this.children = this.children.filter((c) => c !== child); child.parentNode = null; return child; },
        querySelector() { return null; },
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
    getComputedStyle: extra.getComputedStyle || (() => ({ getPropertyValue() { return ''; } })),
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
    cancelAnimationFrame: () => {},
    NodeFilter: { SHOW_TEXT: 4 },
  });
  vm.runInContext(code, context);
  return {
    observers, rafJobs, winListeners, docListeners,
    setResponse(next) { current = next; },
    flushRaf() { while (rafJobs.length) rafJobs.shift()(); },
  };
}

test('渲染层珠贝：配置了才插星芒空 span 并写错相位，换回原版就清掉也断开气泡监听', async () => {
  const bubble = makeFakeBubble();
  const h = createBubbleHarness({ ok: true, config: { casual: { me: 'zhubei' } }, reactionMode: 'off' }, {
    match(sel) { return sel.includes('_bubbleUser_') ? [bubble] : []; },
  });
  await settle();
  const glint = bubble.children.find((c) => c.className === 'zb-glint');
  assert.ok(glint, '珠贝气泡里要有星芒空 span');
  assert.equal(glint.attrs['aria-hidden'], 'true');
  assert.equal(bubble.style.getPropertyValue('--fx-delay'), '-1.7s');
  assert.equal(bubble.getAttribute('data-zy-fx'), '1');
  assert.equal(h.observers.length, 1);
  assert.equal(h.observers[0].observed, true);

  h.setResponse({ ok: true, config: { casual: { me: 'plain' } }, reactionMode: 'off' });
  h.winListeners.focus();
  await settle();
  assert.equal(bubble.children.some((c) => c.className === 'zb-glint'), false);
  assert.equal(bubble.style.getPropertyValue('--fx-delay'), '');
  assert.equal(bubble.getAttribute('data-zy-fx'), null);
  assert.equal(h.observers[0].observed, false);
});

test('渲染层悬停珠光：珠贝在时才听指针，移入插 .pearl-beam 写坐标，移出清掉、换皮摘监听', async () => {
  const bubble = makeFakeBubble();
  const h = createBubbleHarness({ ok: true, config: { casual: { me: 'zhubei' } }, reactionMode: 'off' }, {
    match(sel) { return sel.includes('_bubbleUser_') ? [bubble] : []; },
    getComputedStyle() {
      return { getPropertyValue(flag) { return flag === '--pearl-beam-on' ? '1' : ''; } };
    },
  });
  await settle();
  assert.equal(typeof h.docListeners.pointermove, 'function');
  h.docListeners.pointermove({ pointerType: 'mouse', target: bubble, clientX: 25, clientY: 10 });
  const beam = bubble.children.find((c) => c.className === 'pearl-beam');
  assert.ok(beam, '悬停时要插入 .pearl-beam');
  h.flushRaf();
  assert.equal(bubble.style.getPropertyValue('--pearl-x'), '25%');
  assert.equal(bubble.style.getPropertyValue('--pearl-y'), '25%');

  h.docListeners.pointerout({ target: bubble, relatedTarget: null });
  assert.equal(bubble.children.some((c) => c.className === 'pearl-beam'), false);
  assert.equal(bubble.style.getPropertyValue('--pearl-x'), '');

  h.setResponse({ ok: true, config: { casual: { me: 'plain' } }, reactionMode: 'off' });
  h.winListeners.focus();
  await settle();
  assert.equal(h.docListeners.pointermove, undefined);
});
