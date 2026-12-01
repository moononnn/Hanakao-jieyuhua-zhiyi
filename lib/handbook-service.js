// 更新手记的组装层：把「抓哪个版本、每版挑过没有、拼成一面墙」串起来。
//
// 三个决定：
// 1) 列表在内存里放十分钟。GitHub 匿名额度是一小时 60 次，页面开关几次就撞上限太蠢。
// 2) 卡片按版本缓存，命中直接用；没命中才调模型。落后两版时两版并行算，不是排队等两次。
// 3) 某一版算失败，其余版本照常出墙，失败的那版在返回里带 error，页面自己说「这版没读出来」。
//    不让一个版本的网络抖动把整面墙拖垮。
//
// 本机已装版本的来源，按可靠程度排：
//   <HANA_HOME>/server-info.json 的 version（运行时真正那一版）
//   <HANA_HOME>/last-update-version 的纯文本（只记最后装上的版本，可能落后）
//   <dataDir>/host-version.json 的快照（上回读到的，防通道失骥）
// 注意：读主目录不能只靠裸 fs。App 后端是受限进程，盘外读会被沙箱顶回来，
// 正门是 sdk.resources（下面 readVersionViaResources）。

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fetchReleases, pickRecentReleases } from "./handbook-releases.js";
import { CARD_PROMPT_VERSION, MAX_CARDS_PER_RELEASE, attachSources, extractCards, mergeCardPools, rawCardsFor, splitHighlights } from "./handbook-cards.js";
import { readCardsCache, writeCardsCache } from "./handbook-cache.js";

const LIST_TTL_MS = 10 * 60 * 1000;
// 落盘那份只管“冷启动不用等 GitHub”，不追新鲜：两小时内打开都直接用它，
// 真要新数据点「刷新」（force 绕过）。实测这台机器拉一次要六七秒，还 502 过。
const DISK_TTL_MS = 2 * 60 * 60 * 1000;
const DISK_FILE = "handbook-releases.json";
const CARD_CONCURRENCY = 2;
let listCache = { at: 0, releases: null };

export function resetHandbookListCacheForTest() {
  listCache = { at: 0, releases: null };
}

function cachePath(sdk) {
  const dir = typeof sdk?.dataDir === "string" ? sdk.dataDir.trim() : "";
  return dir ? path.join(dir, DISK_FILE) : "";
}

function readReleasesCache(sdk) {
  const file = cachePath(sdk);
  if (!file) return null;
  try {
    const saved = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!saved || !Array.isArray(saved.releases) || !saved.releases.length) return null;
    const at = Date.parse(saved.at);
    if (!Number.isFinite(at)) return null;
    return { at, releases: saved.releases };
  } catch {
    return null;
  }
}

function writeReleasesCache(sdk, releases) {
  const file = cachePath(sdk);
  if (!file) return;
  try {
    fs.writeFileSync(file, JSON.stringify({ at: new Date().toISOString(), releases }), "utf8");
  } catch {
    // 写不下去只影响下次冷启动速度。
  }
}

/** 版本列表：内存十分钟 → 落盘两小时 → 问 GitHub。 */
export async function listReleases(sdk, { force = false } = {}) {
  const now = Date.now();
  if (!force && listCache.releases && now - listCache.at < LIST_TTL_MS) return listCache.releases;
  if (!force) {
    const disk = readReleasesCache(sdk);
    if (disk && now - disk.at < DISK_TTL_MS) {
      listCache = { at: disk.at, releases: disk.releases };
      return disk.releases;
    }
  }
  const releases = await fetchReleases(sdk);
  listCache = { at: now, releases };
  writeReleasesCache(sdk, releases);
  return releases;
}

/**
 * 从宿主注入的环境变量里捞运行时版本。
 *
 * HANA_LOCALE_DIR 指向宿主自己的语言包目录，形如
 *   <HANA_HOME>/artifacts/server/1.6.2-beta-win32-x64-<hash>-g<hash>/desktop/src/locales
 * 路径里就带着正在跑的那一版。这是宿主主动告诉 App 的，不是绕沙箱。
 */
