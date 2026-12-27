import { hana } from './sdk.js';
import { activeTimingIndex, buildReaderSegments, formatTimeLabel } from './voice-reader.js';
import { buildPolishRequest, normalizePolishSuggestions, polishStatusText } from './polish-draft.js';
import { initQuickNotes } from './quick-notes.js';
import { initQuickFavorites } from './quick-favorites.js';
import { followHostTheme } from './theme-report.js';
import { followPanelPalette } from './suggest-theme.js';

// 跟着宿主的深浅走，顺手把深浅报给 App（它再转给传音樱）；
// 面板的整套配色也跟着宿主当前主题（内置主题色）换算。
followHostTheme();
followPanelPalette();

const list = document.getElementById('list');
const empty = document.getElementById('empty');
const quickSection = document.getElementById('quick');
const quickList = document.getElementById('quick-list');
const quickEditor = document.getElementById('quick-editor');
const quickInput = document.getElementById('quick-input');
const quickAdd = document.getElementById('quick-add');
const editToggle = document.getElementById('edit-quick');
const renameButton = document.getElementById('rename-slug');
const renameHint = document.getElementById('rename-hint');
const slugNote = document.getElementById('slug-note');
const generateButton = document.getElementById('generate');
const genNote = document.getElementById('gen-note');
const recommendTab = document.getElementById('tab-recommend');
const toolsTab = document.getElementById('tab-tools');
const polishTab = document.getElementById('tab-polish');
const recommendPage = document.getElementById('recommend-page');
const toolsPage = document.getElementById('tools-page');
const toolsGrid = document.getElementById('tools-grid');
const openVoiceButton = document.getElementById('open-voice');
const voiceBackButton = document.getElementById('voice-back');
const openQueueButton = document.getElementById('open-queue');
const shutdownButton = document.getElementById('toggle-shutdown');
const shutdownLabel = document.getElementById('shutdown-label');
const shutdownHint = document.getElementById('shutdown-hint');
const quotaResumeButton = document.getElementById('toggle-quota-resume');
const quotaResumeLabel = document.getElementById('quota-resume-label');
const quotaResumeHint = document.getElementById('quota-resume-hint');
const quotaCompactSwitch = document.getElementById('quota-resume-compact');
const quotaCompactLabel = document.getElementById('quota-resume-compact-label');
const ballButton = document.getElementById('toggle-ball');
const ballLabel = document.getElementById('ball-label');
const ballHint = document.getElementById('ball-hint');
const queueBackButton = document.getElementById('queue-back');
const openNotesButton = document.getElementById('open-notes');
const notesBackButton = document.getElementById('notes-back');
const openFavoritesButton = document.getElementById('open-favorites');
const favBackButton = document.getElementById('fav-back');
const favView = document.getElementById('fav-view');
const queueView = document.getElementById('queue-view');
const queueTarget = document.getElementById('queue-target');
const queueInput = document.getElementById('queue-input');
const queueRoundsDown = document.getElementById('queue-rounds-down');
const queueRoundsUp = document.getElementById('queue-rounds-up');
const queueRoundsValue = document.getElementById('queue-rounds');
const queueStatusRow = document.getElementById('queue-status-row');
const queueStatus = document.getElementById('queue-status');
const queueStopButton = document.getElementById('queue-stop');
const queueCancelButton = document.getElementById('queue-cancel');
const queueSendButton = document.getElementById('queue-send');
const queueRepeatToggle = document.getElementById('queue-repeat-toggle');
const queueRepeat = document.getElementById('queue-repeat');
const queuePending = document.getElementById('queue-pending');
const queuePendingWhen = document.getElementById('queue-pending-when');
const queuePendingLeft = document.getElementById('queue-pending-left');
const queuePendingText = document.getElementById('queue-pending-text');
const queuePendingEdit = document.getElementById('queue-pending-edit');
const queuePendingRevoke = document.getElementById('queue-pending-revoke');
const queueCancelButtonEl = document.getElementById('queue-cancel');
const queueWhenButtons = [...document.querySelectorAll('.queue-when-btn')];
const queueClock = document.getElementById('queue-clock');
const queueDayToday = document.getElementById('queue-day-today');
const queueDayTomorrow = document.getElementById('queue-day-tomorrow');
const queueHourValue = document.getElementById('queue-hour');
const queueMinuteValue = document.getElementById('queue-minute');
const queueHourDown = document.getElementById('queue-hour-down');
const queueHourUp = document.getElementById('queue-hour-up');
const queueMinuteDown = document.getElementById('queue-minute-down');
const queueMinuteUp = document.getElementById('queue-minute-up');
const queueWhenNote = document.getElementById('queue-when-note');
const queueMinutesWrap = document.getElementById('queue-minutes');
const queueMinutesInput = document.getElementById('queue-minutes-input');
const queueMinutesNote = document.getElementById('queue-minutes-note');
const polishPage = document.getElementById('polish-page');
const polishInput = document.getElementById('polish-input');
const polishResult = document.getElementById('polish-result');
const polishResultBlock = document.getElementById('polish-result-block');
const polishRequire = document.getElementById('polish-require');
const polishSuggest = document.getElementById('polish-suggest');
const polishSuggestList = document.getElementById('polish-suggest-list');
const polishRunButton = document.getElementById('polish-run');
const polishQueueButton = document.getElementById('polish-queue');
const polishSendButton = document.getElementById('polish-send');
const polishStatus = document.getElementById('polish-status');
const voiceTarget = document.getElementById('voice-target');
const voiceNote = document.getElementById('voice-note');
const voiceSource = document.getElementById('voice-source');
const voiceList = document.getElementById('voice-list');
const voiceListView = document.getElementById('voice-list-view');
const voiceReaderView = document.getElementById('voice-reader-view');
const refreshVoiceButton = document.getElementById('refresh-voice');
const readerBackButton = document.getElementById('reader-back');
const readerPartner = document.getElementById('reader-partner');
const readerText = document.getElementById('reader-text');
const readerPaper = readerText.closest('.reader-paper');
const readerCount = document.getElementById('reader-count');
const readerDraft = document.getElementById('reader-draft');
const readerEditButton = document.getElementById('reader-edit');
const readerRestoreButton = document.getElementById('reader-restore');
const readerSpeakButton = document.getElementById('reader-speak');
const readerNote = document.getElementById('reader-note');
const retryVoiceButton = document.getElementById('retry-voice');
const voiceFavoriteButton = document.getElementById('voice-favorite');
const replyAudio = document.getElementById('reply-audio');
const playerToggle = document.getElementById('player-toggle');
const playIcon = playerToggle.querySelector('.play-icon');
const pauseIcon = playerToggle.querySelector('.pause-icon');
const playerProgress = document.getElementById('player-progress');
const playerCurrentTime = document.getElementById('player-current-time');
const playerDuration = document.getElementById('player-duration');
const volumeToggle = document.getElementById('volume-toggle');
const volumeOnIcon = volumeToggle.querySelector('.volume-on-icon');
const volumeOffIcon = volumeToggle.querySelector('.volume-off-icon');
const volumeRange = document.getElementById('volume-range');
const speedButton = document.getElementById('speed-button');
const speedMenu = document.getElementById('speed-menu');
const speedOptions = [...speedMenu.querySelectorAll('.speed-option')];

let editing = false;
let quickReplies = [];
let activePage = '';
let currentSessionId = '';
let recommendationHeight = 220;
let voiceRepliesLoaded = false;
// 列表还在读的时候不量高：那会儿列表是空的（只有两百出头），量一次会把面板缩一下。
let voiceLoading = false;
let voiceListSequence = 0;
let voiceAudioUrl = '';
let voiceReadSequence = 0;
let currentPartnerName = '';
let currentReadItem = null;
// 朗读稿：原文只在进来时读一次，改稿后合成用稿子；没改就照旧按 entryId 念整轮。
let readerOriginalText = '';
let readerDraftText = '';
let readerEdited = false;
let activeReaderMarks = [];
let readerMarkSpans = [];
let activeReaderMark = -1;
let highlightFrame = 0;
let currentPlaybackRate = 1;
// 本次朗读没能逐词点亮时的原因（空串 = 正常高亮）。播放、暂停时都要把它留在提示行。
let readerFallbackNote = '';
// 当前这段朗读的音频信息：收藏时要用（只存引用，不复制音频）。
let currentReadClip = null;
let currentVolume = 1;
let playerMuted = false;
let volumeBeforeMute = 1;
const POLISH_PANEL_HEIGHT = 420;
const POLISH_PANEL_HEIGHT_WITH_RESULT = 550;
const TOOLS_PANEL_HEIGHT = 300;
// 排队那层的高度不再写死：内容（尤其「定个时刻」展开的那排）变了就按实测报，
// 免得固定值高时一片空白、矮时一条滚动。
// 面板高度上限。
//
// 2026-10-28 实测：小工具那页含页签真实需要 561px，而当时上限是 560——
// 就差那 1px，底部还是有一条滚动。加高到 640 是为了给以后再加一行留余地，
// 它不把任何页面拉高（各页高度各自算），只是不再拦住「装不下」的那个。
const MAX_PANEL_HEIGHT = 640;
// 面板现在有三页：推荐回复、小工具、帮我理顺。页签与页面一一对应，切页时一起换。
// 这里只是「有哪几页」的静态清单；实际显示哪几页、按什么顺序，由设置里的
// quickPanelPages 决定（见 lib/quick-panel-pages.js），applyPanelPages 负责重排。
const PANEL_PAGES = [
  { key: 'recommend', tab: recommendTab, page: recommendPage },
  { key: 'polish', tab: polishTab, page: polishPage },
  { key: 'tools', tab: toolsTab, page: toolsPage },
];
// 当前真正显示的页，按设置里的顺序。没拿到设置前按旧顺序全显示。
let panelPageOrder = PANEL_PAGES.map((item) => item.key);
// 小工具那页现在有三层：入口格子、朗读、排队发送。记住停在哪一层。
let toolsSubView = 'grid';

// 排队发送：跟球上那个弹窗共用同一份话单，这里只是另一个入口。
let queueRounds = 1;
let queueBusy = false;
let queuePollTimer = null;
let queuePollSeq = 0;
// 上一次真的排出去的那份文案：稿子改了就说明旧的那份已经不是你要的了，
// 按钮要变成「重新排队」，否则改了字再按同一个按钮，人以为生效了其实没有。
let queueLastSent = '';
let queueActive = false;
// 排上之后不再是写稿那一套：设置区让位，只留一张待发卡。
let queueMode = 'compose';
// 「多说几遍」平时收着，点了才露出来（作者说这是小众需求）。
let queueRepeatOpen = false;
// 链上话单的定时与已发数：卡片上的倒计时与进度靠它算。
let queuePendingAt = 0;
// 定时：'now' | '5' | '30' | '60' | '180' | 'minutes' | 'clock'。
// 相对时长最常用（多少分钟后），自定义分钟数走 minutes，精确到点走 clock。
let queueWhen = 'now';
let queueScheduledAt = 0;
let queueMinutes = 10;
// 「定个时刻」里选中的是哪天几点（分钟按 5 分一格）。
let queueClockDay = 'today';
let queueClockHour = 8;
let queueClockMinute = 0;
let queueClockSeeded = false;
// 理顺这一页的状态：最初那版原话是安全锚点，上一版结果是「迭代」的依据。
// 两者都只活在这一页里，换会话就清掉。
let polishSource = '';
let polishLastResult = '';
let polishBusy = false;
// 出结果之后原稿又被改过，就不再接上一版改，重新起头。
let polishSourceDirty = false;

function panelSessionId() {
  const context = hana.inputPanel?.getContext?.();
  return String(context?.sessionId || currentSessionId || '').trim();
}

