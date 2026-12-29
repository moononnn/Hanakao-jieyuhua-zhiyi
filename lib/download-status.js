// 输入栏的下载进度签（inputStatus）。
//
// 进度不再读某个固定的 progress.json：download-watch.js 直接从会话里跑的命令输出
// 抓百分比，这里只负责把它翻成一行纯文字。默认是八朵樱（✿ 开满 / ❀ 还没开），
// 也提供圆点、盲文、月相、纯文字等几款样式；宿主只让放一行字，图形全靠字符。

export const DOWNLOAD_INPUT_STATUS_ID = "zhiyi-download";
// 八朵：输入栏状态那排只剩 ~128px，十朵加百分比约 190px 会被挤进「App 控件」溢出菜单。
export const DOWNLOAD_BAR_SLOTS = 8;
// 下完那行用七朵：八朵 +「下好咯」量出来 191px，比下载中那行（176px）宽出 15px 会掉进溢出菜单；
// 七朵 +「下好咯」175px，刚好跟下载中一样宽。
export const DOWNLOAD_DONE_SLOTS = 7;
export const DOWNLOAD_BAR_FULL = "✿";
export const DOWNLOAD_BAR_EMPTY = "❀";
export const DOWNLOAD_DONE_TEXT = "下好咯";

export const DOWNLOAD_STYLE_KEY = "downloadChipStyle";
export const DOWNLOAD_DEFAULT_STYLE = "sakura";
const DOWNLOAD_STYLE_GLYPHS = {
  sakura: { full: DOWNLOAD_BAR_FULL, empty: DOWNLOAD_BAR_EMPTY },
  dots: { full: "●", empty: "○" },
  // 盲文点阵：满格 ⣿，不满一格 ⣦，还没到 ⣀；真机里盲文回退字体比雅黑宽，八格会被挤成 …，改七格
  braille: { full: "⣿", empty: "⣀", partial: "⣦", slots: 7 },
  // 花径：七节轨迹，走过的用实线 ━、还没到的是虚线 ┄，❀ 当游标开在进度走到的位置；下完花停在尽头
  trail: { full: "━", empty: "┄", cursor: "❀", slots: 7, doneBar: "━━━━━━❀" },
  // 月相：不满一格时给一个月牙，满格就是满月
  moon: { full: "●", empty: "○", partial: "◐" },
  // 星星的 ✦ 比樱字宽，七格才不把「停住了」那行撑出输入栏
  stars: { full: "✦", empty: "✧", slots: 7 },
  notes: { full: "♪", empty: "♩" },
  // 台阶：六级逐渐升高，走到哪级亮哪级，没走到的用小点。只用 ▁▂▃▅▆▇ 这六个：雅黑里 ▄ 和 █ 缺字，
  // 会被浏览器换成别的回退字体（更宽、底边还高两格），第七格就飘出去对不齐；
  // 没走到的不用 ░（回退字体里是斜纹格，花）。
  stairs: { slots: 6, steps: "▁▂▃▅▆▇", empty: "·", doneBar: "▁▂▃▅▆▇" },
};
export const DOWNLOAD_STYLES = [
  { id: "sakura", label: "樱花", hint: "开满的樱是走到的进度，空心的是还没走到；默认这个。", isDefault: true },
  { id: "dots", label: "圆点", hint: "圆点一颗颗亮起来，比樱花安静些。" },
  { id: "braille", label: "盲文", hint: "七格盲文点，走到哪亮到哪；不满的那格是半亮的点阵。为了不超宽用的是七格。" },
  { id: "moon", label: "月相", hint: "亮到哪算到哪，76% 那格是月牙，满格就是一轮圆月。" },
  { id: "stars", label: "星星", hint: "七颗星一颗颗点亮，淡淡的；为了不超宽用的是七格。" },
  { id: "notes", label: "音符", hint: "音符一个个排满，像下载也在哼歌。" },
  { id: "trail", label: "花径", hint: "七节花径：走过的路是实线，前头还没到的是虚线，小花开在进度走到的位置；下完花就开到尽头。" },
  { id: "stairs", label: "台阶", hint: "六级台阶一级比一级高，走到哪级亮哪级，没走到的是小点；爬完最后一级就登顶。" },
  { id: "plain", label: "纯文字", hint: "只留数字和一句话，什么花哨字符都不带。" },
];

