import test from "node:test";
import assert from "node:assert/strict";
import app from "../index.js";

// 额度恢复后续接的集成用例：走 app.apply + 假宿主，验证「报额度错 → 记等待」和
// 「到点 → 先 session:compact → 再 session:send 继续哈」。其余与 voice-routes 同一套最小支架。

function createContext({ storageSeed = {}, usage = null, extraSessions = [], modified = null, provider = "openai-codex" } = {}) {
  const routes = new Map();
  const storage = new Map(Object.entries(storageSeed));
  const subscribed = [];
  const calls = [];
  const fetchCalls = [];
  const bannerCalls = [];
  const sessionList = [
    { sessionId: "sess_5h", path: "sessions/5h.jsonl", agentId: "hanako", agentName: "小花", title: "五小时限额那段", modified: modified ?? Date.now() },
    ...extraSessions,
  ];
  const context = {
    dataDir: "",
    bus: {
      subscribe: (callback, filter) => { subscribed.push({ callback, filter }); return () => {}; },
      request: async (verb, input) => {
        calls.push({ verb, input });
        if (verb === "agent:list") return { agents: [{ id: "hanako", name: "小花" }] };
        if (verb === "session:list") return { sessions: sessionList };
        if (verb === "session:get") return sessionList[0];
        if (verb === "session:context") return { model: { provider, modelId: "gpt-test" } };
        if (verb === "session:history") return { messages: [] };
        if (verb === "provider:credentials") return { apiKey: "sk-test", accountId: "acc" };
        if (verb === "session:compact") return { tokensBefore: 12_000, tokensAfter: 5_000, contextWindow: 200_000 };
        if (verb === "session:send") return { ok: true, accepted: true, sessionId: input?.sessionId };
        return null;
      },
    },
    logger: { info: async () => {}, warn: async () => {}, debug: async () => {} },
    tools: { register: async () => ({ ready: Promise.resolve() }) },
    routes: {
      register: async (registrar) => {
        registrar({
          use: () => {},
          get: (routePath, handler) => routes.set(`GET ${routePath}`, handler),
          post: (routePath, handler) => routes.set(`POST ${routePath}`, handler),
          put: (routePath, handler) => routes.set(`PUT ${routePath}`, handler),
        });
        return { ready: Promise.resolve(), dispose() {} };
      },
    },
    process: { resolveExecutable: async () => null },
    sessions: { context: async () => ({ model: { provider, modelId: "gpt-test" } }), history: async () => ({ messages: [] }) },
    resources: { stage: async () => { throw new Error("不应暂存文件"); } },
    network: {
      fetch: async (url, init) => {
        fetchCalls.push({ url: String(url), init });
        if (!usage) throw new Error("测试里没有给网络回包");
        return new Response(JSON.stringify(usage), { status: 200, headers: { "Content-Type": "application/json" } });
      },
    },
    models: { list: async () => ({ models: [] }), stream: async () => new Response(""), cancel: async () => {} },
    media: {},
    providers: {
      getCredentials: async ({ providerId }) => (/openai-codex/i.test(String(providerId)) ? { apiKey: "sk-test", accountId: "acc" } : { error: "无" }),
    },
    hooks: { onDecision: async () => ({ ready: Promise.resolve(), dispose() {} }) },
    userInteraction: { ask: async () => ({ action: "confirmed" }) },
    inputBanner: {
      set: async (input) => { bannerCalls.push({ kind: "set", ...input }); },
      dismiss: async (input) => { bannerCalls.push({ kind: "dismiss", ...input }); },
    },
    storage: {
      global: {
        get: (key, fallback = undefined) => (storage.has(key) ? storage.get(key) : fallback),
        set: (key, value) => { storage.set(key, value); },
      },
      agent: () => ({}),
    },
  };
  return { context, storage, subscribed, calls, fetchCalls, bannerCalls, route(method, routePath) { return routes.get(`${method} ${routePath}`); } };
}