function syncPanelContext(context) {
  const nextSessionId = String(context?.sessionId || '').trim();
  const changed = nextSessionId !== currentSessionId;
  currentSessionId = nextSessionId;
  if (activePage === 'recommend' && Number.isFinite(context?.presentation?.height) && context.presentation.height > 0) {
    recommendationHeight = context.presentation.height;
  }
  if (changed) {
    voiceRepliesLoaded = false;
    voiceListSequence += 1;
    voiceReadSequence += 1;
    currentReadItem = null;
    currentPartnerName = '';
    releaseReplyAudio();
    voiceReaderView.hidden = true;
    voiceListView.hidden = toolsSubView !== 'voice';
    readerText.textContent = '';
    readerNote.textContent = '';
    resetReaderDraft('');
    retryVoiceButton.hidden = true;
    voiceList.textContent = '';
    // 换了一段对话，理顺的草稿也不能跟着过去（那句话是写给上一段 ta 的）。
    polishSource = '';
    polishLastResult = '';
    polishSourceDirty = false;
    if (polishInput) {
      polishInput.value = '';
      polishInput.rows = 5;
    }
    if (polishResult) polishResult.value = '';
    if (polishResultBlock) polishResultBlock.hidden = true;
    if (polishRequire) polishRequire.value = '';
    clearPolishSuggestions();
    if (polishQueueButton) polishQueueButton.hidden = true;
    if (polishSendButton) polishSendButton.hidden = true;
    renderPolishRunLabel();
    setPolishStatus('');
    // 换了一段对话，排队草稿也得清掉（那句话是写给上一段 ta 的）；
    // 排队本身跟对话走，面板只负责把新会话的状态重新拉一遍。
    if (queueInput) queueInput.value = '';
    queueLastSent = '';
    queueActive = false;
    queueWhen = 'now';
    queueClockSeeded = false;
    renderQueueRepeat();
    setQueueMode('compose');
    renderQueueWhen();
    renderQueueSendLabel();
    setQueueStatus('');
    if (queueStopButton) queueStopButton.hidden = true;
    // 换了一段对话，随手记的草稿也跟着换（别把上一段的话带过来）。
    quickNotes.setSession(nextSessionId);
    quotaResumeArmed = false;
    quotaResumeResetText = '';
    quotaResumeActiveCompact = false;
    renderQuotaResumeTile();
    if (activePage === 'tools' && toolsSubView === 'grid') void refreshQuotaResumeState();
    // 换了一段对话，上一段的起名结果不能跟过来（那句话说的是别的窗口）。
    renaming = false;
    renameButton.disabled = false;
    setRenameState(RENAME_HINT_IDLE);
    setSlugNote('');
    if (activePage === 'tools' && toolsSubView === 'voice') {
      void loadVoiceReplies({ force: true });
    } else if (activePage === 'tools' && toolsSubView === 'queue') {
      void refreshQueueState();
    } else {
      refreshVoiceButton.disabled = false;
      refreshVoiceButton.textContent = '刷新';
    }
  }
}

// 起名：现在住在小工具页里，是一格入口按钮。
// 按输入框所在的这段对话起名并写回，不依赖传音樱——球没开也能用，哪段对话点开就改哪段。
let renaming = false;
// 格子里那行小字就是这一格的状态（平时是说明，点了就变「起名中…」）。
const RENAME_HINT_IDLE = '给这段对话起个名';

function setRenameState(text) {
  if (!renameHint) return;
  renameHint.textContent = text;
}

function setSlugNote(text, { bad = false, undo = false } = {}) {
  if (!slugNote) return;
  // 结果行多一行/少一行都会改总高，量一下再报（不在推荐页时那函数自己会跳过）。
  schedulePanelHeight();
  slugNote.textContent = '';
  slugNote.classList.toggle('bad', bad === true);
  if (!text) return;
  slugNote.append(document.createTextNode(text));
  // 「还原」只给成功那次：失败的时候没有任何东西可还原。
  if (undo !== true) return;
  const undoBtn = document.createElement('button');
  undoBtn.type = 'button';
  undoBtn.className = 'slug-undo';
  undoBtn.textContent = '还原';
  undoBtn.addEventListener('click', () => void undoTypedTitle());
  slugNote.append(undoBtn);
}

async function renameCurrentSession() {
  if (renaming) return;
  const sessionId = panelSessionId();
  if (!sessionId) {
    setSlugNote('不知道这是哪段对话，收起面板重新点一次输入栏按钮。', { bad: true });
    return;
  }
  renaming = true;
  renameButton.disabled = true;
  setRenameState('起名中…');
  setSlugNote('');
  try {
    const response = await hana.api.fetch('/suggest-panel/rename', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId }),
    });
    const payload = await response.json();
    if (!response.ok || payload?.ok !== true) throw new Error(payload?.error || '没改成，再试一次。');
    const title = String(payload?.title || '').trim();
    // 兜底和换模型都要标出来：一个不是模型起的名，一个是另一条模型起的，不能装作正常完成。
    const notes = [];
    if (payload?.fallback) notes.push('兜底');
    if (payload?.degraded) notes.push(`${payload?.model || '另一条模型'} 拟的`);
    setSlugNote(`已改为：${title}${notes.length ? `（${notes.join('，')}）` : ''}`, { undo: true });
  } catch (error) {
    setSlugNote(String(error?.message || '没改成，再试一次。').slice(0, 160), { bad: true });
  } finally {
    renaming = false;
    renameButton.disabled = false;
    setRenameState(RENAME_HINT_IDLE);
  }
}

async function undoTypedTitle() {
  if (renaming) return;
  const sessionId = panelSessionId();
  if (!sessionId) return;
  renaming = true;
  renameButton.disabled = true;
  try {
    const response = await hana.api.fetch('/session-title/undo', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId }),
    });
    const payload = await response.json();
    if (!response.ok || payload?.ok !== true) throw new Error(payload?.error || '没撤回成。');
    setSlugNote(`已还原：${payload?.restoredTitle || '无标题'}`);
  } catch (error) {
    setSlugNote(String(error?.message || '没撤回成。').slice(0, 160), { bad: true });
  } finally {
    renaming = false;
    renameButton.disabled = false;
  }
}

renameButton?.addEventListener('click', () => void renameCurrentSession());

async function setPanelHeight(height) {
  try {
    await hana.inputPanel?.setPresentation?.({ height: Math.max(160, Math.min(MAX_PANEL_HEIGHT, Math.round(Number(height) || 220))), expanded: true });
  } catch {
    // 面板高度调整失败时仍可在当前高度内滚动使用。
  }
}

// 推荐页、理顺页的高度都按实测来。
//
// 后端 estimatePanelHeight 只是「面板刚挂上去、页面脚本还没跑」时的初值，
// 它按条数乘，实机量下来两边都对不上：一条常用算 208、实际要 216（差 8px，
// 正好多出一条竖向滚动条）；三条常用算 288、实际还是 216（三颗短的挤在同一行）。
// 理顺页更直接，写死 420（无结果）/ 550（有结果），实测是 392 / 522 / 579，
// 空的时候多一截白、出候选的时候又不够。所以页面一跑起来就自己量。
let lastMeasuredPanelHeight = 0;
let polishMeasuredHeight = 0;
let measureTimer = 0;

function measureContentHeight() {
  const panel = document.querySelector('.panel');
  if (!panel) return 0;
  // .panel 带 min-height:100%，平时被 iframe 撑满，直接量永远等于当前高度。
  // 把这条约束临时摘掉再量；同一个任务里改回来，画不出来。
  const prev = panel.style.minHeight;
  panel.style.minHeight = '0';
  const height = Math.ceil(panel.getBoundingClientRect().height);
  panel.style.minHeight = prev;
  return height;
}

// 面板关掉再点开时，iframe 是复用的，页面不会重新加载，也就不会再跑一次量高。
// 宿主那边按后端初值重设高度，于是内容多的页底下空一截、内容少的页被切一刀。
// 这里常驻一个低速校验：内容高和窗口高差出 3px 就自己纠正一次。
let heightWatchTimer = 0;

function watchPanelHeight() {
  clearInterval(heightWatchTimer);
  heightWatchTimer = setInterval(() => {
    if (document.hidden) return;
    let target = 0;
    if (activePage === 'tools') {
      // 收藏首次还在加载时先不量：空列表量出来只有 240，会先把面板缩一下。
      if (toolsSubView === 'favorites') {
        if (typeof quickFavorites === 'undefined' || !quickFavorites.isReady()) return;
      }
      // 朗读列表还在读的时候也不量：那一刻列表空着，只有两百出头，会把面板缩一下。
      if (toolsSubView === 'voice' && voiceLoading) return;
      target = measureToolsPageHeight();
    }
    else if (activePage === 'recommend' || activePage === 'polish') target = measureContentHeight();
    if (!target) return;
    if (Math.abs(target - window.innerHeight) <= 3) return;
    void setPanelHeight(target);
  }, 1200);
}

function schedulePanelHeight() {
  // 小工具页有自己的量法（三层子视图各有各的底），这里只管推荐/理顺两页，
  // 外加格子那层（起名结果那行一冒出来就变高，以前只能等 1.2 秒一次的校对）。
  if (activePage === 'tools') {
    if (toolsSubView === 'grid') void setQueueHeight();
    return;
  }
  if (activePage !== 'recommend' && activePage !== 'polish') return;
  const page = activePage;
  clearTimeout(measureTimer);
  measureTimer = setTimeout(() => {
    void (async () => {
      // 等一拍：hidden 刚切、列表刚填，布局还没算完，这时量到的是上一版。
      // 不用 requestAnimationFrame：面板折叠/窗口在后台时它不一定会叫醒，
      // 高度就一直停在旧值。定时器两条路都跑。
      await new Promise((resolve) => setTimeout(resolve, 16));
      if (activePage !== page) return;
      const height = measureContentHeight();
      if (!height) return;
      if (Math.abs(height - lastMeasuredPanelHeight) <= 1) return;
      lastMeasuredPanelHeight = height;
      if (page === 'recommend') recommendationHeight = height;
      else polishMeasuredHeight = height;
      await setPanelHeight(height);
    })();
  }, 30);
}

function releaseReplyAudio() {stopHighlightLoop();
  if (replyAudio) {
    replyAudio.pause();
    replyAudio.removeAttribute('src');
    replyAudio.load?.();
  }
  if (voiceAudioUrl) {
    URL.revokeObjectURL(voiceAudioUrl);
    voiceAudioUrl = '';
  }
  currentReadClip = null;
  if (voiceFavoriteButton) {
    voiceFavoriteButton.hidden = true;
    voiceFavoriteButton.textContent = '♡ 收藏';
    voiceFavoriteButton.disabled = false;
  }
  activeReaderMarks = [];
  readerMarkSpans = [];
  activeReaderMark = -1;
  setPlayerPlaying(false);
  playerToggle.disabled = true;
  playerProgress.disabled = true;
  volumeToggle.disabled = true;
  volumeRange.disabled = true;
  speedButton.disabled = true;
  speedMenu.hidden = true;
  speedButton.setAttribute('aria-expanded', 'false');
  playerProgress.value = '0';
  playerProgress.style.setProperty('--range-progress', '0%');
  playerCurrentTime.textContent = '0:00';
  playerDuration.textContent = '0:00';
}

function renderReaderText(text, timings = []) {
  const result = buildReaderSegments(text, timings);
  readerText.replaceChildren();
  readerPaper.scrollTop = 0;
  readerMarkSpans = [];
  activeReaderMarks = result.marks;
  activeReaderMark = -1;
  for (const segment of result.segments) {
    if (segment.type === 'mark') {
      const word = document.createElement('span');
      word.className = 'reader-mark';
      word.textContent = segment.text;
      readerText.append(word);
      readerMarkSpans.push(word);
    } else {
      readerText.append(document.createTextNode(segment.text));
    }
  }
  // 不亮的时候把原因写出来：是压根没拿到时间戳，还是拿到了却跟原文对不上。
  return {
    hasMarks: activeReaderMarks.length > 0,
    covered: result.covered || 0,
    eligibleCharacters: result.eligibleCharacters || 0,
    timedRows: Array.isArray(timings) ? timings.length : 0,
  };
}

function paintReaderMark(index) {
  if (activeReaderMark === index) return;
  readerMarkSpans[activeReaderMark]?.classList.remove('is-active');
  activeReaderMark = index;
  const currentMark = readerMarkSpans[activeReaderMark];
  currentMark?.classList.add('is-active');
  if (!currentMark) return;

  const paper = readerPaper;
  if (!paper) return;
  const markRect = currentMark.getBoundingClientRect();
  const paperTop = paper.getBoundingClientRect().top + paper.clientTop;
  const paperBottom = paperTop + paper.clientHeight;
  const inset = 16;
  if (markRect.top < paperTop + inset) {
    paper.scrollTop -= paperTop + inset - markRect.top;
  } else if (markRect.bottom > paperBottom - inset) {
    paper.scrollTop += markRect.bottom - (paperBottom - inset);
  }
}

function setPlayerPlaying(playing) {
  playerToggle.classList.toggle('is-playing', playing);
  playerToggle.setAttribute('aria-label', playing ? '暂停朗读' : '播放朗读');
  // 这几个图标是 <svg>：hidden 属性定义在 HTMLElement 上，SVGElement 没有它，
  // 所以 `svg.hidden = true` 只会挂一个普通 JS 属性，不生成 HTML 属性，
  // CSS 的 [hidden]{display:none} 就永远匹配不上——图标会卡在初始状态不动。
  // 走 Element.toggleAttribute 才是真属性。
  playIcon.toggleAttribute('hidden', playing);
  pauseIcon.toggleAttribute('hidden', !playing);
}

function syncPlayerButtonState() {
  setPlayerPlaying(!replyAudio.paused && !replyAudio.ended);
}

function updatePlayerProgress() {
  const duration = Number(replyAudio.duration);
  const current = Number(replyAudio.currentTime) || 0;
  const ratio = Number.isFinite(duration) && duration > 0 ? Math.min(1, Math.max(0, current / duration)) : 0;
  playerCurrentTime.textContent = formatTimeLabel(current);
  playerDuration.textContent = formatTimeLabel(duration);
  playerProgress.value = String(Math.round(ratio * 1000));
  playerProgress.style.setProperty('--range-progress', `${ratio * 100}%`);
  playerProgress.disabled = !Number.isFinite(duration) || duration <= 0;
}

