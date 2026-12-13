// lib/model-order.js — 「模型排序」的顺序整理。
//
// 这一页只做一件事：让她把供应商和模型的先后拖成自己想要的样子，记下来，然后交给
// 对话里的伙伴去改 Hana 的配置文件。
//
// 为什么知意自己不写文件：宿主有一张屏蔽清单，`provider-catalog.json`、`models.json`、
// `auth.json`、`users.json` 都精确列在里面，源码注释写明「外部读授权也不能覆盖这条判定：
// 授权目录若包住 Hana home，凭证与记录器数据仍然不可读」。也就是说知意连读都读不到，
// 更别说写。硬绕（本机权限运行时）等于把全盘文件权限交给一个会分发给别人的 App，
// 为一个排序功能不值当。
//
// 所以分工是：
//   - 知意：只认名字。供应商和模型名从 sdk.models.list() 拿（宿主公开目录，不含任何 Key），
//     拖好的顺序存进自己的 storage，另写一份可读清单到 dataDir，方便伙伴直接读。
//   - 伙伴：在对话里拿到这份清单，去改 provider-catalog.json 的 providers 键序和
//     models 数组序。Key 只在那一步被原样搬运，知意这边从头到尾不碰。
//
// 收藏顺序这一版做不了：收藏列表存在 user/preferences.json 里，同样读不到，而且
// models.list() 不带收藏信息。与其给个拖不动的空壳，不如不做。

import path from "node:path";
import { providerChannelInfo, NON_CHAT_RE } from "./ask-model.js";

export const PLAN_STORAGE_KEY = "modelOrderPlan";
export const PLAN_FILE = "model-order-plan.json";

/** 模型条目统一成 { id, name }。 */
export function modelEntry(value) {
  if (typeof value === "string") {
    const id = value.trim();
    return id ? { id, name: id } : null;
  }
  if (value && typeof value === "object") {
    const id = String(value.id ?? value.modelId ?? "").trim();
    if (!id) return null;
    const name = String(value.name ?? value.label ?? "").trim() || id;
    return { id, name };
  }
  return null;
}

/**
 * 把 sdk.models.list() 的结果整理成「一家一家」的样子，按供应商第一次出现的先后排。
 * 宿主目录里同一家会有多条模型，这里只负责归类，不重排。
 */
export function providersFromCatalog(rows) {
  const list = Array.isArray(rows) ? rows : (rows?.models ?? []);
  const order = [];
  const byId = new Map();
  for (const row of Array.isArray(list) ? list : []) {
    const entry = modelEntry(row);
    const providerId = String(row?.provider ?? row?.providerId ?? "").trim();
    if (!entry || !providerId) continue;
    let hit = byId.get(providerId);
    if (!hit) {
      const info = providerChannelInfo(providerId);
      hit = { id: providerId, label: info.family, channel: info.channel, models: [] };
      byId.set(providerId, hit);
      order.push(hit);
    }
    if (!hit.models.some((model) => model.id === entry.id)) hit.models.push(entry);
  }
  return order;
}

/** 宿主给的名字（如果有）优先，其次用知意自己的通道名表。 */
export function applyProviderNames(providers, rows) {
  const list = Array.isArray(rows) ? rows : (rows?.models ?? []);
  const names = new Map();
  for (const row of Array.isArray(list) ? list : []) {
    const providerId = String(row?.provider ?? row?.providerId ?? "").trim();
    const name = String(row?.providerName ?? "").trim();
    if (providerId && name && !names.has(providerId)) names.set(providerId, name);
  }
  return providers.map((item) => (names.has(item.id) ? { ...item, label: names.get(item.id) } : item));
}

/**
 * 把存下来的顺序套到当前目录上：
 *   - 目录里没有的（供应商下架、模型删了）直接丢掉；
 *   - 存的时候没有的（新加的）按宿主顺序接在尾巴上。
 * 顺序只影响排法，不影响谁在列表里。
 */
