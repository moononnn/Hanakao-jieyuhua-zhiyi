// lib/download-watch.js — 从会话里的命令输出抓下载进度
//
// 宿主跑 exec_command 时，每 ~100ms 会把命令当前输出当作 tool_execution_update 推出来
// （partialResult.content[0].text）。这里认得常见下载工具打印的进度行，把它变成
// inputStatus 用的快照。纯逻辑，不碰 RPC。
//
// 全局池按 toolCallId 记账（同一次下载一条），所以同一段对话里并发两个下载也分得开；
// 所有窗口显示的汇总进度由 buildDownloadAggregateView() 算。

import { buildDownloadStatusText, buildDownloadTooltip } from "./download-status.js";

// 20 秒没有新进度就当停住了（命令转后台、或者卡死了）。
export const DOWNLOAD_STALL_MS = 20_000;
export const DOWNLOAD_SWEEP_MS = 2_000;

const WATCH_TOOL_NAMES = new Set(["exec_command", "bash", "terminal"]);

// 只认下载类的命令行。curl 调 API 这种没有百分比输出，自然不会亮。
const DOWNLOAD_COMMAND_RE = new RegExp([
  String.raw`\bcurl(?:\.exe)?\b`,
  String.raw`\bwget(?:\.exe)?\b`,
  String.raw`\baria2c(?:\.exe)?\b`,
  String.raw`\byt-dlp(?:\.exe)?\b`,
  String.raw`\byoutube-dl\b`,
  String.raw`\bgdown\b`,
  String.raw`\bInvoke-WebRequest\b`,
  String.raw`\biwr\b`,
  String.raw`\bStart-BitsTransfer\b`,
  String.raw`\bhuggingface-cli\s+download\b`,
  String.raw`\bhf\s+download\b`,
  String.raw`\bmodelscope\s+download\b`,
  String.raw`\bgit\s+(?:clone|fetch|pull)\b`,
  String.raw`\bpip3?\s+(?:install|download)\b`,
  String.raw`\buv\s+pip\s+(?:install|download)\b`,
  String.raw`\bollama\s+pull\b`,
  String.raw`\bdocker\s+pull\b`,
].join("|"), "i");

export function looksLikeDownloadCommand(command) {
  return typeof command === "string" && DOWNLOAD_COMMAND_RE.test(command);
}

// 从事件对象里取正文（partialResult / result 都长这样）。
export function toolText(value) {
  if (!value) return "";
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map((part) => toolText(part)).filter(Boolean).join("\n");
  if (typeof value.text === "string") return value.text;
  if (Array.isArray(value.content)) return value.content.map((part) => toolText(part)).filter(Boolean).join("\n");
  return "";
}

const SIZE_UNIT = { "": 1, b: 1, k: 1024, kb: 1024, kib: 1024, m: 1024 ** 2, mb: 1024 ** 2, mib: 1024 ** 2, g: 1024 ** 3, gb: 1024 ** 3, gib: 1024 ** 3, t: 1024 ** 4, tb: 1024 ** 4, tib: 1024 ** 4 };

function parseRateToken(numberText, unitText) {
  const value = Number(numberText);
  if (!Number.isFinite(value) || value <= 0) return 0;
  const unit = String(unitText || "").toLowerCase().replace("/s", "");
  const scale = SIZE_UNIT[unit] || 1;
  return value * scale;
}

function parseEta(text) {
  // ETA 00:45 / ETA 01:02:03（yt-dlp、aria2）
  const colon = text.match(/ETA\s+(\d{1,2}):(\d{2})(?::(\d{2}))?/i);
  if (colon) {
    const a = Number(colon[1]);
    const b = Number(colon[2]);
    const c = colon[3] ? Number(colon[3]) : null;
    if (c !== null) return a * 3600 + b * 60 + c;
    return a * 60 + b;
  }
  return -1;
}

function parseSpeed(text) {
  const withAt = text.match(/(?:at|DL:)\s*(\d+(?:\.\d+)?)\s*([KMGT]?i?B)(?:\/s)?/i);
  if (withAt) return parseRateToken(withAt[1], withAt[2]);
  const perSecond = text.match(/(\d+(?:\.\d+)?)\s*([KMGT]?i?B)\/s/i);
  if (perSecond) return parseRateToken(perSecond[1], perSecond[2]);
  return 0;
}

/**
 * 从一段命令输出里认下载进度。
 * 认得出返回 { percent, speed, eta }，认不出返回 null。
 */
