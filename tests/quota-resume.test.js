import test from "node:test";
import assert from "node:assert/strict";
import {
  QUOTA_RETRY_DELAY_MS,
  QUOTA_WAIT_DEFAULT_MS,
  QuotaWaitRegistry,
  buildQuotaWaitPlan,
  classifyQuotaWindow,
  formatQuotaWaitAt,
  normalizeQuotaUsage,
  parseQuotaResetAt,
  quotaWaitFromUsage,
  shouldQueryCodexQuota,
} from "../lib/quota-resume.js";
import { codexUsageHeaders, codexUsageUrl, normalizeCodexCredentials } from "../lib/quota-usage.js";
import { normalizeResumeConfig } from "../lib/resume-watch.js";

const NOW = Date.parse("2026-12-26T06:00:00Z");

test("凡是额度窗口用完、能等回来的才进等待；余额、欠费、月度账单不算", () => {
  assert.equal(classifyQuotaWindow({ errorMessage: "Codex error: The usage limit has been reached" }, { now: NOW })?.kind, "window");
  assert.equal(classifyQuotaWindow({ errorMessage: "You have hit your ChatGPT usage limit (plus plan). Try again in ~31 min." }, { now: NOW })?.kind, "window");
  assert.equal(classifyQuotaWindow({ errorMessage: "额度已用完，3 小时后重置" }, { now: NOW })?.kind, "window");
  assert.equal(classifyQuotaWindow({ errorMessage: "账户余额不足，请充值后重试" }, { now: NOW }), null);
  assert.equal(classifyQuotaWindow({ errorMessage: "insufficient_quota" }, { now: NOW }), null);
  assert.equal(classifyQuotaWindow({ errorMessage: "本月额度已用完" }, { now: NOW }), null);
  assert.equal(classifyQuotaWindow({ errorMessage: "Connection error." }, { now: NOW }), null);
  assert.equal(classifyQuotaWindow(null, { now: NOW }), null);
});

test("从错误原文抠重置时间：相对时长、ISO、epoch、钟点都能认", () => {
  assert.equal(parseQuotaResetAt("Try again in ~31 min.", NOW), NOW + 31 * 60_000);
  assert.equal(parseQuotaResetAt("resets at 2026-12-26T15:00:00Z", NOW), Date.parse("2026-12-26T15:00:00Z"));
  assert.equal(parseQuotaResetAt('"reset_at": 1798268400', NOW), 1_798_268_400_000);
  assert.equal(parseQuotaResetAt("额度已用完，3 小时后重置", NOW), NOW + 3 * 3600_000);
  assert.equal(parseQuotaResetAt("约 2 小时 15 分钟后可重试", NOW), NOW + (2 * 3600 + 15 * 60) * 1000);
  // 14:00 CST 时 resets 3pm (Asia/Shanghai) = 15:00 CST = 07:00Z
  assert.equal(parseQuotaResetAt("You've hit your limit · resets 3pm (Asia/Shanghai)", NOW), Date.parse("2026-12-26T07:00:00Z"));
  // 没有重置/重试字样的时间不当数
  assert.equal(parseQuotaResetAt("something happened at 3pm", NOW), null);
  assert.equal(parseQuotaResetAt("", NOW), null);
});

