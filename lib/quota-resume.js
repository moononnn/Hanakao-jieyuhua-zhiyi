// 解语花 — 「额度窗口用完 → 等它恢复 → 压缩上下文 → 补一句继续哈」的判定与等待账本。
//
// 这是断点续接的第三条路：前两条（resume-watch 的异常续接、continue-loop 的循环续接）
// 都假设「模型那头接得住」。额度窗口用完时模型那头的门是关着的，补多少句都进不去；
// 但门会自己重新打开（5 小时窗口 / 周窗口到点重置），所以这里只做一件事：
//   认出门关着 → 算出它什么时候开 → 记一笔等待 → 到点由上层先压缩再续接。
//
// 本文件全是纯逻辑（解析、归一化、账本），不发请求、不碰文件、不调时钟（now 由参数给）。
// 真正查 Codex 余量在 lib/quota-usage.js，真正压缩与发送在 index.js 的 pumpQuotaResume。

export const QUOTA_WAIT_DEFAULT_MS = 5 * 60 * 60_000; // 拿不到重置时间时，先按一个 5 小时窗口等
export const QUOTA_RESET_MARGIN_MS = 15_000;          // 到点后再缓一下，别卡在窗口刷新那一秒
export const QUOTA_RETRY_DELAY_MS = 10 * 60_000;      // 到点还没恢复：隔一会儿再试
export const QUOTA_MAX_ATTEMPTS = 12;                 // 试这么多次还没成就不再自动试，免得不眠不休
// 等待上限：一天（2026-12-26 作者划的范围）——5 小时 / 当天能好的额度才等；
// 周限额这种超过 1 天的干脆不等：反正每天关机，等到头来也是白记一笔。
export const QUOTA_MAX_WAIT_MS = 24 * 60 * 60_000;
// 解析时的宽松上限（防脏数据），真正的「等不等」由 QUOTA_MAX_WAIT_MS 在 buildQuotaWaitPlan 里判。
const QUOTA_PARSE_SANITY_MS = 30 * 24 * 60 * 60_000;

const BALANCE_RE = [
  // 余额、欠费、账单：充了钱才会好，不能等。
  /insufficient[_\s-]?(?:quota|balance|credit|credits|funds)/i,
  /credit balance (?:is )?too low/i,
  /out of (?:credits?|balance)/i,
  /\bno (?:remaining )?(?:credits?|balance)\b/i,
  /payment required/i,
  /\b402\b/,
  /余额(?:不足|已?用完|用尽|为 ?0|不够)|账户余额|账号余额/,
  /欠费|请(?:先)?充值|请续费|充值后重试/,
  /每月额度|本月额度|月度额度|monthly/i,
];

const WINDOW_RE = [
  /\busage[_ ]limit\b/i,
  /\bhit your\b.{0,24}\b(?:usage )?limit\b/i,
  /\b(?:5|five)[-\s]?hour\b.{0,24}\b(?:limit|quota)\b/i,
  /\b(?:limit|quota)\b.{0,24}\b(?:reached|exceeded)\b/i,
  /\bweekly\b.{0,16}\b(?:limit|quota)\b/i,
  /(?:额度|限额|配额|用量|使用量).{0,10}(?:已?用完|用尽|耗尽|达到上限|超限|已满|用完)/,
  /(?:限额|额度).{0,8}(?:重置|恢复)/,
];

function signalParts(signal) {
  const parts = [];
  const push = (value) => {
    if (typeof value === "string" && value.trim()) parts.push(value.trim());
    else if (value && typeof value === "object") {
      for (const key of ["errorMessage", "finalError", "error", "message", "reason"]) push(value[key]);
    }
  };
  if (signal && typeof signal === "object") {
    for (const key of ["errorMessage", "finalError", "error", "message", "reason"]) push(signal[key]);
  }
  return parts;
}

export function quotaSignalText(signal) {
  return signalParts(signal).join(" · ").replace(/\s+/g, " ").trim();
}

function isBalanceProblem(text) {
  return BALANCE_RE.some((re) => re.test(text));
}

function isWindowProblem(text) {
  return WINDOW_RE.some((re) => re.test(text));
}

