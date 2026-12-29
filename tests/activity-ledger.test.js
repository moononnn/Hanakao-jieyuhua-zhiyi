// 宿主事件账本：「谁还在跑」的第三层，也是唯一看得见 Code 页的那一层。
//
// 为什么这批测试重要（2026-10-27）：
//   守门人原来只问 session:list 和 tasks.list。可宿主给 v2 App 的 session:list
//   把 namespace 写死成 ["home","app"]，Code 页会话（namespace=code）不在里头，
//   v2 契约也没有任何参数能把它传进去。于是 Code 页正在跑的时候，
//   快照会报「全空」——守门人以为活干完了，直接关机。
//   这一层是修这个洞的，所以要把它钉死。

import test from "node:test";
import assert from "node:assert/strict";
import { createActivityLedger, IDLE_GRACE_MS, STALE_MS } from "../lib/activity-ledger.js";
import { judgeIdle } from "../lib/sleep-guard.js";
import { sampleIdleSnapshot, summarizeSnapshot } from "../lib/idle-watch.js";

const CODE_PATH = "D:/workbench/.hana/worktrees/sess-1-code/x.jsonl";

test("一轮开始就记成忙：turn_start 之后不能算空", () => {
  const ledger = createActivityLedger();
  ledger.note({ type: "turn_start" }, CODE_PATH, 1_000);
  const view = ledger.snapshot(1_000);
  assert.equal(view.busyCount, 1);
  assert.equal(view.busy[0].sessionPath, CODE_PATH);
  assert.equal(view.busy[0].busy, true);
});

test("agent_end 之后才放行，中途的 message_end 不算说完", () => {
  const ledger = createActivityLedger();
  ledger.note({ type: "turn_start" }, CODE_PATH, 1_000);
  ledger.note({ type: "message_end" }, CODE_PATH, 2_000);
  assert.equal(ledger.snapshot(2_000).busyCount, 1, "一条消息完了不代表这一轮完了");

  ledger.note({ type: "agent_end" }, CODE_PATH, 3_000);
  // 收尾还有一小段宽限，兜住没被逐个建模的事件尾巴。
  assert.equal(ledger.snapshot(3_000).busyCount, 1, "刚结束还在宽限期内");
  assert.equal(ledger.snapshot(3_000 + IDLE_GRACE_MS + 1).busyCount, 0, "宽限期过了才算真空");
});

test("willRetry 的 agent_end 不算结束：宿主还要重试", () => {
  const ledger = createActivityLedger();
  ledger.note({ type: "turn_start" }, CODE_PATH, 1_000);
  ledger.note({ type: "agent_end", willRetry: true }, CODE_PATH, 2_000);
  assert.equal(ledger.snapshot(2_000 + IDLE_GRACE_MS + 1).busyCount, 1, "重试中的轮次不能当成跑完了");
});

test("会话关掉就把账销掉，不会一直拦着关机", () => {
  const ledger = createActivityLedger();
  ledger.note({ type: "turn_start" }, CODE_PATH, 1_000);
  assert.equal(ledger.snapshot(1_000).busyCount, 1);
  ledger.note({ type: "session_closed" }, CODE_PATH, 2_000);
  assert.equal(ledger.snapshot(2_000).busyCount, 0);
});

test("标着忙但久无动静的，不再拦关机，但要单独报出来", () => {
  const ledger = createActivityLedger();
  ledger.note({ type: "turn_start" }, CODE_PATH, 1_000);
  const staleAt = 1_000 + STALE_MS + 1;
  const view = ledger.snapshot(staleAt);
  assert.equal(view.busyCount, 0, "这么久没动静，大概是会话没了，不能一直拦着");
  assert.equal(view.staleCount, 1, "但要让日志/面板看得见它被放过了");
  assert.equal(view.stale[0].sessionPath, CODE_PATH);
});

test("没有路径的事件记不了账，直接忽略而不是崩", () => {
  const ledger = createActivityLedger();
  assert.equal(ledger.note({ type: "turn_start" }, "", 1_000), false);
  assert.equal(ledger.note({ type: "turn_start" }, "   ", 1_000), false);
  assert.equal(ledger.note(null, CODE_PATH, 1_000), false);
  assert.equal(ledger.size, 0);
});

