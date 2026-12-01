// Hana 更新手记页面。
//
// 两件事撑起这个页面：卡片墙（一次拿全，前端分期展开）和常驻输入框（随时追问）。
// 页面不给任何「正在生成」的假进度：读的时候说在读哪版，读完了说读到几条，失败就说没读出来。
// 卡片上的每个字都能追回官方原文，点开就看见出处。

import { hana } from './sdk.js';

const $ = (id) => document.getElementById(id);
const WALL_IDLE_MS = 90000;
const ASK_IDLE_MS = 90000;
// 总闸：只防挂死。后端挑卡现在按“还在吐字就接着等”算，最长能给到五分钟，
// 这里再留一团缓冲，不要反过来当时间到就断。
const REQUEST_HARD_MS = 6 * 60 * 1000;
const VISIBLE_ROWS = 8;

const state = { data: null, tags: [], current: null, history: [], showAll: false, chat: false, ovAll: false, scope: 'latest' };
// 已经打过招呼的卡片：同一条不重复开场白。
const greeted = new Set();

const esc = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * 边读边等：后台是先吐一个空格再每十秒心跳一下，最后才把 JSON 追上去。
 * 所以判据不是“一共等了多久”，而是“多久没收到新东西”。慢模型写得慢不算失败。
 */
async function readStreamText(response, onChunk) {
  const body = response.body;
  if (!body || typeof body.getReader !== 'function') return await response.text();
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let out = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      out += decoder.decode(value, { stream: true });
      onChunk?.();
    }
  }
  out += decoder.decode();
  return out;
}

async function request(path, body, idleMs = WALL_IDLE_MS) {
  await hana.ready();
  const controller = new AbortController();
  let idleTimer;
  let hardTimer;
  let timedOut = false;
  const armIdle = () => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, idleMs);
  };
  try {
    const options = body === undefined
      ? { method: 'GET', signal: controller.signal }
      : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: controller.signal };
    armIdle();
    hardTimer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, REQUEST_HARD_MS);
    const response = await hana.api.fetch(path, options);
    const raw = await readStreamText(response, armIdle);
    let payload;
    try {
      // 后台用流式回包：开头可能有空白心跳，JSON.parse 会跳过前导空白。
      payload = JSON.parse(raw);
    } catch {
      throw new Error('返回内容读不出来，稍后再试。');
    }
    if (!response.ok || payload?.ok !== true) {
      throw new Error(typeof payload?.error === 'string' && payload.error ? payload.error : '这次没读出来，稍后再试。');
    }
    return payload;
  } catch (error) {
    if (timedOut) throw new Error('等太久了，后台一直没有新消息过来。再点一次试试。');
    throw error;
  } finally {
    if (idleTimer) clearTimeout(idleTimer);
    if (hardTimer) clearTimeout(hardTimer);
  }
}

function setStatus(text, { busy = false, error = false } = {}) {
  const bar = $('hb-status');
  $('hb-status-text').textContent = text;
  bar.hidden = !text;
  bar.classList.toggle('is-busy', busy);
  bar.classList.toggle('is-error', error);
  $('hb-rebuild').hidden = !error;
}

function tagOf(card, index) {
  if (card.hurt) return { text: '以前可能烦过你', hurt: true };
  if (index === 0) return { text: '最值得开', hurt: false };
  if (index === 1) return { text: '每天都碰到', hurt: false };
  return { text: card.topic || '其他', hurt: false };
}

function detailHtml(card) {
  const sources = Array.isArray(card.sources) ? card.sources : [];
  const merged = Array.isArray(card.mergedFrom) && card.mergedFrom.length
    ? `<span class="hb-merged">后来又扩过一次（${esc(card.mergedFrom.join('、'))}）</span>`
    : '';
  return `<div class="hb-body-in">
    ${card.why ? `<p class="hb-why">${esc(card.why)}</p>` : ''}
    ${sources.map((row) => `<p class="hb-orig"><b>原文 · ${esc(row.section || '')}</b>${esc(row.title)}${row.detail ? `：${esc(row.detail)}` : ''}</p>`).join('')}
    <div class="hb-actions">
      <button class="hb-ask" type="button" data-ask="${esc(card.id)}">接着问这条</button>
      <span class="hb-where">在 ${esc(card.where)}</span>
      ${merged}
    </div>
  </div>`;
}

