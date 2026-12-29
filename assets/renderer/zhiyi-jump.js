/*
 * 知意 · 下载签点击跳转（渲染层小脚本）
 *
 * 点输入栏那行「下好咯」后，知意后端把「该跳去哪段对话」记在内存里；
 * 本脚本每秒问一次，拿到新目标就调宿主主窗口的会话导航器切过去。
 *
 * 导航器 window.__hanaSessionNavigator 不是 Hana 官方公开的：提个醒的跳转补丁会挂，
 * 没装提个醒时，知意设置里的「下载跳转」能装一份等价补丁（也是挂同一批 window 属性）。
 * 没挂到导航器就什么都不做，只当没有跳转。
 */
(function () {
  if (window.__zhiyiJumpInstalled) return;
  window.__zhiyiJumpInstalled = true;
  // 和提个醒补丁共用的开关：focus() 成功后会顺手切页，我们自己去切正确的那页。
  window.__tigexingSkipTab = true;

  var API = '/api/apps/jiegehua-zhiyi/routes/download-jump-pending';
  var bootAt = Date.now();
  var lastTs = 0;
  var busy = false;
  var AUTH = { origin: null, token: null };

  function bridge() { return window.hana || window.platform || null; }

  function refreshAuth() {
    var b = bridge();
    if (!b || typeof b.getServerPort !== 'function' || typeof b.getServerToken !== 'function') return Promise.resolve(false);
    return Promise.resolve().then(function () {
      return Promise.all([b.getServerPort(), b.getServerToken()]);
    }).then(function (v) {
      var origin;
      if (typeof v[0] === 'string' && /^https?:\/\//.test(v[0])) {
        var u = new URL(v[0]);
        if (!/^(127\.0\.0\.1|localhost|\[::1\])$/.test(u.hostname)) return false;
        origin = u.origin;
      } else {
        var port = Number(v[0]);
        if (!Number.isInteger(port) || port < 1 || port > 65535) return false;
        origin = 'http://127.0.0.1:' + port;
      }
      if (typeof v[1] !== 'string' || !v[1]) return false;
      AUTH.origin = origin;
      AUTH.token = v[1];
      return true;
    }).catch(function () { return false; });
  }

  function normPath(value) {
    return String(value || '').replace(/\\/g, '/').toLowerCase();
  }

  function storeState() {
    try {
      var hook = window.__hanaStore;
      if (hook && typeof hook.getState === 'function') return hook.getState();
    } catch (e) { /* 读不到当没有 */ }
    return null;
  }

  // focus() 被补丁关掉切页后，这里按会话把页面切到该去的那一页（Code 页 / 聊天页）。
  function targetPageForSession(st, p) {
    var cf = st && st.committedFocus;
    var b = cf && cf.binding;
    if (b && b.kind === 'session') {
      var hit = (p.sessionId && b.sessionId === p.sessionId)
        || (p.sessionPath && b.sessionPath && normPath(b.sessionPath) === normPath(p.sessionPath));
      if (hit) {
        if (cf.paneId === 'page:code') return 'page-code';
        if (cf.paneId === 'page:chat') return 'page-chat';
      }
    }
    var list = (st && st.sessions) || [];
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (!s) continue;
      var same = (p.sessionId && s.sessionId === p.sessionId)
        || (p.sessionPath && s.path && normPath(s.path) === normPath(p.sessionPath));
      if (same) {
        if (s.namespace === 'code' || s.namespace === 'Code') return 'page-code';
        if (s.namespace) return 'page-chat';
      }
    }
    if (p.page === 'page-code' || p.page === 'page-chat') return p.page;
    return 'page-chat';
  }

  function ensureSessionPage(p) {
    var st = storeState();
    if (!st || typeof st.setChalkboardActivePage !== 'function') return;
    try {
      var target = targetPageForSession(st, p);
      if (st.chalkboardActivePageId !== target) {
        if (p.sessionId && typeof st.hydratePageSessionMemory === 'function') {
          st.hydratePageSessionMemory(target === 'page-code' ? 'code' : 'chat', p.sessionId);
        }
        st.setChalkboardActivePage(target);
      }
    } catch (e) { /* 切页失败不影响跳会话 */ }
  }

  function callFocus(p) {
    var nav = window.__hanaSessionNavigator;
    if (!nav || typeof nav.focus !== 'function') return Promise.reject(new Error('no session navigator'));
    return Promise.resolve(nav.focus({
      sessionId: p.sessionId,
      sessionPath: p.sessionPath || undefined,
      agentId: p.agentId || undefined
    }, function () { return true; }));
  }

  function reassertLater(p) {
    [900, 1900].forEach(function (ms) {
      setTimeout(function () {
        try {
          var nav = window.__hanaSessionNavigator;
          if (!nav || typeof nav.getActive !== 'function') return;
          var cur = null;
          try { cur = nav.getActive(); } catch (e) { cur = null; }
          if (cur && cur.sessionId === p.sessionId) return;
          callFocus(p).then(function () { ensureSessionPage(p); }).catch(function () {});
        } catch (e) { /* 守卫失败不影响主流程 */ }
      }, ms);
    });
  }

  function jumpTo(p) {
    var nav = window.__hanaSessionNavigator;
    if (!nav || typeof nav.focus !== 'function') return;
    try {
      callFocus(p).then(function () {
        ensureSessionPage(p);
        reassertLater(p);
      }).catch(function () {});
    } catch (e) { /* 忽略 */ }
  }

  function poll() {
    if (busy) return;
    busy = true;
    if (!AUTH.origin || !AUTH.token) {
      refreshAuth().then(function (ok) {
        busy = false;
        if (ok) poll();
      }).catch(function () { busy = false; });
      return;
    }
    fetch(AUTH.origin + API, { headers: { Authorization: 'Bearer ' + AUTH.token } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        var jump = data && data.jump;
        var ts = Number(jump && jump.ts) || 0;
        if (!ts || ts <= lastTs) return;
        if (lastTs === 0 && ts < bootAt - 30000) { lastTs = ts; return; }
        if (!jump.sessionId) { lastTs = ts; return; }
        lastTs = ts;
        jumpTo(jump);
      })
      .catch(function () {
        AUTH.origin = null;
        AUTH.token = null;
      })
      .then(function () { busy = false; });
  }

  setInterval(poll, 300);
  setTimeout(poll, 300);
})();