test("账本满了先丢最旧的，不会无限长", () => {
  const ledger = createActivityLedger({ maxTracked: 2 });
  ledger.note({ type: "turn_start" }, "a.jsonl", 1_000);
  ledger.note({ type: "turn_start" }, "b.jsonl", 2_000);
  ledger.note({ type: "turn_start" }, "c.jsonl", 3_000);
  const paths = ledger.snapshot(3_000).busy.map((row) => row.sessionPath);
  assert.equal(paths.length, 2);
  assert.equal(paths.includes("a.jsonl"), false, "最旧的那条被挤掉了");
});

test("横幅自己刷新不算动静：界面事件不能把「忙」永远顶着", () => {
  // 2026-10-29 的真实事故：整晚没关机，日志状态一直是「忙 7 处」，
  // 而会话层最近十分钟零动静、任务层零在跑。
  // 原因就是知意自己每 12 秒刷一次关机提示条，宿主把它们广播成
  // input_banner_set 事件，账本把它当成「有动静」刷新静默计时，
  // 12 秒永远短于 90 秒宽限期，忙就再也没解脱过。
  const ledger = createActivityLedger({ warmupMs: 0 });
  const path = "D:/hana/agents/hanako/sessions/s1.jsonl";

  // 先真的忙过一轮，然后收工。
  ledger.note({ type: "turn_start" }, path, 1_000);
  ledger.note({ type: "agent_end" }, path, 2_000);

  // 之后 30 分钟里横幅每 12 秒刷一次。
  for (let t = 3_000; t <= 30 * 60_000; t += 12_000) {
    ledger.note({ type: "input_banner_set", bannerId: "zhiyi-shutdown" }, path, t);
    ledger.note({ type: "plugin-v2:jiegehua-zhiyi:banner", kind: "button" }, path, t);
  }

  const afterGrace = 2_000 + IDLE_GRACE_MS + 1;
  assert.equal(ledger.snapshot(afterGrace).busyCount, 0, "宽限期一过就该放行，横幅刷新不能续命");
  assert.equal(ledger.snapshot(30 * 60_000).busyCount, 0, "刷了三十分钟横幅，也该是空的");
});

test("界面事件也不该凭空建一条账：没干过活的会话不因横幅出现", () => {
  const ledger = createActivityLedger({ warmupMs: 0 });
  ledger.note({ type: "input_banner_set" }, "only-banner.jsonl", 1_000);
  assert.equal(ledger.size, 0, "只挂过横幅的会话不该进账本");
  assert.equal(ledger.snapshot(1_000).busyCount, 0);
});

test("界面事件盖不住真正的忙：横幅刷得再勤，真在跑的还是忙", () => {
  const ledger = createActivityLedger({ warmupMs: 0 });
  ledger.note({ type: "turn_start" }, CODE_PATH, 1_000);
  ledger.note({ type: "input_banner_set" }, CODE_PATH, 2_000);
  assert.equal(ledger.snapshot(2_000).busyCount, 1, "一旦 turn_start 过，界面事件既不加也不减");
});

test("判定层：会话层读不到也按忙算（不再只看任务层）", () => {
  // 这条是补 2026-10-27 发现的第二个洞：judgeIdle 以前只校验 tasks.readable，
  // session:list 抛错时会话层整体瞎掉，只要任务层空着就往下走到关机。
  const now = 2_000;
  const base = { idleMs: 0, maxWaitMs: 3_600_000, armedAt: 1_000, idleSince: 1_000 };
  const summary = {
    sessions: { readable: false, total: 0 },
    tasks: { readable: true, total: 5, active: 0 },
    busyCount: 0,
  };
  const verdict = judgeIdle(base, summary, now);
  assert.equal(verdict.busy, true, "会话层瞎掉时不能当成「都空着」");
  assert.equal(verdict.sessionsKnown, false);
  assert.equal(verdict.fire, false);
});