export function parseDownloadProgress(raw) {
  const text = String(raw ?? "");
  if (!text.trim()) return null;
  const tail = text.slice(-4000);

  let percent = null;
  let meterSpeed = 0;

  // 1) 带 % 号的常见进度：curl -#、wget、tqdm（hf download 等）、aria2、yt-dlp、git、pip
  const pctRe = /(\d{1,3}(?:\.\d+)?)\s*%/g;
  let match;
  let last = null;
  while ((match = pctRe.exec(tail))) last = match;
  if (last) {
    const value = Number(last[1]);
    if (Number.isFinite(value) && value >= 0 && value <= 100) percent = value;
  }

  // 2) curl 默认的进度表没有 % 号：从末尾往前找十二列的那一行
  if (percent === null) {
    const lines = tail.split(/[\r\n]+/).reverse();
    for (const line of lines) {
      const tokens = line.trim().split(/\s+/);
      if (tokens.length !== 12) continue;
      if (!/^\d{1,3}$/.test(tokens[0])) continue;
      if (!/^\d{1,3}$/.test(tokens[2])) continue;
      if (!/^(?:\d{1,2}:\d{2}(?::\d{2})?|--:--:--)$/.test(tokens[8])) continue;
      const value = Number(tokens[0]);
      if (value < 0 || value > 100) continue;
      percent = value;
      const speedToken = tokens[11];
      if (/^\d+(?:\.\d+)?[KMGT]?$/i.test(speedToken)) {
        const m = speedToken.match(/^(\d+(?:\.\d+)?)([KMGT]?)$/i);
        meterSpeed = parseRateToken(m[1], m[2] ? `${m[2]}b` : "b");
      }
      break;
    }
  }

  if (percent === null) return null;

  const tailForRate = tail.slice(-600);
  const speed = meterSpeed || parseSpeed(tailForRate) || parseSpeed(tail);
  return {
    percent: Math.round(Math.min(100, Math.max(0, percent)) * 10) / 10,
    speed: Number.isFinite(speed) ? speed : 0,
    eta: parseEta(tail),
  };
}