function leadHtml(card, index) {
  const tag = tagOf(card, index);
  return `<button class="hb-lead" type="button" data-card="${esc(card.id)}">
    <span class="hb-lead-k"><span class="hb-tag${tag.hurt ? ' hurt' : ''}">${esc(tag.text)}</span></span>
    <h3 class="hb-wk">${esc(card.title)}</h3>
    <p>${esc(card.now || card.why || '')}</p>
    <span class="hb-go">展开看原文 →</span>
  </button>`;
}

function rowHtml(card) {
  const hurt = card.hurt ? '<span class="hurt">以前可能烦过你</span>' : '';
  const swap = [card.before ? `<i>以前</i>${esc(card.before)}` : '', card.now ? `<i class="arrow">→</i><i>现在</i>${esc(card.now)}` : ''].join('');
  return `<div class="hb-row" data-card="${esc(card.id)}">
    <div class="hb-row-h" role="button" tabindex="0">
      <div class="hb-row-t">
        <h3>${esc(card.title)}</h3>
        ${swap ? `<p class="hb-swap">${swap}</p>` : ''}
      </div>
      <div class="hb-row-v">${hurt}${esc(card.version || '')}</div>
    </div>
    <div class="hb-row-body">${detailHtml(card)}</div>
  </div>`;
}

function renderVersionLine(data, overview) {
  const box = $('hb-ver');
  if (!overview) {
    box.hidden = true;
    box.innerHTML = '';
    return;
  }
  // 装的那版和公开最新对不上是常态：内测包、OTA 热更新都在 release 列表外面。
  const here = String(data.installed || '').trim();
  const same = here && here.replace(/^v/i, '') === String(overview.version || '').replace(/^v/i, '');
  const note = !here
    ? '你装的是哪版没读到'
    : same
      ? '你装的就是这一版'
      : data.upToDate
        ? `你装的是 ${here}，比公开这版还新`
        : `你装的是 ${here}，这一版还没装上`;
  box.innerHTML = `<span class="hb-ver-tag">${esc(overview.version)}</span><span class="hb-ver-note">${esc(note)}</span>`;
  box.hidden = false;
}

/**
 * 「最新这版 / 更早几版」两档：只选一个，所以用分段按钮组。
 * 第二档跟「装不装最新」无关：它就是让人往前翻。之前做成「我漏掉的」，
 * 结果装得比公开新时它被灰住，人反而没地方看历史版本。
 */
function renderScope(data) {
  const box = $('hb-scope');
  if (!box) return;
  if (!data) {
    box.hidden = true;
    return;
  }
  const total = Number(data.totalReleases) || 0;
  box.querySelectorAll('button[data-value]').forEach((btn) => {
    const value = btn.dataset.value === 'history' ? 'history' : 'latest';
    btn.setAttribute('aria-pressed', String(value === state.scope));
    if (value === 'history') {
      btn.textContent = '更早几版';
      // 只有一版可看时才真的没得翻。
      btn.disabled = total <= 1;
      btn.title = total > 1 ? '往前翻最近几版改了什么' : '目前只有这一版可看';
    } else {
      btn.disabled = false;
      btn.title = '只看最新这一版改了什么';
    }
  });
  box.hidden = false;
}

/**
 * 最新一版的速览：还是卡片，不是原文长文。
 * 三张头条先摆着，其余的收在「还有 N 张」后面，点开才铺开。
 */
