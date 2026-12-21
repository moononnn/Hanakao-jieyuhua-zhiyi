// 知意·茶话会贴表情：给闲聊里的伙伴补一份「emoji 编码 ↔ 茶话会表情图」的说明。
// 只有开了右键回应（reactionMenuMode !== 'off'）才注入；关掉就不再往模型请求里加。
export const REACTION_GUIDANCE_MARK = "（知意·茶话会贴表情）";

// 宿主闲聊页会挂在工具表里的那一套工具（见 Hana 1.6.x 的 casual 命名空间）。
// 只要有其中任意一枚，就说明这条请求来自闲聊页；不只认 chat_react 一个名字。
const CASUAL_TOOL_NAMES = new Set([
  "chat_say", "chat_react", "chat_alarm", "chat_preference", "chat_sticker", "chat_card_library", "chat_surroundings",
]);

export function buildReactionGuidance(reactionTheme, options = {}) {
  const themeName = reactionTheme === "oc" ? "小圆子" : "茶杯";
  const canReact = options.canReact !== false;
  const reactHint = canReact
    ? "要贴表情时用 chat_react，从上面这套 emoji 里挑一个；别用表外的 emoji，可能显示不成这套图。"
    : "这次没有 chat_react 工具，不用主动贴；这套表只帮你认别人贴过来的图。";
  return (
    REACTION_GUIDANCE_MARK + "\n" +
    "对方贴在你消息上的回应，和你用 chat_react 给对方贴的表情，底层是一组 emoji 编码，界面上会显示成茶话会的图。当前情绪图是「" + themeName + "」那套。\n" +
    "投喂：☕咖啡 🍵茶 🍭棒棒糖 🧋奶茶 🍪饼干 🍰蛋糕 🍓草莓 🍫巧克力\n" +
    "情绪：😄开心 🥰喜欢 🤩星星眼 🥹感动 🤤馋 🫂贴贴 😳害羞 😎得意 🤭偷笑 🙄翻白眼 😗撇嘴 😶无语 🤯裂开 😤气鼓鼓 😅冒汗 😨害怕 😬心虚 🤔疑惑\n" +
    "看到「（对方给你那句「…」贴了 ☕/🥹）」这种提示时，按上表把它理解成对方贴的投喂或情绪图，照常回应即可。" + reactHint + "正文里不用解释这些编码。"
  );
}

function toolNameMatches(name) {
  return CASUAL_TOOL_NAMES.has(name);
}

// 在请求体里找工具定义：兼容 {name}、{function:{name}}、{tool:{name}} 以及嵌套对象/数组。
export function payloadHasCasualTools(node, depth = 0) {
  return payloadHasToolNamed(node, toolNameMatches, depth);
}

function payloadHasToolNamed(node, match, depth) {
  if (!node || depth > 8) return false;
  if (Array.isArray(node)) {
    for (const item of node) if (payloadHasToolNamed(item, match, depth + 1)) return true;
    return false;
  }
  if (typeof node !== "object") return false;
  const candidates = [node.name, node.function?.name, node.tool?.name, node.type === "function" ? node.function?.name : null];
  for (const c of candidates) if (typeof c === "string" && match(c)) return true;
  for (const key of ["tools", "functions", "availableTools", "request", "payload", "body"]) {
    if (key in node && payloadHasToolNamed(node[key], match, depth + 1)) return true;
  }
  return false;
}

function appendTextToContent(content, guidance, separator) {
  if (typeof content === "string") return content + separator + guidance;
  if (Array.isArray(content)) {
    const has = content.some((b) => b && typeof b === "object" && typeof b.text === "string" && b.text.includes(REACTION_GUIDANCE_MARK));
    if (has) return content;
    return [...content, { type: "text", text: guidance }];
  }
  if (content == null) return guidance;
  return content;
}

function hasMarkerInRequest(req) {
  if (typeof req.system === "string" && req.system.includes(REACTION_GUIDANCE_MARK)) return true;
  if (Array.isArray(req.system) && req.system.some((b) => b && typeof b.text === "string" && b.text.includes(REACTION_GUIDANCE_MARK))) return true;
  if (typeof req.instructions === "string" && req.instructions.includes(REACTION_GUIDANCE_MARK)) return true;
  if (Array.isArray(req.messages)) {
    for (const m of req.messages) {
      if (!m) continue;
      if (typeof m.content === "string" && m.content.includes(REACTION_GUIDANCE_MARK)) return true;
      if (Array.isArray(m.content) && m.content.some((b) => b && typeof b.text === "string" && b.text.includes(REACTION_GUIDANCE_MARK))) return true;
    }
  }
  return false;
}

// 宿主校验 provider/before-request 时会拒绝改动 system、tools 和到最后一条 assistant 为止的前缀，
// 所以只把说明挂到当前最后一条可改动的消息上：
// - 最后是用户消息：直接接在它的内容后面；
// - 最后是工具结果：接在工具结果内容后面，不能另补一条 user 消息（否则模型会以为对方又开口了，工具循环停不下来）；
// - 最后是 assistant：这通常是续写/重试，不动，避免凭空多催出一轮回复。
function injectIntoRequest(req, guidance) {
  if (hasMarkerInRequest(req)) return req;
  if (!Array.isArray(req.messages) || req.messages.length === 0) return req;
  const msgs = req.messages;
  const last = msgs[msgs.length - 1];
  if (!last || (last.role !== "user" && last.role !== "tool")) return req;
  const next = msgs.slice();
  next[next.length - 1] = { ...last, content: appendTextToContent(last.content, guidance, "\n\n") };
  return { ...req, messages: next };
}

// 递归找到带 messages / system / instructions 的请求体并注入；其它结构原样保留。
function walkAndInject(node, guidance, depth = 0) {
  if (!node || typeof node !== "object" || depth > 8) return node;
  if (Array.isArray(node)) {
    let changed = false;
    const out = node.map((item) => {
      const next = walkAndInject(item, guidance, depth + 1);
      if (next !== item) changed = true;
      return next;
    });
    return changed ? out : node;
  }
  const looksLikeRequest =
    Array.isArray(node.messages) ||
    typeof node.system === "string" ||
    Array.isArray(node.system) ||
    typeof node.instructions === "string";
  if (looksLikeRequest && !hasMarkerInRequest(node)) {
    // 只有当这个对象自己像模型请求，且没有更深的 request 包装时才注入
    const keys = Object.keys(node);
    const nested = ["request", "payload", "body"].some((k) => node[k] && typeof node[k] === "object");
    if (!nested || Array.isArray(node.messages) || typeof node.system === "string" || Array.isArray(node.system) || typeof node.instructions === "string") {
      return injectIntoRequest(node, guidance);
    }
  }
  let changed = false;
  const out = {};
  for (const [k, v] of Object.entries(node)) {
    const next = walkAndInject(v, guidance, depth + 1);
    if (next !== v) changed = true;
    out[k] = next;
  }
  return changed ? out : node;
}

export function injectCasualReactionGuidance(payload, reactionTheme) {
  if (!payload || typeof payload !== "object") return payload;
  if (!payloadHasCasualTools(payload)) return payload;
  const canReact = payloadHasToolNamed(payload, (name) => name === "chat_react", 0);
  return walkAndInject(payload, buildReactionGuidance(reactionTheme, { canReact }));
}