export function summarizeDownloadTitle(command) {
  const text = String(command || "");
  const urlMatch = text.match(/https?:\/\/[^\s"'`]+/i);
  if (urlMatch) {
    try {
      const url = new URL(urlMatch[0].replace(/[),;]+$/, ""));
      const base = decodeURIComponent(url.pathname.split("/").filter(Boolean).pop() || "");
      return (base || url.hostname).slice(0, 80);
    } catch {}
  }
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  return (tokens[tokens.length - 1] || "下载").slice(0, 80);
}

function isBackgroundHandoff(resultText) {
  return /process_id|background_task|still running in|continues? in the background/i.test(String(resultText || ""));
}

/**
 * 下载进度状态机。
 * noteEvent() 喂事件，返回 true 表示全局进度状态变了；
 * sweep() 返回因停住而变了的「会话路径」数组（只要非空就值得重算汇总）；
 * viewFor() 仍可按会话取一条（测试/调试用），全局显示用 snapshots() + 汇总。
 */
export function createDownloadWatcher({
  now = () => Date.now(),
  stallMs = DOWNLOAD_STALL_MS,
} = {}) {
  const active = new Map(); // toolCallId -> { sessionPath, title, startedAt, updatedAt }
  const snapshots = new Map(); // toolCallId -> { sessionPath, status, percent, speed, eta, title, updatedAt }

  function pickForSession(sessionPath) {
    let found = null;
    for (const snapshot of snapshots.values()) {
      if (snapshot.sessionPath !== sessionPath) continue;
      if (!found || snapshot.updatedAt >= found.updatedAt) found = snapshot;
    }
    return found;
  }

  function noteEvent(event, sessionPath) {
    const type = String(event?.type || "");
    const toolCallId = String(event?.toolCallId || "");
    const at = now();

    if (type === "tool_execution_start") {
      if (!WATCH_TOOL_NAMES.has(String(event?.toolName || ""))) return false;
      const command = String(event?.args?.cmd ?? event?.args?.command ?? "");
      if (!sessionPath || !toolCallId || !looksLikeDownloadCommand(command)) return false;
      active.set(toolCallId, {
        sessionPath,
        title: summarizeDownloadTitle(command),
        startedAt: at,
        updatedAt: at,
      });
      return false;
    }

    if (type === "tool_execution_update") {
      const entry = active.get(toolCallId);
      if (!entry) return false;
      const progress = parseDownloadProgress(toolText(event.partialResult));
      if (!progress) return false;
      entry.updatedAt = at;
      const previous = snapshots.get(toolCallId);
      if (
        previous
        && previous.status === "downloading"
        && Math.floor(previous.percent) === Math.floor(progress.percent)
      ) {
        // 整数百分比没变：只把速度、剩余时间、时间戳更新掉，不惊动输入栏。
        previous.speed = progress.speed;
        previous.eta = progress.eta;
        previous.updatedAt = at;
        return false;
      }
      // 新的下载开跑了：把上一轮已经「下好咯」的旧账清掉，免得下完以后悬停里越列越长，
      // 或者新的下载还在跑的时候被旧的 done 干扰。
      if (!previous) {
        for (const [id, snapshot] of [...snapshots]) {
          if (snapshot.status === "done") snapshots.delete(id);
        }
      }
      snapshots.set(toolCallId, {
        sessionPath: entry.sessionPath,
        status: "downloading",
        percent: progress.percent,
        speed: progress.speed,
        eta: progress.eta,
        title: entry.title,
        updatedAt: at,
      });
      return true;
    }

    if (type === "tool_execution_end") {
      const entry = active.get(toolCallId);
      if (!entry) return false;
      active.delete(toolCallId);
      const resultText = toolText(event.result);
      const previous = snapshots.get(toolCallId);

      // 超过 60 秒被 Hana 丢到后台：输出不再流式推了，不假装下完；
      // 进度停在原地，20 秒后 sweep 会把它标成「停住了」。
      if (isBackgroundHandoff(resultText)) return false;

      const isError = event?.isError === true || event?.result?.isError === true;
      if (isError) {
        if (!previous) return false;
        snapshots.delete(toolCallId);
        return true;
      }

      // 没在 update 里露过脸的下载（小文件一闪而过），结尾能认出来也算下完。
      if (!previous && !parseDownloadProgress(resultText)) return false;

      snapshots.set(toolCallId, {
        sessionPath: entry.sessionPath,
        status: "done",
        percent: 100,
        speed: 0,
        eta: -1,
        title: entry.title,
        updatedAt: at,
      });
      return true;
    }

    return false;
  }

  function sweep(time = now()) {
    const changed = [];
    for (const snapshot of snapshots.values()) {
      if (snapshot.status !== "downloading") continue;
      if (time - snapshot.updatedAt < stallMs) continue;
      snapshot.status = "stalled";
      if (!changed.includes(snapshot.sessionPath)) changed.push(snapshot.sessionPath);
    }
    return changed;
  }

  function viewFor(sessionPath) {
    const snapshot = pickForSession(sessionPath);
    if (!snapshot) return null;
    return {
      visible: true,
      text: buildDownloadStatusText(snapshot),
      tooltip: buildDownloadTooltip(snapshot),
    };
  }

  function dismiss(sessionPath) {
    let removed = false;
    for (const [id, snapshot] of [...snapshots]) {
      if (snapshot.sessionPath === sessionPath) {
        snapshots.delete(id);
        removed = true;
      }
    }
    return removed;
  }

  /** 所有下载的快照（跨会话汇总用）。 */
  function allSnapshots() {
    return [...snapshots.values()].map((snapshot) => ({ ...snapshot }));
  }

  function hasActive() {
    for (const snapshot of snapshots.values()) {
      if (snapshot.status === "downloading" || snapshot.status === "stalled") return true;
    }
    return false;
  }

  /** 点一下「下好咯」：把所有已完成的账清掉。返回有没有清到东西。 */
  function dismissDone() {
    let removed = false;
    for (const [id, snapshot] of [...snapshots]) {
      if (snapshot.status === "done") {
        snapshots.delete(id);
        removed = true;
      }
    }
    return removed;
  }

  function forget(sessionPath) {
    dismiss(sessionPath);
    for (const [toolCallId, entry] of active) {
      if (entry.sessionPath === sessionPath) active.delete(toolCallId);
    }
  }

  function paths() {
    const out = [];
    for (const snapshot of snapshots.values()) {
      if (!out.includes(snapshot.sessionPath)) out.push(snapshot.sessionPath);
    }
    return out;
  }

  return {
    noteEvent,
    sweep,
    viewFor,
    dismiss,
    dismissDone,
    hasActive,
    snapshots: allSnapshots,
    forget,
    paths,
    snapshot: pickForSession,
  };
}
