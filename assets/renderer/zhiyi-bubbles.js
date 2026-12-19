/*
 * 知意 · 消息气泡（渲染层属性同步）
 *
 * 由知意安装进 renderer：<script src="modules/zhiyi-bubbles.js" data-zhiyi-bubbles="1">
 * 配合 themes/zhiyi-bubbles.css 使用：样式表只认 <html> 上的六枚属性
 *   data-zy-casual-me / -ta、data-zy-chat-me / -ta、data-zy-code-me / -ta
 * 本脚本每 8 秒向知意要一次当前配置，把这六枚属性挂上去 / 摘掉。
 * 只读配置，不扫 DOM，不碰聊天内容。
 */
(function () {
  var API = '/api/apps/jiegehua-zhiyi/routes/bubble-runtime';
  var ATTRS = [
    'data-zy-casual-me', 'data-zy-casual-ta',
    'data-zy-chat-me', 'data-zy-chat-ta',
    'data-zy-code-me', 'data-zy-code-ta'
  ];
  var AUTH = { origin: null, token: null };

  function refreshAuth() {
    var bridge = window.hana || window.platform;
    function unavailable() { AUTH.origin = null; AUTH.token = null; return false; }
    if (!bridge || typeof bridge.getServerPort !== 'function' || typeof bridge.getServerToken !== 'function') return Promise.resolve(unavailable());
    return Promise.resolve().then(function () {
      return Promise.all([bridge.getServerPort(), bridge.getServerToken()]);
    }).then(function (values) {
      var origin;
      if (typeof values[0] === 'string' && /^https?:\/\//.test(values[0])) {
        var url = new URL(values[0]);
        if (!/^(127\.0\.0\.1|localhost|\[::1\])$/.test(url.hostname)) return unavailable();
        origin = url.origin;
      } else {
        var port = Number(values[0]);
        if (!Number.isInteger(port) || port < 1 || port > 65535) return unavailable();
        origin = 'http://127.0.0.1:' + port;
      }
      if (typeof values[1] !== 'string' || !values[1]) return unavailable();
      AUTH.origin = origin;
      AUTH.token = values[1];
      return true;
    }).catch(unavailable);
  }

  function applyConfig(config) {
    var root = document.documentElement;
    if (!root) return;
    for (var i = 0; i < ATTRS.length; i++) {
      var name = ATTRS[i];
      var surface = name.split('-')[2];
      var side = name.split('-')[3];
      var value = config && config[surface] ? config[surface][side] : '';
      if (typeof value === 'string' && value && value !== 'plain') root.setAttribute(name, value);
      else root.removeAttribute(name);
    }
  }

  function applyReactionMode(mode) {
    var next = (mode === 'replace' || mode === 'both') ? mode : 'off';
    var prev = REACTION_MODE;
    REACTION_MODE = next;
    if (next === 'off') {
      if (prev !== 'off') { stopReactionObserver(); restoreReactionDecorations(); }
      return;
    }
    try { ensureReactionStyle(); } catch (e) { /* ignore */ }
    startReactionObserver();
    if (prev === 'off') scheduleDecorate();
  }

  // ── 闲聊右键回应：茶话会那套图（投喂 8 / 茶杯 18 / 小圆子 18）──
  // 回应按宿主限制存真 emoji（旧短码 zy:… 仍兼容读取）；宿主右键菜单里那排选项的文字
  // 和消息下方的回应徽章，都由本脚本的 MutationObserver 换成对应图。
  var REACTION_MODE = 'off';
  var REACTION_THEME = 'teacup';
  function applyReactionTheme(theme) { REACTION_THEME = theme === 'oc' ? 'oc' : 'teacup'; }
  var REACTION_BASE = (function () {
    try {
      var s = document.currentScript && document.currentScript.src;
      if (s && s.indexOf('modules/') >= 0) return s.replace(/modules\/[^/]+$/, 'themes/zy-reactions/');
    } catch (e) { /* ignore */ }
    return 'themes/zy-reactions/';
  })();
  var FOOD = [['coffee', '咖啡'], ['tea', '茶'], ['lollipop', '棒棒糖'], ['boba', '奶茶'], ['cookie', '饼干'], ['cake', '蛋糕'], ['strawberry', '草莓'], ['chocolate', '巧克力']];
  var MOODS = [['happy', '开心'], ['love', '喜欢'], ['starry', '星星眼'], ['moved', '感动'], ['drool', '馋'], ['cuddle', '贴贴'], ['shy', '害羞'], ['proud', '得意'], ['giggle', '偷笑'], ['eyeroll', '翻白眼'], ['pout', '撇嘴'], ['speechless', '无语'], ['cracked', '裂开'], ['grumpy', '气鼓鼓'], ['sweat', '冒汗'], ['scared', '害怕'], ['guilty', '心虚'], ['confused', '疑惑']];

  var FOOD_EMOJI = { coffee: '☕', tea: '🍵', lollipop: '🍭', boba: '🧋', cookie: '🍪', cake: '🍰', strawberry: '🍓', chocolate: '🍫' };
  var MOOD_EMOJI = { happy: '😄', love: '🥰', starry: '🤩', moved: '🥹', drool: '🤤', cuddle: '🫂', shy: '😳', proud: '😎', giggle: '🤭', eyeroll: '🙄', pout: '😗', speechless: '😶', cracked: '🤯', grumpy: '😤', sweat: '😅', scared: '😨', guilty: '😬', confused: '🤔' };
  // 伙伴（agent）自己贴表情时用的是普通 emoji，这边把常见的对到茶话会那 18 个情绪图
  var MOOD_ALIASES = {
    '❤': 'love', '💗': 'love', '💓': 'love', '💕': 'love', '🥰': 'love', '😍': 'love', '😘': 'love', '😻': 'love',
    '😂': 'giggle', '🤣': 'giggle', '😆': 'giggle', '🤭': 'giggle',
    '😁': 'happy', '😊': 'happy', '☺': 'happy', '😄': 'happy', '😃': 'happy', '😀': 'happy', '🙂': 'happy',
    '🤩': 'starry', '✨': 'starry', '🌟': 'starry',
    '🥹': 'moved', '🥺': 'moved', '😢': 'moved', '😭': 'moved',
    '🤤': 'drool', '😋': 'drool',
    '🫂': 'cuddle', '🤗': 'cuddle',
    '😳': 'shy',
    '😎': 'proud', '😏': 'proud', '😌': 'proud',
    '🙄': 'eyeroll',
    '😗': 'pout', '😒': 'pout', '😕': 'pout',
    '😶': 'speechless', '😑': 'speechless',
    '🤯': 'cracked', '😱': 'cracked',
    '😤': 'grumpy', '😠': 'grumpy', '😡': 'grumpy',
    '😅': 'sweat', '😓': 'sweat',
    '😨': 'scared', '😰': 'scared',
    '😬': 'guilty',
    '🤔': 'confused',
    '🥹': 'moved'
  };
  function normEmoji(v) { return String(v || '').replace(/\uFE0F/g, ''); }
  function slugOfEmoji(emoji, allowAlias) {
    var e = String(emoji || '');
    for (var k in FOOD_EMOJI) if (FOOD_EMOJI[k] === e) return { dir: 'food', slug: k };
    for (var m in MOOD_EMOJI) if (MOOD_EMOJI[m] === e) return { dir: REACTION_THEME === 'oc' ? 'oc' : 'teacup', slug: m };
    if (allowAlias) {
      var n = normEmoji(e);
      var alias = MOOD_ALIASES[n];
      if (alias && MOOD_EMOJI[alias] !== undefined) {
        // 如果 alias 对应的标准 emoji 本身带 VS16 也无所谓，按归一的 key 查
        for (var mm in MOOD_EMOJI) if (normEmoji(MOOD_EMOJI[mm]) === normEmoji(MOOD_EMOJI[alias] || '')) { alias = mm; break; }
        return { dir: REACTION_THEME === 'oc' ? 'oc' : 'teacup', slug: alias };
      }
    }
    return null;
  }
  function reactionUrl(token) {
    var p = String(token || '').split(':');
    if (p.length !== 3 || p[0] !== 'zy') return '';
    var dir = p[1] === 'f' ? 'food' : p[1] === 't' ? 'teacup' : p[1] === 'o' ? 'oc' : '';
    if (!dir || !/^[a-z]+$/.test(p[2])) return '';
    return REACTION_BASE + dir + '/' + p[2] + '.png';
  }
  function reactionUrlForStored(v, allowAlias) {
    var tokenUrl = reactionUrl(v);
    if (tokenUrl) return tokenUrl;
    var hit = slugOfEmoji(v, allowAlias);
    return hit ? REACTION_BASE + hit.dir + '/' + hit.slug + '.png' : '';
  }

  function buildReactionRows(e, setEmoji) {
    var cur = ((e && e.reactions) || []).filter(function (r) { return r && r.actor === 'user'; })[0];
    var curId = cur ? cur.emoji : null;
    function row(label, prefix, items) {
      return { choiceRow: {
        label: label, mode: 'single', selectedId: curId || undefined,
        options: items.map(function (it) {
          var token = 'zy:' + prefix + ':' + it[0];
          var code = prefix === 'f' ? FOOD_EMOJI[it[0]] : MOOD_EMOJI[it[0]];
          return { id: code, label: it[1], visual: token, action: function () { setEmoji(code); } };
        })
      } };
    }
    return [row('投喂', 'f', FOOD), REACTION_THEME === 'oc' ? row('小圆子表情', 'o', MOODS) : row('茶杯表情', 't', MOODS)];
  }

  window.__zyReactions = {
    build: function (e, t, a, setEmoji, orig) {
      if (REACTION_MODE === 'off' || !e || !e.canReact) return null;
      var rows = buildReactionRows(e, setEmoji);
      if (REACTION_MODE === 'replace') {
        var out = [];
        if (a) out.push({ divider: true });
        return out.concat(rows);
      }
      // both：原 emoji 行照旧，再在下面加一组茶话会图
      var base = orig();
      return base.concat([{ divider: true }], rows);
    }
  };

  var RX_STYLE_ID = 'zy-rx-style';
  function ensureReactionStyle() {
    if (document.getElementById(RX_STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = RX_STYLE_ID;
    st.textContent =
      '[data-zy-rx="1"]{position:relative;}' +
      '[data-zy-rx="1"][data-zy-selected="1"]{background:rgba(140,180,120,.22)!important;box-shadow:0 0 0 2px #7fa66b inset!important;border-radius:10px!important;overflow:visible!important;}' +
      '[data-zy-rx="1"][data-zy-selected="1"]::after{content:"✓";position:absolute;top:-5px;right:-5px;width:15px;height:15px;border-radius:50%;background:#7fa66b;color:#fff;font-size:10px;line-height:15px;text-align:center;font-weight:700;box-shadow:0 0 0 1.5px #fff;pointer-events:none;}' +
      '[data-reaction-badge][data-zy-rx="1"]{width:auto!important;height:auto!important;font-size:18px!important;background:transparent!important;}' +
      '#zy-rx-big{position:fixed;z-index:2147483647;pointer-events:none;display:none;flex-direction:column;align-items:center;gap:4px;padding:8px 10px 6px;border-radius:12px;background:#fffdf7;box-shadow:0 6px 20px rgba(60,50,30,.22);border:1px solid rgba(120,100,70,.18);}';
    (document.head || document.documentElement).appendChild(st);
  }
  function getRxTip() {
    var tip = document.getElementById('zy-rx-big');
    if (tip) return tip;
    tip = document.createElement('div');
    tip.id = 'zy-rx-big';
    var ti = document.createElement('img');
    ti.id = 'zy-rx-big-img';
    ti.draggable = false;
    ti.style.width = '76px'; ti.style.height = '76px'; ti.style.objectFit = 'contain';
    var tn = document.createElement('span');
    tn.id = 'zy-rx-big-name';
    tn.style.fontSize = '12px'; tn.style.color = '#5b4a38';
    tip.appendChild(ti); tip.appendChild(tn);
    document.body.appendChild(tip);
    return tip;
  }
  function showRxTip(parent, token) {
    try {
      var url = reactionUrl(token);
      if (!url) return;
      var tip = getRxTip();
      var ti = tip.querySelector('#zy-rx-big-img');
      var tn = tip.querySelector('#zy-rx-big-name');
      ti.src = url;
      tn.textContent = parent.getAttribute('title') || parent.getAttribute('aria-label') || '';
      tip.style.display = 'flex';
      var r = parent.getBoundingClientRect();
      var tw = 108, th = 112;
      var left = r.left + r.width / 2 - tw / 2;
      var top = r.top - th - 8;
      if (top < 6) top = r.bottom + 8;
      if (left < 6) left = 6;
      if (left + tw > window.innerWidth - 6) left = window.innerWidth - tw - 6;
      tip.style.left = Math.round(left) + 'px';
      tip.style.top = Math.round(top) + 'px';
    } catch (e) { /* ignore */ }
  }
  function hideRxTip() {
    var tip = document.getElementById('zy-rx-big');
    if (tip) tip.style.display = 'none';
  }
  function restoreReactionDecorations() {
    hideRxTip();
    try {
      var st = document.getElementById('zy-rx-style');
      if (st && st.parentElement) st.parentElement.removeChild(st);
    } catch (e) { /* ignore */ }
    try {
      var badges = document.querySelectorAll('[data-reaction-badge][data-zy-rx="1"]');
      for (var i = 0; i < badges.length; i++) {
        var b = badges[i];
        var raw = b.getAttribute('data-zy-emoji') || '';
        b.innerHTML = '';
        if (raw) b.textContent = raw;
        b.removeAttribute('data-zy-rx');
        b.removeAttribute('data-zy-emoji');
      }
    } catch (e) { /* ignore */ }
    try {
      var opts = document.querySelectorAll('[data-zy-token]');
      for (var j = 0; j < opts.length; j++) {
        var o = opts[j];
        if (o.getAttribute('data-zy-rx') === '1') {
          var img = o.querySelector('img');
          if (img && img.parentElement === o) img.remove();
          o.removeAttribute('data-zy-rx');
          o.removeAttribute('data-zy-token');
          o.removeAttribute('data-zy-selected');
        }
      }
    } catch (e) { /* ignore */ }
  }
  function decorateReactions() {
    if (REACTION_MODE === 'off') return;
    ensureReactionStyle();
    // 菜单选项：我们 hook 的 visual 是纯文本短码，React 直接写成文本节点 —— 把短码文本换成图
    try {
      var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
      var textNodes = [];
      var tn;
      while ((tn = walker.nextNode())) {
        var v = (tn.nodeValue || '').trim();
        if (/^zy:[fto]:[a-z]+$/.test(v)) textNodes.push(tn);
      }
      for (var i = 0; i < textNodes.length; i++) {
        var node = textNodes[i];
        var t = (node.nodeValue || '').trim();
        var url = reactionUrl(t);
        if (!url) continue;
        var parent = node.parentElement;
        if (!parent || parent.getAttribute('data-zy-rx') === '1') continue;
        parent.setAttribute('data-zy-rx', '1');
        parent.setAttribute('data-zy-token', t);
        var img = document.createElement('img');
        img.src = url; img.alt = parent.getAttribute('title') || parent.getAttribute('aria-label') || ''; img.draggable = false;
        img.style.width = '24px'; img.style.height = '24px'; img.style.objectFit = 'contain'; img.style.display = 'block';
        node.nodeValue = '';
        parent.insertBefore(img, parent.firstChild);
        // 按组控制列数：投喂一行 8，其余 9 列两行
        try {
          var holder = parent.closest('[style*="--menu-choice-columns"]');
          if (holder) holder.style.setProperty('--menu-choice-columns', t.split(':')[1] === 'f' ? '8' : '9');
        } catch (e) { /* ignore */ }
        if (!parent.getAttribute('data-zy-hover')) {
          parent.setAttribute('data-zy-hover', '1');
          parent.addEventListener('mouseenter', function () { var el = this; showRxTip(el, el.getAttribute('data-zy-token')); });
          parent.addEventListener('mouseleave', hideRxTip);
          parent.addEventListener('click', hideRxTip);
        }
      }
    } catch (e) { /* ignore */ }
    // 选中态同步（aria-checked / data-state）
    try {
      var opts = document.querySelectorAll('[data-zy-token]');
      for (var k = 0; k < opts.length; k++) {
        var o = opts[k];
        var sel = o.getAttribute('aria-checked') === 'true' || o.getAttribute('data-state') === 'checked' || o.getAttribute('data-state') === 'on';
        if (sel) o.setAttribute('data-zy-selected', '1'); else o.removeAttribute('data-zy-selected');
      }
    } catch (e) { /* ignore */ }
    // 消息下面的回应徽章 → 图（按存下来的 emoji 映射，切主题时跟着换）
    var badges = document.querySelectorAll('[data-reaction-badge]');
    for (var j = 0; j < badges.length; j++) {
      var b = badges[j];
      var bt = b.getAttribute('data-zy-emoji');
      var row = null; try { row = b.closest('[data-reaction-badge-row]'); } catch (e0) {}
      // side === 'user' 的行（对方消息）里显示的是伙伴贴的表情，允许把普通 emoji 对成情绪图
      var allowAlias = !!(row && row.getAttribute('data-reaction-side') === 'user');
      if (!bt) {
        var raw = (b.textContent || '').trim();
        if (!slugOfEmoji(raw, allowAlias)) continue;
        bt = raw;
        b.setAttribute('data-zy-rx', '1');
        b.setAttribute('data-zy-emoji', bt);
        b.innerHTML = '';
        var bi = document.createElement('img');
        bi.src = reactionUrlForStored(bt, allowAlias); bi.alt = b.getAttribute('aria-label') || bt; bi.draggable = false;
        bi.style.width = '1.6em'; bi.style.height = '1.6em'; bi.style.objectFit = 'contain'; bi.style.display = 'block';
        b.appendChild(bi);
      } else {
        var im = b.querySelector('img');
        var want = reactionUrlForStored(bt, allowAlias);
        if (im && want && im.getAttribute('src') !== want) im.src = want;
      }
    }
  }

  // 监听只在贴表情开着时挂上；改动静止后节流到一帧一次，画完把自身改动产生的记录清掉。
  var mo = null;
  var decorateQueued = false;
  function scheduleDecorate() {
    if (decorateQueued || REACTION_MODE === 'off') return;
    decorateQueued = true;
    var run = function () {
      decorateQueued = false;
      if (REACTION_MODE === 'off') return;
      try { decorateReactions(); } catch (e) { /* ignore */ }
      try { if (mo) mo.takeRecords(); } catch (e) { /* ignore */ }
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
    else setTimeout(run, 16);
  }
  function mutationTick() {
    if (REACTION_MODE === 'off') return;
    scheduleDecorate();
  }
  function startReactionObserver() {
    if (mo || typeof MutationObserver === 'undefined') return;
    if (!document.body) {
      if (!startReactionObserver.waiting) {
        startReactionObserver.waiting = true;
        document.addEventListener('DOMContentLoaded', function () {
          startReactionObserver.waiting = false;
          if (REACTION_MODE === 'off') return;
          startReactionObserver();
          scheduleDecorate();
        }, { once: true });
      }
      return;
    }
    mo = new MutationObserver(mutationTick);
    mo.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['aria-checked', 'data-state', 'class'] });
  }
  function stopReactionObserver() {
    decorateQueued = false;
    if (!mo) return;
    try { mo.disconnect(); } catch (e) { /* ignore */ }
    mo = null;
  }

  function poll() {
    if (typeof document !== 'undefined' && document.hidden) return;
    refreshAuth().then(function (ready) {
      if (!ready) return null;
      return window.fetch(AUTH.origin + API + '?token=' + encodeURIComponent(AUTH.token || ''), {
        method: 'GET',
        headers: { Authorization: 'Bearer ' + AUTH.token },
        credentials: 'include',
        cache: 'no-store'
      });
    }).then(function (r) { return r && r.ok ? r.json() : null; })
      .then(function (data) { if (data && data.ok) { applyConfig(data.config || {}); applyReactionTheme(data.reactionTheme); applyReactionMode(data.reactionMode); if (REACTION_MODE !== 'off') scheduleDecorate(); } })
      .catch(function () {});
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', poll, { once: true });
  else poll();
  setInterval(poll, 8000);
  window.addEventListener('focus', poll);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(); });
})();
