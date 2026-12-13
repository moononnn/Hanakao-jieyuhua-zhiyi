// 模型排序页的前端。
//
// 三块清单共用一套拖拽：供应商先后、某一家里的模型先后、收藏的先后。
// 拖拽用原生 HTML5 draggable，只在同一张清单内生效；触屏拖不动，所以每行右边
// 还留了一对上下移按钮兜底，两边改的是同一个数组，不会各说各话。
//
// 这里不判断「能不能改」——那是后端读文件后回的 writable/format。页面只负责：
// 不能改就把原因摆出来、把保存按钮关掉，不假装能改。

import { hana } from './sdk.js';

const view = document.querySelector('#view-order');
if (view) init();

function init() {
  const els = {
    note: view.querySelector('#mo-note'),
    providers: view.querySelector('#mo-providers'),
    picks: view.querySelector('#mo-picks'),
    models: view.querySelector('#mo-models'),
    modelsTitle: view.querySelector('#mo-models-title'),
    modelsCount: view.querySelector('#mo-models-count'),
    favorites: view.querySelector('#mo-favorites'),
    save: view.querySelector('#mo-save'),
    status: view.querySelector('#mo-status'),
  };

  const state = {
    loaded: false,
    loading: false,
    saving: false,
    writable: false,
    providers: [],
    modelsOrder: {},
    favorites: [],
    active: '',
  };

  function setStatus(text, tone = '') {
    if (!els.status) return;
    els.status.textContent = text;
    els.status.dataset.tone = tone;
  }

  function markDirty() {
    // 没动过就别让保存按钮亮着：它亮了就暗示「这里有东西等你确认」。
    if (els.save) els.save.disabled = !state.writable || state.saving || !state.dirty;
  }

  /* ── 拖拽 ── */
  function enableDrag(listEl, onDone) {
    let dragging = null;
    listEl.addEventListener('dragstart', (event) => {
      const item = event.target.closest('.mo-item');
      if (!item) return;
      dragging = item;
      item.classList.add('is-dragging');
      event.dataTransfer.effectAllowed = 'move';
      // Firefox 不给 setData 就不启动拖拽。
      try { event.dataTransfer.setData('text/plain', item.dataset.key || ''); } catch {}
    });
    listEl.addEventListener('dragover', (event) => {
      if (!dragging) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      const after = insertBefore(listEl, event.clientY, dragging);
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
      onDone(keysOf(listEl));
    });
  }

  // 指针落在哪一行的上半 → 插到它前面；下半 → 插到它后面。被拖的那行自己跳过。
  function insertBefore(listEl, y, dragging) {
    const items = [...listEl.querySelectorAll('.mo-item')].filter((item) => item !== dragging);
    for (const item of items) {
      const box = item.getBoundingClientRect();
      if (y < box.top + box.height / 2) return item;
    }
    return null;
  }

  function keysOf(listEl) {
    return [...listEl.querySelectorAll('.mo-item')].map((item) => item.dataset.key);
  }

  /* ── 渲染 ── */
  function rowHtml({ index, key, title, sub, tag, extra = '' }) {
    return `<li class="mo-item" draggable="true" tabindex="0" data-key="${escapeAttr(key)}">`
      + '<span class="mo-grip" aria-hidden="true">⁞⁞</span>'
      + `<span class="mo-index">${index}</span>`
      + `<span class="mo-name">${escapeHtml(title)}${sub ? `<small>${escapeHtml(sub)}</small>` : ''}</span>`
      + (tag ? `<span class="mo-tag">${escapeHtml(tag)}</span>` : '')
      + extra
      + '<span class="mo-move">'
      + '<button type="button" data-move="up" title="上移" aria-label="上移">↑</button>'
      + '<button type="button" data-move="down" title="下移" aria-label="下移">↓</button>'
      + '</span>'
      + '</li>';
  }

  function renderProviders() {
    els.providers.innerHTML = state.providers.map((item, i) => rowHtml({
      index: i + 1,
      key: item.id,
      title: item.label,
      sub: [item.channel, `${item.models.length} 个模型`].filter(Boolean).join(' · '),
    })).join('');
    paintMoveButtons(els.providers);
  }

  function renderPicks() {
    els.picks.innerHTML = state.providers.map((item) => (
      `<button type="button" class="mo-pick" data-pick="${escapeAttr(item.id)}" `
      + `aria-pressed="${item.id === state.active ? 'true' : 'false'}">${escapeHtml(item.label)}</button>`
    )).join('');
  }

  function renderModels() {
    const provider = state.providers.find((item) => item.id === state.active);
    const ids = state.modelsOrder[state.active] || [];
    const byId = new Map((provider?.models || []).map((model) => [model.id, model]));
    if (els.modelsTitle) els.modelsTitle.textContent = provider ? `${provider.label} 的模型` : '模型顺序';
    if (els.modelsCount) {
      els.modelsCount.textContent = provider
        ? (provider.channel ? `${provider.channel} · ${ids.length} 个` : `${ids.length} 个`)
        : '';
    }
    els.models.innerHTML = ids.map((id, i) => {
      const model = byId.get(id);
      return rowHtml({
        index: i + 1,
        key: id,
        title: model?.name || id,
        sub: model && model.name !== id ? id : '',
      });
    }).join('');
    paintMoveButtons(els.models);
  }

  function favoriteKey(item) {
    // 用 JSON 编一份 key 放 data-key：provider 和模型 id 都可能是中文或带符号，
    // 拿控制字符拼字符串放进 HTML 属性会被浏览器截掉，拖拽就对不上了。
    return JSON.stringify([item.provider, item.id]);
  }

  function renderFavorites() {
    els.favorites.innerHTML = state.favorites.map((item, i) => rowHtml({
      index: i + 1,
      key: favoriteKey(item),
      title: item.modelName,
      sub: [item.label, item.channel].filter(Boolean).join(' · '),
      tag: item.known ? '' : '已不在目录里',
    })).join('');
    paintMoveButtons(els.favorites);
  }

  function paintMoveButtons(listEl) {
    const items = [...listEl.querySelectorAll('.mo-item')];
    items.forEach((item, i) => {
      const up = item.querySelector('[data-move="up"]');
      const down = item.querySelector('[data-move="down"]');
      if (up) up.disabled = i === 0 || !state.writable;
      if (down) down.disabled = i === items.length - 1 || !state.writable;
      if (state.writable) item.setAttribute('draggable', 'true');
      else item.setAttribute('draggable', 'false');
    });
  }

  function applyProviders(keys) {
    const byId = new Map(state.providers.map((item) => [item.id, item]));
    state.providers = keys.map((id) => byId.get(id)).filter(Boolean);
    renderProviders();
    renderPicks();
    state.dirty = true;
    markDirty();
  }

  function applyModels(keys) {
    state.modelsOrder[state.active] = keys;
    renderModels();
    state.dirty = true;
    markDirty();
  }

  function applyFavorites(keys) {
    const byKey = new Map(state.favorites.map((item) => [favoriteKey(item), item]));
    state.favorites = keys.map((key) => byKey.get(key)).filter(Boolean);
    renderFavorites();
    state.dirty = true;
    markDirty();
  }

  /* ── 交互绑定 ── */
  enableDrag(els.providers, applyProviders);
  enableDrag(els.models, applyModels);
  enableDrag(els.favorites, applyFavorites);

  function bindMove(listEl, onApply) {
    listEl.addEventListener('click', (event) => {
      const button = event.target.closest('[data-move]');
      if (!button || button.disabled) return;
      const item = button.closest('.mo-item');
      if (!item) return;
      const keys = keysOf(listEl);
      const from = keys.indexOf(item.dataset.key);
      if (from < 0) return;
      const to = button.dataset.move === 'up' ? from - 1 : from + 1;
      if (to < 0 || to >= keys.length) return;
      keys.splice(to, 0, ...keys.splice(from, 1));
      onApply(keys);
    });
  }

  bindMove(els.providers, applyProviders);
  bindMove(els.models, applyModels);
  bindMove(els.favorites, applyFavorites);

  els.picks.addEventListener('click', (event) => {
    const button = event.target.closest('[data-pick]');
    if (!button) return;
    state.active = button.dataset.pick;
    renderPicks();
    renderModels();
  });

  /* ── 读与存 ── */
  function adopt(payload) {
    state.providers = Array.isArray(payload.providers) ? payload.providers : [];
    state.modelsOrder = {};
    for (const item of state.providers) {
      state.modelsOrder[item.id] = item.models.map((model) => model.id);
    }
    state.favorites = Array.isArray(payload.favorites) ? payload.favorites : [];
    state.writable = payload.writable === true;
    if (!state.providers.some((item) => item.id === state.active)) {
      state.active = state.providers[0]?.id || '';
    }
    if (els.note) {
      els.note.innerHTML = state.writable
        ? '只调先后，Key、地址、协议一个字都不改：备份里的 Key 是遮住的，写完还会把文件读回来核一遍凭据指纹。'
          + '这三处顺序存在 Hana 自己的配置文件里，改完要<strong>重启 Hana</strong> 才认。'
          + '重启之前别在 Hana 设置里动供应商或收藏星标，不然会把这边的改动冲掉。'
        : escapeHtml(payload.reason || '这台机器上改不了顺序。');
    }
    renderProviders();
    renderPicks();
    renderModels();
    renderFavorites();
    state.dirty = false;
    if (els.save) els.save.disabled = !state.writable;
  }

  async function load() {
    if (state.loading) return;
    state.loading = true;
    setStatus('正在读 Hana 里的顺序…');
    try {
      const response = await hana.api.fetch('/model-order');
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok) {
        throw new Error(payload?.error || `读取失败（${response.status}）`);
      }
      adopt(payload);
      state.loaded = true;
      setStatus(state.writable ? '拖一拖就能改，改完点下面的保存。' : '');
    } catch (error) {
      setStatus(String(error?.message || error), 'warn');
    } finally {
      state.loading = false;
    }
  }

  async function save() {
    if (!state.writable || state.saving) return;
    state.saving = true;
    if (els.save) els.save.disabled = true;
    setStatus('正在写入…');
    const body = {
      providers: state.providers.map((item) => item.id),
      models: state.modelsOrder,
      favorites: state.favorites.map((item) => ({ provider: item.provider, id: item.id })),
    };
    try {
      const response = await hana.api.fetch('/model-order/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok) {
        throw new Error(payload?.error || `保存失败（${response.status}）`);
      }
      adopt(payload);
      if (payload.wrote) {
        setStatus(`${payload.message}。重启前别在 Hana 设置里动供应商和收藏。`, 'ok');
      } else {
        setStatus(payload.message || '顺序没变，没有动文件。');
      }
    } catch (error) {
      setStatus(String(error?.message || error), 'warn');
    } finally {
      state.saving = false;
      markDirty();
    }
  }

  els.save?.addEventListener('click', save);

  // 切到这一页才去读文件：平时不碰宿主配置，也不拖慢面板打开。
  window.addEventListener('zhiyi:view-change', (event) => {
    if (event.detail?.view === 'order' && !state.loaded) load();
  });
  if (view.classList.contains('on')) load();

  // 第一次进来可能这个事件已经发过了，兜一层：页签点开时再看一眼。
  document.addEventListener('click', (event) => {
    if (event.target.closest('.rail-item[data-view="order"], button[data-view="order"]') && !state.loaded) load();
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
