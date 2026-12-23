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

  // ── 闲聊气泡跟着茶话会：开关开着时，闲聊那两枚改挂茶话会此刻穿的皮肤 ──
  // 伙伴身份从闲聊面板读：先认选中的伙伴条按钮，再认顶部胶囊的名字对 /api/agents；
  // 茶话会那边 60 秒一次（加切窗口、换伙伴立即拉），只用它自己的现成接口。
  var LAST_CONFIG = null;
  var KNOWN_SKINS = null;
  var FOLLOW = false;
  var FOLLOW_STATE = {
    her: undefined,
    partners: {},
    activeId: '',
    agents: null,
    agentsAt: 0,
    loading: false,
    pending: false,
    req: 0,
    timer: null
  };

  function isKnownSkin(id) {
    if (typeof id !== 'string' || !id) return false;
    if (!KNOWN_SKINS) return id === 'plain' || /^[a-z0-9-]+$/.test(id);
    return KNOWN_SKINS[id] === true;
  }

  function effectiveConfig(base) {
    var cfg = { casual: {}, chat: {}, code: {} };
    var source = base && typeof base === 'object' ? base : {};
    for (var s = 0; s < 3; s++) {
      var surface = s === 0 ? 'casual' : (s === 1 ? 'chat' : 'code');
      var one = source[surface] && typeof source[surface] === 'object' ? source[surface] : {};
      cfg[surface] = { me: one.me || 'plain', ta: one.ta || 'plain' };
    }
    if (FOLLOW) {
      var me = cfg.casual.me;
      var ta = cfg.casual.ta;
      if (FOLLOW_STATE.her !== undefined) me = FOLLOW_STATE.her;
      var pid = FOLLOW_STATE.activeId;
      if (pid && Object.prototype.hasOwnProperty.call(FOLLOW_STATE.partners, pid)) {
        ta = FOLLOW_STATE.partners[pid];
      }
      cfg.casual = { me: me, ta: ta };
    }
    return cfg;
  }

  function authFetchJson(path) {
    return refreshAuth().then(function (ready) {
      if (!ready) throw new Error('no-auth');
      return window.fetch(AUTH.origin + path, {
        method: 'GET',
        headers: { Authorization: 'Bearer ' + AUTH.token },
        credentials: 'include',
        cache: 'no-store'
      });
    }).then(function (r) {
      if (!r || !r.ok) throw new Error('http');
      return r.json();
    });
  }

  function readCapsuleNames() {
    var names = [];
    try {
      var buttons = document.querySelectorAll('[data-casual-agent-capsule] button');
      if (!buttons || !buttons.length) return names;
      var btn = buttons[0];
      var title = btn.getAttribute ? btn.getAttribute('title') : '';
      var text = btn.textContent || '';
      var list = [title, text];
      for (var i = 0; i < list.length; i++) {
        var v = String(list[i] || '').trim();
        if (v && v.length <= 80 && names.indexOf(v) === -1) names.push(v);
      }
    } catch (e) { /* ignore */ }
    return names;
  }

  function findAgentByNames(names) {
    var agents = FOLLOW_STATE.agents;
    if (!agents || !agents.length) return '';
    for (var n = 0; n < names.length; n++) {
      for (var i = 0; i < agents.length; i++) {
        var a = agents[i];
        if (!a || !a.id) continue;
        var label = String(a.name || a.displayName || '').trim();
        if (label && label === names[n]) return a.id;
      }
    }
    return '';
  }

  function readActiveCasualAgentId() {
    try {
      var active = document.querySelectorAll('[data-casual-agent-id][data-active="true"]');
      if (active && active.length) {
        var el = active[0];
        var id = el.getAttribute ? el.getAttribute('data-casual-agent-id') : '';
        if (!id && el.dataset) id = el.dataset.casualAgentId || '';
        id = String(id || '').trim();
        if (id) return id;
      }
    } catch (e) { /* ignore */ }
    var byName = findAgentByNames(readCapsuleNames());
    if (byName) return byName;
    var agents = FOLLOW_STATE.agents || [];
    var enabled = [];
    for (var i = 0; i < agents.length; i++) {
      if (agents[i] && agents[i].casualChatEnabled === true) enabled.push(agents[i].id);
    }
    if (enabled.length === 1) return enabled[0];
    return FOLLOW_STATE.activeId || '';
  }

  function startFollowTimer() {
    if (FOLLOW_STATE.timer) return;
    FOLLOW_STATE.timer = setInterval(function () {
      if (!FOLLOW || (typeof document !== 'undefined' && document.hidden)) return;
      fetchFollowNow();
    }, 60000);
  }

  function stopFollowTimer() {
    if (!FOLLOW_STATE.timer) return;
    try { clearInterval(FOLLOW_STATE.timer); } catch (e) { /* ignore */ }
    FOLLOW_STATE.timer = null;
  }

  function fetchFollowNow() {
    if (!FOLLOW) return;
    if (FOLLOW_STATE.loading) { FOLLOW_STATE.pending = true; return; }
    FOLLOW_STATE.loading = true;
    var req = ++FOLLOW_STATE.req;
    var needAgents = !FOLLOW_STATE.agents || (Date.now() - FOLLOW_STATE.agentsAt > 300000);
    var first = needAgents
      ? authFetchJson('/api/agents').then(function (data) {
          var list = data && Array.isArray(data.agents) ? data.agents : [];
          if (list.length) { FOLLOW_STATE.agents = list; FOLLOW_STATE.agentsAt = Date.now(); }
          return list;
        }).catch(function () { return FOLLOW_STATE.agents || []; })
      : Promise.resolve(FOLLOW_STATE.agents || []);
    first.then(function () {
      if (req !== FOLLOW_STATE.req) return null;
      var id = readActiveCasualAgentId();
      FOLLOW_STATE.activeId = id;
      var herReq = authFetchJson('/api/apps/chahuahui/routes/partners').then(function (data) {
        if (req !== FOLLOW_STATE.req) return;
        var skin = data && typeof data.bubbleSkin === 'string' ? data.bubbleSkin : '';
        if (skin) FOLLOW_STATE.her = isKnownSkin(skin) ? skin : 'plain';
      }).catch(function () { /* 连不上就按手挑的来 */ });
      var partnerReq = id
        ? authFetchJson('/api/apps/chahuahui/routes/bubble-skin/partner/' + encodeURIComponent(id)).then(function (data) {
            if (req !== FOLLOW_STATE.req) return;
            var skin = data && typeof data.skin === 'string' ? data.skin : '';
            FOLLOW_STATE.partners[id] = skin && isKnownSkin(skin) ? skin : 'plain';
          }).catch(function () { /* 这侧按手挑的来 */ })
        : Promise.resolve();
      return Promise.all([herReq, partnerReq]);
    }).then(function () {
      if (req !== FOLLOW_STATE.req) return;
      FOLLOW_STATE.loading = false;
      if (LAST_CONFIG) applyConfig(LAST_CONFIG);
      if (FOLLOW_STATE.pending) {
        FOLLOW_STATE.pending = false;
        setTimeout(function () { if (FOLLOW) fetchFollowNow(); }, 0);
      }
    }).catch(function () {
      if (req === FOLLOW_STATE.req) FOLLOW_STATE.loading = false;
    });
  }

  function syncFollow(force) {
    if (!FOLLOW) return;
    var id = readActiveCasualAgentId();
    if (id !== FOLLOW_STATE.activeId) {
      FOLLOW_STATE.activeId = id;
      fetchFollowNow();
      return;
    }
    if (force) fetchFollowNow();
  }

  function applyConfig(config) {
    LAST_CONFIG = config && typeof config === 'object' ? config : {};
    if (Array.isArray(LAST_CONFIG.skins)) {
      KNOWN_SKINS = {};
      for (var si = 0; si < LAST_CONFIG.skins.length; si++) KNOWN_SKINS[LAST_CONFIG.skins[si]] = true;
    }
    var follow = LAST_CONFIG.followChahuahui === true;
    if (follow && !FOLLOW) {
      FOLLOW = true;
      startFollowTimer();
      fetchFollowNow();
    } else if (!follow && FOLLOW) {
      FOLLOW = false;
      stopFollowTimer();
    }
    var effective = effectiveConfig(LAST_CONFIG);
    var root = document.documentElement;
    if (!root) return;
    for (var i = 0; i < ATTRS.length; i++) {
      var name = ATTRS[i];
      var surface = name.split('-')[2];
      var side = name.split('-')[3];
      var value = effective && effective[surface] ? effective[surface][side] : '';
      if (typeof value === 'string' && value && value !== 'plain') root.setAttribute(name, value);
      else root.removeAttribute(name);
    }
    try { applyBubbleEffectsConfig(effective); } catch (e) { /* ignore */ }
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

  // ── 气泡附加层：珠贝星芒 / 逐条错相位 / 悬停珠光与金箔翻边 ──
  // 宿主样式里珠贝的细粉和四芒星都是纯 CSS；四芒星需要一枚空 span，
  // 悬停珠光（珠贝）与金边翻箔（金箔）需要一枚随指针走的 span。
  // 这三处都只改标签与 CSS 变量，不碰聊天文字；配置换成别的皮肤就清掉。
  var ZB_SELECTORS = {
    'casual-me': '[data-chat-surface-pane="casual"] [data-bubble] > [class*="_bubbleUser_"]',
    'casual-ta': '[data-chat-surface-pane="casual"] [data-bubble] > [class*="_bubble_"]:not([class*="_bubbleUser_"])',
    'chat-me': '[data-card-instance-id="card:home-chat"] [data-user-bubble]',
    'chat-ta': '[data-card-instance-id="card:home-chat"] [class*="_messageAssistant_"] .md-content',
    'code-me': '[data-card-instance-id="card:code-chat"] [data-user-bubble]',
    'code-ta': '[data-card-instance-id="card:code-chat"] [class*="_messageAssistant_"] .md-content'
  };
  var ZB_STAGGER = ['-1.7s', '-4.3s', '-7.1s', '-2.9s', '-5.8s', '-0.9s', '-6.4s', '-3.6s', '-8.2s'];
  var zbActive = [];
  var zbKey = '';
  var zbTimer = null;
  var zbObserver = null;
  function zbHasGlint(b) {
    try {
      var kids = b.children || [];
      for (var i = 0; i < kids.length; i++) {
        if (kids[i] && String(kids[i].className || '').indexOf('zb-glint') !== -1) return true;
      }
    } catch (e) { /* ignore */ }
    return false;
  }
  function decorateZhubeiBubbles() {
    if (!zbActive.length) return;
    var index = 0;
    try {
      for (var k = 0; k < zbActive.length; k++) {
        var sel = ZB_SELECTORS[zbActive[k]];
        if (!sel) continue;
        var nodes = document.querySelectorAll(sel);
        for (var i = 0; i < nodes.length; i++) {
          var b = nodes[i];
          if (!b) continue;
          if (!zbHasGlint(b) && b.appendChild) {
            try {
              var g = document.createElement('span');
              g.className = 'zb-glint';
              if (g.setAttribute) g.setAttribute('aria-hidden', 'true');
              b.appendChild(g);
            } catch (e2) { /* ignore */ }
          }
          if (b.style && b.style.setProperty) {
            try {
              if (b.setAttribute) b.setAttribute('data-zy-fx', '1');
              b.style.setProperty('--fx-delay', ZB_STAGGER[index % ZB_STAGGER.length]);
            } catch (e3) { /* ignore */ }
          }
          index++;
        }
      }
    } catch (e) { /* ignore */ }
  }
  function cleanupZhubeiKey(key) {
    try {
      var sel = ZB_SELECTORS[key];
      if (!sel) return;
      var nodes = document.querySelectorAll(sel);
      for (var i = 0; i < nodes.length; i++) {
        var b = nodes[i];
        if (!b) continue;
        try {
          var kids = b.children || [];
          for (var j = kids.length - 1; j >= 0; j--) {
            var kid = kids[j];
            if (kid && String(kid.className || '').indexOf('zb-glint') !== -1 && b.removeChild) b.removeChild(kid);
          }
        } catch (e0) { /* ignore */ }
        try {
          if (b.getAttribute && b.getAttribute('data-zy-fx') === '1') {
            b.removeAttribute('data-zy-fx');
            if (b.style && b.style.removeProperty) b.style.removeProperty('--fx-delay');
          }
        } catch (e1) { /* ignore */ }
      }
    } catch (e) { /* ignore */ }
  }
  // 聊页/Code 页流式输出时 DOM 变得快，等安静 180ms 再插星芒，不跟着每个字一顿操作。
  function scheduleZhubeiDecorateSoon() {
    if (!zbActive.length) return;
    try { if (typeof clearTimeout === 'function') clearTimeout(zbTimer); } catch (e0) { /* ignore */ }
    zbTimer = setTimeout(function () {
      zbTimer = null;
      if (!zbActive.length) return;
      decorateZhubeiBubbles();
      try { if (zbObserver) zbObserver.takeRecords(); } catch (e) { /* ignore */ }
    }, 180);
  }
  function startZhubeiObserver() {
    if (zbObserver || typeof MutationObserver === 'undefined' || !document.body) return;
    zbObserver = new MutationObserver(function () {
      if (!zbActive.length) return;
      scheduleZhubeiDecorateSoon();
    });
    try { zbObserver.observe(document.body, { childList: true, subtree: true }); } catch (e) { /* ignore */ }
  }
  function stopZhubeiObserver() {
    if (zbTimer) { try { clearTimeout(zbTimer); } catch (e0) { /* ignore */ } zbTimer = null; }
    if (!zbObserver) return;
    try { zbObserver.disconnect(); } catch (e) { /* ignore */ }
    zbObserver = null;
  }

  var HOVER_BEAMS = [
    { flag: '--pearl-beam-on', className: 'pearl-beam', x: '--pearl-x', y: '--pearl-y' },
    { flag: '--jinbo-turn-on', className: 'jinbo-turn', x: '--jinbo-x', y: '--jinbo-y' }
  ];
  var BEAM_SELECTOR = [
    '[data-chat-surface-pane="casual"] [data-bubble] > [class*="_bubbleUser_"]',
    '[data-chat-surface-pane="casual"] [data-bubble] > [class*="_bubble_"]',
    '[data-card-instance-id="card:home-chat"] [data-user-bubble]',
    '[data-card-instance-id="card:home-chat"] [class*="_messageAssistant_"] .md-content',
    '[data-card-instance-id="card:code-chat"] [data-user-bubble]',
    '[data-card-instance-id="card:code-chat"] [class*="_messageAssistant_"] .md-content'
  ].join(',');
  var beamActive = false;
  var beamTracking = false;
  var beamHost = null;
  var beamNode = null;
  var beamKind = null;
  var beamRaf = 0;
  var beamNext = null;
  function beamBubbleOf(target) {
    if (!target || typeof target.closest !== 'function') return null;
    try { return target.closest(BEAM_SELECTOR); } catch (e) { return null; }
  }
  function detachBeam() {
    if (beamNode && beamNode.parentNode) {
      try { beamNode.parentNode.removeChild(beamNode); } catch (e0) { /* ignore */ }
    }
    if (beamHost && beamHost.style && beamHost.style.removeProperty) {
      try {
        beamHost.style.removeProperty('--pearl-x');
        beamHost.style.removeProperty('--pearl-y');
        beamHost.style.removeProperty('--jinbo-x');
        beamHost.style.removeProperty('--jinbo-y');
      } catch (e1) { /* ignore */ }
    }
    beamHost = null;
    beamKind = null;
    beamNext = null;
  }
  function beamKindFor(bubble) {
    if (!bubble || typeof window.getComputedStyle !== 'function') return null;
    try {
      var style = window.getComputedStyle(bubble);
      for (var i = 0; i < HOVER_BEAMS.length; i++) {
        var item = HOVER_BEAMS[i];
        if (style.getPropertyValue(item.flag).trim() === '1') return item;
      }
    } catch (e) { /* ignore */ }
    return null;
  }
  function attachBeam(bubble) {
    if (beamHost === bubble && beamKind) {
      if (beamNode && beamNode.parentNode !== bubble) {
        try { bubble.appendChild(beamNode); } catch (e0) { /* ignore */ }
      }
      return true;
    }
    var kind = beamKindFor(bubble);
    if (!kind) {
      if (beamHost === bubble) detachBeam();
      return false;
    }
    if (beamHost && beamHost !== bubble) detachBeam();
    if (!beamNode) {
      beamNode = document.createElement('span');
      if (beamNode.setAttribute) beamNode.setAttribute('aria-hidden', 'true');
    }
    beamNode.className = kind.className;
    try { bubble.appendChild(beamNode); } catch (e1) { return false; }
    beamHost = bubble;
    beamKind = kind;
    return true;
  }
  function flushBeam() {
    beamRaf = 0;
    var job = beamNext;
    beamNext = null;
    if (!job || !job.bubble || job.bubble.isConnected === false || !beamNode || beamNode.parentNode !== job.bubble) return;
    try {
      job.bubble.style.setProperty(job.kind.x, job.x + '%');
      job.bubble.style.setProperty(job.kind.y, job.y + '%');
    } catch (e) { /* ignore */ }
  }
  function onBeamPointer(event) {
    if (!beamActive) return;
    if (event.pointerType === 'touch') return;
    var bubble = beamBubbleOf(event.target);
    if (!bubble) return;
    if (!attachBeam(bubble)) return;
    var rect = bubble.getBoundingClientRect ? bubble.getBoundingClientRect() : null;
    if (!rect || !rect.width || !rect.height) return;
    var x = ((event.clientX - rect.left) / rect.width) * 100;
    var y = ((event.clientY - rect.top) / rect.height) * 100;
    if (!isFinite(x)) x = 50;
    if (!isFinite(y)) y = 50;
    beamNext = {
      bubble: bubble,
      kind: beamKind,
      x: Math.min(100, Math.max(0, x)),
      y: Math.min(100, Math.max(0, y))
    };
    if (beamRaf) return;
    if (typeof requestAnimationFrame === 'function') beamRaf = requestAnimationFrame(flushBeam);
    else flushBeam();
  }
  function onBeamPointerOut(event) {
    if (!beamHost) return;
    var bubble = beamBubbleOf(event.target);
    if (!bubble || bubble !== beamHost) return;
    var next = event.relatedTarget;
    if (next && bubble.contains && bubble.contains(next)) return;
    detachBeam();
  }
  function startBeamTracking() {
    if (beamTracking || typeof document.addEventListener !== 'function') return;
    beamTracking = true;
    document.addEventListener('pointermove', onBeamPointer, { passive: true });
    document.addEventListener('pointerover', onBeamPointer, { passive: true });
    document.addEventListener('pointerout', onBeamPointerOut, { passive: true });
  }
  function stopBeamTracking() {
    if (!beamTracking) return;
    beamTracking = false;
    try {
      if (typeof document.removeEventListener === 'function') {
        document.removeEventListener('pointermove', onBeamPointer);
        document.removeEventListener('pointerover', onBeamPointer);
        document.removeEventListener('pointerout', onBeamPointerOut);
      }
    } catch (e) { /* ignore */ }
    if (beamRaf && typeof cancelAnimationFrame === 'function') {
      try { cancelAnimationFrame(beamRaf); } catch (e2) { /* ignore */ }
    }
    beamRaf = 0;
    detachBeam();
  }
  function applyBubbleEffectsConfig(config) {
    var active = [];
    var needBeam = false;
    for (var s = 0; s < 3; s++) {
      var surface = s === 0 ? 'casual' : (s === 1 ? 'chat' : 'code');
      for (var h = 0; h < 2; h++) {
        var side = h === 0 ? 'me' : 'ta';
        var value = config && config[surface] ? config[surface][side] : '';
        if (value === 'zhubei') active.push(surface + '-' + side);
        if (value === 'zhubei' || value === 'jinbo') needBeam = true;
      }
    }
    var nextKey = active.join(',');
    if (nextKey !== zbKey) {
      var old = zbActive;
      for (var oi = 0; oi < old.length; oi++) {
        if (active.indexOf(old[oi]) === -1) cleanupZhubeiKey(old[oi]);
      }
      zbActive = active;
      zbKey = nextKey;
      if (zbActive.length) {
        startZhubeiObserver();
        decorateZhubeiBubbles();
      } else {
        stopZhubeiObserver();
      }
    }
    if (needBeam !== beamActive) {
      beamActive = needBeam;
      if (needBeam) startBeamTracking();
      else stopBeamTracking();
    }
  }

  function poll(force) {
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
      .then(function (data) {
        if (!data || !data.ok) return;
        var cfg = data.config && typeof data.config === 'object' ? data.config : {};
        cfg.followChahuahui = data.followChahuahui === true;
        if (Array.isArray(data.skins)) cfg.skins = data.skins;
        applyConfig(cfg);
        applyReactionTheme(data.reactionTheme);
        applyReactionMode(data.reactionMode);
        if (REACTION_MODE !== 'off') scheduleDecorate();
        if (FOLLOW) {
          if (force === true) fetchFollowNow();
          else syncFollow(false);
        }
      })
      .catch(function () {});
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { poll(); }, { once: true });
  else poll();
  setInterval(function () { poll(); }, 8000);
  window.addEventListener('focus', function () { poll(true); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(true); });
  document.addEventListener('click', function (event) {
    if (!FOLLOW) return;
    try {
      var target = event && event.target;
      if (target && target.closest && target.closest('[data-casual-agent-id]')) {
        setTimeout(function () { if (FOLLOW) syncFollow(true); }, 160);
      }
    } catch (e) { /* ignore */ }
  }, true);
})();