export function versionFromEnv() {
  const dir = String(process.env.HANA_LOCALE_DIR || "");
  const build = /[\\/]artifacts[\\/]server[\\/]([^\\/]+)/.exec(dir);
  if (!build) return "";
  const match = /^(\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+?))-(?:win32|darwin|linux|freebsd|android)/.exec(build[1]);
  return match ? match[1] : "";
}

/**
 * 本机装的 Hana 是哪一版。读不到就空串，不猜。
 *
 * 四个来源，按可信度排：
 *   1) 环境变量里的构建目录（就是正在跑的版本，宿主自己告诉我们的）
 *   2) 资源通道读 server-info.json（实测被沙箱策略单拦：resource_access_denied；留着等宿主放开）
 *   3) 资源通道读 last-update-version（能读到，但只记最后装上的那版，会落后）
 *   4) dataDir 里的上次快照
 * 顺序不能倒：实测本机跑 1.6.2-beta 而 last-update-version 还写着 1.6.0-beta，先读它就等于报错版本。
 */
export async function readHostVersion(sdk) {
  const fromEnv = versionFromEnv();
  if (fromEnv) {
    rememberHostVersion(sdk, fromEnv);
    return fromEnv;
  }
  const homes = hostHomes(sdk);
  const viaChannel = await readVersionViaResources(sdk, homes);
  if (viaChannel) {
    rememberHostVersion(sdk, viaChannel);
    return viaChannel;
  }
  const viaDisk = readVersionFromHomes(homes);
  if (viaDisk) {
    rememberHostVersion(sdk, viaDisk);
    return viaDisk;
  }
  return readVersionSnapshot(sdk);
}

/** HANA_HOME 的几个候选：dataDir 上两级、app 目录上两级、宿主注入的环境变量。 */
export function hostHomes(sdk) {
  // 测试要用：显式给了就只认这一份。真实环境不会传，行为不变。
  // 不这么写的话，在能摸到真实 HANA_HOME 的终端里跑测试，会把本机版本当成测试夹具。
  if (Array.isArray(sdk?.hostHomes)) return sdk.hostHomes;
  const dataDir = typeof sdk?.dataDir === "string" ? sdk.dataDir.trim() : "";
  const homes = [];
  if (dataDir) homes.push(path.resolve(dataDir, "..", ".."));
  try {
    // lib/ 的上一层就是 app 根目录，再上两层是 HANA_HOME。
    homes.push(path.resolve(fileURLToPath(new URL("../", import.meta.url)), "..", ".."));
  } catch {
    // import.meta.url 不可用时跳过这个候选。
  }
  const env = String(process.env.HANA_HOME || "").trim();
  if (env) homes.push(env);
  return [...new Set(homes)];
}

const SNAPSHOT_FILE = "host-version.json";

function snapshotPath(sdk) {
  const dataDir = typeof sdk?.dataDir === "string" ? sdk.dataDir.trim() : "";
  return dataDir ? path.join(dataDir, SNAPSHOT_FILE) : "";
}

/** 资源通道的返回值形状不统一：字符串、{content} 字符串、或 {content} 字节。 */
function textOfResource(result) {
  if (typeof result === "string") return result;
  const raw = result?.content;
  if (typeof raw === "string") return raw;
  if (raw instanceof Uint8Array) return new TextDecoder("utf-8").decode(raw);
  if (typeof result?.text === "string") return result.text;
  return "";
}

/** 走 sdk.resources 读版本文件。通道不在就返回空串，不报错。 */
async function readVersionViaResources(sdk, homes) {
  const resources = sdk?.resources;
  if (!resources || typeof resources.read !== "function") return "";
  for (const home of homes) {
    const infoFile = path.join(home, "server-info.json");
    try {
      const result = await resources.read({ kind: "local-file", path: infoFile });
      const info = JSON.parse(textOfResource(result));
      if (typeof info?.version === "string" && info.version.trim()) return info.version.trim();
    } catch {
      // 这个文件不行就换下一个。
    }
    try {
      const result = await resources.read({ kind: "local-file", path: path.join(home, "last-update-version") });
      const text = textOfResource(result).trim();
      if (text) return text;
    } catch {
      // 换下一个来源。
    }
  }
  return "";
}

