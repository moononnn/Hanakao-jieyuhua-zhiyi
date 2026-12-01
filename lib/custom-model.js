// lib/custom-model.js — 自定义模型档：地址 + API Key + 模型名，直连调用。
//
// 分享版接入标准（2026-08-01 定稿）：分享版反而更需要有模型配置——用户可能没配好 Hana 的模型，
// 或者想用自己的渠道。所以这三样要能填，但必须做到：Key 落盘前加密、页面只回显掩码、
// 掩码/空值都不覆盖已存的 Key、必须能「测试一下」且测试不保存。
//
// 三档分派在 resolveTaskModel 里：显式选的 Hana 模型 → 自定义档 → 都没有就报错说去哪选，
// 不偷偷挑一条默认的替用户花钱。

import { readModelText, readModelTextIdle } from "./ask-model.js";
import { unprotectKey, protectKey } from "./crypto.js";

export const DEFAULT_CUSTOM_MODEL = Object.freeze({
  enabled: false,
  baseUrl: "",
  model: "",
  apiKey: "",
});

export const MASKED_KEY = "********";
const CUSTOM_TIMEOUT_MS = 60_000;
const CUSTOM_MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

function cleanText(value, limit) {
  if (typeof value !== "string") return "";
  return [...value]
    .filter((char) => { const code = char.codePointAt(0); return code >= 0x20 && code !== 0x7f; })
    .join("")
    .trim()
    .slice(0, limit);
}

export function normalizeCustomModelConfig(value) {
  const raw = value && typeof value === "object" ? value : {};
  return {
    enabled: raw.enabled === true,
    baseUrl: cleanText(raw.baseUrl, 500).replace(/\/+$/, ""),
    model: cleanText(raw.model, 200),
    apiKey: String(raw.apiKey ?? ""),
  };
}

export function validateCustomModelBaseUrl(value) {
  let url;
  try { url = new URL(String(value || "")); } catch { throw new Error("自定义模型的接口地址不合法。"); }
  const local = url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) {
    throw new Error("自定义模型的接口地址不合法：远程必须用 HTTPS，只有本机回环地址可以用 HTTP。");
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error("自定义模型的接口地址不合法：不能包含账号、密码、查询参数或片段。");
  }
  if (url.pathname.endsWith("/chat/completions")) {
    throw new Error("自定义模型的接口地址不合法：请填 API 根地址，不要带 /chat/completions。");
  }
  return url.toString().replace(/\/+$/, "");
}

export function isMaskedKey(value) {
  return String(value || "").trim() === MASKED_KEY;
}

/** 页面回包一律脱敏；不回 Key 就等于没开这个功能。 */
export function maskCustomModelConfig(value) {
  const config = normalizeCustomModelConfig(value);
  return { ...config, apiKey: config.apiKey ? MASKED_KEY : "" };
}

/**
 * 合并页面提交的配置：
 * "********"、空串都不覆盖已存的 Key；只有显式 clearApiKey 才真的删掉。
 * 这是分享版标准里最容易做错的一条——掩码回传把真 Key 冲掉，用户就只能重新填。
 */
export async function mergeCustomModelConfig(current, submitted) {
  const base = normalizeCustomModelConfig(current);
  const next = normalizeCustomModelConfig(submitted);
  let apiKey = base.apiKey;
  if (submitted?.clearApiKey === true) apiKey = "";
  else if (!isMaskedKey(submitted?.apiKey) && String(next.apiKey || "").trim()) {
    apiKey = next.apiKey === base.apiKey ? base.apiKey : await protectKey(next.apiKey);
  }
  return {
    enabled: next.enabled,
    baseUrl: next.baseUrl,
    model: next.model,
    apiKey,
  };
}

