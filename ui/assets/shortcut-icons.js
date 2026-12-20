// 快捷图标设置（view-shortcut-icons）
// 桌面 / 开始菜单 / 任务栏里指向 HanaAgent.exe 的快捷方式，点一款就统一换图标。
// 实际读写 .lnk 在 assets/exec/zhiyi-shortcut-icons.mjs，经 /shortcut-icons 路由来回。
import { hana } from './sdk.js';

const view = document.querySelector('#view-shortcut-icons');
if (view) {
  const grid = view.querySelector('#shortcut-icon-grid');
  const foundEl = view.querySelector('#shortcut-icon-found');
  const statusEl = view.querySelector('#shortcut-icon-status');
  const ICONS = [
    { id: 'orchid', name: '兰' },
    { id: 'classic', name: '经典' },
    { id: 'plum', name: '梅' },
    { id: 'bot', name: 'Bot' },
  ];
  const PLACE_ORDER = ['desktop', 'taskbar', 'start'];
  const PLACE_NAME = { desktop: '桌面', taskbar: '任务栏', start: '开始菜单' };
  let current = null;
  let mixed = false;
  let shortcuts = [];
  let loaded = false;
  let busy = false;

  function describeFound() {
    if (!shortcuts.length) return '桌面、开始菜单和任务栏里都还没找到 Hana 的快捷方式。';
    const counts = {};
    for (const item of shortcuts) counts[item.place] = (counts[item.place] || 0) + 1;
    const parts = PLACE_ORDER.filter((p) => counts[p]).map((p) => `${PLACE_NAME[p]} ${counts[p]} 个`);
    return `已找到 ${shortcuts.length} 个 Hana 快捷方式：${parts.join('、')}`;
  }

  function paint() {
    grid.replaceChildren();
    for (const icon of ICONS) {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'shortcut-icon-tile';
      tile.disabled = busy;
      const on = current === icon.id;
      tile.setAttribute('aria-pressed', String(on));
      if (on) tile.classList.add('on');
      const img = document.createElement('img');
      img.src = `./assets/shortcut-icons/${icon.id}.png`;
      img.alt = '';
      img.draggable = false;
      const label = document.createElement('span');
      label.className = 'shortcut-icon-name';
      label.textContent = icon.name;
      tile.append(img, label);
      tile.addEventListener('click', () => void choose(icon));
      grid.append(tile);
    }
    if (foundEl) {
      if (!loaded) foundEl.textContent = '';
      else if (mixed && !current) foundEl.textContent = `${describeFound()}；现在几处用的图标不一样，点一款就统一换过来。`;
      else foundEl.textContent = describeFound();
    }
  }

  async function choose(icon) {
    if (busy || current === icon.id) return;
    busy = true;
    paint();
    if (statusEl) statusEl.textContent = `正在换成「${icon.name}」…`;
    try {
      const response = await hana.api.fetch('/shortcut-icons/apply', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: icon.id }),
      });
      const data = await response.json();
      if (!response.ok || !data || data.ok !== true) throw new Error((data && data.error) || 'failed');
      current = data.current || icon.id;
      mixed = data.mixed === true;
      shortcuts = Array.isArray(data.shortcuts) ? data.shortcuts : [];
      if (statusEl) statusEl.textContent = `已换成「${icon.name}」，${data.changed || shortcuts.length} 个快捷方式都换好了。`;
    } catch {
      if (statusEl) statusEl.textContent = '没换成，再点一次试试。';
    } finally {
      busy = false;
      paint();
    }
  }

  async function load() {
    if (statusEl) statusEl.textContent = '正在查看快捷方式…';
    try {
      const response = await hana.api.fetch('/shortcut-icons');
      const data = await response.json();
      if (!response.ok || !data || data.ok !== true) throw new Error('load failed');
      current = data.current || null;
      mixed = data.mixed === true;
      shortcuts = Array.isArray(data.shortcuts) ? data.shortcuts : [];
      loaded = true;
      paint();
      if (statusEl) statusEl.textContent = shortcuts.length ? '' : '装上 Hana 的桌面或任务栏快捷方式以后，再来这里挑。';
    } catch {
      if (statusEl) statusEl.textContent = '没读到快捷方式，刷新页面再试。';
    }
  }

  paint();
  void load();
}