export function mergePlan(providers, plan) {
  const savedProviders = Array.isArray(plan?.providers) ? plan.providers.map((id) => String(id ?? "").trim()) : [];
  const savedModels = plan?.models && typeof plan.models === "object" ? plan.models : {};
  const byId = new Map(providers.map((item) => [item.id, item]));

  const ordered = [];
  const seen = new Set();
  for (const id of savedProviders) {
    if (byId.has(id) && !seen.has(id)) {
      ordered.push(byId.get(id));
      seen.add(id);
    }
  }
  for (const item of providers) {
    if (!seen.has(item.id)) ordered.push(item);
  }

  return ordered.map((item) => {
    const wanted = Array.isArray(savedModels[item.id]) ? savedModels[item.id].map((id) => String(id ?? "").trim()) : [];
    if (wanted.length === 0) return item;
    const byModel = new Map(item.models.map((model) => [model.id, model]));
    const models = [];
    const used = new Set();
    for (const id of wanted) {
      if (byModel.has(id) && !used.has(id)) {
        models.push(byModel.get(id));
        used.add(id);
      }
    }
    for (const model of item.models) {
      if (!used.has(model.id)) models.push(model);
    }
    return { ...item, models };
  });
}

/** 页面提交上来的顺序得和当前目录是同一批东西：不增不减，只是换排法。 */
export function validatePlan(payload, providers, favorites = null) {
  const body = payload && typeof payload === "object" ? payload : {};
  const wantProviders = Array.isArray(body.providers) ? body.providers.map((id) => String(id ?? "").trim()) : [];
  if (wantProviders.length !== providers.length) {
    throw new Error(`供应商数量对不上：目录里 ${providers.length} 家，提交了 ${wantProviders.length} 家`);
  }
  const known = new Set(providers.map((item) => item.id));
  for (const id of wantProviders) {
    if (!known.has(id)) throw new Error(`提交里有个不认识的供应商：${id}`);
  }
  if (new Set(wantProviders).size !== wantProviders.length) throw new Error("提交里有重复的供应商");

  const models = body.models && typeof body.models === "object" ? body.models : {};
  for (const [providerId, ids] of Object.entries(models)) {
    const hit = providers.find((item) => item.id === providerId);
    if (!hit) throw new Error(`提交里给不认识的供应商排了模型：${providerId}`);
    const list = Array.isArray(ids) ? ids.map((id) => String(id ?? "").trim()) : [];
    // 页面只排对话模型，所以拿对话模型的数量比；语音、ASR 那些不参与。
    const sortable = chatOnlyFavorites(hit.models);
    if (list.length !== sortable.length) {
      throw new Error(`${hit.label} 的模型数量对不上：可排 ${sortable.length} 个，提交了 ${list.length} 个`);
    }
    const knownModels = new Set(sortable.map((model) => model.id));
    for (const id of list) {
      if (!knownModels.has(id)) throw new Error(`${hit.label} 里没有这个模型：${id}`);
    }
    if (new Set(list).size !== list.length) throw new Error(`${hit.label} 的模型有重复`);
  }

  // 收藏是可选的：读不到收藏时页面不会提交这一块。提交了就得是同一批收藏。
  if (body.favorites !== undefined && Array.isArray(favorites)) {
    if (!Array.isArray(body.favorites)) throw new Error("收藏顺序的格式不对");
    if (body.favorites.length !== favorites.length) {
      throw new Error(`收藏数量对不上：现在 ${favorites.length} 条，提交了 ${body.favorites.length} 条`);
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

/** 落盘给伙伴看的那份清单：既是存档，也是伙伴改文件时的依据。 */
export function buildPlanRecord(providers, payload, { savedAt = new Date().toISOString(), favorites = null } = {}) {
  const body = payload && typeof payload === "object" ? payload : {};
  const providerIds = (Array.isArray(body.providers) ? body.providers : providers.map((item) => item.id))
    .map((id) => String(id ?? "").trim())
    .filter(Boolean);
  // 页面上看不到的供应商（纯语音那些）按原顺序接在后面，不让它们从清单里消失。
  const submitted = new Set(providerIds);
  for (const item of providers) {
    if (!submitted.has(item.id)) providerIds.push(item.id);
  }
  const models = {};
  for (const providerId of providerIds) {
    const item = providers.find((provider) => provider.id === providerId);
    const all = (item?.models ?? []).map((model) => model.id);
    const submitted = body.models?.[providerId];
    // 页面只排对话模型；非对话的（语音、ASR、向量）按原顺序接在后面，不让它们丢。
    const chat = Array.isArray(submitted) ? submitted.map((id) => String(id ?? "").trim()).filter(Boolean) : all;
    const chatKeys = new Set(chat);
    models[providerId] = [...chat, ...all.filter((id) => !chatKeys.has(id))];
  }
  // 清单里带上能看懂的名字：宿主给的 provider id 不一定是配置文件里的键
  // （比如目录里叫 openai-codex，preferences 里写的是 openai-codex-oauth），
  // 伙伴改配置时要靠这两个字段对齐，不能只凭 id 猜。
  const details = {};
  for (const providerId of providerIds) {
    const item = providers.find((provider) => provider.id === providerId);
    if (item) details[providerId] = { label: item.label || providerId, channel: item.channel || "" };
  }
  const record = { schemaVersion: 1, savedAt, providers: providerIds, models, details };
  if (Array.isArray(body.favorites)) {
    // 页面只排对话模型，所以这里把非对话的那些（语音、ASR、向量）按原顺序接在后面，
    // 不让它们在写回去时凭空消失。
    const chat = body.favorites
      .map((entry) => ({ provider: String(entry?.provider ?? "").trim(), id: String(entry?.id ?? "").trim() }))
      .filter((entry) => entry.provider && entry.id);
    const chatKeys = new Set(chat.map((entry) => `${entry.provider}\u0000${entry.id}`));
    const rest = (Array.isArray(favorites) ? favorites : [])
      .filter((item) => !chatKeys.has(`${item.provider}\u0000${item.id}`))
      .map((item) => ({ provider: item.provider, id: item.id }));
    record.favorites = [...chat, ...rest];
  } else if (Array.isArray(favorites)) {
    record.favorites = favorites;
  }
  return record;
}

/** 伙伴照着改的时候要看的顺序说明，纯文本，一眼能对。 */
export function describePlan(record, providers) {
  const lines = [];
  lines.push("供应商先后（provider-catalog.json 里 providers 的键序）：");
  record.providers.forEach((id, index) => {
    const item = providers.find((provider) => provider.id === id);
    const label = item?.label || id;
    lines.push(`  ${index + 1}. ${label}  (${id})`);
  });
  const withModels = record.providers.filter((id) => (record.models[id] || []).length > 1);
  if (withModels.length) {
    lines.push("");
    lines.push("各家模型先后（每个 provider 的 models 数组序）：");
    for (const id of withModels) {
      const item = providers.find((provider) => provider.id === id);
      const names = record.models[id].map((modelId) => {
        const hit = item?.models.find((model) => model.id === modelId);
        return hit && hit.name !== modelId ? `${hit.name} (${modelId})` : modelId;
      });
      lines.push(`  ${item?.label || id}: ${names.join(" > ")}`);
    }
  }
  if (Array.isArray(record.favorites) && record.favorites.length) {
    lines.push("");
    lines.push("收藏先后（user/preferences.json 里 modelFavorites 的数组序）：");
    record.favorites.forEach((entry, index) => {
      lines.push(`  ${index + 1}. ${entry.provider}/${entry.id}`);
    });
  }
  return lines.join("\n");
}

/**
 * 给伙伴的那句话。
 * 不把整张清单塞进消息里：发送通道有 500 字上限，二十多家供应商加模型会爆。
 * 清单已经落在文件里，消息只说清「改哪个文件、只改什么、别碰什么」。
 */
export function handoffMessage(record, providers, planPath) {
  const count = record.providers.length;
  const models = Object.values(record.models).reduce((sum, list) => sum + list.length, 0);
  return [
    `知意里把模型顺序拖好了（${count} 家供应商、${models} 个模型），帮我落到 Hana 配置里。`,
    `清单：${planPath}`,
    "只动顺序：provider-catalog.json 里 providers 的键序，和每个 provider 的 models 数组序。",
    "Key、base_url、api 协议这些字段一个字都别改，改之前先备份。改完提醒我重启 Hana。",
  ].join("\n");
}

export function planFilePath(dataDir) {
  const dir = typeof dataDir === "string" ? dataDir.trim() : "";
  return dir ? path.join(dir, PLAN_FILE) : "";
}

/* ── 收藏 ── */

/** dataDir 是 HANA_HOME/app-data/<appId>，往上两级就是 HANA_HOME。 */
function hanaHomeOf(sdk) {
  const dir = String(sdk?.dataDir ?? "").trim();
  return dir ? path.resolve(dir, "..", "..") : "";
}

function textOf(result) {
  const content = result?.content;
  if (typeof content === "string") return content;
  if (content && typeof content.toString === "function") return content.toString("utf8");
  return "";
}

// NON_CHAT_RE 之外再兜一层：向量模型的名字常常只有 bge / gte / m3e 这种缩写，
// 光靠 ask-model 那份关键词会漏。
const VECTOR_MODEL_RE = /(?:^|[/\-_.])(bge|gte|m3e|e5)(?:[/\-_.]|$)/i;

/** 页面要的那份数据：只留对话模型，缺字段不炸。 */
export function payloadOf(state) {
  // favorites 可能没传（比如保存后回包）：缺了就当没有，不能直接读。
  const favorites = state?.favorites;
  return {
    ok: true,
    providers: (Array.isArray(state?.providers) ? state.providers : [])
      .filter((item) => chatOnlyFavorites(item.models).length > 0)
      .map((item) => ({
        id: item.id,
        label: item.label,
        channel: item.channel,
        // 页面只排对话模型，语音/ASR/向量不上屏。
        models: chatOnlyFavorites(item.models),
      })),
    favorites: Array.isArray(favorites?.chatItems) ? favorites.chatItems : [],
    favoritesError: typeof favorites?.error === "string" ? favorites.error : "",
    savedAt: typeof state?.saved?.savedAt === "string" ? state.saved.savedAt : "",
    planPath: typeof state?.planPath === "string" ? state.planPath : "",
  };
}

/** 排序只管对话模型：语音、ASR、向量、生图这些排了也用不上，白占一屏。 */
export function chatOnlyFavorites(items) {
  return (Array.isArray(items) ? items : []).filter((item) => {
    const id = String(item?.id ?? "");
    return !NON_CHAT_RE.test(id) && !VECTOR_MODEL_RE.test(id);
  });
}

/**
 * 读收藏列表。
 *
 * 收藏存在 `user/preferences.json` 的 `modelFavorites` 里。这个文件不在宿主的屏蔽名单
 * （那份名单列的是根目录下的 provider-catalog.json、auth.json 那些），但它在 HANA_HOME
 * 下面，沙箱未必放行。所以这里只读、不写，读不到就如实把原因交给页面，让收藏那一块
 * 自己收起来——不能拿一个空列表冒充「你没收藏过」。
 */
export async function readFavorites(sdk) {
  const home = hanaHomeOf(sdk);
  if (!home) return { items: [], chatItems: [], error: "找不到 Hana 数据目录" };
  const resources = sdk?.resources;
  if (!resources || typeof resources.read !== "function") {
    return { items: [], chatItems: [], error: "这台机器上的 Hana 没给知意读文件的通道" };
  }
  try {
    const text = textOf(await resources.read({ kind: "local-file", path: path.join(home, "user", "preferences.json") }));
    if (!text.trim()) return { items: [], chatItems: [], error: "" };
    const data = JSON.parse(text);
    const raw = Array.isArray(data?.modelFavorites) ? data.modelFavorites : [];
    const items = [];
    const seen = new Set();
    for (const entry of raw) {
      const provider = String(entry?.provider ?? "").trim();
      const id = String(entry?.id ?? "").trim();
      if (!provider || !id) continue;
      const key = `${provider}\u0000${id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({ provider, id });
    }
    // 排序只管对话模型。语音、ASR、向量这些排了也用不上，白占一屏。
    const chatItems = chatOnlyFavorites(items);
    return { items, chatItems, error: "" };
  } catch (error) {
    const reason = String(error?.message || error?.code || error || "").slice(0, 160);
    return { items: [], chatItems: [], error: reason || "读不到收藏" };
  }
}