test("账本刚开张时的空不能当真：App 重载不会让正在跑的活停下来", () => {
  // 真实场景：升级/改代码/宿主重启把 App 重载了，账本清零。
  // 可那时候 Code 页可能正跑着一段几十分钟的活，它不会因为你重载就停。
  // 这段时间里账本一片空白，如果当成「没人干活」，就会误关机。
  const ledger = createActivityLedger({ warmupMs: 60_000 });
  const justBorn = Date.now();
  assert.equal(ledger.snapshot(justBorn).busyCount, 0, "账本确实是空的");
  assert.equal(ledger.snapshot(justBorn).warmingUp, true, "但要报成「还不确定」，不能报成「没人」");

  // 过了预热期还是空的，才允许说真空。
  assert.equal(ledger.snapshot(justBorn + 60_001).warmingUp, false);
});

test("预热期的空会让判定按忙算，不会误关机", () => {
  const now = Date.now();
  const summary = {
    sessions: { readable: true, total: 94 },
    tasks: { readable: true, total: 1407, active: 0 },
    events: { readable: true, tracked: 0, busyCount: 0, warmingUp: true },
    busyCount: 0,
  };
  const state = { idleMs: 10 * 60 * 1000, maxWaitMs: 240 * 60 * 1000, armedAt: now - 600000, idleSince: now - 900000 };
  const verdict = judgeIdle(state, summary, now);
  assert.equal(verdict.busy, true, "账本刚开张就说「全空」太危险");
  assert.equal(verdict.fire, false);
  assert.equal(verdict.eventsUncertain, true);
});

test("预热期里账本真报出了忙，就按那个忙算（不是一律阻着）", () => {
  const now = Date.now();
  const summary = {
    sessions: { readable: true, total: 94 },
    tasks: { readable: true, total: 1407, active: 0 },
    events: { readable: true, tracked: 1, busyCount: 1, warmingUp: true },
    busyCount: 1,
  };
  const state = { idleMs: 10 * 60 * 1000, maxWaitMs: 240 * 60 * 1000, armedAt: now - 600000, idleSince: now - 900000 };
  const verdict = judgeIdle(state, summary, now);
  assert.equal(verdict.busy, true);
  assert.equal(verdict.eventsUncertain, false, "这是确切的忙，不是不确定");
});

test("预热期过了、账本也真空了，才允许真关机", () => {
  const now = Date.now();
  const summary = {
    sessions: { readable: true, total: 94 },
    tasks: { readable: true, total: 1407, active: 0 },
    events: { readable: true, tracked: 5, busyCount: 0, warmingUp: false },
    busyCount: 0,
  };
  const state = { idleMs: 10 * 60 * 1000, maxWaitMs: 240 * 60 * 1000, armedAt: now - 1200000, idleSince: now - 900000 };
  const verdict = judgeIdle(state, summary, now);
  assert.equal(verdict.busy, false);
  assert.equal(verdict.fire, true);
});

test("判定层：Code 页那段在跑，会话层和任务层都空也要拦住", () => {
  // 真实场景复现：session:list 只给 home/app，Code 会话不在名单（sessions.total 有值、
  // busyCount 0），tasks 全 completed，但 Code 页其实正在跑。
  // 账本这一层把它报进 busy 之后，判定就必须是忙。
  const now = 2_000;
  const base = { idleMs: 0, maxWaitMs: 3_600_000, armedAt: 1_000, idleSince: 1_000 };
  const summary = {
    sessions: { readable: true, total: 94 },
    tasks: { readable: true, total: 1407, active: 0 },
    events: { readable: true, tracked: 1, busyCount: 1 },
    busyCount: 1, // 采样层把账本里的忙并进来了
  };
  const verdict = judgeIdle(base, summary, now);
  assert.equal(verdict.busy, true);
  assert.equal(verdict.fire, false);
});