test("Codex 余量归一化：满的窗口按它的重置时间等，没满就是已恢复", () => {
  const usage = normalizeQuotaUsage({
    rate_limit: {
      allowed: true,
      limit_reached: true,
      primary_window: { used_percent: 100, limit_window_seconds: 18_000, reset_after_seconds: 300, reset_at: 1_798_268_400 },
      secondary_window: { used_percent: 40, limit_window_seconds: 604_800, reset_at: 1_798_768_400 },
    },
  }, NOW);
  assert.equal(usage.limitReached, true);
  assert.deepEqual(quotaWaitFromUsage(usage, NOW), { recovered: false, resetAt: 1_798_268_400_000 });

  const both = normalizeQuotaUsage({
    rate_limit: {
      allowed: false,
      limit_reached: true,
      primary_window: { used_percent: 100, reset_at: 1_798_268_400 },
      secondary_window: { used_percent: 100, reset_at: 1_798_768_400 },
    },
  }, NOW);
  assert.equal(quotaWaitFromUsage(both, NOW).resetAt, 1_798_768_400_000);

  const idle = normalizeQuotaUsage({
    rate_limit: { allowed: true, limit_reached: false, primary_window: { used_percent: 30, reset_at: 1_798_268_400 } },
  }, NOW);
  assert.equal(quotaWaitFromUsage(idle, NOW).recovered, true);

  assert.equal(quotaWaitFromUsage(null, NOW), null);
  assert.equal(quotaWaitFromUsage(normalizeQuotaUsage({}, NOW), NOW), null);
});

test("恢复时间超过一天的不等（周限额之类），一天之内的照常等", () => {
  const longUsage = normalizeQuotaUsage({
    rate_limit: {
      allowed: false,
      limit_reached: true,
      primary_window: { used_percent: 10, reset_at: Math.floor((NOW + 3 * 3600_000) / 1000) },
      secondary_window: { used_percent: 100, reset_at: Math.floor((NOW + 3 * 24 * 3600_000) / 1000) },
    },
  }, NOW);
  assert.equal(buildQuotaWaitPlan({ signal: { errorMessage: "usage limit reached" }, usage: longUsage, now: NOW }), null, "余量说三天后才恢复，不等");

  const isoTwoDays = new Date(NOW + 2 * 24 * 3600_000).toISOString();
  assert.equal(buildQuotaWaitPlan({ signal: { errorMessage: `usage limit reached, resets at ${isoTwoDays}` }, now: NOW }), null, "原文说两天后，不等");
  assert.equal(buildQuotaWaitPlan({ signal: { errorMessage: "usage limit reached, try again in ~31 min" }, now: NOW })?.source, "text", "31 分钟照等");
  assert.equal(buildQuotaWaitPlan({ signal: { errorMessage: "usage limit reached, try again in 2 hours" }, now: NOW })?.source, "text", "两小时照等");
});

test("等待方案：余量优先，其次原文时间，再不行按 5 小时", () => {
  const usage = normalizeQuotaUsage({
    rate_limit: {
      allowed: true,
      limit_reached: true,
      primary_window: { used_percent: 100, reset_at: 1_798_268_400 },
    },
  }, NOW);
  const byUsage = buildQuotaWaitPlan({ signal: { errorMessage: "Codex error: The usage limit has been reached" }, usage, now: NOW });
  assert.equal(byUsage.source, "usage");
  assert.ok(byUsage.resetAt > 1_798_268_400_000 && byUsage.resetAt < 1_798_268_400_000 + 60_000, "重置时间后缓一下");

  const byText = buildQuotaWaitPlan({ signal: { errorMessage: "usage limit hit, try again in ~31 min." }, now: NOW });
  assert.equal(byText.source, "text");
  assert.equal(byText.resetAt, NOW + 31 * 60_000 + 15_000);

  const byDefault = buildQuotaWaitPlan({ signal: { errorMessage: "The usage limit has been reached" }, now: NOW });
  assert.equal(byDefault.source, "default");
  assert.ok(byDefault.resetAt >= NOW + QUOTA_WAIT_DEFAULT_MS);

  assert.equal(buildQuotaWaitPlan({ signal: { errorMessage: "余额不足" }, now: NOW }), null);
});

test("只有 Codex/ChatGPT 的额度才去查余量接口", () => {
  assert.equal(shouldQueryCodexQuota({ errorMessage: "Codex error: The usage limit has been reached" }), true);
  assert.equal(shouldQueryCodexQuota({ errorMessage: "You have hit your ChatGPT usage limit" }), true);
  assert.equal(shouldQueryCodexQuota({ errorMessage: "额度已用完，3 小时后重置" }), false);
});

