// 模型排序页的前端。
//
// 两张清单共用一套拖拽：供应商先后、某一家里的模型先后。
// 拖拽用原生 HTML5 draggable，只在同一张清单内生效；触屏拖不动，所以每行右边
// 还留了一对上下移按钮兜底，两边改的是同一个数组，不会各说各话。
//
// 这一页只认名字和先后：数据来自宿主的公开模型目录，不含任何 Key；拖完记进知意
// 自己的存储，再由「跟伙伴说一声」把清单交给对话里的伙伴去改 Hana 配置文件。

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
    save: view.querySelector('#mo-save'),
    handoff: view.querySelector('#mo-handoff'),
    status: view.querySelector('#mo-status'),
  };

  const state = {
    loaded: false,
    loading: false,
    saving: false,
    dirty: false,
    providers: [],
    modelsOrder: {},
    active: '',
    planPath: '',
    savedAt: '',
  };

  function setStatus(text, tone = '') {
    if (!els.status) return;
    els.status.textContent = text;
    els.status.dataset.tone = tone;
  }

  function paintButtons() {
    if (els.save) els.save.disabled = state.saving || !state.dirty;
    // 「说一声」只在已经记下过顺序之后才亮：没记下的东西没得交给谁。
    if (els.handoff) els.handoff.disabled = state.saving || !state.savedAt;
  }

  function markDirty() {
    state.dirty = true;
    paintButtons();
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
  function rowHtml({ index, key, title, sub, tag }) {
    return `<li class="mo-item" draggable="true" tabindex="0" data-key="${escapeAttr(key)}">`
      + '<span class="mo-grip" aria-hidden="true">⁞⁞</span>'
      + `<span class="mo-index">${index}</span>`
      + `<span class="mo-name">${escapeHtml(title)}${sub ? `<small>${escapeHtml(sub)}</small>` : ''}</span>`
      + (tag ? `<span class="mo-tag">${escapeHtml(tag)}</span>` : '')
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

  function paintMoveButtons(listEl) {
    const items = [...listEl.querySelectorAll('.mo-item')];
    items.forEach((item, i) => {
      const up = item.querySelector('[data-move="up"]');
      const down = item.querySelector('[data-move="down"]');
      if (up) up.disabled = i === 0 || state.saving;
      if (down) down.disabled = i === items.length - 1 || state.saving;
      item.setAttribute('draggable', state.saving ? 'false' : 'true');
    });
  }

  function applyProviders(keys) {
    const byId = new Map(state.providers.map((item) => [item.id, item]));
    state.providers = keys.map((id) => byId.get(id)).filter(Boolean);
    renderProviders();
    renderPicks();
    markDirty();
  }

  function applyModels(keys) {
    state.modelsOrder[state.active] = keys;
    renderModels();
    markDirty();
  }

  /* ── 交互绑定 ── */
  enableDrag(els.providers, applyProviders);
  enableDrag(els.models, applyModels);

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
    state.savedAt = typeof payload.savedAt === 'string' ? payload.savedAt : '';
    state.planPath = typeof payload.planPath === 'string' ? payload.planPath : '';
    if (!state.providers.some((item) => item.id === state.active)) {
      state.active = state.providers[0]?.id || '';
    }
    if (els.note) {
      els.note.innerHTML = state.providers.length
        ? '这里只认名字和先后，读的是 Hana 公开的模型目录，不碰任何 Key。'
          + '拖好点「记下顺序」，再点「跟伙伴说一声」，让 ta 去改配置——改完要<strong>重启 Hana</strong> 才生效。'
        : 'Hana 里还没有可用的模型。先去设置里配好供应商再来。';
    }
    renderProviders();
    renderPicks();
    renderModels();
    state.dirty = false;
    paintButtons();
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
      setStatus(state.savedAt ? '上次记过的顺序已经套上了，接着拖就行。' : '拖一拖就能排，排完点「记下顺序」。');
    } catch (error) {
      setStatus(String(error?.message || error), 'warn');
    } finally {
      state.loading = false;
    }
  }

  async function save() {
    if (state.saving) return;
    state.saving = true;
    paintButtons();
    setStatus('正在记下顺序…');
    const body = {
      providers: state.providers.map((item) => item.id),
      models: state.modelsOrder,
    };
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
      adopt(payload);
      setStatus(
        payload.planPath
          ? `记下了。清单在 ${payload.planPath}，点「跟伙伴说一声」让 ta 去改配置。`
          : '记下了。清单没能写到文件，跟伙伴说一声时把顺序念给 ta 也行。',
        'ok',
      );
    } catch (error) {
      setStatus(String(error?.message || error), 'warn');
    } finally {
      state.saving = false;
      paintButtons();
    }
  }

  async function handoff() {
    if (state.saving || !state.savedAt) return;
    state.saving = true;
    paintButtons();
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
      paintButtons();
    }
  }

  els.save?.addEventListener('click', save);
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
