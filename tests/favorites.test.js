// 收藏夹：存储 + 路由 + 右键选区收藏工具（node:test，零依赖）。
// 重点：右键收的内容真的落盘且能按分类整理；坏存储不被空库覆盖；并发/版本冲突不互相抹掉；
// 删分类只摘标签不删正文；右键工具不写会话、重复收藏不刷屏。

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  FAVORITE_AUTO_PICK_KEY,
  FAVORITE_PENDING_PICK_KEY,
  FAVORITES_KEY,
  FavoritesError,
  createFavoritesStore,
  createPendingPick,
} from "../lib/favorites.js";
import { registerFavoritesRoutes } from "../lib/favorites-routes.js";
import { FAVORITE_TOOL_NAME, createFavoriteSelectionHandler } from "../lib/favorites-tool.js";
import { copyTextInPage, selectNodeContents } from "../ui/assets/panel-copy.js";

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


test("右键 afterSave 可定制提示文字并补全 sessionId，回调出错不丢已收的句子", async () => {
  const sdk = createSdk();
  const { store } = createHarness(sdk);
  const hints = [];
  const handler = createFavoriteSelectionHandler({
    store,
    afterSave: async ({ result, context }) => {
      assert.equal(result.item.group, "");
      assert.equal(context.sessionPath, "/s.jsonl");
      return { sessionId: "resolved-s", hintText: "已收好 · 选个分类" };
    },
    showHint: async (hint) => hints.push(hint),
  });
  const res = await handler({ context: { sessionPath: "/s.jsonl", selectionText: "一句话" } });
  assert.equal(res.isError, undefined);
  assert.equal(hints[0].sessionId, "resolved-s");
  assert.equal(hints[0].text, "已收好 · 选个分类");

  const failing = createFavoriteSelectionHandler({
    store,
    afterSave: async () => { throw new Error("popup boom"); },
    showHint: async (hint) => hints.push(hint),
  });
  const res2 = await failing({ context: { selectionText: "第二句" } });
  assert.equal(res2.isError, undefined);
  assert.equal((await store.list()).items.length, 2);
});

test("pending-pick 路由与存储：读列表附带 pending，clear 只清提示不删收藏，autoPick 开关独立持久化", async () => {
  const sdk = createSdk();
  const { store, call } = createHarness(sdk);
  const added = await store.add({ text: "今晚月色真好", group: "" });
  const pending = createPendingPick(added.item, () => 1700000000000);
  await sdk.storage.global.set(FAVORITE_PENDING_PICK_KEY, pending);
  await sdk.storage.global.set(FAVORITE_AUTO_PICK_KEY, false);

  const listed = await call("GET", "/favorites");
  assert.equal(listed.payload.pending.token, pending.token);
  const got = await call("GET", "/favorites/pending-pick");
  assert.equal(got.payload.pending.itemId, added.item.id);
  assert.equal((await sdk.storage.global.get(FAVORITE_AUTO_PICK_KEY, true)), false);

  const cleared = await call("POST", "/favorites/pending-pick/clear", {});
  assert.equal(cleared.payload.ok, true);
  assert.equal((await call("GET", "/favorites/pending-pick")).payload.pending, null);
  assert.equal((await store.list()).items.length, 1, "关提示不能删收藏");
});

test("快捷面板小工具接入收藏子页与实时 pending 监听，模块可加载且全部走 textContent", async () => {
  const html = await readFile(new URL("../ui/suggest-panel.html", import.meta.url), "utf8");
  const panelJs = await readFile(new URL("../ui/assets/suggest-panel.js", import.meta.url), "utf8");
  const mod = await import("../ui/assets/quick-favorites.js");
  assert.equal(typeof mod.initQuickFavorites, "function");
  for (const id of ["open-favorites", "fav-view", "fav-pick-banner", "fav-pick-groups", "fav-pick-form", "fav-list"]) {
    assert.ok(html.includes(`id="${id}"`), `缺少 #${id}`);
  }
  assert.ok(html.includes("<style data-fav-layout>"));
  assert.ok(panelJs.includes("initQuickFavorites"));
  assert.ok(panelJs.includes("sub === 'favorites'"));
  assert.ok(panelJs.includes("hana.storage.global.onChanged"));
  assert.ok(panelJs.includes("keys.includes('favoritePendingPick')"));
  const qfSource = await readFile(new URL("../ui/assets/quick-favorites.js", import.meta.url), "utf8");
  assert.ok(!qfSource.includes("innerHTML"), "收藏内容不许走 innerHTML");
});