export function normalizeDownloadStyle(value) {
  const id = String(value || "").trim();
  return DOWNLOAD_STYLES.some((item) => item.id === id) ? id : DOWNLOAD_DEFAULT_STYLE;
}

function downloadGlyphBar(percent, slots, glyph) {
  const value = Number(percent);
  const safe = Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0;
  const filled = Math.min(slots, Math.floor(safe / (100 / slots)));
  if (glyph.steps) {
    const steps = Array.from(String(glyph.steps));
    return Array.from({ length: slots }, (_, index) => (index < filled ? (steps[index] || glyph.empty) : glyph.empty)).join("");
  }
  const rest = slots - filled;
  let body = glyph.full.repeat(filled);
  if (glyph.cursor) {
    // 花径：花当游标，后面留给还没走到的那几格
    body += glyph.cursor + glyph.empty.repeat(Math.max(0, slots - filled));
  } else if (rest > 0) {
    const remainder = safe - filled * (100 / slots);
    if (glyph.partial && remainder > 0.0001) {
      body += glyph.partial + glyph.empty.repeat(rest - 1);
    } else {
      body += glyph.empty.repeat(rest);
    }
  }
  if (glyph.prefix) body = glyph.prefix + body + (glyph.suffix || "");
  return body;
}

/** 八朵樱：前 filled 朵是 ✿，其余是 ❀（每朵 12.5%）。 */
export function downloadFlowerBar(percent, slots = DOWNLOAD_BAR_SLOTS) {
  return downloadGlyphBar(percent, slots, DOWNLOAD_STYLE_GLYPHS.sakura);
}

/** 剩余时间只留「12 分」这一截，前缀「剩」由文案自己接。 */
export function formatDownloadEta(eta) {
  const value = Number(eta);
  if (!Number.isFinite(value) || value <= 0) return "";
  if (value < 60) return `${Math.max(1, Math.round(value))} 秒`;
  const totalMinutes = Math.max(1, Math.round(value / 60));
  if (totalMinutes < 60) return `${totalMinutes} 分`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes ? `${hours} 小时 ${minutes} 分` : `${hours} 小时`;
}

export function formatDownloadSpeed(bytesPerSecond) {
  const value = Number(bytesPerSecond);
  if (!Number.isFinite(value) || value <= 0) return "";
  const KB = 1024;
  const MB = KB * 1024;
  const GB = MB * 1024;
  if (value >= GB) return `${(value / GB).toFixed(1)} GB/s`;
  if (value >= MB) return `${(value / MB).toFixed(1)} MB/s`;
  if (value >= KB) return `${Math.max(1, Math.round(value / KB))} KB/s`;
  return `${Math.round(value)} B/s`;
}

/** 输入栏那行字：`✿✿✿✿✿✿❀❀ 76%`；剩余分钟数、速度都放进 tooltip（宽度只够八朵加百分比）。 */
export function buildDownloadStatusText(snapshot, style = DOWNLOAD_DEFAULT_STYLE) {
  if (!snapshot) return "";
  const id = normalizeDownloadStyle(style);
  const percent = Math.max(0, Math.floor(Number(snapshot.percent) || 0));
  if (id === "plain") {
    if (snapshot.status === "done") return "安逸，下载好啦";
    if (snapshot.status === "stalled") return `哦豁，下载停住啦 ${percent}%`;
    return `来咯，下载中 ${percent}%`;
  }
  const glyph = DOWNLOAD_STYLE_GLYPHS[id] || DOWNLOAD_STYLE_GLYPHS[DOWNLOAD_DEFAULT_STYLE];
  if (snapshot.status === "done") {
    const doneBar = glyph.doneBar || `${glyph.prefix || ""}${glyph.full.repeat(DOWNLOAD_DONE_SLOTS)}${glyph.suffix || ""}`;
    return `${doneBar} ${DOWNLOAD_DONE_TEXT}`;
  }
  const slots = glyph.slots || DOWNLOAD_BAR_SLOTS;
  const bar = downloadGlyphBar(snapshot.percent, slots, glyph);
  if (snapshot.status === "stalled") return `${bar} 停住啦`;
  return `${bar} ${percent}%`;
}

