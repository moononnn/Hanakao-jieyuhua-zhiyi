// 解语花 — 只为「额度恢复后续接」服务的只读余量查询：问 Codex 现在还剩多少、什么时候重置。
//
// 为什么只做 Codex：它的用量接口（chatgpt.com/backend-api/wham/usage）是现成的、
// 只读的，宿主里已登录的 Codex 凭据（provider:credentials）也握在我们手里；
// 其他家的「额度用完」只能从错误原文里抠重置时间，或者按默认窗口等（见 lib/quota-resume.js）。
//
// 这条查询只在认得出是 Codex/ChatGPT 的额度错误时才被调用（shouldQueryCodexQuota）。
// 拿不到凭据 / 没开权限 / 网络失败一律安静返回 null，不抛错、不重试、不落任何 token。

const CODEX_PROVIDER_IDS = ["openai-codex-oauth", "openai-codex"];
const DEFAULT_BASE = "https://chatgpt.com/backend-api";

export const CODEX_USAGE_TIMEOUT_MS = 8_000;

function cleanBaseUrl(value) {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return DEFAULT_BASE;
  return raw.replace(/\/+$/, "");
}

function bearerFromHeaders(headers) {
  if (!headers || typeof headers !== "object") return "";
  const authorization = typeof headers.Authorization === "string"
    ? headers.Authorization
    : typeof headers.authorization === "string"
      ? headers.authorization
      : "";
  const match = /^Bearer\s+(\S+)/i.exec(authorization.trim());
  return match?.[1] ?? "";
}

/** 照米缸缸实机口径把宿主给的凭据归一化；没有 apiKey 就当没拿到。 */
export function normalizeCodexCredentials(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (typeof raw.error === "string" && raw.error.trim()) return null;
  const apiKey = typeof raw.apiKey === "string" && raw.apiKey.trim()
    ? raw.apiKey.trim()
    : typeof raw.api_key === "string" && raw.api_key.trim()
      ? raw.api_key.trim()
      : typeof raw.access === "string" && raw.access.trim()
        ? raw.access.trim()
        : bearerFromHeaders(raw.headers);
  if (!apiKey) return null;
  const accountId = typeof raw.accountId === "string" && raw.accountId.trim()
    ? raw.accountId.trim()
    : typeof raw.account_id === "string" && raw.account_id.trim()
      ? raw.account_id.trim()
      : "";
  const baseUrl = typeof raw.baseUrl === "string" && raw.baseUrl.trim()
    ? raw.baseUrl.trim()
    : typeof raw.base_url === "string" && raw.base_url.trim()
      ? raw.base_url.trim()
      : "";
  return { apiKey, ...(accountId ? { accountId } : {}), ...(baseUrl ? { baseUrl } : {}) };
}

/** baseUrl 以 /backend-api 结尾（宿主默认给的就是这个）走 /wham/usage，否则走 /api/codex/usage。 */
export function codexUsageUrl(baseUrl) {
  const base = cleanBaseUrl(baseUrl);
  const prefix = base.endsWith("/backend-api") ? "/wham" : "/api/codex";
  return `${base}${prefix}/usage`;
}

export function codexUsageHeaders(credentials = {}) {
  const headers = { Accept: "application/json", Authorization: `Bearer ${credentials.apiKey}` };
  if (credentials.accountId) headers["ChatGPT-Account-Id"] = credentials.accountId;
  return headers;
}

async function readCredentials(sdk) {
  const request = sdk?.bus?.request;
  if (typeof request !== "function") return null;
  for (const providerId of CODEX_PROVIDER_IDS) {
    try {
      // 与米缸缸同一条口：v2 App 的 provider:credentials 走总线请求（providerId 要的是宿主里已登录的那个）。
      const raw = await request.call(sdk.bus, "provider:credentials", { providerId });
      const credentials = normalizeCodexCredentials(raw);
      if (credentials) return credentials;
    } catch {
      // 没登录 / 没权限 / 宿主没这个 provider：换下一个，都拿不到就返回 null。
    }
  }
  return null;
}

/** 拉一次 Codex 的余量原始响应。任何失败都返回 null（调用方按「不知道」处理）。 */
export async function fetchCodexUsage(sdk) {
  if (typeof sdk?.bus?.request !== "function" || typeof sdk?.network?.fetch !== "function") return null;
  const credentials = await readCredentials(sdk);
  if (!credentials) return null;
  let response;
  try {
    response = await sdk.network.fetch(codexUsageUrl(credentials.baseUrl), {
      method: "GET",
      headers: codexUsageHeaders(credentials),
      timeoutMs: CODEX_USAGE_TIMEOUT_MS,
    });
  } catch {
    return null;
  }
  if (!response || response.ok === false || (typeof response.status === "number" && response.status >= 400)) return null;
  try {
    return await response.json();
  } catch {
    return null;
  }
}
