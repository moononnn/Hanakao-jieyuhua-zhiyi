// 排队话单的状态机测试。
// 覆盖四件容易出错的事：写一句、写一串话、同一句排 N 轮，
// 以及「你自己开口它就停」（人优先，误判方向单向）。
import test from "node:test";
import assert from "node:assert/strict";
import {
  buildQueueItems,
  describeQueuePlan,
  describeQueueWhen,
  normalizeQueueRounds,
  planTotalRounds,
  QUEUE_MAX_ROUNDS,
  QueuePlanRegistry,
} from "../lib/queue-plan.js";

test("轮数收敛到 1~50", () => {
  assert.equal(normalizeQueueRounds(1), 1);
  assert.equal(normalizeQueueRounds(50), 50);
  assert.equal(normalizeQueueRounds(999), 50);
  assert.equal(normalizeQueueRounds(0), 1);
  assert.equal(normalizeQueueRounds("abc"), 1);
  assert.equal(normalizeQueueRounds("7"), 7);
});

test("写一句就是一句话，排一轮", () => {
  const built = buildQueueItems("那我们先吃饭，回头再聊这个？");
  assert.equal(built.ok, true);
  assert.equal(built.items.length, 1);
  assert.equal(built.items[0].text, "那我们先吃饭，回头再聊这个？");
  assert.equal(built.items[0].repeat, 1);
  assert.equal(built.total, 1);
});

test("写几句按行拆开，一轮一句", () => {
  const built = buildQueueItems("第一句\n第二句\n\n  第三句  ");
  assert.equal(built.ok, true);
  assert.equal(built.items.length, 3, "空行要丢掉，行内多余空白要收掉");
  assert.equal(built.items[0].text, "第一句");
  assert.equal(built.items[2].text, "第三句");
  assert.equal(built.total, 3);
});

test("同一句排 N 轮：每一句都重复 N 次", () => {
  const built = buildQueueItems("请继续", { rounds: 3 });
  assert.equal(built.ok, true);
  assert.equal(built.items.length, 1);
  assert.equal(built.items[0].repeat, 3);
  assert.equal(built.total, 3);
});

test("空内容与超长内容都拒掉", () => {
  const empty = buildQueueItems("   \n  ");
  assert.equal(empty.ok, false);
  assert.match(empty.error, /先写一句/);
  const tooLong = buildQueueItems("字".repeat(501));
  assert.equal(tooLong.ok, false);
  assert.match(tooLong.error, /500/);
});

test("总轮数超过上限就拒掉，不静默截断", () => {
  const built = buildQueueItems("一句\n两句\n三句", { rounds: 20 });
  assert.equal(built.ok, false);
  assert.match(built.error, /上限/);
  assert.equal(built.total, 60);
  const ok = buildQueueItems("一句\n两句", { rounds: 25 });
  assert.equal(ok.ok, true);
  assert.equal(ok.total, 50);
  assert.equal(QUEUE_MAX_ROUNDS, 50);
});

test("话单按顺序往下走：先这句 N 轮，再下一句", () => {
  const registry = new QueuePlanRegistry();
  const built = buildQueueItems("请继续\n换个话题", { rounds: 2 });
  const started = registry.start({ sessionId: "s1", items: built.items });
  assert.equal(started.ok, true);
  assert.equal(started.state.total, 4);

  assert.equal(registry.nextText("s1"), "请继续");
  registry.markFired("s1");
  assert.equal(registry.nextText("s1"), "请继续", "同一句还要再排一轮");
  registry.markFired("s1");
  assert.equal(registry.nextText("s1"), "换个话题", "这句排够了，换下一句");
  registry.markFired("s1");
  assert.equal(registry.nextText("s1"), "换个话题");
  const after = registry.markFired("s1");
  assert.equal(after.status, "finished", "发满就该收工");
  assert.equal(after.done, 4);
  assert.equal(registry.nextText("s1"), null);
});

