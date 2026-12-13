export const NON_CHAT_RE = /(embedding|embed|rerank|\btts\b|whisper|speech|\basr\b|image|video|audio)/i;
const DECISION_CUE_RE = /(?:选哪|选一个|该选|需要选择|帮我(?:选|决定|定)|替我(?:选|决定)|请你(?:选|拍板)|拍板|二选|更看重|取舍|权衡|两种(?:方案|做法|路线)|(?:两个|几种)方案|只能.{0,20}(?:选|一个|一种|一条)|不能同时|还没决定|尚未决定|拿不准|更优先|优先(?:考虑|保证)|选A|方案A|方案一)/iu;
const MAX_PROMPT_CHARS = 4200;
const MODEL_TIMEOUT_MS = 5000;
const MODEL_TEST_TIMEOUT_MS = 10_000;
// 推理模型（M3.1、gpt-6-luna、DeepSeek 全系）的思考 token 和正文共用同一份 maxTokens。
// 早先给连通测试只留 16、正文一个字都挤不出来，报的是「模型已返回但没有正文」，
// 看上去像解析失败，其实是配额被思考吃光。这里给足正文额度。
// 不要再传 reasoningEffort：不同模型档位不一样，硬塞一个低档会被宿主直接拒
// （APP_MODEL_UNSUPPORTED_REASONING），实测 MiniMax-M3.1 就吃这一套。
const ASK_MAX_TOKENS = 400;
const TEST_MAX_TOKENS = 512;
let requestSequence = 0;

// 模型商（provider）名目。同一个模型名可能挂在好几家名下：DeepSeek 的 flash、
// 官方 API 和各家转发的同名模型，光看模型名挑不出是哪家的，选下去才发现走错了通道。
// 这里只给常见通道一个可读名；没收录的照 provider 原值显示——
// 自建通道的名字常是中文或自取的，替它猜一个反而认不出。
const PROVIDER_CHANNELS = {
  agnes: ["Agnes", ""],
  anthropic: ["Anthropic", ""],
  baichuan: ["百川", ""],
  "baidu-cloud": ["百度智能云", ""],
  dashscope: ["阿里通义", "官方接口"],
  "dashscope-coding": ["阿里通义", "Coding 套餐"],
  "dashscope-token-plan": ["阿里通义", "Token 计划"],
  deepseek: ["DeepSeek", ""],
  fireworks: ["Fireworks", ""],
  gemini: ["Google Gemini", ""],
  groq: ["Groq", ""],
  hunyuan: ["腾讯混元", ""],
  infini: ["无限智能", ""],
  "kimi-coding": ["Moonshot Kimi", "Coding 套餐"],
  mimo: ["小米 MiMo", "官方接口"],
  "mimo-token-plan": ["小米 MiMo", "Token 计划"],
  minimax: ["MiniMax", "官方接口"],
  "minimax-token-plan": ["MiniMax", "Token 计划"],
  "minimax-voice": ["MiniMax", "语音"],
  mistral: ["Mistral", ""],
  modelscope: ["魔搭社区", ""],
  moonshot: ["Moonshot", ""],
  ollama: ["Ollama", "本机"],
  openai: ["OpenAI", "官方接口"],
  "openai-codex": ["OpenAI", "Codex 通道"],
  "openai-codex-oauth": ["OpenAI", "Codex 通道"],
  "opencode-go": ["OpenCode Go", ""],
  openrouter: ["OpenRouter", ""],
  perplexity: ["Perplexity", ""],
  siliconflow: ["硅基流动", ""],
  stepfun: ["阶跃星辰", ""],
  together: ["Together", ""],
  volcengine: ["火山方舟", "官方接口"],
  "volcengine-coding": ["火山方舟", "Coding 套餐"],
  xai: ["xAI", ""],
  zhipu: ["智谱 GLM", "官方接口"],
  "zhipu-coding": ["智谱 GLM", "Coding 套餐"],
};

