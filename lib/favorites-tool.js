// 聊天区选中文字右键「收藏」的核心逻辑。
// 宿主经 ui-actions 调进来时把选区放在 args.context.selectionText（权限 app/session.read-selection）。
// 不往聊天里写任何消息，只落收藏库并尽力在输入栏状态位亮一下提示。

export const FAVORITE_TOOL_NAME = "jiegehua.zhiyi_favorite_reply";

export function createFavoriteSelectionHandler({ store, showHint = null, afterSave = null }) {
  return async function handleFavoriteSelection(args) {
    const context = args?.context || {};
    const raw = context.selectionText;
    if (typeof raw !== "string" || !raw.trim()) {
      return {
        isError: true,
        content: [{ type: "text", text: "没读到选中的文字。先在聊天里选中一段话，再右键点「收藏」。" }],
      };
    }
    try {
      const result = await store.add({
        text: raw,
        group: "",
        source: {
          sessionId: String(context.sessionId || ""),
          sessionPath: String(context.sessionPath || ""),
          agentId: String(context.agentId || ""),
        },
      });
      const preview = result.item.text.replace(/\s+/g, " ").trim().slice(0, 40);
      let message = result.duplicated ? `这句已经在「未分类」里啦` : `已收藏 · 未分类`;
      if (typeof afterSave === "function") {
        try {
          const extra = await afterSave({ result, context, preview });
          if (extra?.hintText) message = extra.hintText;
          if (extra?.sessionId) context.sessionId = extra.sessionId;
        } catch {}
      }
      if (typeof showHint === "function") {
        try { await showHint({ sessionId: context.sessionId, text: message, preview }); } catch {}
      }
      return {
        content: [{ type: "text", text: `${message}：${preview}` }],
        details: { favorite: { id: result.item.id, group: result.item.group, duplicated: result.duplicated } },
      };
    } catch (error) {
      return {
        isError: true,
        content: [{ type: "text", text: error?.message || "这次没存上，再点一次试试。" }],
      };
    }
  };
}
