// lib/model-order.js — 调整 Hana 里三处顺序：供应商先后、每家供应商里模型的先后、收藏模型的先后。
//
// 为什么要碰宿主文件：宿主没有给 App 任何「改顺序」的接口。模型目录 ctx.models.list() 只读，
// 收藏和供应商顺序都只存在磁盘上：
//   <HANA_HOME>/provider-catalog.json      providers 的键序 = 供应商先后；每个 provider 的 models 数组序 = 模型先后
//   <HANA_HOME>/user/preferences.json      modelFavorites 数组序 = 收藏先后
//
// App 沙箱里裸 fs 读宿主目录一律 ERR_ACCESS_DENIED（实测，见 handbook-service.js），正门是
// ctx.resources：盘外读要 app/resources.read，盘外写要 app/resources.write。方言 App 写
// agents/<id>/AGENTS.md 走的就是这条路，能通。
//
// 三条硬约束写在这里，别在别处重新发明：
//   1) provider-catalog.json 有两种形态：首字节 `{` 是明文 JSON；`HANA-SECRET-<n>.` 是拿本机
//      密钥封装过的。封装的那种解不开也重封不了，只能读不能改，要如实降级，不能假装成功。
//   2) 宿主内存里有供应商 store 和设置缓存，还有定时回写。改了磁盘必须重启 Hana 才生效，
//      重启前在宿主界面里动相关设置会把改动冲掉。这条只提示，App 不负责重启宿主。
//   3) 写坏这两个文件代价很高（Hana 起不来或设置回默认）。所以每次都：先备份原文到自己的
//      dataDir、用 writeExpectedVersion 带版本写、写完读回校验、任何一步不对就用备份回滚。
//
// 纯逻辑（解析、重排、校验）与 IO 分开：前者能直接跑单测，不用真宿主。

import path from "node:path";
import { createHash } from "node:crypto";
import { hostHomes } from "./handbook-service.js";
import { providerChannelInfo } from "./ask-model.js";

export const CATALOG_FILE = "provider-catalog.json";
export const PREFS_REL = path.join("user", "preferences.json");
export const BACKUP_DIR = "model-order-backups";
export const SEALED_PREFIX = "HANA-SECRET-";

/* ────────────────────────── 纯逻辑 ────────────────────────── */

/** 这份 provider-catalog 能不能改：plain 能，sealed 只能看。 */
export function detectCatalogFormat(text) {
  const raw = typeof text === "string" ? text.replace(/^\uFEFF/, "").trimStart() : "";
  if (!raw) return "empty";
  if (raw.startsWith(SEALED_PREFIX)) return "sealed";
  if (raw.startsWith("{")) return "plain";
  return "unknown";
}

/** 模型条目可能是字符串，也可能是 { id, name, ... }，统一成一个可读形状。 */
export function modelEntry(value) {
  if (typeof value === "string") {
    const id = value.trim();
    return id ? { id, name: id } : null;
  }
  if (value && typeof value === "object") {
    const id = String(value.id ?? "").trim();
    if (!id) return null;
    const name = String(value.name ?? "").trim() || id;
    return { id, name };
  }
  return null;
}

/** provider 里模型列表的原始数组，没有就空数组。 */
function rawModels(provider) {
  return Array.isArray(provider?.models) ? provider.models : [];
}

/** 供应商顺序 + 每家自己的模型顺序，按文件里现在的样子读出来。 */
export function readOrder(catalog) {
  const providers = catalog && typeof catalog === "object" ? catalog.providers : null;
  if (!providers || typeof providers !== "object") return [];
  return Object.entries(providers).map(([id, provider]) => {
    const info = providerChannelInfo(id);
    return {
      id,
      label: info.family,
      channel: info.channel,
      models: rawModels(provider).map(modelEntry).filter(Boolean),
    };
  });
}

