// 模型排序页的前端。
//
// 一张清单：供应商一行行排着，点名字展开，里面的模型再拖。收藏单独一块，能读到才显示。
// 拖完自动记，不用点确认——改动停下来 500ms 就存一次，连续拖也只会存最后一版。
//
// 这一页只认名字和先后：目录来自宿主的公开模型目录，不含任何 Key；拖好的顺序记进知意
// 自己的存储，再由「跟伙伴说一声」把清单交给对话里的伙伴去改 Hana 配置文件。

import { hana } from './sdk.js';

const view = document.querySelector('#view-order');
if (view) init();

function init() {
  const els = {
    note: view.querySelector('#mo-note'),
    providers: view.querySelector('#mo-providers'),
    favSection: view.querySelector('#mo-fav-section'),
    favorites: view.querySelector('#mo-favorites'),
    handoff: view.querySelector('#mo-handoff'),
    status: view.querySelector('#mo-status'),
  };

  const state = {
    loaded: false,
    loading: false,
    saving: false,
    savingQueued: false,
    providers: [],
    modelsOrder: {},
    favorites: [],
    favoritesError: '',
    expanded: new Set(),
    planPath: '',
    savedAt: '',
  };

  let saveTimer = 0;

  function setStatus(text, tone = '') {
    if (!els.status) return;
    els.status.textContent = text;
    els.status.dataset.tone = tone;
  }

  function paintHandoff() {
    if (els.handoff) els.handoff.disabled = state.saving || !state.savedAt;
  }

  /* ── 拖拽 ── */
  // rowSelector 决定这张清单里什么能被拖：供应商清单拖整组，模型清单拖单行。
  function enableDrag(listEl, rowSelector, onDone) {
    let dragging = null;
    listEl.addEventListener('dragstart', (event) => {
      const row = event.target.closest(rowSelector);
      if (!row || !listEl.contains(row)) return;
      // 子清单里的行不该被外层清单接走。
      if (row.closest('.mo-sublist') && !listEl.classList.contains('mo-sublist')) return;
      dragging = row;
      row.classList.add('is-dragging');
      event.dataTransfer.effectAllowed = 'move';
      try { event.dataTransfer.setData('text/plain', row.dataset.key || ''); } catch {}
    });
    listEl.addEventListener('dragover', (event) => {
      if (!dragging) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      const after = insertBefore(listEl, event.clientY, dragging, rowSelector);
      if (after === null) listEl.appendChild(dragging);
      else listEl.insertBefore(dragging, after);
    });
    listEl.addEventListener('drop', (event) => {
      if (dragging) event.preventDefault();
    });
    listEl.addEventListener('dragend', () => {
      if (!dragging) return;
      dragging.classList.remove('is-dragging');
      dragging = null;
      onDone(keysOf(listEl, rowSelector));
    });
  }

  function insertBefore(listEl, y, dragging, rowSelector) {
    const rows = [...listEl.querySelectorAll(rowSelector)]
      .filter((row) => row !== dragging && !(row.closest('.mo-sublist') && !listEl.classList.contains('mo-sublist')));
    for (const row of rows) {
      const box = row.getBoundingClientRect();
      if (y < box.top + box.height / 2) return row;
    }
    return null;
  }

  function keysOf(listEl, rowSelector) {
    return [...listEl.querySelectorAll(rowSelector)]
      .filter((row) => !(row.closest('.mo-sublist') && !listEl.classList.contains('mo-sublist')))
      .map((row) => row.dataset.key);
  }

  /* ── 渲染 ── */
  function moveButtons() {
    return '<span class="mo-move">'
      + '<button type="button" data-move="up" title="上移" aria-label="上移">↑</button>'
      + '<button type="button" data-move="down" title="下移" aria-label="下移">↓</button>'
      + '</span>';
  }

  function renderProviders() {
    els.providers.innerHTML = state.providers.map((item, i) => {
      const open = state.expanded.has(item.id);
      const ids = state.modelsOrder[item.id] || [];
      const byId = new Map(item.models.map((model) => [model.id, model]));
      const sub = open
        ? `<ul class="mo-list mo-sublist" data-provider="${escapeAttr(item.id)}">`
          + ids.map((id, index) => {
            const model = byId.get(id);
            return `<li class="mo-item mo-model" draggable="true" tabindex="0" data-key="${escapeAttr(id)}">`
              + '<span class="mo-grip" aria-hidden="true">⁞⁞</span>'
              + `<span class="mo-index">${index + 1}</span>`
              + `<span class="mo-name">${escapeHtml(model?.name || id)}`
              + `${model && model.name !== id ? `<small>${escapeHtml(id)}</small>` : ''}</span>`
              + moveButtons()
              + '</li>';
          }).join('')
          + '</ul>'
        : '';
      return `<li class="mo-group" data-provider="${escapeAttr(item.id)}">`
        + `<div class="mo-item mo-provider" draggable="true" tabindex="0" data-key="${escapeAttr(item.id)}">`
        + '<span class="mo-grip" aria-hidden="true">⁞⁞</span>'
        + `<span class="mo-index">${i + 1}</span>`
        + `<button type="button" class="mo-toggle" data-toggle="${escapeAttr(item.id)}" aria-expanded="${open ? 'true' : 'false'}">`
        + `<span class="mo-name">${escapeHtml(item.label)}`
        + `<small>${escapeHtml([item.channel, `${ids.length} 个模型`].filter(Boolean).join(' · '))}</small></span>`
        + `<span class="mo-caret" aria-hidden="true">${open ? '▾' : '▸'}</span>`
        + '</button>'
        + moveButtons()
        + '</div>'
        + sub
        + '</li>';
    }).join('');

    paintMoveButtons(els.providers, '.mo-provider');
    for (const sub of els.providers.querySelectorAll('.mo-sublist')) {
      paintMoveButtons(sub, '.mo-model');
    }
  }

  function renderFavorites() {
    if (!els.favSection || !els.favorites) return;
    const show = state.favorites.length > 0;
    els.favSection.hidden = !show;
    if (!show) {
      els.favorites.innerHTML = '';
      return;
    }
    els.favorites.innerHTML = state.favorites.map((item, i) => (
      `<li class="mo-item mo-fav" draggable="true" tabindex="0" data-key="${escapeAttr(favKey(item))}">`
      + '<span class="mo-grip" aria-hidden="true">⁞⁞</span>'
      + `<span class="mo-index">${i + 1}</span>`
      + `<span class="mo-name">${escapeHtml(item.modelName)}<small>${escapeHtml([item.label, item.channel].filter(Boolean).join(' · '))}</small></span>`
      + moveButtons()
      + '</li>'
    )).join('');
    paintMoveButtons(els.favorites, '.mo-fav');
  }

  function favKey(item) {
    // provider 和模型 id 都可能是中文或带符号，用 JSON 编一份放 data-key 最稳。
    return JSON.stringify([item.provider, item.id]);
  }

  function paintMoveButtons(listEl, rowSelector) {
    const rows = [...listEl.querySelectorAll(rowSelector)];
    rows.forEach((row, i) => {
      const up = row.querySelector('[data-move="up"]');
      const down = row.querySelector('[data-move="down"]');
      if (up) up.disabled = i === 0;
      if (down) down.disabled = i === rows.length - 1;
      row.setAttribute('draggable', state.saving ? 'false' : 'true');
    });
  }

  /* ── 改动 → 自动存 ── */
  function scheduleSave() {
    if (saveTimer) clearTimeout(saveTimer);
    setStatus('正在记…');
    saveTimer = setTimeout(() => {
      saveTimer = 0;
      void save();
    }, 500);
  }

  function applyProviders(keys) {
    const byId = new Map(state.providers.map((item) => [item.id, item]));
    state.providers = keys.map((id) => byId.get(id)).filter(Boolean);
    renderProviders();
    scheduleSave();
  }

  function applyModels(providerId, keys) {
    state.modelsOrder[providerId] = keys;
    renderProviders();
    scheduleSave();
  }

  function applyFavorites(keys) {
    const byKey = new Map(state.favorites.map((item) => [favKey(item), item]));
    state.favorites = keys.map((key) => byKey.get(key)).filter(Boolean);
    renderFavorites();
    scheduleSave();
  }

  /* ── 绑定 ── */
  enableDrag(els.providers, '.mo-provider', applyProviders);
  enableDrag(els.favorites, '.mo-fav', applyFavorites);

  // 子清单是渲染时新建的，用事件委托在容器上接拖拽和上下移。
  const modelDrag = { row: null };
  els.providers.addEventListener('dragstart', (event) => {
    const row = event.target.closest('.mo-model');
    if (!row) return;
    const sub = row.closest('.mo-sublist');
    if (!sub) return;
    dragModel(sub, row, event);
  });
  els.providers.addEventListener('dragover', (event) => {
    if (!modelDrag.row) return;
    const sub = modelDrag.row.closest('.mo-sublist');
    if (!sub || !sub.contains(event.target)) return;
    event.preventDefault();
    const after = insertBefore(sub, event.clientY, modelDrag.row, '.mo-model');
    if (after === null) sub.appendChild(modelDrag.row);
    else sub.insertBefore(modelDrag.row, after);
  });
  els.providers.addEventListener('drop', (event) => {
    if (modelDrag.row) event.preventDefault();
  });
  els.providers.addEventListener('dragend', (event) => {
    if (!modelDrag.row) return;
    const sub = modelDrag.row.closest('.mo-sublist');
    modelDrag.row.classList.remove('is-dragging');
    modelDrag.row = null;
    if (sub) applyModels(sub.dataset.provider, keysOf(sub, '.mo-model'));
  });

  function dragModel(sub, row, event) {
    modelDrag.row = row;
    row.classList.add('is-dragging');
    event.dataTransfer.effectAllowed = 'move';
    try { event.dataTransfer.setData('text/plain', row.dataset.key || ''); } catch {}
  }

  function bindMove(listEl, rowSelector, onApply) {
    listEl.addEventListener('click', (event) => {
      const button = event.target.closest('[data-move]');
      if (!button || button.disabled) return;
      const row = button.closest(rowSelector);
      if (!row) return;
      // 供应商行里的上下移只管供应商那一层；模型行的只管自己那张子清单。
      const holder = rowSelector === '.mo-provider' ? listEl : row.parentElement;
      const keys = keysOf(holder, rowSelector);
      const from = keys.indexOf(row.dataset.key);
      if (from < 0) return;
      const to = button.dataset.move === 'up' ? from - 1 : from + 1;
      if (to < 0 || to >= keys.length) return;
      keys.splice(to, 0, ...keys.splice(from, 1));
      onApply(keys);
    });
  }

  bindMove(els.providers, '.mo-provider', applyProviders);
  bindMove(els.favorites, '.mo-fav', applyFavorites);
  els.providers.addEventListener('click', (event) => {
    const button = event.target.closest('[data-move]');
    if (!button || button.disabled) return;
    const row = button.closest('.mo-model');
    if (!row) return;
    const sub = row.closest('.mo-sublist');
    if (!sub) return;
    const keys = keysOf(sub, '.mo-model');
    const from = keys.indexOf(row.dataset.key);
    if (from < 0) return;
    const to = button.dataset.move === 'up' ? from - 1 : from + 1;
    if (to < 0 || to >= keys.length) return;
    keys.splice(to, 0, ...keys.splice(from, 1));
    applyModels(sub.dataset.provider, keys);
  });

  // 点名字展开 / 收起。别让它同时触发整行的拖拽或选中。
  els.providers.addEventListener('click', (event) => {
    const toggle = event.target.closest('[data-toggle]');
    if (!toggle) return;
    const id = toggle.dataset.toggle;
    if (state.expanded.has(id)) state.expanded.delete(id);
    else state.expanded.add(id);
    renderProviders();
  });

  /* ── 读与存 ── */
  function adopt(payload) {
    state.providers = Array.isArray(payload.providers) ? payload.providers : [];
    state.modelsOrder = {};
    for (const item of state.providers) {
      state.modelsOrder[item.id] = item.models.map((model) => model.id);
    }
    // 收藏带上能看懂的名字：从目录里找，找不到就标出来。
    const byProvider = new Map(state.providers.map((item) => [item.id, item]));
    state.favorites = (Array.isArray(payload.favorites) ? payload.favorites : []).map((entry) => {
      const provider = byProvider.get(entry.provider);
      const model = provider?.models.find((item) => item.id === entry.id);
      return {
        provider: entry.provider,
        id: entry.id,
        label: provider?.label || entry.provider,
        channel: provider?.channel || '',
        modelName: model?.name || entry.id,
      };
    });
    state.favoritesError = typeof payload.favoritesError === 'string' ? payload.favoritesError : '';
    state.savedAt = typeof payload.savedAt === 'string' ? payload.savedAt : '';
    state.planPath = typeof payload.planPath === 'string' ? payload.planPath : '';

    if (els.note) {
      els.note.innerHTML = state.providers.length
        ? '这里只认名字和先后，读的是 Hana 公开的模型目录，不碰任何 Key。'
          + '拖好就自动记下了，再点「跟伙伴说一声」让 ta 去改配置——改完要<strong>重启 Hana</strong> 才生效。'
        : 'Hana 里还没有可用的模型。先去设置里配好供应商再来。';
    }
    renderProviders();
    renderFavorites();
    paintHandoff();
  }

  async function load() {
    if (state.loading) return;
    state.loading = true;
    setStatus('正在读模型目录…');
    try {
      const response = await hana.api.fetch('/model-order');
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok) {
        throw new Error(payload?.error || `读取失败（${response.status}）`);
      }
      adopt(payload);
      setStatus(
        state.savedAt
          ? '上次记过的顺序已经套上了，接着拖就行。'
          : '拖一拖就能排，松手就自动记下。',
      );
    } catch (error) {
      setStatus(String(error?.message || error), 'warn');
    } finally {
      state.loading = false;
    }
  }

  async function save() {
    if (state.saving) {
      state.savingQueued = true;
      return;
    }
    state.saving = true;
    paintHandoff();
    const body = {
      providers: state.providers.map((item) => item.id),
      models: state.modelsOrder,
    };
    // 收藏读不到就不提交这一块，免得拿空列表把宿主的收藏清掉。
    if (state.favorites.length > 0) {
      body.favorites = state.favorites.map((item) => ({ provider: item.provider, id: item.id }));
    }
    try {
      const response = await hana.api.fetch('/model-order/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok) {
        throw new Error(payload?.error || `没记下来（${response.status}）`);
      }
      state.savedAt = typeof payload.savedAt === 'string' ? payload.savedAt : new Date().toISOString();
      state.planPath = typeof payload.planPath === 'string' ? payload.planPath : state.planPath;
      setStatus('记下了。点「跟伙伴说一声」让 ta 去改配置，改完重启 Hana。', 'ok');
    } catch (error) {
      setStatus(`没记下来：${error?.message || error}`, 'warn');
    } finally {
      state.saving = false;
      paintHandoff();
      if (state.savingQueued) {
        state.savingQueued = false;
        scheduleSave();
      }
    }
  }

  async function handoff() {
    if (state.saving || !state.savedAt) return;
    state.saving = true;
    paintHandoff();
    setStatus('正在跟伙伴说…');
    try {
      const response = await hana.api.fetch('/model-order/handoff', { method: 'POST' });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok) {
        throw new Error(payload?.error || `没说出去（${response.status}）`);
      }
      setStatus('说了。等 ta 改完配置，重启 Hana 就按新顺序来了。', 'ok');
    } catch (error) {
      setStatus(String(error?.message || error), 'warn');
    } finally {
      state.saving = false;
      paintHandoff();
    }
  }

  els.handoff?.addEventListener('click', handoff);

  // 切到这一页才去拉目录：平时不打宿主的模型接口，也不拖慢面板打开。
  window.addEventListener('zhiyi:view-change', (event) => {
    if (event.detail?.view === 'order' && !state.loaded) load();
  });
  if (view.classList.contains('on')) load();

  document.addEventListener('click', (event) => {
    if (event.target.closest('button[data-view="order"]') && !state.loaded) load();
  });
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeAttr(text) {
  return escapeHtml(text).replace(/'/g, '&#39;');
}