/** 三档分派：Hana 里显式选过的模型优先，其次自定义档，都没有就 null（由调用方说人话）。 */
export async function resolveTaskModel(sdk, { hostModel = null, useCustom = true } = {}) {
  if (hostModel && typeof hostModel.provider === "string" && typeof hostModel.model === "string") {
    return { kind: "host", model: hostModel, name: hostModel.name || `${hostModel.provider}/${hostModel.model}` };
  }
  if (!useCustom) return null;
  const config = normalizeCustomModelConfig(await sdk.storage.global.get("customTextModel", {}));
  if (!config.enabled) return null;
  const missing = [];
  if (!config.baseUrl) missing.push("接口地址");
  if (!config.model) missing.push("模型名");
  if (!config.apiKey) missing.push("API Key");
  if (missing.length) {
    const error = new Error(`自定义模型还没配齐：缺 ${missing.join("、")}。去「知意设置 → 自定义模型」补上，或关掉它改用 Hana 的模型。`);
    error.code = "CUSTOM_MODEL_INCOMPLETE";
    throw error;
  }
  try { validateCustomModelBaseUrl(config.baseUrl); } catch (error) {
    error.code = "CUSTOM_MODEL_BAD_URL";
    throw error;
  }
  return { kind: "custom", config, name: `自定义 · ${config.model}` };
}

async function postChatJson(ctx, config, key, body, timeoutMs) {
  if (!ctx?.network?.fetch) throw new Error("Hana 尚未提供受控网络接口。");
  const baseUrl = validateCustomModelBaseUrl(config.baseUrl);
  return ctx.network.fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
    timeoutMs,
    maxResponseBytes: CUSTOM_MAX_RESPONSE_BYTES,
  });
}

function textFromChatJson(data) {
  const choice = data?.choices?.[0]?.message;
  const content = choice?.content;
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    return content.filter((part) => part?.type === "text" && typeof part.text === "string")
      .map((part) => part.text).join("").trim();
  }
  return "";
}

function apiError(data, fallback) {
  const values = [data?.error?.message, data?.message, data?.error];
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim().slice(0, 200);
  }
  return fallback;
}

/**
 * 统一的文本调用口：Hana 模型走 sdk.models.stream，自定义档走受控网络直连。
 * 调用点只管传参数，不用各自处理两套协议。
 */
/**
 * 统一的文本调用口：Hana 模型走 sdk.models.stream，自定义档走受控网络直连。
 * 调用点只管传参数，不用各自处理两套协议。
 *
 * `transport` 是宿主的“模型传输选项”（第二个参数）。公开契约 `AppModelInferenceRequestV2`
 * 没声明它，但宿主的 app-host `domain()` 会把多余参数原样转发给 `AppModelsService.stream(o, a)`，
 * 而 `TTe()` 只放行一张白名单：providerSessionKey / toolChoice / transport / cacheRetention /
 * thinkingBudgets / timeoutMs / websocketConnectTimeoutMs / maxRetries / maxRetryDelayMs。
 *
 * 为什么要用：宿主只在给了 providerSessionKey 时才给底层 provider 传 sessionId，也才启用
 * 会话亲和头与 prompt cache key（bundle 里的 `CK()` / `Lvr()`）。主对话天然带会话，所以命中
 * 缓存、稳稳成功；App 侧调用天然没有，每次都是“无主请求”。实测 2026-10-20：同一个
 * openai-codex/gpt-6-luna，主对话 138/138 全成（cacheRead 98%），App 侧只有 63/264（cacheRead 0）。
 *
 * 没被声明的参数就意味着可能被某个宿主版本拒，所以下面带了一层降级：
 * 一旦背上是 APP_MODEL_INVALID_REQUEST，就脱掉 transport 用单参数重发一次。
 */