/** 这条错误是不是 Codex/ChatGPT 的额度（只有它家能用 wham/usage 精确查重置时间）。 */
export function shouldQueryCodexQuota(signalOrText) {
  const text = typeof signalOrText === "string" ? signalOrText : quotaSignalText(signalOrText);
  return /openai-codex|\bcodex\b|chatgpt/i.test(text);
}

// ── 从错误原文里抠重置时间 ──────────────────────────────────────────────

const DURATION_TOKEN_RE = /(\d+(?:\.\d+)?)\s*(days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s|天|小时|个小时|时|分钟|分|秒)/gi;
const UNIT_MS = { d: 86400_000, day: 86400_000, days: 86400_000, h: 3600_000, hr: 3600_000, hrs: 3600_000, hour: 3600_000, hours: 3600_000, m: 60_000, min: 60_000, mins: 60_000, minute: 60_000, minutes: 60_000, s: 1000, sec: 1000, secs: 1000, second: 1000, seconds: 1000, 天: 86400_000, 小时: 3600_000, 个小时: 3600_000, 时: 3600_000, 分钟: 60_000, 分: 60_000, 秒: 1000 };

function durationMsOf(fragment) {
  let total = 0;
  let matched = false;
  DURATION_TOKEN_RE.lastIndex = 0;
  let m;
  while ((m = DURATION_TOKEN_RE.exec(fragment)) !== null) {
    const unit = UNIT_MS[String(m[2]).toLowerCase()];
    const n = Number(m[1]);
    if (unit && Number.isFinite(n)) {
      total += n * unit;
      matched = true;
    }
  }
  return matched ? total : null;
}

/** 相对说法：Try again in ~31 min / 3 小时后重置 / 约 2 小时 15 分钟后可重试。 */
function parseRelativeWait(text, now) {
  const leadIns = [
    /(?:try again|retry|available again|can try again|resets?|reset|恢复|重置|再试|重试)[^0-9]{0,24}(?:(?:in|after|about)\s*)?~?\s*([0-9][0-9a-zA-Z\u4e00-\u9fa5.\s]{0,40}?)(?=$|[，。；;,.（(]|后|之后|后可|后再)/i,
  ];
  for (const re of leadIns) {
    const m = text.match(re);
    if (!m) continue;
    const ms = durationMsOf(m[1]);
    if (ms && ms > 0) return { ms };
  }
  // 中文语序：约 31 分钟后重置 / 2 小时后可重试
  const zh = text.match(/(?:约|大约|大概)?\s*([0-9][0-9\s]*(?:(?:天|个?小时|分钟|分|秒)[0-9\s]*)+)(?:后|之后)(?:可?重试|再试|恢复|重置|可用)?/);
  if (zh) {
    const ms = durationMsOf(zh[1]);
    if (ms && ms > 0) return { ms };
  }
  return null;
}

/** 绝对时间戳：ISO 或 reset_at 秒/毫秒。 */
function parseAbsoluteReset(text) {
  const iso = text.match(/(?:resets?(?:_at)?|reset(?:_at)?|重置(?:时间)?|恢复(?:时间)?)\s*(?:at|on|to|于|在|为|是)?\s*[:：]?\s*(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)/i);
  if (iso) {
    const raw = iso[1].replace(" ", "T");
    const ts = Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw) ? raw : `${raw}`);
    if (Number.isFinite(ts)) return ts;
  }
  const epoch = text.match(/(?:reset_at|resets_at|resetAt)["']?\s*[:=]?\s*(\d{10,13})/i);
  if (epoch) {
    const n = Number(epoch[1]);
    if (Number.isFinite(n) && n > 0) return n > 1e12 ? n : n * 1000;
  }
  return null;
}

function zoneParts(ms, timeZone) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
  const out = {};
  for (const part of fmt.formatToParts(new Date(ms))) out[part.type] = part.value;
  const hour = Number(out.hour) % 24;
  return { year: Number(out.year), month: Number(out.month), day: Number(out.day), hour, minute: Number(out.minute), second: Number(out.second) };
}

