// lib/download-jump.js — 下载签点击跳转的纯逻辑（不碰 RPC、不碰文件）。
//
// 多个下载同时完成时，点「下好咯」只跳一个窗口：挑最近完成（updatedAt 最大）的那个。
// 页面类型（Code 页 / 普通聊天页）由后端尽力带上，认不出时交给渲染层按 store 里的会话判断。

/** 从快照里挑一个最该跳去的已完成下载；没有返回 null。 */
export function pickDownloadJumpTarget(snapshots) {
  const list = Array.isArray(snapshots) ? snapshots.filter(Boolean) : [];
  let best = null;
  for (const snapshot of list) {
    if (snapshot.status !== "done") continue;
    const path = String(snapshot.sessionPath || "").trim();
    if (!path) continue;
    const at = Number(snapshot.updatedAt) || 0;
    if (!best || at > best.at) {
      best = {
        at,
        sessionPath: path,
        title: String(snapshot.title || "下载").slice(0, 80),
      };
    }
  }
  return best ? { sessionPath: best.sessionPath, title: best.title } : null;
}

/** session:get 返回行 → 目标页面。只认 Code 页，其余都回聊天页。 */
export function pageForSessionRow(row) {
  const value = row && typeof row === "object" ? row : {};
  const ns = String(value.namespace || value.kind || "").toLowerCase();
  if (ns === "code") return "page-code";
  return "page-chat";
}

export function describeJumpState(state) {
  const s = state && typeof state === "object" ? state : {};
  if (s.ok && s.mode === "tigexing") return "已就绪：借提个醒的跳转通道";
  if (s.ok) return "已就绪";
  if (s.bundlesReady) return "还差知意这一步，重新打开知意会自动补上";
  if (s.unsupported) return "这版 Hana 认不出跳转补丁的位置，暂时装不了";
  return "还没装";
}