test("等待账本：到点才取，取走的不会被第二个泵再取一次，改期/取消/存盘都认", () => {
  let clock = 1_000;
  const waits = new QuotaWaitRegistry({ now: () => clock });
  waits.upsert({ sessionId: "sess_a", agentId: "hanako", resetAt: 5_000, source: "text" });
  waits.upsert({ sessionId: "sess_b", agentId: "hanako", resetAt: 9_000, source: "usage" });
  assert.equal(waits.due(4_999).length, 0);
  assert.deepEqual(waits.due(5_000).map((w) => w.sessionId), ["sess_a"]);

  const claimed = waits.claim("sess_a");
  assert.equal(claimed.inFlight, true);
  assert.equal(waits.claim("sess_a"), null, "同一笔不能同时被取两次");
  const dueLater = waits.due(10_000);
  assert.equal(dueLater.some((w) => w.sessionId === "sess_a"), false, "在跑的不算到点");
  assert.deepEqual(dueLater.map((w) => w.sessionId), ["sess_b"]);
  assert.equal(waits.isActive("sess_a", claimed.token), true);
  assert.equal(waits.isActive("sess_a", claimed.token + 1), false);

  // 在跑时再报一次额度错：不改它的时间
  waits.upsert({ sessionId: "sess_a", resetAt: 3_000 });
  assert.equal(waits.get("sess_a").resetAt, 5_000);

  const rescheduled = waits.reschedule("sess_a", claimed.token, 20_000, "还没恢复");
  assert.equal(rescheduled.resetAt, 20_000);
  assert.equal(rescheduled.inFlight, false);
  assert.equal(waits.isActive("sess_a", claimed.token), false, "改期后旧 token 作废");
  assert.equal(waits.due(20_000).some((w) => w.sessionId === "sess_a"), true);

  assert.equal(waits.complete("sess_b", 999), false);
  assert.equal(waits.cancel("sess_b").sessionId, "sess_b");
  assert.equal(waits.get("sess_b"), null);

  // 存盘 → 读回：不保留 inFlight，字段不丢
  const again = waits.claim("sess_a");
  const restored = new QuotaWaitRegistry().restore(waits.snapshot());
  assert.equal(restored.length, 1);
  assert.equal(restored[0].sessionId, "sess_a");
  assert.equal(restored[0].resetAt, 20_000);
  assert.equal(restored[0].inFlight, false);
  assert.equal(again.inFlight, true);
});

test("失败后改期的间隔是正的，时间给人看今天/明天", () => {
  assert.ok(QUOTA_RETRY_DELAY_MS > 0);
  assert.equal(formatQuotaWaitAt(Date.parse("2026-12-26T15:30:00+08:00"), Date.parse("2026-12-26T14:00:00+08:00")), "15:30");
  assert.equal(formatQuotaWaitAt(Date.parse("2026-12-27T03:30:00+08:00"), Date.parse("2026-12-26T14:00:00+08:00")), "明天 03:30");
  assert.equal(formatQuotaWaitAt(0), "");
});

test("压缩是可选勾选：缺省开着，显式 false 才不压", () => {
  assert.equal(normalizeResumeConfig({}).quotaCompact, true);
  assert.equal(normalizeResumeConfig({ quotaCompact: false }).quotaCompact, false);
  assert.equal(normalizeResumeConfig({ quotaCompact: "no" }).quotaCompact, true);
});