test("你自己开口它就停：人优先，不跟人抢麦", () => {
  const registry = new QueuePlanRegistry();
  const built = buildQueueItems("请继续", { rounds: 3 });
  registry.start({ sessionId: "s1", items: built.items });
  registry.markFired("s1");
  const stopped = registry.onUserMessage("s1");
  assert.equal(stopped.status, "stopped");
  assert.equal(registry.get("s1"), null, "停了之后就不该再有下一句");
  assert.equal(registry.nextText("s1"), null);
});

test("自己发的那句不算插话（单向误判：宁可不停）", () => {
  const registry = new QueuePlanRegistry();
  const built = buildQueueItems("请继续", { rounds: 2 });
  registry.start({ sessionId: "s1", items: built.items });
  registry.markFired("s1");
  assert.equal(registry.isOwnPrompt("s1", "请继续"), true);
  assert.equal(registry.isOwnPrompt("s1", "我们换个话题吧"), false);
  assert.equal(registry.isOwnPrompt("s2", "请继续"), false, "别的对话不算");
});

test("还挂在宿主排队的那一句没被接走时，不再送下一句", () => {
  const registry = new QueuePlanRegistry();
  const built = buildQueueItems("第一句\n第二句", { rounds: 1 });
  registry.start({ sessionId: "s1", items: built.items });
  registry.markFired("s1");
  registry.markQueued("s1");
  assert.equal(registry.isPending("s1"), true);
  assert.equal(registry.nextText("s1"), null, "还没被接走就送下一句，两句会挤在一起");
  registry.markDelivered("s1");
  assert.equal(registry.isPending("s1"), false);
  assert.equal(registry.nextText("s1"), "第二句");
});

test("状态条那句话写的是排到第几轮", () => {
  const registry = new QueuePlanRegistry();
  const built = buildQueueItems("一句\n两句\n三句", { rounds: 1 });
  registry.start({ sessionId: "s1", items: built.items });
  assert.equal(describeQueuePlan(registry.get("s1")), "排队中 第 1/3 轮");
  registry.markFired("s1");
  assert.equal(describeQueuePlan(registry.get("s1")), "排队中 第 2/3 轮");
  assert.equal(describeQueuePlan(null), "");
});

test("没有会话编号就不给建单", () => {
  const registry = new QueuePlanRegistry();
  const built = buildQueueItems("一句话");
  const started = registry.start({ sessionId: "", items: built.items });
  assert.equal(started.ok, false);
  assert.match(started.error, /哪段对话/);
});

test("总轮数是每句次数之和", () => {
  assert.equal(planTotalRounds([{ repeat: 2 }, { repeat: 3 }]), 5);
  assert.equal(planTotalRounds([]), 0);
});

// ── 定时发送 ──
// 定时只管「第一句什么时候开口」；到点之前一句都不发，到点后照原来的节奏走。
test("定时话单：没到点不算到点，到点后才轮到它", () => {
  const now = Date.now();
  const registry = new QueuePlanRegistry({ now: () => now });
  const built = buildQueueItems("早点睡");
  const at = now + 30 * 60 * 1000;
  const started = registry.start({ sessionId: "s1", items: built.items, scheduledAt: at });
  assert.equal(started.state.scheduledAt, at);
  assert.equal(registry.isDue("s1"), false, "还没到点，不该发");
  assert.match(describeQueuePlan(registry.get("s1")), /^定时 .+ 发$/, "没到点时状态条说的是几点发");
  assert.equal(registry.peekText("s1"), "早点睡", "下一句还等着，只是不发");
  registry.clearSchedule("s1");
  assert.equal(registry.isDue("s1"), true);
  assert.equal(describeQueuePlan(registry.get("s1")), "排队中 第 1/1 轮", "发了之后回到排队文案");
});

test("定时时间已经过去就不算定时，否则话单会永久卡住", () => {
  const now = Date.now();
  const registry = new QueuePlanRegistry({ now: () => now });
  const built = buildQueueItems("一句");
  const started = registry.start({ sessionId: "s1", items: built.items, scheduledAt: now - 1_000 });
  assert.equal(started.state.scheduledAt, 0);
  assert.equal(registry.isDue("s1"), true);
});