test("采样层把挂着等额度续接的会话算进 quota 快照", async () => {
  const sdk = {
    bus: { request: async (type) => (type === "session:list" ? { sessions: [] } : null) },
    tasks: { list: async () => [] },
  };
  const resetAt = Date.now() + 3_600_000;
  const snapshot = await sampleIdleSnapshot(sdk, {
    activityLedger: createActivityLedger({ warmupMs: 0 }),
    quotaWaitProvider: () => [{ sessionId: "sess_q", resetAt, inFlight: false }],
  });
  assert.equal(snapshot.quota.readable, true);
  assert.equal(snapshot.quota.pending, 1);
  assert.equal(snapshot.quota.nextResetAt, resetAt);
  const summary = summarizeSnapshot(snapshot);
  assert.equal(summary.quota.pending, 1);
  const verdict = judgeIdle({ idleMs: 600_000, maxWaitMs: 3_600_000, armedAt: 1_000, idleSince: 1_000 }, summary, 2_000);
  assert.equal(verdict.busy, true, "等额度续接时不能当全空去关机");
  assert.equal(verdict.quotaPending, 1);
});

test("采样层把账本里的忙并进 busy，而且给出来源标记", async () => {
  const ledger = createActivityLedger();
  ledger.note({ type: "turn_start" }, CODE_PATH, Date.now());

  const sdk = {
    bus: { request: async (type) => (type === "session:list" ? { sessions: [] } : null) },
    tasks: { list: async () => [] },
  };
  const snapshot = await sampleIdleSnapshot(sdk, { activityLedger: () => ledger });
  assert.equal(snapshot.events.readable, true);
  assert.equal(snapshot.events.busyCount, 1);
  assert.equal(snapshot.busy.length, 1);
  assert.equal(snapshot.busy[0].path, CODE_PATH);
  assert.equal(snapshot.busy[0].source, "events", "要看得出这条忙是事件层报的，不是会话层");
});

test("采样层不重复算：会话层已经报过忙的，账本不再加一条", async () => {
  const ledger = createActivityLedger();
  const now = Date.now();
  ledger.note({ type: "turn_start" }, "/tmp/s1.jsonl", now);

  const sdk = {
    bus: {
      request: async (type) => {
        if (type === "session:list") {
          return { sessions: [{ sessionId: "sess_s1", path: "/tmp/s1.jsonl", modified: now }] };
        }
        if (type === "session:context") return { isStreaming: true, pendingMessageCount: 0 };
        return null;
      },
    },
    tasks: { list: async () => [] },
  };
  const snapshot = await sampleIdleSnapshot(sdk, { activityLedger: () => ledger });
  assert.equal(snapshot.busy.length, 1, "同一段会话只能报一次");
  assert.equal(snapshot.busy[0].source, undefined, "保留会话层那条（信息更全）");
});

test("没注入账本时采样层照常工作，标记成读不到", async () => {
  const sdk = {
    bus: { request: async (type) => (type === "session:list" ? { sessions: [] } : null) },
    tasks: { list: async () => [] },
  };
  const snapshot = await sampleIdleSnapshot(sdk, {});
  assert.equal(snapshot.events.readable, false);
  assert.equal(snapshot.events.busyCount, 0);
  // 关键：账本读不到**不能**变成拦关机的理由（它只是 Code 页的补充眼睛，
  // 宿主根本不支持全局订阅时也不能让人永远关不了机）。
  const summary = summarizeSnapshot(snapshot);
  assert.equal(summary.events.readable, false);
  const verdict = judgeIdle({ idleMs: 0, maxWaitMs: 3_600_000, armedAt: 1, idleSince: 1 }, summary, 2);
  assert.equal(verdict.busy, true, "缺少 Code 页事件监控时必须阻止真实关机");
  assert.equal(verdict.fire, false);
});

test("压成一行时带上事件层，好让人一眼分得出是哪层在拦", async () => {
  const ledger = createActivityLedger();
  ledger.note({ type: "turn_start" }, CODE_PATH, Date.now());
  const sdk = {
    bus: { request: async (type) => (type === "session:list" ? { sessions: [] } : null) },
    tasks: { list: async () => [] },
  };
  const summary = summarizeSnapshot(await sampleIdleSnapshot(sdk, { activityLedger: () => ledger }));
  assert.equal(summary.events.busyCount, 1);
  assert.equal(summary.busy[0].source, "events");
  assert.equal(summary.busy[0].path, CODE_PATH);
});