/** 收藏顺序。坏数据一律当空，不让一条脏记录卡住整个页面。 */
export function readFavorites(prefs) {
  const list = Array.isArray(prefs?.modelFavorites) ? prefs.modelFavorites : [];
  const out = [];
  const seen = new Set();
  for (const item of list) {
    const provider = String(item?.provider ?? "").trim();
    const id = String(item?.id ?? "").trim();
    if (!provider || !id) continue;
    const key = `${provider}\u0000${id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ provider, id });
  }
  return out;
}

/** 按给定 id 顺序重排 providers 的键；漏掉的补回尾部，多出来的一律忽略。 */
export function applyProviderOrder(catalog, ids) {
  const providers = catalog?.providers;
  if (!providers || typeof providers !== "object") throw new Error("这份供应商配置里没有 providers 段落");
  const wanted = Array.isArray(ids) ? ids.map((id) => String(id ?? "").trim()).filter(Boolean) : [];
  const next = {};
  for (const id of wanted) {
    if (Object.prototype.hasOwnProperty.call(providers, id)) next[id] = providers[id];
  }
  for (const id of Object.keys(providers)) {
    if (!Object.prototype.hasOwnProperty.call(next, id)) next[id] = providers[id];
  }
  return { ...catalog, providers: next };
}

/** 按给定 id 顺序重排某家供应商的 models 数组；漏掉的补回尾部。 */
export function applyModelOrder(catalog, providerId, modelIds) {
  const provider = catalog?.providers?.[providerId];
  if (!provider || typeof provider !== "object") throw new Error(`找不到供应商 ${providerId}`);
  const models = rawModels(provider);
  if (models.length === 0) return catalog;
  const wanted = Array.isArray(modelIds) ? modelIds.map((id) => String(id ?? "").trim()).filter(Boolean) : [];
  const byId = new Map();
  for (const model of models) {
    const entry = modelEntry(model);
    if (entry && !byId.has(entry.id)) byId.set(entry.id, model);
  }
  const next = [];
  for (const id of wanted) {
    if (byId.has(id)) {
      next.push(byId.get(id));
      byId.delete(id);
    }
  }
  for (const rest of byId.values()) next.push(rest);
  return {
    ...catalog,
    providers: { ...catalog.providers, [providerId]: { ...provider, models: next } },
  };
}

/** 按给定顺序重排 modelFavorites；漏掉的补回尾部。 */
export function applyFavoriteOrder(prefs, favorites) {
  const base = prefs && typeof prefs === "object" ? prefs : {};
  const current = Array.isArray(base.modelFavorites) ? base.modelFavorites : [];
  const keyOf = (item) => `${String(item?.provider ?? "").trim()}\u0000${String(item?.id ?? "").trim()}`;
  const byKey = new Map();
  for (const item of current) {
    const key = keyOf(item);
    if (!byKey.has(key)) byKey.set(key, item);
  }
  const wanted = Array.isArray(favorites) ? favorites : [];
  const next = [];
  for (const item of wanted) {
    const key = keyOf(item);
    if (byKey.has(key)) {
      next.push(byKey.get(key));
      byKey.delete(key);
    }
  }
  for (const rest of byKey.values()) next.push(rest);
  return { ...base, modelFavorites: next };
}

/** 写回时保持和宿主一致的排版：两空格缩进、末尾一个换行。 */
export function toJsonText(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/* ────────────── 凭据护栏 ──────────────
 * 这两个文件里躺着 API Key。这一页只该动顺序，绝不能碰凭据，所以加两道闸：
 *   1) 凭据字段指纹：写前算一遍、新内容算一遍、写回磁盘再读出来算一遍，三段必须一致；
 *   2) 整体内容除顺序外必须一模一样：多一个字、少一个字段都拒绝写。
 * 指纹只算不存，不回传页面，也不进日志。 */

const CREDENTIAL_FIELDS = new Set([
  "api_key", "apikey", "api-key", "key", "secret", "client_secret",
  "token", "access_token", "refresh_token", "access_key", "secret_key",
]);

/** 把整份配置里所有像凭据的字段值收集起来，算一个不可逆的短指纹。 */
export function credentialFingerprint(value) {
  const collected = [];
  const walk = (node, trail) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach((item, index) => walk(item, `${trail}[${index}]`));
      return;
    }
    for (const [key, child] of Object.entries(node)) {
      const at = trail ? `${trail}.${key}` : key;
      if (CREDENTIAL_FIELDS.has(key.toLowerCase()) && typeof child === "string" && child) {
        collected.push(`${at}=${child}`);
      } else {
        walk(child, at);
      }
    }
  };
  walk(value, "");
  // 先排序再算：顺序不是内容，拖一下供应商不该让指纹变。
  return createHash("sha256").update(collected.sort().join("\u0000")).digest("hex").slice(0, 16);
}

/** 把凭据字段的值换成掩码，其余原样。备份落盘前过一道，知意目录里不留明文 Key。 */
export function redactCredentials(value, mask = "***") {
  const walk = (node) => {
    if (Array.isArray(node)) return node.map(walk);
    if (!node || typeof node !== "object") return node;
    const out = {};
    for (const [key, child] of Object.entries(node)) {
      if (CREDENTIAL_FIELDS.has(key.toLowerCase()) && typeof child === "string" && child) out[key] = mask;
      else out[key] = walk(child);
    }
    return out;
  };
  return walk(value);
}

/** 新内容除了顺序，任何字段都得和原来一模一样。不一样就不许写。 */
export function assertContentPreserved(before, after, normalizer = normalizeForCompare, label = "配置") {
  const left = JSON.stringify(normalizer(before));
  const right = JSON.stringify(normalizer(after));
  if (left !== right) throw new Error(`${label}除顺序之外还有别的地方被改了，为了安全没有写入`);
  return true;
}

/**
 * 归一化后比对：只允许顺序变，内容一个字都不许变。
 * 做法是把所有「顺序敏感」的地方按 id 排一遍再深比较，顺序不同但内容相同的两份会得出同一个串。
 */
export function normalizeForCompare(value) {
  if (Array.isArray(value)) return value.map(normalizeForCompare);
  if (!value || typeof value !== "object") return value;
  const out = {};
  for (const key of Object.keys(value).sort()) {
    out[key] = normalizeForCompare(value[key]);
  }
  return out;
}

export function normalizeCatalogForCompare(catalog) {
  const copy = JSON.parse(JSON.stringify(catalog ?? {}));
  const providers = copy.providers;
  if (providers && typeof providers === "object") {
    const nextProviders = {};
    for (const id of Object.keys(providers).sort()) {
      const provider = providers[id];
      if (provider && typeof provider === "object" && Array.isArray(provider.models)) {
        const sorted = [...provider.models].sort((a, b) => {
          const left = modelEntry(a)?.id ?? "";
          const right = modelEntry(b)?.id ?? "";
          return left.localeCompare(right);
        });
        nextProviders[id] = { ...provider, models: sorted };
      } else {
        nextProviders[id] = provider;
      }
    }
    copy.providers = nextProviders;
  }
  return normalizeForCompare(copy);
}

export function normalizePrefsForCompare(prefs) {
  const copy = JSON.parse(JSON.stringify(prefs ?? {}));
  if (Array.isArray(copy.modelFavorites)) {
    copy.modelFavorites = [...copy.modelFavorites].sort((a, b) => {
      const left = `${a?.provider ?? ""}/${a?.id ?? ""}`;
      const right = `${b?.provider ?? ""}/${b?.id ?? ""}`;
      return left.localeCompare(right);
    });
  }
  return normalizeForCompare(copy);
}

/** 提交上来的顺序得和文件里现有的是同一批东西：不增不减，只是换了个排法。 */
export function validatePayload(payload, { catalog, prefs }) {
  const order = readOrder(catalog);
  const providerIds = order.map((item) => item.id);
  const body = payload && typeof payload === "object" ? payload : {};

  const wantProviders = Array.isArray(body.providers) ? body.providers.map((id) => String(id ?? "").trim()) : [];
  if (wantProviders.length !== providerIds.length) {
    throw new Error(`供应商数量对不上：文件里 ${providerIds.length} 家，提交了 ${wantProviders.length} 家`);
  }
  const providerSet = new Set(providerIds);
  for (const id of wantProviders) {
    if (!providerSet.has(id)) throw new Error(`提交里有个不认识的供应商：${id}`);
  }
  if (new Set(wantProviders).size !== wantProviders.length) throw new Error("提交里有重复的供应商");

  const models = body.models && typeof body.models === "object" ? body.models : {};
  for (const [providerId, ids] of Object.entries(models)) {
    const hit = order.find((item) => item.id === providerId);
    if (!hit) throw new Error(`提交里给不认识的供应商排了模型：${providerId}`);
    const list = Array.isArray(ids) ? ids.map((id) => String(id ?? "").trim()) : [];
    if (list.length !== hit.models.length) {
      throw new Error(`${hit.label} 的模型数量对不上：文件里 ${hit.models.length} 个，提交了 ${list.length} 个`);
    }
    const known = new Set(hit.models.map((model) => model.id));
    for (const id of list) {
      if (!known.has(id)) throw new Error(`${hit.label} 里没有这个模型：${id}`);
    }
    if (new Set(list).size !== list.length) throw new Error(`${hit.label} 的模型有重复`);
  }

  const favorites = readFavorites(prefs);
  if (body.favorites !== undefined) {
    if (!Array.isArray(body.favorites)) throw new Error("收藏顺序的格式不对");
    if (body.favorites.length !== favorites.length) {
      throw new Error(`收藏数量对不上：文件里 ${favorites.length} 条，提交了 ${body.favorites.length} 条`);
    }
    const known = new Set(favorites.map((item) => `${item.provider}\u0000${item.id}`));
    const seen = new Set();
    for (const item of body.favorites) {
      const key = `${String(item?.provider ?? "").trim()}\u0000${String(item?.id ?? "").trim()}`;
      if (!known.has(key)) throw new Error(`收藏里没有这一条：${key.replace("\u0000", "/")}`);
      if (seen.has(key)) throw new Error(`收藏有重复：${key.replace("\u0000", "/")}`);
      seen.add(key);
    }
  }
  return true;
}

/** 把三处顺序一起算好，返回两份新文本；没变的那份原样返回原文。 */
export function buildNextTexts({ catalog, prefs, catalogText, prefsText, payload }) {
  const body = payload && typeof payload === "object" ? payload : {};
  let nextCatalog = catalog;
  if (Array.isArray(body.providers)) nextCatalog = applyProviderOrder(nextCatalog, body.providers);
  if (body.models && typeof body.models === "object") {
    for (const [providerId, ids] of Object.entries(body.models)) {
      if (Array.isArray(ids)) nextCatalog = applyModelOrder(nextCatalog, providerId, ids);
    }
  }
  const catalogMoved = orderChanged(catalog, nextCatalog);

  let nextPrefs = prefs;
  if (Array.isArray(body.favorites)) nextPrefs = applyFavoriteOrder(nextPrefs, body.favorites);
  const prefsMoved = orderChangedPrefs(prefs, nextPrefs);

  // 顺序真的动了才写。只换了个提交格式、顺序没变的情况，不该去动宿主文件。
  return {
    catalogText: catalogMoved ? toJsonText(nextCatalog) : catalogText,
    prefsText: prefsMoved ? toJsonText(nextPrefs) : prefsText,
    catalogChanged: catalogMoved,
    prefsChanged: prefsMoved,
    catalog: nextCatalog,
    prefs: nextPrefs,
  };
}

/** 顺序到底有没有变（不是内容，是排法）。 */
function orderChanged(before, after) {
  const left = readOrder(before).map((item) => `${item.id}:${item.models.map((m) => m.id).join(",")}`).join("|");
  const right = readOrder(after).map((item) => `${item.id}:${item.models.map((m) => m.id).join(",")}`).join("|");
  return left !== right;
}

function orderChangedPrefs(before, after) {
  const left = readFavorites(before).map((item) => `${item.provider}/${item.id}`).join("|");
  const right = readFavorites(after).map((item) => `${item.provider}/${item.id}`).join("|");
  return left !== right;
}

/* ────────────────────────── IO ────────────────────────── */

function textOf(result) {
  const content = result?.content;
  if (typeof content === "string") return content;
  if (content && typeof content.toString === "function") return content.toString("utf8");
  return "";
}

function errorText(error) {
  const code = error?.code || error?.error?.code || "";
  const message = error?.message || error?.error?.message || String(error ?? "");
  return [code, message].filter(Boolean).join(" ").slice(0, 240);
}

function isNotFound(error) {
  return /enoent|not[_ -]?found|does not exist|no such file/i.test(errorText(error));
}

/** 宿主主目录：优先用注入的资源通道，路径靠 sdk 自己推。 */
export function resolveHanaHome(sdk) {
  const homes = hostHomes(sdk);
  return homes[0] || "";
}

/**
 * 读两个宿主文件。
 * 读不到 provider-catalog 就直接报错（这个功能没它没意义）；preferences 读不到当空对象。
 */
export async function readHostState(sdk) {
  const home = resolveHanaHome(sdk);
  if (!home) throw new Error("找不到 Hana 的数据目录，没法读供应商配置");
  const resources = sdk?.resources;
  if (!resources || typeof resources.read !== "function") {
    throw new Error("这台机器上的 Hana 没给知意读文件的通道");
  }

  const catalogPath = path.join(home, CATALOG_FILE);
  const prefsPath = path.join(home, PREFS_REL);

  let catalogText = "";
  try {
    catalogText = textOf(await resources.read({ kind: "local-file", path: catalogPath }));
  } catch (error) {
    throw new Error(`读不到供应商配置：${errorText(error)}`);
  }
  const format = detectCatalogFormat(catalogText);
  if (format !== "plain") {
    return {
      home,
      catalogPath,
      prefsPath,
      format,
      catalogText,
      prefsText: "",
      catalog: null,
      prefs: null,
      order: [],
      favorites: [],
    };
  }

  let catalog;
  try {
    catalog = JSON.parse(catalogText);
  } catch {
    throw new Error("供应商配置不是合法的 JSON，先别改，去 Hana 设置里看看");
  }

  let prefsText = "";
  let prefs = {};
  try {
    prefsText = textOf(await resources.read({ kind: "local-file", path: prefsPath }));
    if (prefsText.trim()) prefs = JSON.parse(prefsText);
  } catch (error) {
    // 偏好读不到不算致命：收藏顺序那一块退化成空，其余两块照常能改。
    if (!isNotFound(error)) prefs = {};
    prefsText = prefsText || "";
  }

  return {
    home,
    catalogPath,
    prefsPath,
    format,
    catalogText,
    prefsText,
    catalog,
    prefs,
    order: readOrder(catalog),
    favorites: readFavorites(prefs),
  };
}

/**
 * 备份原文到自己的 dataDir，返回落盘路径。备份失败就不往下写。
 *
 * 备份前先把凭据字段遮掉：回滚用的是内存里的原文，不靠这份备份，
 * 所以备份可以放心脱敏。这样知意自己的目录里不会多出一份明文 Key 副本
 * （用户把 app-data 打包发人或者传诊断包时，那份副本会跟着跑出去）。
 */
async function backup(sdk, filePath, text) {
  const dataDir = typeof sdk?.dataDir === "string" ? sdk.dataDir : "";
  if (!dataDir) throw new Error("找不到知意自己的数据目录，不敢改宿主文件");
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const target = path.join(dataDir, BACKUP_DIR, `${stamp}-${path.basename(filePath)}`);
  const resources = sdk.resources;
  let payload = text;
  try {
    payload = toJsonText(redactCredentials(JSON.parse(text)));
  } catch {
    // 原文不是合法 JSON（不该发生）：宁可不备份也不留明文，直接不让往下写。
    throw new Error("原文读不成 JSON，没敢备份也没改");
  }
  try {
    await resources.mkdir({ kind: "local-file", path: path.join(dataDir, BACKUP_DIR) });
  } catch { /* 目录已经在就算了 */ }
  await resources.write({ kind: "local-file", path: target }, payload);
  return target;
}

/** 带版本号写：这期间宿主自己改过文件就报冲突，不盲覆盖。 */
async function writeWithVersion(sdk, filePath, text) {
  const resources = sdk.resources;
  const ref = { kind: "local-file", path: filePath };
  let version = null;
  try {
    const stat = await resources.stat(ref);
    if (stat && stat.exists === false) version = null;
    else version = stat?.version ?? null;
  } catch (error) {
    if (!isNotFound(error)) throw new Error(`读不到文件版本：${errorText(error)}`);
  }
  if (typeof resources.writeExpectedVersion === "function" && version != null) {
    const out = await resources.writeExpectedVersion(ref, text, version);
    if (out && (out.conflict === true || out.status === "conflict")) {
      throw new Error("这份配置在你操作期间被改过，为了不覆盖别人的改动，这次没写");
    }
    return;
  }
  await resources.write(ref, text);
}

/**
 * 落盘：备份 → 写 catalog → 写 prefs → 读回校验 → 任何一步不对就回滚。
 * 返回 { wrote, backups, message }。
 */
export async function saveOrder(sdk, state, payload) {
  if (state.format === "sealed") throw new Error("这台机器上的供应商配置是加密封装的，知意读得懂但改不了");
  if (state.format !== "plain") throw new Error("没读到可用的供应商配置，先别改");
  if (!state.catalog) throw new Error("供应商配置没读成功，先别改");

  validatePayload(payload, { catalog: state.catalog, prefs: state.prefs ?? {} });
  const next = buildNextTexts({
    catalog: state.catalog,
    prefs: state.prefs ?? {},
    catalogText: state.catalogText,
    prefsText: state.prefsText,
    payload,
  });

  // 第一道闸：除了顺序，内容必须一个字都没变（包括凭据、地址、协议）。
  assertContentPreserved(state.catalog, next.catalog, normalizeCatalogForCompare, "供应商配置");
  assertContentPreserved(state.prefs ?? {}, next.prefs, normalizePrefsForCompare, "偏好文件");

  // 第二道闸：凭据字段指纹。写前、新内容、写回磁盘后，三段必须一致。
  const credBefore = credentialFingerprint(state.catalog);
  if (next.catalogChanged) {
    const credNext = credentialFingerprint(JSON.parse(next.catalogText));
    if (credNext !== credBefore) throw new Error("这次算出来的结果动了凭据字段，为了安全没有写入");
  }

  if (!next.catalogChanged && !next.prefsChanged) {
    return { wrote: false, backups: [], message: "顺序没变，没有动文件" };
  }

  const backups = [];
  const touched = [];

  const rollback = async () => {
    const failures = [];
    if (touched.includes(state.catalogPath)) {
      try { await sdk.resources.write({ kind: "local-file", path: state.catalogPath }, state.catalogText); }
      catch (e) { failures.push(`供应商配置回滚失败：${errorText(e)}`); }
    }
    if (touched.includes(state.prefsPath)) {
      try { await sdk.resources.write({ kind: "local-file", path: state.prefsPath }, state.prefsText); }
      catch (e) { failures.push(`偏好文件回滚失败：${errorText(e)}`); }
    }
    return failures;
  };

  try {
    if (next.catalogChanged) {
      backups.push(await backup(sdk, state.catalogPath, state.catalogText));
      await writeWithVersion(sdk, state.catalogPath, next.catalogText);
      touched.push(state.catalogPath);
    }
    if (next.prefsChanged) {
      backups.push(await backup(sdk, state.prefsPath, state.prefsText));
      await writeWithVersion(sdk, state.prefsPath, next.prefsText);
      touched.push(state.prefsPath);
    }
    // 读回校验也在 try 里：校验不过和写失败一样，都要退回去。
    await verifyAfterWrite(sdk, state, next, credBefore);
  } catch (error) {
    // 写坏了就退回原文。回滚本身失败要把两件事都说出来，不能只报一个。
    const rollbackErrors = await rollback();
    const reason = errorText(error);
    throw new Error(rollbackErrors.length ? `${reason}；${rollbackErrors.join("；")}` : `${reason}（已回滚，没留下改动）`);
  }

  return {
    wrote: true,
    backups,
    message: "顺序已写入，重启 Hana 后生效",
  };
}

async function verifyAfterWrite(sdk, state, next, credBefore) {
  const readBack = async (filePath) => textOf(await sdk.resources.read({ kind: "local-file", path: filePath }));

  if (next.catalogChanged) {
    const actual = await readBack(state.catalogPath);
    const parsed = JSON.parse(actual);
    // 凭据一个字符都不能变；这一条不成立就当场退回。
    if (credentialFingerprint(parsed) !== credBefore) {
      throw new Error("写回磁盘后凭据字段和原来对不上");
    }
    if (actual !== next.catalogText) {
      assertContentPreserved(state.catalog, parsed, normalizeCatalogForCompare, "写回磁盘的供应商配置");
    }
  }

  if (next.prefsChanged) {
    const actual = await readBack(state.prefsPath);
    const parsed = JSON.parse(actual);
    assertContentPreserved(state.prefs ?? {}, parsed, normalizePrefsForCompare, "写回磁盘的偏好文件");
  }
}
