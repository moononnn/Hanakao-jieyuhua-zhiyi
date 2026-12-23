// 消息气泡设置（view-bubbles）
// 位置（闲聊 / 聊天 / Code 页）× 哪一侧（我发的 / 伙伴发的）各挑一款皮肤。
// 样张用茶话会的皮肤样式直接渲染（assets/bubble-preview.css），点一下立即保存；
// 宿主窗口里的 modules/zhiyi-bubbles.js 每 8 秒拉一次配置，把 data-zy-* 属性挂到 <html> 上。
import { hana } from './sdk.js';

const view = document.querySelector('#view-bubbles');
if (view) {
  const statusEl = view.querySelector('#bubble-status');
  const surfaceButtons = [...view.querySelectorAll('[data-bubble-surface]')];
  const sideButtons = [...view.querySelectorAll('[data-bubble-side]')];
  const tabsEl = view.querySelector('.skin-tabs');
  const subTabsEl = view.querySelector('.skin-subtabs');
  const gridEl = view.querySelector('.skin-grid');
  const detailEl = view.querySelector('.skin-detail');
  const followBtn = view.querySelector('#bubble-follow');
  const followStatus = view.querySelector('#bubble-follow-status');
  const followNote = view.querySelector('#bubble-follow-note');
  const sideTabsEl = view.querySelector('#bubble-side-tabs');
  const reactionButtons = [...view.querySelectorAll('[data-reaction-mode]')];
  const reactionStatus = view.querySelector('#reaction-status');
  const reactionThemeButtons = [...view.querySelectorAll('[data-reaction-theme]')];
  const reactionPreviewEl = view.querySelector('#reaction-preview');
  let reactionMode = 'off';
  let reactionTheme = 'teacup';
  // 右键贴表情的图：投喂 8 张 + 一套 18 张情绪图。
  // 顺序和名字跟 assets/renderer/zhiyi-bubbles.js 的 FOOD / MOODS 一致，右键菜单里那排就是这些。
  const REACTION_FOOD = [['coffee', '咖啡'], ['tea', '茶'], ['lollipop', '棒棒糖'], ['boba', '奶茶'], ['cookie', '饼干'], ['cake', '蛋糕'], ['strawberry', '草莓'], ['chocolate', '巧克力']];
  const REACTION_MOODS = [['happy', '开心'], ['love', '喜欢'], ['starry', '星星眼'], ['moved', '感动'], ['drool', '馋'], ['cuddle', '贴贴'], ['shy', '害羞'], ['proud', '得意'], ['giggle', '偷笑'], ['eyeroll', '翻白眼'], ['pout', '撇嘴'], ['speechless', '无语'], ['cracked', '裂开'], ['grumpy', '气鼓鼓'], ['sweat', '冒汗'], ['scared', '害怕'], ['guilty', '心虚'], ['confused', '疑惑']];

  // 鼠标停在小图上，在光标边上浮出一张大图，底下带名字。
  // 浮层挂在 body 上、fixed 定位，躲开面板和设置块的 overflow，贴边的位置也能露全。
  const reactionHover = document.createElement('div');
  reactionHover.className = 'reaction-hover-preview';
  reactionHover.hidden = true;
  const reactionHoverImg = document.createElement('img');
  reactionHoverImg.alt = '';
  const reactionHoverName = document.createElement('span');
  reactionHover.append(reactionHoverImg, reactionHoverName);
  document.body.appendChild(reactionHover);
  let reactionHoverOwner = null;

  function hideReactionHover() {
    reactionHoverOwner = null;
    reactionHover.hidden = true;
    reactionHoverImg.removeAttribute('src');
    reactionHoverName.textContent = '';
  }

  function placeReactionHover(event) {
    const box = reactionHover.getBoundingClientRect();
    const gap = 16;
    let left = event.clientX + gap;
    let top = event.clientY + gap;
    // 碰边就翻到光标另一侧，别把浮层顶出窗口
    if (left + box.width > window.innerWidth - 8) left = event.clientX - gap - box.width;
    if (top + box.height > window.innerHeight - 8) top = event.clientY - gap - box.height;
    reactionHover.style.left = `${Math.max(8, Math.round(left))}px`;
    reactionHover.style.top = `${Math.max(8, Math.round(top))}px`;
  }

  function showReactionHover(img, event) {
    const src = img.currentSrc || img.src;
    if (!src) return;
    if (reactionHoverOwner === img) return;
    reactionHoverOwner = img;
    reactionHoverImg.src = src;
    reactionHoverName.textContent = img.alt || '';
    reactionHover.hidden = false;
    placeReactionHover(event);
  }

  function paintReactionPreview() {
    if (!reactionPreviewEl) return;
    hideReactionHover();
    const themeName = reactionTheme === 'oc' ? '小圆子' : '茶杯';
    const rows = [
      ['food', '投喂', 'food', REACTION_FOOD],
      ['mood', `情绪图·${themeName}`, reactionTheme === 'oc' ? 'oc' : 'teacup', REACTION_MOODS],
    ];
    reactionPreviewEl.replaceChildren();
    for (const [kind, label, dir, items] of rows) {
      const row = document.createElement('div');
      row.className = 'reaction-preview-row';
      row.dataset.reactionKind = kind;
      const caption = document.createElement('span');
      caption.className = 'reaction-preview-label';
      caption.textContent = label;
      const grid = document.createElement('div');
      grid.className = 'reaction-preview-grid';
      for (const [slug, name] of items) {
        const img = document.createElement('img');
        img.src = `./assets/reactions/${dir}/${slug}.png`;
        img.alt = name;
        img.draggable = false;
        img.loading = 'lazy';
        img.decoding = 'async';
        grid.appendChild(img);
      }
      row.append(caption, grid);
      reactionPreviewEl.appendChild(row);
    }
  }

  if (reactionPreviewEl) {
    reactionPreviewEl.addEventListener('mouseover', (event) => {
      const img = event.target;
      if (!img || img.tagName !== 'IMG') return;
      showReactionHover(img, event);
    });
    reactionPreviewEl.addEventListener('mousemove', (event) => {
      if (reactionHoverOwner) placeReactionHover(event);
    });
    reactionPreviewEl.addEventListener('mouseout', (event) => {
      if (event.target === reactionHoverOwner) hideReactionHover();
    });
    // 滚动之后光标没动位，浮层留在原地反而误事，先收起来
    window.addEventListener('scroll', hideReactionHover, true);
    // 先把默认那套图摊开，数据回来后再按保存的主题重画
    paintReactionPreview();
  }
  const mountBtn = view.querySelector('#bubble-mount-btn');
  const mountStatus = view.querySelector('#bubble-mount-status');
  let mountInstalled = false;
  let mountBusy = false;

  let skins = [];
  let groups = [];
  let config = null;
  let followChahuahui = false;
  let activeSurface = surfaceButtons[0]?.dataset.bubbleSurface || 'casual';
  let activeSide = 'me';
  let activeGroup = null; // null = 跟着这一格正在用的那款走
  let activeSub = 'all';

  const findSkin = (id) => skins.find((skin) => skin.id === id) || null;
  const currentId = () => (config && config[activeSurface] ? config[activeSurface][activeSide] : 'plain');

  function setStatus(text) {
    if (statusEl) statusEl.textContent = text || '';
  }

  function paintPickers() {
    for (const btn of surfaceButtons) {
      btn.setAttribute('aria-pressed', String(btn.dataset.bubbleSurface === activeSurface));
    }
    for (const btn of sideButtons) {
      const side = btn.dataset.bubbleSide;
      btn.setAttribute('aria-pressed', String(side === activeSide));
      const now = btn.querySelector('.bubble-side-now');
      if (now) now.textContent = (config && findSkin(config[activeSurface]?.[side])?.label) || '原样';
    }
  }

  function paintFollow() {
    if (followBtn) {
      followBtn.classList.toggle('on', followChahuahui);
      followBtn.setAttribute('aria-checked', String(followChahuahui));
    }
    const linkedCasual = followChahuahui && activeSurface === 'casual';
    if (followNote) {
      followNote.hidden = !linkedCasual;
      if (linkedCasual) {
        const meLabel = findSkin(config?.casual?.me)?.label || '原样';
        const taLabel = findSkin(config?.casual?.ta)?.label || '原样';
        followNote.textContent = `现在闲聊跟着茶话会走：你那一侧和伙伴那一侧都用茶话会此刻穿的。要换就去茶话会换；这儿手挑的「${meLabel}」「${taLabel}」留着，关掉开关就回来。`;
      }
    }
    if (sideTabsEl) sideTabsEl.hidden = linkedCasual;
    if (tabsEl) tabsEl.hidden = linkedCasual;
    if (subTabsEl) subTabsEl.hidden = linkedCasual;
    if (gridEl) gridEl.hidden = linkedCasual;
    if (detailEl) detailEl.hidden = linkedCasual;
  }

  function makeTab(className, label, count, pressed, onClick) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.setAttribute('aria-pressed', String(pressed));
    button.append(document.createTextNode(label));
    const num = document.createElement('em');
    num.textContent = String(count);
    button.append(num);
    button.addEventListener('click', onClick);
    return button;
  }

  function paintGallery() {
    if (!config) return;
    const current = findSkin(currentId()) || skins[0] || null;
    const original = findSkin('plain');
    const shownGroups = groups.filter((group) => skins.some((skin) => skin.group === group.id));
    const group = shownGroups.find((g) => g.id === activeGroup)
      || shownGroups.find((g) => g.id === current?.group)
      || shownGroups[0]
      || null;

    // 大类标签：正在用的那款所在组带一颗小圆点
    tabsEl.replaceChildren();
    for (const g of shownGroups) {
      const count = skins.filter((skin) => skin.group === g.id && skin.id !== 'plain').length;
      const button = makeTab('skin-tab', g.label, count, group && g.id === group.id, () => {
        if (g.id === group?.id && activeSub === 'all' && activeGroup === g.id) return;
        activeGroup = g.id;
        activeSub = 'all';
        paintGallery();
      });
      if (g.id === group?.id) button.classList.add('on');
      if (current && current.id !== 'plain' && current.group === g.id) {
        const dot = document.createElement('span');
        dot.className = 'skin-tab-dot';
        dot.title = '这一处正在用';
        button.append(dot);
      }
      tabsEl.append(button);
    }

    const groupSkins = group ? skins.filter((skin) => skin.group === group.id && skin.id !== 'plain') : [];
    const subs = Array.isArray(group?.subs) ? group.subs : [];

    // 插画装饰的小类：全部 + 各小类（只留款数 > 0 的）
    subTabsEl.replaceChildren();
    if (subs.length) {
      const rows = [{ id: 'all', label: '全部', count: groupSkins.length }]
        .concat(subs.map((sub) => ({
          id: sub.id,
          label: sub.label,
          count: groupSkins.filter((skin) => skin.sub === sub.id).length,
        })))
        .filter((row) => row.id === 'all' || row.count > 0);
      const activeSubId = rows.some((row) => row.id === activeSub) ? activeSub : 'all';
      activeSub = activeSubId;
      for (const row of rows) {
        const button = makeTab('skin-subtab', row.label, row.count, row.id === activeSubId, () => {
          if (row.id === activeSub) return;
          activeSub = row.id;
          paintGallery();
        });
        if (row.id === activeSubId) button.classList.add('on');
        subTabsEl.append(button);
      }
    }

    // 样张网格：每格一枚真渲染的小气泡 + 名字。第一格永远是「原版」，点一下就不换气泡
    const shown = activeSub === 'all' ? groupSkins : groupSkins.filter((skin) => skin.sub === activeSub);
    const gridSkins = original ? [original, ...shown] : shown;
    const isTa = activeSide === 'ta';
    gridEl.replaceChildren();
    for (const skin of gridSkins) {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'skin-tile';
      tile.setAttribute('aria-pressed', String(skin.id === currentId()));
      tile.title = `${skin.label}：${skin.hint}`;
      if (skin.id === currentId()) tile.classList.add('on');

      const sample = document.createElement('span');
      sample.className = 'skin-sample';
      const bubble = document.createElement('span');
      bubble.className = `skin-sample-bubble ${isTa ? 'ta' : 'me'}`;
      bubble.textContent = isTa ? '好呀' : '来啦';
      if (skin.id !== 'plain') {
        if (isTa) bubble.dataset.taSkin = skin.id;
        else bubble.dataset.meSkin = skin.id;
      }
      sample.append(bubble);

      const name = document.createElement('span');
      name.className = 'skin-tile-name';
      name.textContent = skin.label;
      tile.append(sample, name);
      tile.addEventListener('click', () => choose(skin));
      gridEl.append(tile);
    }

    // 说明只跟选中那款：一行
    if (detailEl) {
      const b = detailEl.querySelector('b');
      const span = detailEl.querySelector('span');
      const selectedVisible = (original && original.id === current?.id) || shown.some((skin) => skin.id === current?.id);
      if (b) b.textContent = current ? (selectedVisible ? current.label : `当前在用：${current.label}`) : '';
      if (span) span.textContent = current?.hint || '';
    }
  }

  function paintAll() {
    paintPickers();
    paintGallery();
    paintFollow();
  }

  function choose(skin) {
    if (!config) return;
    if (followChahuahui && activeSurface === 'casual') return;
    const side = activeSide;
    const surface = activeSurface;
    if (!config[surface] || config[surface][side] === skin.id) return;
    config[surface][side] = skin.id;
    paintAll();
    void save(surface, side);
  }

  async function save(surface, side) {
    const label = findSkin(config?.[surface]?.[side])?.label || '原样';
    setStatus('正在保存…');
    try {
      const response = await hana.api.fetch('/bubble-config', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ config }),
      });
      const payload = await response.json();
      if (!response.ok || !payload || payload.ok !== true) throw new Error((payload && payload.error) || '没保存上');
      config = payload.config || config;
      paintAll();
      setStatus(`已换上「${label}」，窗口里几秒内就换好了。`);
    } catch {
      setStatus('没保存上，再点一次试试。');
      void load(true);
    }
  }

  function paintReaction() {
    for (const btn of reactionButtons) btn.setAttribute('aria-pressed', String(btn.dataset.reactionMode === reactionMode));
    for (const btn of reactionThemeButtons) btn.setAttribute('aria-pressed', String(btn.dataset.reactionTheme === reactionTheme));
    paintReactionPreview();
  }
  async function saveReaction(patch) {
    if (patch.mode !== undefined && patch.mode === reactionMode) return;
    if (patch.moodTheme !== undefined && patch.moodTheme === reactionTheme) return;
    if (patch.mode !== undefined) reactionMode = patch.mode;
    if (patch.moodTheme !== undefined) reactionTheme = patch.moodTheme;
    paintReaction();
    if (reactionStatus) reactionStatus.textContent = '正在保存…';
    try {
      const response = await hana.api.fetch('/reaction-mode', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const payload = await response.json();
      if (!response.ok || !payload || payload.ok !== true) throw new Error('没保存上');
      if (payload.reactionMode) reactionMode = payload.reactionMode;
      if (payload.reactionTheme) reactionTheme = payload.reactionTheme;
      paintReaction();
      if (reactionStatus) reactionStatus.textContent = reactionMode === 'off' ? '已改回原样，窗口里几秒内生效。' : '已保存，闲聊里几秒内生效。';
    } catch {
      if (reactionStatus) reactionStatus.textContent = '没保存上，再点一次试试。';
    }
  }
  for (const btn of reactionButtons) {
    btn.addEventListener('click', () => void saveReaction({ mode: btn.dataset.reactionMode || 'off' }));
  }
  for (const btn of reactionThemeButtons) {
    btn.addEventListener('click', () => void saveReaction({ moodTheme: btn.dataset.reactionTheme || 'teacup' }));
  }

  if (followBtn) {
    followBtn.addEventListener('click', async () => {
      if (followBtn.disabled) return;
      const next = !followChahuahui;
      followBtn.disabled = true;
      if (followStatus) followStatus.textContent = '正在保存…';
      try {
        const response = await hana.api.fetch('/bubble-follow', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ enabled: next }),
        });
        const payload = await response.json();
        if (!response.ok || !payload || payload.ok !== true) throw new Error('没保存上');
        followChahuahui = payload.followChahuahui === true;
        paintAll();
        if (followStatus) followStatus.textContent = followChahuahui
          ? '已打开，闲聊里几秒内就跟着茶话会换。'
          : '已关掉，闲聊回到这儿手挑的皮肤。';
      } catch {
        if (followStatus) followStatus.textContent = '没保存上，再点一次试试。';
      } finally {
        followBtn.disabled = false;
      }
    });
  }

  async function load(silent) {
    if (!silent) setStatus('正在读取…');
    try {
      const response = await hana.api.fetch('/bubble-config');
      const data = await response.json();
      if (!response.ok || !data || data.ok !== true) throw new Error('读取失败');
      skins = Array.isArray(data.skins) ? data.skins : [];
      groups = Array.isArray(data.groups) && data.groups.length
        ? data.groups
        : [...new Set(skins.map((skin) => skin.group))].map((id) => ({ id, label: id }));
      config = data.config || null;
      followChahuahui = data.followChahuahui === true;
      reactionMode = data.reactionMode === 'replace' || data.reactionMode === 'both' ? data.reactionMode : 'off';
      reactionTheme = data.reactionTheme === 'oc' ? 'oc' : 'teacup';
      paintReaction();
      paintAll();
      if (!silent) setStatus('');
    } catch {
      if (!silent) setStatus('读不到气泡设置，刷新页面再试。');
    }
  }

  for (const btn of surfaceButtons) {
    btn.addEventListener('click', () => {
      if (btn.dataset.bubbleSurface === activeSurface) return;
      activeSurface = btn.dataset.bubbleSurface;
      activeGroup = null;
      activeSub = 'all';
      paintAll();
    });
  }
  for (const btn of sideButtons) {
    btn.addEventListener('click', () => {
      if (btn.dataset.bubbleSide === activeSide) return;
      activeSide = btn.dataset.bubbleSide;
      activeGroup = null;
      activeSub = 'all';
      paintAll();
    });
  }

  function paintMount(message) {
    if (!mountBtn) return;
    if (mountBusy) {
      mountBtn.disabled = true;
      mountBtn.textContent = '正在处理…';
    } else {
      mountBtn.disabled = false;
      mountBtn.textContent = mountInstalled ? '从 Hana 卸下气泡效果' : '装进 Hana';
    }
    if (message !== undefined && mountStatus) mountStatus.textContent = message;
  }

  async function loadMount() {
    if (!mountBtn) return;
    try {
      const res = await hana.api.fetch('/bubble-status');
      const data = await res.json();
      if (!res.ok || !data || data.ok !== true) throw new Error('status');
      mountInstalled = data.installed === true;
      const state = data.state || {};
      let note = '';
      if (!mountInstalled) {
        if (state.baseOk && state.patch === 'unsupported') note = '样式已装好，但右键贴表情这版 Hana 认不出，暂时用不了。';
        else if (data.disabled) note = '已经卸下了，重开 Hana 后窗口恢复原样。';
        else if (state.message) note = state.message;
      }
      paintMount(note);
    } catch {
      mountBtn.disabled = true;
      mountBtn.textContent = '暂时看不到状态';
    }
  }

  if (mountBtn) {
    mountBtn.addEventListener('click', async () => {
      if (mountBusy) return;
      mountBusy = true;
      paintMount('正在处理…');
      const goingUninstall = mountInstalled;
      try {
        const res = await hana.api.fetch(goingUninstall ? '/bubble-uninstall' : '/bubble-reinstall', { method: 'POST' });
        const data = await res.json();
        if (!res.ok || !data || data.ok !== true) throw new Error('failed');
        mountInstalled = data.installed === true;
        const state = data.state || {};
        mountBusy = false;
        let msg;
        if (goingUninstall) {
          msg = mountInstalled ? (state.message || '还没卸干净，再点一次试试。') : '已从 Hana 窗口里卸下，重开 Hana 后完全恢复原样。';
        } else if (mountInstalled) {
          msg = '已装进 Hana，重开 Hana 后气泡和贴表情会生效。';
        } else if (state.baseOk && state.patch === 'unsupported') {
          msg = '样式已装好，但右键贴表情这版 Hana 认不出，暂时用不了。';
        } else {
          msg = state.message || '这次没装上，再点一次试试。';
        }
        paintMount(msg);
      } catch {
        mountBusy = false;
        paintMount('没连上后台，再点一次试试。');
      }
    });
  }

  void load(false);
  void loadMount();
}