test("定时那一刻说成人话：今天的点不写日期，明天的带「明天」", () => {
  const base = new Date();
  base.setHours(9, 0, 0, 0);
  const today = base.getTime();
  assert.equal(describeQueueWhen(today + 3 * 3600_000, today), "12:00");
  assert.equal(describeQueueWhen(today + 27 * 3600_000, today), "明天 12:00");
  assert.equal(describeQueueWhen(0), "");
});

// 两套编号（sess_xxx / 文件名式 UUID）在钩子、事件、球桥三处不总一致。
// 2026-10-23 实机：轮末拿钩子编号去 get() 拿不到话单，就静默 return，
// 「排 2 轮只发 1 轮」就是从这儿来的。
test("编号对不上时按唯一在跑兜底，两份在跑就不乱认", () => {
  const registry = new QueuePlanRegistry();
  const built = buildQueueItems("一句话");
  registry.start({ sessionId: "sess_a", items: built.items });
  assert.equal(registry.resolve("sess_a").sessionId, "sess_a", "编号对上就直给");
  assert.equal(registry.resolve("sess_other").sessionId, "sess_a", "只有一份在跑就认它");
  registry.start({ sessionId: "sess_b", items: built.items });
  assert.equal(registry.resolve("sess_other"), null, "两份都在跑时不许乱认");
  assert.equal(registry.resolve("sess_b").sessionId, "sess_b");
});

// 「自己盯会话忙闲」那一路不看 pending：它只关心「还有没有下一句」。
test("peekText 不问宿主排着没有，nextText 问", () => {
  const registry = new QueuePlanRegistry();
  const built = buildQueueItems("第一句\n第二句", { rounds: 1 });
  registry.start({ sessionId: "s1", items: built.items });
  registry.markFired("s1");
  registry.markQueued("s1");
  assert.equal(registry.nextText("s1"), null, "排队语义那一路：没被接走就不发下一句");
  assert.equal(registry.peekText("s1"), "第二句", "心跳那一路：只看下一句是什么");
});

// 我们自己发的那句，要**在发之前**就记上。
// 2026-10-22 实机踩的坑：发消息会立刻起一轮，宿主在那之前就可能跑 before-start 钩子，
// 钩子靠 sentTexts 认「这是我们自己的」——认错了就当成用户插话，把整份话单停了。

test("发之前就记下「这是我们发的话」", () => {
  const registry = new QueuePlanRegistry();
  const built = buildQueueItems("来试试？");
  registry.start({ sessionId: "s1", items: built.items });
  assert.equal(registry.isOwnPrompt("s1", "来试试？"), false, "还没发，不能算我们的话");
  registry.markSending("s1", "来试试？");
  assert.equal(registry.isOwnPrompt("s1", "来试试？"), true);
  assert.equal(registry.isOwnPrompt("s1", "你好呀"), false, "用户自己说的话不算我们的");
});

test("发之前记下的那句话不占轮数", () => {
  const registry = new QueuePlanRegistry();
  const built = buildQueueItems("一句", { rounds: 2 });
  registry.start({ sessionId: "s1", items: built.items });
  registry.markSending("s1", "一句");
  assert.equal(registry.get("s1").done, 0, "记下不等于发出，轮数不能动");
  registry.markFired("s1");
  assert.equal(registry.get("s1").done, 1);
  assert.equal(describeQueuePlan(registry.get("s1")), "排队中 第 2/2 轮");
});

test("用户自己开口时话单停：我们发的那句不算用户插话", () => {
  const registry = new QueuePlanRegistry();
  const built = buildQueueItems("来试试？");
  registry.start({ sessionId: "s1", items: built.items });
  registry.markSending("s1", "来试试？");
  // 宿主把 our 提示接走时跑的就是这个钩子：认得出是我们的话 → 只清「在排」标记。
  registry.markDelivered("s1");
  assert.equal(registry.get("s1").status, "running", "我们自己的话不能把话单停了");
  // 用户插话则相反：话单当场停。
  const stopped = registry.onUserMessage("s1");
  assert.equal(stopped.status, "stopped");
  assert.equal(registry.get("s1"), null, "停掉的话单不留在表里");
});
