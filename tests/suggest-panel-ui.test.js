import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const appRoot = new URL("../", import.meta.url);

async function read(relativePath) {
  return readFile(new URL(relativePath, appRoot), "utf8");
}

test("朗读页有收藏按钮，收藏走的是现有的 /voice/favorites", async () => {
  const html = await read("ui/suggest-panel.html");
  const script = await read("ui/assets/suggest-panel.js");
  assert.match(html, /id="voice-favorite"[^>]*>♡ 收藏/);
  assert.match(html, /id="voice-favorite"[^>]*hidden/);
  assert.match(script, /\/voice\/favorites/);
  assert.match(script, /clipId: currentReadClip\.clipId/);
  assert.match(script, /voiceFavoriteButton\.hidden = !currentReadClip\.clipId/);
});

test("「最新」标记认后端给的字段，不许再按数组下标自己猜", async () => {
  const script = await read("ui/assets/suggest-panel.js");
  // 实机（2026-10-22）：列表里标着「最新」的那条，点开念的却是最旧一轮。
  // 病根：后端从后往前收、最新的排第一，前端还沿用「最后一条最新」的旧假设。
  assert.match(script, /item\?\.isLatest/);
  assert.doesNotMatch(script, /items\.length - 1 \? '最新/);
});

test("列表按钮叫「查看」，进页不合成；改稿只影响这一次朗读", async () => {
  const html = await read("ui/suggest-panel.html");
  const script = await read("ui/assets/suggest-panel.js");
  // 实机（2026-10-22）：以前点列表就默默合成、直接花钱。现在只进页看稿。
  assert.match(script, /readButton\.textContent = '查看'/);
  assert.doesNotMatch(script, /readReply\(/);
  assert.match(html, /id="reader-draft"/);
  assert.match(html, /id="reader-speak"[^>]*>朗读这篇/);
  assert.match(html, /id="reader-edit"[^>]*>改稿/);
  assert.match(html, /id="reader-restore"[^>]*hidden>还原原文/);
  // 改过稿就走文字通道并带 draft，不然会被「只念引号」和字数上限再砍一刀。
  assert.match(script, /text, draft: true/);
  assert.match(script, /readerEdited/);
});

test("播放/静音图标是 svg：显隐只能走 toggleAttribute", async () => {
  const html = await read("ui/suggest-panel.html");
  const script = await read("ui/assets/suggest-panel.js");

  // 图标确实都是 svg（svg.hidden 是普通 JS 属性，CSS 的 [hidden] 选不中）。
  for (const cls of ["play-icon", "pause-icon", "volume-on-icon", "volume-off-icon"]) {
    assert.match(html, new RegExp(`<svg class="${cls}"`), `${cls} 应该是 svg`);
  }
  for (const icon of ["playIcon", "pauseIcon", "volumeOnIcon", "volumeOffIcon"]) {
    assert.doesNotMatch(script, new RegExp(`${icon}\\.hidden\\s*=`), `${icon} 不能靠 .hidden 属性切换`);
    assert.match(script, new RegExp(`${icon}\\.toggleAttribute\\('hidden'`), `${icon} 必须用 toggleAttribute`);
  }
  assert.match(script, /setPlayerPlaying/);
  assert.match(script, /syncPlayerButtonState/);
});

test("起名搬进「小工具」页：头部只剩编辑常用，关面板交给宿主的叉叉", async () => {
  const html = await read("ui/suggest-panel.html");
  const script = await read("ui/assets/suggest-panel.js");
  const css = await read("ui/assets/suggest-panel.css");

  // 头部那排只剩编辑常用（只在推荐页）。起名不再占头部；
  // 关面板也不再自己画「收起」：宿主 1.5.70 起在面板右上角自带一颗叉叉。
  const head = html.slice(html.indexOf('class="head-actions"'), html.indexOf('class="page-tabs"'));
  assert.doesNotMatch(head, /id="rename-slug"/, "起名已经不在头部了");
  assert.match(head, /id="edit-quick"/);
  assert.doesNotMatch(head, /id="close-panel"/, "宿主自己有关闭按钮，别再画一颗");
  assert.doesNotMatch(script, /close-panel/, "前端不能再找那个已经不存在的按钮");
  // 头部右侧要给宿主那颗叉叉（28×28，距上、右各 4px）让出位置，别让按钮被压住。
  assert.match(css, /\.head-actions\s*\{[^}]*margin-right/, "头部动作要往左让开宿主的关闭叉叉");

  // 起名是小工具页里的一格入口，不是页签、也不在头部。
  assert.match(html, /id="tools-page"[^>]*role="tabpanel"/);
  assert.match(html, /id="tools-grid"/);
  assert.match(html, /id="rename-slug"[^>]*class="tool-tile"/);
  assert.ok(
    html.indexOf('id="tools-page"') < html.indexOf('id="rename-slug"'),
    "起名那一格得在小工具页里",
  );
  // 页面重名也不让用户去找「会话标题」这个词。
  assert.match(html, /tool-tile-label">重新命名标题</);
  // 结果行没内容就整行收起来（空着留一条白像少了一块）；高度由后端估高时预留。
  assert.match(html, /id="slug-note"[^>]*role="status"/);
  assert.match(css, /\.slug-note:empty\s*\{[^}]*display:\s*none/, "空着不能占一块白");
  // 面板估高要把这行算进去，不然它一出现就多一条滚动条。
  assert.match(await read("lib/suggest-panel.js"), /起名结果那一行/);

  // 必须用面板报告的会话编号，不许走「最近活跃那段」。
  assert.match(script, /\/suggest-panel\/rename/);
  assert.match(script, /body: JSON.stringify\(\{ sessionId \}\)/);
  assert.doesNotMatch(script, /\/session-title\b(?!\/undo)/, "起名不再走那条「不知道改哪段」的旧接口");
  // 点下去得立刻有回音：这一格改字并禁用，不能静悄悄。格子是复合结构，
  // 改字只能改它那行小字（rename-hint），不能拿 textContent 覆掉整格。
  assert.match(script, /setRenameState\('起名中…'\)/);
  assert.match(script, /renameButton\.disabled = true/);
  assert.match(html, /id="rename-hint"/);
  // 成功才给「还原」，兜底和换模型都要标出来。
  assert.match(script, /slug-undo/);
  assert.match(script, /\/session-title\/undo/);
  assert.match(script, /payload\?\.fallback/);
  assert.match(script, /payload\?\.degraded/, "标题换过模型也要写一句，不能静默");
  assert.match(script, /已改为：/);
  // 换会话时上一段的名字结果不能跟过来。
  assert.match(script, /setSlugNote\(''\)/);
});

test("推荐页、理顺页的高度都按实测报，不再只靠写死的估算", async () => {
  const script = await read("ui/assets/suggest-panel.js");
  const lib = await read("lib/suggest-panel.js");
  // 2026-11-04 实测：一条常用估算 208、实际要 216，差 8px 正好多一条滚动条；
  // 三条常用估算 288、实际还是 216（三颗短的在一行）。
  // 理顺页更明显：写死 420 / 550，实测 392 / 522 /（出候选后）579。
  assert.match(script, /function measureContentHeight/);
  assert.match(script, /panel\.style\.minHeight = '0'/, "不摘 min-height 量到的永远等于当前高度");
  assert.match(script, /function schedulePanelHeight/);
  assert.match(script, /activePage !== 'recommend' && activePage !== 'polish'/, "推荐页和理顺页都要按实测走");
  const calls = (script.match(/schedulePanelHeight\(\)/g) || []).length;
  assert.ok(calls >= 6, `内容变化的几个入口都得量一次（标题行/常用/推荐/切页/加载/理顺），现在只有 ${calls}`);
  assert.match(script, /function polishPageHeight/, "理顺页切回来时要先用上次实测值");
  assert.match(lib, /const base = 118/, "初值基数按实测抬到 118，打开时就不会先闪一条滚动条");
});

test("小工具页是入口格：朗读降为二级，退路要留全", async () => {
  const html = await read("ui/suggest-panel.html");
  const script = await read("ui/assets/suggest-panel.js");
  const css = await read("ui/assets/suggest-panel.css");

  // 页签三个：推荐回复 / 小工具 / 帮我理顺。朗读不再占一级页签。
  assert.match(html, /role="tablist"/);
  assert.match(html, /推荐回复/);
  assert.match(html, /id="tab-tools"[^>]*>小工具</);
  assert.match(html, /id="tab-polish"[^>]*>帮我理顺</);
  assert.doesNotMatch(html, /id="tab-voice"/, "朗读不再是一级页签");
  assert.match(html, /id="recommend-page"[^>]*role="tabpanel"/);
  assert.match(html, /id="tools-page"[^>]*role="tabpanel"[^>]*hidden/);
  assert.match(html, /id="open-voice"/);
  // 朗读的列表与播放器都收在小工具页里，进去以后能退回格子。
  assert.match(html, /id="voice-list-view"/);
  assert.match(html, /id="voice-reader-view"[^>]*hidden/);
  assert.match(html, /id="voice-back"[^>]*aria-label="返回小工具"/);
  assert.match(html, /id="reader-back"/);
  assert.match(script, /showToolsView\('voice'\)/);
  assert.match(script, /showToolsView\('grid'\)/);
  // 格子用网格排：以后加功能就是加一格，不会排成一条长条。
  assert.match(css, /\.tools-grid\s*\{[^}]*display:\s*grid/);
  assert.match(css, /\.tool-tile\s*\{/);
  // 关机格跟其它格一样占一列，不做横跨整行的长条（作者 2026-12-26 定）。
  assert.match(html, /id="toggle-shutdown"[^>]*class="tool-tile"/);
  assert.doesNotMatch(html, /tool-tile-wide/, "关机不再做成长条");
  assert.doesNotMatch(css, /\.tool-tile-wide/, "长条样式一并移除");
});

test("输入框面板提供逐词朗读页与自定义播放器", async () => {
  const html = await read("ui/suggest-panel.html");
  const script = await read("ui/assets/suggest-panel.js");
  const css = await read("ui/assets/suggest-panel.css");

  assert.match(html, /id="reader-text"/);
  assert.match(html, /id="player-toggle"/);
  assert.match(html, /id="player-progress"/);
  assert.match(html, /id="volume-range"/);
  assert.match(html, /id="speed-menu"/);
  assert.match(html, /<audio id="reply-audio" preload="none"/);
  assert.doesNotMatch(html, /<audio[^>]*\scontrols(?:\s|>)/);
  assert.match(script, /hana\.inputPanel\?\.getContext\?\.\(\)/);
  assert.match(script, /\/voice\/replies\?sessionId=/);
  assert.match(script, /\/voice\/speak/);
  assert.match(script, /\/voice\/clip\//);
  assert.match(script, /payload\.timings/);
  assert.match(script, /activeTimingIndex\(/);
  assert.match(script, /voiceListSequence/);
  assert.match(script, /requestSequence !== voiceListSequence/);
  assert.match(script, /paper\.scrollTop/);
  assert.match(script, /readerPaper\.scrollTop = 0/);
  assert.match(script, /volumeRange\.style\.setProperty\('--range-progress'/);
  assert.match(script, /URL\.createObjectURL\(blob\)/);
  assert.match(css, /\.reader-mark\.is-active/);
  assert.match(css, /\.speed-menu/);
  const quickButtonRule = css.match(/\.quick-btn\s*\{([^}]+)\}/)?.[1] || "";
  assert.match(quickButtonRule, /flex:\s*0\s+0\s+auto/);
  assert.match(quickButtonRule, /white-space:\s*normal/);
  assert.match(quickButtonRule, /overflow-wrap:\s*anywhere/);
  assert.doesNotMatch(quickButtonRule, /text-overflow:\s*ellipsis/);
});

test("其余该量的地方也不拍脑袋：理顺页先量再报、排队换模式马上重量", async () => {
  const script = await read("ui/assets/suggest-panel.js");
  // 理顺页第一次进来没有实测值：先量再报，不拍 420 / 550（实测 392 / 522）。
  assert.match(script, /const measured = measureContentHeight\(\);\r?\n    if \(measured\) polishMeasuredHeight = measured;/);
  // 排队发送：待发卡跟写稿态一高一矮（实测 325 / 359），状态一换就重新量。
  assert.match(script, /const wasMode = queueMode;/);
  assert.match(script, /if \(queueMode !== wasMode && activePage === 'tools' && toolsSubView === 'queue'\) void setQueueHeight\(\);/);
  // 进排队发送先把话单拿回来再量高，不先量写稿态白缩一下。
  assert.match(script, /await refreshQueueState\(\);\r?\n    \/\/ 等一帧再量/);
  // 格子那层的 schedulePanelHeight 也要接上（起名结果那行一冒出来就长高）。
  assert.match(script, /if \(activePage === 'tools'\) \{\r?\n    if \(toolsSubView === 'grid'\) void setQueueHeight\(\);/);
});

test("朗读两层的高度按实测报，不先撑到 460 / 560 再缩回去", async () => {
  const script = await read("ui/assets/suggest-panel.js");
  // 无头 Edge 量过：回复列表 8 条 448、3 条 386、0 条 220，阅读页 601；
  // 旧代码一拍就是 460 / 560，面板先变长一截，一两秒后校对又把它收回来。
  assert.doesNotMatch(script, /VOICE_LIST_PANEL_HEIGHT|VOICE_READER_PANEL_HEIGHT/);
  assert.match(script, /async function setVoiceHeight\(\)/);
  // 进朗读先把列表拉完，再量一次，不提前拍固定高。
  assert.match(script, /if \(voiceReaderView\.hidden\) await loadVoiceReplies\(\{ force: true \}\);\r?\n  await setVoiceHeight\(\);/);
  // 列表填完、选一条进去、退回列表，三处都要重新量。
  const calls = (script.match(/setVoiceHeight\(\)/g) || []).length;
  assert.ok(calls >= 6, `朗读相关的高度入口都得重新量，现在只接了 ${calls} 处`);
});

test("小工具页的「排队发送」：跟球上那个弹窗同一套控件，共用 /queue-plan 三条路由", async () => {
  const html = await read("ui/suggest-panel.html");
  const script = await read("ui/assets/suggest-panel.js");
  const css = await read("ui/assets/suggest-panel.css");
  // 格子入口 + 子视图的控件：输入框、每句排几轮、停、就这么发。
  assert.match(html, /id="open-queue"[^>]*class="tool-tile"/);
  assert.match(html, /id="queue-input"/);
  assert.match(html, /id="queue-rounds-down"/);
  assert.match(html, /id="queue-rounds-up"/);
  assert.match(html, /id="queue-stop"/);
  assert.match(html, /id="queue-send"[^>]*>发出去/);
  // 三条路由都要接上，不然面板排不了、也看不到进度。
  assert.match(script, /\/queue-plan\/state/);
  assert.match(script, /\/queue-plan\/start/);
  assert.match(script, /\/queue-plan\/stop/);
  // 轮数跟球上一致：1..50。
  assert.match(script, /Math\.max\(1, Math\.min\(50,/);
  // 排队那层要能自己关掉：display:flex 会把 hidden 属性盖掉，必须显式处理。
  assert.match(css, /\.queue-view\[hidden\]\s*\{\s*display:\s*none/);
});

test("排队定时：相对时长打头，「定个时刻」自己画，不用原生时间面板", async () => {
  const html = await read("ui/suggest-panel.html");
  const script = await read("ui/assets/suggest-panel.js");
  // 作者定的口径（2026-12-05 二版）：多数时候是「过几分钟再说」，所以相对档在前。
  assert.match(html, /data-when="now"[^>]*>ta 说完就发/);
  assert.match(html, /data-when="5"[^>]*>过 5 分钟/);
  assert.match(html, /data-when="30"/);
  assert.match(html, /data-when="60"/);
  // 固定档不够就自己填分钟数（她自己要的），但不要“到几点”那种绝对时间。
  assert.match(html, /data-when="minutes"[^>]*>过多久/);
  assert.match(html, /id="queue-minutes-input"[^>]*type="number"/);
  assert.match(html, /data-when="clock"[^>]*>到几点/);
  // 「过多久」「到几点」跟固定档不是一回事：虚线边 + 隔开一点，一眼分得开。
  assert.match(html, /class="queue-when-btn custom"[^>]*data-when="minutes"/);
  assert.match(html, /class="queue-when-btn custom"[^>]*data-when="clock"/);
  // 关键规矩内联进 HTML：外部 css 会被宿主缓存，改完看着没变就是这个。
  assert.match(html, /<style data-queue-layout>/);
  assert.match(html, /\.queue-when-btn\.custom \{[\s\S]{0,80}border: 0;/);
  // 精确到点用自己画的步进器，原生 <input type="time"> 的钟面样式改不动。
  assert.doesNotMatch(html, /type="time"/);
  assert.match(html, /id="queue-clock"/);
  assert.match(html, /id="queue-hour-up"/);
  assert.match(html, /id="queue-minute-up"/);
  assert.match(script, /function queueWhenStamp/);
  assert.match(script, /function queueClockStamp/);
  // 排上之后不是继续摆着表单，而是收成一张待发卡：几时发 + 还剩多久 + 稿子 + 改/撤。
  assert.match(html, /id="queue-pending"[^>]*class="queue-pending"/);
  assert.match(html, /id="queue-pending-when"/);
  assert.match(html, /id="queue-pending-revoke"[^>]*>撤回/);
  assert.match(html, /id="queue-pending-edit"[^>]*>改时间/);
  assert.match(script, /function setQueueMode/);
  // 「多说几遍」平时收着（小众需求），点了才展开；收起时回到 1 遍。
  assert.match(html, /id="queue-repeat-toggle"/);
  assert.match(html, /id="queue-repeat"[^>]*hidden/);
  assert.match(script, /queueRepeatOpen \? '收起' : '想让它多说几遍'/);
  // 定了个已经过去的点：按明天算，并且在回执里说清楚，不默默顺延。
  assert.match(script, /at <= Date\.now\(\) \+ 5_000\) at = queueClockStamp\('tomorrow'\)/);
});

test("排队发完不清稿，稿子改了按钮变「重新排队」", async () => {
  const script = await read("ui/assets/suggest-panel.js");
  // 实机（2026-10-23）：发完就把输入框抹了，想改一个字重排得从头再写。
  assert.match(script, /queueLastSent/);
  assert.match(script, /queueDraftChanged\(\) \? '重新发出' : '发出去'/);
  // 发送成功后不再清空输入框。
  assert.doesNotMatch(script, /queueLastSent = text;[\s\S]{0,120}queueInput\.value = ''/);
});

test("关机保存提醒只属关机：平时收着、点了关机才整行展开", async () => {
  const html = await read("ui/suggest-panel.html");
  const css = await read("ui/assets/suggest-panel.css");
  const script = await read("ui/assets/suggest-panel.js");
  // 整行长条（1 / -1）但默认隐藏，点了关机才展开——平时不显示就不会被误读成说整页。
  assert.match(css, /\.shutdown-warning \{[^}]*grid-column: 1 \/ -1/);
  assert.match(css, /\.shutdown-warning \{[^}]*display: none/);
  // 点了关机（armed）才展开，且紧跟关机按钮（相邻兄弟）；不用悬停/聚焦触发（作者嫌跳）。
  assert.match(css, /#toggle-shutdown\[data-armed="1"\] \+ \.shutdown-warning/);
  assert.doesNotMatch(css, /#toggle-shutdown:hover \+ \.shutdown-warning/);
  assert.doesNotMatch(css, /#toggle-shutdown:focus-visible \+ \.shutdown-warning/);
  // 平时小字顶一句提前量；armed 变化的高度回落走 refreshShutdownState 既有重量。
  assert.match(html, /Hana 干完才关 · 先存好别的/);
  assert.doesNotMatch(script, /'mouseenter', 'mouseleave', 'focus', 'blur'/);
});

test("额度续接的压缩选择改成了开关拨杆，不再是文字胶囊", async () => {
  const html = await read("ui/suggest-panel.html");
  const css = await read("ui/assets/suggest-panel.css");
  const script = await read("ui/assets/suggest-panel.js");
  assert.match(html, /id="quota-resume-compact"[^>]*class="quota-compact-switch"[^>]*role="switch"[^>]*aria-checked="true"/);
  assert.doesNotMatch(html, /quota-compact-pill|quota-compact-note/);
  // 开关旁边配小标题：打开显示「压缩」，关掉显示「不压缩」。
  assert.match(html, /id="quota-resume-compact-label"[^>]*>压缩</);
  assert.match(script, /quotaCompactLabel\.textContent = active \? '压缩' : '不压缩'/);
  assert.match(css, /\.quota-compact-switch\[aria-checked="true"\]/);
  assert.match(script, /quotaCompactSwitch\.setAttribute\('aria-checked'/);
  assert.doesNotMatch(script, /quotaCompactPill/);
});

test("标题旁的樱枝是透明 PNG，不再内联手画 SVG", async () => {
  const html = await read("ui/suggest-panel.html");
  const css = await read("ui/assets/suggest-panel.css");
  const png = await readFile(new URL("ui/assets/brand-sakura.png", appRoot));
  assert.match(html, /<img class="brand-mark" src="\.\/assets\/brand-sakura\.png" alt="" aria-hidden="true"/);
  assert.doesNotMatch(html, /<svg class="brand-mark"/);
  assert.ok(png.length > 3000, "图标是真实 PNG 素材，不是占位空文件");
  assert.equal(png.subarray(1, 4).toString(), "PNG");
  assert.match(css, /\.brand-mark \{[^}]*width: auto; height: 22px; object-fit: contain/s);
});