/** 上一次读到的版本留一份在 dataDir：通道和裸 fs 都失灵时还有得用。 */
function rememberHostVersion(sdk, version) {
  const file = snapshotPath(sdk);
  if (!file) return;
  try {
    fs.writeFileSync(file, JSON.stringify({ version, at: new Date().toISOString() }), "utf8");
  } catch {
    // 写不下去不影响这次返回。
  }
}

function readVersionSnapshot(sdk) {
  const file = snapshotPath(sdk);
  if (!file) return "";
  try {
    const saved = JSON.parse(fs.readFileSync(file, "utf8"));
    return typeof saved?.version === "string" ? saved.version.trim() : "";
  } catch {
    return "";
  }
}

/** 按顺序在几个候选目录里找版本文件。导出来是为了让测试能只喂临时目录，不去摸真实环境。 */
export function readVersionFromHomes(homes) {
  for (const home of homes) {
    try {
      const info = JSON.parse(fs.readFileSync(path.join(home, "server-info.json"), "utf8"));
      if (typeof info?.version === "string" && info.version.trim()) return info.version.trim();
    } catch {
      // 换下一个来源。
    }
    try {
      const text = fs.readFileSync(path.join(home, "last-update-version"), "utf8").trim();
      if (text) return text;
    } catch {
      // 换下一个来源。
    }
  }
  return "";
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      out[index] = await fn(items[index], index);
    }
  });
  await Promise.all(workers);
  return out;
}

/** 一个版本的卡片：先看缓存，没有再调模型。 */
async function cardsForRelease(sdk, release, { rebuild = false } = {}) {
  if (!rebuild) {
    const hit = await readCardsCache(sdk, release.tag, { promptVersion: CARD_PROMPT_VERSION });
    if (hit) {
      // 缓存里只存挑出来的字段；原文每次从 release 现拼，不落盘，因为原文本来就有。
      return { tag: release.tag, version: release.version, publishedAt: release.publishedAt, cards: attachSources(release, hit.cards), model: hit.model, cached: true };
    }
  }
  const made = await extractCards(sdk, release);
  await writeCardsCache(sdk, release.tag, {
    cards: made.cards,
    publishedAt: release.publishedAt,
    model: made.model,
    promptVersion: CARD_PROMPT_VERSION,
  });
  return { tag: release.tag, version: release.version, publishedAt: release.publishedAt, cards: attachSources(release, made.cards), model: made.model, cached: false };
}

/**
 * 最新一版的速览：这一版挑出来的卡片。
 *
 * 不摆原文条目——原文太长、看不懂，做这件事的目的是用卡片讲。
 * 卡片照旧来自「你摸得到」的挑法，所以「报纸更名为日报」这类只在界面调整里写的
 * 改名，只要能被卡片引用到，就摆在这一块里。
 */
export function buildVersionOverview(release, cards) {
  if (!release) return null;
  const list = (Array.isArray(cards) ? cards : []).filter((card) => card.tag === release.tag);
  return { version: release.version, tag: release.tag, publishedAt: release.publishedAt, cards: list };
}

/**
 * 生成一面墙。
 * 返回的 wall 已经排好序并切好头条；versions 里带每版是缓存命中还是现场算的，方便页面说清来路。
 */
/**
 * 生成一面墙。
 * 返回的 wall 已经排好序并切好头条；versions 里带每版是缓存命中还是现场算的，方便页面说清来路。
 *
 * scope：
 *   "latest" 只看最新一版，不管本机装到哪。打开快的路，也是「我只想知道这版改了什么」的路。
 *   "history" 往前翻几版（最近 maxVersions 个），不管本机装的是哪版。
 *   其它值（含空）才按旧的默认：从本机装的那版讲到最新。
 */
