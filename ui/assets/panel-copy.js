// 输入框面板里的复制工具。
// 宿主不放行面板挂载位的 clipboard.writeText（会报 "not allowed in input-panel slots"），
// 所以走页面原生复制：临时只读 textarea + execCommand('copy')，点击手势里同步跑。
// 实在不行再交回调用方，让它提示用户选中正文按 Ctrl+C。

export function copyTextInPage(text, doc = document) {
  const value = String(text ?? "");
  if (!value) return false;
  let area = null;
  try {
    area = doc.createElement("textarea");
    area.value = value;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.left = "-9999px";
    area.style.top = "0";
    area.style.opacity = "0";
    doc.body.appendChild(area);
    const active = doc.activeElement;
    if (typeof area.focus === "function") area.focus({ preventScroll: true });
    if (typeof area.select === "function") area.select();
    if (typeof area.setSelectionRange === "function") area.setSelectionRange(0, value.length);
    const ok = typeof doc.execCommand === "function" && doc.execCommand("copy") === true;
    area.remove();
    area = null;
    if (active && typeof active.focus === "function") {
      try { active.focus({ preventScroll: true }); } catch {}
    }
    return ok;
  } catch {
    try { area?.remove(); } catch {}
    return false;
  }
}

export function selectNodeContents(node, doc = document) {
  try {
    const selection = doc.defaultView?.getSelection?.();
    if (!selection || !node) return false;
    const range = doc.createRange();
    range.selectNodeContents(node);
    selection.removeAllRanges();
    selection.addRange(range);
    return true;
  } catch {
    return false;
  }
}
