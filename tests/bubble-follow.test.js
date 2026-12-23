// 闲聊气泡跟着茶话会：渲染层脚本认伙伴、读茶话会接口、开/关时属性怎么挂。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const code = fs.readFileSync(path.join(here, "..", "assets", "renderer", "zhiyi-bubbles.js"), "utf8");

const tick = () => new Promise((resolve) => setImmediate(resolve));
async function settle(rounds = 20) {
  for (let i = 0; i < rounds; i += 1) await tick();
}

function makeButton(title, text) {
  return {
    getAttribute(name) { return name === "title" ? title : null; },
    textContent: text,
  };
}

function createHarness(options = {}) {
  const attrs = {};
  const intervals = [];
  const docListeners = {};
  const winListeners = {};
  let runtime = {
    ok: true,
    config: {
      casual: { me: "qunqing", ta: "zhusha" },
      chat: { me: "plain", ta: "plain" },
      code: { me: "plain", ta: "plain" },
    },
    followChahuahui: true,
    skins: ["plain", "qunqing", "zhusha", "xinghe", "art-mossdeer", "art-jellyfish"],
    reactionMode: "off",
    reactionTheme: "teacup",
  };
  const agents = [
    { id: "hanako", name: "小花", isPrimary: true, casualChatEnabled: true },
    { id: "agent-b", name: "伙伴乙", isPrimary: false, casualChatEnabled: true },
  ];
  const state = {
    activeStripId: options.activeStripId || "",
    capsuleTitle: options.capsuleTitle ?? "小花",
    partnersSkin: options.herSkin ?? "xinghe",
    partnerSkins: { hanako: options.hanakoSkin ?? "art-mossdeer", "agent-b": "art-jellyfish" },
    failChahuahui: false,
    calls: [],
    runtime,
  };
  const document = {
    currentScript: null,
    readyState: "complete",
    hidden: false,
    body: {},
    documentElement: {
      setAttribute(name, value) { attrs[name] = value; },
      removeAttribute(name) { delete attrs[name]; },
    },
    head: { appendChild() {} },
    addEventListener(type, fn) { docListeners[type] = fn; },
    getElementById() { return null; },
    querySelectorAll(sel) {
      if (sel === "[data-casual-agent-capsule] button") {
        return state.capsuleTitle ? [makeButton(state.capsuleTitle, state.capsuleTitle)] : [];
      }
      if (sel === '[data-casual-agent-id][data-active="true"]') {
        if (!state.activeStripId) return [];
        return [{
          getAttribute(name) { return name === "data-casual-agent-id" ? state.activeStripId : null; },
          dataset: { casualAgentId: state.activeStripId },
        }];
      }
      return [];
    },
    createElement() {
      return {
        style: {}, id: "", textContent: "",
        setAttribute() {}, removeAttribute() {}, appendChild() {}, removeChild() {},
        querySelector() { return null; }, parentElement: null,
      };
    },
    createTextNode(text) { return { nodeValue: text }; },
    createTreeWalker() { return { nextNode() { return null; } }; },
  };
  const jsonResponse = (body, ok = true) => ({
    ok,
    json: async () => body,
  });
  const window = {
    hana: { getServerPort: () => 1234, getServerToken: () => "tok" },
    innerWidth: 1024,
    addEventListener(type, fn) { winListeners[type] = fn; },
    fetch: async (url) => {
      state.calls.push(String(url));
      if (String(url).includes("/routes/bubble-runtime")) return jsonResponse(state.runtime);
      if (String(url).endsWith("/api/agents")) return jsonResponse({ ok: true, agents });
      if (String(url).includes("/routes/partners")) {
        if (state.failChahuahui) throw new Error("down");
        return jsonResponse({ ok: true, bubbleSkin: state.partnersSkin });
      }
      const m = String(url).match(/\/routes\/bubble-skin\/partner\/([^?]+)/);
      if (m) {
        if (state.failChahuahui) throw new Error("down");
        const id = decodeURIComponent(m[1]);
        state.calls.push("partner:" + id);
        return jsonResponse({ ok: true, skin: state.partnerSkins[id] ?? null });
      }
      return jsonResponse({ ok: false }, false);
    },
    getComputedStyle() { return { getPropertyValue() { return ""; } }; },
  };
  class MutationObserver {
    constructor() { this.observed = false; }
    observe() { this.observed = true; }
    disconnect() { this.observed = false; }
    takeRecords() { return []; }
  }
  const context = vm.createContext({
    window, document, URL, MutationObserver, Promise, Date, console,
    setTimeout, clearTimeout,
    setInterval(fn, ms) { intervals.push({ fn, ms, cleared: false }); return intervals.length; },
    clearInterval(id) {
      const item = intervals[id - 1];
      if (item) item.cleared = true;
    },
    requestAnimationFrame() { return 1; },
    cancelAnimationFrame() {},
    NodeFilter: { SHOW_TEXT: 4 },
  });
  vm.runInContext(code, context);
  return {
    attrs, intervals, docListeners, winListeners, state,
    setRuntime(next) { state.runtime = next; },
  };
}

test("联动开着：按伙伴读茶话会皮肤，闲聊两枚挂它，聊天不动，并登记 60 秒同步", async () => {
  const h = createHarness();
  await settle();
  assert.equal(h.attrs["data-zy-casual-me"], "xinghe");
  assert.equal(h.attrs["data-zy-casual-ta"], "art-mossdeer");
  assert.equal(h.attrs["data-zy-chat-me"], undefined);
  assert.equal(h.attrs["data-zy-code-ta"], undefined);
  assert.ok(h.intervals.some((item) => item.ms === 60000 && !item.cleared), "要登记 60 秒的同步定时器");
  assert.ok(h.state.calls.some((url) => url === "partner:hanako"));
});

test("联动开着：切窗口（focus）立刻重拉，换伙伴后挂那位伙伴自己的皮肤", async () => {
  const h = createHarness({ activeStripId: "agent-b", capsuleTitle: "伙伴乙" });
  await settle();
  assert.equal(h.attrs["data-zy-casual-ta"], "art-jellyfish");
  h.state.activeStripId = "hanako";
  h.state.capsuleTitle = "小花";
  h.winListeners.focus();
  await settle();
  assert.equal(h.attrs["data-zy-casual-ta"], "art-mossdeer");
});

test("联动关掉：回到手挑的两枚，定时器停掉", async () => {
  const h = createHarness();
  await settle();
  const timer = h.intervals.find((item) => item.ms === 60000);
  h.setRuntime({
    ok: true,
    config: { casual: { me: "qunqing", ta: "zhusha" }, chat: {}, code: {} },
    followChahuahui: false,
    skins: ["plain", "qunqing", "zhusha", "xinghe", "art-mossdeer"],
    reactionMode: "off",
    reactionTheme: "teacup",
  });
  h.winListeners.focus();
  await settle();
  assert.equal(h.attrs["data-zy-casual-me"], "qunqing");
  assert.equal(h.attrs["data-zy-casual-ta"], "zhusha");
  assert.equal(timer.cleared, true, "关掉后不能再留着定时器");
});

test("茶话会连不上时：不挂空皮肤，退回手挑的那两枚", async () => {
  const h = createHarness();
  h.state.failChahuahui = true;
  await settle();
  assert.equal(h.attrs["data-zy-casual-me"], "qunqing");
  assert.equal(h.attrs["data-zy-casual-ta"], "zhusha");
});
