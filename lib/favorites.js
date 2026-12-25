import { randomUUID } from "node:crypto";

export const FAVORITES_KEY = "replyFavorites";
export const FAVORITES_VERSION = 1;
export const FAVORITES_TEXT_MAX = 20000;
export const FAVORITES_GROUP_MAX = 40;
export const FAVORITES_NOTE_MAX = 2000;
// 右键收藏后快捷面板顶部「放进哪个分类」横条的状态 key，以及自动弹出的开关 key。
export const FAVORITE_PENDING_PICK_KEY = "favoritePendingPick";
export const FAVORITE_AUTO_PICK_KEY = "favoriteAutoPickOpen";

export function normalizePendingPick(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (typeof raw.itemId !== "string" || !raw.itemId || typeof raw.token !== "string" || !raw.token) return null;
  if (typeof raw.preview !== "string" || !Number.isFinite(raw.at)) return null;
  return { itemId: raw.itemId, preview: raw.preview.slice(0, 120), token: raw.token, at: raw.at };
}

export function createPendingPick(item, now = Date.now) {
  return {
    itemId: String(item.id),
    preview: String(item.text || "").replace(/\s+/g, " ").trim().slice(0, 100),
    token: randomUUID(),
    at: now(),
  };
}

export class FavoritesError extends Error {
  constructor(code, message, extra = {}) {
    super(message);
    this.name = "FavoritesError";
    this.code = code;
    Object.assign(this, extra);
  }
}

export function validateFavoriteText(value) {
  if (typeof value !== "string") throw new FavoritesError("invalid_text", "收藏内容得是文字。");
  if (!value.trim()) throw new FavoritesError("empty_text", "选中的内容还是空的，没东西可收。");
  if (value.length > FAVORITES_TEXT_MAX) throw new FavoritesError("too_long", `单条收藏最多 ${FAVORITES_TEXT_MAX} 字。`);
  return value;
}

export function validateFavoriteGroup(value = "") {
  if (typeof value !== "string") throw new FavoritesError("invalid_group", "分类名得是文字。");
  if (value.trim().length > FAVORITES_GROUP_MAX) throw new FavoritesError("group_too_long", `分类名最多 ${FAVORITES_GROUP_MAX} 字。`);
  return value.trim();
}

// 批注：自己对这句的想法，挂在原文下面，不算收藏正文。空串表示清掉批注。
export function validateFavoriteNote(value = "") {
  if (typeof value !== "string") throw new FavoritesError("invalid_note", "批注得是文字。");
  const note = value.trim();
  if (note.length > FAVORITES_NOTE_MAX) throw new FavoritesError("note_too_long", `批注最多 ${FAVORITES_NOTE_MAX} 字。`);
  return note;
}

export function sortFavorites(items) {
  return [...items].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt || b.createdAt - a.createdAt);
}

function isValidSource(source) {
  return source && typeof source === "object"
    && typeof source.sessionId === "string" && typeof source.sessionPath === "string" && typeof source.agentId === "string";
}

function isValidItem(item) {
  return item && typeof item.id === "string" && Boolean(item.id)
    && typeof item.text === "string" && Boolean(item.text.trim())
    && typeof item.group === "string"
    && typeof item.pinned === "boolean"
    && (item.note === undefined || typeof item.note === "string")
    && Number.isSafeInteger(item.revision) && item.revision > 0
    && Number.isFinite(item.createdAt) && Number.isFinite(item.updatedAt)
    && isValidSource(item.source);
}

function isValidRaw(raw) {
  return raw && raw.version === FAVORITES_VERSION && Array.isArray(raw.items) && Array.isArray(raw.groups)
    && raw.groups.every((g) => typeof g === "string" && g.trim() && g.length <= FAVORITES_GROUP_MAX)
    && raw.items.every(isValidItem)
    && new Set(raw.items.map((item) => item.id)).size === raw.items.length
    && new Set(raw.groups).size === raw.groups.length;
}