function renderOverview(overview) {
  const box = $('hb-overview');
  const cards = Array.isArray(overview?.cards) ? overview.cards : [];
  if (!cards.length) {
    box.hidden = true;
    box.innerHTML = '';
    return;
  }
  const rest = cards.slice(3);
  const expanded = state.ovAll;
  const rows = expanded ? rest.map(rowHtml).join('') : '';
  const more = rest.length
    ? `<div class="hb-more"><button type="button" id="hb-ov-more-btn"${expanded ? ' disabled' : ''}>${expanded ? '已经全展开了' : `这一版还有 ${rest.length} 张，展开`}</button><span>${expanded ? `共 ${cards.length} 张` : `已展开 ${Math.min(3, cards.length)}/${cards.length}`}</span></div>`
    : '';
  box.innerHTML = `<header class="hb-ov-head"><h2>${esc(overview.version)} 这一版更新了啥</h2><span class="n">${cards.length} 张卡</span></header>
    <div class="hb-ov-cards" id="hb-ov-cards">${cards.slice(0, 3).map((card, index) => leadHtml(card, index)).join('')}</div>
    <div class="hb-ov-rest" id="hb-ov-rest">${rows}</div>
    ${more}`;
  box.hidden = false;
  const moreBtn = $('hb-ov-more-btn');
  if (moreBtn) {
    moreBtn.addEventListener('click', () => {
      state.ovAll = true;
      renderOverview(state.data?.overview);
    });
  }
}

/**
 * 头部那一句：看哪一档、漏了多少、这一版挑出几条。两个档位分开写了，
 * 因为「最新这版」该直接讲这一版，「我漏掉的」该先交代跨了几版。
 */
function renderLede(data) {
  const lede = $('hb-lede');
  const here = String(data?.installed || '').trim();
  const latest = String(data?.overview?.version || '');
  const behind = Boolean(data?.baseline) && !data?.upToDate && data?.newerCount > 0;

  if (state.scope === 'latest') {
    if (!latest) {
      lede.textContent = '';
      return;
    }
    const ahead = behind ? `你落下了 <b>${data.newerCount} 个版本</b>，先看最新这版。` : '';
    lede.innerHTML = `${ahead}最新这版 <b>${esc(latest)}</b>，挑出 <b>${data.totalCards} 条</b>你摸得到的。`;
    return;
  }

  // 往前翻：先交代翻到哪儿了，再报条数。
  const list = Array.isArray(data.versions) ? data.versions : [];
  const newest = list[0]?.version || '';
  const oldest = list[list.length - 1]?.version || '';
  const span = list.length > 1
    ? `最近 ${list.length} 版，<b>${esc(oldest)}</b> 到 <b>${esc(newest)}</b>`
    : `只有 <b>${esc(newest)}</b> 这一版`;
  const tail = behind ? `<em>你装的 ${esc(here)} 后面还有 ${data.newerCount} 版。</em>` : '';
  lede.innerHTML = `${span}，挑出 <b>${data.totalCards} 条</b>你摸得到的。${tail}`;
}

