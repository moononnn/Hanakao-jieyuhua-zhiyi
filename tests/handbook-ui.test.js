import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../ui/panel.html', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../ui/assets/handbook.css', import.meta.url), 'utf8');
const js = fs.readFileSync(new URL('../ui/assets/handbook.js', import.meta.url), 'utf8');

// 取某个选择器的规则块（到下一个顶层 } 为止）。
const block = (selector) => {
  const start = css.indexOf(`${selector} {`);
  assert.notEqual(start, -1, `样式表里找不到 ${selector}`);
  const end = css.indexOf('\n}', start);
  return css.slice(start, end);
};

test('更新手记的标题改成「这版更新了啥」', () => {
  const title = html.match(/<h1[^>]*id="hb-title"[^>]*>([^<]*)</);
  assert.ok(title, 'panel.html 里找不到 hb-title');
  assert.equal(title[1], '这版更新了啥');
});

test('输入台那句小字去掉了', () => {
  assert.doesNotMatch(html, /hb-foot/, 'panel.html 里不该再有脚注小字');
  assert.doesNotMatch(css, /\.hb-foot/, '样式表里也不该留着这条');
});

test('浮起来的是输入台这一件东西，不是一整块板子压下来', () => {
  const field = block('.hb-field');
  assert.match(field, /border-radius:\s*20px/, '输入台要有圆角');
  assert.match(field, /border:\s*1px solid/, '输入台要有一道极浅细边');
  assert.match(field, /box-shadow:/, '输入台要有柔和投影');
  assert.match(field, /inset 0 1px 0/, '台面上沿要留一道高光，抬起感来自光不来自描边');

  const composer = block('.hb-composer');
  assert.doesNotMatch(composer, /background:/, '外层不该再画一块板子');
  assert.doesNotMatch(composer, /border(-top)?:/, '外层不该有描边');
  assert.doesNotMatch(composer, /box-shadow:/, '投影只给输入台');
});