function jsonRoute(data, status = 200) {
  return { json: (payload, code) => ({ data: payload, status: code || status }) };
}

function resumeConfig(overrides = {}) {
  return {
    enabled: true,
    autoResume: true,
    quotaResume: true,
    maxConsecutive: 3,
    cooldownMs: 60_000,
    stuckTimeoutMs: 90_000,
    ...overrides,
  };
}

function quotaErrorEvent() {
  return {
    type: "error",
    message: "Codex error: The usage limit has been reached",
    sessionId: "sess_5h",
    agentId: "hanako",
  };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("额度窗口用完：按 Codex 余量算好重置时间并记下等待，不立刻发任何东西", async () => {
  const nowSec = Math.floor(Date.now() / 1000);
  const resetAt = nowSec + 300;
  const usage = {
    rate_limit: {
      allowed: true,
      limit_reached: true,
      primary_window: { used_percent: 100, limit_window_seconds: 18_000, reset_after_seconds: 300, reset_at: resetAt },
      secondary_window: { used_percent: 20, reset_at: nowSec + 500_000 },
    },
  };
  const mock = createContext({ storageSeed: { resumeConfig: resumeConfig() }, usage });
  await app.apply(mock.context);
  assert.equal(mock.subscribed.length > 0, true);
  mock.subscribed[0].callback(quotaErrorEvent(), "sessions/5h.jsonl");
  await sleep(120);

  const saved = mock.storage.get("quotaResumeWaits");
  assert.equal(Array.isArray(saved), true, "等待账本写进了 storage");
  assert.equal(saved.length, 1);
  assert.equal(saved[0].sessionId, "sess_5h");
  assert.equal(saved[0].source, "usage");
  assert.ok(saved[0].resetAt >= resetAt * 1000 + 10_000 && saved[0].resetAt <= resetAt * 1000 + 20_000, "按余量的重置时间 + 一点余量");
  assert.equal(mock.fetchCalls.some((c) => c.url.includes("/wham/usage")), true, "查了 Codex 余量");
  assert.equal(mock.calls.some((c) => c.verb === "session:send"), false, "还没到点不发送");
});

test("开关没开：同样的额度错只当普通封锁，不记等待", async () => {
  const mock = createContext({ storageSeed: { resumeConfig: resumeConfig({ quotaResume: false }) } });
  await app.apply(mock.context);
  mock.subscribed[0].callback(quotaErrorEvent(), "sessions/5h.jsonl");
  await sleep(80);
  const saved = mock.storage.get("quotaResumeWaits") || [];
  assert.equal(saved.length, 0);
  assert.equal(mock.calls.some((c) => c.verb === "session:send" || c.verb === "session:compact"), false);
});

test("到点：先调宿主的 session:compact 压缩，再发「继续哈」，然后清掉等待", async () => {
  const mock = createContext({
    storageSeed: {
      resumeConfig: resumeConfig(),
      quotaResumeWaits: [{ sessionId: "sess_5h", agentId: "hanako", resetAt: Date.now() - 1_000, source: "text" }],
    },
  });
  await app.apply(mock.context);
  await sleep(5_400);
  const compactAt = mock.calls.findIndex((c) => c.verb === "session:compact");
  const sendAt = mock.calls.findIndex((c) => c.verb === "session:send");
  assert.ok(compactAt >= 0, "调了 session:compact");
  assert.ok(sendAt >= 0, "调了 session:send");
  assert.ok(compactAt < sendAt, "压缩在发送之前");
  assert.equal(mock.calls[compactAt].input.sessionId, "sess_5h");
  assert.equal(mock.calls[compactAt].input.scope, "all");
  const send = mock.calls[sendAt].input;
  assert.equal(send.sessionId, "sess_5h");
  assert.equal(send.text, "继续哈");
  assert.equal(send.deliverAs, "steer");
  assert.equal(send.scope, "all");
  const left = mock.storage.get("quotaResumeWaits") || [];
  assert.equal(left.some((w) => w.sessionId === "sess_5h"), false, "发完就清掉这笔等待");
});

test("没勾「发送前先压缩」：到点只发「继续哈」，一次压缩都不调", async () => {
  const mock = createContext({
    storageSeed: {
      resumeConfig: resumeConfig({ quotaCompact: false }),
      quotaResumeWaits: [{ sessionId: "sess_5h", agentId: "hanako", resetAt: Date.now() - 1_000, source: "text" }],
    },
  });
  await app.apply(mock.context);
  await sleep(5_400);
  assert.equal(mock.calls.some((c) => c.verb === "session:send"), true, "照样发继续哈");
  assert.equal(mock.calls.some((c) => c.verb === "session:compact"), false, "不勾就不压缩");
});

test("触发时已预压且上下文没再变：到点跳过压缩直接发", async () => {
  const now = Date.now();
  const mock = createContext({
    modified: now - 3_600_000,
    storageSeed: {
      resumeConfig: resumeConfig(),
      quotaResumeWaits: [{
        sessionId: "sess_5h", agentId: "hanako", resetAt: now - 1_000, source: "text",
        precompactedAt: now - 600_000, precompactTried: true,
      }],
    },
  });
  await app.apply(mock.context);
  await sleep(5_400);
  assert.equal(mock.calls.some((c) => c.verb === "session:send"), true, "到点发继续哈");
  assert.equal(mock.calls.some((c) => c.verb === "session:compact"), false, "预压过了且没变，不压第二次");
});

test("触发限额时先试压一次：压缩模型不同额度的话能提前压好", async () => {
  const mock = createContext({ storageSeed: { resumeConfig: resumeConfig() } });
  await app.apply(mock.context);
  mock.subscribed[0].callback(quotaErrorEvent(), "sessions/5h.jsonl");
  await sleep(2_200);
  const compact = mock.calls.find((c) => c.verb === "session:compact");
  assert.ok(compact, "触发后应该试过一次 session:compact");
  assert.equal(mock.calls.some((c) => c.verb === "session:send"), false, "还没到点不发");
  const saved = mock.storage.get("quotaResumeWaits") || [];
  assert.equal(saved.length, 1);
  assert.equal(saved[0].precompactTried, true);
  assert.ok(saved[0].precompactedAt > 0, "压成了要记下时间，到点才能直接发");
});

test("小工具里手动挂：自动开关关着也能挂，按这个窗口 Codex 余量排到点，再点一下取消", async () => {
  const nowSec = Math.floor(Date.now() / 1000);
  const resetAt = nowSec + 4 * 3600;
  const usage = {
    rate_limit: {
      allowed: true,
      limit_reached: true,
      primary_window: { used_percent: 100, reset_at: resetAt },
    },
  };
  const mock = createContext({
    usage,
    storageSeed: { resumeConfig: { enabled: false, autoResume: false, quotaResume: false, quotaCompact: true } },
  });
  await app.apply(mock.context);
  const post = mock.route("POST", "/quota-resume/manual");
  assert.ok(post, "有手动挂载路由");
  const armed = await post({ req: { json: async () => ({ sessionId: "sess_5h", compact: false }) }, ...jsonRoute({}) });
  assert.equal(armed.data.ok, true, armed.data.error);
  assert.equal(armed.data.active, true);
  const saved = mock.storage.get("quotaResumeWaits") || [];
  assert.equal(saved.length, 1);
  assert.equal(saved[0].manual, true);
  assert.equal(saved[0].compact, false, "这次选了不压缩");
  assert.equal(saved[0].source, "usage");
  assert.equal(mock.storage.get("quotaManualCompact"), false, "选择被记住，下次默认");
  assert.ok(Math.abs(saved[0].resetAt - (resetAt * 1000 + 15_000)) < 3_000, "按余量说的大约 4 小时后 + 一点余量");
  await sleep(150);
  const banner = mock.bannerCalls.find((b) => b.kind === "set" && b.bannerId === "zhiyi-quota");
  assert.ok(banner, "手动挂的也挂常驻横幅");
  assert.match(banner.text, /不压缩/);
  assert.ok(banner.text.length <= 40, `横幅要短，实际 ${banner.text.length} 字：${banner.text}`);
  const status = await mock.route("GET", "/quota-resume/manual")({ req: { query: (key) => ({ sessionId: "sess_5h" }[key]) }, ...jsonRoute({}) });
  assert.equal(status.data.active, true);
  assert.equal(status.data.wait.compact, false);
  assert.equal(status.data.compactChoice, false);

  const cancelled = await post({ req: { json: async () => ({ sessionId: "sess_5h" }) }, ...jsonRoute({}) });
  assert.equal(cancelled.data.ok, true);
  assert.equal(cancelled.data.active, false);
  assert.equal((mock.storage.get("quotaResumeWaits") || []).length, 0);
});

test("小工具拨片切换选择并记住：只存偏好，不动设置页全局开关", async () => {
  const mock = createContext({ storageSeed: { resumeConfig: { enabled: false, quotaResume: false, quotaCompact: true } } });
  await app.apply(mock.context);
  const put = mock.route("POST", "/quota-resume/manual-compact");
  assert.ok(put, "有记住选择的接口");
  const off = await put({ req: { json: async () => ({ compact: false }) }, ...jsonRoute({}) });
  assert.equal(off.data.ok, true);
  assert.equal(off.data.compact, false);
  assert.equal(mock.storage.get("quotaManualCompact"), false);
  const bad = await put({ req: { json: async () => ({}) }, ...jsonRoute({}) });
  assert.equal(bad.data.ok, false);
});

test("手动挂的等待不听开关：总开关关着到点照样发；选了自己的压缩，设置没勾也压", async () => {
  const mock = createContext({
    storageSeed: {
      resumeConfig: { enabled: false, autoResume: false, quotaResume: false, quotaCompact: false },
      quotaResumeWaits: [{ sessionId: "sess_5h", agentId: "", resetAt: Date.now() - 1_000, source: "usage", manual: true, compact: true }],
    },
  });
  await app.apply(mock.context);
  await sleep(5_400);
  const compactAt = mock.calls.findIndex((c) => c.verb === "session:compact");
  const sendAt = mock.calls.findIndex((c) => c.verb === "session:send" && c.input?.text === "继续哈");
  assert.ok(compactAt >= 0, "手动那笔选了压缩，就算设置没勾也压");
  assert.ok(sendAt >= 0, "开关关着也发「继续哈」");
  assert.ok(compactAt < sendAt, "压缩在发送之前");
});

test("这次选了不压缩：设置页勾着压缩，到点也不压、直接发", async () => {
  const mock = createContext({
    storageSeed: {
      resumeConfig: resumeConfig({ quotaCompact: true }),
      quotaResumeWaits: [{ sessionId: "sess_5h", agentId: "", resetAt: Date.now() - 1_000, source: "usage", manual: true, compact: false }],
    },
  });
  await app.apply(mock.context);
  await sleep(5_400);
  assert.equal(mock.calls.some((c) => c.verb === "session:send" && c.input?.text === "继续哈"), true, "照样发");
  assert.equal(mock.calls.some((c) => c.verb === "session:compact"), false, "选不压缩就不压");
});

test("手动挂：余量说现在没在限额就不挂", async () => {
  const usage = { rate_limit: { allowed: true, limit_reached: false, primary_window: { used_percent: 20, reset_at: Math.floor(Date.now() / 1000) + 3600 } } };
  const mock = createContext({ usage, storageSeed: { resumeConfig: { enabled: false, quotaResume: false, quotaCompact: true } } });
  await app.apply(mock.context);
  const post = mock.route("POST", "/quota-resume/manual");
  const res = await post({ req: { json: async () => ({ sessionId: "sess_5h" }) }, ...jsonRoute({}) });
  assert.equal(res.data.ok, false);
  assert.match(String(res.data.error), /没在限额|不用等/);
  assert.equal((mock.storage.get("quotaResumeWaits") || []).length, 0);
});

test("手动挂：非 Codex 窗口查不到余量也照挂，但标明是 5 小时估算", async () => {
  const mock = createContext({ provider: "opencode-go", storageSeed: { resumeConfig: { enabled: false, quotaResume: false, quotaCompact: true } } });
  await app.apply(mock.context);
  const post = mock.route("POST", "/quota-resume/manual");
  const res = await post({ req: { json: async () => ({ sessionId: "sess_5h" }) }, ...jsonRoute({}) });
  assert.equal(res.data.ok, true, res.data.error);
  assert.match(String(res.data.message), /按 5 小时估/);
  const saved = mock.storage.get("quotaResumeWaits") || [];
  assert.equal(saved.length, 1);
  assert.equal(saved[0].source, "default");
  assert.equal(saved[0].manual, true);
  assert.equal(mock.fetchCalls.length, 0, "非 Codex 不去请求余量接口");
  await sleep(150);
  const banner = mock.bannerCalls.find((b) => b.kind === "set" && b.bannerId === "zhiyi-quota");
  assert.ok(banner, "也要挂横幅");
  assert.match(banner.text, /^估算：/, "估出来的必须写明是估算");
  assert.match(banner.text, /继续哈/);
});

test("手动挂：窗口刚报过带重置时间的限额错误，可按错误原文挂上", async () => {
  const mock = createContext({ provider: "opencode-go", storageSeed: { resumeConfig: { enabled: false, quotaResume: false, quotaCompact: true } } });
  await app.apply(mock.context);
  mock.subscribed[0].callback({ type: "error", message: "额度已用完，3 小时后重置", sessionId: "sess_5h", agentId: "hanako" }, "sessions/5h.jsonl");
  await sleep(80);
  const post = mock.route("POST", "/quota-resume/manual");
  const res = await post({ req: { json: async () => ({ sessionId: "sess_5h" }) }, ...jsonRoute({}) });
  assert.equal(res.data.ok, true, res.data.error);
  const saved = mock.storage.get("quotaResumeWaits") || [];
  assert.equal(saved.length, 1);
  assert.equal(saved[0].source, "text", "按错误原文认出来的重置时间");
  assert.ok(saved[0].resetAt > Date.now() + 2.9 * 3600_000 && saved[0].resetAt < Date.now() + 3.1 * 3600_000, "大约 3 小时后");
});

test("自动限额只带文件名：等待带路径记下，横幅照样挂上并归到稳定编号", async () => {
  const stem = "2026-12-25T23-55-54-036Z_01a2afa1-eb34-73af-8e46-01ed4ac67144";
  const fullPath = `D:\\HanaHome\\.hanako\\agents\\hanako\\sessions\\${stem}.jsonl`;
  const mock = createContext({ storageSeed: { resumeConfig: resumeConfig({ quotaCompact: true }) } });
  const orig = mock.context.bus.request;
  mock.context.bus.request = async (verb, input) => {
    if (verb === "session:list") return { sessions: [{ path: fullPath, agentId: "hanako", title: "五小时限额那段", modified: Date.now() }] };
    if (verb === "session:get") {
      // 实机毛病：按文件名当编号问 session:get 找不到；按路径问却能认成稳定编号。
      if (input?.sessionPath === fullPath || input?.sessionId === "sess_5h") {
        return { session: { sessionId: "sess_5h", path: fullPath, title: "五小时限额那段" } };
      }
      return { session: null };
    }
    return orig(verb, input);
  };
  await app.apply(mock.context);
  mock.subscribed[0].callback(
    { type: "error", message: "Codex error: The usage limit has been reached. Try again in ~31 min", sessionId: stem, agentId: "hanako" },
    fullPath,
  );
  await sleep(300);
  const saved = mock.storage.get("quotaResumeWaits") || [];
  assert.equal(saved.length, 1);
  assert.equal(saved[0].sessionId, "sess_5h", "账本归到了宿主稳定编号");
  assert.equal(saved[0].sessionPath, fullPath, "等待里存着会话路径");
  await sleep(1_600);
  const compact = mock.calls.find((c) => c.verb === "session:compact");
  assert.ok(compact, "触发时预压缩用的是归位后的稳定编号");
  assert.equal(compact.input.sessionId, "sess_5h");
  const banner = mock.bannerCalls.find((b) => b.kind === "set" && b.bannerId === "zhiyi-quota");
  assert.ok(banner, "横幅挂上了");
  assert.equal(banner.sessionPath, fullPath);
});

test("旧账本只记了文件名没有路径：靠名单里的路径认回来，横幅也能挂上", async () => {
  const stem = "2026-12-25T23-55-54-036Z_01a2afa1-eb34-73af-8e46-01ed4ac67144";
  const fullPath = `D:\\HanaHome\\.hanako\\agents\\hanako\\sessions\\${stem}.jsonl`;
  const mock = createContext({
    storageSeed: {
      resumeConfig: resumeConfig({ quotaCompact: false }),
      quotaResumeWaits: [{ sessionId: stem, agentId: "hanako", resetAt: Date.now() + 3600_000, source: "usage" }],
    },
  });
  const orig = mock.context.bus.request;
  mock.context.bus.request = async (verb, input) => {
    if (verb === "session:list") return { sessions: [{ path: fullPath, agentId: "hanako", title: "五小时限额那段", modified: Date.now() }] };
    if (verb === "session:get") {
      if (input?.sessionPath === fullPath || input?.sessionId === "sess_5h") {
        return { session: { sessionId: "sess_5h", path: fullPath, title: "五小时限额那段" } };
      }
      return { session: null };
    }
    return orig(verb, input);
  };
  await app.apply(mock.context);
  await sleep(300);
  const saved = mock.storage.get("quotaResumeWaits") || [];
  assert.equal(saved.length, 1);
  assert.equal(saved[0].sessionId, "sess_5h");
  assert.equal(saved[0].sessionPath, fullPath);
  const banner = mock.bannerCalls.find((b) => b.kind === "set" && b.bannerId === "zhiyi-quota");
  assert.ok(banner, "旧账本也能挂上横幅");
  assert.equal(banner.sessionPath, fullPath);
});

test("输入框上方常驻横幅：记下等待时挂上，点取消就撤掉等待和横幅", async () => {
  const mock = createContext({ storageSeed: { resumeConfig: resumeConfig({ quotaCompact: false }) } });
  await app.apply(mock.context);
  mock.subscribed[0].callback(quotaErrorEvent(), "sessions/5h.jsonl");
  await sleep(150);
  const banner = mock.bannerCalls.find((b) => b.kind === "set" && b.bannerId === "zhiyi-quota");
  assert.ok(banner, "等待一记下就该挂上常驻横幅");
  assert.equal(banner.sessionPath, "sessions/5h.jsonl");
  assert.match(banner.text, /继续哈/);
  assert.match(banner.text, /不压缩/);
  assert.ok(banner.text.length <= 40, `横幅要短，实际 ${banner.text.length} 字：${banner.text}`);
  assert.ok(Array.isArray(banner.buttons) && banner.buttons.some((b) => /取消/.test(b.title)), "要有取消按钮");

  mock.subscribed[0].callback(
    { type: "plugin-v2:jiegehua-zhiyi:banner", payload: { kind: "button", bannerId: "zhiyi-quota", sessionId: "sess_5h" } },
    "sessions/5h.jsonl",
  );
  await sleep(150);
  assert.equal((mock.storage.get("quotaResumeWaits") || []).length, 0, "点取消就撤掉等待");
  assert.ok(mock.bannerCalls.some((b) => b.kind === "dismiss" && b.bannerId === "zhiyi-quota"), "横幅也收掉");
  assert.equal(mock.calls.some((c) => c.verb === "session:send"), false, "取消了就不会再发");
});