// 一个 App 进程共用一个 store 实例：串行写链防并发覆盖，乐观锁 revision 防旧页面改新数据。
export function createFavoritesStore(sdk, { now = Date.now, makeId = randomUUID } = {}) {
  let state = null;
  let chain = Promise.resolve();
  let storageOk = true;

  function serialize(task) {
    const result = chain.then(task);
    chain = result.catch(() => {});
    return result;
  }

  async function ensureLoaded() {
    if (state !== null) return;
    let raw;
    try { raw = await sdk.storage.global.get(FAVORITES_KEY, null); }
    catch { throw new FavoritesError("storage_read_failed", "收藏夹暂时读不出来。这不是空库，没有覆盖原有内容。"); }
    if (raw == null) { state = { groups: [], items: [] }; return; }
    if (!isValidRaw(raw)) {
      throw new FavoritesError("storage_corrupt", "收藏夹数据格式不对，没有覆盖它。请先检查或恢复备份。");
    }
    // 旧数据没有 note 字段，读进来补成空串；写入时一律带 note。
    state = {
      groups: raw.groups,
      items: structuredClone(raw.items).map((item) => ({ ...item, note: typeof item.note === "string" ? item.note : "" })),
    };
  }

  async function commit(next) {
    try {
      await sdk.storage.global.set(FAVORITES_KEY, {
        version: FAVORITES_VERSION,
        groups: next.groups,
        items: next.items,
      });
      state = next;
      storageOk = true;
    } catch {
      storageOk = false;
      throw new FavoritesError("not_persisted", "没存上，原文还留着。请稍后重试。");
    }
  }

  function allGroups(current) {
    const seen = new Set(current.groups);
    const merged = [...current.groups];
    for (const item of current.items) {
      if (item.group && !seen.has(item.group)) { seen.add(item.group); merged.push(item.group); }
    }
    return merged;
  }

  function find(current, id, revision) {
    const item = current.items.find((row) => row.id === id);
    if (!item) throw new FavoritesError("not_found", "这条收藏已经不在了，刷新看看。");
    if (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 1) {
      throw new FavoritesError("invalid_revision", "请刷新收藏夹后再试。");
    }
    if (item.revision !== revision) {
      throw new FavoritesError("conflict", "这条在别处改过了，请刷新后再试。", { item: structuredClone(item) });
    }
    return item;
  }

  function assertNoDuplicate(items, text, group, exceptId = "") {
    const dup = items.find((row) => row.id !== exceptId && row.text === text && row.group === group);
    if (dup) throw new FavoritesError("duplicate", "这个分类里已经有这句啦。", { item: structuredClone(dup) });
  }

  const list = () => serialize(async () => {
    await ensureLoaded();
    return {
      groups: allGroups(state),
      items: structuredClone(sortFavorites(state.items)),
      storageOk,
    };
  });

  const add = (payload) => serialize(async () => {
    await ensureLoaded();
    const text = validateFavoriteText(payload?.text);
    const group = validateFavoriteGroup(payload?.group ?? "");
    const existing = state.items.find((row) => row.text === text && row.group === group);
    if (existing) return { item: structuredClone(existing), groups: allGroups(state), duplicated: true, persisted: true };
    const ts = now();
    const item = {
      id: makeId(),
      text,
      group,
      note: "",
      pinned: false,
      createdAt: ts,
      updatedAt: ts,
      revision: 1,
      source: {
        sessionId: String(payload?.source?.sessionId || ""),
        sessionPath: String(payload?.source?.sessionPath || ""),
        agentId: String(payload?.source?.agentId || ""),
      },
    };
    const next = { groups: [...state.groups], items: [...state.items, item] };
    if (group && !next.groups.includes(group)) next.groups.push(group);
    await commit(next);
    return { item: structuredClone(item), groups: allGroups(state), duplicated: false, persisted: true };
  });

  const update = (payload) => serialize(async () => {
    await ensureLoaded();
    const current = find(state, payload?.id, payload?.revision);
    const text = payload.text === undefined ? current.text : validateFavoriteText(payload.text);
    const group = payload.group === undefined ? current.group : validateFavoriteGroup(payload.group);
    const note = payload.note === undefined ? (current.note || "") : validateFavoriteNote(payload.note);
    const pinned = payload.pinned === undefined ? current.pinned : payload.pinned;
    if (typeof pinned !== "boolean") throw new FavoritesError("invalid_boolean", "置顶状态不对。");
    assertNoDuplicate(state.items, text, group, current.id);
    const nextItem = { ...current, text, group, note, pinned, revision: current.revision + 1, updatedAt: now() };
    const groups = [...state.groups];
    if (group && !groups.includes(group)) groups.push(group);
    const next = { groups, items: state.items.map((row) => (row.id === current.id ? nextItem : row)) };
    await commit(next);
    return { item: structuredClone(nextItem), groups: allGroups(state), persisted: true };
  });

  const removeItem = (payload) => serialize(async () => {
    await ensureLoaded();
    const current = find(state, payload?.id, payload?.revision);
    const next = { groups: [...state.groups], items: state.items.filter((row) => row.id !== current.id) };
    await commit(next);
    return { item: structuredClone(current), groups: allGroups(state), persisted: true };
  });

  const createGroup = (payload) => serialize(async () => {
    await ensureLoaded();
    const name = validateFavoriteGroup(payload?.name);
    if (!name) throw new FavoritesError("invalid_group", "新分类得起个名字。");
    const groups = allGroups(state);
    if (groups.includes(name)) throw new FavoritesError("duplicate_group", `已经有「${name}」这个分类了。`);
    const next = { groups: [...state.groups, name], items: [...state.items] };
    await commit(next);
    return { groups: allGroups(state), items: structuredClone(sortFavorites(state.items)), persisted: true };
  });

  const renameGroup = (payload) => serialize(async () => {
    await ensureLoaded();
    const name = validateFavoriteGroup(payload?.name);
    const nextName = validateFavoriteGroup(payload?.nextName);
    if (!name || !nextName) throw new FavoritesError("invalid_group", "分类名不能为空；未分类是默认位置，不用改名。");
    if (name === nextName) return { groups: allGroups(state), items: structuredClone(sortFavorites(state.items)), persisted: true };
    if (!allGroups(state).includes(name)) throw new FavoritesError("not_found", "没找到这个分类。");
    if (allGroups(state).includes(nextName)) throw new FavoritesError("duplicate_group", `已经有「${nextName}」这个分类了。`);
    const ts = now();
    const next = {
      groups: state.groups.map((g) => (g === name ? nextName : g)),
      items: state.items.map((item) => (item.group === name ? { ...item, group: nextName, revision: item.revision + 1, updatedAt: ts } : item)),
    };
    await commit(next);
    return { groups: allGroups(state), items: structuredClone(sortFavorites(state.items)), persisted: true };
  });

  // 删分类只摘分组标签，不删收藏正文，条目回到「未分类」。
  const deleteGroup = (payload) => serialize(async () => {
    await ensureLoaded();
    const group = validateFavoriteGroup(payload?.group);
    if (!group) throw new FavoritesError("invalid_group", "未分类不用删。");
    if (!allGroups(state).includes(group)) throw new FavoritesError("not_found", "没找到这个分类。");
    const ts = now();
    let affected = 0;
    const next = {
      groups: state.groups.filter((g) => g !== group),
      items: state.items.map((item) => {
        if (item.group !== group) return item;
        affected += 1;
        return { ...item, group: "", revision: item.revision + 1, updatedAt: ts };
      }),
    };
    await commit(next);
    return { group, affected, groups: allGroups(state), items: structuredClone(sortFavorites(state.items)), persisted: true };
  });

  return { list, add, update, removeItem, createGroup, renameGroup, deleteGroup };
}