function render() {
  const data = state.data;
  const lede = $('hb-lede');
  // 头条展开块是挂在 top3 后面的，重渲染前先收掉，否则会留在页面上指向旧卡。
  const staleOpen = $('hb-lead-open');
  if (staleOpen) staleOpen.remove();

  // 本版速览有卡片就算有东西看：墙空了（已是最新）也不该摆空态。
  const hasOverview = Boolean(data?.overview?.cards?.length);
  const hasWall = Boolean(data && (data.wall.highlights.length || data.wall.rest.length));
  if (!data || (!hasWall && !hasOverview)) {
    $('hb-top3').hidden = true;
    $('hb-groups').hidden = true;
    $('hb-wall-h').hidden = true;
    $('hb-empty').hidden = false;
    renderVersionLine(data || {}, data?.overview);
    renderOverview(data?.overview);
    renderScope(data);
    const failed = data?.versions?.find((row) => row.error);
    $('hb-empty').innerHTML = failed
      ? `<b>这版没读出来</b>${esc(failed.error)}<br>确认网络通了、内容模型也选好了，点上面的「再试一次」。`
      : '<b>暂时没有可看的更新</b>你装的可能已经是最新的，或者这次没读到说明。';
    lede.textContent = data?.installed ? `你装的是 ${data.installed}。` : '';
    return;
  }

  renderLede(data);

  $('hb-empty').hidden = true;
  renderVersionLine(data, data.overview);
  renderOverview(data.overview);
  renderScope(data);

  const highlights = data.wall.highlights.slice(0, 3);
  $('hb-top3').innerHTML = highlights.map(leadHtml).join('');
  $('hb-top3').hidden = highlights.length === 0;
  $('hb-wall-h').hidden = !(highlights.length || data.wall.rest.length);

  // 清单：头条之外的部分按主题分组，顺序跟常量一致，没人看的话题自然消失。
  const order = ['聊天与对话', '卡片与市场', 'Code 与工具', '界面与手感', '其他'];
  const rest = data.wall.rest.slice();
  const groups = order
    .map((topic) => ({ topic, rows: rest.filter((card) => (card.topic || '其他') === topic) }))
    .filter((group) => group.rows.length);

  const hiddenCount = state.showAll ? 0 : Math.max(0, rest.length - VISIBLE_ROWS);
  let seen = 0;
  $('hb-groups').innerHTML = groups.map((group) => {
    const rows = group.rows.map((card) => {
      const index = seen;
      seen += 1;
      const hide = !state.showAll && index >= VISIBLE_ROWS;
      return hide ? rowHtml(card).replace('<div class="hb-row"', '<div class="hb-row" hidden') : rowHtml(card);
    }).join('');
    return `<section class="hb-group">
      <div class="hb-group-h"><span class="dot"></span><h2>${esc(group.topic)}</h2><span class="n">${group.rows.length} 条</span></div>
      ${rows}
    </section>`;
  }).join('');

  $('hb-groups').hidden = rest.length === 0;

  const more = hiddenCount > 0
    ? `<div class="hb-more"><button type="button" id="hb-more-btn">还有 ${hiddenCount} 张，展开</button><span>已展开 ${Math.min(VISIBLE_ROWS, rest.length)}/${rest.length}</span></div>`
    : rest.length > VISIBLE_ROWS
      ? `<div class="hb-more"><button type="button" disabled>已经全展开了</button><span>共 ${rest.length} 条</span></div>`
      : '';
  $('hb-groups').insertAdjacentHTML('beforeend', more);

  const moreBtn = $('hb-more-btn');
  if (moreBtn) {
    moreBtn.addEventListener('click', () => {
      state.showAll = true;
      render();
    });
  }

  const failed = data.versions.filter((row) => row.error);
  // 没挑出来的版现在会拿原文条目暂位：卡片在，只是没经过模型。说清楚它是退一步的样子，
  // 不要看上去像“成功了”，也不要让人以为这一版什么都没有。
  const degraded = failed.filter((row) => row.cardCount > 0);
  const names = failed.map((row) => row.version).join('、');
  setStatus(
    failed.length === 0
      ? ''
      : degraded.length === failed.length
        ? `${names} 这版没挑出来，先拿原文条目摆着；换条快点的内容模型再点一次会更好读。`
        : `${failed.length} 个版本没读出来：${names}`,
    { error: failed.length > 0 },
  );
}

function findCard(id) {
  if (!state.data) return null;
  const all = [...(state.data.overview?.cards || []), ...state.data.wall.highlights, ...state.data.wall.rest];
  return all.find((card) => card.id === id) || null;
}

function cite(card) {
  state.current = card || null;
  const ref = $('hb-ref');
  if (!card) {
    ref.classList.remove('on');
    return;
  }
  $('hb-reftxt').textContent = card.title;
  ref.classList.add('on');
}