test("会话上下文请求失败应标记扫描不完整", async () => {
  const now = Date.now();
  const sdk = {
    bus: { request: async (name) => {
      if (name === "session:list") return { sessions: [{ sessionId: "busy-but-unreadable", modified: now }] };
      if (name === "session:context") throw new Error("RPC failed");
    } },
    tasks: { list: async () => [] },
  };
  const sample = await sampleIdleSnapshot(sdk, { activityLedger: createActivityLedger({ warmupMs: 0 }) });
  assert.equal(sample.sessions.readable, true);
  assert.equal(sample.sessions.complete, false);
  assert.equal(sample.sessions.candidateCount, 1);
  assert.equal(sample.sessions.probedCount, 0);
});

test("超出最大探测会话数不得被标记为全量扫描", async () => {
  const now = Date.now();
  const sdk = {
    bus: { request: async (name) => name === "session:list"
      ? { sessions: ["a", "b"].map(sessionId => ({ sessionId, modified: now })) }
      : { isStreaming: false } },
    tasks: { list: async () => [] },
  };
  const sample = await sampleIdleSnapshot(sdk, { maxProbe: 1, activityLedger: createActivityLedger({ warmupMs: 0 }) });
  assert.equal(sample.sessions.candidateCount, 2);
  assert.equal(sample.sessions.probedCount, 1);
  assert.equal(sample.sessions.complete, false);
});

// 2026-12-29 复查：前一夜的关机被一条收不到收工信号的旧忙拖死。
// 会话层 session:context 当场报 idle，账本还记着忙，两边打架时得听会话层的。
test("会话层当场说停了，账本还记着忙也不拦", async () => {
  const now = Date.now();
  const ledger = createActivityLedger();
  ledger.note({ type: "turn_start" }, "/tmp/stuck.jsonl", now);
  const sdk = {
    bus: {
      request: async (name) => {
        if (name === "session:list") return { sessions: [{ sessionId: "sess_stuck", path: "/tmp/stuck.jsonl", modified: now }] };
        if (name === "session:context") return { isStreaming: false, isCompacting: false, pendingMessageCount: 0 };
        return null;
      },
    },
    tasks: { list: async () => [] },
  };
  const snapshot = await sampleIdleSnapshot(sdk, { activityLedger: () => ledger });
  assert.equal(snapshot.busy.length, 0, "会话层说它没在干活，账本那条旧忙不算数");
  assert.equal(snapshot.events.ignoredBySessions, 1, "放掉了几条要看得见");
  assert.equal(snapshot.events.busyCount, 1, "账本自己还记着忙，只是不拿来拦关机");
  const summary = summarizeSnapshot(snapshot);
  const verdict = judgeIdle({ idleMs: 600_000, maxWaitMs: 3_600_000, armedAt: 1_000, idleSince: 1_000 }, summary, 1_001_000);
  assert.equal(verdict.busy, false);
  assert.equal(verdict.fire, true);
});

test("会话层说停了只放它自己那条，别的账本忙照拦", async () => {
  const now = Date.now();
  const ledger = createActivityLedger();
  ledger.note({ type: "turn_start" }, "/tmp/stuck.jsonl", now);
  ledger.note({ type: "turn_start" }, CODE_PATH, now);
  const sdk = {
    bus: {
      request: async (name) => {
        if (name === "session:list") return { sessions: [{ sessionId: "sess_stuck", path: "/tmp/stuck.jsonl", modified: now }] };
        if (name === "session:context") return { isStreaming: false, pendingMessageCount: 0 };
        return null;
      },
    },
    tasks: { list: async () => [] },
  };
  const snapshot = await sampleIdleSnapshot(sdk, { activityLedger: () => ledger });
  assert.equal(snapshot.busy.length, 1);
  assert.equal(snapshot.busy[0].path, CODE_PATH, "Code 页那段探不到，账本照旧拦");
  assert.equal(snapshot.events.ignoredBySessions, 1);
});