function zoneOffsetMs(ms, timeZone) {
  const p = zoneParts(ms, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(ms / 1000) * 1000;
}

function validZone(name) {
  if (!name) return null;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name });
    return name;
  } catch {
    return null;
  }
}

/** 「resets at 3pm (Asia/Shanghai)」这类钟点：换算成下一次出现的那个时刻。 */
function nextClockTime(text, now) {
  const m = text.match(/(?:resets?|try again|reset|可用|重置|恢复)\s*(?:at|on|于|在)?\s*~?\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?(?![0-9:])(?:\s*\(([^)]+)\))?/i);
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = m[2] === undefined ? 0 : Number(m[2]);
  const ampm = String(m[3] || "").toLowerCase();
  if (ampm === "pm" && hour < 12) hour += 12;
  if (ampm === "am" && hour === 12) hour = 0;
  if (!(hour >= 0 && hour <= 23) || !(minute >= 0 && minute <= 59)) return null;
  const zone = validZone(String(m[4] || "").trim()) || null;
  try {
    const tz = zone || Intl.DateTimeFormat().resolvedOptions().timeZone;
    for (let dayAdd = 0; dayAdd <= 1; dayAdd++) {
      const p = zoneParts(now, tz);
      const guess = Date.UTC(p.year, p.month - 1, p.day + dayAdd, hour, minute);
      const off1 = zoneOffsetMs(guess, tz);
      let ts = guess - off1;
      const off2 = zoneOffsetMs(ts, tz);
      if (off2 !== off1) ts = guess - off2;
      if (ts > now + 1000) return ts;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * 从错误原文抠「什么时候恢复」。认不出返回 null（调用方再按默认等法）。
 * 必须带重置/重试的字样才认，不拿文中随便一个数字当时间。
 */
export function parseQuotaResetAt(text, now = Date.now()) {
  const value = String(text || "");
  if (!value.trim()) return null;
  const abs = parseAbsoluteReset(value);
  if (abs && abs > now && abs - now <= QUOTA_PARSE_SANITY_MS) return abs;
  const rel = parseRelativeWait(value, now);
  if (rel) {
    const at = now + rel.ms;
    if (rel.ms > 0 && at - now <= QUOTA_PARSE_SANITY_MS) return at;
  }
  const clock = nextClockTime(value, now);
  if (clock && clock > now && clock - now <= QUOTA_PARSE_SANITY_MS) return clock;
  return null;
}

/**
 * 这次断联是不是「额度窗口用完，能等回来」。
 * 余额不足 / 欠费 / 要充值 / 月度账单 → 不是（调用方仍按原来的封锁处理）。
 * @returns {{kind:"window", resetsAt:(number|null), source:"text"|null}|null}
 */
export function classifyQuotaWindow(signal, { now = Date.now() } = {}) {
  const text = quotaSignalText(signal);
  if (!text) return null;
  if (isBalanceProblem(text)) return null;
  if (!isWindowProblem(text)) return null;
  const resetsAt = parseQuotaResetAt(text, now);
  return { kind: "window", resetsAt, source: resetsAt ? "text" : null };
}

// ── Codex 余量响应归一化 ────────────────────────────────────────────────
// 字段口径照米缸缸实测（chatgpt.com/backend-api/wham/usage）：
//   rate_limit.{allowed, limit_reached, primary_window, secondary_window}
//   window: { used_percent, limit_window_seconds, reset_after_seconds, reset_at(秒) }

function numberOrNull(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function normalizeWindow(raw, now) {
  if (!raw || typeof raw !== "object") return null;
  const used = numberOrNull(raw.used_percent);
  const resetAtRaw = numberOrNull(raw.reset_at);
  const resetAfter = numberOrNull(raw.reset_after_seconds);
  let resetAt = null;
  if (resetAtRaw !== null && resetAtRaw > 0) resetAt = resetAtRaw > 1e12 ? resetAtRaw : resetAtRaw * 1000;
  else if (resetAfter !== null && resetAfter >= 0) resetAt = now + resetAfter * 1000;
  return {
    usedPercent: used === null ? null : Math.min(100, Math.max(0, used)),
    windowSeconds: numberOrNull(raw.limit_window_seconds),
    resetAt,
  };
}

/** @returns {{allowed:(boolean|null), limitReached:(boolean|null), primary:object|null, secondary:object|null}|null} */
export function normalizeQuotaUsage(raw, now = Date.now()) {
  if (!raw || typeof raw !== "object") return null;
  const limit = raw.rate_limit && typeof raw.rate_limit === "object" ? raw.rate_limit : null;
  if (!limit) return null;
  return {
    allowed: typeof limit.allowed === "boolean" ? limit.allowed : null,
    limitReached: typeof limit.limit_reached === "boolean" ? limit.limit_reached : null,
    primary: normalizeWindow(limit.primary_window, now),
    secondary: normalizeWindow(limit.secondary_window, now),
  };
}

/**
 * 从余量看「恢复了没 / 什么时候恢复」。
 * @returns {{recovered:boolean, resetAt:(number|null)}|null} null = 这份数据看不出结论
 */
export function quotaWaitFromUsage(usage, now = Date.now()) {
  if (!usage || typeof usage !== "object") return null;
  const windows = [usage.primary, usage.secondary].filter(Boolean);
  const full = windows.filter((w) => w.usedPercent !== null && w.usedPercent >= 100);
  const idle = usage.limitReached === false && usage.allowed !== false && full.length === 0;
  if (idle) return { recovered: true, resetAt: now };
  if (usage.limitReached !== true && full.length === 0) return null;
  // 哪个窗口满了，就等那个窗口重置；看不出哪个满，就等所有窗口里最晚的那个。
  const targets = (full.length ? full : windows)
    .map((w) => w.resetAt)
    .filter((t) => Number.isFinite(t) && t > 0);
  if (!targets.length) return null;
  return { recovered: false, resetAt: Math.max(...targets) };
}

/**
 * 综合出等待方案。
 * 恢复时间超过一天（周限额之类）就不等：返回 null，调用方照旧当「续不回来」处理。
 * @returns {{resetAt:number, source:"usage"|"text"|"default"}|null} null = 这条不是能等的额度窗口
 */
export function buildQuotaWaitPlan({ signal, usage = null, now = Date.now() } = {}) {
  const window = classifyQuotaWindow(signal, { now });
  if (!window) return null;
  const fromUsage = quotaWaitFromUsage(usage, now);
  let resetAt = null;
  let source = "default";
  if (fromUsage) {
    if (fromUsage.recovered) {
      resetAt = now;
      source = "usage";
    } else if (fromUsage.resetAt) {
      resetAt = fromUsage.resetAt;
      source = "usage";
    }
  }
  if (resetAt === null && window.resetsAt) {
    resetAt = window.resetsAt;
    source = "text";
  }
  if (resetAt === null) {
    resetAt = now + QUOTA_WAIT_DEFAULT_MS;
    source = "default";
  }
  // 已经说了恢复的立刻试；要等超过一天的（周限额之类）干脆不等。
  const recoveredNow = source === "usage" && resetAt <= now;
  if (!recoveredNow && resetAt - now > QUOTA_MAX_WAIT_MS) return null;
  const at = recoveredNow ? now : resetAt + QUOTA_RESET_MARGIN_MS;
  return { resetAt: Math.max(now, at), source };
}

// ── 等待账本 ────────────────────────────────────────────────────────────

function cloneWait(task) {
  if (!task) return null;
  return {
    sessionId: task.sessionId,
    sessionPath: task.sessionPath || "",
    agentId: task.agentId || "",
    resetAt: task.resetAt,
    source: task.source || "",
    at: task.at || 0,
    attempts: task.attempts || 0,
    inFlight: task.inFlight === true,
    token: task.token || 0,
    lastError: task.lastError || "",
    // 混合版：触发限额时先试压一次（preclaim + 成功时间），到点若没变就直接发。
    precompactTried: task.precompactTried === true,
    precompactedAt: Number(task.precompactedAt) || 0,
    // 手动挂的（小工具里点的）：不看总开关/额度开关，也不因开关变动被清。
    manual: task.manual === true,
    // 手动挂时当场选的「先压缩」开关（true 压 / false 不压）；自动等待看全局设置。
    compact: task.compact === true,
  };
}

/**
 * 每个会话一笔等待。账本是纯内存；持久化由上层把 snapshot() 写进 storage。
 * token 是「这一次取出」的凭据：压缩期间用户自己开口/开关被关，账本被取消后
 * 即使压缩还在后台跑完，回来对不上 token 就不会再发「继续哈」。
 */
export class QuotaWaitRegistry {
  constructor({ now = () => Date.now() } = {}) {
    this._now = now;
    this._waits = new Map();
    this._seq = 0;
  }

  list() {
    return [...this._waits.values()].map(cloneWait);
  }

  get(sessionId) {
    return cloneWait(this._waits.get(String(sessionId || "")));
  }

  /**
   * 记一笔（同一会话重复报错就更新重置时间；正在压缩/发送的那笔不动）。
   */
  upsert({ sessionId = "", sessionPath = "", agentId = "", resetAt, source = "", at = null, lastError = "", manual, compact } = {}) {
    const id = String(sessionId || "");
    if (!id || !Number.isFinite(Number(resetAt))) return null;
    const existing = this._waits.get(id);
    if (existing?.inFlight) return cloneWait(existing);
    const when = at === null || at === undefined ? this._now() : Number(at);
    this._waits.set(id, {
      sessionId: id,
      sessionPath: String(sessionPath || existing?.sessionPath || ""),
      agentId: String(agentId || existing?.agentId || ""),
      resetAt: Number(resetAt),
      source: String(source || ""),
      at: when,
      attempts: existing?.attempts || 0,
      inFlight: false,
      token: existing?.token || 0,
      lastError: String(lastError || ""),
      // 同一笔等待重复报错（额度错又来了）：之前预压的状态得留着。
      precompactTried: existing?.precompactTried === true,
      precompactedAt: Number(existing?.precompactedAt) || 0,
      // 没显式说就沿用旧的：手动挂的那笔遇到自动路径的 upsert 不能被改成自动。
      manual: manual === undefined ? existing?.manual === true : manual === true,
      compact: compact === undefined ? existing?.compact === true : compact === true,
    });
    return cloneWait(this._waits.get(id));
  }

  cancel(sessionId) {
    const id = String(sessionId || "");
    const existing = this._waits.get(id);
    if (!existing) return null;
    this._waits.delete(id);
    return cloneWait(existing);
  }

  clear() {
    this._waits.clear();
  }

  /** 把一笔等待改记到另一个编号下（文件名编号 → 宿主稳定编号）。
   *  同一会话已有另一笔时保留原先那笔（在跑的优先），只把新路径补上。 */
  rekey(oldId, newId, { sessionPath = "" } = {}) {
    const from = String(oldId || "");
    const to = String(newId || "");
    if (!from || !to || from === to) return false;
    const task = this._waits.get(from);
    if (!task) return false;
    const existing = this._waits.get(to);
    if (existing) {
      if (task.inFlight && !existing.inFlight) {
        this._waits.delete(to);
        task.sessionId = to;
        if (sessionPath) task.sessionPath = String(sessionPath);
        this._waits.delete(from);
        this._waits.set(to, task);
      } else {
        this._waits.delete(from);
        if (sessionPath) existing.sessionPath = String(sessionPath);
      }
      return true;
    }
    this._waits.delete(from);
    task.sessionId = to;
    if (sessionPath) task.sessionPath = String(sessionPath);
    this._waits.set(to, task);
    return true;
  }

  /** 只清自动挂的；手动挂的那几笔（小工具里点的）留着。 */
  clearAuto() {
    for (const [id, task] of this._waits) {
      if (task.manual !== true) this._waits.delete(id);
    }
  }

  /** 到点且没在跑的等待。 */
  due(nowMs = this._now()) {
    return [...this._waits.values()]
      .filter((task) => !task.inFlight && task.resetAt <= nowMs)
      .map(cloneWait);
  }

  claim(sessionId) {
    const id = String(sessionId || "");
    const task = this._waits.get(id);
    if (!task || task.inFlight) return null;
    task.inFlight = true;
    task.token = ++this._seq;
    task.attempts += 1;
    return cloneWait(task);
  }

  isActive(sessionId, token) {
    const task = this._waits.get(String(sessionId || ""));
    return Boolean(task && task.inFlight && Number(task.token) === Number(token));
  }

  complete(sessionId, token) {
    const id = String(sessionId || "");
    const task = this._waits.get(id);
    if (!task || (token !== undefined && Number(task.token) !== Number(token))) return false;
    this._waits.delete(id);
    return true;
  }

  reschedule(sessionId, token, nextResetAt, note = "") {
    const id = String(sessionId || "");
    const task = this._waits.get(id);
    if (!task || Number(task.token) !== Number(token)) return null;
    if (!Number.isFinite(Number(nextResetAt))) return null;
    task.inFlight = false;
    task.token = 0;
    task.resetAt = Number(nextResetAt);
    if (note) task.lastError = String(note);
    return cloneWait(task);
  }

  /** 触发时预压：每笔等待只试一次（不管成不成），返回 false 表示试过了或不该试。 */
  markPrecompactTried(sessionId) {
    const task = this._waits.get(String(sessionId || ""));
    if (!task || task.precompactTried || task.inFlight) return false;
    task.precompactTried = true;
    return true;
  }

  /** 触发时预压成功：记下压完的时刻，到点比对上下文有没有再变。 */
  markPrecompacted(sessionId, at = this._now()) {
    const task = this._waits.get(String(sessionId || ""));
    if (!task) return null;
    task.precompactedAt = Number(at) || this._now();
    return cloneWait(task);
  }

  snapshot() {
    return [...this._waits.values()].map((task) => ({
      sessionId: task.sessionId,
      sessionPath: task.sessionPath || "",
      agentId: task.agentId || "",
      resetAt: task.resetAt,
      source: task.source || "",
      at: task.at || 0,
      attempts: task.attempts || 0,
      lastError: task.lastError || "",
      precompactTried: task.precompactTried === true,
      precompactedAt: Number(task.precompactedAt) || 0,
      manual: task.manual === true,
      compact: task.compact === true,
    }));
  }

  /** 从盘上读回：只认字段合法的；上次跑到一半的 inFlight 一律当没在跑。 */
  restore(list) {
    this._waits.clear();
    for (const raw of Array.isArray(list) ? list : []) {
      if (!raw || typeof raw !== "object") continue;
      const sessionId = String(raw.sessionId || "");
      const resetAt = Number(raw.resetAt);
      if (!sessionId || !Number.isFinite(resetAt) || resetAt <= 0) continue;
      this._waits.set(sessionId, {
        sessionId,
        sessionPath: String(raw.sessionPath || ""),
        agentId: String(raw.agentId || ""),
        resetAt,
        source: String(raw.source || ""),
        at: Number(raw.at) || 0,
        attempts: Math.max(0, Number(raw.attempts) || 0),
        inFlight: false,
        token: 0,
        lastError: String(raw.lastError || ""),
        precompactTried: raw.precompactTried === true,
        precompactedAt: Number(raw.precompactedAt) || 0,
        manual: raw.manual === true,
        compact: raw.compact === true,
      });
    }
    return this.list();
  }
}

/** 给人看的时间：今天写钟点，明天/更晚带日期。 */
export function formatQuotaWaitAt(ms, now = Date.now()) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return "";
  const then = new Date(n);
  const today = new Date(now);
  const pad = (v) => String(v).padStart(2, "0");
  const hh = pad(then.getHours());
  const mm = pad(then.getMinutes());
  const sameDay = then.getFullYear() === today.getFullYear() && then.getMonth() === today.getMonth() && then.getDate() === today.getDate();
  if (sameDay) return `${hh}:${mm}`;
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const isTomorrow = then.getFullYear() === tomorrow.getFullYear() && then.getMonth() === tomorrow.getMonth() && then.getDate() === tomorrow.getDate();
  if (isTomorrow) return `明天 ${hh}:${mm}`;
  return `${then.getMonth() + 1} 月 ${then.getDate()} 日 ${hh}:${mm}`;
}