test("输入框面板复制走页面原生 execCommand，不管宿主 clipboard 能力；不行就交回上层兜底", () => {
  const calls = { removed: 0, appended: 0 };
  const makeArea = () => ({
    value: "", style: {}, focused: false, selected: false, range: null,
    setAttribute() {},
    focus() { this.focused = true; },
    select() { this.selected = true; },
    setSelectionRange(a, b) { this.range = [a, b]; },
    remove() { calls.removed += 1; },
  });
  let command = "";
  const doc = {
    activeElement: null,
    body: { appendChild(node) { calls.appended += 1; return node; } },
    createElement(tag) { assert.equal(tag, "textarea"); return makeArea(); },
    execCommand(name) { command = name; return true; },
  };
  assert.equal(copyTextInPage("", doc), false);
  assert.equal(copyTextInPage("今晚月色真好", doc), true);
  assert.equal(command, "copy");
  assert.equal(calls.appended, 1);
  assert.equal(calls.removed, 1);
  assert.equal(copyTextInPage("今晚月色真好", { ...doc, execCommand() { throw new Error("blocked"); } }), false);
  assert.equal(calls.removed, 2, "报错时也要把临时 textarea 收走");

  let addedRange = null;
  const node = {};
  const selDoc = {
    createRange() { return { selectNodeContents(n) { addedRange = n; } }; },
    defaultView: { getSelection() { return { removeAllRanges() {}, addRange() {} }; } },
  };
  assert.equal(selectNodeContents(node, selDoc), true);
  assert.equal(addedRange, node);
  assert.equal(selectNodeContents(null, selDoc), false);
});

test("小工具收藏页：正文只读，编辑/批注都走按钮；带时间与来源对话；复制先走页面原生复制", async () => {
  const qfSource = await readFile(new URL("../ui/assets/quick-favorites.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../ui/suggest-panel.html", import.meta.url), "utf8");
  assert.ok(!qfSource.includes("点一下改这句"), "正文要恢复只读，不能点一下就改");
  assert.ok(qfSource.includes('btn("编辑"'), "编辑走小按钮");
  assert.ok(qfSource.includes("加批注") && qfSource.includes("改批注"), "批注入口");
  assert.ok(qfSource.includes("saveItemNote") && qfSource.includes("保存批注"));
  assert.ok(qfSource.includes("sessionTitle"), "收藏要显示收自哪段对话");
  assert.ok(qfSource.includes("formatWhen(item.createdAt)"), "收藏要显示当时的时间");
  assert.ok(qfSource.includes("保存修改"));
  assert.ok(qfSource.includes("saveItemText"));
  assert.ok(qfSource.includes("copyTextInPage(item.text)"), "复制先走页面原生复制，不直接撞宿主剪贴板限制");
  assert.ok(html.includes(".fav-text-form"));
  assert.ok(html.includes("fav-text-area"));
  assert.ok(html.includes(".fav-item-note") && html.includes(".fav-item-meta"));
  const updateRoute = await readFile(new URL("../lib/favorites-routes.js", import.meta.url), "utf8");
  assert.ok(updateRoute.includes("/favorites/update"));
});

test("批注：能存能改能清，超长拒收；旧数据没有 note 字段也能读成空串", async () => {
  const sdk = createSdk();
  // 模拟旧版落盘数据（没有 note 字段）
  sdk.disk.set(FAVORITES_KEY, JSON.stringify({
    version: 1, groups: [],
    items: [{
      id: "old-1", text: "旧收藏", group: "", pinned: false, createdAt: 1000, updatedAt: 1000, revision: 1,
      source: { sessionId: "s1", sessionPath: "/a.jsonl", agentId: "" },
    }],
  }));
  const { store } = createHarness(sdk);
  const listed = await store.list();
  assert.equal(listed.items[0].note, "", "旧数据读进来要补 note 空串");

  const noted = await store.update({ id: "old-1", revision: 1, note: "  当时很喜欢这句  " });
  assert.equal(noted.item.note, "当时很喜欢这句", "批注存下来会去掉首尾空白");
  assert.equal(noted.item.text, "旧收藏", "改批注不动原句");
  assert.equal(noted.item.revision, 2);

  await assert.rejects(() => store.update({ id: "old-1", revision: 2, note: "x".repeat(2001) }), (err) => err.code === "note_too_long");
  const cleared = await store.update({ id: "old-1", revision: 2, note: "   " });
  assert.equal(cleared.item.note, "", "留空保存就是清掉批注");
});

test("收藏列表顺带带上来源对话的名字；查不到就空串，不影响收藏", async () => {
  const sdk = createSdk();
  const store = createFavoritesStore(sdk);
  const added = await store.add({ text: "一句话", source: { sessionId: "sess_1", sessionPath: "/x.jsonl", agentId: "" } });
  assert.ok(added.item.id);
  const routes = {};
  const app = { get(path, fn) { routes[`GET ${path}`] = fn; }, post(path, fn) { routes[`POST ${path}`] = fn; } };
  const ctx = (q) => ({ req: { json: async () => ({}) }, json: (obj) => ({ obj }) });
  registerFavoritesRoutes(app, sdk, store, {
    resolveSessionTitle: async ({ sessionId }) => (sessionId === "sess_1" ? "茶话会捏性格" : ""),
  });
  const res = await routes["GET /favorites"](ctx());
  assert.equal(res.obj.items[0].sessionTitle, "茶话会捏性格");

  // 解析器抛错时不把整个列表带垮
  const routes2 = {};
  const app2 = { get(path, fn) { routes2[`GET ${path}`] = fn; }, post() {} };
  registerFavoritesRoutes(app2, sdk, store, { resolveSessionTitle: async () => { throw new Error("bus down"); } });
  const res2 = await routes2["GET /favorites"](ctx());
  assert.equal(res2.obj.items[0].sessionTitle, "");
  assert.equal(res2.obj.items.length, 1);
});
