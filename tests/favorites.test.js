// 收藏夹：存储 + 路由 + 右键选区收藏工具（node:test，零依赖）。
// 重点：右键收的内容真的落盘且能按分类整理；坏存储不被空库覆盖；并发/版本冲突不互相抹掉；
// 删分类只摘标签不删正文；右键工具不写会话、重复收藏不刷屏。

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  FAVORITES_KEY,
  FavoritesError,
  createFavoritesStore,
} from "../lib/favorites.js";
import { registerFavoritesRoutes } from "../lib/favorites-routes.js";
import { FAVORITE_TOOL_NAME, createFavoriteSelectionHandler } from "../lib/favorites-tool.js";

function createSdk({ failGet = false, failSet = false } = {}) {
  const disk = new Map();
  return {
    disk,
    storage: {
      global: {
        get: async (key, fallback = null) => {
          if (failGet) throw new Error("storage down");
          return disk.has(key) ? JSON.parse(disk.get(key)) : fallback;
        },
        set: async (key, value) => {
          if (failSet) throw new Error("disk full");
          disk.set(key, JSON.stringify(value));
        },
      },
    },
  };
}

function createHarness(sdk) {
  const store = createFavoritesStore(sdk);
  const routes = new Map();
  const app = {
    get: (path, handler) => routes.set(`GET ${path}`, handler),
    post: (path, handler) => routes.set(`POST ${path}`, handler),
  };
  registerFavoritesRoutes(app, sdk, store);
  const call = async (method, path, body) => {
    const handler = routes.get(`${method} ${path}`);
    if (!handler) throw new Error(`route not registered: ${method} ${path}`);
    const context = {
      req: { json: async () => body, query: () => undefined },
      json: (payload, status = 200) => ({ payload, status }),
    };
    return handler(context);
  };
  return { store, call };
}

test("manifest 声明选区右键收藏与读取选区权限，不带旧右键朗读", async () => {
  const manifest = JSON.parse(await readFile(new URL("../manifest.json", import.meta.url), "utf8"));
  assert.ok(manifest.capabilities.includes("app/session.read-selection"));
  assert.deepEqual(manifest.contributes.ui.contextMenus, [
    { id: "favorite-selection", title: "收藏", surface: "hana/chat.selection.contextMenu", toolName: FAVORITE_TOOL_NAME },
  ]);
});

test("右键工具把选区收进未分类并落盘，空选区不收", async () => {
  const sdk = createSdk();
  const { store } = createHarness(sdk);
  const hints = [];
  const handler = createFavoriteSelectionHandler({ store, showHint: async (hint) => hints.push(hint) });

  const res = await handler({ context: { sessionId: "s-1", sessionPath: "/tmp/s-1.jsonl", selectionText: "  今晚月色真好。\n风也很轻。  " } });
  assert.equal(res.isError, undefined);
  assert.equal(res.details.favorite.group, "");
  assert.equal(hints.length, 1);
  assert.equal(hints[0].sessionId, "s-1");

  // 重开一个新 store（模拟重启）仍读得到原文（含空格换行）
  const reopened = createFavoritesStore(sdk);
  const listed = await reopened.list();
  assert.equal(listed.items.length, 1);
  assert.equal(listed.items[0].text, "  今晚月色真好。\n风也很轻。  ");
  assert.equal(listed.items[0].source.sessionId, "s-1");

  const again = await handler({ context: { sessionId: "s-1", selectionText: "  今晚月色真好。\n风也很轻。  " } });
  assert.equal(again.details.favorite.duplicated, true);
  assert.equal((await store.list()).items.length, 1);

  const empty = await handler({ context: { selectionText: "   " } });
  assert.equal(empty.isError, true);
  assert.equal((await store.list()).items.length, 1);
});

test("分类的新建、重命名、改分类、删除标签全流程", async () => {
  const sdk = createSdk();
  const { store, call } = createHarness(sdk);

  let r = await call("POST", "/favorites/group-create", { name: " 温柔的 " });
  assert.equal(r.payload.ok, true);
  assert.deepEqual(r.payload.groups, ["温柔的"]);

  r = await call("POST", "/favorites/group-create", { name: "温柔的" });
  assert.equal(r.status, 409);
  assert.equal(r.payload.code, "duplicate_group");

  const a = await store.add({ text: "第一句", group: "" });
  await store.add({ text: "第二句", group: "温柔的" });

  // 把第一句挪进「温柔的」，再新建分类改名
  r = await call("POST", "/favorites/update", { id: a.item.id, revision: a.item.revision, group: "温柔的" });
  assert.equal(r.payload.ok, true);

  r = await call("POST", "/favorites/group-rename", { name: "温柔的", nextName: "情话素材" });
  assert.equal(r.payload.ok, true);
  assert.deepEqual(r.payload.groups, ["情话素材"]);
  assert.ok(r.payload.items.every((item) => item.group === "情话素材"));

  // 删分类只摘标签，正文保留回未分类
  r = await call("POST", "/favorites/group-delete", { group: "情话素材" });
  assert.equal(r.payload.ok, true);
  assert.equal(r.payload.affected, 2);
  assert.deepEqual(r.payload.groups, []);
  assert.equal(r.payload.items.length, 2);
  assert.ok(r.payload.items.every((item) => item.group === ""));
});

test("乐观锁与并发串行：旧 revision 不覆盖新编辑，重复位置不撞车", async () => {
  const sdk = createSdk();
  const { store } = createHarness(sdk);
  const a = await store.add({ text: "同一句", group: "A" });
  await store.add({ text: "同一句", group: "B" });
  const b = (await store.list()).items.find((x) => x.group === "B");

  const pinned = await store.update({ id: b.id, revision: b.revision, pinned: true });
  await assert.rejects(() => store.update({ id: b.id, revision: b.revision, group: "A" }), (err) => err instanceof FavoritesError && err.code === "conflict");

  const bFresh = (await store.list()).items.find((x) => x.id === pinned.item.id);
  assert.equal(bFresh.revision, b.revision + 1);
  await assert.rejects(() => store.update({ id: bFresh.id, revision: bFresh.revision, group: "A" }), (err) => err.code === "duplicate");
});

test("读存储失败或数据损坏时报错，绝不拿空库覆盖", async () => {
  const failSdk = createSdk({ failGet: true });
  const failStore = createFavoritesStore(failSdk);
  await assert.rejects(() => failStore.list(), (err) => err.code === "storage_read_failed");
  await assert.rejects(() => failStore.add({ text: "别写" }), (err) => err.code === "storage_read_failed");

  const sdk = createSdk();
  sdk.disk.set(FAVORITES_KEY, JSON.stringify({ version: 99, items: [] }));
  const store = createFavoritesStore(sdk);
  await assert.rejects(() => store.add({ text: "别写" }), (err) => err.code === "storage_corrupt");
  assert.ok(sdk.disk.get(FAVORITES_KEY).includes('"version":99'));
});
