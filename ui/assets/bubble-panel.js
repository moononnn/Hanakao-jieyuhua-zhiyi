// 消息气泡设置（view-bubbles）
// 三处（闲聊 / 聊天 / Code 页）× 两侧（我发的 / 伙伴发的）各挑一款皮肤。
// 皮肤清单和选项来自后端 /bubble-config；改完立即 POST 保存，宿主窗口里的
// modules/zhiyi-bubbles.js 每 8 秒拉一次配置，把 data-zy-* 属性挂到 <html> 上。
import { hana } from './sdk.js';

const view = document.querySelector('#view-bubbles');
if (view) {
  const statusEl = view.querySelector('#bubble-status');
  const picks = [...view.querySelectorAll('.bubble-pick')];
  let skins = [];
  let config = null;

  function setStatus(text) {
    if (statusEl) statusEl.textContent = text || '';
  }

  function skinLabel(id) {
    const skin = skins.find((s) => s.id === id);
    return skin ? skin.label : '原样';
  }

  function paint() {
    if (!config) return;
    for (const pick of picks) {
      const [surface, side] = (pick.dataset.bubbleSlot || '').split('-');
      const id = (config[surface] && config[surface][side]) || 'plain';
      const nameEl = pick.querySelector('.bubble-pick-name');
      if (nameEl) nameEl.textContent = skinLabel(id);
      for (const btn of pick.querySelectorAll('.bubble-opt')) {
        btn.setAttribute('aria-pressed', btn.dataset.skin === id ? 'true' : 'false');
      }
    }
  }

  function fillLists() {
    for (const pick of picks) {
      const list = pick.querySelector('.bubble-pick-list');
      if (!list) continue;
      list.textContent = '';
      for (const skin of skins) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'bubble-opt';
        btn.dataset.skin = skin.id;
        btn.setAttribute('aria-pressed', 'false');
        btn.textContent = skin.label;
        if (skin.hint) btn.title = skin.hint;
        btn.addEventListener('click', () => choose(pick, skin.id));
        list.appendChild(btn);
      }
    }
  }

  async function save() {
    setStatus('正在保存…');
    try {
      const response = await hana.api.fetch('/bubble-config', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ config }),
      });
      const payload = await response.json();
      if (!response.ok || !payload || payload.ok !== true) throw new Error((payload && payload.error) || '没保存上');
      config = payload.config;
      paint();
      setStatus('已保存，窗口里几秒内就换好。');
    } catch (error) {
      setStatus((error && error.message) || '没保存上，再点一次试试。');
    }
  }

  function choose(pick, skinId) {
    if (!config) return;
    const [surface, side] = (pick.dataset.bubbleSlot || '').split('-');
    if (!surface || !side || !config[surface]) return;
    pick.open = false;
    if (config[surface][side] === skinId) return;
    config[surface][side] = skinId;
    paint();
    void save();
  }

  async function load() {
    setStatus('正在读取…');
    try {
      const response = await hana.api.fetch('/bubble-config');
      const data = await response.json();
      if (!response.ok || !data || data.ok !== true) throw new Error('读取失败');
      skins = Array.isArray(data.skins) ? data.skins : [];
      config = data.config;
      fillLists();
      paint();
      setStatus('');
    } catch {
      setStatus('读不到气泡设置，刷新页面再试。');
    }
  }

  // 同一时间只开一个选择列表，免得六个都摊着
  view.addEventListener('toggle', (event) => {
    const target = event.target;
    if (!(target instanceof HTMLDetailsElement) || !target.open) return;
    for (const other of picks) {
      if (other !== target && other.open) other.open = false;
    }
  }, true);

  void load();
}