export async function invokeTextModel(sdk, resolved, {
  requestId,
  messages,
  systemPrompt = "",
  temperature = 0.3,
  maxTokens = 1200,
  timeoutMs = CUSTOM_TIMEOUT_MS,
  // 空闲超时：模型两段输出之间允许安静多久。只对宿主模型生效，自定义档走 fetch 的总时长。
  // 用意是“还在吐字就接着等”，慢模型不该因为总时长被当成失败。
  idleTimeoutMs = 0,
  // 最后一道防挂死的闸，正常不该碰到。
  totalTimeoutMs = 0,
  callToken = "",
  // 思考档位：空串 = 不传，沿用模型默认。只有调用方明确知道自己要快才传，
  // 而且必须做“模型不吃就脱掉重发”的兜底（见 lib/fast-model.js）。
  reasoningEffort = "",
  transport = null,
  diagnostics = null,
} = {}) {
  if (!resolved) throw new Error("没有可用模型：先去「知意设置」里选一条，或配一条自定义模型。");
  if (resolved.kind === "host") {
    // stream() 返回的是 Promise，要先等它变成 Response 再读文本。
    const request = {
      requestId,
      // callToken 把这次调用挂回发起它的那段对话；丢了会让归属和用量对不上。
      ...(callToken ? { callToken } : {}),
      provider: resolved.model.provider,
      model: resolved.model.model,
      systemPrompt,
      messages,
      temperature,
      maxTokens,
      ...(reasoningEffort ? { reasoningEffort } : {}),
    };
    const callHost = (options) => (options ? sdk.models.stream(request, options) : sdk.models.stream(request));
    // 给了空闲/总时长预算就边读边等；没给还是整读，维持原有调用点的行为。
    const readResponse = (response) => (idleTimeoutMs || totalTimeoutMs
      ? readModelTextIdle(response, { idleTimeoutMs, totalTimeoutMs, diagnostics })
      : readModelText(response, diagnostics));
    try {
      return await readResponse(await (transport ? callHost(transport) : callHost(null)));
    } catch (error) {
      // 降级：宿主不认第二个参数时不把“增强”变成新的失败源。
      const code = String(error?.code || "");
      if (transport && (code === "APP_MODEL_INVALID_REQUEST" || /unsupported model transport/i.test(String(error?.message || "")))) {
        return await readResponse(await callHost(null));
      }
      throw error;
    }
  }
  const key = await unprotectKey(resolved.config.apiKey);
  if (!key) throw new Error("自定义模型的 Key 解不出来了，去设置页重填一次。");
  const response = await postChatJson(sdk, resolved.config, key, {
    model: resolved.config.model,
    messages: systemPrompt ? [{ role: "system", content: systemPrompt }, ...messages] : messages,
    temperature,
    max_tokens: maxTokens,
  }, timeoutMs);
  let data = {};
  try { data = await response.json(); } catch { data = {}; }
  if (!response.ok) throw new Error(apiError(data, `自定义模型调用失败（HTTP ${response.status}）`));
  const text = textFromChatJson(data);
  if (!text) {
    const error = new Error("自定义模型连上了但没有返回正文；推理模型可能把输出额度用在了思考上，或者这个接口不兼容。");
    error.code = "MODEL_EMPTY";
    throw error;
  }
  return text;
}

/** 连通测试：短消息验证，**不保存任何配置**。 */
export async function testCustomModel(sdk, submitted) {
  const merged = normalizeCustomModelConfig({
    ...submitted,
    apiKey: isMaskedKey(submitted?.apiKey) ? (await sdk.storage.global.get("customTextModel", {})).apiKey : submitted?.apiKey,
  });
  const missing = [];
  if (!merged.baseUrl) missing.push("接口地址");
  if (!merged.model) missing.push("模型名");
  if (!merged.apiKey) missing.push("API Key");
  if (missing.length) throw new Error(`还差 ${missing.join("、")}，补齐了再测。`);
  validateCustomModelBaseUrl(merged.baseUrl);
  const text = await invokeTextModel(sdk, { kind: "custom", config: merged, name: "自定义" }, {
    requestId: `zhiyi_custom_test_${Date.now().toString(36)}`,
    messages: [{ role: "user", content: "回一个字就好：好" }],
    temperature: 0,
    maxTokens: 64,
    timeoutMs: 20_000,
  });
  return { ok: true, sample: text.slice(0, 40), model: merged.model };
}