// 模型商 + 通道名。厂商名用来分组，通道名用来在同一厂商内部区分是哪条线。
export function providerChannelInfo(provider) {
  const id = String(provider ?? "").trim();
  const hit = PROVIDER_CHANNELS[id];
  if (hit) return { family: hit[0], channel: hit[1], provider: id };
  return { family: id || "其他", channel: "", provider: id };
}

export function normalizeModelRef(value) {
  if (!value || typeof value !== "object") return null;
  const provider = String(value.provider ?? value.providerId ?? "").trim();
  const model = String(value.model ?? value.modelId ?? value.id ?? "").trim();
  return provider && model ? { provider, model } : null;
}

function entryRef(row) {
  const provider = row?.provider ?? row?.providerId;
  const model = row?.model ?? row?.modelId ?? row?.id;
  return provider && model ? { provider: String(provider), model: String(model) } : null;
}

export function chatModelOptions(catalog) {
  const rows = Array.isArray(catalog) ? catalog : (catalog?.models ?? []);
  const options = [];
  for (const row of rows) {
    const ref = entryRef(row);
    if (!ref || NON_CHAT_RE.test(ref.model)) continue;
    const channel = providerChannelInfo(ref.provider);
    options.push({
      ...ref,
      key: `${ref.provider}/${ref.model}`,
      name: String(row?.name ?? "").trim() || ref.model,
      isCurrent: Boolean(row?.isCurrent || row?.current || row?.isDefault || row?.default),
      providerLabel: channel.family,
      providerChannel: channel.channel,
    });
  }
  return [...options.filter((row) => row.isCurrent), ...options.filter((row) => !row.isCurrent)];
}

export function resolveAskModel(catalog, configuredRef = null) {
  const options = chatModelOptions(catalog);
  const wanted = normalizeModelRef(configuredRef);
  if (wanted) {
    const selected = options.find((row) => row.provider === wanted.provider && row.model === wanted.model);
    if (selected) return { provider: selected.provider, model: selected.model, source: "selected" };
  }
  const current = options.find((row) => row.isCurrent);
  return current ? { provider: current.provider, model: current.model, source: "current" } : null;
}

export function hasDecisionCue(prompt) {
  return typeof prompt === "string" && DECISION_CUE_RE.test(prompt);
}

function budgetPrompt(prompt) {
  const text = String(prompt ?? "").trim();
  if (text.length <= MAX_PROMPT_CHARS) return text;
  return `${text.slice(0, 3000)}\n[中间内容略]\n${text.slice(-1000)}`;
}

// diagnostics 只记事件类型和字节数，不记内容：既够判断「格式没认出来」还是「模型真没吐字」，
// 又不会把用户的聊天内容写进日志。Ask 判断、速览、连通测试共用这一份解析。
export async function readModelText(response, diagnostics = null) {
  const raw = await response.text();
  return parseModelRaw(raw, diagnostics);
}

/** 把已读到的流式原文解析成正文。整读与边读边等共用这一份，口径不会分叉。 */
export function parseModelRaw(raw, diagnostics = null) {
  const types = [];
  let text = "";
  let finalText = "";
  let stopReason = null;
  // usage.reasoning 一直在报，只是没人看。空正文时它能直接回答“是不是思考吃光了预算”，
  // 省得靠对时间戳猜；没给就不带这个字段，不影响既有调用方。
  let reasoning = null;
  for (const line of String(raw ?? "").split(/\r?\n/)) {
    if (!line.trim()) continue;
    let event;
    try { event = JSON.parse(line); } catch { types.push("unparsable"); continue; }
    if (typeof event?.type === "string") types.push(event.type);
    if (event?.type === "done") {
      stopReason = event.stopReason ?? null;
      if (Number.isFinite(event.usage?.reasoning)) reasoning = event.usage.reasoning;
    }
    if (event.type === "text-delta" && typeof event.delta === "string") text += event.delta;
    if (event.type === "error") {
      const error = new Error(event.message || event.code || "模型调用失败");
      error.code = event.code || "MODEL_ERROR";
      throw error;
    }
    if (event.type === "done" && Array.isArray(event.assistant?.content)) {
      finalText = event.assistant.content
        .filter((part) => part?.type === "text" && typeof part.text === "string")
        .map((part) => part.text)
        .join("");
    }
  }
  const value = (text || finalText).trim();
  diagnostics?.({ event: "model.stream", types, rawChars: raw.length, deltaChars: text.length, finalChars: finalText.length, stopReason, ok: Boolean(value), ...(reasoning === null ? {} : { reasoning }) });
  return value;
}

