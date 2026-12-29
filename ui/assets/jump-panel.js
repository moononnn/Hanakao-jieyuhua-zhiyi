// 下载进度设置（view-download）
// 判断「点下好咯跳回下载窗口」这条跳转通道在不在：
//   - 装了提个醒：直接用它的渲染层导航器
//   - 没装：这里一键给 Hana 窗口装一份知意自己的等价补丁
import { hana } from './sdk.js';

const view = document.querySelector('#view-download');
if (view) {
  const titleEl = view.querySelector('#download-jump-state-title');
  const descEl = view.querySelector('#download-jump-desc');
  const btn = view.querySelector('#download-jump-btn');
  const statusEl = view.querySelector('#download-jump-status');
  const styleGrid = view.querySelector('#download-style-grid');
  const styleStatus = view.querySelector('#download-style-status');
  let busy = false;
  let ready = false;
  let styles = [];
  let currentStyle = 'sakura';
  let styleBusy = false;

  function paintStyles(note) {
    if (!styleGrid) return;
    styleGrid.replaceChildren();
    for (const item of styles) {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'dl-style-tile';
      tile.setAttribute('role', 'radio');
      tile.setAttribute('aria-checked', String(item.id === currentStyle));

      const name = document.createElement('span');
      name.className = 'dl-style-name';
      name.append(document.createTextNode(item.label || item.id));
      if (item.isDefault) {
        const tag = document.createElement('em');
        tag.textContent = '默认';
        name.append(tag);
      }

      const samples = document.createElement('span');
      samples.className = 'dl-style-samples';
      for (const [caption, text] of [
        ['下着', item.samples?.downloading || ''],
        ['停住', item.samples?.stalled || ''],
        ['下完', item.samples?.done || ''],
      ]) {
        const row = document.createElement('span');
        row.className = 'dl-sample';
        const label = document.createElement('b');
        label.textContent = caption;
        const sample = document.createElement('span');
        sample.textContent = text;
        row.append(label, sample);
        samples.append(row);
      }

      const hint = document.createElement('span');
      hint.className = 'dl-style-hint';
      hint.textContent = item.hint || '';
      tile.append(name, samples, hint);
      tile.addEventListener('click', () => { void chooseStyle(item.id); });
      styleGrid.append(tile);
    }
    if (styleStatus) styleStatus.textContent = note || '';
  }

  async function loadStyles() {
    if (!styleGrid) return;
    try {
      const res = await hana.api.fetch('/download-style');
      const data = await res.json();
      if (!res.ok || !data || data.ok !== true) throw new Error('style');
      styles = Array.isArray(data.styles) ? data.styles : [];
      currentStyle = data.style || 'sakura';
      paintStyles('');
    } catch {
      if (styleStatus) styleStatus.textContent = '暂时读不到样式列表，刷新页面再试。';
    }
  }

  async function chooseStyle(id) {
    if (styleBusy || !id || id === currentStyle) return;
    const previous = currentStyle;
    styleBusy = true;
    currentStyle = id;
    paintStyles('正在保存…');
    try {
      const res = await hana.api.fetch('/download-style', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ style: id }),
      });
      const data = await res.json();
      if (!res.ok || !data || data.ok !== true) throw new Error('save');
      currentStyle = data.style || id;
      if (Array.isArray(data.styles) && data.styles.length) styles = data.styles;
      const label = styles.find((item) => item.id === currentStyle)?.label || currentStyle;
      paintStyles(`已换成「${label}」；正好在下东西的话，下一次跳字就换过来。`);
    } catch {
      currentStyle = previous;
      paintStyles('没保存上，再点一次试试。');
    } finally {
      styleBusy = false;
    }
  }

  function paint(data, note) {
    const ok = data?.ok === true;
    const bundles = data?.bundlesReady === true;
    const borrowed = data?.mode === 'tigexing' || (ok && data?.borrowedFromTigexing);
    ready = ok;
    if (titleEl) {
      if (ok && borrowed) titleEl.textContent = '已经能跳了（借的是提个醒那条通道）';
      else if (ok) titleEl.textContent = '跳转补丁已经装好';
      else if (bundles) titleEl.textContent = '跳转通道在，只差知意这一步';
      else if (data?.unsupported) titleEl.textContent = '这版 Hana 认不出跳转补丁该打在哪';
      else titleEl.textContent = '跳转补丁还没装';
    }
    if (descEl) {
      if (ok && borrowed) descEl.textContent = '提个醒的跳转补丁已经把 Hana 的会话导航器挂好了。下完点输入栏那行「下好咯」，就会切回下载的那段对话；Code 页的下载会切到 Code 页。刚装好要重启一次 Hana 窗口才生效。';
      else if (ok) descEl.textContent = '下完点输入栏那行「下好咯」，就会切回下载的那段对话；Code 页的下载会切到 Code 页。刚装好要重启一次 Hana 窗口才生效。';
      else if (bundles) descEl.textContent = 'Hana 里的跳转通道已经就位，重新打开一次知意就会自动把最后那步补上；没动静就点右边。';
      else if (data?.unsupported) descEl.textContent = '知意找不到这版 Hana 里挂导航器的位置，装不了。点「下好咯」仍然会收走那行字，只是不会跳窗口。';
      else descEl.textContent = '装上之后，在别的窗口看到「下好咯」点一下，就能切回正在下载的那段对话，不再自己翻窗口。装完要重启一次 Hana 才生效。';
    }
    if (btn) {
      btn.disabled = busy || data?.unsupported === true;
      if (busy) btn.textContent = '正在处理…';
      else if (ok) btn.textContent = '重新装一下';
      else if (data?.unsupported) btn.textContent = '装不了';
      else btn.textContent = '安装跳转补丁';
    }
    if (statusEl) statusEl.textContent = note || (ok ? '已就绪。' : (data?.message || ''));
  }

  async function load() {
    try {
      const res = await hana.api.fetch('/download-jump-status');
      const data = await res.json();
      if (!res.ok || !data) throw new Error('status');
      paint(data);
    } catch {
      paint({}, '暂时读不到状态，刷新页面再试。');
    }
  }

  if (btn) {
    btn.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      paint({ ok: ready }, '正在安装…');
      try {
        const res = await hana.api.fetch('/download-jump-install', { method: 'POST' });
        const data = await res.json();
        if (!res.ok || !data) throw new Error('install');
        busy = false;
        paint(data, data.ok ? '装好了，重启 Hana 后点「下好咯」就能跳回窗口。' : (data.message || data.error || '这次没装上，再点一次试试。'));
      } catch {
        busy = false;
        paint({ ok: ready }, '没连上后台，再点一次试试。');
      }
    });
  }

  void load();
  void loadStyles();
}
