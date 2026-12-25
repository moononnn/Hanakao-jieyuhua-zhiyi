// 快捷面板 → 小工具 → 收藏：
// 平时按分类翻看、复制、改分类；右键刚收了一条时，顶部出现「放进哪个分类」横条，点胶囊即归类。
// 全部文字走 textContent，聊天里带来的符号标签不会被当成 HTML 执行。
export function initQuickFavorites({ hana, onLayout = () => {} } = {}) {
  const doc = document;
  const byId = (id) => doc.getElementById(`fav-${id}`);
  const view = byId("view");
  if (!view) return { show() {}, hide() {}, async refresh() {}, async showPending() {} };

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
  let busy = false;
  let groups = [];
  let items = [];
  let pending = null;
  let filterGroup = null; // null = 全部，"" = 未分类，其余 = 分类名
  let query = "";
  let editingId = "";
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
      const text = doc.createElement("div");
      text.className = "fav-item-text";
      text.textContent = item.text;
      li.appendChild(text);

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
      actions.appendChild(btn("复制", () => copyItem(item)));
      actions.appendChild(btn(item.pinned ? "取消置顶" : "置顶", () => togglePin(item)));
      const confirming = confirmDeleteIds.has(item.id);
      const del = btn(confirming ? "再点删除" : "删除", () => removeItem(item), confirming ? "fav-mini is-danger" : "fav-mini");
      actions.appendChild(del);
      row.appendChild(actions);
      li.appendChild(row);

      if (editingId === item.id) li.appendChild(renderGroupEditor(item));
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

  async function copyItem(item) {
    try {
      if (!hana.clipboard?.writeText) throw new Error("当前界面不能访问剪贴板。");
      await hana.clipboard.writeText({ text: item.text });
      setStatus("已复制，去输入框粘贴就行。", "ok");
    } catch (error) {
      setStatus(error?.message || "没复制成。", "warn");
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
    async refresh() {
      await reloadAndRender();
    },
    async showPending() {
      await loadData();
      if (visible) render();
      notifyLayout();
      // 预览区滚到最上，保证顶部横条看得见。
      try { view.scrollIntoView({ block: "nearest" }); } catch {}
    },
  };
}