function syncVolumeControls() {
  replyAudio.volume = currentVolume;
  replyAudio.muted = playerMuted;
  volumeRange.value = String(Math.round(currentVolume * 100));
  volumeRange.style.setProperty('--range-progress', `${currentVolume * 100}%`);
  volumeToggle.setAttribute('aria-pressed', String(playerMuted));
  volumeToggle.setAttribute('aria-label', playerMuted ? '取消静音' : '静音');
  const silent = playerMuted || currentVolume === 0;
  // 同上：SVG 图标只能用 toggleAttribute 控制显隐。
  volumeOnIcon.toggleAttribute('hidden', silent);
  volumeOffIcon.toggleAttribute('hidden', !silent);
}

function setPlaybackRate(rate) {
  currentPlaybackRate = Number(rate) || 1;
  replyAudio.playbackRate = currentPlaybackRate;
  speedButton.textContent = `${currentPlaybackRate}×`;
  speedOptions.forEach((option) => {
    const selected = Number(option.dataset.rate) === currentPlaybackRate;
    option.classList.toggle('active', selected);
    option.setAttribute('aria-checked', String(selected));
  });
}

function setPlayerControlsEnabled(enabled) {
  playerToggle.disabled = !enabled;
  volumeToggle.disabled = !enabled;
  volumeRange.disabled = !enabled;
  speedButton.disabled = !enabled;
  if (!enabled) playerProgress.disabled = true;
}

function updatePlaybackFrame() {
  updatePlayerProgress();
  const at = (Number(replyAudio.currentTime) || 0) * 1000;
  paintReaderMark(activeTimingIndex(activeReaderMarks, at));
  if (!replyAudio.paused && !replyAudio.ended) highlightFrame = requestAnimationFrame(updatePlaybackFrame);
  else highlightFrame = 0;
}

function stopHighlightLoop() {
  if (highlightFrame) cancelAnimationFrame(highlightFrame);
  highlightFrame = 0;
}

function renderVoiceReplies(replies) {
  voiceList.textContent = '';
  const items = Array.isArray(replies) ? replies : [];
  if (!items.length) return;
  items.forEach((item) => {
    const row = document.createElement('li');
    row.className = 'voice-row';

    const copy = document.createElement('div');
    copy.className = 'voice-copy';
    const preview = document.createElement('div');
    preview.className = 'voice-preview';
    preview.textContent = String(item?.preview || '（这条回复没有预览文字）');
    const meta = document.createElement('div');
    meta.className = 'voice-meta';
    meta.textContent = `${item?.isLatest ? '最新 · ' : ''}${Math.max(0, Number(item?.chars) || 0)} 字`;
    copy.append(preview, meta);

    const readButton = document.createElement('button');
    readButton.className = 'mini-btn voice-read';
    readButton.type = 'button';
    // 不叫「朗读」了：点进去只是看稿，合成要自己按一下（实机：以前一点就默默花钱合成）。
    readButton.textContent = '查看';
    if (!String(item?.entryId || '').trim()) {
      readButton.disabled = true;
      readButton.title = '这条回复暂时无法定位';
    } else {
      readButton.addEventListener('click', () => void openReply(item, readButton));
    }

    row.append(copy, readButton);
    voiceList.append(row);
  });
}

async function loadVoiceReplies({ force = false } = {}) {
  if (voiceRepliesLoaded && !force) return;
  const requestSequence = ++voiceListSequence;
  const sessionId = panelSessionId();
  if (!sessionId) {
    voiceRepliesLoaded = false;
    voiceNote.textContent = '没识别到当前对话。收起面板后，从目标对话重新打开。';
    voiceList.textContent = '';
    refreshVoiceButton.disabled = false;
    refreshVoiceButton.textContent = '刷新';
    void setVoiceHeight();
    return;
  }
  voiceLoading = true;
  refreshVoiceButton.disabled = true;
  refreshVoiceButton.textContent = '读取中…';
  voiceNote.textContent = '正在读取这段对话的最近回复…';
  try {
    const response = await hana.api.fetch(`/voice/replies?sessionId=${encodeURIComponent(sessionId)}&limit=8`);
    const payload = await response.json();
    if (requestSequence !== voiceListSequence || sessionId !== panelSessionId()) return;
    if (!response.ok || payload?.ok !== true) throw new Error(payload?.error || '回复列表读不出来。');
    const replies = Array.isArray(payload.replies) ? payload.replies : [];
    currentPartnerName = String(payload.session?.agentName || '').trim();
    voiceTarget.textContent = currentPartnerName ? `${currentPartnerName}的最近回复` : '当前对话的最近回复';
    // 面板读的是「面板所在的窗口」那段对话。把窗口名写出来，
    // 免得在旧窗口里打开面板、看到的却是另一段对话还以为列表坏了。
    const sourceTitle = String(payload.session?.currentTitle || '').trim();
    if (voiceSource) {
      voiceSource.textContent = sourceTitle
        ? `读的是「${sourceTitle}」这段对话。`
        : '读的是这个窗口的对话。';
    }
    renderVoiceReplies(replies);
    voiceRepliesLoaded = true;
    voiceNote.textContent = replies.length ? '选一条回复，进入专门的朗读页面。' : '当前对话还没有可朗读的回复。';
  } catch (error) {
    if (requestSequence !== voiceListSequence || sessionId !== panelSessionId()) return;
    voiceNote.textContent = String(error?.message || '回复列表读不出来。').slice(0, 200);
    voiceRepliesLoaded = false;
  } finally {
    if (requestSequence === voiceListSequence) {
      voiceLoading = false;
      refreshVoiceButton.disabled = false;
      refreshVoiceButton.textContent = '刷新';
      // 列表填完之后高度跟着行数变，按实测重新报一次。
      void setVoiceHeight();
    }
  }
}

function readerCharCount(text) {
  return String(text || '').replace(/\s+/g, '').length;
}

function updateReaderCount() {
  paintReaderCount(readerDraftText);
}

function paintReaderCount(text) {
  const count = readerCharCount(text);
  readerCount.textContent = count ? `${count} 字` : '';
}

function setReaderEditing(on) {
  const editing = Boolean(on);
  readerDraft.hidden = !editing;
  readerText.hidden = editing;
  readerEditButton.textContent = editing ? '保存改稿' : '改稿';
  readerSpeakButton.hidden = editing;
  readerRestoreButton.hidden = editing ? false : !readerEdited;
  if (editing) {
    readerDraft.value = readerDraftText;
    readerDraft.scrollTop = 0;
    readerDraft.focus();
    const end = readerDraft.value.length;
    readerDraft.setSelectionRange(end, end);
  }
}

function resetReaderDraft(text = '') {
  readerOriginalText = String(text || '');
  readerDraftText = readerOriginalText;
  readerEdited = false;
  readerDraft.value = '';
  setReaderEditing(false);
  updateReaderCount();
}

function saveReaderDraft() {
  const next = readerDraft.value.trim();
  if (!readerCharCount(next)) {
    readerNote.textContent = '稿子删空了，没东西可读。留一点字，或者点「还原原文」。';
    return false;
  }
  readerDraftText = next;
  readerEdited = readerDraftText !== readerOriginalText;
  renderReaderText(readerDraftText);
  setReaderEditing(false);
  updateReaderCount();
  readerNote.textContent = readerEdited
    ? '改稿只在这次念的时候生效，不会动聊天里的原回复。'
    : '和原文一样，点「朗读这篇」开始合成。';
  return true;
}

function restoreReaderOriginal() {
  readerDraftText = readerOriginalText;
  readerEdited = false;
  if (!readerDraft.hidden) {
    // 还在编辑态：先把框里的字换回原文，不替她关掉编辑。
    readerDraft.value = readerDraftText;
    return;
  }
  renderReaderText(readerDraftText);
  updateReaderCount();
  readerNote.textContent = '已还原成原文。';
}

/** 进阅读页：只看稿，不合成。合成要她自己在页里按一下。 */
async function openReply(item) {
  const sessionId = panelSessionId();
  const entryId = String(item?.entryId || '').trim();
  if (!sessionId || !entryId) {
    voiceNote.textContent = '没认出这条回复属于哪段对话，刷新列表后再试。';
    return;
  }
  const sequence = ++voiceReadSequence;
  currentReadItem = item;
  voiceListView.hidden = true;
  voiceReaderView.hidden = false;
  readerPartner.textContent = currentPartnerName ? `${currentPartnerName}的回复` : '这条回复';
  retryVoiceButton.hidden = true;
  setPlayerControlsEnabled(false);
  releaseReplyAudio();
  readerFallbackNote = '';
  resetReaderDraft(String(item?.text || item?.preview || ''));
  renderReaderText(readerDraftText);
  readerSpeakButton.disabled = !readerCharCount(readerDraftText);
  readerNote.textContent = item?.truncated
    ? '正在取完整正文…'
    : '先看稿子。不想读的段落直接删掉，再点「朗读这篇」。';
  await setVoiceHeight();
  if (!item?.truncated) return;
  // 长回复：列表里的 text 只到 1200 字，编辑器要拿全文，否则后半截一删就没了。
  const previewText = readerDraftText;
  try {
    const params = new URLSearchParams({ sessionId });
    if (Array.isArray(item.entryIds) && item.entryIds.length) params.set('entryIds', item.entryIds.join(','));
    else params.set('entryId', entryId);
    const response = await hana.api.fetch(`/voice/reply-text?${params.toString()}`);
    const payload = await response.json();
    if (!response.ok || payload?.ok !== true) throw new Error(payload?.error || '全文没取到。');
    if (sequence !== voiceReadSequence || sessionId !== panelSessionId()) return;
    // 她已经动手改了就不覆盖。
    if (readerDraftText !== previewText) return;
    resetReaderDraft(String(payload.text || ''));
    renderReaderText(readerDraftText);
    readerSpeakButton.disabled = !readerCharCount(readerDraftText);
    void setVoiceHeight();
    readerNote.textContent = '完整正文取回来了。不想读的段落直接删掉，再点「朗读这篇」。';
  } catch {
    if (sequence !== voiceReadSequence) return;
    readerNote.textContent = '完整正文没取到，编辑器里只有开头那一段；直接点「朗读这篇」仍会念整条。';
  }
}

/** 合成当前朗读稿：改过就走文字通道，没改过还是照 entryIds 念整轮。 */
async function speakCurrent() {
  const item = currentReadItem;
  const sessionId = panelSessionId();
  if (!item || !sessionId) return;
  // 没点保存就直接按键：先把编辑框里的字收下。
  if (!readerDraft.hidden && !saveReaderDraft()) return;
  const text = String(readerDraftText || '').trim();
  if (!readerCharCount(text)) {
    readerNote.textContent = '没有可读的内容了。';
    readerSpeakButton.disabled = true;
    return;
  }
  const entryId = String(item?.entryId || '').trim();
  const edited = readerEdited || text !== readerOriginalText;
  const sequence = ++voiceReadSequence;
  readerSpeakButton.disabled = true;
  readerSpeakButton.textContent = '合成中…';
  readerNote.textContent = '正在合成这段回复…';
  retryVoiceButton.hidden = true;
  setPlayerControlsEnabled(false);
  releaseReplyAudio();
  readerFallbackNote = '';
  try {
    await setVoiceHeight();
    if (sequence !== voiceReadSequence || sessionId !== panelSessionId()) return;
    const response = await hana.api.fetch('/voice/speak', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(edited
        ? { sessionId, entryId: '', entryIds: [], text, draft: true }
        : { sessionId, entryId, entryIds: Array.isArray(item?.entryIds) ? item.entryIds : [] }),
    });
    const payload = await response.json();
    if (!response.ok || payload?.ok !== true) throw new Error(payload?.error || '这条回复没合成出来。');
    if (sequence !== voiceReadSequence || sessionId !== panelSessionId()) return;

    const clipResponse = await hana.api.fetch(`/voice/clip/${encodeURIComponent(payload.clipId)}?format=${encodeURIComponent(payload.format || 'mp3')}`);
    if (!clipResponse.ok) throw new Error('语音已经合成，但播放器没取到音频。');
    const blob = await clipResponse.blob();
    if (!blob.size) throw new Error('播放器拿到的是空音频。');
    if (sequence !== voiceReadSequence || sessionId !== panelSessionId()) return;

    voiceAudioUrl = URL.createObjectURL(blob);
    replyAudio.src = voiceAudioUrl;
    replyAudio.volume = currentVolume;
    replyAudio.muted = playerMuted;
    replyAudio.playbackRate = currentPlaybackRate;
    replyAudio.load();
    const spokenText = String(payload.text || text);
    currentReadClip = {
      clipId: String(payload.clipId || ''),
      format: payload.format === 'wav' ? 'wav' : 'mp3',
      text: spokenText,
      voiceId: String(payload.voiceId || ''),
      agentId: String(payload.agentId || ''),
    };
    if (voiceFavoriteButton) voiceFavoriteButton.hidden = !currentReadClip.clipId;
    const markInfo = renderReaderText(spokenText, payload.timings);
    const hasMarks = markInfo.hasMarks;
    const reused = payload.cached === true;
    setPlayerControlsEnabled(true);
    syncVolumeControls();
    setPlaybackRate(currentPlaybackRate);
    updatePlayerProgress();
    readerNote.textContent = hasMarks
      ? '文字会跟着声音逐词点亮。'
      : markInfo.timedRows
        // 不亮的时候把原因写出来：是压根没拿到时间戳，还是拿到了却跟原文对不上。
        ? `这段没能逐词点亮：只对上 ${markInfo.covered}/${markInfo.eligibleCharacters} 字（收到 ${markInfo.timedRows} 条时间戳）。全文照常播放。`
        : '这次语音没有逐字时间戳，全文照常播放。';
    readerFallbackNote = hasMarks ? '' : readerNote.textContent;
    try {
      await replyAudio.play();
      syncPlayerButtonState();
      if (!replyAudio.paused && !replyAudio.ended) {
        readerNote.textContent = reused
          ? '正在播放现成的语音。'
          : hasMarks ? '正在播放；文字会跟着声音逐词点亮。' : '正在播放。';
      } else {
        readerNote.textContent = replyAudio.currentTime > 0 ? '已暂停，可以继续播放或拖动进度。' : '语音已准备好，点播放键开始。';
      }
    } catch {
      syncPlayerButtonState();
      readerNote.textContent = '语音已准备好，点播放键开始。';
    }
  } catch (error) {
    if (sequence !== voiceReadSequence) return;
    readerNote.textContent = String(error?.message || '朗读失败了，再试一次。').slice(0, 200);
    retryVoiceButton.hidden = false;
  } finally {
    readerSpeakButton.textContent = '朗读这篇';
    readerSpeakButton.disabled = !readerCharCount(readerDraftText);
  }
}

