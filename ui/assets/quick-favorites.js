// 快捷面板 → 小工具 → 收藏：
// 平时按分类翻看、复制、改分类；右键刚收了一条时，顶部出现「放进哪个分类」横条，点胶囊即归类。
// 全部文字走 textContent，聊天里带来的符号标签不会被当成 HTML 执行。
import { copyTextInPage, selectNodeContents } from "./panel-copy.js";

export function initQuickFavorites({ hana, onLayout = () => {} } = {}) {
  const doc = document;
  const byId = (id) => doc.getElementById(`fav-${id}`);
  const view = byId("view");
  if (!view) return { show() {}, hide() {}, isReady: () => true, async refresh() {}, async showPending() {} };

  const banner = byId("pick-banner");
  const previewEl = byId("pick-preview");
  const pickGroupsEl = byId("pick-groups");
  const pickForm = byId("pick-form");
  const pickInput = byId("pick-input");
  const searchInput = byId("search");
  const filterTabsEl = byId("filter-tabs");
  const statusEl = byId("status");
  const listEl = byId("list");
  const emptyEl = byId("empty");
  const refreshBtn = byId("refresh");

  let visible = false;
  let loading = false;
  let ready = false;
  let busy = false;
  let groups = [];
  let items = [];
  let pending = null;
  let filterGroup = null; // null = 全部，"" = 未分类，其余 = 分类名
  let query = "";
  let editingId = "";
  let editingTextId = "";
  let editingNoteId = "";
  let statusTimer = null;
  const confirmDeleteIds = new Map();

  async function api(path, method = "GET", body = null) {
    const response = await hana.api.fetch(path, {
      method,
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload?.ok !== true) throw new Error(payload?.error || "这次没弄成，再试一下。");
    return payload;
  }

  function notifyLayout() {
    try { onLayout(); } catch {}
  }

  function setStatus(text, tone = "") {
    if (statusTimer) clearTimeout(statusTimer);
    statusEl.textContent = text || "";
    statusEl.dataset.tone = tone;
    if (text) {
      statusTimer = setTimeout(() => {
        statusEl.textContent = "";
      }, 3200);
    }
    notifyLayout();
  }

  function btn(label, run, className = "fav-mini") {
    const node = doc.createElement("button");
    node.type = "button";
    node.className = className;
    node.textContent = label;
    node.disabled = busy;
    node.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      void run();
    });
    return node;
  }

  function findItem(id) {
    return items.find((row) => row.id === id) || null;
  }

  async function loadData() {
    if (loading) return;
    loading = true;
    try {
      const data = await api("/favorites");
      groups = Array.isArray(data.groups) ? data.groups : [];
      items = Array.isArray(data.items) ? data.items : [];
      pending = data.pending && findItem(data.pending.itemId) ? data.pending : null;
    } catch (error) {
      setStatus(error?.message || "收藏读不出来，点刷新再试。", "warn");
    } finally {
      loading = false;
    }
  }

  function renderPickBanner() {
    banner.hidden = !pending;
    if (!pending) return;
    const item = findItem(pending.itemId);
    previewEl.textContent = pending.preview || (item ? item.text.replace(/\s+/g, " ").slice(0, 90) : "");
    pickGroupsEl.textContent = "";
    const realGroups = groups.filter(Boolean);
    if (!realGroups.length) {
      const tip = doc.createElement("span");
      tip.className = "notes-note";
      tip.textContent = "还没有分类，在下面写一个就有啦。";
      pickGroupsEl.appendChild(tip);
    }
    for (const name of realGroups) {
      pickGroupsEl.appendChild(btn(name, () => assignPending(name), "fav-chip"));
    }
  }

  function renderFilterTabs() {
    filterTabsEl.textContent = "";
    const tabs = [
      { label: `全部 ${items.length}`, value: null },
      { label: `未分类 ${items.filter((i) => !i.group).length}`, value: "" },
      ...groups.filter(Boolean).map((name) => ({ label: `${name} ${items.filter((i) => i.group === name).length}`, value: name })),
    ];
    for (const tab of tabs) {
      const node = doc.createElement("button");
      node.type = "button";
      node.className = "notes-tab";
      const active = filterGroup === tab.value;
      node.classList.toggle("active", active);
      node.setAttribute("aria-pressed", String(active));
      node.textContent = tab.label;
      node.addEventListener("click", () => {
        filterGroup = tab.value;
        render();
        notifyLayout();
      });
      filterTabsEl.appendChild(node);
    }
  }

  function renderGroupEditor(item) {
    const wrap = doc.createElement("div");
    wrap.className = "fav-pick-groups";
    const options = ["", ...groups.filter(Boolean)];
    for (const name of options) {
      const chip = btn(name || "未分类", () => assignItemGroup(item, name), "fav-chip");
      if (item.group === name) chip.disabled = true;
      wrap.appendChild(chip);
    }
    return wrap;
  }

  function formatWhen(ts) {
    const ms = Number(ts);
    if (!Number.isFinite(ms) || ms <= 0) return "";
    const d = new Date(ms);
    const pad = (n) => String(n).padStart(2, "0");
    const day = d.getFullYear() === new Date().getFullYear()
      ? `${d.getMonth() + 1}月${d.getDate()}日`
      : `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
    return `${day} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function focusEditor(itemId, selector) {
    const area = listEl.querySelector(`.fav-item[data-id="${itemId}"] ${selector}`);
    if (area) { try { area.focus({ preventScroll: true }); } catch {} }
  }

  function renderNoteEditor(item) {
    const form = doc.createElement("form");
    form.className = "fav-text-form fav-note-form";
    const area = doc.createElement("textarea");
    area.className = "notes-edit-text fav-text-area fav-note-area";
    area.rows = 2;
    area.value = item.note || "";
    area.spellcheck = false;
    area.maxLength = 2000;
    area.placeholder = "写点当时为什么收下这句；留空保存就是清掉批注";
    area.setAttribute("aria-label", "批注");
    area.title = "Ctrl+Enter 保存，Esc 取消";
    area.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        editingNoteId = "";
        render();
        notifyLayout();
        return;
      }
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        void saveItemNote(item, area.value);
      }
    });
    const row = doc.createElement("div");
    row.className = "fav-text-form-actions";
    const save = doc.createElement("button");
    save.type = "submit";
    save.className = "notes-btn notes-btn-primary";
    save.textContent = "保存批注";
    const cancel = doc.createElement("button");
    cancel.type = "button";
    cancel.className = "notes-btn";
    cancel.textContent = "取消";
    cancel.addEventListener("click", () => { editingNoteId = ""; render(); notifyLayout(); });
    row.append(save, cancel);
    form.append(area, row);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      void saveItemNote(item, area.value);
    });
    return form;
  }

  async function saveItemNote(item, value) {
    if (busy) return;
    const note = String(value ?? "").trim();
    if (note === (item.note || "")) { editingNoteId = ""; render(); notifyLayout(); return; }
    busy = true;
    try {
      await api("/favorites/update", "POST", { id: item.id, revision: item.revision, note });
      editingNoteId = "";
      busy = false;
      await reloadAndRender();
      setStatus(note ? "批注存好了。" : "批注清掉了。", "ok");
    } catch (error) {
      busy = false;
      // 存失败不动输入框，刚打的字留在原地重试。
      setStatus(error?.message || "批注没存上，再试一下。", "warn");
    }
  }

  function renderTextEditor(item) {
    const form = doc.createElement("form");
    form.className = "fav-text-form";
    const area = doc.createElement("textarea");
    area.className = "notes-edit-text fav-text-area";
    area.rows = 4;
    area.value = item.text;
    area.spellcheck = false;
    area.maxLength = 20000;
    area.setAttribute("aria-label", "收藏正文");
    area.title = "Ctrl+Enter 保存，Esc 取消";
    area.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        editingTextId = "";
        render();
        notifyLayout();
        return;
      }
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        void saveItemText(item, area.value);
      }
    });
    const row = doc.createElement("div");
    row.className = "fav-text-form-actions";
    const save = doc.createElement("button");
    save.type = "submit";
    save.className = "notes-btn notes-btn-primary";
    save.textContent = "保存修改";
    const cancel = doc.createElement("button");
    cancel.type = "button";
    cancel.className = "notes-btn";
    cancel.textContent = "取消";
    cancel.addEventListener("click", () => { editingTextId = ""; render(); notifyLayout(); });
    row.append(save, cancel);
    form.append(area, row);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      void saveItemText(item, area.value);
    });
    return form;
  }

  async function saveItemText(item, value) {
    if (busy) return;
    const text = String(value ?? "");
    if (!text.trim()) { setStatus("内容不能为空。", "warn"); return; }
    if (text === item.text) { editingTextId = ""; render(); notifyLayout(); return; }
    busy = true;
    try {
      await api("/favorites/update", "POST", { id: item.id, revision: item.revision, text });
      editingTextId = "";
      busy = false;
      await reloadAndRender();
      setStatus("改好了。", "ok");
    } catch (error) {
      busy = false;
      // 改失败不动输入框，把刚打的字留在原地重试。
      setStatus(error?.message || "没改成，再试一下。", "warn");
    }
  }

  function renderList() {
    listEl.textContent = "";
    const q = query.trim().toLowerCase();
    const filtered = items.filter((item) => {
      if (filterGroup !== null && item.group !== filterGroup) return false;
      if (q && !item.text.toLowerCase().includes(q)) return false;
      return true;
    });
    const shown = filtered.slice(0, 40);
    emptyEl.hidden = filtered.length > 0;
    if (!filtered.length && items.length) emptyEl.textContent = "没有匹配这句的收藏，换个词试试。";
    else emptyEl.textContent = "还没有收藏。在聊天里选中句子右键「收藏」就会收进来。";

    for (const item of shown) {
      const li = doc.createElement("li");
      li.className = "fav-item";
      li.dataset.id = item.id;
      const text = doc.createElement("div");
      text.className = "fav-item-text";
      text.textContent = item.text;
      li.appendChild(text);

      if (item.note) {
        const note = doc.createElement("div");
        note.className = "fav-item-note";
        const label = doc.createElement("span");
        label.className = "fav-note-label";
        label.textContent = "批注";
        const body = doc.createElement("span");
        body.className = "fav-note-body";
        body.textContent = item.note;
        note.append(label, body);
        li.appendChild(note);
      }

      const meta = doc.createElement("div");
      meta.className = "fav-item-meta";
      const when = formatWhen(item.createdAt);
      const from = item.sessionTitle ? `收自「${item.sessionTitle}」` : "收自的对话没查到名字";
      meta.textContent = [when, from].filter(Boolean).join(" · ");
      li.appendChild(meta);

      const row = doc.createElement("div");
      row.className = "fav-item-row";
      const tag = btn(item.group || "未分类", async () => {
        editingId = editingId === item.id ? "" : item.id;
        render();
        notifyLayout();
      }, "fav-group-tag");
      tag.title = "点一下展开分类，直接换标签";
      row.appendChild(tag);

      const actions = doc.createElement("div");
      actions.className = "fav-item-actions";
      actions.appendChild(btn("复制", () => copyItem(item, li)));
      actions.appendChild(btn("编辑", () => {
        // 编辑是刻意动作：点按钮才展开，平时正文只读，手滑刮到也不会动原句。
        editingTextId = editingTextId === item.id ? "" : item.id;
        editingId = "";
        editingNoteId = "";
        render();
        notifyLayout();
        if (editingTextId) focusEditor(item.id, ".fav-text-area");
      }));
      actions.appendChild(btn(item.note ? "改批注" : "加批注", () => {
        editingNoteId = editingNoteId === item.id ? "" : item.id;
        editingId = "";
        editingTextId = "";
        render();
        notifyLayout();
        if (editingNoteId) focusEditor(item.id, ".fav-note-area");
      }));
      actions.appendChild(btn(item.pinned ? "取消置顶" : "置顶", () => togglePin(item)));
      const confirming = confirmDeleteIds.has(item.id);
      const del = btn(confirming ? "再点删除" : "删除", () => removeItem(item), confirming ? "fav-mini is-danger" : "fav-mini");
      actions.appendChild(del);
      row.appendChild(actions);
      li.appendChild(row);

      if (editingId === item.id) li.appendChild(renderGroupEditor(item));
      if (editingTextId === item.id) li.appendChild(renderTextEditor(item));
      if (editingNoteId === item.id) li.appendChild(renderNoteEditor(item));
      listEl.appendChild(li);
    }
  }

  function render() {
    renderPickBanner();
    renderFilterTabs();
    renderList();
  }

  async function reloadAndRender() {
    await loadData();
    ready = true;
    const hint = doc.getElementById("fav-tile-hint");
    if (hint) hint.textContent = items.length ? `收过的 ${items.length} 句，按分类翻` : "收过的句子，按分类翻";
    if (visible) render();
    notifyLayout();
  }

  async function clearPendingRemote() {
    try { await api("/favorites/pending-pick/clear", "POST", {}); } catch {}
  }

  async function assignPending(group) {
    if (!pending || busy) return;
    const target = findItem(pending.itemId);
    const groupName = String(group || "").trim();
    if (!target) {
      pending = null;
      await clearPendingRemote();
      render();
      notifyLayout();
      return;
    }
    if (!groupName && !target.group) {
      pending = null;
      await clearPendingRemote();
      render();
      notifyLayout();
      setStatus("这句已经在「未分类」啦。");
      return;
    }
    busy = true;
    try {
      if (target.group !== groupName) {
        await api("/favorites/update", "POST", { id: target.id, revision: target.revision, group: groupName });
      }
      await api("/favorites/pending-pick/clear", "POST", {});
      pending = null;
      pickInput.value = "";
      busy = false;
      await reloadAndRender();
      setStatus(groupName ? `已放进「${groupName}」` : "留在「未分类」", "ok");
    } catch (error) {
      busy = false;
      setStatus(error?.message || "没改成，再点一下。", "warn");
      render();
      notifyLayout();
    }
  }

  async function assignItemGroup(item, groupName) {
    if (busy || item.group === groupName) return;
    busy = true;
    try {
      await api("/favorites/update", "POST", { id: item.id, revision: item.revision, group: groupName });
      editingId = "";
      busy = false;
      await reloadAndRender();
      setStatus(groupName ? `已改到「${groupName}」` : "已放回「未分类」", "ok");
    } catch (error) {
      busy = false;
      setStatus(error?.message || "没改成，再点一下。", "warn");
      render();
      notifyLayout();
    }
  }

  async function copyItem(item, li) {
    // 输入框面板里宿主的 clipboard.writeText 会被拒，先走页面原生复制；不行再试浏览器剪贴板、最后宿主接口。
    if (copyTextInPage(item.text)) {
      setStatus("已复制，去输入框粘贴就行。", "ok");
      return;
    }
    try {
      const nav = doc.defaultView?.navigator;
      if (nav?.clipboard?.writeText) {
        await nav.clipboard.writeText(item.text);
        setStatus("已复制，去输入框粘贴就行。", "ok");
        return;
      }
    } catch {}
    try {
      if (hana.clipboard?.writeText) {
        await hana.clipboard.writeText({ text: item.text });
        setStatus("已复制，去输入框粘贴就行。", "ok");
        return;
      }
    } catch {}
    if (selectNodeContents(li?.querySelector(".fav-item-text"))) {
      setStatus("没复制成，正文已经选中，按 Ctrl+C 复制。", "warn");
    } else {
      setStatus("没复制成，可以点「改字」后全选正文按 Ctrl+C。", "warn");
    }
  }

  async function togglePin(item) {
    if (busy) return;
    busy = true;
    try {
      await api("/favorites/update", "POST", { id: item.id, revision: item.revision, pinned: !item.pinned });
      busy = false;
      await reloadAndRender();
    } catch (error) {
      busy = false;
      setStatus(error?.message || "置顶没改成。", "warn");
      render();
    }
  }

  async function removeItem(item) {
    if (busy) return;
    if (!confirmDeleteIds.has(item.id)) {
      const timer = setTimeout(() => confirmDeleteIds.delete(item.id), 3000);
      confirmDeleteIds.set(item.id, timer);
      render();
      return;
    }
    clearTimeout(confirmDeleteIds.get(item.id));
    confirmDeleteIds.delete(item.id);
    busy = true;
    try {
      await api("/favorites/delete", "POST", { id: item.id, revision: item.revision });
      busy = false;
      if (pending?.itemId === item.id) {
        pending = null;
        await clearPendingRemote();
      }
      await reloadAndRender();
      setStatus("删掉了。", "ok");
    } catch (error) {
      busy = false;
      setStatus(error?.message || "没删掉，再试一次。", "warn");
      render();
      notifyLayout();
    }
  }

  byId("pick-close")?.addEventListener("click", async () => {
    pending = null;
    render();
    notifyLayout();
    await clearPendingRemote();
    setStatus("先留在「未分类」，已经收好啦。");
  });

  pickForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = pickInput.value.trim();
    if (!name) {
      pickInput.focus();
      return;
    }
    void assignPending(name);
  });

  searchInput?.addEventListener("input", () => {
    query = searchInput.value || "";
    renderList();
    notifyLayout();
  });

  refreshBtn?.addEventListener("click", () => void reloadAndRender());

  return {
    show() {
      visible = true;
      return reloadAndRender();
    },
    hide() {
      visible = false;
    },
    isReady() {
      return ready;
    },
    async refresh() {
      await reloadAndRender();
    },
    async showPending() {
      await loadData();
      ready = true;
      if (visible) render();
      notifyLayout();
      // 预览区滚到最上，保证顶部横条看得见。
      try { view.scrollIntoView({ block: "nearest" }); } catch {}
    },
  };
}
