import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describeWall, listReleases, loadWall, readHostVersion, readVersionFromHomes, resetHandbookListCacheForTest, sourcesForCard, versionFromEnv } from "../lib/handbook-service.js";
import { writeCardsCache, resetCardsCacheForTest } from "../lib/handbook-cache.js";
import { CARD_PROMPT_VERSION } from "../lib/handbook-cards.js";
import { parseReleaseBody } from "../lib/handbook-releases.js";

const body = (tag, base) => `# HanaAgent ${tag}

包含自 **${base}** 以来的更新。

## Features · 新功能

### 记忆与闲聊

- **更充足的记忆容量**：扩大今日、近期、长期记忆的整理容量。
- **闲聊独立模型**：在闲聊设置中为闲聊单独选择模型。

## Bug Fixes · 问题修复

- **错误提示保留到能够读完**：不再定时消失。
${"补充说明。".repeat(120)}
`;

const RAW = [
  { tag_name: "v1.5.48-beta", name: "HanaAgent 1.5.48-beta", published_at: "2026-11-01T23:32:45Z", body: body("1.5.48-beta", "v1.5.7-beta") },
  { tag_name: "v1.5.7-beta", name: "HanaAgent 1.5.7-beta", published_at: "2026-10-29T20:33:05Z", body: body("1.5.7-beta", "v1.3.6-beta") },
  { tag_name: "v1.3.6-beta", name: "HanaAgent 1.3.6-beta", published_at: "2026-10-26T12:02:38Z", body: body("1.3.6-beta", "v1.2.1-beta") },
];

function tempSdk() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "handbook-svc-"));
  return {
    dataDir,
    network: { fetch: async () => ({ ok: true, status: 200, json: async () => RAW }) },
    storage: { global: { get: async () => null } },
    models: { list: async () => [] },
    logger: { debug() {} },
  };
}

const card = (title, items) => ({
  topic: "聊天与对话",
  kind: "feature",
  title,
  before: "以前",
  now: "现在",
  why: "对你来说",
  where: "设置 → 闲聊",
  rank: 4,
  hurt: false,
  items,
});

test("本机版本从 server-info.json 读，读不到换落盘文件", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "handbook-home-"));
  assert.equal(readVersionFromHomes([home]), "");
  fs.writeFileSync(path.join(home, "server-info.json"), JSON.stringify({ version: "1.5.48-beta" }), "utf8");
  assert.equal(readVersionFromHomes([home]), "1.5.48-beta");
  fs.rmSync(path.join(home, "server-info.json"));
  fs.writeFileSync(path.join(home, "last-update-version"), "1.5.7-beta\n", "utf8");
  assert.equal(readVersionFromHomes([home]), "1.5.7-beta");
  // 第一个目录什么都没有时接着找第二个。
  assert.equal(readVersionFromHomes([path.join(home, "空"), home]), "1.5.7-beta");
  assert.equal(await readHostVersion({}), await readHostVersion({}));
});

test("盘外读主目录走资源通道：裸 fs 被沙箱顶回来时照样读得出版本", async () => {
  // 真实的 App 后端读不到 <HANA_HOME>/server-info.json（盘外），只有 resources 能穿过去。
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "handbook-data-"));
  const asked = [];
  const sdk = {
    dataDir,
    resources: {
      read: async ({ path: file }) => {
        asked.push(file);
        if (file.endsWith("server-info.json")) return { content: JSON.stringify({ version: "1.6.2-beta" }) };
        throw new Error("no");
      },
    },
  };
  assert.equal(await readHostVersion(sdk), "1.6.2-beta");
  assert.ok(asked.length > 0);
  // 读到就留一份快照，通道下次失灵也有得用。
  const saved = JSON.parse(fs.readFileSync(path.join(dataDir, "host-version.json"), "utf8"));
  assert.equal(saved.version, "1.6.2-beta");
  // 通道彻底不在、盘外也摸不到时，快照兼当兑底。hostHomes 置空是为了模拟 App 沙箱，
  // 不让终端里的真实 HANA_HOME 进来冒充测试夹具。
  assert.equal(await readHostVersion({ dataDir, hostHomes: [] }), "1.6.2-beta");
});