/** 设置页用：每款样式的名字、说明和三种状态的小样。 */
export function listDownloadStyles() {
  return DOWNLOAD_STYLES.map((item) => ({
    ...item,
    samples: {
      downloading: buildDownloadStatusText({ status: "downloading", percent: 76 }, item.id),
      stalled: buildDownloadStatusText({ status: "stalled", percent: 76 }, item.id),
      done: buildDownloadStatusText({ status: "done" }, item.id),
    },
  }));
}

export function buildDownloadTooltip(snapshot) {
  if (!snapshot) return "";
  const title = snapshot.title || "下载";
  if (snapshot.status === "done") return `下载完成：${title}`;
  if (snapshot.status === "stalled") return `下载停住啦：${title}`;
  const parts = [`正在下载：${title}`];
  const speed = formatDownloadSpeed(snapshot.speed);
  if (speed) parts.push(speed);
  const eta = formatDownloadEta(snapshot.eta);
  if (eta) parts.push(`剩 ${eta}`);
  return parts.join(" · ");
}

const TOOLTIP_MAX = 500;

function clampTooltip(text) {
  const value = String(text || "");
  return value.length <= TOOLTIP_MAX ? value : value.slice(0, TOOLTIP_MAX - 1) + "…";
}

/**
 * 全窗口共用的那条下载签。传进来的是所有下载的快照（跨会话）。
 * - 有在下的：百分比取平均；悬停里列全部（最多列 5 个，超出写「还有 N 个」）
 * - 全下完了：`✿✿✿✿✿✿✿ 下好咯`；悬停里列出下完了哪些
 * - 什么都没有：null
 */
export function buildDownloadAggregateView(snapshots, style = DOWNLOAD_DEFAULT_STYLE) {
  const list = Array.isArray(snapshots) ? snapshots.filter(Boolean) : [];
  if (!list.length) return null;
  const active = list.filter((s) => s.status === "downloading" || s.status === "stalled");
  if (active.length) {
    const total = active.reduce((sum, s) => sum + (Number.isFinite(Number(s.percent)) ? Number(s.percent) : 0), 0);
    const percent = Math.round((total / active.length) * 10) / 10;
    const allStalled = active.every((s) => s.status === "stalled");
    const text = buildDownloadStatusText({ status: allStalled ? "stalled" : "downloading", percent }, style);
    if (active.length === 1) {
      const one = active[0];
      return {
        visible: true,
        text,
        tooltip: clampTooltip(buildDownloadTooltip({
          title: one.title,
          status: allStalled ? "stalled" : "downloading",
          percent,
          speed: one.speed,
          eta: one.eta,
        })),
      };
    }
    const lines = [`正在下载 ${active.length} 个：`];
    for (const s of active.slice(0, 5)) {
      const bits = [`· ${s.title || "下载"} ${Math.floor(Number(s.percent) || 0)}%`];
      if (s.status === "stalled") {
        bits.push("停住啦");
      } else {
        const speed = formatDownloadSpeed(s.speed);
        if (speed) bits.push(speed);
        const eta = formatDownloadEta(s.eta);
        if (eta) bits.push(`剩 ${eta}`);
      }
      lines.push(bits.join(" · "));
    }
    if (active.length > 5) lines.push(`…还有 ${active.length - 5} 个`);
    return { visible: true, text, tooltip: clampTooltip(lines.join("\n")) };
  }
  const done = list.filter((s) => s.status === "done");
  if (!done.length) return null;
  const text = buildDownloadStatusText({ status: "done" }, style);
  if (done.length === 1) {
    return { visible: true, text, tooltip: clampTooltip(buildDownloadTooltip(done[0])) };
  }
  const names = done.slice(0, 5).map((s) => s.title || "下载").join("、");
  const tail = done.length > 5 ? ` 等 ${done.length} 个` : "";
  return { visible: true, text, tooltip: clampTooltip(`下载完成 ${done.length} 个：${names}${tail}`) };
}
