/* Hana 一点即压 — 点上下文圆环直接开始压缩，不必再多点一次菜单里的「压缩」。
 *
 * 为什么要这么绕：压缩按钮自己的 onClick 只是把只有一项的菜单展开，真正执行压缩在
 * 菜单项里，那段逻辑封在 bundle 内部拿不到。所以这里不改事件，只在旁边看着：
 * 点过圆环之后很短的窗口里，如果页面上新出现且只有一个「压缩」菜单项，就替用户点掉它。
 * 一旦上游给这个菜单加了第二项，这里会立刻停手，把菜单原样留给用户，不会点错。
 *
 * 纯 DOM，不 import Hana 内部模块，不联网。
 */
(function () {
  'use strict';

  if (window.__hanaOneClickCompactInstalled) return;
  window.__hanaOneClickCompactInstalled = true;

  var RING_BUTTON = 'button[class*="context-ring"]';
  var CLICKABLE = '[role="menuitem"],[role="option"],button,[role="button"]';
  var LABELS = ['压缩', '压缩上下文', '上下文压缩', '壓縮', '壓縮上下文', 'Compact', 'Compress', 'Compact context'];
  var WINDOW_MS = 700;

  var watching = false;
  var known = null;
  var observer = null;

  function normalized(text) {
    return String(text == null ? '' : text).replace(/[\s\u00a0]+/g, '');
  }

  function isLabel(text) {
    var t = normalized(text);
    if (!t) return false;
    for (var i = 0; i < LABELS.length; i += 1) {
      var label = normalized(LABELS[i]);
      if (!label) continue;
      if (t === label) return true;
      // 菜单项有时候带着 tooltip 或图标文字一起当 textContent，放宽一点，
      // 但必须是以「压缩」开头的一小段，长句子不算。
      if (t.indexOf(label) === 0 && t.length <= label.length + 12) return true;
    }
    return false;
  }

  function isVisible(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.disabled) return false;
    var rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function stop() {
    watching = false;
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    known = null;
  }

  function fire(el) {
    try {
      el.click();
    } catch (error) {
      try {
        el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
      } catch (_) {
        /* 点不动就算了，让菜单留在页面上 */
      }
    }
  }

  function sweep() {
    if (!watching) return;
    var fresh = [];
    var labeled = [];
    var nodes = document.querySelectorAll(CLICKABLE);
    for (var i = 0; i < nodes.length; i += 1) {
      var node = nodes[i];
      if (known && known.has(node)) continue;
      if (!isVisible(node)) continue;
      fresh.push(node);
      if (isLabel(node.textContent)) labeled.push(node);
    }
    if (labeled.length === 1) {
      stop();
      fire(labeled[0]);
      return;
    }
    if (labeled.length > 1) {
      // 已经不止一项了：多半是上游给菜单加了东西，别再自作主张。
      stop();
      return;
    }
    // 文本对不上但确实只多了一个可点项：这个按钮的菜单只有一项，就是它。
    if (fresh.length === 1) {
      stop();
      fire(fresh[0]);
    }
  }

  function start() {
    stop();
    watching = true;
    known = new Set(document.querySelectorAll(CLICKABLE));
    observer = new MutationObserver(function () {
      sweep();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    setTimeout(sweep, 0);
    setTimeout(sweep, 24);
    setTimeout(function () {
      if (!watching) return;
      sweep();
      stop();
    }, WINDOW_MS);
  }

  document.addEventListener(
    'click',
    function (event) {
      var target = event.target;
      if (!target || target.nodeType !== 1) return;
      var button = target.closest ? target.closest('button') : null;
      if (!button || !button.matches || !button.matches(RING_BUTTON)) return;
      if (button.disabled) return;
      start();
    },
    true
  );

  document.documentElement.setAttribute('data-hana-one-click-compact', '1');
})();
