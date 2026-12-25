import { hana } from './sdk.js';

const NEW_GROUP_VALUE = '__new_group__';
const ALL_FILTER = '__all__';

const root = document.getElementById('view-favorites');
if (root) {
  const els = {
    search: document.getElementById('fav-search'),
    openCreate: document.getElementById('fav-open-create'),
    createForm: document.getElementById('fav-create-form'),
    createInput: document.getElementById('fav-create-input'),
    createSubmit: document.getElementById('fav-create-submit'),
    createCancel: document.getElementById('fav-create-cancel'),
    groupBar: document.getElementById('fav-group-bar'),
    groupActions: document.getElementById('fav-group-actions'),
    groupHint: document.getElementById('fav-group-hint'),
    renameBtn: document.getElementById('fav-rename-btn'),
    deleteGroupBtn: document.getElementById('fav-delete-group-btn'),
    renameForm: document.getElementById('fav-rename-form'),
    renameInput: document.getElementById('fav-rename-input'),
    renameSubmit: document.getElementById('fav-rename-submit'),
    renameCancel: document.getElementById('fav-rename-cancel'),
    deleteConfirm: document.getElementById('fav-delete-confirm'),
    deleteConfirmYes: document.getElementById('fav-delete-confirm-yes'),
    deleteConfirmNo: document.getElementById('fav-delete-confirm-no'),
    list: document.getElementById('fav-list'),
    empty: document.getElementById('fav-empty'),
    status: document.getElementById('fav-status'),
  };

  const state = {
    groups: [],
    items: [],
    filter: ALL_FILTER,
    query: '',
    loaded: false,
    loading: false,
    busy: false,
    confirmingDeleteGroup: false,
  };

  function setStatus(text = '') {
    els.status.textContent = text;
  }

  async function api(path, body) {
    const init = body === undefined
      ? { method: 'GET' }
      : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
    const response = await hana.api.fetch(path, init);
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.ok !== true) throw new Error(payload.error || '操作没成功，再试一次。');
    return payload;
  }

  function applyPayload(payload) {
    state.groups = Array.isArray(payload.groups) ? payload.groups : [];
    state.items = Array.isArray(payload.items) ? payload.items : [];
    if (state.filter !== ALL_FILTER && state.filter !== '' && !state.groups.includes(state.filter)) {
      state.filter = ALL_FILTER;
    }
  }

  async function load({ quiet = false } = {}) {
    if (state.loading) return;
    state.loading = true;
    if (!quiet) setStatus('正在读收藏夹…');
    try {
      const data = await api('/favorites');
      applyPayload(data);
      state.loaded = true;
      setStatus('');
      render();
    } catch (error) {
      if (!quiet || !state.loaded) setStatus(error.message || '收藏夹读不出来。');
    } finally {
      state.loading = false;
    }
  }

  function visibleItems() {
    const q = state.query.trim().toLowerCase();
    return state.items.filter((item) => {
      if (state.filter !== ALL_FILTER && item.group !== state.filter) return false;
      if (q && !item.text.toLowerCase().includes(q)) return false;
      return true;
    });
  }

  function formatTime(ts) {
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  async function runAction(fn, doneText) {
    if (state.busy) return false;
    state.busy = true;
    try {
      await fn();
      if (doneText) setStatus(doneText);
      return true;
    } catch (error) {
      setStatus(error.message || '操作没成功，再试一次。');
      return false;
    } finally {
      state.busy = false;
    }
  }

  function renderGroupBar() {
    els.groupBar.replaceChildren();
    const counts = new Map();
    for (const item of state.items) counts.set(item.group, (counts.get(item.group) || 0) + 1);
    const tabs = [
      { key: ALL_FILTER, label: '全部', count: state.items.length },
      { key: '', label: '未分类', count: counts.get('') || 0 },
      ...state.groups.map((g) => ({ key: g, label: g, count: counts.get(g) || 0 })),
    ];
    for (const tab of tabs) {
      const chip = el('button', `fav-chip${state.filter === tab.key ? ' on' : ''}`);
      chip.type = 'button';
      chip.setAttribute('aria-pressed', state.filter === tab.key ? 'true' : 'false');
      chip.append(el('span', '', tab.label), el('span', 'fav-chip-count', String(tab.count)));
      chip.addEventListener('click', () => {
        state.filter = tab.key;
        resetGroupForms();
        render();
      });
      els.groupBar.append(chip);
    }

    const named = state.filter !== ALL_FILTER && state.filter !== '';
    els.groupActions.hidden = !named;
    if (named) {
      els.groupHint.textContent = `当前分类：${state.filter}（${counts.get(state.filter) || 0} 条）`;
    }
  }

  function resetGroupForms() {
    els.createForm.hidden = true;
    els.renameForm.hidden = true;
    els.deleteConfirm.hidden = true;
    state.confirmingDeleteGroup = false;
  }

  function renderCard(item) {
    const card = el('div', `fav-card${item.pinned ? ' pinned' : ''}`);
    const text = el('p', 'fav-text', item.text);
    card.append(text);

    if (item.note) {
      const note = el('div', 'fav-note');
      note.append(el('span', 'fav-note-label', '批注'), el('span', 'fav-note-body', item.note));
      card.append(note);
    }

    const from = item.sessionTitle ? ` · 收自「${item.sessionTitle}」` : '';
    const meta = el('div', 'fav-meta', `${formatTime(item.createdAt)} 收进来${from}${item.pinned ? ' · 已置顶' : ''}`);
    card.append(meta);

    const foot = el('div', 'fav-card-foot');
    const groupLine = el('label', 'fav-group-line');
    groupLine.append(el('span', '', '分类'));
    const select = el('select', 'fav-group-select');
    select.setAttribute('aria-label', '这条收藏的分类');
    const opts = [{ value: '', label: '未分类' }, ...state.groups.map((g) => ({ value: g, label: g })), { value: NEW_GROUP_VALUE, label: '＋ 新建分类…' }];
    for (const opt of opts) {
      const option = el('option', '', opt.label);
      option.value = opt.value;
      select.append(option);
    }
    select.value = item.group;
    groupLine.append(select);
    foot.append(groupLine);

    const actions = el('div', 'fav-actions');
    const pinBtn = el('button', `fav-btn${item.pinned ? ' on' : ''}`, item.pinned ? '取消置顶' : '置顶');
    pinBtn.type = 'button';
    const copyBtn = el('button', 'fav-btn', '复制');
    copyBtn.type = 'button';
    const editBtn = el('button', 'fav-btn', '编辑');
    editBtn.type = 'button';
    const noteBtn = el('button', 'fav-btn', item.note ? '改批注' : '加批注');
    noteBtn.type = 'button';
    const delBtn = el('button', 'fav-btn danger', '删除');
    delBtn.type = 'button';
    actions.append(pinBtn, copyBtn, editBtn, noteBtn, delBtn);
    foot.append(actions);
    card.append(foot);

    const inlineForm = el('form', 'fav-inline-form');
    inlineForm.hidden = true;
    const inlineInput = el('input', 'text-input');
    inlineInput.type = 'text';
    inlineInput.maxLength = 40;
    inlineInput.placeholder = '新分类名字，比如：温柔的、写作素材';
    inlineInput.setAttribute('aria-label', '新分类名字');
    const inlineSave = el('button', 'model-save', '存进新分类');
    inlineSave.type = 'submit';
    const inlineCancel = el('button', 'model-test', '取消');
    inlineCancel.type = 'button';
    inlineCancel.addEventListener('click', () => { inlineForm.hidden = true; select.value = item.group; });
    inlineForm.append(inlineInput, inlineSave, inlineCancel);
    card.append(inlineForm);

    const editForm = el('form', 'fav-inline-form');
    editForm.hidden = true;
    const area = el('textarea', 'fav-edit-area');
    area.value = item.text;
    area.setAttribute('aria-label', '修改收藏正文');
    const editSave = el('button', 'model-save', '保存修改');
    editSave.type = 'submit';
    const editCancel = el('button', 'model-test', '取消');
    editCancel.type = 'button';
    editCancel.addEventListener('click', () => { editForm.hidden = true; });
    editForm.append(area, editSave, editCancel);
    card.append(editForm);

    const noteForm = el('form', 'fav-inline-form fav-note-form');
    noteForm.hidden = true;
    const noteArea = el('textarea', 'fav-edit-area fav-note-area');
    noteArea.value = item.note || '';
    noteArea.maxLength = 2000;
    noteArea.placeholder = '写点当时为什么收下这句；留空保存就是清掉批注';
    noteArea.setAttribute('aria-label', '批注');
    const noteSave = el('button', 'model-save', '保存批注');
    noteSave.type = 'submit';
    const noteCancel = el('button', 'model-test', '取消');
    noteCancel.type = 'button';
    noteCancel.addEventListener('click', () => { noteForm.hidden = true; });
    noteForm.append(noteArea, noteSave, noteCancel);
    card.append(noteForm);
    noteBtn.addEventListener('click', () => {
      noteForm.hidden = !noteForm.hidden;
      if (!noteForm.hidden) noteArea.focus();
    });
    noteForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const note = noteArea.value.trim();
      await runAction(async () => {
        const data = await api('/favorites/update', { id: item.id, revision: item.revision, note });
        applyPayload({ ...data, items: state.items.map((row) => (row.id === data.item.id ? data.item : row)) });
        render();
      }, note ? '批注存好了' : '批注清掉了');
    });

    select.addEventListener('change', async () => {
      if (select.value === NEW_GROUP_VALUE) {
        inlineForm.hidden = false;
        inlineInput.focus();
        return;
      }
      const nextGroup = select.value;
      inlineForm.hidden = true;
      await runAction(async () => {
        const data = await api('/favorites/update', { id: item.id, revision: item.revision, group: nextGroup });
        applyPayload({ ...data, items: state.items.map((row) => (row.id === data.item.id ? data.item : row)) });
        render();
      }, nextGroup ? `已移到「${nextGroup}」` : '已移到未分类');
      if (select.isConnected) select.value = item.group;
    });

    inlineForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const groupName = inlineInput.value.trim();
      if (!groupName) { setStatus('先给新分类起个名字。'); return; }
      const ok = await runAction(async () => {
        await api('/favorites/group-create', { name: groupName }).catch((err) => {
          if (!/已经有/.test(err.message)) throw err;
        });
        const data = await api('/favorites/update', { id: item.id, revision: item.revision, group: groupName });
        applyPayload({ ...data, items: state.items.map((row) => (row.id === data.item.id ? data.item : row)) });
        render();
      }, `已存进「${groupName}」`);
      if (!ok) inlineInput.focus();
    });

    pinBtn.addEventListener('click', async () => {
      await runAction(async () => {
        const data = await api('/favorites/update', { id: item.id, revision: item.revision, pinned: !item.pinned });
        applyPayload({ ...data, items: state.items.map((row) => (row.id === data.item.id ? data.item : row)) });
        render();
      });
    });

    copyBtn.addEventListener('click', async () => {
      try {
        await hana.clipboard.writeText(item.text);
        copyBtn.textContent = '已复制 ✓';
        setTimeout(() => { if (copyBtn.isConnected) copyBtn.textContent = '复制'; }, 1600);
      } catch {
        setStatus('复制没成，可以手动选中正文复制。');
      }
    });

    editBtn.addEventListener('click', () => {
      editForm.hidden = !editForm.hidden;
      if (!editForm.hidden) area.focus();
    });

    editForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!area.value.trim()) { setStatus('内容不能为空。'); return; }
      await runAction(async () => {
        const data = await api('/favorites/update', { id: item.id, revision: item.revision, text: area.value });
        applyPayload({ ...data, items: state.items.map((row) => (row.id === data.item.id ? data.item : row)) });
        render();
      }, '改好了');
    });

    let confirmDelete = false;
    let deleteTimer = null;
    delBtn.addEventListener('click', async () => {
      if (!confirmDelete) {
        confirmDelete = true;
        delBtn.textContent = '确认删除？';
        deleteTimer = setTimeout(() => {
          confirmDelete = false;
          if (delBtn.isConnected) delBtn.textContent = '删除';
        }, 3000);
        return;
      }
      clearTimeout(deleteTimer);
      await runAction(async () => {
        const data = await api('/favorites/delete', { id: item.id, revision: item.revision });
        applyPayload(data);
        render();
      }, '已删掉这条收藏');
    });

    return card;
  }

  function render() {
    renderGroupBar();
    const items = visibleItems();
    els.list.replaceChildren();
    els.empty.hidden = items.length > 0;
    if (!items.length) {
      els.empty.textContent = state.query.trim()
        ? '没找到含这几个字的收藏，换个词试试。'
        : state.filter === ALL_FILTER
          ? '还没有收藏。去聊天里选中一段回复，右键点「收藏」，它就会出现在这儿。'
          : '这个分类里还没有收藏。在聊天里右键收一句，或者把别的收藏挪过来。';
      return;
    }
    for (const item of items) els.list.append(renderCard(item));
  }

  els.search.addEventListener('input', () => { state.query = els.search.value; render(); });
  els.openCreate.addEventListener('click', () => {
    els.createForm.hidden = !els.createForm.hidden;
    if (!els.createForm.hidden) els.createInput.focus();
  });
  els.createCancel.addEventListener('click', () => { els.createForm.hidden = true; });
  els.createForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = els.createInput.value.trim();
    if (!name) { setStatus('先给新分类起个名字。'); return; }
    const ok = await runAction(async () => {
      const data = await api('/favorites/group-create', { name });
      applyPayload(data);
      state.filter = name;
      els.createInput.value = '';
      els.createForm.hidden = true;
      render();
    }, `建好分类「${name}」啦`);
    if (!ok) els.createInput.focus();
  });

  els.renameBtn.addEventListener('click', () => {
    els.renameForm.hidden = !els.renameForm.hidden;
    if (!els.renameForm.hidden) { els.renameInput.value = state.filter; els.renameInput.focus(); }
  });
  els.renameCancel.addEventListener('click', () => { els.renameForm.hidden = true; });
  els.renameForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const oldName = state.filter;
    const nextName = els.renameInput.value.trim();
    if (!nextName) { setStatus('分类名不能为空。'); return; }
    await runAction(async () => {
      const data = await api('/favorites/group-rename', { name: oldName, nextName });
      applyPayload(data);
      state.filter = nextName;
      els.renameForm.hidden = true;
      render();
    }, `已改名为「${nextName}」`);
  });

  els.deleteGroupBtn.addEventListener('click', () => {
    els.deleteConfirm.hidden = false;
    els.groupHint.textContent = '删除分类不会删掉里面的收藏，它们会回到「未分类」。';
  });
  els.deleteConfirmNo.addEventListener('click', () => {
    els.deleteConfirm.hidden = true;
    renderGroupBar();
  });
  els.deleteConfirmYes.addEventListener('click', async () => {
    const target = state.filter;
    await runAction(async () => {
      const data = await api('/favorites/group-delete', { group: target });
      applyPayload(data);
      state.filter = '';
      els.deleteConfirm.hidden = true;
      render();
    }, `已摘掉「${target}」标签，收藏都在未分类里`);
  });

  // 停在收藏页时每 4 秒静默同步一次（右键在别的窗口收好后，切回来就能看到）。
  // 正在输入框/下拉框里打字时不刷新，免得打断手头的修改。
  setInterval(() => {
    if (!root.classList.contains('on') || document.visibilityState === 'hidden') return;
    const active = document.activeElement;
    if (active && root.contains(active) && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)) return;
    void load({ quiet: true });
  }, 4000);

  window.addEventListener('zhiyi:view-change', (event) => {
    if (event.detail?.view === 'favorites') void load({ quiet: state.loaded });
  });
  if (root.classList.contains('on')) void load();
}