test('滚上来的清单在上方渐隐里化掉，不被硬边切断', () => {
  const fade = block('.hb-composer::before');
  assert.match(fade, /linear-gradient\(to bottom, transparent, var\(--hb-page\)\)/, '渐隐条要用页底同色');
  assert.match(css, /--hb-page:\s*var\(--paper/, '页底色跟面板用同一个变量，浅深两态才对得上');
});

test('追问模式：清单整块退场，换成一条干净的对话流', () => {
  assert.match(html, /id="hb-chat"/, '要有追问这一页');
  assert.match(html, /id="hb-thread"/, '对话流要自己的容器');
  assert.match(html, /id="hb-chat-back"/, '要有回清单的按钮');
  assert.match(css, /\.hb-body\.is-chat \.hb-list \{ display: none; \}/, '追问时清单要退场');
  assert.match(css, /\.hb-body\.is-chat \.hb-thread \{[^}]*overflow-y: auto/, '对话流自己滚');
  assert.match(css, /\.hb-body\.is-chat \.hb-composer \{[^}]*position: static/, '输入台在追问页固定在底下');
});

test('翻页是淡出下沉再淡回来，不是硬切', () => {
  assert.match(css, /\.hb-page\.is-turning \{[^}]*opacity: 0/, '翻页时整页先淡出');
  assert.match(css, /\.hb-page \{[^}]*transition: opacity/, '整页要有透明度过渡');
  assert.match(js, /function turnPage\(swap\)/, '翻页走一个统一的换页动作');
  assert.match(js, /page\.classList\.add\('is-turning'\)/, '换页前要先淡出');
  assert.match(js, /page\.classList\.remove\('is-turning'\)/, '换完再淡回来');
});

test('开头就写明当前版本号', () => {
  assert.match(html, /id="hb-ver"/, '页头要有版本号的位置');
  assert.match(css, /\.hb-ver-tag \{/, '版本号要有样式');
  assert.match(js, /function renderVersionLine/, '要渲染版本号那行');
  assert.match(js, /hb-ver-tag/, '版本号要真的写进页面');
});

test('「只看最新版」有自己的入口，不用先把五版全翻一遍', () => {
  assert.match(html, /id="hb-scope"/, '页头要有档位切换');
  assert.match(html, /data-value="latest"/, '要有「最新这版」这一档');
  assert.match(html, /data-value="history"/, '要有「更早几版」这一档');
  assert.match(js, /scope === 'latest'/, '请求要能带上只看最新这版');
  assert.match(js, /scope=latest/, '默认就只算最新一版');
  assert.match(js, /scope=history/, '历史那档要走自己的请求');
  assert.match(js, /function renderScope/, '档位要能按数据刷状态');
  assert.match(css, /\.hb-scope button\[aria-pressed="true"\]/, '选中档要看得出来');
  // 灰住的按钮不能显示「正在等待」：那是转圈指针，看着像卡死。
  assert.match(css, /\.hb-scope button:disabled[^}]*cursor: not-allowed/, '灰住用 not-allowed，不用 wait');
});

test('装得比公开新也要能往回翻：历史那档不能跟「没漏版」绑死', () => {
  // 上上版把它做成「我漏掉的」，装得比公开新时被灰住，人就没地方看旧版了。
  assert.match(js, /btn\.disabled = total <= 1/, '只有一版可看才灰，不是看有没有漏版');
  assert.match(js, /Number\(data\.totalReleases\)/, '拿服务端给的总版本数判断');
  assert.match(js, /最近 \$\{list\.length\} 版/, '历史那档要说清翻到哪一版到哪一版');
});

test('版本号与公开最新对不上时，文案不冒充「你装的就是这一版」', () => {
  assert.match(js, /比公开这版还新/, '装得比公开最新还新时要说清');
  assert.match(js, /你装的是哪版没读到/, '真读不到时也别装知道');
});

test('有一块专门讲这一版更新了啥，但还是卡片，不是原文长文', () => {
  assert.match(html, /id="hb-overview"/, '要有本版速览这一块');
  assert.match(js, /function renderOverview/, '要渲染本版速览');
  assert.match(js, /cards\.slice\(0, 3\)\.map\(\(card, index\) => leadHtml/, '速览里摆的是卡片');
  assert.match(js, /这一版还有 \$\{rest\.length\} 张，展开/, '其余的卡片收在展开后面，不铺开占地方');
  assert.match(css, /\.hb-ov-cards \{/, '速览里的卡片要有栅格');
  assert.doesNotMatch(css, /hb-ov-item/, '不再摆原文条目长列表');
  assert.doesNotMatch(html, /hb-ov-list/, '页面里也没有原文清单');
});

test('知意这一侧带头像，跟应用雷达一个样', () => {
  assert.match(js, /hb-avatar/, '回答气泡要带头像');
  assert.match(js, /assets\/market-avatar\.png/, '用的是知意同一张头像');
  assert.match(css, /\.hb-avatar \{/, '头像要有样式');
});

test('气泡不再挤在清单底下浮着，它住在对话流里', () => {
  assert.doesNotMatch(html, /hb-stream/, '旧的浮层气泡区要拆掉');
  assert.match(js, /\$\('hb-thread'\)\.appendChild/, '气泡进对话流');
  assert.match(js, /function openChat\(card, afterTurn\)/, '要有翻页动作');
  assert.match(js, /function closeChat\(\)/, '要有回清单动作');
  assert.match(js, /if \(!state\.chat\) \{\s*\n\s*openChat\(card, \(\) => \{ void send\(\); \}\);/, '点发送先翻页再发');
});

test('点开卡片有知意的开场白，不是一个空窗口', () => {
  assert.match(js, /function cardIntro\(card\)/, '要有开场白这个动作');
  assert.match(js, /greeted\.has\(card\.id\)/, '同一条不重复打招呼');
  assert.match(js, /pushBubble\('sys', intro\)/, '开场白走知意那一侧，带头像');
  assert.match(js, /想细问哪一点，直接说/, '开场白要收一句能往下接的话');
  assert.match(js, /openChat\(card, \(\) => \{ void send\(\); \}\)/, '发送时先上开场白，再上你的话');
});

test('对话窗照应用雷达：知意名头 + 三点动画', () => {
  assert.match(js, /function assistantMessage/, '知意这一侧的消息要有名头');
  assert.match(js, /label\.textContent = '知意'/, '名头写「知意」');
  assert.match(js, /function showTyping/, '等模型的时候要有状态提示');
  assert.doesNotMatch(js, /正在想/, '只留三点，不写「正在想…」：点自己就在说这件事');
  assert.match(js, /removeTyping\(\);/, '答完要把状态撤掉');
  assert.match(css, /\.hb-typing-dots i \{/, '三点动画');
  assert.match(css, /@keyframes hb-typing/, '三点要动');
});

test('点卡展开与展开块里的「接着问这条」都得有反应', () => {
  assert.match(js, /\$\('hb-page'\)\.addEventListener\('click', onLeadClick\)/, '展开监听挂整页');
  assert.match(js, /\$\('hb-page'\)\.addEventListener\('click', onRowClick\)/, '追问按钮的监听也挂整页：展开块是插到容器外面的');
  assert.match(js, /box\.dataset\.stamp = String\(event\.timeStamp\)/, '同一次点击不能开了又关');
  assert.match(js, /scrollIntoView/, '展开后要滚到眼前，不然像没反应');
});

test('追问按钮和发送按钮都不贴着边框，留出呼吸空间', () => {
  assert.match(block('.hb-actions'), /margin:/, '追问按钮这一行要留白');
  assert.match(block('.hb-body-in'), /padding:[^;]*\d+px[^;]*\d+px/, '正文块要留出上下左右余量');
  const field = block('.hb-field');
  const padding = field.match(/padding:\s*([^;]+);/);
  assert.ok(padding, '.hb-field 要有 padding');
  const parts = padding[1].trim().split(/\s+/).map((v) => parseFloat(v));
  const right = parts.length === 4 ? parts[1] : parts[0];
  assert.ok(right >= 10, `发送按钮离右边框至少 10px，现在只有 ${right}px`);
});

test('动效：入场淡入上浮，翻页也淡入，减弱动效时让位', () => {
  assert.match(css, /@keyframes hb-rise/, '要有入场动效');
  assert.match(css, /@keyframes hb-chat-in/, '翻页要有过渡');
  assert.match(css, /prefers-reduced-motion[\s\S]*?\.hb-composer, \.hb-list, \.hb-chat \{ animation: none; \}/, '关掉动效偏好时要让位');
});

test('「正在想…」那张卡只包住自己，名头与三点在一排', () => {
  // 里面就「头像 + 知意 + 三个点」，铺满宽度、或者三点另起一行，都显得空。
  const rule = block('.hb-msg.is-typing');
  assert.match(rule, /width: fit-content/, '等待卡要收成自己的宽度');
  assert.match(rule, /display: flex; align-items: center/, '名头与三点要并成一行');
  assert.ok(!rule.includes('flex-direction: column'), '不能改成上下两行');
  assert.match(js, /className = 'hb-msg is-typing'/, '等待卡得带 is-typing，样式才认得它');
});

test('输入框里的字落在框正中，不偏上', () => {
  // 一行字的高度（line-height + 上下 padding）要等于输入框高度，且上下留白一样。
  const textarea = block('.hb-box textarea');
  const lineHeight = textarea.match(/line-height:\s*(\d+(?:\.\d+)?)px/);
  const pad = textarea.match(/padding:\s*(\d+(?:\.\d+)?)px\s+0(?:px)?/);
  const height = textarea.match(/;\s*height:\s*(\d+(?:\.\d+)?)px/);
  assert.ok(lineHeight && pad && height, '.hb-box textarea 要同时给 line-height、padding 和 height');
  const lh = Number(lineHeight[1]);
  const p = Number(pad[1]);
  const h = Number(height[1]);
  assert.equal(p + lh + p, h, `字要高矮居中：上${p} + 行高${lh} + 下${p} 应该等于 ${h}`);

  const field = block('.hb-field');
  const fieldPad = field.match(/padding:\s*([^;]+);/);
  assert.ok(fieldPad, '.hb-field 要有 padding');
  const parts = fieldPad[1].trim().split(/\s+/).map((v) => parseFloat(v));
  const [top, , bottom] = parts.length === 4 ? parts : [parts[0], parts[0], parts[0], parts[0]];
  assert.equal(top, bottom, '输入台上下留白要一样，不然字看着偏上');
});