// ── 排队发送（面板这一侧）──
// 跟球上那个弹窗是同一套东西：一行一句、每句排 N 轮、能看进度能停。
// 两边共用 App 里的同一份话单，所以这里排的跟球上排的是同一件事。
function renderQueueRounds() {
  if (queueRoundsValue) queueRoundsValue.textContent = String(queueRounds);
  if (queueRoundsDown) queueRoundsDown.disabled = queueRounds <= 1;
  if (queueRoundsUp) queueRoundsUp.disabled = queueRounds >= 50;
}

function stepQueueRounds(delta) {
  const next = Math.max(1, Math.min(50, queueRounds + Number(delta || 0)));
  if (next === queueRounds) return;
  queueRounds = next;
  renderQueueRounds();
}

/** 分钟数收敛到 1~1440（一天），空值给默认。 */
function clampQueueMinutes(value = queueMinutesInput?.value ?? queueMinutes) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return 10;
  return Math.max(1, Math.min(1440, n));
}

/** 相对档：排上就发 / 多少分钟后 / 定个时刻。返回要用的时间戳（0 表示不设时间）。 */
function queueWhenStamp() {
  if (queueWhen === 'now') return 0;
  if (queueWhen === 'clock') return queueClockStamp();
  if (queueWhen === 'minutes') return Date.now() + clampQueueMinutes() * 60_000;
  const minutes = Number(queueWhen);
  if (!Number.isFinite(minutes) || minutes <= 0) return 0;
  return Date.now() + minutes * 60_000;
}

/** 「今天/明天 + 时:分」换成时间戳。 */
function queueClockStamp(day = queueClockDay, hour = queueClockHour, minute = queueClockMinute) {
  const now = new Date();
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, 0, 0);
  if (day === 'tomorrow') at.setDate(at.getDate() + 1);
  return at.getTime();
}

/** 切到「定个时刻」时给个不尴尬的默认值：下一个整点。 */
function resetQueueClock() {
  const now = new Date();
  const next = new Date(now.getTime() + 60 * 60_000);
  next.setMinutes(0, 0, 0);
  queueClockHour = next.getHours();
  queueClockMinute = 0;
  queueClockDay = next.toDateString() === now.toDateString() ? 'today' : 'tomorrow';
}