/**
 * 边读边等：只要还有新内容进来就一直等，安静太久才放弃。
 *
 * 为什么要有这一条：慢模型（比如每秒五十来个 token、还要先思考一段的）出一份长输出
 * 天然要一两分钟，按总时长掐等于「慢就等于失败」。用户装的是哪条通道不该决定功能能不能用。
 * 所以判据换成「还在吐字没有」：idleTimeoutMs 是两段内容之间允许的最长安静，
 * totalTimeoutMs 只做最后一道防挂死的闸，正常不该碰到。
 */
export function readModelTextIdle(response, { idleTimeoutMs = 0, totalTimeoutMs = 0, diagnostics = null } = {}) {
  const body = response?.body;
  const canStream = body && typeof body.getReader === "function";
  if (!canStream || (!idleTimeoutMs && !totalTimeoutMs)) {
    // 宿主没给可读流时退回整读。总闸还得看着：不然这边一等就没底。
    if (!totalTimeoutMs) return readModelText(response, diagnostics);
    return Promise.race([
      readModelText(response, diagnostics),
      new Promise((_, reject) => {
        const timer = setTimeout(() => {
          const error = new Error("这次等太久了，先停一下。");
          error.code = "MODEL_TIMEOUT";
          reject(error);
        }, totalTimeoutMs);
        timer.unref?.();
      }),
    ]);
  }
  return new Promise((resolve, reject) => {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let raw = "";
    let idleTimer = null;
    let totalTimer = null;
    let settled = false;
    const clearTimers = () => {
      if (idleTimer) clearTimeout(idleTimer);
      if (totalTimer) clearTimeout(totalTimer);
      idleTimer = null;
      totalTimer = null;
    };
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimers();
      try { reader.cancel(); } catch { /* 已经关了 */ }
      fn(value);
    };
    const armIdle = () => {
      if (!idleTimeoutMs) return;
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        const error = new Error("模型很久没有输出新内容了。");
        error.code = "MODEL_IDLE_TIMEOUT";
        finish(reject, error);
      }, idleTimeoutMs);
      idleTimer.unref?.();
    };
    if (totalTimeoutMs) {
      totalTimer = setTimeout(() => {
        const error = new Error("这次等太久了，先停一下。");
        error.code = "MODEL_TIMEOUT";
        finish(reject, error);
      }, totalTimeoutMs);
      totalTimer.unref?.();
    }
    const pump = async () => {
      try {
        armIdle();
        for (;;) {
          const { done, value } = await reader.read();
          if (settled) return;
          if (done) break;
          if (value) raw += decoder.decode(value, { stream: true });
          armIdle();
        }
        raw += decoder.decode();
        finish(resolve, parseModelRaw(raw, diagnostics));
      } catch (error) {
        finish(reject, error);
      }
    };
    void pump();
  });
}