export async function loadWall(sdk, { installedVersion = "", maxVersions = 5, rebuild = false, limit = MAX_CARDS_PER_RELEASE, scope = "", refresh = false } = {}) {
  // refresh 是用户主动刷：绕开那份十分钟的内存列表，重新问一次 GitHub。
  const releases = await listReleases(sdk, { force: refresh });
  const installed = String(installedVersion || (await readHostVersion(sdk)) || "").trim();
  const latestOnly = scope === "latest";
  const historyOnly = scope === "history";
  const planned = pickRecentReleases(releases, { installedVersion: installed, maxVersions });
  // ahead 与「没有更新」同义：公开渠道没有比本机更新的版本。
  const upToDate = Boolean(planned.ahead) || planned.releases.length === 0;
  // 往前翻历史时不看本机装的是哪版：一条一条翻给想看旧版的人。
  const targets = latestOnly
    ? releases.slice(0, 1)
    : historyOnly
      ? releases.slice(0, Math.max(1, maxVersions))
      : planned.releases;
  // 已是最新时仍然把最新那一版端上桌：点进来往往不是查更新，是想知道「现在手里这版能干什么」。
  const shown = targets.length ? targets : releases.slice(0, 1);

  if (!shown.length) {
    return { installed, baseline: planned.baseline, upToDate: true, truncated: false, newerCount: 0, versions: [], wall: { highlights: [], rest: [] }, totalCards: 0, overview: null, totalReleases: 0, scope: latestOnly ? "latest" : historyOnly ? "history" : "since" };
  }

  const pools = await mapLimit(shown, CARD_CONCURRENCY, async (release) => {
    try {
      return await cardsForRelease(sdk, release, { rebuild });
    } catch (error) {
      // 挑不出来就用手边的原文条目暂位，但只给正在看的这一版（shown[0]）。
      // 刚点进来的那一版不能是一片空白；翻历史时逐版都拿原文充数反而把墙塞满。
      // 原文本来就在本地（handbook-releases），这一步不花钱也不再等网络。
      const isFocus = release.tag === shown[0]?.tag;
      return {
        tag: release.tag,
        version: release.version,
        publishedAt: release.publishedAt,
        cards: isFocus ? attachSources(release, rawCardsFor(release)) : [],
        degraded: isFocus,
        error: String(error?.message || error || "这一版没挑出来").slice(0, 120),
      };
    }
  });

  const usable = pools.filter((pool) => pool.cards.length);
  const merged = mergeCardPools(usable.map((pool) => ({ ...pool, cards: pool.cards.slice(0, limit) })));
  const newest = shown[0] || null;
  const overview = buildVersionOverview(newest, merged);
  // 最新一版的卡片单独摆一块；墙留给更早的版本，避免同一张卡出现两遍。
  const older = merged.filter((card) => !overview?.cards.some((row) => row.id === card.id));
  const { highlights, rest } = splitHighlights(older);

  return {
    installed,
    baseline: planned.baseline,
    upToDate,
    truncated: upToDate ? false : planned.truncated,
    newerCount: upToDate ? 0 : planned.newerCount,
    versions: pools.map(({ cards, ...row }) => ({ ...row, cardCount: cards.length })),
    wall: { highlights, rest },
    totalCards: merged.length,
    overview,
    totalReleases: releases.length,
    scope: latestOnly ? "latest" : historyOnly ? "history" : "since",
  };
}

/**
 * 把一张卡翻回原文。
 * 追问只喂这张卡引用的那几条，不整版灌进去：一版五十条塞进去，模型会把无关的也说成答案。
 */
export async function sourcesForCard(sdk, card) {
  if (!card?.tag) return [];
  const releases = await listReleases(sdk);
  const release = releases.find((row) => row.tag === card.tag);
  if (!release) return [];
  const wanted = new Set(Array.isArray(card.items) ? card.items : []);
  const out = [];
  for (const section of release.sections) {
    for (const group of section.groups) {
      for (const item of group.items) {
        if (!wanted.has(item.id)) continue;
        out.push({ id: item.id, section: section.title, group: group.name, title: item.title, detail: item.detail });
      }
    }
  }
  return out;
}

/** 这一版还给不给算：卡片墙按版本刷新用。 */
export function describeWall(state) {
  if (!state) return "";
  if (state.upToDate) {
    const here = state.installed || state.baseline?.version;
    return here ? `你装的 ${here} 已经是最新的。` : "已经是最新的。";
  }
  const versions = state.versions.filter((row) => row.cardCount > 0).map((row) => row.version);
  if (!versions.length) return "这几版都没读出卡片。";
  return `${versions.join(" → ")} 这几版，挑出 ${state.totalCards} 条。`;
}