/** 定时那一刻说成人话：今天 20:30 / 明天 08:00。 */
function describeQueueStamp(at) {
  const d = new Date(Number(at) || 0);
  const clock = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const dayStart = (value) => { const x = new Date(value); x.setHours(0, 0, 0, 0); return x.getTime(); };
  const days = Math.round((dayStart(at) - dayStart(Date.now())) / 86_400_000);
  if (days <= 0) return `今天 ${clock}`;
  if (days === 1) return `明天 ${clock}`;
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${clock}`;
}

/** 时/分步进（分钟按 5 分一格，绕回 24 小时）。 */
function stepQueueClock(hourDelta, minuteDelta) {
  let total = queueClockHour * 60 + queueClockMinute + hourDelta * 60 + minuteDelta;
  total = ((total % 1440) + 1440) % 1440;
  queueClockHour = Math.floor(total / 60);
  queueClockMinute = total % 60;
  renderQueueWhen();
}

/** 切换什么时候发；切到「定个时刻」时第一次给个默认钟点。 */
function setQueueWhen(value) {
  const known = ['now', '5', '30', '60', '180', 'minutes', 'clock'];
  queueWhen = known.includes(String(value)) ? String(value) : 'now';
  if (queueWhen === 'clock' && !queueClockSeeded) {
    resetQueueClock();
    queueClockSeeded = true;
  }
  if (queueWhen === 'minutes' && queueMinutesInput && !queueMinutesInput.value) {
    queueMinutesInput.value = String(queueMinutes);
  }
  renderQueueWhen();
  void setQueueHeight();
}

async function setQueueHeight() {
  await new Promise((resolve) => requestAnimationFrame(() => resolve()));
  await setPanelHeight(measureToolsPageHeight());
}

// 朗读两层（回复列表 / 阅读页）也按实测报高度：列表最多 8 条、阅读页的纸有 max-height，
// 写死 460 / 560 会先撑出一截（460 通常比真需要的高），过一会儿被校对收回来。
async function setVoiceHeight() {
  if (activePage !== 'tools' || toolsSubView !== 'voice') return;
  await new Promise((resolve) => requestAnimationFrame(() => resolve()));
  await setPanelHeight(measureToolsPageHeight());
}

/** 把选中的档位铺到界面上：胶囊高亮 + 展开那一排。 */
function renderQueueWhen() {
  const clock = queueWhen === 'clock';
  const minutes = queueWhen === 'minutes';
  for (const btn of queueWhenButtons) {
    const on = btn.dataset.when === queueWhen;
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-pressed', String(on));
  }
  if (queueClock) queueClock.hidden = !clock;
  if (queueMinutesWrap) queueMinutesWrap.hidden = !minutes;
  if (!clock && !minutes) {
    queueScheduledAt = 0;
    if (queueWhenNote) queueWhenNote.textContent = '';
    if (queueMinutesNote) queueMinutesNote.textContent = '';
    return;
  }
  if (minutes) {
    queueScheduledAt = queueWhenStamp();
    if (queueMinutesNote) {
      queueMinutesNote.textContent = `${describeQueueStamp(queueScheduledAt)} 发 · ${clampQueueMinutes()} 分钟后`;
    }
    return;
  }
  queueScheduledAt = queueClockStamp();
  if (queueHourValue) queueHourValue.textContent = String(queueClockHour).padStart(2, '0');
  if (queueMinuteValue) queueMinuteValue.textContent = String(queueClockMinute).padStart(2, '0');
  queueDayToday?.classList.toggle('on', queueClockDay === 'today');
  queueDayToday?.setAttribute('aria-pressed', String(queueClockDay === 'today'));
  queueDayTomorrow?.classList.toggle('on', queueClockDay === 'tomorrow');
  queueDayTomorrow?.setAttribute('aria-pressed', String(queueClockDay === 'tomorrow'));
  if (queueWhenNote) {
    queueWhenNote.textContent = queueScheduledAt <= Date.now() + 5_000
      ? `今天这个点已经过了，发的时候按明天 ${String(queueClockHour).padStart(2, '0')}:${String(queueClockMinute).padStart(2, '0')} 算`
      : `${describeQueueStamp(queueScheduledAt)} 发`;
  }
}

function setQueueStatus(text, tone = '') {
  if (queueStatus) {
    queueStatus.textContent = String(text || '');
    queueStatus.dataset.tone = tone;
  }
  if (queueStatusRow) queueStatusRow.hidden = !text;
}

/** 稿子跟上次排出去的不一样，且现在还有一份在跑：这一下是「重排」，不是「再排一份」。 */
function queueDraftChanged() {
  const text = String(queueInput?.value || '').trim();
  return Boolean(text) && text !== queueLastSent;
}

function renderQueueSendLabel() {
  if (!queueSendButton) return;
  queueSendButton.textContent = queueActive && queueDraftChanged() ? '重新发出' : '发出去';
}

/** 「多说几遍」那行：平时收着，点开才露；收起时回到 1 遍，不留隐形状态。 */
function renderQueueRepeat() {
  if (queueRepeatToggle) {
    queueRepeatToggle.setAttribute('aria-expanded', String(queueRepeatOpen));
    queueRepeatToggle.textContent = queueRepeatOpen ? '收起' : '想让它多说几遍';
  }
  // 不单靠 hidden 属性：这几块都是 flex，CSS 缓存一遇上旧版本就会把它盖掉。
  if (queueRepeat) {
    queueRepeat.hidden = !queueRepeatOpen;
    queueRepeat.style.display = queueRepeatOpen ? '' : 'none';
  }
  if (!queueRepeatOpen && queueRounds !== 1) {
    queueRounds = 1;
    renderQueueRounds();
  }
}

/** 写稿态 / 待发态：排上之后把整块设置收起来，只留卡片。 */
function setQueueMode(mode) {
  const pending = mode === 'pending';
  queueMode = pending ? 'pending' : 'compose';
  if (queuePending) {
    queuePending.hidden = !pending;
    queuePending.style.display = pending ? '' : 'none';
  }
  const composeParts = [
    queueInput,
    document.querySelector('.queue-when'),
    document.querySelector('.queue-foot'),
    document.querySelector('.queue-actions'),
  ];
  for (const el of composeParts) {
    if (!el) continue;
    el.hidden = pending;
    el.style.display = pending ? 'none' : '';
  }
  // 「多说几遍」那行的显隐只归 renderQueueRepeat 管：上面这个循环不能碰它，
  // 一碰就把「收起」写回可见（实机：明明没点，那行一直在）。
  if (pending) {
    if (queueRepeat) {
      queueRepeat.hidden = true;
      queueRepeat.style.display = 'none';
    }
  } else {
    renderQueueRepeat();
  }
  if (pending) setQueueStatus('');
}

/** 卡片上那两行：什么时候发、还剩多久；下面一行是稿子的头一句，点一下就能改。 */
function renderQueuePending() {
  if (queueMode !== 'pending') return;
  const at = Number(queuePendingAt) || 0;
  if (queuePendingWhen) queuePendingWhen.textContent = at ? `${describeQueueStamp(at)} 发` : 'ta 说完就发';
  if (queuePendingLeft) {
    if (!at) {
      queuePendingLeft.textContent = '等 ta 这轮说完';
    } else {
      const left = at - Date.now();
      if (left <= 60_000) queuePendingLeft.textContent = '马上就到点';
      else if (left < 3_600_000) queuePendingLeft.textContent = `还有 ${Math.round(left / 60_000)} 分钟`;
      else queuePendingLeft.textContent = `还有 ${Math.round(left / 3_600_000)} 小时`;
    }
  }
  if (queuePendingText) {
    const lines = String(queueLastSent || queueInput?.value || '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    const head = lines[0] || '（还没写）';
    queuePendingText.textContent = lines.length > 1 ? `${head}…（共 ${lines.length} 句）` : head;
  }
}

/** 把服务端的状态铺到界面上。 */
function applyQueueState(state) {
  const active = state?.active === true;
  const wasMode = queueMode;
  queueActive = active;
  queuePendingAt = Number(state?.scheduledAt) || 0;
  // 面板是关一次就没一次的新页面：稿子得从服务端的话单里拿回来。
  const items = Array.isArray(state?.items) ? state.items.map((line) => String(line || '').trim()).filter(Boolean) : [];
  if (items.length) {
    queueLastSent = items.join('\n');
    if (queueInput && !queueInput.value.trim()) queueInput.value = queueLastSent;
  }
  // 「过多久」上一次填的分钟数：只在输入框空着时回填，不抢用户正在改的数。
  const prefMinutes = Number(state?.minutesPref) || 0;
  if (prefMinutes >= 1 && prefMinutes <= 1440) {
    queueMinutes = prefMinutes;
    if (queueMinutesInput && !queueMinutesInput.value.trim()) queueMinutesInput.value = String(prefMinutes);
  }
  if (active && queuePendingAt > 0) {
    setQueueMode('pending');
    renderQueuePending();
  } else {
    setQueueMode('compose');
    if (active) setQueueStatus(String(state?.text || 'ta 说完就发'));
  }
  if (queueStopButton) queueStopButton.hidden = !active;
  renderQueueSendLabel();
  // 待发卡跟写稿态一高一矮：模式换了就按实测报一次，不等 1.2 秒一次的校对把它改回来。
  if (queueMode !== wasMode && activePage === 'tools' && toolsSubView === 'queue') void setQueueHeight();
  if (active) return;
  // 没在跑：上一次发送的回执（tone=ok）先留着，别让 2 秒后的轮询把它抹了。
  if (queueStatus?.dataset.tone === 'ok') return;
  setQueueStatus('');
}

async function refreshQueueState() {
  const sessionId = panelSessionId();
  if (!sessionId || toolsSubView !== 'queue') return;
  const seq = ++queuePollSeq;
  try {
    const response = await hana.api.fetch(`/queue-plan/state?sessionId=${encodeURIComponent(sessionId)}`);
    const payload = await response.json();
    if (seq !== queuePollSeq || toolsSubView !== 'queue') return;
    if (payload?.ok !== true) return;
    applyQueueState(payload);
    // 卡片上的「还有多久」靠每一次轮询重算，不然它会停在排上那一刻。
    renderQueuePending();
  } catch {
    // 轮询失败安静忽略：下一轮再试，不往界面上喷错。
  }
}

function startQueuePolling() {
  stopQueuePolling();
  queuePollTimer = setInterval(() => void refreshQueueState(), 2000);
}

function stopQueuePolling() {
  if (queuePollTimer) {
    clearInterval(queuePollTimer);
    queuePollTimer = null;
  }
  queuePollSeq += 1;
}

async function sendQueuePlan() {
  const sessionId = panelSessionId();
  const text = String(queueInput?.value || '').trim();
  if (!sessionId) {
    setQueueStatus('没认出这是哪段对话。', 'warn');
    return;
  }
  if (!text) {
    setQueueStatus('先写一句要发的话。', 'warn');
    return;
  }
  if (queueBusy) return;
  queueBusy = true;
  if (queueSendButton) queueSendButton.disabled = true;
  try {
    let at = queueWhen === 'now' ? 0 : queueWhenStamp();
    // 定了个已经过去的点：不拦，按明天这个点算；回执里会写「明天 X 发」，不是默默改。
    if (queueWhen === 'clock' && at <= Date.now() + 5_000) at = queueClockStamp('tomorrow');
    if (queueWhen !== 'now' && !at) {
      setQueueStatus('先选个时间。', 'warn');
      return;
    }
    const response = await hana.api.fetch('/queue-plan/start', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        sessionId,
        text,
        rounds: queueRounds,
        at: at || undefined,
        minutes: queueWhen === 'minutes' ? clampQueueMinutes() : undefined,
      }),
    });
    const payload = await response.json();
    if (!response.ok || payload?.ok !== true) {
      throw new Error(payload?.error || '没排上，再试一次。');
    }
    // 稿子留着：排出去不等于说完了，用户还要在上面改字重排。
    queueLastSent = text;
    queueActive = true;
    renderQueueSendLabel();
    setQueueStatus(String(payload.message || '排上了。'), 'ok');
    await refreshQueueState();
  } catch (error) {
    setQueueStatus(String(error?.message || '没排上，再试一次。').slice(0, 200), 'warn');
  } finally {
    queueBusy = false;
    if (queueSendButton) queueSendButton.disabled = false;
  }
}

async function stopQueuePlan() {
  const sessionId = panelSessionId();
  if (queueStopButton) queueStopButton.disabled = true;
  try {
    const response = await hana.api.fetch('/queue-plan/stop', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId }),
    });
    const payload = await response.json();
    if (!response.ok || payload?.ok !== true) throw new Error(payload?.error || '停不下来。');
    setQueueStatus(payload.stopped === true ? '撤回了，还没发出去' : '本来就没在发', 'ok');
    if (queueStopButton) queueStopButton.hidden = true;
  } catch (error) {
    setQueueStatus(String(error?.message || '停不下来，再试一次。').slice(0, 200), 'warn');
  } finally {
    if (queueStopButton) queueStopButton.disabled = false;
  }
}

/** 待发卡上的「撤回」：停掉这份话单，回到写稿态（稿子留着）。 */
async function revokeQueuePlan() {
  if (queuePendingRevoke) queuePendingRevoke.disabled = true;
  try {
    await stopQueuePlan();
    setQueueMode('compose');
    queueLastSent = '';
    renderQueueSendLabel();
    void setQueueHeight();
  } finally {
    if (queuePendingRevoke) queuePendingRevoke.disabled = false;
  }
}

// 小工具那页的三层：格子（grid）、朗读（voice）、排队发送（queue）。
// 切页签一律回到格子那层；里面各自管自己的退路（返回小工具）。
// 量出小工具那页实际需要多高。
//
// 以前这页写死 300px。2026-10-28 我在关机格子下面加了一行保存提醒（实测 48px），
// 内容底部跑到 320px，而 iframe 只给 300px：底下被切掉，得滞一下才看得全。
// 写死高度这种事以后还会因为加一行字而重现，所以改成量真实高度。
//
// 量法（已在无头浏览器里对过真实数字）：
//   内容底部 = 页面位置 + 页面高度
//   再补上面板自己的下 padding（14px），否则最后一行会贴边被切半个字。
function measureToolsPageHeight() {
  const page = toolsPage || document.getElementById('tools-page') || toolsGrid;
  if (!page) return TOOLS_PANEL_HEIGHT;
  const panel = document.querySelector('.panel');
  // 和 measureContentHeight 一个向题：.panel 带 min-height:100%，被 iframe
  // 当下高度撑着。不先摘掉，量到的高度永远等于当前高度——
  // 面板上一次是矮的，这一次就续着矮，卡片就切在半中。
  const prevMin = panel ? panel.style.minHeight : '';
  if (panel) panel.style.minHeight = '0';
  const rect = page.getBoundingClientRect();
  const bottom = rect.bottom + (window.scrollY || 0);
  if (panel) panel.style.minHeight = prevMin;
  const padBottom = panel ? (parseFloat(getComputedStyle(panel).paddingBottom) || 0) : 0;
  const need = Math.ceil(bottom + padBottom + 2);
  if (!Number.isFinite(need) || need <= 0) return TOOLS_PANEL_HEIGHT;
  // 随手记、朗读按实际内容收高（朗读列表空的时候只有两百出头）；
  // 收藏有自己的列表内滚，也不吃 300 的硬下限。
  const minimum = toolsSubView === 'notes' || toolsSubView === 'voice'
    ? 160
    : toolsSubView === 'favorites' ? 240 : TOOLS_PANEL_HEIGHT;
  return Math.max(minimum, Math.min(MAX_PANEL_HEIGHT, need));
}

async function showToolsView(sub = 'grid') {
  const next = sub === 'voice' || sub === 'queue' || sub === 'notes' || sub === 'favorites' ? sub : 'grid';
  toolsSubView = next;
  const inVoice = next === 'voice';
  const inQueue = next === 'queue';
  const inNotes = next === 'notes';
  const inFav = next === 'favorites';
  if (toolsGrid) toolsGrid.hidden = inVoice || inQueue || inNotes || inFav;
  voiceListView.hidden = !inVoice;
  if (queueView) queueView.hidden = !inQueue;
  if (favView) favView.hidden = !inFav;
  // 随手记与收藏各自管显隐：进来就加载，出去就收起来。
  if (inNotes) quickNotes.show();
  else quickNotes.hide();
  if (!inFav) quickFavorites.hide();
  if (!inVoice) {
    // 离开朗读：朗读器收起来，别把上一段稿子留在那儿。
    voiceReaderView.hidden = true;
    readerNote.textContent = '';
    retryVoiceButton.hidden = true;
  }
  if (!inQueue) stopQueuePolling();
  if (next === 'grid') {
    // 等一帧再量：刚切回格子时 hidden 刚拿掉，布局还没算完，
    // 这时量到的高度会是 0，会白白把面板调矮。
    await new Promise((resolve) => requestAnimationFrame(() => resolve()));
    await setPanelHeight(measureToolsPageHeight());
    void refreshShutdownState();
    void refreshBallState();
    void refreshQuotaResumeState();
    return;
  }
  if (inQueue) {
    renderQueueRounds();
    renderQueueRepeat();
    renderQueueWhen();
    // 先把话单状态拿回来：有排上的时候会切到待发卡（比写稿态矮），先量再报就会白缩一下。
    await refreshQueueState();
    // 等一帧再量：刚切进来时 hidden 刚拿掉，布局还没算完。
    await new Promise((resolve) => requestAnimationFrame(() => resolve()));
    await setPanelHeight(measureToolsPageHeight());
    startQueuePolling();
    return;
  }
  if (inNotes) {
    // 随手记那层自己有多高：量真实高度，超了也不许超过宿主上限。
    await setPanelHeight(measureToolsPageHeight());
    return;
  }
  if (inFav) {
    // 收藏不等空视图先量：那会儿列表还是空的，量出来只有 240，面板会先缩一下再长回去。
    // 等一帧再去加载，数据渲染完 quickFavorites 自己回调 onLayout 报准确高度。
    await new Promise((resolve) => requestAnimationFrame(() => resolve()));
    await quickFavorites.show();
    return;
  }
  // 列表数据到了再按实测报高：以前先拍 460，一两秒后校对量出真实高度又收回来，
  // 看着就是朗读面板先变长一截再缩回去。
  if (voiceReaderView.hidden) await loadVoiceReplies({ force: true });
  await setVoiceHeight();
}

/**
 * 按设置重排页签、收起没选的页。
 * 顺序靠 appendChild 重排（DOM 顺序就是显示顺序，也决定键盘 Tab 的走法）。
 * 传 null（没拿到设置）时保持原样，不能因为一次请求失败把面板掏空。
 */
function applyPanelPages(pages) {
  if (!Array.isArray(pages)) {
    panelPageOrder = PANEL_PAGES.map((item) => item.key);
    return true;
  }
  const order = pages
    .filter((item) => item && item.enabled !== false)
    .map((item) => String(item.key || ''))
    .filter((key) => PANEL_PAGES.some((item) => item.key === key));
  panelPageOrder = order;
  const nav = recommendTab?.parentElement;
  for (const item of PANEL_PAGES) {
    const on = panelPageOrder.includes(item.key);
    if (item.tab) item.tab.hidden = !on;
    if (item.page && !on) item.page.hidden = true;
  }
  if (nav) {
    for (const key of panelPageOrder) {
      const item = PANEL_PAGES.find((entry) => entry.key === key);
      if (item?.tab) nav.appendChild(item.tab);
    }
  }
  return panelPageOrder.length > 0;
}

async function showPage(page) {
  const fallback = panelPageOrder[0] || 'recommend';
  const key = panelPageOrder.includes(page) ? page : fallback;
  activePage = key;
  const showTools = key === 'tools';
  const showPolish = key === 'polish';
  editToggle.hidden = key !== 'recommend';
  for (const item of PANEL_PAGES) {
    const on = item.key === key;
    item.tab.classList.toggle('active', on);
    item.tab.setAttribute('aria-selected', String(on));
    item.tab.tabIndex = on ? 0 : -1;
    item.page.hidden = !on;
  }
  if (showTools) {
    await showToolsView('grid');
    return;
  }
  // 离开小工具：轮询停掉、排队层收起来，音频停掉，朗读的稿子也收起来。
  stopQueuePolling();
  if (queueView) queueView.hidden = true;
  if (!replyAudio.paused) replyAudio.pause();
  if (!voiceReaderView.hidden && !replyAudio.src) {
    voiceReadSequence += 1;
    currentReadItem = null;
    voiceReaderView.hidden = true;
    voiceListView.hidden = true;
    readerNote.textContent = '';
    retryVoiceButton.hidden = true;
  }
  toolsSubView = 'grid';
  if (toolsGrid) toolsGrid.hidden = false;
  if (favView) favView.hidden = true;
  quickNotes.hide();
  quickFavorites.hide();
  if (showPolish) {
    // 第一次进来还没有实测值：先量再报，别拍 420 / 550 再被校对收回来。
    await new Promise((resolve) => requestAnimationFrame(() => resolve()));
    const measured = measureContentHeight();
    if (measured) polishMeasuredHeight = measured;
    await setPanelHeight(polishPageHeight());
    schedulePanelHeight();
    return;
  }
  // 先按上次量到的高度找回来（不然会留着理顺页的高），再量一次收紫。
  await new Promise((resolve) => requestAnimationFrame(() => resolve()));
  const measuredRecommend = measureContentHeight();
  if (measuredRecommend) recommendationHeight = measuredRecommend;
  await setPanelHeight(recommendationHeight);
  schedulePanelHeight();
}

recommendTab.addEventListener('click', () => void showPage('recommend'));
toolsTab.addEventListener('click', () => void showPage('tools'));
polishTab.addEventListener('click', () => void showPage('polish'));
// 小工具里的三格：重新命名标题（就地跑）、朗读（进子视图）、排队发送（进子视图）。
openVoiceButton?.addEventListener('click', () => void showToolsView('voice'));
voiceBackButton?.addEventListener('click', () => void showToolsView('grid'));
openQueueButton?.addEventListener('click', () => void showToolsView('queue'));queueBackButton?.addEventListener('click', () => void showToolsView('grid'));
openNotesButton?.addEventListener('click', () => void showToolsView('notes'));
notesBackButton?.addEventListener('click', () => void showToolsView('grid'));
openFavoritesButton?.addEventListener('click', () => void showToolsView('favorites'));
favBackButton?.addEventListener('click', () => void showToolsView('grid'));

// 随手记：控制器在 ui/assets/quick-notes.js 那边，这里只把它接到面板上。
// 面板只管两件事：给它一个「此刻是哪段对话」，以及内容变了重量一次高度。
const quickNotes = initQuickNotes({
  hana,
  getSessionId: () => panelSessionId(),
  onLayout: () => {
    if (activePage === 'tools' && toolsSubView === 'notes') {
      void setPanelHeight(measureToolsPageHeight());
    }
  },
});

const quickFavorites = initQuickFavorites({
  hana,
  onLayout: () => {
    if (activePage === 'tools' && toolsSubView === 'favorites' && quickFavorites.isReady()) {
      void setPanelHeight(measureToolsPageHeight());
    }
  },
});

// 右键「收藏」刚存了一条：后端写 favoritePendingPick 并弹出面板。
// 面板已开着时靠 onChanged 实时切到收藏子页；iframe 首次加载时在 main() 里查一次新鲜 pending。
let lastPickToken = '';
try { lastPickToken = sessionStorage.getItem('favHandledPickToken') || ''; } catch {}

function rememberPickToken(token) {
  lastPickToken = token || '';
  try {
    if (lastPickToken) sessionStorage.setItem('favHandledPickToken', lastPickToken);
    else sessionStorage.removeItem('favHandledPickToken');
  } catch {}
}

async function openFavoritesForPick() {
  // 平时她把小工具页关掉也没关系：为了让她点这一下分类，临时把这一页亮出来（不改存储）。
  if (!panelPageOrder.includes('tools')) {
    panelPageOrder = [...panelPageOrder, 'tools'];
    if (toolsTab) toolsTab.hidden = false;
  }
  if (activePage !== 'tools') await showPage('tools');
  if (toolsSubView !== 'favorites') await showToolsView('favorites');
  await quickFavorites.showPending();
}

async function checkFavoritePending() {
  let pending = null;
  try {
    const response = await hana.api.fetch('/favorites/pending-pick');
    const payload = await response.json();
    pending = payload?.pending || null;
  } catch {
    return;
  }
  if (!pending) {
    if (lastPickToken) {
      rememberPickToken('');
      if (activePage === 'tools' && toolsSubView === 'favorites') void quickFavorites.refresh();
    }
    return;
  }
  if (pending.token === lastPickToken) return;
  rememberPickToken(pending.token);
  // 只追刚收的（30 秒内）；以前没点完的留她自己进小工具看。
  if (Date.now() - pending.at > 30_000) return;
  try { await openFavoritesForPick(); } catch {}
}

try {
  hana.storage.global.onChanged((keys) => {
    if (!Array.isArray(keys)) return;
    if (keys.includes('favoritePendingPick')) void checkFavoritePending();
  });
} catch {}

// 关机那格：点一下开，再点一下取消。
// 它不自己维护一套状态，读的是设置页、提示条同一个 /sleep-guard。
let shutdownArmed = false;
let shutdownBusy = false;

function renderShutdownTile() {
  if (!shutdownButton) return;
  shutdownButton.dataset.armed = shutdownArmed ? '1' : '0';
  if (shutdownLabel) shutdownLabel.textContent = shutdownArmed ? '关机中' : '关机';
  if (shutdownHint) {
    // 平时小字只顶一句提前量（先存好别的），完整警告收在 .shutdown-warning，
    // 点了关机（已开启）才在关机正下方展开，不占整行、不误导成说整页。
    shutdownHint.textContent = shutdownArmed ? '点一下取消，不关了' : 'Hana 干完才关 · 先存好别的';
  }
}

async function refreshShutdownState() {
  try {
    const response = await hana.api.fetch('/sleep-guard');
    const snapshot = await response.json();
    shutdownArmed = snapshot?.armed === true;
  } catch {
    // 读不到就维持现状，别把卡片弄成未知态。
  }
  renderShutdownTile();
  // 文字长短会变（「关机」/「关机中」、提示语变了），行数一旦多一行就装不下。
  // 量一次真实高度，不靠写死的数字。只在小工具页还在的时候量，别把别的页坑了。
  if (!toolsPage?.hidden && toolsSubView === 'grid') {
    void setPanelHeight(measureToolsPageHeight());
  }
}

async function toggleShutdown() {
  if (!shutdownButton || shutdownBusy) return;
  shutdownBusy = true;
  shutdownButton.disabled = true;
  if (shutdownHint) shutdownHint.textContent = shutdownArmed ? '正在取消…' : '正在开启…';
  try {
    const response = await hana.api.fetch(shutdownArmed ? '/sleep-guard/cancel' : '/sleep-guard/arm', { method: 'POST' });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload?.ok !== true) throw new Error(payload?.error || '没成，再试一次。');
    await refreshShutdownState();
  } catch (error) {
    if (shutdownHint) {
      shutdownHint.textContent = error?.message || '没成，再试一次。';
      setTimeout(renderShutdownTile, 2600);
    }
  } finally {
    shutdownBusy = false;
    shutdownButton.disabled = false;
  }
}

shutdownButton?.addEventListener('click', () => void toggleShutdown());

// 额度恢复续接：小工具里的一格。手动给当前窗口挂一笔「等额度恢复后自动发继续哈」，
// 不用先开设置里那个自动续接开关；再点一下取消。状态来自服务端账本，不靠本地记。
let quotaResumeArmed = false;
let quotaResumeBusy = false;
let quotaResumeResetText = '';
let quotaResumeActiveCompact = false; // 己挂上那笔实际用的「先压缩」
let quotaResumeCompact = true;        // 上次记住的选择（没挂时显示）
let quotaResumeCompactBusy = false;

function renderQuotaResumeTile() {
  if (!quotaResumeButton) return;
  quotaResumeButton.dataset.armed = quotaResumeArmed ? '1' : '0';
  if (quotaResumeLabel) quotaResumeLabel.textContent = quotaResumeArmed ? '额度恢复续接中' : '额度恢复续接';
  if (quotaResumeHint) {
    quotaResumeHint.textContent = quotaResumeArmed
      ? `${quotaResumeResetText ? `预计 ${quotaResumeResetText} 恢复` : '到点'}，${quotaResumeActiveCompact ? '先压缩再' : ''}自动发「继续哈」· 点一下取消`
      : (quotaResumeCompact ? '限额了？恢复后先压缩再发「继续哈」' : '限额了？恢复后直接发「继续哈」');
  }
  if (quotaCompactSwitch) {
    // 挂上了就锁住（显示这次实际用的选择）；没挂时显示记住的选择，可切。
    const active = quotaResumeArmed ? quotaResumeActiveCompact : quotaResumeCompact;
    quotaCompactSwitch.setAttribute('aria-checked', String(active === true));
    if (quotaCompactLabel) quotaCompactLabel.textContent = active ? '压缩' : '不压缩';
    quotaCompactSwitch.setAttribute('aria-label', active ? '挂上后先压缩上下文（已开启）' : '挂上后不压缩（已关闭）');
    quotaCompactSwitch.title = active ? '先压缩：让 Hana 把前文压成摘要再发「继续哈」，点一下关掉' : '不压缩：到点直接发「继续哈」，点一下打开先压缩';
    quotaCompactSwitch.disabled = quotaResumeArmed || quotaResumeCompactBusy || quotaResumeBusy;
  }
}

async function refreshQuotaResumeState() {
  if (!quotaResumeButton) return;
  const sessionId = panelSessionId();
  if (!sessionId) return;
  try {
    const response = await hana.api.fetch(`/quota-resume/manual?sessionId=${encodeURIComponent(sessionId)}`);
    const payload = await response.json().catch(() => ({}));
    if (response.ok && payload?.ok === true) {
      quotaResumeArmed = payload.active === true;
      quotaResumeResetText = String(payload.wait?.resetText || '');
      quotaResumeActiveCompact = payload.wait?.compact === true;
      if (typeof payload.compactChoice === 'boolean') quotaResumeCompact = payload.compactChoice;
    }
  } catch { /* 读不到就维持现状 */ }
  renderQuotaResumeTile();
  if (!toolsPage?.hidden && toolsSubView === 'grid') {
    void setPanelHeight(measureToolsPageHeight());
  }
}

async function toggleQuotaResume() {
  if (!quotaResumeButton || quotaResumeBusy) return;
  const sessionId = panelSessionId();
  if (!sessionId) return;
  quotaResumeBusy = true;
  quotaResumeButton.disabled = true;
  if (quotaResumeHint) quotaResumeHint.textContent = quotaResumeArmed ? '正在取消…' : '正在看这个窗口的额度…';
  try {
    const response = await hana.api.fetch('/quota-resume/manual', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      // 把拨片上选好的「先压缩 / 不压缩」一并带过去；挂上后服务端也会把它记成下次默认。
      body: JSON.stringify({ sessionId, compact: quotaResumeCompact }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload?.ok !== true) throw new Error(payload?.error || '没成，再试一次。');
    quotaResumeArmed = payload.active === true;
    quotaResumeResetText = String(payload.wait?.resetText || '');
    quotaResumeActiveCompact = payload.wait?.compact === true;
    renderQuotaResumeTile();
  } catch (error) {
    if (quotaResumeHint) {
      quotaResumeHint.textContent = error?.message || '没成，再试一次。';
      setTimeout(renderQuotaResumeTile, 2600);
    }
  } finally {
    quotaResumeBusy = false;
    quotaResumeButton.disabled = false;
    renderQuotaResumeTile();
  }
}

// 小开关：只切「下次挂上时先压不压缩」，点了就记住（存服务端，换窗口/重开面板都在）。
async function toggleQuotaResumeCompact() {
  if (!quotaCompactSwitch || quotaResumeCompactBusy || quotaResumeArmed) return;
  const next = !quotaResumeCompact;
  quotaResumeCompactBusy = true;
  quotaResumeCompact = next;
  renderQuotaResumeTile();
  try {
    const response = await hana.api.fetch('/quota-resume/manual-compact', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ compact: next }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload?.ok !== true) throw new Error('没记住');
  } catch {
    quotaResumeCompact = !next;
  } finally {
    quotaResumeCompactBusy = false;
    renderQuotaResumeTile();
  }
}

quotaResumeButton?.addEventListener('click', () => void toggleQuotaResume());
quotaCompactSwitch?.addEventListener('click', () => void toggleQuotaResumeCompact());

// 传音樱：桌面那个球。跟关机一样是“常驻”的东西，不是对这段对话做一件事。
let ballRunning = false;
let ballBusy = false;

function renderBallTile() {
  if (!ballButton) return;
  ballButton.dataset.armed = ballRunning ? '1' : '0';
  if (ballLabel) ballLabel.textContent = ballRunning ? '传音樱在' : '传音樱';
  if (ballHint) {
    ballHint.textContent = ballRunning ? '开着呢，点一下收起' : '把桌面那个球叫出来';
  }
}

async function refreshBallState() {
  try {
    const response = await hana.api.fetch('/ball/status');
    const snapshot = await readJsonSafe(response);
    ballRunning = snapshot?.running === true;
  } catch {
    // 读不到就维持现状，不把卡片弄成未知态。
  }
  renderBallTile();
}

async function toggleBall() {
  if (!ballButton || ballBusy) return;
  ballBusy = true;
  ballButton.disabled = true;
  if (ballHint) ballHint.textContent = ballRunning ? '正在收起…' : '正在叫出来…';
  try {
    const response = await hana.api.fetch(ballRunning ? '/ball/stop' : '/ball/start', { method: 'POST' });
    const payload = await readJsonSafe(response);
    if (!ballRunning && payload?.running !== true) {
      throw new Error(payload?.error || '没叫起来，看看 Python 装好了没。');
    }
    await refreshBallState();
  } catch (error) {
    if (ballHint) {
      ballHint.textContent = error?.message || '没成，再试一次。';
      setTimeout(renderBallTile, 3000);
    }
  } finally {
    ballBusy = false;
    ballButton.disabled = false;
  }
}

ballButton?.addEventListener('click', () => void toggleBall());
queueCancelButton?.addEventListener('click', () => void showToolsView('grid'));
queueSendButton?.addEventListener('click', () => void sendQueuePlan());
queueStopButton?.addEventListener('click', () => void stopQueuePlan());
queueRoundsDown?.addEventListener('click', () => stepQueueRounds(-1));
queueRoundsUp?.addEventListener('click', () => stepQueueRounds(1));
for (const btn of queueWhenButtons) {
  btn.addEventListener('click', () => setQueueWhen(btn.dataset.when));
}
queueDayToday?.addEventListener('click', () => { queueClockDay = 'today'; renderQueueWhen(); });
queueDayTomorrow?.addEventListener('click', () => { queueClockDay = 'tomorrow'; renderQueueWhen(); });
queueHourUp?.addEventListener('click', () => stepQueueClock(1, 0));
queueHourDown?.addEventListener('click', () => stepQueueClock(-1, 0));
queueMinuteUp?.addEventListener('click', () => stepQueueClock(0, 5));
queueMinuteDown?.addEventListener('click', () => stepQueueClock(0, -5));
queueMinutesInput?.addEventListener('input', () => renderQueueWhen());
queueMinutesInput?.addEventListener('change', () => {
  if (!queueMinutesInput) return;
  queueMinutes = clampQueueMinutes(queueMinutesInput.value);
  queueMinutesInput.value = String(queueMinutes);
  renderQueueWhen();
});

queueRepeatToggle?.addEventListener('click', () => {
  queueRepeatOpen = !queueRepeatOpen;
  renderQueueRepeat();
});

// 点卡片上那行稿子：回到写稿态，原文带上，改完重新发出就换掉旧的那份。
queuePendingText?.addEventListener('click', () => {
  if (queueInput && !queueInput.value.trim() && queueLastSent) queueInput.value = queueLastSent;
  setQueueMode('compose');
  queueInput?.focus();
  void setQueueHeight();
});

// 改时间：也回到写稿态，直接把时间那一行铺开，从下一个整点开始调。
queuePendingEdit?.addEventListener('click', () => {
  if (queueInput && !queueInput.value.trim() && queueLastSent) queueInput.value = queueLastSent;
  setQueueMode('compose');
  queueWhen = 'clock';
  queueClockSeeded = true;
  resetQueueClock();
  renderQueueWhen();
  void setQueueHeight();
});

queuePendingRevoke?.addEventListener('click', () => { void revokeQueuePlan(); });
queueInput?.addEventListener('input', () => renderQueueSendLabel());
refreshVoiceButton.addEventListener('click', () => void loadVoiceReplies({ force: true }));
readerBackButton.addEventListener('click', () => {
  voiceReadSequence += 1;
  currentReadItem = null;
  if (!replyAudio.paused) replyAudio.pause();
  stopHighlightLoop();
  paintReaderMark(-1);
  voiceReaderView.hidden = true;
  voiceListView.hidden = false;
  readerNote.textContent = '';
  retryVoiceButton.hidden = true;
  resetReaderDraft('');
  void setVoiceHeight();
});
retryVoiceButton.addEventListener('click', () => {
  if (currentReadItem) void speakCurrent();
});
readerSpeakButton.addEventListener('click', () => {
  void speakCurrent();
});
readerEditButton.addEventListener('click', () => {
  if (readerDraft.hidden) {
    setReaderEditing(true);
    readerNote.textContent = '不想读哪里就删哪里。删完点「保存改稿」。';
    return;
  }
  saveReaderDraft();
});
readerRestoreButton.addEventListener('click', () => {
  restoreReaderOriginal();
});
readerDraft.addEventListener('input', () => {
  paintReaderCount(readerDraft.value);
  readerSpeakButton.disabled = !readerCharCount(readerDraft.value);
});

voiceFavoriteButton?.addEventListener('click', async () => {
  if (!currentReadClip?.clipId) return;
  voiceFavoriteButton.disabled = true;
  try {
    const response = await hana.api.fetch('/voice/favorites', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        clipId: currentReadClip.clipId,
        text: currentReadClip.text,
        format: currentReadClip.format,
        voiceId: currentReadClip.voiceId,
        agentId: currentReadClip.agentId,
        agentName: currentPartnerName,
      }),
    });
    const payload = await response.json();
    if (!response.ok || payload?.ok !== true) throw new Error(payload?.error || '这段没能收藏。');
    voiceFavoriteButton.textContent = '♥ 已收藏';
    readerNote.textContent = payload.already
      ? '这段刚才收藏过了，设置页「语音收藏」里能听。'
      : '收藏好了，设置页「语音收藏」里能听。';
  } catch (error) {
    readerNote.textContent = String(error?.message || '这段没能收藏。').slice(0, 200);
  } finally {
    voiceFavoriteButton.disabled = false;
  }
});

playerToggle.addEventListener('click', async () => {
  if (!replyAudio.src) return;
  if (!replyAudio.paused) {
    replyAudio.pause();
    syncPlayerButtonState();
    return;
  }
  if (replyAudio.ended) replyAudio.currentTime = 0;
  try {
    await replyAudio.play();
    syncPlayerButtonState();
  } catch {
    syncPlayerButtonState();
    readerNote.textContent = '播放器暂时没能启动，请再点一次播放。';
  }
});
playerProgress.addEventListener('input', () => {
  const duration = Number(replyAudio.duration);
  if (!Number.isFinite(duration) || duration <= 0) return;
  replyAudio.currentTime = duration * (Number(playerProgress.value) / 1000);
  updatePlayerProgress();
  paintReaderMark(activeTimingIndex(activeReaderMarks, replyAudio.currentTime * 1000));
});
volumeToggle.addEventListener('click', () => {
  if (playerMuted) {
    playerMuted = false;
    if (currentVolume === 0) currentVolume = volumeBeforeMute || 1;
  } else {
    if (currentVolume > 0) volumeBeforeMute = currentVolume;
    playerMuted = true;
  }
  syncVolumeControls();
});
volumeRange.addEventListener('input', () => {
  const next = Math.min(1, Math.max(0, Number(volumeRange.value) / 100));
  if (next > 0) {
    currentVolume = next;
    volumeBeforeMute = next;
    playerMuted = false;
  } else {
    if (currentVolume > 0) volumeBeforeMute = currentVolume;
    currentVolume = 0;
    playerMuted = true;
  }
  syncVolumeControls();
});
speedButton.addEventListener('click', () => {
  speedMenu.hidden = !speedMenu.hidden;
  speedButton.setAttribute('aria-expanded', String(!speedMenu.hidden));
});
speedMenu.addEventListener('click', (event) => {
  const option = event.target.closest('.speed-option');
  if (!option) return;
  setPlaybackRate(option.dataset.rate);
  speedMenu.hidden = true;
  speedButton.setAttribute('aria-expanded', 'false');
});
document.addEventListener('click', (event) => {
  if (!speedMenu.hidden && !speedMenu.contains(event.target) && !speedButton.contains(event.target)) {
    speedMenu.hidden = true;
    speedButton.setAttribute('aria-expanded', 'false');
  }
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !speedMenu.hidden) {
    speedMenu.hidden = true;
    speedButton.setAttribute('aria-expanded', 'false');
    speedButton.focus();
  }
});
replyAudio.addEventListener('play', () => {
  syncPlayerButtonState();
  // 没能逐词点亮时，原因要一直留在提示行；否则 play 一响就被「正在播放」盖掉。
  readerNote.textContent = readerFallbackNote
    || (activeReaderMarks.length ? '正在播放；文字会跟着声音逐词点亮。' : '正在播放。');
  if (!highlightFrame) updatePlaybackFrame();
});
replyAudio.addEventListener('pause', () => {
  syncPlayerButtonState();
  stopHighlightLoop();
  updatePlayerProgress();
  paintReaderMark(activeTimingIndex(activeReaderMarks, (Number(replyAudio.currentTime) || 0) * 1000));
  if (voiceAudioUrl && currentReadItem && !playerToggle.disabled && replyAudio.currentTime > 0 && !replyAudio.ended) {
    readerNote.textContent = readerFallbackNote ? `已暂停。${readerFallbackNote}` : '已暂停，可以继续播放或拖动进度。';
  }
});
replyAudio.addEventListener('ended', () => {
  syncPlayerButtonState();
  stopHighlightLoop();
  updatePlayerProgress();
  paintReaderMark(-1);
  readerNote.textContent = '这一段读完了，可以拖动进度重听。';
});
replyAudio.addEventListener('loadedmetadata', updatePlayerProgress);
replyAudio.addEventListener('durationchange', updatePlayerProgress);
replyAudio.addEventListener('timeupdate', () => {
  updatePlayerProgress();
  paintReaderMark(activeTimingIndex(activeReaderMarks, (Number(replyAudio.currentTime) || 0) * 1000));
});
replyAudio.addEventListener('seeking', () => paintReaderMark(activeTimingIndex(activeReaderMarks, (Number(replyAudio.currentTime) || 0) * 1000)));
window.addEventListener('pagehide', () => {
  voiceReadSequence += 1;
  currentReadItem = null;
  releaseReplyAudio();
});


// 宿主主题（浅色/深色）跟着走，别自己写死一套颜色。
function syncTheme() {
  const snapshot = hana.theme?.getSnapshot?.();
  if (snapshot?.appearance === 'light' || snapshot?.appearance === 'dark') {
    document.documentElement.dataset.appearance = snapshot.appearance;
  }
}
syncTheme();

function currentText(editor) {
  return String(editor?.textContent || '').replace(/\s+/g, ' ').trim();
}

async function sendText(text, button) {
  if (!text) return;
  button.disabled = true;
  const original = button.textContent;
  button.textContent = '发送中…';
  try {
    const response = await hana.api.fetch('/suggest-panel/send', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    if (!response.ok) throw new Error('send failed');
    button.textContent = '发好了 ✓';
    button.classList.add('done');
  } catch {
    button.disabled = false;
    button.textContent = original;
  }
}

async function saveQuickReplies(next) {
  quickReplies = next.filter((text) => typeof text === 'string' && text.trim());
  try {
    const response = await hana.api.fetch('/suggest-panel/quick-replies', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ list: quickReplies }),
    });
    const payload = await response.json();
    if (response.ok && payload?.ok && Array.isArray(payload.quickReplies)) {
      quickReplies = payload.quickReplies;
    }
  } catch {
    // 存失败就还原本地状态，别让面板显示成已经存好了。
  }
  renderQuick();
}

function renderQuick() {
  const items = Array.isArray(quickReplies) ? quickReplies.filter(Boolean) : [];
  quickList.textContent = '';
  // 「编辑常用」只属于推荐页；没有常用回复时也得能从这里添上第一条。
  editToggle.hidden = activePage !== 'recommend';
  editToggle.textContent = editing ? '完成' : '编辑常用';
  quickSection.hidden = items.length === 0 && !editing;
  quickEditor.hidden = !editing;

  if (!items.length) {
    if (editing) quickEditor.hidden = false;
    schedulePanelHeight();
    return;
  }

  items.forEach((text, index) => {
    if (!editing) {
      const button = document.createElement('button');
      button.className = 'quick-btn';
      button.type = 'button';
      button.textContent = text;
      button.title = text;
      button.addEventListener('click', () => sendText(text, button));
      quickList.append(button);
      return;
    }
    const row = document.createElement('div');
    row.className = 'quick-edit-row';

    const input = document.createElement('input');
    input.className = 'quick-edit-input';
    input.type = 'text';
    input.maxLength = 30;
    input.value = text;
    input.addEventListener('blur', () => {
      const value = input.value.trim();
      if (value === text) return;
      const next = [...quickReplies];
      if (value) next[index] = value; else next.splice(index, 1);
      void saveQuickReplies(next);
    });
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        input.blur();
      }
    });

    const remove = document.createElement('button');
    remove.className = 'quick-remove';
    remove.type = 'button';
    remove.textContent = '×';
    remove.setAttribute('aria-label', `删除「${text}」`);
    remove.addEventListener('click', () => {
      const next = [...quickReplies];
      next.splice(index, 1);
      void saveQuickReplies(next);
    });

    row.append(input, remove);
    quickList.append(row);
  });
  schedulePanelHeight();
}

function addQuickReply() {
  const text = String(quickInput?.value || '').trim();
  if (!text) return;
  if (quickReplies.includes(text)) {
    if (quickInput) quickInput.value = '';
    return;
  }
  if (quickInput) quickInput.value = '';
  void saveQuickReplies([...quickReplies, text]);
}

quickAdd?.addEventListener('click', addQuickReply);
quickInput?.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    addQuickReply();
  }
});

editToggle?.addEventListener('click', () => {
  editing = !editing;
  renderQuick();
  if (editing && quickInput) quickInput.focus();
});

function renderSuggestions(suggestions) {
  list.textContent = '';
  const items = Array.isArray(suggestions) ? suggestions : [];
  if (!items.length) {
    empty.hidden = false;
    schedulePanelHeight();
    return;
  }
  empty.hidden = true;
  items.forEach((item, index) => {
    const text = typeof item === 'string' ? item : (item?.text || '');
    const direction = typeof item === 'object' ? (item?.direction || '') : '';
    if (!text) return;

    const row = document.createElement('li');
    row.className = 'row';

    // 每句都能直接改：改完点「发这句」，发出去的就是改过的那句。
    const editor = document.createElement('div');
    editor.className = 'text';
    editor.contentEditable = 'plaintext-only';
    editor.setAttribute('role', 'textbox');
    editor.setAttribute('aria-label', '推荐回复，可以直接改');
    editor.textContent = text;

    const actions = document.createElement('div');
    actions.className = 'actions';

    // 方向跟设置页里选的一致，标出来你一眼知道这句是哪一路。
    if (direction) {
      const tag = document.createElement('span');
      tag.className = 'dir';
      tag.textContent = direction;
      actions.append(tag);
    }

    const send = document.createElement('button');
    send.className = 'send';
    send.type = 'button';
    send.textContent = '发这句';
    send.addEventListener('click', () => sendText(currentText(editor), send));

    actions.append(send);
    row.append(editor, actions);
    list.append(row);
  });
  schedulePanelHeight();
}

// ── 理顺（整理润色）──
//
// 功能从传音樱的「把话理顺」搬过来：写下糙话 → 理顺 → 结果可以直接改 → 发进当前对话。
// 后端三条路都是现成的：/polish 理顺、/polish/suggest 给「还能往哪儿改」的候选方向、/send 发送。
// 传音樱那边还要选目标对话（跟随最近活跃 / 固定一段），这里不用：面板就挂在当前会话里。

function setPolishStatus(text, tone = 'plain') {
  if (!polishStatus) return;
  polishStatus.textContent = text || '';
  polishStatus.dataset.tone = tone;
}

function clearPolishSuggestions() {
  if (polishSuggestList) polishSuggestList.replaceChildren();
  if (polishSuggest) polishSuggest.hidden = true;
}

function renderPolishSuggestions(items) {
  if (!polishSuggestList) return;
  polishSuggestList.replaceChildren();
  for (const item of normalizePolishSuggestions(items)) {
    const label = typeof item?.label === 'string' ? item.label.trim() : '';
    const prompt = typeof item?.prompt === 'string' ? item.prompt.trim() : '';
    if (!label || !prompt) continue;
    const button = document.createElement('button');
    button.className = 'polish-suggest-btn';
    button.type = 'button';
    button.textContent = label;
    button.title = prompt;
    // 点一个方向 = 拿这个方向去改上一版，不另起一轮。
    button.addEventListener('click', () => {
      if (polishRequire) polishRequire.value = prompt;
      void runPolish();
    });
    polishSuggestList.append(button);
  }
  if (polishSuggest) polishSuggest.hidden = polishSuggestList.childElementCount === 0;
  schedulePanelHeight();
}

async function loadPolishSuggestions(text) {
  try {
    const response = await hana.api.fetch('/polish/suggest', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    const payload = await response.json();
    renderPolishSuggestions(Array.isArray(payload?.items) ? payload.items : []);
  } catch {
    // 候选方向是加分项：拿不到就算了，不能打断理顺本身。
    clearPolishSuggestions();
  }
}

// 回包不一定是 JSON：后端或中间层抛错时可能是一句纯文本，
// 直接 response.json() 会把那句英文原文抬到用户面前。
async function readJsonSafe(response) {
  const raw = await response.text();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error('后台这次没回话，再点一次试试。');
  }
}

async function runPolish() {
  if (polishBusy) return;
  const sourceText = String(polishInput?.value || '').trim();
  const resultText = String(polishResult?.value || '').trim();
  // 原稿出了结果后又被改过，就当换了一句新话，不再接着上一版改。
  const keepResult = Boolean(resultText) && !polishSourceDirty;
  const text = keepResult ? resultText : sourceText;
  if (!text) {
    setPolishStatus('先写点什么再理顺嘛。', 'warn');
    return;
  }
  // 迭代时锚点仍是最初那句原稿；重新起头时锚点就是刚写的这句。
  const anchor = keepResult ? polishSource || sourceText : sourceText;
  const draft = buildPolishRequest({
    text,
    lastResult: keepResult ? polishLastResult : '',
    source: anchor,
    instruction: String(polishRequire?.value || '').trim(),
  });
  const onPrevious = draft.onPrevious;
  polishBusy = true;
  if (polishRunButton) {
    polishRunButton.disabled = true;
    polishRunButton.textContent = onPrevious ? '改这一处…' : '理顺中…';
  }
  setPolishStatus(onPrevious ? '正在改这一处…' : '正在理顺…', 'busy');
  try {
    const response = await hana.api.fetch('/polish', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(draft.request),
    });
    const payload = await readJsonSafe(response);
    if (!response.ok || payload?.ok !== true) {
      throw new Error(payload?.error || '这次没理顺成，原话没动。');
    }
    const result = String(payload.text || '').trim();
    if (!result) throw new Error('这次没理顺成，原话没动。');
    // 结果写进下面的框，原稿一个字不动，方便对照。
    if (polishResult) polishResult.value = result;
    if (polishResultBlock) polishResultBlock.hidden = false;
    // 出了结果，原稿就能收了：只留个对照锚点，把地方留给下面。
    if (polishInput) polishInput.rows = 3;
    polishLastResult = result;
    if (!onPrevious) polishSource = text;
    polishSourceDirty = false;
    if (polishQueueButton) polishQueueButton.hidden = false;
    if (polishSendButton) polishSendButton.hidden = false;
    const status = polishStatusText(payload);
    setPolishStatus(status.text, status.tone);
    void loadPolishSuggestions(result);
    // 结果块、候选方向都会改总高，交给实测（高优先先按现值顶着，免得闪一条滚动条）。
    schedulePanelHeight();
  } catch (error) {
    setPolishStatus(String(error?.message || '这次没理顺成，原话没动。').slice(0, 200), 'warn');
  } finally {
    polishBusy = false;
    if (polishRunButton) {
      polishRunButton.disabled = false;
      renderPolishRunLabel();
    }
  }
}

async function sendPolish(mode, button) {
  const resultText = String(polishResult?.value || '').trim();
  const text = resultText || String(polishInput?.value || '').trim();
  if (!text) {
    setPolishStatus('先写点什么再理顺嘛。', 'warn');
    return;
  }
  const original = button?.textContent || '';
  if (button) {
    button.disabled = true;
    button.textContent = '发送中…';
  }
  try {
    const response = await hana.api.fetch('/send', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text, mode, sessionId: panelSessionId() }),
    });
    const payload = await response.json();
    if (!response.ok || payload?.ok !== true) {
      throw new Error(payload?.error || '没发出去，再试一次。');
    }
    setPolishStatus(
      mode === 'steer' ? '插进去了，ta 正在看这句。' : '排上了，等 ta 这轮说完就发。',
      'ok',
    );
    if (polishInput) {
      polishInput.value = '';
      polishInput.rows = 5;
    }
    if (polishResult) polishResult.value = '';
    if (polishResultBlock) polishResultBlock.hidden = true;
    if (polishRequire) polishRequire.value = '';
    polishSource = '';
    polishLastResult = '';
    polishSourceDirty = false;
    clearPolishSuggestions();
    if (polishQueueButton) polishQueueButton.hidden = true;
    if (polishSendButton) polishSendButton.hidden = true;
    renderPolishRunLabel();
    // 发出去以后结果块、候选都收了，页面矮一截，按实测收回来。
    schedulePanelHeight();
  } catch (error) {
    setPolishStatus(String(error?.message || '没发出去，再试一次。').slice(0, 200), 'warn');
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = original;
    }
  }
}

polishRunButton?.addEventListener('click', () => void runPolish());
polishQueueButton?.addEventListener('click', () => void sendPolish('followUp', polishQueueButton));
polishSendButton?.addEventListener('click', () => void sendPolish('steer', polishSendButton));

// 没有结果时叫「理顺」，有结果时叫「再理一版」——同一个动作，说清会接上一版改。
function renderPolishRunLabel() {
  if (!polishRunButton) return;
  const hasResult = Boolean(polishResult && polishResult.value.trim());
  polishRunButton.textContent = hasResult ? '再理一版' : '理顺';
}

/** 理顺页的高度：有实测就用实测，没量过才回退到两个写死值。 */
function polishPageHeight() {
  if (polishMeasuredHeight) return polishMeasuredHeight;
  return polishResultBlock && !polishResultBlock.hidden ? POLISH_PANEL_HEIGHT_WITH_RESULT : POLISH_PANEL_HEIGHT;
}

polishInput?.addEventListener('input', () => {
  // 原稿动过了，下一版就当新话重新起头；下面的结果先留着当对照，不急着抹。
  if (polishLastResult) polishSourceDirty = true;
  renderPolishRunLabel();
});

polishResult?.addEventListener('input', () => {
  // 自己改过结果，就不再是模型那一版，下次点理顺按新原文处理（跟以前一致）。
  renderPolishRunLabel();
});

async function load() {
  let pages = null;
  try {
    const response = await hana.api.fetch('/suggest-panel/state');
    const payload = await response.json();
    pages = payload?.pages;
    quickReplies = Array.isArray(payload?.quickReplies) ? payload.quickReplies : [];
    renderQuick();
    renderSuggestions(payload?.suggestions);
  } catch {
    empty.hidden = false;
  }
  // 先按设置排好页签，再决定落在哪一页：第一栏就是打开面板看到的页。
  const hasPages = applyPanelPages(pages);
  if (hasPages && !panelPageOrder.includes(activePage)) {
    await showPage(panelPageOrder[0]);
  } else if (activePage === 'tools' && toolsSubView === 'grid') {
    // 面板关掉再点开时 iframe 是复用的，activePage 没变就不走 showPage，
    // 高度就停在上一次那个值——上一次是矮的，这一次就续着矮。
    await showToolsView('grid');
  }
  // 两条路都要量：拿到了是渲染后的真实高度，没拿到是空态的高度。
  schedulePanelHeight();
  // 页面复用时不会重载，靠这个定时器自己纠偏。
  watchPanelHeight();
}

// 关面板只有宿主自己那颗叉叉：它画在输入框面板的右上角，点一下就把这块板子撤掉。
// 所以这里不再挂「收起」按钮，也就不需要自己再请求一次 dismiss。

// 生成是唯一要调模型的一步，所以放在她自己点的按钮后面。
// 后台会连着重试几次（服务商拒一下、下一次就过），最长能等小半分钟。
// 按钮一直写「想一下…」会像卡死，所以隔一会儿换一句话，让她知道还在动。
generateButton.addEventListener('click', async () => {
  generateButton.disabled = true;
  generateButton.textContent = '想一下…';
  genNote.textContent = '';
  const slowTimer = setTimeout(() => { generateButton.textContent = '再等一下…'; }, 12_000);
  const slowerTimer = setTimeout(() => { generateButton.textContent = '还在试…'; }, 26_000);
  try {
    const response = await hana.api.fetch('/suggest-panel/generate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    const payload = await response.json();
    if (!response.ok || payload?.ok !== true) throw new Error(payload?.error || '没拟出来。');
    await load();
    // 走了备用就把话说明白，别让她以为一直在用那条主模型。
    if (payload?.model?.usedFallback) {
      genNote.textContent = `主模型没接住，这几句是备用「${payload.model.name || '备用模型'}」拟的。`;
    }
  } catch (error) {
    genNote.textContent = error?.message || '这次没拟出来，再点一次。';
  } finally {
    clearTimeout(slowTimer);
    clearTimeout(slowerTimer);
    generateButton.disabled = false;
    generateButton.textContent = '生成推荐回复';
  }
});

// 面板被宿主收起或销毁时报一声：输入栏那个 🌸 按钮下次被点才有依据判断该开还是该关。
// 用 keepalive 让请求在页面卸载过程中也能发出去；失败就算了，不骚扰用户。
function reportPanelHidden() {
  const sessionId = panelSessionId();
  if (!sessionId) return;
  try {
    void hana.api.fetch(`/suggest-panel/hidden?sessionId=${encodeURIComponent(sessionId)}`, {
      method: 'POST', keepalive: true,
    }).catch(() => {});
  } catch {}
}
try {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') reportPanelHidden(); });
  window.addEventListener('pagehide', reportPanelHidden);
} catch {}

// 页里内容一变就重量一次高度：常用回复、推荐列表、起名那行结果、候选方向……
// 显式调用已经接了几处，但以后往页里加一行字，不必再记得去接。
// 只管推荐/理顺两页（小工具那三层自己有量法）；同高度不重复报。
try {
  const observer = new MutationObserver(() => schedulePanelHeight());
  for (const node of [recommendPage, polishPage, slugNote]) {
    if (!node) continue;
    observer.observe(node, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['hidden'],
    });
  }
} catch {}

// 宿主靠 hana.ready() 知道这块板子加载好了：没报就绪就一直显示「App 面板加载失败」。
// 先报就绪再取内容，别让取内容卡住就绪。
async function main() {
  await hana.ready();
  syncPanelContext(hana.inputPanel?.getContext?.());
  hana.inputPanel?.onContextChanged?.(syncPanelContext);
  await load();
  void checkFavoritePending();
}

main();
