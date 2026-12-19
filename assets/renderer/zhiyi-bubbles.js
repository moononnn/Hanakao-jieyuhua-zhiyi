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
      .then(function (data) { if (data && data.ok) applyConfig(data.config || {}); })
      .catch(function () {});
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', poll, { once: true });
  else poll();
  setInterval(poll, 8000);
  window.addEventListener('focus', poll);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(); });
})();