test("运行时版本优先取构建目录：last-update-version 落后也不用它冒充", async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "handbook-env-"));
  const saved = process.env.HANA_LOCALE_DIR;
  process.env.HANA_LOCALE_DIR = "D:\\HanaHome\\.hanako\\artifacts\\server\\1.6.2-beta-win32-x64-fe1a8f5e917d61a9-g6601e673fc943556\\desktop\\src\\locales";
  try {
    assert.equal(versionFromEnv(), "1.6.2-beta");
    const sdk = {
      dataDir,
      resources: {
        read: async ({ path: file }) => {
          if (file.endsWith("last-update-version")) return { content: "1.6.0-beta" };
          throw Object.assign(new Error("Resource access is denied by sandbox policy"), { code: "resource_access_denied" });
        },
      },
    };
    // server-info.json 被沙箱单拦、last-update-version 还停在旧版，也不能报错版本。
    assert.equal(await readHostVersion(sdk), "1.6.2-beta");
  } finally {
    if (saved === undefined) delete process.env.HANA_LOCALE_DIR;
    else process.env.HANA_LOCALE_DIR = saved;
  }
});

test("构建目录格式不认识时不瞎猜，交给后面的来源", () => {
  const saved = process.env.HANA_LOCALE_DIR;
  process.env.HANA_LOCALE_DIR = "C:\\somewhere\\locales";
  try {
    assert.equal(versionFromEnv(), "");
  } finally {
    if (saved === undefined) delete process.env.HANA_LOCALE_DIR;
    else process.env.HANA_LOCALE_DIR = saved;
  }
});

test("装得比公开最新还新时算已是最新，不拉一墙旧卡", async () => {
  resetHandbookListCacheForTest();
  resetCardsCacheForTest();
  const sdk = tempSdk();
  const state = await loadWall(sdk, { installedVersion: "1.6.2-beta" });
  assert.equal(state.upToDate, true);
  assert.equal(state.newerCount, 0);
  // 仍然把公开最新一版端上桌，页面才有东西可看。
  assert.equal(state.overview.version, "1.5.48-beta");
  assert.equal(state.baseline.version, "1.5.48-beta");
  assert.equal(state.installed, "1.6.2-beta");
});

test("只看最新这版时不再把后面几版一起算", async () => {
  resetHandbookListCacheForTest();
  resetCardsCacheForTest();
  const sdk = tempSdk();
  await writeCardsCache(sdk, "v1.3.6-beta", {
    cards: [card("旧版的一张卡", ["v1.3.6-beta:2"])],
    publishedAt: "2026-10-26T12:02:38Z",
    model: "缓存模型",
    promptVersion: CARD_PROMPT_VERSION,
  });
  const state = await loadWall(sdk, { installedVersion: "1.3.6-beta", scope: "latest" });
  assert.equal(state.scope, "latest");
  // 只问最新一版：窗口长度为 1，其它版连碰都不碰。
  assert.equal(state.versions.length, 1);
  assert.equal(state.versions[0].version, "1.5.48-beta");
  assert.equal(state.overview.version, "1.5.48-beta");
  // 落后的事实照旧说：不因为只看最新一版就把这事藏了。
  assert.equal(state.upToDate, false);
  assert.equal(state.newerCount, 2);
});

test("冷启动先吃盘上那份，不重新等 GitHub", async () => {
  resetHandbookListCacheForTest();
  const sdk = tempSdk();
  let calls = 0;
  sdk.network.fetch = async () => {
    calls += 1;
    return { ok: true, status: 200, json: async () => RAW };
  };
  const first = await listReleases(sdk);
  assert.equal(calls, 1);
  assert.equal(first.length, 3);
  // 模拟进程重启：内存缓存清掉，盘上那份还在。
  resetHandbookListCacheForTest();
  const again = await listReleases(sdk);
  assert.equal(calls, 1, "两小时内打开不该再问 GitHub");
  assert.equal(again.length, 3);
  // 点刷新（force）才真去问，而且问完会刷新盘上那份。
  await listReleases(sdk, { force: true });
  assert.equal(calls, 2);
});

test("往回翻历史时不管本机装的是哪版", async () => {
  resetHandbookListCacheForTest();
  resetCardsCacheForTest();
  const sdk = tempSdk();
  const state = await loadWall(sdk, { installedVersion: "1.6.2-beta", scope: "history", maxVersions: 3 });
  assert.equal(state.scope, "history");
  // 装得比公开新也不影响往回翻：三版都在窗口里。
  assert.deepEqual(state.versions.map((row) => row.version), ["1.5.48-beta", "1.5.7-beta", "1.3.6-beta"]);
  assert.equal(state.totalReleases, 3);
});