test("触发时预压只试一次，成功时间与已试标记都会存盘读回", () => {
  const waits = new QuotaWaitRegistry({ now: () => 1_000 });
  waits.upsert({ sessionId: "sess_p", resetAt: 5_000 });
  assert.equal(waits.markPrecompactTried("sess_p"), true);
  assert.equal(waits.markPrecompactTried("sess_p"), false, "同一笔只试一次");
  const marked = waits.markPrecompacted("sess_p", 2_345);
  assert.equal(marked.precompactedAt, 2_345);
  // 重复报错（upsert）不抹掉预压状态
  const again = waits.upsert({ sessionId: "sess_p", resetAt: 6_000 });
  assert.equal(again.precompactTried, true);
  assert.equal(again.precompactedAt, 2_345);
  const snap = waits.snapshot()[0];
  assert.equal(snap.precompactTried, true);
  assert.equal(snap.precompactedAt, 2_345);
  const restored = new QuotaWaitRegistry().restore([snap])[0];
  assert.equal(restored.precompactTried, true);
  assert.equal(restored.precompactedAt, 2_345);
});

test("手动挂的等待带自己的 compact 选择：存盘、读回、重复 upsert 都留着", () => {
  const waits = new QuotaWaitRegistry();
  const off = waits.upsert({ sessionId: "sess_m", resetAt: 9_000, manual: true, compact: false });
  assert.equal(off.manual, true);
  assert.equal(off.compact, false);
  const preserved = waits.upsert({ sessionId: "sess_m", resetAt: 10_000 });
  assert.equal(preserved.manual, true);
  assert.equal(preserved.compact, false, "没显式传 compact 时沿用旧选择");
  const restored = new QuotaWaitRegistry().restore(waits.snapshot())[0];
  assert.equal(restored.manual, true);
  assert.equal(restored.compact, false);
  const on = waits.upsert({ sessionId: "sess_m", resetAt: 11_000, manual: true, compact: true });
  assert.equal(on.compact, true);
});

test("等待账本：按文件名记下的等待可改记到稳定编号，路径一并存盘读回", () => {
  const waits = new QuotaWaitRegistry();
  const p = "D:\\HanaHome\\.hanako\\agents\\hanako\\sessions\\2026-12-25T23-55-54-036Z_01a2afa1-eb34-73af-8e46-01ed4ac67144.jsonl";
  waits.upsert({ sessionId: "2026-12-25T23-55-54-036Z_01a2afa1-eb34-73af-8e46-01ed4ac67144", resetAt: 5_000, sessionPath: p });
  assert.equal(waits.get("2026-12-25T23-55-54-036Z_01a2afa1-eb34-73af-8e46-01ed4ac67144").sessionPath, p);
  assert.equal(waits.rekey("2026-12-25T23-55-54-036Z_01a2afa1-eb34-73af-8e46-01ed4ac67144", "sess_5h", { sessionPath: p }), true);
  assert.equal(waits.get("2026-12-25T23-55-54-036Z_01a2afa1-eb34-73af-8e46-01ed4ac67144"), null);
  const moved = waits.get("sess_5h");
  assert.equal(moved.sessionId, "sess_5h");
  assert.equal(moved.sessionPath, p);
  const restored = new QuotaWaitRegistry().restore(waits.snapshot())[0];
  assert.equal(restored.sessionId, "sess_5h");
  assert.equal(restored.sessionPath, p, "路径随 snapshoot 存盘并读回");
});

test("Codex 余量请求：只从宿主凭据拿 Bearer，不落盘不输出", () => {
  assert.equal(normalizeCodexCredentials({ apiKey: "sk-x", accountId: "acc" }).accountId, "acc");
  assert.equal(normalizeCodexCredentials({ headers: { Authorization: "Bearer sk-h" } }).apiKey, "sk-h");
  assert.equal(normalizeCodexCredentials({ error: "skip" }), null);
  assert.equal(codexUsageUrl(""), "https://chatgpt.com/backend-api/wham/usage");
  assert.equal(codexUsageUrl("https://chatgpt.com"), "https://chatgpt.com/api/codex/usage");
  const headers = codexUsageHeaders({ apiKey: "sk-x", accountId: "acc" });
  assert.equal(headers.Authorization, "Bearer sk-x");
  assert.equal(headers["ChatGPT-Account-Id"], "acc");
});