function onLeadClick(event) {
  const lead = event.target.closest('.hb-lead');
  if (!lead) return;
  const card = findCard(lead.dataset.card);
  if (!card) return;
  const host = $('hb-lead-open');
  // 一次点击可能被两个监听器都接到（容器换过、脚本装过两遍）。
  // 只认「上一次点开的」才算收起，否则点一下等于开了又关，看上去就是没反应。
  const sameEvent = host && host.dataset.stamp === String(event.timeStamp);
  const already = host && !sameEvent && host.dataset.card === card.id && !host.hidden;
  if (host && !sameEvent) host.remove();
  if (already) return;
  const box = document.createElement('div');
  box.id = 'hb-lead-open';
  box.dataset.card = card.id;
  box.dataset.stamp = String(event.timeStamp);
  box.style.marginTop = '12px';
  box.innerHTML = `<div class="hb-lead-open"><div class="hb-row open" style="border:0;border-radius:0;background:transparent">${detailHtml(card)}</div></div>`;
  // 展开块跟着它那张卡走：本版速览里的卡就展开在本版速览下面。
  const container = lead.closest('.hb-ov-cards') || $('hb-top3');
  container.parentElement.insertAdjacentElement('afterend', box);
  cite(card);
  // 展开在下面，别让人以为没反应：把它滚到眼前。
  box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function onRowClick(event) {
  const ask = event.target.closest('.hb-ask');
  if (ask) {
    const card = findCard(ask.dataset.ask);
    cite(card);
    openChat(card);
    // 等翻页那口气过去再落光标，不然光标会在看不见的地方闪。
    window.setTimeout(() => $('hb-ta').focus(), TURN_MS + 40);
    return;
  }
  const head = event.target.closest('.hb-row-h');
  if (!head) return;
  const row = head.closest('.hb-row');
  const open = row.classList.toggle('open');
  document.querySelectorAll('.hb-row.open').forEach((other) => {
    if (other !== row) other.classList.remove('open');
  });
  cite(open ? findCard(row.dataset.card) : null);
}

// 知意那一侧的每条消息：名头（头像 + 名字） + 正文，跟应用雷达的对话窗一个样。
function assistantMessage(text) {
  const wrap = document.createElement('div');
  wrap.className = 'hb-msg';
  const name = document.createElement('div');
  name.className = 'hb-name';
  const avatar = document.createElement('img');
  avatar.className = 'hb-avatar';
  avatar.setAttribute('src', 'assets/market-avatar.png');
  avatar.setAttribute('alt', '');
  avatar.setAttribute('width', '20');
  avatar.setAttribute('height', '20');
  const label = document.createElement('span');
  label.textContent = '知意';
  name.append(avatar, label);
  const body = document.createElement('div');
  body.className = 'hb-bub sys';
  body.textContent = text;
  wrap.append(name, body);
  return wrap;
}

// 等模型的三点动画，跟应用雷达同一套：名头与三点并在一排，只动不写字。
// 旁逸再挂一行说明字是同一件事说两道，而且字一出现，卡就又被撞宽了。
function showTyping() {
  removeTyping();
  const wrap = document.createElement('div');
  wrap.className = 'hb-msg is-typing';
  wrap.id = 'hb-typing';
  const name = document.createElement('div');
  name.className = 'hb-name';
  const avatar = document.createElement('img');
  avatar.className = 'hb-avatar';
  avatar.setAttribute('src', 'assets/market-avatar.png');
  avatar.setAttribute('alt', '');
  avatar.setAttribute('width', '20');
  avatar.setAttribute('height', '20');
  const label = document.createElement('span');
  label.textContent = '知意';
  name.append(avatar, label);
  const row = document.createElement('div');
  row.className = 'hb-typing-row';
  const dots = document.createElement('span');
  dots.className = 'hb-typing-dots';
  dots.append(document.createElement('i'), document.createElement('i'), document.createElement('i'));
  row.append(dots);
  wrap.append(name, row);
  $('hb-thread').appendChild(wrap);
  scrollToThread();
}

function removeTyping() {
  const node = $('hb-typing');
  if (node) node.remove();
}

function pushBubble(kind, text) {
  if (kind === 'sys') {
    $('hb-thread').appendChild(assistantMessage(text));
    scrollToThread();
    return null;
  }
  const bubble = document.createElement('div');
  bubble.className = `hb-bub ${kind}`;
  bubble.textContent = text;
  $('hb-thread').appendChild(bubble);
  scrollToThread();
  return bubble;
}

// 翻页：先把整页淡出下沉，换完内容再淡回来。
// 清单退场和对话进场之间没有硬切，只有一口气。
const TURN_MS = 190;
function turnPage(swap) {
  const page = document.querySelector('.hb-page');
  if (!page) {
    swap();
    return;
  }
  page.classList.add('is-turning');
  window.setTimeout(() => {
    swap();
    page.classList.remove('is-turning');
  }, TURN_MS);
}

// 追问模式：清单整块退场，换成一条干净的对话流。
// 像翻到另一页，而不是把气泡挤在清单底下浮着。
function openChat(card, afterTurn) {
  const chat = $('hb-chat');
  const apply = () => {
    $('view-handbook').classList.add('is-chat');
    chat.hidden = false;
    if (card) cite(card);
    $('hb-chat-t').textContent = card ? `追问：${card.title}` : '追问答疑';
    // 开场白：点开哪条，就先把这条讲清楚，别丢一个空窗口给人家。
    if (card && !greeted.has(card.id)) {
      greeted.add(card.id);
      const intro = cardIntro(card);
      if (intro) pushBubble('sys', intro);
    }
    scrollToThread();
    if (typeof afterTurn === 'function') afterTurn();
  };
  if (state.chat) {
    apply();
    return;
  }
  state.chat = true;
  turnPage(apply);
}

/** 点开一张卡时知意的开场白：用卡片自己的话讲，不另调模型。 */
function cardIntro(card) {
  const body = [card.now, card.why].filter(Boolean).join("，");
  const parts = [];
  if (card.title) parts.push(`这条是「${card.title}」。`);
  if (body) parts.push(/[。！!？?]$/.test(body) ? body : `${body}。`);
  if (card.where) parts.push(`在${card.where}就能碰到。`);
  parts.push("想细问哪一点，直接说哈。");
  return parts.join("\n");
}

function closeChat() {
  if (!state.chat) return;
  state.chat = false;
  turnPage(() => {
    $('view-handbook').classList.remove('is-chat');
    $('hb-chat').hidden = true;
    $('hb-ta').blur();
  });
}

// 对话流在页面里正常排版，滚到底就是最新一条。
function scrollToThread() {
  const scroller = document.querySelector('.workspace');
  if (!scroller) return;
  try {
    scroller.scrollTo({ top: scroller.scrollHeight, behavior: 'smooth' });
  } catch {
    scroller.scrollTop = scroller.scrollHeight;
  }
}

async function ask() {
  const ta = $('hb-ta');
  const question = ta.value.trim();
  if (!question) return;
  const card = state.current;
  const text = card ? `（问「${card.title}」）${question}` : question;
  ta.value = '';
  ta.style.height = '38px';
  state.history.push({ role: 'user', content: question });
  $('hb-send').disabled = true;
  setStatus('正在翻原文…', { busy: true });
  const send = async () => {
    pushBubble('me', text);
    showTyping();
    try {
      const payload = await request('/handbook/ask', {
        question,
        card,
        tags: state.tags,
        history: state.history.slice(-8),
      }, ASK_IDLE_MS);
      removeTyping();
      pushBubble('sys', payload.content);
      state.history.push({ role: 'assistant', content: payload.content });
      setStatus('');
    } catch (error) {
      removeTyping();
      pushBubble('sys', error?.message || '这次没答上来，再问一次。');
      setStatus('');
    } finally {
      $('hb-send').disabled = false;
    }
  };
  // 第一次发送就是「翻页」：先把开场白摆上，再上你的话，顺序不能反。
  if (!state.chat) {
    openChat(card, () => { void send(); });
    return;
  }
  await send();
}

async function loadWall({ rebuild = false, refresh = false, scope = state.scope } = {}) {
  state.scope = scope === 'history' ? 'history' : 'latest';
  const params = [];
  if (rebuild) params.push('rebuild=1');
  if (refresh) params.push('refresh=1');
  params.push(state.scope === 'history' ? 'scope=history' : 'scope=latest');
  const suffix = params.length ? `?${params.join('&')}` : '';
  const refreshBtn = $('hb-refresh');
  if (refreshBtn) refreshBtn.disabled = true;
  setStatus(
    rebuild ? '正在重新挑这一版的卡片…' : refresh ? '正在问 GitHub 要最新说明…' : '正在读 Hana 的更新说明…',
    { busy: true },
  );
  $('hb-rebuild').hidden = true;
  // 模型慢的时候得让人知道它在干活，不然一分钟没动静就像卡死了。
  // 后端最多跑两轮（各一百秒和九十秒），这里照实说时长，别再让人以为要等五分钟。
  const slowTimer = window.setTimeout(() => {
    setStatus('这条模型写得慢，还在挑。最多三分钟，出不来我就先拿原文条目摆着。', { busy: true });
  }, 25000);
  try {
    const data = await request(`/handbook/wall${suffix}`, undefined, WALL_IDLE_MS);
    state.data = data;
    state.tags = data.versions.map((row) => row.tag);
    state.showAll = false;
    state.ovAll = false;
    render();
    if (data.upToDate) setStatus(data.installed ? `你装的 ${data.installed} 已经是最新的。` : '已经是最新的。');
    else if (state.scope === 'latest') setStatus(`最新这版挑出 ${data.totalCards} 条。${data.newerCount ? `你后面还漏了 ${data.newerCount} 版。` : ''}`);
    else if (data.totalCards) setStatus(`读到 ${data.versions.filter((row) => row.cardCount > 0).length} 个版本，挑出 ${data.totalCards} 条。`);
  } catch (error) {
    // 刷新失败不该把已经看到的内容清掉：墙还在，只是这次没拉到新的。
    if (!state.data) {
      render();
      renderScope(null);
    }
    setStatus(error?.message || '这次没读出来，稍后再试。', { error: true });
  } finally {
    window.clearTimeout(slowTimer);
    if (refreshBtn) refreshBtn.disabled = false;
  }
}

function bind() {
  // 事件委托：卡片装在哪个容器里都算。
  // 展开块是插到容器外面去的（「接着问这条」按钮就在里面），所以监听必须挂在整页上，
  // 否则展开块里的按钮点了没反应。
  $('hb-page').addEventListener('click', onLeadClick);
  $('hb-page').addEventListener('click', onRowClick);
  $('hb-groups').addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    if (!event.target.closest('.hb-row-h')) return;
    event.preventDefault();
    onRowClick(event);
  });
  $('hb-refx').addEventListener('click', () => cite(null));
  $('hb-chat-back').addEventListener('click', () => closeChat());
  $('hb-send').addEventListener('click', ask);
  $('hb-rebuild').addEventListener('click', () => loadWall({ rebuild: true }));
  $('hb-refresh').addEventListener('click', () => loadWall({ refresh: true }));
  $('hb-scope').addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-value]');
    if (!btn || btn.disabled) return;
    const next = btn.dataset.value === 'history' ? 'history' : 'latest';
    if (next === state.scope) return;
    void loadWall({ scope: next });
  });
  $('hb-ta').addEventListener('input', function onInput() {
    this.style.height = 'auto';
    this.style.height = `${Math.min(this.scrollHeight, 120)}px`;
  });
  $('hb-ta').addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void ask();
    }
  });
}

// 首次切到这个视图才去读，不在知意一打开时就打 GitHub 和模型：
// 用户可能一辈子不点这一页，没必要为它付一次调用。
let started = false;
const section = $('view-handbook');
async function activate() {
  if (started) return;
  started = true;
  await loadWall();
}

window.addEventListener('zhiyi:view-change', (event) => {
  if (event.detail?.view === 'handbook') void activate();
});

bind();
if (section && section.classList.contains('on')) void activate();