export function parseAskReview(text) {
  const source = String(text ?? "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = source.indexOf("{");
  const end = source.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const value = JSON.parse(source.slice(start, end + 1));
    if (typeof value?.mustAsk !== "boolean") return null;
    return {
      mustAsk: value.mustAsk,
      reason: typeof value.reason === "string" ? value.reason.trim().slice(0, 240) : "",
    };
  } catch {
    return null;
  }
}

async function requestModelText(sdk, chosen, { systemPrompt, userText, maxTokens, timeoutMs, diagnostics = null }) {
  const requestId = `zhiyi_ask_${Date.now().toString(36)}_${(++requestSequence).toString(36)}`;
  let timer;
  let timedOut = false;
  try {
    return await Promise.race([
      sdk.models.stream({
        requestId,
        provider: chosen.provider,
        model: chosen.model,
        systemPrompt,
        messages: [{ role: "user", content: userText }],
        temperature: 0,
        maxTokens,
      }).then((response) => readModelText(response, diagnostics)),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          timedOut = true;
          const error = new Error("模型连接超时");
          error.code = "MODEL_TIMEOUT";
          reject(error);
        }, timeoutMs);
        timer.unref?.();
      }),
    ]);
  } catch (error) {
    if (timedOut) {
      try { await sdk.models.cancel(requestId); } catch {}
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export async function reviewAskNeed(sdk, prompt, configuredRef = null, diagnostics = null) {
  if (!hasDecisionCue(prompt)) return null;
  try {
    const catalog = await sdk.models.list();
    const chosen = resolveAskModel(catalog, configuredRef);
    if (!chosen) return null;
    const response = await requestModelText(sdk, chosen, {
      systemPrompt: "你是关键决策预检器。只判断用户这轮输入里，是否存在继续任务前必须由用户本人选择、且不同选择会实质改变行动、风险、成本或结果的分岔。用户只是问你建议、让你分析、询问事实，或只是有可逆低风险细节时，mustAsk 为 false。事实可查证时不要要求用户拍板。只有缺少用户偏好会令方案方向实质不同、且不存在稳妥默认值时才为 true。只输出 JSON：{\"mustAsk\": boolean, \"reason\": string}。不要输出选项，不执行任何任务。",
      userText: budgetPrompt(prompt),
      maxTokens: ASK_MAX_TOKENS,
      timeoutMs: MODEL_TIMEOUT_MS,
      diagnostics,
    });
    const result = parseAskReview(response);
    diagnostics?.({ event: "ask-model.review", provider: chosen.provider, model: chosen.model, mustAsk: result?.mustAsk ?? null });
    return result;
  } catch (error) {
    diagnostics?.({ event: "ask-model.failed", code: error?.code ?? null, error: error?.message ?? String(error) });
    return null;
  }
}

export async function testAskModelConnection(sdk, modelRef = null, diagnostics = null) {
  const catalog = await sdk.models.list();
  const chosen = resolveAskModel(catalog, modelRef);
  if (!chosen) {
    const error = new Error("Hana 模型目录里没有可用的文本模型。");
    error.code = "MODEL_NOT_FOUND";
    throw error;
  }
  const text = await requestModelText(sdk, chosen, {
    systemPrompt: "这是连通测试。只回复 OK。",
    userText: "请回复 OK。",
    maxTokens: TEST_MAX_TOKENS,
    timeoutMs: MODEL_TEST_TIMEOUT_MS,
    diagnostics,
  });
  if (!text) {
    const error = new Error("模型已返回，但没有可用正文。");
    error.code = "MODEL_EMPTY";
    throw error;
  }
  const model = chatModelOptions(catalog).find((row) => row.provider === chosen.provider && row.model === chosen.model);
  return { provider: chosen.provider, model: chosen.model, name: model?.name || chosen.model };
}

// Hana 允许服务商名字带空格和中文（例如“long cat”），但宿主给 App 的模型接口只收
// 1-128 个 ASCII 标识符字符：名字里只要带空格，整条请求在发出去之前就被打回，报的是
// APP_MODEL_INVALID_REQUEST。各档测试原来一律显成“连接失败”，会把人引去查密钥和权限，
// 实际要改的是 Hana 里那家服务商的名字。
export function isProviderIdRejected(error) {
  return error?.code === "APP_MODEL_INVALID_REQUEST"
    && String(error?.message || "").includes("provider must be 1-128 ASCII identifier characters");
}

export function providerIdRejectedMessage(provider = "") {
  const who = String(provider || "").trim();
  const subject = who ? `“${who}”这个名字` : "这个服务商名字";
  return `Hana 的 App 模型接口不接受${subject}当通道标识（含空格或中文），请求在发出前就被打回了。去 Hana 设置 → 模型，把这家服务商改成纯英文名字（例如 longcat）再测；知意没有更换测试模型，同一家的普通聊天不受这个限制。`;
}