test("已是最新时不再往后算版本，模型没配也拿原文兜底", async () => {
  resetHandbookListCacheForTest();
  const sdk = tempSdk();
  const state = await loadWall(sdk, { installedVersion: "1.5.48-beta" });
  assert.equal(state.upToDate, true);
  assert.equal(state.baseline.version, "1.5.48-beta");
  // 没选内容模型也不该交一片空白：正在看的这一版拿原文条目暂位，
  // 但一张都不许是编的——没有 before/why，rank 一律中位，且每张都指得回一条原文。
  const focus = state.versions[0];
  assert.equal(focus.version, "1.5.48-beta");
  assert.equal(focus.degraded, true);
  assert.ok(focus.cardCount > 0);
  assert.ok(focus.error);
  assert.ok(state.overview.cards.length > 0);
  for (const row of state.overview.cards) {
    assert.equal(row.before, "");
    assert.equal(row.why, "");
    assert.equal(row.rank, 3);
    assert.equal(row.sources.length, 1);
  }
});

test("缓存命中直接用，没命中而模型不可用时只影响那一版", async () => {
  resetHandbookListCacheForTest();
  resetCardsCacheForTest();
  const sdk = tempSdk();
  await writeCardsCache(sdk, "v1.5.48-beta", {
    cards: [card("闲聊可以单独挑模型", ["v1.5.48-beta:2"])],
    publishedAt: "2026-11-01T23:32:45Z",
    model: "缓存模型",
    promptVersion: CARD_PROMPT_VERSION,
  });
  const state = await loadWall(sdk, { installedVersion: "1.3.6-beta" });
  assert.equal(state.upToDate, false);
  assert.equal(state.totalCards, 1);
  const cached = state.versions.find((v) => v.tag === "v1.5.48-beta");
  assert.equal(cached.cached, true);
  // 1.5.7 这版没有缓存，模型调不通：它自己带 error，另一版照样出墙。
  const failed = state.versions.find((v) => v.tag === "v1.5.7-beta");
  assert.equal(failed.cardCount, 0);
  assert.ok(failed.error);
  // 最新一版的卡片单独摆一块（本版速览），墙留给更早的版本。
  assert.equal(state.overview.cards.length, 1);
  assert.equal(state.overview.version, "1.5.48-beta");
  assert.equal(state.wall.highlights.length, 0);
  assert.equal(state.wall.rest.length, 0);
});

test("墙面数据带版本来源，能说清从哪版来的", async () => {
  resetHandbookListCacheForTest();
  resetCardsCacheForTest();
  const sdk = tempSdk();
  await writeCardsCache(sdk, "v1.5.48-beta", {
    cards: [card("闲聊可以单独挑模型", ["v1.5.48-beta:2"])],
    publishedAt: "2026-11-01T23:32:45Z",
    model: "缓存模型",
    promptVersion: CARD_PROMPT_VERSION,
  });
  const state = await loadWall(sdk, { installedVersion: "1.3.6-beta" });
  const hit = state.overview.cards[0];
  assert.equal(hit.tag, "v1.5.48-beta");
  assert.equal(hit.version, "1.5.48-beta");
  assert.equal(hit.publishedAt, "2026-11-01T23:32:45Z");
});

test("追问只取这张卡引用的条目", async () => {
  resetHandbookListCacheForTest();
  const sdk = tempSdk();
  await listReleases(sdk);
  const rows = await sourcesForCard(sdk, { tag: "v1.5.48-beta", items: ["v1.5.48-beta:2"] });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, "闲聊独立模型");
  assert.equal(rows[0].id, "v1.5.48-beta:2");
  assert.deepEqual(await sourcesForCard(sdk, { tag: "不存在", items: ["x"] }), []);
});

test("状态句说事实，不说套话", async () => {
  resetHandbookListCacheForTest();
  resetCardsCacheForTest();
  const sdk = tempSdk();
  await writeCardsCache(sdk, "v1.5.48-beta", {
    cards: [card("闲聊可以单独挑模型", ["v1.5.48-beta:2"])],
    publishedAt: "2026-11-01T23:32:45Z",
    model: "缓存模型",
    promptVersion: CARD_PROMPT_VERSION,
  });
  const state = await loadWall(sdk, { installedVersion: "1.5.7-beta" });
  assert.match(describeWall(state), /1\.5\.48-beta/);
  assert.match(describeWall(state), /挑出 1 条/);
  assert.equal(describeWall(null), "");
});

test("条目 id 与解析层对得上：卡片能翻回原文", () => {
  const parsed = parseReleaseBody(body("1.5.48-beta", "v1.5.7-beta"), { tag: "v1.5.48-beta" });
  const ids = parsed.sections.flatMap((s) => s.groups.flatMap((g) => g.items.map((i) => i.id)));
  assert.deepEqual(ids, ["v1.5.48-beta:1", "v1.5.48-beta:2", "v1.5.48-beta:3"]);
});
