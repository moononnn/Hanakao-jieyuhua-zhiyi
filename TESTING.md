# 测试

## 2026-12-29 发布 0.12.0 验证记录

- 发布前 preflight 先拦两处私名/工作台路径：`TESTING.md` 旧记录里出现私名与工作台路径、`tests/download-status.test.js` 一条断言正则里写死工作台路径；改为中性说法与去掉路径分支后重跑通过（README capability 提醒照旧，不阻断）。
- 全量 verify：首次因 `tests/custom-model.test.js` 的 PowerShell 加密 10 秒超时失败一项（并发环境波动，单跑 7/7），重跑 Node 1091 项中 1088 通过、0 失败、3 项既有跳过；Python 127 项中 1 项既有跳过、其余通过。
- 最终官方包：`app-jiegehua-zhiyi-0.12.0.zip`（318 条目，12288343 字节，SHA-256 `c9ba5d160de6bd962e138f75fbf4af3adfc018d390e5dadf3a6a4643aa190b38`）；entry 202717 字节，SHA-256 `9eaa09cce4cb034ae30ac1b36e421681c360f2ea4e8a9ec497341174f16c5ba6`。
- 发布副本测试：1088 项通过、0 失败；语法检查（100 个 js/mjs、8 个 py）通过。独立审包 pass（318 条目双指纹与 unpacked/audit 一致；对照源码 318 对 318，313 字节一致、5 仅换行归一；配方无变化；红线文本/二进制 0 命中、授权反馈邮箱 4 行；capability 21 项与 v0.11.0 相同、网络白名单无变化；定向 32 项全过）。
- 线上：commit `788489a` → CI run 52467689327 success → bind-commit → freeze → Release v0.12.0 上传 ZIP+entry，回下载双指纹一致 → 市场 PR #237 更新（head `80012ab`）validate-pr pass。
- 审包伙伴标注的非阻断项：`assets/exec/zhiyi-jump-install.mjs` 的 `backupOnce` 吞备份异常仍继续写，建议备份失败即中止；README「Hana 升级会自己补装」只在借用提个醒通道（bundlesReady）时成立，自装后升级需重手点；执行器 `--allow-fs-write` 覆盖整个 Hana 家目录偏宽；inputStatus 新项零宽占位投影前可能闪空。

## 2026-12-28 输入栏下载进度签改为会话监听（未发布）

- 需求：分享版得通用——别人装了知意，某段会话里下载东西就自动出现进度签，满了点一下就消失；不读本机固定路径，也不靠什么配置。
- 改动：新增 `lib/download-watch.js`（下载命令识别、六类输出格式解析、按 toolCallId 跟 tool_execution_start/update/end 的状态机、20 秒没动静标停住、60 秒转后台不冒充满格）；`lib/download-status.js` 精简成八朵樱文案与格式化；`index.js` 在全局 `bus.subscribe` 里喂 watcher，只给正在下载的那段会话（`session:get{scope:"all",sessionPath}` 认 sessionId，Code 页也能认）盖 inputStatus，350ms 合并、整数百分比变了才推；删掉 progress.json 读取与全量广播；新增工具 `jiegehua.zhiyi_download_clear`，绑到 manifest `zhiyi-download` 的 toolName，点击收走；`tests/download-status.test.js` 重写 15 项，`tests/polish-panel.test.js` 点击项断言改成 2。
- 自动：`node --check index.js lib/download-watch.js lib/download-status.js` 通过；download-status + polish-panel 19/19 通过；全量 `node --test` 两次：1075 项分别 1071 过/1 失败、1067 过/4 失败（失败集中在 custom-model 等 PowerShell 加密 10 秒超时，及 market-catalog 并发那条；单独重跑 tests/custom-model.test.js 7/7、tests/market-catalog.test.js 29/29 全过，属并发下的环境波动）。
- 实机：本地 node HTTP 服务器限速 8MB 约 11 秒；在本会话用 `exec_command` 直接跑 `curl.exe -# -o ... http://127.0.0.1:18765/file6.bin`（不经 PowerShell 管道），知意日志按时间出现 `输入栏下载签：✿✿✿✿✿✿❀❀ 79%` → 82% → 85% → 89% → 93% → 96% → `✿✿✿✿✿✿✿✿ 开好了`；完成那刻 tool_execution_end 后立刻变 done。更早带 `| Out-String` / `| Out-Null` 的两轮只在结尾出现 `开好了`，证明 PowerShell 管道会缓冲。
- 同日晚补：作者发现空闲时输入栏里还挂着一个看不见的空项（鼠标停过去有 tooltip）。原因是 `zhiyi-download` 声明项本来就存在，得逐个会话 `visible:false` 才藏掉，而旧法只盖 `session:list` 最近 40 个 + 钩子见过 8 个热会话，Code 页当前窗口没被盖到。改成：session:list 的全部会话都盖；任何总线事件带来的 sessionPath 都先 `session:get` 认编号并立刻盖一次；钩子的 sessionId 也立刻盖；热会话号存进 global storage `zhiyiDownloadHotSessionIds`（上限 30），重载一秒后就能把 Code 页窗口默认空项盖掉。
- 边界/未验证：只覆盖会话里伙伴跑的下载命令（curl/wget/hf/aria2/yt-dlp/git/pip 等），浏览器、其他 App、Hana 自身更新/模型下载看不到；exec_command 超过 60 秒转后台后无实时更新，停在原百分比 20 秒后显示「停住了」；点击「开好了」收走的工具只在单测里核对 manifest 绑定，没有在界面上真点过；另外还差作者肉眼确认八朵版的实时观感。

## 2026-12-28 输入栏下载进度签（未发布）

- 需求：作者选了樱字版；最初十朵+`76% · 剩 12 分`（`✿✿✿✿✿✿✿❀❀❀ 76% · 剩 12 分`），真机放不进输入栏后改成八朵 `✿✿✿✿✿✿❀❀ 76%`（剩多久/速度进 tooltip）；平时不显示，有下载才显示，下完亮 6 秒收回。
- 改动：`manifest.json`（新增 `zhiyi-download` inputStatus 项，默认 `text` 为 U+200B 占位）、`lib/download-status.js`（快照归一化、八朵樱文案、ETA/速度格式化、done 亮 6 秒的状态机）、`index.js`（每 2 秒读 progress.json，给 `recentInputSessionIds` 加热会话盖文字；名单沿用 `syncInputStatusVisibility` 那份，不另拉 session:list）、`tests/download-status.test.js`（6 项）、`tests/polish-panel.test.js`（输入栏声明断言改成两项）。
- 自动：`node --check index.js / lib/download-status.js` 通过；下载签+polish+app-tool+market-embedded 93 过 0 失败 2 跳过；更早一轮全量 1069 项 1066 过 0 失败 3 跳过（改八朵前）。
- 实机：重载后日志 `输入栏下载签已收起：41/41 会话`；脚本把 progress.json 依次写成 76% downloading → stalled → done，日志依次出现对应三态文案，6 秒后 `收起`；恢复原 progress.json 与 mtime 后自动收起。
- 关键发现（2026-12-28）：之前作者一直看不见，不是 set 失败——`/api/apps/input-status?sessionId=…` 查得到 `zhiyi-download`；用 Windows UI Automation 读屏发现输入栏状态那排只有 375 CSS px，剩余 ~128px，十朵版本 ~190px 被宿主折叠进最右的「App 控件」溢出菜单（demo 时该按钮出现）。改成八朵后在 demo 中用读屏确认 `下载进度` 项（StatusBar）在 downloading / stalled / done 三态都处于可见区。
- 踩坑：AppHost 开了 Node 权限模型，裸 `fs` 读 `L:\工作台` 报 `ERR_ACCESS_DENIED`，改走 `sdk.resources.read({ kind: "local-file", path })`；`done/total` 常算 75.999…%，`percent` 先保留一位小数再 `Math.floor`；Code 页会话不在 session:list 里，靠钩子/全局事件记 sessionId 补进名单。
- 未验证：作者肉眼确认八朵版的观感（读屏已确认它在可见区）。

## 2026-12-20 快捷图标（未发布）

- 改动：`index.js`（`GET /shortcut-icons`、`POST /shortcut-icons/apply`）、`lib/shortcut-icons.js`、`assets/exec/zhiyi-shortcut-icons.mjs`、`assets/exec/shortcut-icons.ps1`、`ui/panel.html`、`ui/permission-panel.html`、`ui/assets/shortcut-icons.js` / `.css`、`ui/assets/shortcut-icons/`（四张 256px 预览 + 三张 ico）。
- 自动：`node --check index.js / lib/shortcut-icons.js / ui/assets/shortcut-icons.js` 通过；`tests/shortcut-icons.test.js` 4 项（页面/路由接线、四款素材、测试根目录里 status → apply classic → apply orchid 全流程与回读 IconLocation、带权限子进程链路）+ `ui-consistency`、`dark-theme` 共 13 项通过。
- 实机：helper status 读到 4 个真实快捷方式（桌面 1 / 开始菜单 1 / 任务栏 2，都是默认的兰）；未对真实快捷方式 apply。测试根目录的临时 `.lnk` 换 classic 后 IconLocation 指向数据目录下 `shortcut-icons/hana-classic.ico,0`，换 orchid 后回到 `HanaAgent.exe,0`。Windows PowerShell 5.1 回退跑过一次（加 `-OutputFormat Text` + `$ProgressPreference` 后输出干净）。Edge 无头看过快捷图标页面。已重载 App。
- 未验证：真实快捷方式换图标后 Explorer / 任务栏的刷新速度；其他用户机器上 Hana 装在别处 / 同名不同路径的情况。
- 同日修：空 `APPDATA` / `ProgramData` 环境下 status 也能找全 4 个（改走 `[Environment]::GetFolderPath`）；apply 重跑后 4 个快捷方式 .lnk 的 IconLocation 全为 `shortcut-icons/hana-bot.ico,0`；刷新改成逐项 UPDATEITEM + ASSOCCHANGED + `ie4uinit.exe -show`。`tests/shortcut-icons.test.js` 重跑通过。

## 2026-12-20 右键贴表情预览（未发布）

- 改动：`ui/panel.html`（`#reaction-preview` 容器）、`ui/assets/bubble-panel.js`（预览小图 + hover 大图浮层）、`ui/assets/bubble-panel.css`（预览网格与浮层）；`assets/reactions/` → `ui/assets/reactions/`，`assets/exec/zhiyi-bubble-install.mjs` 改读新路径。
- 自动：`node --check ui/assets/bubble-panel.js` 通过；`tests/reaction-preview.test.js` 新 4 项（容器接入、两组名单与渲染层一致、44 张素材齐全且只一份、浮层挂 body / fixed / 滚动收起）+ `bubble-install`、`ui-consistency`、`bubble-preview`、`dark-theme` 共 25 项通过。
- 界面：本地静态页 `python -m http.server`（已停）加浏览器实测，宽 1440：两排 26 张图排列整齐，鼠标停上去浮出 160px 大图与名字（奶茶 / 疑惑），切「小圆子」后 18 张换套，移出与滚动收起正常。
- 未验证：Hana 宿主内真实面板的悬停手感；发布包与安装器路径尚未打包含入后复验。

## 2026-11-27 总览开关换拨杆 + 界面规范（0.5.1-dev.10，未发布）

- 触发：作者关总览时发现开关是勾选框样式。核实结果：全站只有 `#summary-enabled` 一处把 `input[type=checkbox]` 当布尔开关，其余布尔开关是 `.zy-tg` 拨杆（概览 6 颗）或 `.segmented`「开／关」双按钮（9 处）。
- 改动：`#summary-enabled` 换拨杆；概览六颗拨杆补 `role="switch"` + `aria-checked`；`panel-layout.js` 新增 `paintToggle` / `toggleOn` 统一七处置状态点；`panel-layout.css` 补禁用态与焦点描边。
- 新增守护：`tests/ui-consistency.test.js` 四项——布尔开关不许用勾选框（`panel.html` 不得出现 `type="checkbox"`）；每颗拨杆必须带 `role=switch` 与 `aria-checked`；每个设置视图必须有 view-head 与内容块骨架（market/handbook/overview 例外）；左栏导航项与视图一一对应。
- 规范文件：`docs/DESIGN-SYSTEM.md`，`AGENTS.md` 加「改界面先读设计规范」。
- 验证：`node --check index.js`；`node --test tests/app-tool.test.js` 74 项 0 失败；`node --test tests/ui-consistency.test.js` 4 项 0 失败；全量 932 项 930 过 0 失败 2 跳过。
- 界面验证：Edge 无头渲染临时对照页（已删），拨杆开态为绿底白点右位、关态灰底左位，与同行分段按钮垂直居中且靠右对齐。
- 未验证：真机点开关后的 PUT 往返、保存失败回滚文案；读屏软件对 `role=switch` 的朗读。

## 2026-11-26 待发卡给可照抄参数（0.5.1-dev.9，未发布）

- 背景：作者贴截图反馈知意走了原生询问。会话记录显示 `show_card` 连续 9 次因缺顶层 `title` 校验失败，随后被当成 `show_failed` 回退。
- 改动：`index.js` 待发卡返回多一组 `cardCall` 参数（`title` / `template` / `state`）；提醒文本里写明参数校验失败不等于渲染失败。配方 `recipes/zhiyi-ask/SKILL.md` 第一步与故障判定边界同步补一句（已获作者授权）。
- 验证：`node --check index.js` 通过；全量 `node --test` 928 项 926 过 0 失败 2 既有跳过；原有涉及待发卡文本的 20 处断言均只取首个 JSON，未受新加内容影响；新增 1 项用例 `handoff ships a ready-to-copy show_card argument with title at the top level`，把第二段参数取出完整解析，验证顶层 `title`、无 `code`、`state.askId` 与选项均与 handoff 一致。
- 未验证：真实会话里照抄这组参数能否落成卡片；落卡后的绑定、作答与回传。已安装的全局配方副本仍是旧版，暂未同步。

## 2026-11-26 抬头换 🌸、面板模型描述纠正（0.5.1-dev.8，未发布）

- 作者选彩色花。抬头改为 `🌸 解语花 · 知意总览`；`READING_HEAD_RE` 兼容 🌸 / ✿ / 旧两种，并允许 emoji 变体选择符。
- 事实纠正：面板「内容模型」原称包长回复概括，实际总览走 `resolveReadingModelChain`（仅快速档→备用档，显式 `includeContent:false`），已改正；快速模型那格补充未配时的降级路径。
- 测试：定向 58 项全过；全量 927 项 925 过 0 失败 2 既有跳过。兼容用例的 heads 数组扩到四种抬头。
- 未验证：🌸 在聊天引用块里的实际观感（卡片预览与聊天字体不一致）；面板新文案的实际上屏。

## 2026-11-26 单条拍板不再挂①（0.5.1-dev.7，未发布）

- 反馈：作者真机截图，只有一件要定的事也写了①，看着像漏了②。
- 改动：`mergeSingleVeto` 在 `prepareReading` 落库前合并；提示词补「不换行、不加①②③」。
- 定向：`node --check` 通过；三文件 36 项全过（新增 1 项）。全量 927 项 925 过 0 失败 2 既有跳过。
- 新增用例：单条合并、两条保留分条、隔空行也能合、无拍板段一字不动。
- 待作者定：抬头花符号换哪个（已出对比卡，✿ / ❁ / ✾ / ✽ / ❋ / ❀ / 🌸）；换符号需同步 `READING_HEAD_RE`（保留旧 ✿ 识别）。

## 2026-11-26 术语统一为「总览」（0.5.1-dev.6，未发布）

- 口径：产物名统一「总览」，动作词保留「整理」。理由：描述物件与描述动作不能混成一个词，硬统一会让“自动整理回复”变成不自然的说法。
- 改动文件：`ui/panel.html`、`ui/assets/panel.js`、`ui/nav.html`、`ui/permission-panel.html`、`ui/assets/permission-status.js`、`ui/reply-reading.html`、`ui/assets/reply-reading-view.js`、`README.md`。
- 未改动：`index.js` 的诊断日志名（知意整理诊断 / 知意整理版跳过）与历史文档记录。
- 全量 `node --test` 926 项 924 过 0 失败 2 既有跳过。无测试断言依赖旧文案（`tests/app-tool.test.js` 那条只查 `原文保留`）。
- 未验证：重载后侧栏导航、概览格、权限页、弹窗四处文字的实际显示。

## 2026-11-26 抬头换成「✿ 解语花 · 知意总览」（0.5.1-dev.5，未发布）

- 需求：作者觉得「知意整理版」没有品牌字也没有标志，讨论三案后选「花形符号 + 品牌全称」。
- 改动：新增 `READING_CARD_TITLE` 常量，两种模式共用；弹窗标题与页面标题同步；`READING_HEAD_RE` 同时认新抬头与旧两种；`stripSummaryFromPayload` 快速筛选补「知意总览」（旧的只认「速览」「知意整理」，新抬头会被直接跳过）。
- 定向：`node --check` 两个 lib 文件通过；四文件 132 项（130 过 2 既有跳过）。全量 `node --test` 926 项 924 过 0 失败 2 既有跳过。
- 新增两项用例：三种抬头都能被 `hasSummaryBlock` 认出并由 `stripSummaryBlocks` 整块摘净；带新抬头的请求体历史会被 `stripSummaryFromPayload` 洗掉。
- 未验证：✿ 在宿主字体下是否被渲染成彩色；真机标题行观感。设置页仍叫「整理版」，术语未统一（待作者定）。

## 2026-11-26 整理版改成状态总览（0.5.1-dev.4，未发布）

- 方向确认：作者看完预览卡（两种场景）后回「行，就这样吧」。定位从「要点摘录」改为长回复常备总览，与有没有决策无关。
- 改动：首行从局部结论改为全局总览（只回答成了没/能不能用/卡在哪）；有未验内容必须单列一条；末尾强制交代归属（要拍板按圈号列，不需要作者动手就写「你不用动」）。未动判定段、300 字底线、 60% 门槛、SKIP 与子代理过滤。
- 定向：`node --check` 通过；三个相关文件 33 项全过。全量 `node --test` 924 项 922 过 0 失败 2 既有跳过。
- 测试同步：两处「一句话结论」断言换总览措辞（保留「先答提问」「原文依据」原句），新增没验单列、不用动交代断言。
- 未验证：真实模型是否稳定保留「没验」单列与归属行；真机引用块里末句的观感。

## 2026-11-26 拍板多件时逐行分开（0.5.1-dev.3，未发布）

- 反馈：作者问「有时候要我定的事情会有好几条，会分条做可读性处理嘛」。实际 dev.2 的拍板段是三句话挤在一段，多件时仍然糊。
- 改动：`buildReadingPrompt` 拍板段改为：第一行加粗「要你定：」，下面一件事一行、行首依次①②③、每件不超 25 字最多三件；只有一件时写在同一行不分条。列表条数与重点筛选规则不变。
- 定向：`node --check` 通过；三个相关文件 33 项全过（新增 1 项）。全量 `node --test` 924 项 922 过 0 失败 2 既有跳过。
- 新增用例：模拟五条内容经 `formatInlineReading` 后，拍板项不计入 `> - ` 列表、逐行带引用前缀、圈号顺序正确，且多行拍板段能随整块被 `stripSummaryBlocks` 摘净（防回灌污染）。
- 未验证：真实模型是否稳定按圈号分行；真机引用块里拍板段的行间距与视觉分组。

## 2026-11-26 整理版只留重点、拍板单独成段（0.5.1-dev.2，未发布）

- 反馈：作者附真实截图（dev.1 实机卡）指出条目仍多：八条全是改动清单与过程细节；需拍板的项埋在列表里，可读性不够。
- 改动：`buildReadingPrompt` 条数上限 4→3，明确只写会改变读者判断或行动的信息、按重要性取前三、第四件起直接删掉；过程细节（文件/代码段/版本号/测试计数）不列；需作者拍板的事不进列表，另起一段、以加粗「要你定：」开头、一件事一句最多三句；粗体位置改为结论行与拍板行。判定段、300 字底线、 60% 门槛、SKIP 语义未动。
- 定向：`node --check` 通过；`node --test tests/reply-reading.test.js tests/reply-reading-quality.test.js tests/reading-diagnostics.test.js` 32 项全过。全量 `node --test` 923 项 921 过 0 失败 2 既有跳过。
- 测试同步：两处「1 到 4 条」断言换新措辞；新增重点筛选与拍板段断言四项（含「第四件起直接删掉」「以加粗的「要你定：」开头」）。
- 未加代码兜底：条数超限仍只靠提示词，不静默截断（可能吃掉拍板段）；若下轮仍超再补超限丢弃并记诊断。
- 未验证：真实模型是否稳定只给三条且不把过程细节写进来；真机引用块里拍板段与列表的间距观感。

## 2026-11-26 整理版去掉表情、收紧粒度（0.5.1-dev.1，未发布）

- 反馈：作者看过真实整理输出后认定内容仍乱、带表情更乱。核实为 `buildReadingPrompt` 版式要求所致：每条强制一个语义表情、标签加粗、单条无字数上限；门禁只要压到原文 70% 即放行。
- 改动：提示词去掉表情路标、粗体只留结论、结论不超 40 字且只留一个判断、单条不超 30 字且一条一件事、禁止用括号或分号并列多事；压缩门槛 70% → 60%（`lib/reply-reading.js`）。判定段、300 字底线、SKIP 语义、诊断事件名与子代理过滤未动。
- 定向：`node --check lib/reply-reading.js` 通过；`node --test tests/reply-reading.test.js tests/reply-reading-quality.test.js tests/reading-diagnostics.test.js` 32 项全过。
- 全量：`node --test` 923 项，921 过、0 失败、2 既有跳过，与 0.5.0 基线一致。
- 测试同步：表情断言换为无表情与字数断言（含 `doesNotMatch` 防回潮）；70% 边界用例改 60%（601 拒 / 600 留）；`reply-reading-quality` 顶部注明夹具沿用旧表情版式、只验透传。
- 未验证：真实模型是否每次照新格式写（提示词约束非硬排版）；收紧门槛后出卡频率会下降，实际接受度待作者实机；宿主引用块渲染观感未逐屏确认。仅本机开发存档，未推送、未打 tag、未上市场。

## 2026-11-25 发布 0.5.0（随手记翻记录、Ask 到期反馈、关机提醒归属）

- 发布材料：manifest 0.5.0；CHANGELOG 0.5.0 条目；发行说明 `release-notes-v0.5.0.md`（SHA 已回写）；PENDING_CHANGES 清空待发、头部更新为上次发布 0.5.0。
- 隐私门禁：拦下 0.4.1 测试记录里一处本机路径样例，改中性描述后过（单独提交）；包内红线词表 0 命中，邮箱 4 处全在豁免登记行。
- 正式 verify：`node --test` 923 项 921 过 0 失败 2 既有跳过；`node tests/python-tests.mjs` 126 项过 1 既有跳过。release-tests 副本 921 过。
- 本地官方 pack：128 文件；ZIP SHA-256 `86f929f20fd9266cdb27f78ac58140198199b4a241624b10a9ac9379cd866a9b`；entry SHA-256 `9ef40d387ff1f410c8cb9c5a2fe3f7ad47ffcab51c1a9df9533830a44aab0c36`。bind-commit 绑定提交 `1c2d3a1`。
- 独立审包（hana-artisan，independent=true）：pass；自解 ZIP 与 unpacked/stage 三树 128 文件逐哈希 0 差异；配方三件套与 HEAD 逐字节一致、相对 v0.4.1 仅 Ask 到期反馈（授权 2026-11-12、2026-11-25 复核）；非阻断残留与登记一致。
- CI：moononnn/Hanakao-jieyuhua-zhiyi run 45539200559（commit 1c2d3a1）全绿。Release v0.5.0 附 ZIP+entry；回下载实算双指纹与包一致。
- 市场：复用 PR #174（head 分支 register/jiegehua-zhiyi-v0.2.1），approvals.json 登记 v0.5.0 + 新 sha + 当前 README；head `2b038e3` 的 validate-pr（run 45539744299 / job 138955066160）success，evidence -MarketPr 复核 pass。**PR 未合并、未上架，待市场审核。**
- 未验证：安装/升级实机流程、收起过渡与窄屏观感、几百条滚动性能、Ask 十分钟服务端到期本轮未重跑（依赖作者先前实机）。

## 2026-11-25 关机提醒恢复整行长条（0.4.1-dev.11，未发布）

- 作者看 dev.10 实机（右列半宽、左下留白）后拍板：改回整行长条，反正点了关机才出现。`.shutdown-warning` `grid-column: 2 → 1 / -1`；默认隐藏与仅 armed 展开不变。
- 断言更新：须 `grid-column: 1 / -1` + `display: none` + armed 相邻兄弟展开；不得 hover/focus。用例改名「点了关机才整行展开」。`tests/suggest-panel-ui.test.js` 11/11。全量 923 项 921 过 0 失败 2 既有跳过。
- 未验证：作者实机整行长条展开观感。仅本机开发存档，未推送、未打 tag、未上市场。

## 2026-11-25 关机提醒改「点了才展开」（0.4.1-dev.10，未发布）

- 反馈：dev.9 悬停即展开，作者实机嫌「太跳」。改为仅 `[data-armed="1"]`（点了关机开启）才展开警告；再点取消即收。撤掉 hover/focus 选择器与四事件重量监听；armed 变化的高度回落复用 refreshShutdownState 里的 `setPanelHeight(measureToolsPageHeight())`。
- 断言更新：须 armed 相邻兄弟展开；不得 hover/focus 展开；不得 mouseenter/mouseleave/focus/blur 监听；HTML 仍含浓缩 hint。`tests/suggest-panel-ui.test.js` 11/11。全量 923 项 921 过 0 失败 2 既有跳过。
- 未验证：作者实机点关机后警告展开/取消收起的观感与高度回落。仅本机开发存档，未推送、未打 tag、未上市场。

## 2026-11-25 关机保存提醒归属修复（0.4.1-dev.9，未发布）

- 问题：`.shutdown-warning` 原 `grid-column:1/-1` 整行，压在最后一行（随手记＋关机）底下，归属糊。讨论三方案后作者选 3：平时收、交互才展开。
- 实现：警告改 `grid-column:2`（右列、关机正下方）+ 默认 `display:none`；`#toggle-shutdown:hover / :focus-visible / [data-armed="1"]` 的相邻兄弟选择器展开。关机 hint 浓缩「Hana 干完才关 · 先存好别的」顶提前量；警告 strong 改「关机前请先存好别的：」。关机按钮加 mouseenter/mouseleave/focus/blur → `setPanelHeight(measureToolsPageHeight())`（仅 tools 页 grid 子视图），展开不裁。
- 新增用例「关机保存提醒只属关机」：CSS 不得整行、须右列+默认隐藏+悬停/armed 展开；HTML 含浓缩 hint；JS 含四事件重量。`tests/suggest-panel-ui.test.js` + `quick-notes-ui.test.js` 32/32。全量 923 项 921 过 0 失败 2 既有跳过。
- 未验证：作者实机悬停/聚焦关机时警告展开观感、展开后面板高度回落是否顺滑、暗色下警告对比度。仅本机开发存档，未推送、未打 tag、未上市场。

## 2026-11-25 点分组标记自动收起新建区（0.4.1-dev.8，未发布）

- 需求：作者——点分组标签意味着想看已记录的东西，应直接进入输入框缩小态。chip 点击除 setGroup 外主动 `setCollapsed(true)`。
- 坑与修：筛选重建列表会把 scrollTop 夹回 0，补一个 `top<=1` 滚动事件，被「滚回顶展开」误判成用户回顶、刚收起又弹回。加 `holdExpandUntil = Date.now()+400` 保护期，展开分支加 `Date.now() > holdExpandUntil` 条件；保护期只影响这次程序性夹顶，之后真滚回顶照常展开。
- 沙盘 `?group=1&notrans=1`：点「茶话会」→ before10/after4/dropdown茶话会/pressed true/**collapsed true**；再点取消 → after10/dropdown空/collapsed true。截图可见「＋ 记一笔」条 + 高列表。
- 测试：dev.5 那条展开断言同步为含保护期的新判断；新增 chip 收起与保护期断言。`tests/quick-notes-ui.test.js` 21/21。全量 `node --test tests/*.test.js` 922 项 920 过 0 失败 2 既有跳过。
- 未验证：作者实机手点 chip 的收起观感、筛选后列表不可滚时靠「＋ 记一笔」展开的路径。仅本机开发存档，未推送、未打 tag、未上市场。

## 2026-11-25 列表分组标记可点筛选（0.4.1-dev.7，未发布）

- 需求：作者截图批注——列表里的分组标记（茶话会/知意 等 chip）只有样子、不能点。改为按钮：点一下只看该组、再点取消，与「全部分组」下拉同步。
- 实现：`buildListItem` 分组 chip 改 `button(..., "notes-chip notes-chip-group")`，点击 `setGroup(state.group===item.group ? "" : item.group)`，带 `aria-pressed` 与 title。CSS 新增 `.notes-chip-group`（font:inherit/cursor:pointer）、:hover、`[aria-pressed="true"]` 实心选中态；`quick-notes.css` 与 HTML 内联两份逐字相同（同步测试盯）。
- 顺带修：`paintGroupFilter` 原本「分组集合不变就早退」，选中值不同步，chip 筛选时下拉不跳；改为选项按需重建、选中值每次 render 都跟。
- 沙盘 `?group=1&notrans=1`：点「茶话会」chip → before10/after4/dropdown茶话会/pressed true；再点 → after10/dropdown空。
- 新增用例「列表分组标记可点」：源码含 chip 按钮与 setGroup 切换、aria-pressed；CSS 含 cursor:pointer 与选中态。全量 `node --test tests/*.test.js` 922 项 920 过 0 失败 2 既有跳过。
- 未验证：作者实机重载后手点 chip 的观感与暗色下选中态对比度。仅本机开发存档，未推送、未打 tag、未上市场。

## 2026-11-25 「记一笔」展开后可再收起（0.4.1-dev.6，未发布）

- 需求：作者验收 dev.5（下滚收起并保持）后提——点「＋ 记一笔」变回大输入框后，再往下滚也应能收回去。旧代码 newbar 点击 `armed=false` 把收起武装关了，展开后下滚不回收。
- 修法：newbar 点击改 `armed=true`；展开只把列表帽子 282→140、scrollTop 向下夹（dir<0），不会刚展开就误收。新增回归断言：源码不得保留 `armed=false; setCollapsed(false); input.focus();` 旧块。
- 沙盘：`preview/notes-smoke` 起 http.server，导入真实 quick-notes.js，`requestAnimationFrame` 换定时器以跑无头虚拟时间。`?newbar=1&notrans=1` 四态：expanded(collapsed:false,edH142) → collapsed(true,edH0,newbar34,list247) → after-newbar(false,edH142) → re-collapsed(true,edH0,list247)。点记一笔展开后再下滚确实重新收起。
- 全量：`node --test tests/*.test.js` 921 项，919 通过 / 0 失败 / 2 既有跳过；`node --check ui/assets/quick-notes.js` 通过。
- 未验证：作者实机重载后手滚复验「展开→下滚→再收起」手感。仅本机开发存档，未推送、未打 tag、未上市场。

## 2026-11-25 随手记收起「弹回」修复（0.4.1-dev.5，未发布）

- 现象：dev.4 在作者实机「往下滚输入框不收」。先排除缓存：HTML 侧探针报 `inline:true / viewMax:360px`，JS 侧探针报 `viewH:360 / listH:108 / edH:142`，证明 HTML 与 quick-notes.js 都是新文档、几何正确；早先动图里的超高卡片是重载前赖着的旧 iframe。
- 定位：滚动轨迹探针（30 次采样带方向）看到 `top45→100` 期间 `is-collapsed` 持续为 true，但一旦 `dir` 翻负（哪怕 -3px）立刻弹回展开；收起瞬间几何探针量到输入框真实在缩（edH 142→116、opacity 1→0.64、newbar 0→6）。结论：收起生效，是「见 dir<0 就展开」被布局补出的向上抖动骗到，反复弹回。
- 修法：`onListScroll` 展开分支由 `collapsed && (dir < 0 || top <= 1)` 改为 `collapsed && top <= 1`，只认真正滚回顶；注释同步。新增回归断言：源码须含 `else if (collapsed && top <= 1)`、不得含 `collapsed && (dir < 0`。
- 全量：`node --test tests/*.test.js` 921 项，919 通过 / 0 失败 / 2 既有跳过。`node --check` index.js / quick-notes.js / quick-notes-routes.js 通过。
- 探针纪律：本轮四颗探针（html-diag / notes-diag / scroll-diag / collapse-diag）只往 `sdk.logger.info` 写一行，不落库不改状态；定位后已全部拆除（前端 show() 探针、HTML 内联探针、后端 `_diag` 路由与 GET 日志），源码回到无探针状态。
- 未验证：作者重载后肉眼复验「下滚收起并保持、滚回顶展开」的观感；窄屏与几百条滚动性能仍沿用 dev.4 的未验状态。仅本机开发存档，未推送、未打 tag、未上市场。

## 2026-11-24 随手记列表让位与翻页（0.4.1-dev.4，未发布）

- 全量：`node --test` 920 项，918 通过 / 0 失败 / 2 既有跳过（跳过项为原有基线）。新增 `tests/quick-notes-ui.test.js` 四项：分组筛选只认当前分组、选项来自已有笔记；分页一次 10 条、快到底才续、没有更多时不再加；换页签/搜字/换组都回第一页；重新读取后回第一页且空分组被放掉；滚轮收起相关源码断言（有 `is-collapsed`、`COLLAPSE_AFTER`、`collapseFocus`，且收起不进草稿/存储）。
- 真实视图沙盘：本机起 `python -m http.server`（根 = `.hanako`），把真实 `ui/assets/quick-notes.js` 导入一个只含真页面结构的 HTML，假宿主 API 回 25 条；`requestAnimationFrame` 换成定时器以便无头虚拟时间跑。结果：首页 10 条、末尾「还有 15 条」、往下滚后 `is-collapsed` 为真、滚到底自动续到 20 条、回顶部恢复展开、切「茶话会」后 7 条。浏览器控制台未见异常，临时沙盘目录已删。
- 几何复核（真版截图）：9 条数据下展开时新建区 142px、列表 108px；收起后新建区 0、「＋ 记一笔」34px、列表 216px。第一版漏了 `.notes-view.is-collapsed .notes-editor` 这条规则（只放出了新条、没把上面那片收掉），已补上并复测。
- 缓存绕行验证：真实页面（内联样式）跑无头：p1 展开 view=360/ed=142/list=108/grid=141.98；p2 收起后 ed=0/list=216/grid=0px，列表仍能滚（scrollTop 已到 415/631）；p3 回顶恢复展开；控制台无错。
- 已知宿主问题：作者实机重载后出现「HTML/JS 已更新、样式表仍旧」（卡片高度远超 360、列表无帽子、面板滑不动）。换外部文件名无效，最终改为内联进 HTML；若仍复现，则说明宿主连 HTML 一起缓存或另有资源版本口径，需另查。
- 未验证：真机输入面板里面板高度的回落时机与动画观感；窄屏（320px）工具条换行后的样子；几百条真实条目时的滚动表现；系统减弱动态效果下的实际表现（已写 `prefers-reduced-motion` 关闭过渡，未实机看）。

## 2026-11-23 整理表达的证据与执行者边界（0.4.1-dev.1）

- 作者阅读 `ayghri/i-have-adhd` 的分析后确认本机优化：先答对应判断/结果，已完成、失败和未验分清；未知或候选原因不改写成确定因果，不硬凑根因或修法；部分成功保留数量和限定范围；保留原文执行者与授权条件，原文交给助手的排查不推给作者，不凭空定行动人；没有未结事项不硬派任务，不猜时间、不追加支线。
- 只改 `buildReadingPrompt` 的表达要求；逐段比较 HEAD，判定段与函数以外代码逐字相同。SKIP、300 字/70%门槛、模型链及调用次数、主会话隔离、后台诊断和既定 Markdown 版式均未改。未安装外部 Skill、未改伙伴人格/提示词、未加全局注入或原回复重写钩子。
- 新增 `tests/reply-reading-quality.test.js` 六项轻量回归：代码已改但渲染/回滚未验及两个面板的范围；15 项中12通过3失败且根因未知、助手查日志，另2项并发未验；3.2.0→3.4.1不可逆迁移须先授权、完整备份、测试目录演练回滚并确认可用，异常只恢复备份不删数据重装；短进度零SDK访问；长材料SKIP；实际模型请求中的新旧提示契约。样例是去标识材料，预置输出是模拟文本，不是真实模型生成或质量评分。
- 长样例经过真实 `sourceFromAgentEnd`→`prepareReading`→`formatInlineReading`→`stripSummaryBlocks`，确认给定输出原样通过、Markdown与重要词句未损坏、清理无残留。此类测试不能证明真实模型不会编造；未运行真实模型A/B或付费judge，也未把预置输出当新旧效果比较结果。
- 实测 `node --check lib/reply-reading.js`、新测试文件语法检查通过；运行 `reply-reading`、`reply-reading-quality`、`reading-diagnostics`、`app-tool`、`fast-model` 五文件：121项，119通过、0失败、2项既有跳过。只做相关验证，未跑全量、真实付费模型或宿主视觉验收。
- 版本递增到本机开发号0.4.1-dev.1，无package.json镜像；正式0.4.1的提交、tag、Release与市场PR未改。既有实验和图标文件未触碰，PENDING_CHANGES混有实验条目，本轮不整体提交该文件。保存后通过平台正式入口重载，实际生成效果后续观察。

## 2026-11-22 发布 0.4.1（整理版先给结论、子代理不再附整理）

- 发布材料：`manifest.json` 0.4.1；`CHANGELOG.md` 新增 0.4.1 条目；`PENDING_CHANGES.md` 清空待发并把头部更新为上次发布 0.4.1；发行说明 `release-notes-v0.4.1.md`。另修一处会被隐私红线拦下的测试夹具：`tests/reply-reading.test.js` 里两条子代理路径样例从带用户目录的绝对路径改成中性 home 路径样例，断言语义不变。
- 发布边界：工作树有七项长期未提交的本地改动（`PENDING_CHANGES.md`、`PUBLISHING.md`、`recipes/zhiyi-ask/SKILL.md`、`recipes/zhiyi-ask/assets/ask.card.html`、`skills/zhiyi-ask-handoff/SKILL.md`、`tests/card-template.test.js`、`ui/assets/input-icon-pink.png`），本轮未获合并或改写授权。按 0.4.0 的做法先用 `git stash` 暂存（`hold-7-local-files-for-release-0.4.1`），发布完成后按发布前记录的 SHA-256 逐一恢复并核对；包内配方三文件与 HEAD、v0.4.0 tag 逐字节一致，实验改动没进包。
- 正式入口 preflight 通过，只有既有的「README 没提到的 capability」提醒，无阻断。
- 正式入口 verify：`node --test` 892 项，890 通过 / 0 失败 / 2 既有跳过；`node tests/python-tests.mjs` 126 项，125 通过 / 1 既有跳过。
- 本地官方 pack：127 个文件，ZIP 3,032,454 字节，SHA-256 `c5e948f809c2321904629ed89990f0cb67323c18eb0896e5209778afc5f08a22`；entry 202,345 字节，SHA-256 `20848be6c8b4a880880e361c3ef5bd69dd0b0ccb7b46044de92072f30dc1f8af`。
- release-tests：在最终包运行文件上跑一遍，890 项通过。
- 独立审包：pass（independent）。实算双指纹与四口记录一致；自行解包 127 文件与 unpacked/stage/audit 清单 0 差异；配方三文件与 HEAD、v0.4.0 逐字节相同；私有名字、本机路径、非授权邮箱、密钥扫描 0 命中；读码判断新版式经引用包装后仍能被 `stripSummaryBlocks` 整块清除，诊断只写白名单整数，子代理识别不误伤主会话。非阻断项：`python/test_*.py` 6 个与 `/input-zoom` 特权残留随包（均为本版之前已登记）、README 对 `attachments/*.png` 的死链（0.3.2 起）、`ui/reply-reading.html` 为不可达孤儿页。
- 未验证：真实模型是否每次都照新版式写（提示词约束非硬排版）；宿主里 `> - ` 列表的实际渲染观感；真实宿主中的安装与升级流程。

## 2026-11-22 整理版阅读层级

- 作者看过真实密集整理样例后，确认粗体结论、空行短条、语义表情和重点加粗方案。开发号 `0.4.0-dev.2`；仅改 `buildReadingPrompt` 的生成表达段，第一段判定、300 字/70%/SKIP、诊断和子代理过滤不变。
- 要求首行一句粗体结论准确交代状态；随后按实际信息写 1–4 条 Markdown 无序列表（以 `- ` 起行），各条分类表情、短标签和必要关键词强调，不强凑栏目，不把未验证说成完成。重要数字、版本、链接、条件、验证范围和原有语气保留；不影响判断/操作的像素、透明度等细节可留在原文。
- 新增三项回归：实际发给模拟模型的 prompt 包含新旧约束；真实 `prepareReading` 管道原样保留粗体/表情/列表、待验状态、无需重启及窗口范围；引用包装逐行保留 Markdown 和来源注记，并经 `stripSummaryBlocks` 完整还原原正文。测试只验证指令与透传，不冒称真实模型已遵守。
- 定向运行 `reply-reading`、`reading-diagnostics`、`app-tool`、`fast-model` 四文件，115 项中 113 通过、0 失败、2 项既有跳过；相关语法检查通过。未调用真实付费模型，真实生成与宿主观感待后续观察；旧消息不自动重写。
- 既有实验与 `ui/assets/input-icon-pink.png` 改动未触碰或纳入提交。正式入口重载，仅本机生效，不发布。

## 2026-11-20 后台整理诊断与主会话隔离

- 作者授权仅后台诊断，不展示前端、不存正文；整理只对用户可见主会话工作，子代理完全排除。本机开发号 `0.4.0-dev.1`，基于已冻结正式候选 `37b4c7b`，不变更已发布包或其证据。
- 新增固定白名单事件聚合：只写 `{schema:1,counts:{固定事件名:整数}}`，默认每 30 秒攒批、无事件不调度、不逐条 RPC、不新增模型或存储写入。写日志的同步抛错/异步拒绝均不影响业务、不自动重试。诊断可区别模型调用与返回、短内容、SKIP、非法输出、压缩不足、重复、关闭、无轮次、轮次覆盖、空正文/超长与成功附加；不记正文、提问、模型文本、会话身份或自由错误。
- 钩子复用 `isSubagentSessionTarget` 的路径/kind/provenance 判定；流程入口另作防御，含 Windows/POSIX 对象路径和原始字符串路径。子代理在读取正文、配置与模型之前返回，不记整理诊断。保持原 300 字/70%/SKIP 与用户窗口正常整理规则。
- 入口集成以同一启用配置验证：正常主会话确实调用一次模拟模型并附上整理；三种子代理标记分别先走 before-start 再走 post-assistant，均零模型、零额外存储读取、零诊断。用 Node mock timers 跨过真实 30 秒间隔，无生产环境变量测试开关。聚合隐私白名单、坏日志不影响业务、空正文不误报超长及原始字符串子代理路径均有回归。
- 语法检查与 `reading-diagnostics`、`reply-reading`、`app-tool`、`fast-model` 相关测试通过：112 项中 110 通过、2 项既有跳过、0 失败。测试为假宿主/假模型，不访问真实付费模型或发送真实消息；日志诊断从重载后的新轮次开始积累。实际历史缺失原因仍不能由模拟测试反推，后续按后台计数与宿主既有钩子拒绝日志核实。
- 实机回读发现宿主文本日志不保存 logger 第二参数，已将同一白名单整数快照 JSON 同时写进日志正文；集成测试断言正文 JSON 与计数对象完全一致，防止仅有标题的假诊断。静态启动标记与事件聚合分开，不冒称启动标记证明真实整理已执行。
- 不修改前端、权限、实验配方、自动开关或发布内容；五个受保护实验文件保持原 hash。正式入口重载，仅本机生效，不发布。

## 2026-11-20 发布 0.4.0（随手记、自动整理回复）

- 发布材料：`manifest.json` 0.4.0、`description` 补上随手记与自动整理回复；README 新增「随手记」一节，把「太长不看」改写为「自动整理回复」，并修正速览归档、整理数据去向等过时描述；`CHANGELOG.md` 新增 0.4.0 条目；发行说明 `release-notes-v0.4.0.md`。
- 发布边界：工作树有六个长期未提交的实验文件（`PENDING_CHANGES.md`、`PUBLISHING.md`、`recipes/zhiyi-ask/SKILL.md`、`recipes/zhiyi-ask/assets/ask.card.html`、`skills/zhiyi-ask-handoff/SKILL.md`、`tests/card-template.test.js`），本轮未获合并或改写授权。按「优先干净发布副本按已批准源码组包」，发布前用 `git stash` 暂存这六个文件（`hold-6-experiment-files-for-release-0.4.0`），发布完成后恢复并核对 SHA-256 一致；另有一份内容副本在本机工作台外的备份目录。包内 `recipes/` 与 `skills/` 与 tag v0.3.3 对象级相同。
- 正式入口 preflight 通过，只有既有的「README 没提到的 capability」提醒，无阻断。
- 正式入口 verify：`node --test` 876 项，874 通过 / 0 失败 / 2 既有跳过；`node tests/python-tests.mjs` 126 项，125 通过 / 1 既有跳过。
- 本地官方 pack：126 个文件，解压 4,707,920 字节；ZIP 3,026,893 字节，SHA-256 `6397506491c8c5538f6f4baa9315c1bf0ab9e44482ab7c031fd1d2fa94abc53c`；entry 202,345 字节，SHA-256 `ebcdb20c3c6f51a3825fa287c087e27696bf8d0ded7d01a5f5a0e05276699026`。
- release-tests：在最终包运行文件上跑一遍，874 项全过。
- 未验证：真实宿主里随手记的实际发送与系统剪贴板（Ctrl+C 由使用者按下）、真实模型对「值不值得整理」的语义判断、安装与升级流程；截图沿用仓库旧图，本版新界面未出实机截图。

## 2026-11-20 自动整理收益判定收紧

- 授权：作者针对短进度被再整理的截图，确认默认跳过、末段已完整则不复述、重要信息分散且明显省阅读时才展示。实现限定 `lib/reply-reading.js`，开发号 `0.3.3-dev.9`；不修改开关、原文、配方或随手记。
- 单次模型提示词先判断并默认 SKIP，明确自足末段、进度播报和近义改写等排除条件。调用前只计助手可见正文、排除提问和空白，不足 300 字直接跳过，零模型/存储调用。生成后超过原文 70% 或与任一已有段落去空白后完全相同则丢弃；模型 SKIP 沿用原解析行为。
- 先在注册后的 `agent/before-start` → `messages/post-assistant` 集成测试中复现短进度错误调用模型 1 次（期望 0），修正后五场景通过：短进度、长源 SKIP、重复末段、缩短不足、保留原文且附加有效浓缩。
- `node --check lib/reply-reading.js` 通过；定向运行 `reply-reading`、`fast-model`、`app-tool` 三文件，共 99 项，97 通过、0 失败、2 项原有跳过。覆盖 299/300 字和 70% 边界、空白/提问不凑字数、同轮/新轮隔离、数据数字与验证条件保留，原模型链与相邻钩子行为继续通过。
- 所有模型、宿主和存储均为内存假实现，未调用真实付费模型或发送真实会话消息。语义跳过由提示词约束，真实模型是否正确判断仍待实机观察；测试不证明真实改写保真。通过正式入口重载，不发布。

## 2026-11-19 随手记全选与已处理命名

- 作者明确确认「全选」只选正文、按 Ctrl+C 自行复制，并统一「标记已处理」「已处理」「移回待处理」命名。本轮增加正文 Selection / 编辑框选区，更新前后端提示；不改存储字段、发送确认及版本冲突规则。开发号 `0.3.3-dev.8`。
- 视图语法检查通过。定向运行 `quick-notes`、`quick-notes-ui`、`suggest-panel-ui`、`dark-theme` 四个测试文件，51 项通过、0 失败。
- 显式 Headless Edge 假宿主浏览器 18 组检查通过：320/420/760px 和深浅模式下全选 Range 精确等于正文且锚点均在正文；编辑态选区覆盖当前草稿完整换行和空格并保持焦点；选择操作不更改笔记/草稿数据、不调用受限剪贴板、不发送消息。新增标记已处理、移回待处理、列表页签和自动处理回归；原主题、报高、长文及异步保存保护继续通过。
- 主操作三按钮在窄屏无横向溢出，阅读和编辑页尾完整显示。浏览器仅验证选区，未操作系统剪贴板或真实会话，Ctrl+C 的真实宿主体验待作者确认。实验配方与交接规则不动；正式入口重载，不发布。

## 2026-11-19 取消复制替代流程并撤下按钮

- 作者明确表示复制需要额外步骤就不做，已取消选择卡待决事项，不实施另开卡片或原地手动复制。只撤下详情复制按钮及对应提示，保留发送、收好与编辑。开发号 `0.3.3-dev.7`。
- 随手记视图模块语法检查通过；`quick-notes-ui` 13 项通过。显式 Headless Edge 浏览器 16 组检查通过，假剪贴板现在与实际 input-panel 一样直接拒绝请求，并断言整个界面流程调用次数为零；主要操作只有发送和收好。其余共用主题、紧凑高度与编辑回归不变。
- 原复制选择卡不再需要作答。撤下按钮经正式管理入口重载，不将撤下误称为实现一键复制；无发布。

## 2026-11-19 输入框面板统一暖奶油色板

- 作者要求整块输入框知意面板与已选的随手记 B 暖奶油统一。仅改 `suggest-panel.css` 共用深浅变量和随手记变量别名，设置页、配方和业务流程不动；保留内容收高。开发号 `0.3.3-dev.6`。
- 定向运行 `dark-theme`、`suggest-panel-ui`、`polish-panel`、`quick-notes-ui` 四个测试文件，34 项通过。包含实际宿主剪贴板拒绝错误的回归：返回失败、保留记录、不误报复制成功。
- 显式 Headless Edge 假宿主检查 16 组通过。新增实际小工具入口 DOM、推荐结果、理顺和排队输入、朗读纸面与主按钮的共用色板断言；等待 CSS 过渡完成后核对 320/420/760px、深浅两模式的最终颜色。原有编辑、草稿、原文换行和报高回归保持。
- 复制已确认被真实宿主 input-panel 槽位策略拒绝；并非缺少 `app/ui.clipboard-write`。SDK 注释支持卡片 iframe 的剪贴板通道，但本轮未实测卡片复制，不能据此承诺其他槽位可用。等待作者确定交互方案，复制问题尚未修复。
- 通过平台入口重载本次共用配色；实际面板最终观感待作者确认，无发布。

## 2026-11-19 随手记按预览落地 B 暖奶油

- 作者在 Ask 卡选择「B 暖奶油，去掉灰绿底」，已由 `resolve_card` 核验有效。按预览的两项背景色修改浅色，边线同步为暖米色；不改布局、紧凑高度、深色模式和业务逻辑。开发号 `0.3.3-dev.5`。
- 4 项 `dark-theme` 测试通过；显式运行 `tests/helpers/quick-notes-browser.mjs` 的 16 组假宿主浏览器检查通过，实测浅色背景与预览色值一致，深色与高度回归保持。通过平台入口重载当前 App；真实宿主最终观感待作者确认，无发布。

## 2026-11-19 随手记浅色亮度折中

- 作者反馈上一版过暗，仅上调浅色纸面与外底两项变量；保持紧凑高度、布局与深色配色不变。开发号 `0.3.3-dev.4`。
- `node --test tests/dark-theme.test.js`：4 项通过。`node tests/helpers/quick-notes-browser.mjs`：16 组假宿主检查通过，深浅与高度回归无变化。实际 Hana 色彩观感待作者确认；完成后走平台入口重载，无发布。

## 2026-11-19 随手记降低亮度与内容收高

- 根据作者实际面板截图，浅色纸面从近白调整为暖灰米色，外底为灰绿。去除固定 470px 高度，随内容收高并限制长正文/列表高度，整区不超过 360px；随手记的宿主报高不再沿用其他小工具的 300px 下限，其他页面不变。开发号 `0.3.3-dev.3`。
- `node --check ui/assets/suggest-panel.js` 通过。定向运行 `quick-notes-ui`、`suggest-panel-ui`、`suggest-panel`、`dark-theme` 四个测试文件，36 项通过、0 失败。
- `node tests/helpers/quick-notes-browser.mjs`：16 组检查通过。使用实际 `measureToolsPageHeight` 函数，并将假宿主 iframe 调整为其报高，再检查整页无纵向滚动、阅读与编辑页尾及按钮完整可见。320/420/760px、浅深两模式均通过；宽屏单行记录高度低于 280px，双行夹具约 302px（320px 窄屏换行后约 343px），长正文仅内部滚动。保留草稿、复制、发送与跨会话异步保存回归。
- 上述是独立 Headless Edge 假宿主验证，真实 Hana 面板最终观感及宿主外层裁切仍需本人确认。通过平台入口重载当前知意；不发布，不改实验配方及交接规则。

## 2026-11-19 随手记 A 版与宿主深浅适配

- 依据作者选择 A 版纸白苔绿及跟随 Hana 深浅主题的要求，修改随手记视图与局部色板；复用现有 `theme-follow.js` / `theme-report.js`，未新增主题订阅或改其他页面。开发号 `0.3.3-dev.2`，不发布。
- `node --check ui/assets/quick-notes.js` 通过。定向运行 `quick-notes`、`quick-notes-ui`、`suggest-panel-ui`、`suggest-panel`、`send`、`dark-theme` 六个测试文件，64 项通过、0 失败。
- `node tests/helpers/quick-notes-browser.mjs`：15 组假宿主 Headless Edge 检查通过。加载实际样式/视图模块与主题脚本，验证 320/420/760px 无横向溢出、`hana.theme.changed` 消息实时切换色板、暗色编辑控件无白底、默认阅读/编辑/取消、原文换行复制、保存失败保留草稿、关开面板恢复编辑稿、同会话通知不退出编辑、旧会话保存回包不关闭新会话编辑器、长正文不推走操作栏、宿主接收后收好。
- 浏览器检查使用独立临时配置、假会话/假剪贴板/内存笔记，不读写实际笔记或真实对话。实际 Hana 中切换主题、真实发送与系统剪贴板未操作，不将假宿主测试称为真实宿主验收。
- 原实验配方、交接规则、实验测试及发布契约保持原样。完成后通过平台入口重载当前 App。

## 2026-11-19 随手记接入本机

- 依据作者本轮「保留实验接入随手记」选择，只接入独立分支随手记代码，不改实验配方/技能/测试及发布规则，不上传发布。
- 独立分支已有验证：随手记/面板/发送 60 通过；App 接线 69 通过、2 原有跳过；Headless Edge 假宿主验证复制保留原文、精确会话发送、接收后收好、编辑稿/草稿隔离，以及 320/420/760px 布局。
- 本机接入后重跑上述六个相关测试文件：131 项，129 通过、2 原有跳过、0 失败；五个 JS 模块语法检查通过，十个功能文件与独立分支内容一致（忽略行尾差异）。
- 已经平台正式 `extension_manager reload` 从当前磁盘代码重载，后续 inspect 为 host=on / agent=on。原实验配方、技能、测试与发布规则五个文件哈希保持不变；待发账本保留原条目并追加本次授权。
- 未亲自确认真实快捷面板中新入口上屏；请关闭旧面板并重新打开查看「小工具 → 随手记」。真实对话发送和系统剪贴板尚未实机操作，不由自动化测试代替。

## 2026-11-18 整理版回到正文末尾

- 定向：`node --test tests/reply-reading.test.js tests/length-summary.test.js tests/summary-payload.test.js tests/app-tool.test.js`，111 通过 / 2 跳过 / 0 失败。覆盖同轮只附一份、原文保留、已关闭不调用模型、下一轮抢先开始时不附旧稿，以及整理块不进入后续模型上下文。真实出卡改为文本显示，实机对话未触发验证。

## 2026-11-18 自动整理回复开关

- 定向：`node --test tests/reply-reading.test.js tests/length-summary.test.js tests/summary-payload.test.js tests/app-tool.test.js`，111 通过 / 2 跳过 / 0 失败。覆盖默认关闭、明确开启才生效、短而分散结果不受字数拦截、简单问候跳过，以及设置页撤掉字数控件。整理质量和实际出卡仍待实机验证。

## 2026-11-18 知意整理版

- 定向：`node --test tests/reply-reading.test.js tests/length-summary.test.js tests/summary-payload.test.js tests/activity-ledger.test.js tests/app-tool.test.js`，132 通过 / 2 跳过 / 0 失败。覆盖单条与同轮多段、原文不被编辑稿覆盖、跳过子代理窗口和中断、轮间隔离、同轮只投一份、新轮开跑时取消旧投递，以及旧速览清洗。
- App 已用管理入口重载；聊天页和 Code 页真实上屏、真实模型的事实与语气保真、跨独立回合的同任务归并尚未验证。

## 2026-11-07 发布 0.3.3（下线输入框图片放大、关机判定收紧、令牌进面板）

- 全量：`node --test` 827 项 825 通过 / 0 失败 / 2 跳过（跳过项为原有）；`node tests/python-tests.mjs` 126 项 125 通过 / 1 跳过。
- 副本：release-tests 在最终包上 825 项全过，绑 ZIP `b338fac9…2c6c` / entry `590016b8…950b`。
- 官方包：118 个文件（解压 4,646,146 字节，ZIP 3,004,156 字节），sdk 只剩真实 import 的 5 个；绑定提交 `7585662`，src 重建树与提交重建树指纹均为 `0fb7ec7c…`。
- 审包：独立伙伴 pass，无阻断。实算导入闭包 50 个文件，sdk 部分恰好是那 5 个；相对 import 缺失 0，ui/*.html 的 assets 引用全在，隐私扫描（含图片原始字节）零命中，配方与 v0.3.2 逐 blob 相同。非阻断遗留：`/input-zoom` 后端链路仍在、README 死链、`python/test_*.py` 随包。
- 线上：CI run 42386828179（提交 `7585662`）success；tag `v0.3.3`；Release 双附件回下载指纹一致；市场 PR #174 更新为 v0.3.3（head `4d4c99a`），validate-pr run 42424534553 pass；freeze 完成。
- 打包工具：发布小工坊新增 `package.trackedOnly`（默认关闭），知意打开后包内容与仓库跟踪文件一致；改前包 433 文件、sdk 320 个，改后 118 文件、sdk 5 个。

## 2026-11-04 发布 0.3.1（降级信息上界面、取消用对号）

- 本地：`node --test` 777 项 775 通过 / 0 失败 / 2 跳过；`node tests/python-tests.mjs` 126 项 125 通过 / 1 跳过；`python -c ast.parse` 通过。
- 副本：release-tests 在最终包上 775 项全过，绑定 ZIP `aeed0e70…c36b` / entry `c7cece90…8062`。
- 机械核验：432 文件与暂存目录、解包目录逐文件哈希 0 差异；禁止内容 0；红线 0；邮箱 5（4 处公开反馈出口 + 1 处第三方版权行）；手机号 0；本机路径 0；142 个 js 语法全过；相对 import 0 缺失；配方 3 文件与源码逐字相同。
- 审包：独立伙伴 pass，无阻断；A/B 探针证实旧包取消后仍发 `_a2`（MODEL_EMPTY），新包只发 a1（MODEL_CANCELLED）；脚注状态机 8 组序列均正确。
- 线上：CI run 41758074550（提交 `881204e`）success；tag `v0.3.1`；Release 双附件回下载指纹一致；市场 PR #174 更新为 v0.3.1（提交 `ac3ecc0`），`validate-pr` run 41759693040 pass；freeze 完成。

## 2026-11-04 审包六条落地（0.3.1-dev.1）

- 降级信息到界面：`lib/length-summary.js` 的 `buildSummaryBlock` 收三个参数，换过模型时在速览卡底加 `> _这条是「X」（内容模型）拟的，原本那条没接住。_`；新增 `SUMMARY_NOTE_RE` 让脚注行跟着速览块一起被 `stripSummaryBlocks` 摘掉。`index.js` 的解构补 `model` / `degraded` 并写日志。标题：`summarizeSessionTitle` 返回 `model` / `degraded`，面板与 `python/zhujian_app.py:_apply_rename_result` 都改成组合标注。
- 取消：`lib/fast-model.js` 新增 `activeAttempts` / `cancelledBases` 与 `cancelFastModel(sdk, 基号)`，取消真正发出去的 `${基号}_aN` 并叫停整条链；`length-summary` 与 `session-title` 的超时分支改用它。
- 预算：`invokeFastTextModel` 新增 `budgetMs`，用完抛 `MODEL_BUDGET_EXCEEDED`（带 `triedModels`）；速览传 10s、标题传 25s。
- 自定义档：`resolveFastModelChain` 末尾补 `resolveTaskModel({hostModel:null})`，角色 `custom`。
- 打包：曾把 `python/test_*.py` 加进 `excludeGlobs`，但发布副本测试的支架不补 `python/` 目录，一排除副本里就没有 python 测试，pytest 直接 exit 5、整条 release-tests 卡住，已撤销。包内容与 0.3.0 一致；要真正剥掉得先改发布小工坊的测试支架。

## 2026-11-04 审包后补修（同仍 0.3.1）

审包（独立伙伴，写权限、只读纪律）结论 pass with issues，无阻断，但抓到四处真问题，已修：

- **标题降级标注是死代码。** `index.js` 两处路由（`/suggest-panel/rename`、球内重命名）只返回 `fallback`，不带 `degraded`／`model`；`python/zhujian_app.py` 组装 payload 时也不复制这两个字段。现在两边都透传，`tests/app-tool.test.js` 加了断言（重命名响应必须带 `degraded` 与非空 `model`）。
- **同模型内重试不受取消约束。** `tried` 的 `_a2`／`_a3` 之前不看取消标记；`lib/fast-model.js` 的 `run()` 开头加了 `cancelledBases` 检查，退 `MODEL_CANCELLED`。新增用例：首轮只回思考、结算前标成已放弃，第二次必须发不出去。
- **脚注误吃范围。** `SUMMARY_NOTE_RE` 只认紧跟要点的下一行（`afterBullet`），卡后面用户自己写的 `> _斜体_` 不动。新增用例覆盖这个边界。
- **“发布副本 7 个文件”的真实原因。** 审包实测是行尾规范化（CRLF→LF），不是内测剥离：把 `\r\n` 统一后与 HEAD `6cbfee4` 逐字相等。

已知但未处理：`python/test_*.py` 仍在包内（0.1.46 起的遗留），本次测试了三类敏感项均 0 命中；要剥得先改发布小工坊的测试支架。
- 测试：`tests/fast-model.test.js` 加 3 项（自定义档入链 / 预算到点认输 / 取消用 `_aN` 号）、`tests/length-summary.test.js` 加 1 项（脚注进卡且能整块摘掉）、`tests/suggest-panel-ui.test.js` 那条标题断言改成盯 `degraded`。
- 全量：`node --test` 775 项 773 通过 / 0 失败 / 2 跳过；`node tests/python-tests.mjs` 126 项 125 通过 / 1 跳过；`python -c ast.parse` 通过。
- 已重载 App。未做：真实额度耗尽下的降级仍未实测；速览 12 秒预算与链叠加的实际收益仍是推断；速览卡脚注的真机渲染（引用块里带斜体）没看过。

## 2026-11-04 发布 0.3.0（面板高度实测、快速模型降级链）

- 全量：`node --test` 771 项 769 通过 / 0 失败 / 2 跳过（跳过项为原有）；`node tests/python-tests.mjs` 126 项 125 通过 / 1 跳过；最终发布副本上重跑 769 项全过（`release-tests` 绑双指纹）。
- 官方包：432 条目 / 5,734,764 字节 / SHA-256 `d724f63d…f2b2`；entry `514a0146…65eb`（202,285 字节）；回下载 Release 附件重算双指纹一致。
- 机械核验：包与暂存 432 文件逐文件哈希全等；禁止内容 0（python/test_*.py 6 个为 0.1.46 起的遗留，已记待办）；117 个 js `node --check` 全过；redline 0；手机号/QQ/绝对路径 0；邮箱 5 处（4 处公开反馈出口 + 1 处第三方 MIT 版权行）。
- 独立审包（只读伙伴，主会话先跑完机械项）：pass、无阻断；双指纹以主会话实测与 entry 内嵌值三方一致为准（伙伴只读无 exec）。六条非阻断已记进 `PENDING_CHANGES.md`。
- 配方：`recipes/**` 与 `skills/zhiyi-ask-handoff/**` 相对 v0.2.1 零差异，记「配方无变化」。
- 线上：CI run 41750619409（提交 `9b1ed6f`）success；市场 PR #174 更新为 v0.3.0，`validate-pr` run 41752078360 pass。
- 本地证据：releaseTests / packageReview / ci / download / market 五项 pass，freeze 成功。
- 未做：真实额度耗尽下的降级未实测；界面层未显示降级来源；取消 requestId 对不上号；速览 12 秒预算与链路叠加收益待测；干净环境卸载→重装未验。

## 2026-11-04 快速模型加了降级链（未发布）

- 现象：设置里的「快速模型」一旦不可用（额度用完、被限流、模型下线），速览、会话标题这些活直接失败，不会退到她配的其他模型。
- 根因：`lib/fast-model.js` 只在同一条模型内调参数（关思考 → 脱参数 → 加预算），每一步都明确写着「不换模型」；上层调用方也只传一条。
- 改法：
  - `lib/fast-model.js` 新增 `resolveFastModelChain()`（快速 → 内容模型 `recommendationModel` → 备用 `recommendationFallbackModel`，同 provider/model 去重，解析不到的直接跳过）与 `modelRoleLabel()`；`invokeFastTextModel()` 接受单条或链，链上任意一条出结果就收工，每次尝试的错误记进 `tried`；全链失败抛第一条的错误并附 `triedModels`。
  - 返回值新增 `modelName` / `modelRole` / `degraded` / `tried`。
  - `lib/length-summary.js` 新增 `resolveSummaryChain()`，`requestSummary` 直接收链，`summarizeReply` 返回实际模型与 `degraded`/`degradedFrom`。
  - `lib/session-title.js` 的 `pickTitleModel()` 从「只选一条」改成「排一条链」：快速档 → Ask 判断 → 内容模型 → 速览专用 → 备用模型，都没配才回退到 `resolveAskModel` 自动挑一条。
  - `ui/panel.html` 的快速模型说明补一句「用不了会自动退到内容模型、备用模型」。
  - 测试按钮 `/fast-model/test` 仍然只测选中那条，不走降级链（否则测试永远绿、看不出那条已经坏了）。
- 测试：`tests/fast-model.test.js` 新增 3 项（限流时退到内容模型、全链失败抛第一条且带 `triedModels`、同名去重）；`tests/session-title.test.js` 那两项改成断言链；`fast-model` 12/12、`session-title` 22/22、`length-summary` 全过；全量 771 项 769 通过 / 0 失败 / 2 跳过。
- 已重载 App。
- 未做：没拿真实限额跑过；理顺页的「候选方向」（同样走快速档，但失败本来就静默）没接降级链；降级发生时的界面提示只在返回值里，速览卡和标题上都没显示谁拟的。

## 2026-11-04 理顺页高度也按实测（未发布）

- 现象：理顺页底部空白很明显；出结果再加候选方向时反过来不够高，会滚。
- 量数据：理顺页写死 420（无结果）/ 550（有结果），实测内容要 392 / 522；有结果又出三条候选时要 579。空态多出 28px 白，有候选少 29px。
- 改法：`ui/assets/suggest-panel.js` 把 `scheduleRecommendHeight` 改名 `schedulePanelHeight`，放宽到 `recommend` / `polish` 两页，并分别把实测值记到 `recommendationHeight` / 新增的 `polishMeasuredHeight`；`polishPageHeight()` 有实测先回实测值；切理顺页、理顺出结果、发送后清空、候选方向渲染四处接上；再挂一个 `MutationObserver` 盯 `recommendPage` / `polishPage` / `slugNote`（childList + characterData + hidden），以后加行字不必再手动接线。
- 端到端验证：本地 HTTP 沙盘，真 `suggest-panel.js` 配假宿主，故意把 `/state` 返空、`/polish` 返一段长结果、`/polish/suggest` 返三条候选。上报序列 `[178, 420, 392, 603]`：推荐页空态 178 → 切理顺先按常量 420、随即收到 392 → 点理顺出结果加候选 603。
- 测试：`tests/suggest-panel-ui.test.js` 那条改成同时盯两页与 `polishPageHeight`；全量 768 项 766 通过 / 0 失败 / 2 跳过（既有）。
- 已重载 App。
- 未做：真机上点一次理顺、再切页的手感；出结果后内容真超过宿主 55vh 时仍会滚（宿主上限，未在本轮处理）。

## 2026-11-04 推荐页高度按实测报（未发布）

- 现象：面板（一条常用、还没生成）底部多出一条竖向滚动条。
- 量数据（Edge headless，760 宽，`.panel` 的 `min-height` 清为 0 后取 `getBoundingClientRect().height`）：空态 178、一条常用 216、三条常用 216（三颗短的挤在一行）、四条长推荐 457、三条常用 + 四条推荐 + 编辑态 494。后端 `estimatePanelHeight` 算出来：一条常用 208（少 8，正好一条滚动条）、三条常用 288（多留 80）、四条推荐 460（近）。
- 根因：推荐页高度只靠后端按条数乘出来的估算，内容一变（常用增删、生成推荐、起名结果行、切页）没有重量。
- 改法：`ui/assets/suggest-panel.js` 新增 `measureContentHeight()`（临时摘掉 `.panel` 的 `min-height:100%` 再量，同一次任务里改回）与 `scheduleRecommendHeight()`（30ms 去抖 → 等一拍 → 量 → 与上次差 1px 以上才报）；`setSlugNote`、`renderQuick`（两个分支）、`renderSuggestions`（两个分支）、`load()`、`showPage` 推荐页分支都接上；`lib/suggest-panel.js` 的 `estimatePanelHeight` 基数 110 → 118（初值不再少那 8px）。
- 端到端验证：本地 HTTP 沙盘里用真 `suggest-panel.js` 配假 `hana`（mock `/state` 返回指定条数），量上报序列：q1n0 → `[216]`、q4n4 → `[457]`，每个状态只报一次，没有反复抳动。
- 测试：`tests/suggest-panel-ui.test.js` 新增一项盯测量函数、`min-height` 清除、接线数量与初值基数；`suggest-panel-ui` + `suggest-panel` 20/20 通过。全量待下轮跑。
- 已重载 App。
- 未做：真机上生成一次推荐看高度跳变的手感；宿主窗口很矮（内容超 55vh 被裁）时仍会滚，那是宿主上限，本版没动。

## 2026-11-04 头部撤掉「收起」，让开宿主的叉叉（未发布）

- 背景：Hana 1.5.70-beta 起，输入框面板（inputPanels）右上角自带关闭按钮。宿主实现：`.close` 绝对定位，`top/right: var(--space-4)`（4px）、28×28、`z-index: 1`，压在我们 iframe 上方。
- 改动：`ui/suggest-panel.html` 删 `#close-panel`；`ui/assets/suggest-panel.js` 删 `closeButton` 常量与 dismiss 监听；`ui/assets/suggest-panel.css` 的 `.head-actions` 加 `margin-right: 32px`（只推右侧动作、不动 `.head` 内边距，头部那条分隔线保持通栏）；`index.js` 里两处提到「面板里的收起」的注释改成宿主叉叉，`POST /suggest-panel/dismiss` 路由留下兜底（旧缓存页面还在调）。
- 为什么 32px：叉叉占右侧 4+28=32px，`编辑常用` 原本的右边缘离面板边只有 14px，会被压 18px；让出 32px 后按钮右边缘与叉叉左边缘之间留 18px。
- 排版核对：临时副本注入一颗 28×28 的模拟叉叉，Edge headless 按 760 与 420 两档截图，`编辑常用` 都在叉叉左边、不相交；420 档下品牌名与三页签都没被挤扁。
- 测试：`tests/suggest-panel-ui.test.js` 那条改成断言「头部不再有 close-panel」「前端不再引用」「`.head-actions` 有 margin-right」。`node --test tests/suggest-panel-ui.test.js` 9/9；`tests/suggest-panel.test.js` + `tests/app-tool.test.js` + `tests/dark-theme.test.js` 85 项 83 通过 / 2 跳过；`node --check` 过。
- 已重载 App（`extension_manager` reload）。
- 未做：真机上点一下宿主叉叉确认收起、以及窄到 380px 以下时的样子没验。配方未动。

## 2026-11-02 发布 0.2.1（Hana 更新手记）

- 全量：`node --test` 767 项 765 通过 / 0 失败 / 2 跳过（跳过项为原有）；`node tests/python-tests.mjs` 126 项 125 通过 / 1 跳过；发布小工坊 verify 与最终副本测试以同一组命令复跑通过（副本 765 项）。
- 独立审包（另一位审查者，带执行权限、只读审查、解包只放临时目录）：解包 432 条目，ZIP `26e51004…46b02` 与 entry `f7347a73…60ed8c` 自算一致，5,728,838 字节与 `archive.size` 相符；包与暂存目录 432 个文件逐字节全等（行尾差异 0、内容差异 0）；禁止项除 `python/test_*.py` 6 个（上一版既有遗留）外零命中；隐私词表 0 命中；142 个 js/mjs/cjs `node --check` 全过；配方 3/3 与 `v0.2.0` blob 一致；更新手记路由与五处口吻调用点接线完整。结论可发。
- 审包提出的第三方 MIT 版权邮箱（`sdk/THIRD_PARTY_NOTICES.txt:1395`，clsx@2.1.1，随宿主 SDK 整份目录入包、不在仓库跟踪范围）：按「第三方原始版权署名不删改」判非阻断。本机 `publicCopyrightNotices` 的逐行登记留到下一次打包周期——改配置会改变 `privacySha256`、使已审的包必须重打重审，与本版内容无关。
- 发布证据：CI run 41464312236 在提交 `c0698a6` 上 completed/success；回下载 Release 附件实测 SHA-256 与本地包一致（`26e51004…46b02` / 5,728,838 字节）；市场 PR #174 当前 head `e117e03` 的 validate-pr success（run 41465500947）。
- 流程缺口（待以后修工具）：本地 `pack` 不写 `bundle.sourceCommit`，`evidence -RunIds` 会报「sourceCommit 未未知」。本轮先实算包树哈希（432 文件）与 `bundle.sourceTreeSha256` 相同，确认包内容与提交 `c0698a6` 一致，再向 state 补写 sourceCommit，然后才能登记 CI；未重打包、未改包内任何字节。
- 未做：本版页面与深色态的逐屏实机验收、模型真实语气复验、干净环境的卸载 → 重装。
- 配方对账：本次未改 `recipes/**` 与 `skills/zhiyi-ask-handoff/**`。

## 2026-11-02 等待卡只留三点（0.2.1-dev.12）

- 改动：`ui/assets/handbook.js` 的 `showTyping` 不再拼那句文字；`ui/assets/market.js` 的 `typingNode` 同样去掉文案；两边 `.is-typing` 改成 `display: flex; align-items: center; gap: 10px`，名头 `margin-bottom: 0`；删掉 `.hb-typing-copy` / `.typing-copy`。
- 沙盘量宽：更新手记 112×46，雷达 114×44（之前铺满 714、下面还多一行字）。
- 测试：`tests/handbook-ui.test.js` 两项改成盯新形态；`tests/market-ui.test.js` 一处改成查 `is-typing`。
- 时序测试：`tests/market-catalog.test.js` 的「同一个提交再打开只问一次主分支」从 `setTimeout 50` 换成轮询 `market-cache/meta.json` 落盘（上限 2 秒），单跑 4 遍全绿。
- 全量 `node --test` 767 项：765 通过 / 0 失败 / 2 跳过（既有）。
- 未做：真机未验（已重载）。

## 2026-11-02 等待动画收窄 + 输入框里的字居中（0.2.1-dev.11）

- 改动：`ui/assets/handbook.css` 加 `.hb-msg.is-typing { width: fit-content }`、`.hb-box textarea` 改行高 22px / padding 8px 0 / 高度 38px、`.hb-field` 上下留白都 8px；`ui/assets/market.css` 加 `.market-message[data-role="assistant"].is-typing { width: fit-content }`。
- 验证方式：沙盘（`_tmp/hbtest`，真 `handbook.js` 配假 SDK 跑真 DOM）进追问页后量三组数：等待卡 111x73（之前铺满 714 宽）、字心与框心偏差 0.0px（之前 -3.8px）、输入台高 56。
- 雷达那边另开一个最小页（`market-typing.html`）量宽度：138x68（容器 720），回答卡仍整幅。
- 测试：`tests/handbook-ui.test.js` 加 2 项，`tests/market-ui.test.js` 加 1 项。
- 全量 `node --test` 767 项：765 通过 / 0 失败 / 2 跳过（既有）。中途有一次 `market-catalog.test.js` 的「再打开只问一次主分支」红了（已知的 50ms 等写盘时序），重跑就绿。
- 未做：真机未验（已重载，等当事人看一眼）。

## 2026-11-02 知意的口吻照「学我说话」重写（0.2.1-dev.10）

- 参照：表情包应用数据目录下的 `style-template.json`（作者自己改定的「学我说话」模板，`locked` 五段就是拍板的写法）与 `style-feedback.json`（从旧模板里删掉的叠词、哦哦、感叹号堆叠等反例）。
- 改动：`lib/voice-style.js` 三段重写；`lib/handbook-cards.js` 的 `CARD_PROMPT_VERSION` 3→4；`ui/assets/handbook.js` 开场白收尾加「哈」。
- 测试：`tests/style-voice.test.js` 加 1 项（句尾挂哈 / 该拍板就拍板 / 不是客服腔 / 「您」只当反面例子）；`tests/market-review.test.js` 一处断言换成新文案里的句子（原来盯的「可以软」「不能卖萌」已不在）。
- 全量 `node --test` 764 项：762 通过 / 0 失败 / 2 跳过（既有）。
- 未做：没真的调一次模型看输出。提示词拼接有测试盯，但口吻到底像不像她，得在真机上问一句才知道；卡片缓存要等版本页重算后才是新口吻。

## 2026-11-02 应用雷达的问题改成她的口气（0.2.1-dev.9）

- 改动：`ui/assets/market.js` 的 `quickActions` 五句问题文案、`lib/market-review.js` 里 `inspect` 首次自动问的那句，换成口语写法（「多了啥、改了啥？」「它要啥权限？会不会翻我聊天、读我文件」）。
- 依据：`app-data/jiegehua-zhiyi/market-reviews` 里 11 条边聊记录对齐看，她的问题一半是模板；她自己打的字是「你说的太专业了，能不能用大白话介绍一下这个是干嘛用的」这种短句。
- `tests/market-ui.test.js` 加 1 项（快捷问题不出现公文词、长度 ≤ 60 字）。
- 全量 `node --test` 763 项：761 通过 / 0 失败 / 2 跳过（既有）。
- 未做：真机里点一遍这几颗按钮，看语气合不合她的意；旧记录里已经存下的那几句模板不会回改。

## 2026-11-02 对话窗照雷达 + 修展开块按钮失灵（0.2.1-dev.8）

- 复现方式：本机起一个静态服务（`_tmp/hbtest`），把真 `handbook.js`/`handbook.css` 配一份假 SDK 跑在真 DOM 里，探针自动点卡、点「接着问这条」、发一条问题，截屏看结果。
  - 复现出来的真因：展开块插在 `#hb-top3` / `.hb-ov-cards` 之外，里面的「接着问这条」按钮不在 `#hb-groups` / `#hb-overview` 里，监听接不到 → 点了没反应。展开块本身能开（`opened=YES`，高度 132px）。
  - 修法：监听挂到 `#hb-page` 上的事件委托（`onLeadClick` + `onRowClick` 都挂整页）；展开块记 `event.timeStamp`，同一次点击不会被当成「再点一次收起」；展开后 `scrollIntoView` 滚到眼前。
- 对话窗：知意消息改成「卡片 + 名头（头像 + 知意）+ 正文」，新增 `showTyping`/`removeTyping` 的「正在想…」三点（`@keyframes hb-typing`，与雷达的 `radar-typing` 同一套参数）。
- `tests/handbook-ui.test.js` 加 2 项（雷达式名头与正在想、点卡展开与追问按钮都要有反应），改了一条旧断言（监听从容器改成整页）。
- 全量 `node --test` 762 项：760 通过 / 0 失败 / 2 跳过（既有）。
- 界面检查：沙盘截屏确认（点卡 → 展开块出现；点「接着问这条」→ 追问页打开且有开场白；发问题 → 先出「正在想…」，答完撤掉）。
- 未做：App 未重载；真机里的手感（滚动静位、动画节奏）未验。

## 2026-11-02 追问页有开场白（0.2.1-dev.7）

- 改动：`ui/assets/handbook.js` 加 `cardIntro`（用卡片自己的话拼开场白）与 `greeted` 集合（同一条不重复打招呼）；`openChat` 多一个 `afterTurn` 回调，`ask()` 第一次发送改成「先翻页 → 先开场白 → 再上你的话 → 最后回答」。
- `tests/handbook-ui.test.js` 加 1 项（开场白存在、不重复、走知意那一侧、发送顺序），并改了两条旧断言（`openChat` 签名变了）。
- 全量 `node --test` 760 项：758 通过 / 0 失败 / 2 跳过（既有）。
- 界面检查：本机 Edge 无头渲染静态页，开场白气泡带头像、内容顺序正确。
- 未做：App 未重载；真机里点卡进追问页的开场白读起来顺不顺，没在真机验。

## 2026-11-02 本版速览改成卡片式（0.2.1-dev.6）

- 改动：撕掉上一版那个「把官网原文列成长清单」的总览块；`lib/handbook-service.js` 改成 `buildVersionOverview`（只挑最新一版的卡片），最新一版的卡片从墙里分出来进速览块，更早的版本归「再往前几版」；`ui/assets/handbook.js` 速览块改用 `leadHtml`/`rowHtml`（还是卡片），三张先摆、其余收在「还有 N 张，展开」；`handbook-cards` 提示词加一条「改名/入口改名这类要挑出来」，`CARD_PROMPT_VERSION` 提到 3。
- 调整 `tests/handbook-service.test.js` 两项断言（最新一版的卡片现在在 `overview.cards`，不在墙里）；`tests/handbook-overview.test.js` 改成 3 项（只摆本版卡片、摆的是卡片不是原文、没牌就空着）。
- 全量 `node --test` 759 项：757 通过 / 0 失败 / 2 跳过（既有）。
- 界面检查：本机 Edge 无头渲染静态页，确认速览块只占一张卡片的高度，其余收在展开后面。
- 未做：App 未重载；改名条目能不能真的被模型挑出来，得等卡片重算后看一眼。

## 2026-11-02 翻页更丝滑 + 本版总览 + 全局口吻（0.2.1-dev.5）

- 改动：`ui/assets/handbook.js` 加 `turnPage`（整页淡出下沉再淡回来）、`renderVersionLine`、`renderOverview`；回答气泡带知意头像（`assets/market-avatar.png`）。`ui/assets/handbook.css` 加版本号胶囊、本版总览块（`<details>` 分组）、头像与翻页样式。`lib/handbook-service.js` 新增 `buildOverview`，`loadWall` 返回 `overview`。新建 `lib/voice-style.js`（共享口吻），六个调用点统一引用；`handbook-cards` 的 `CARD_PROMPT_VERSION` 提到 2。
- 新增 `tests/handbook-overview.test.js` 4 项（分组、总数、改名条目能摆出来、超量截断、无版本时不编）；`tests/style-voice.test.js` 7 项；`tests/handbook-ui.test.js` 扩到 13 项（翻页、版本号、本版总览、头像）。
- 全量 `node --test` 760 项：758 通过 / 0 失败 / 2 跳过（既有）。
- 事实核查：HanaAgent `v1.5.48-beta` 官方 release 确有「中文信息流名称调整：「报纸」更名为「日报」」，核对自 GitHub releases API（`liliMozi/openhanako`）。
- 界面检查：本机 Edge 无头渲染静态页（清单态 + 追问态），版本号胶囊、本版总览、头像位置符合预期。
- 未做：App 未重载；翻页动画的节奏、口吻是否真的一致，未在真机里跑一轮对话验。

## 2026-11-02 追问改成独立的一页（0.2.1-dev.4）

- 改动：新增 `.hb-chat` 追问页（返回条 + 对话流），`#view-handbook` 挂 `is-chat` 时清单退场、对话流接管；气泡容器从 `.hb-stream` 改成 `#hb-thread`；输入台里的小字删除；`handbook.js` 加 `openChat` / `closeChat` / `scrollToThread`，点发送与点「接着问这条」都先翻页。
- `tests/handbook-ui.test.js` 扩到 8 项：标题、小字已删、输入台样式、外层不画板子、渐隐条同色、追问页结构、气泡进对话流、按钮留白、动效与 reduced-motion。
- 全量 `node --test` 745 项：743 通过 / 0 失败 / 2 跳过（既有）。
- 界面检查：本机 Edge 无头渲染静态页，清单态与追问态各一张；追问态确认消息沉在输入台上方、输入台固定在页面底部。
- 未做：App 未重载，真机里翻页动画与滚动未验。

## 2026-11-02 输入台改成一件家具（0.2.1-dev.3）

- 改动：`.hb-composer` 不再画板子（无底色/描边/投影），只留入场动画 + 同色渐隐条；新增 `.hb-field` 输入台（圆角 20px、1px 细边、柔和投影、上沿高光），输入框与脚注收进台面；页底色改用面板同一个 `--paper` 变量。
- `tests/handbook-ui.test.js` 扩到 6 项：标题、输入台样式、外层不画板子、渐隐条用同色、入场动效与 reduced-motion、按钮留白。
- 全量 `node --test` 743 项：741 通过 / 0 失败 / 2 跳过（既有）。
- 界面检查：本机 Edge 无头渲染静态页（浅色 + 深色各一张），确认清单从台面上方化掉、深色下渐隐条不出现色差。
- 未做：App 未重载，真机滚动手感未验。

## 2026-11-02 更新手记页面收边（0.2.1-dev.2）

- 改动：标题改「这版更新了啥」；常驻输入从满幅贴边白带改成内缩浮板（圆角 + 实边 + 双层投影，浅深两态各一套）；`.hb-actions`、`.hb-body-in`、`.hb-box` 三处补呼吸空间，去掉贴边渐隐遮罩。
- 新增 `tests/handbook-ui.test.js` 3 项：标题文案、浮板圆角/实边/投影且不再满幅贴边、按钮留白。
- 全量 `node --test` 740 项：738 通过 / 0 失败 / 2 跳过（既有）。
- 界面检查：本机 Edge 无头渲染 `ui/assets/handbook.css` 拼的静态页（浅色 + 深色各一张），标题、浮板、按钮留白符合预期。
- 未做：App 未重载，真实面板里 sticky 浮板滚到长列表底部的表现未在 Hana 里验。

## 2026-11-02 发布 0.2.0（应用雷达）

- 全量：`node --test` 692 项 690 通过 / 0 失败 / 2 跳过（跳过项为原有）；`node tests/python-tests.mjs` 126 项 125 通过 / 1 跳过。发布小工坊 verify 与最终副本测试均以同一组命令复跑通过（副本 690 项）。
- 独立审包（只读、带执行权限）实际解包 423 条目：ZIP `a825f309…b0fd` 与 entry `9f7de9d9…9abb` 双指纹一致，5,685,651 字节与条目 `archive.size` 相符；423 个文件逐字节相同 416、仅行尾规范化 7、0 个内容差异；12 类禁止项零命中；隐私扫描 417 个文本文件，仅 `sdk/components.css` 的 base64 字体块内出现一段与伙伴名拼音同形的子串（已知假阳性），真名、本机路径、号码均 0；应用雷达 10 个模块在位、路由已接线、19 条 capability 都能找到对应调用点。
- 发布证据：CI run 41379158690 在 `166f570` 上 completed/success；回下载 Release 附件实测 SHA-256 与本地包一致（`a825f309…b0fd` / 5,685,651 字节）；市场 PR #142 当前 head `65df904` 的 validate-pr success。
- 未做：安装与升级实机验证；运行时行为（页面渲染、GitHub 限额、模型调用、传音樱）只做了静态阅读；包内 6 个 `python/test_*.py` 按现有规则未剔除，与「包里不再带测试代码」的口径仍不齐。

## 2026-11-02 深色主题补齐（0.1.49-dev.43）

- 界面检查：本机起静态服务渲染 `ui/panel.html`、`ui/market.html`、`ui/suggest-panel.html`、`ui/ask-panel.html`、`ui/permission-panel.html` 的深浅两态，逐元素比背景与文字亮度。深色下「浅底 + 白字」的实心按钮从 18 处降到 0（余下 1 处是半透明警示块，叠在深底上可读）；浅色态无回退。`theme-follow.js` 与 `theme-report.js` 两条跟随路径都在，`data-appearance` 按预期切换。
- 新增 `tests/dark-theme.test.js` 4 项：每个面板都引 `theme-follow.js`；每个面板都订阅宿主主题（`market.js` 与 `permission-panel.html` 以前漏了）；浅底白字的实心按钮必须有 `html[data-appearance="dark"]` 深墨字覆盖；`panel.css` / `panel-layout.css` 不许再写死白底。
- 改动涉及：`ui/assets/panel.css`、`ui/assets/panel-layout.css`、`ui/assets/suggest-panel.css`、`ui/assets/theme-report.js`、`ui/assets/panel.js`、`ui/assets/market.js`、`ui/permission-panel.html`、`tests/market-ui.test.js`（沙箱里补上 `followHostTheme` 桩）。
- 全量 692 项：691 通过、0 失败、2 项既有跳过。Python 126 项全通过（1 项既有跳过）。
- 既有失败 1 项（与本项无关）：`tests/market-catalog.test.js` 的「命中本地目录就不再下载三份文件」断言（实到 3、期 0），属 `lib/market-*.js` 那批未发布改动。
- 未验证：真机里切换 Hana 主题是否即时重绘（宿主消息通道只能在 Hana 里验）；App 未重载，未发布。

## 2026-11-02 清单缺失的报错分型（0.1.49-dev.42）

- 真实数据：hana-yunmusic v0.20.1 报新文案「这一版里没有 manifest.json，只有文档之类的文件」。
- 新增 1 项单测（标签里只有文档）；旧断言「没有找到」改为「ID 对得上 | 没有 manifest.json」。
- 全量 688 项：686 通过、0 失败、2 项既有跳过。
- 未验证：真机界面可读性。App 未重载，未发布。

## 2026-11-02 重新审查二次确认（0.1.49-dev.41）

- 新增 1 项：已有对话时，第一下只上膛、第二下才真重审。
- 全量 687 项：685 通过、0 失败、2 项既有跳过。
- 未验证：真机手感。App 未重载，未发布。

## 2026-11-02 白话提问与发出即见（0.1.49-dev.40）

- 新增断言：点发送后自己那句立刻上屏，同时出现「正在想」。
- 全量 686 项：684 通过、0 失败、2 项既有跳过。
- 未验证：真机回答是否真的转白话（改的是提问措辞与系统提示，要跑一轮确认）。App 未重载，未发布。

## 2026-11-02 发送即清空与白话回答（0.1.49-dev.39）

- 新增断言：点发送后输入框立即清空，不等回答回来。
- 内嵌面板（ui/panel.html）与独立页（ui/market.html）两处同步改，保持一致。
- 全量 686 项：684 通过、0 失败、2 项既有跳过。
- 备注：「同一个市场提交再打开只问一次主分支」这条偶发失败过一次（期望 1 请求、实测 3），单独跑与重跑全量均通过，怀疑是并行跑时的缓存写入时序，未定位。
- 未验证：真机语气。App 未重载，未发布。

## 2026-11-01 语气重写（0.1.49-dev.38）

- 提示词断言改为「可以软」「不能卖萌」「语气参考（带例子）」。
- 全量 686 项：684 通过、0 失败、2 项既有跳过。
- 未验证：真机跑一轮的语气。App 未重载，未发布。

## 2026-11-01 态度只朝事（0.1.49-dev.37）

- 新增断言：「急什么」「没得升」为禁止词，开场白不出现。
- 全量 686 项：684 通过、0 失败、2 项既有跳过。
- 未验证：真机观感。App 未重载，未发布。

## 2026-11-01 开场白与语气边界（0.1.49-dev.36）

- `tests/market-review.test.js` 新增 3 条断言：提示词含「可以有态度」「俏皮只给确定的事」，「listedVersion 为空」的场景分叉。
- UI 用例跟进新文案（首版、装了架上版递新版两个场景）。
- 全量 686 项：684 通过、0 失败、2 项既有跳过。
- 未验证：真机语气。App 未重载，未发布。

## 2026-11-01 开场白版本号瘦身（0.1.49-dev.35）

- 新增 1 项：装的就是目录里这版时，开场白直说「就是目录里最新那版」。
- 改写 1 项：本机装的正好是架上版时，断言「正好就是市场上架那版」且同一个版本号只出现一次。
- 全量 686 项：684 通过、0 失败、2 项既有跳过。
- 未验证：真机观感。App 未重载，未发布。

## 2026-11-01 知意开场白与场景分叉（0.1.49-dev.34）

- 新增 2 项：已上架应用递新版的开场白写清架上版与待审版、快捷问题仍问更新；首次申请问「它能干什么」不问更新。
- 既有 2 项断言跟进新文案（不再要求「我是知意，「…」」，改为「知意在这儿」+ 不出现「升不升」）。
- 全量 685 项：683 通过、0 失败、2 项既有跳过。
- 未验证：真机与模型的对话语气（提示词层面的分叉要真跑一轮看）。App 未重载，未发布。

## 2026-11-01 图标缓存版本作废（0.1.49-dev.33）

- 真实数据重测（本机，有令牌）：36 个候审条目 33 个拿到图标，包括知意、慢慢岛、skin-wardrobe、基本信息、KC System。
- 仍未拿到 3 个，均为数据源缺：HANA云听听（tag 下无 manifest）、项目管理（manifest 无 icon 字段）、OH Releases（icon 文件不存在）。
- 全量 683 项：681 通过、0 失败、2 项既有跳过。
- 未验证：真机重载后的实际显示。App 未重载，未发布。

## 2026-11-01 待上架栏去重（0.1.49-dev.32）

- 真实数据核对：38 个待审里 20 个是已上架应用的新版本申请，18 个是全新应用；过滤后待上架栏 38 项 → 18 项。
- 单测：`tests/market-ui.test.js` 新增 1 项（已上架应用的新版本不进待上架栏、在已上架栏带待审标记）。
- 全量 683 项：681 通过、0 失败、2 项既有跳过。
- 未验证：真机观感；「全部」栏仍同时出现同一应用的两个版本（未改动）。App 未重载，未发布。

## 2026-11-01 待审图标补齐与扫描上限（0.1.49-dev.31）

- 真实数据（本机，有令牌）：待审 38 个里 34 个拿到图标（原来 19/34）；首次全量 13.7 秒，之后全命中本地；缓存 6.3MB。剩下的 4 个是数据源缺（manifest 没 icon / 图片不存在 / tag 下没 manifest）。
- 单测：`tests/market-icons.test.js` 新增 3 项（子目录 manifest 走树接口、图标相对 manifest 目录解析含 `../`；无令牌不碰树接口；700KB 放行、800KB 拒）。
- 既有用例跟着改：截断用例 45 条 → 105 条（上限 100）、pulls URL 加 `page=1`；前后端图标上限断言 512K → 1M 字符。
- 全量 682 项：680 通过、0 失败、2 项既有跳过。
- 未验证：真机重载后的观感；首次全量耗时在其他网络下的体感。App 未重载，未发布。

## 2026-11-01 待审应用图标分级加载（0.1.49-dev.30）

- 真实数据：34 个待审条目里 18 个能拿到图标（其余 16 个的 manifest 没 icon 或标签对不上）；首批 12 个 2.8 秒 / 18 请求；第二次 2 毫秒 / 0 请求；缓存 1.8MB。
- 单测：`tests/market-icons.test.js` 12 项（相对路径取回、同版本只拉一次、空结论也缓存、外部地址与向上跳目录与绝对路径与未知扩展名不取、脚本 SVG 不收、干净 SVG 照收、manifest 自带 data 图直接用、读不到返回空、仓库名或标签不像样不发请求、无 dataDir 照常返回、safeDataIcon 尺子）。
- 接线用例：`tests/market-ui.test.js` 新增 1 项（上架图来自目录、待审图第二段补上、只为待审条目发请求）。
- 全量 679 项：677 通过、0 失败、2 项既有跳过。
- 未验证：真机重载后的观感；其他网络条件下首次拉取耗时。App 未重载，未发布。

## 2026-11-01 目录落盘缓存与并行发起（0.1.49-dev.29）

- 真实网络基准（本机，未调模型）：冷启动并行 8.5 秒 / 92 请求（目录 47 项 + 待审 34 项）；热启动目录 0.69 秒 / 1 请求（只问主分支）；热启动待审 1.14 秒 / 1 请求；冷目录单跑 3.0 秒 / 4 请求对照。缓存体积 5.47MB。
- 单测：`tests/market-cache.test.js` 7 项（同 commit 读回、换 commit 不命中、缺一份文件、坏 JSON、版本作废、写新顶旧且不留临时文件、无 dataDir 静默）；`tests/market-catalog.test.js` 新增 1 项（同 commit 第二次不再下载三份文件，仍问一次主分支）。
- 既有用例：`tests/market-ui.test.js` 调 5 处——目录与待审并行后，请求序列不再被钉死；付费动作（session/inspect/chat）的先后仍逐条断言。
- 全量 666 项：664 通过、0 失败、2 项既有跳过。
- 未验证：真机重载后的体感；宿主网络层（代理）下的热启动耗时；磁盘占用。App 未重载，未发布。

## 2026-11-01 头像目录修正与折叠条间距（0.1.49-dev.28）

- 真因核实：头像写成相对路径 `assets/market-avatar.png`，页面在 `ui/` 下，解析到 `ui/assets/`，而图当时放在仓库根 `assets/`，所以 404（与资源路由、文件格式无关）。
- 修后：图在 `ui/assets/market-avatar.png`（40px，3.9KB）；`.detail-folds` 改 `display: grid; gap: 8px`。
- 视觉：无头 Chromium 按 1520 宽截图，确认头像正常显示、两条折叠条之间有 8px 空隙。预览页里图内联成 data URI（`file://` 下 headless 不加载本地 img），临时预览文件用完已删。
- 单测：`tests/market-ui.test.js` 38 项全过（头像断言仍是 img + `assets/market-avatar.png`）。
- 全量 658 项：656 通过、0 失败、2 项既有跳过。
- 未验证：真机重载后的实际观感。App 未重载，未发布。

## 2026-11-01 审查对话名头与头像（0.1.49-dev.27）

- 视觉：无头 Chromium 按 1520 宽截图，确认用户气泡无名头、头像 20px 圆形与「知意」基线对齐、正文仍在头像下方。预览页里图片内联成 data URI（`file://` 下 headless 不加载本地 img，与产品无关），临时预览文件用完已删。
- 单测：`tests/market-ui.test.js` 新增 1 项（用户条 children 只有正文、助手条首个子元素 `.market-name`、头像 src/alt/宽高、名字文案「知意」、正文在第二位）。
- 全量 658 项：656 通过、0 失败、2 项既有跳过。
- 未验证：真机 App 路由下的头像加载与高分屏观感。App 未重载，未发布。

## 2026-11-01 应用雷达读取提速（0.1.49-dev.26）

- 基准（改前，node 复现同款请求形状）：40 个开放申请 106 个请求 / 34.1MB / 17.2 秒；并发 10 打 40 个 raw 请求 4.6 秒，并发 20 用 2.4 秒 → 瓶颈是往返次数。
- 改后真实市场（未调模型）：待审 6.4～8.8 秒 / 88 请求；同一 head+base 命中落盘缓存后 994 毫秒 / 1 请求；目录首屏 3.7～4.4 秒 / 4 请求。
- 单测：`tests/market-pending-cache.test.js` 新增 6 项（落盘读回、空结果与未扫过分开、版本作废、坏文件降级、超上限淘汰最旧、无 dataDir 静默）；`tests/market-catalog.test.js` 新增 1 项（同一 head+base 第二次不再下审批表，先清进程内缓存从盘读回）。
- 既有用例跟着改：申请列表 URL 从 `per_page=30&page=1` 变 `per_page=50`；截断用例改成 45 条单页；扫描预算用例 tick 30000 → 40000。超时用例断言不动（单请求封顶仍是 15/35 秒，且超时不重发）。
- 全量 657 项：655 通过、0 失败、2 项既有跳过。
- 未验证：真机点刷新；宿主网络层（代理）下的实际耗时；16 并发的宿主侧限速情况。App 未重载，未发布。

## 2026-11-01 折叠条钉顶与读回记录按钮（0.1.49-dev.25）

- 视觉：无头 Chromium 按本人窗口尺寸（1520×1002）截图，把消息区滚到 420px，确认两条折叠条钉在顶部、内容从底下穿过。临时预览文件用完已删。
- 静态契约：`tests/market-ui.test.js` 新增断言（`.detail-folds` 容器、`position: sticky; top: 0`、按钮文案“读回记录”与其 title），并把两处旧文案断言改成新说法。
- 未验证：真机里展开折叠条后高度变化的观感；窄屏未截。
- 全量 650 项：648 通过、0 失败、2 项既有跳过。

## 2026-11-01 雷达二级页宽度与高度（0.1.49-dev.24）

- 视觉：无头 Chromium 截两种形态（单独页 1520×1002、面板内嵌 1520×1002，与本人窗口同尺寸），看审查正文占满可用宽度、卡片贴到视口底、正文可视高度从约 290px 增到约 460px。临时预览文件用完已删。
- 静态契约：`tests/market-ui.test.js` 里旧的高度断言换成新规则，另加六条（单独页 `100dvh - 48px`、气泡 `min(100%, 1180px)`、助手气泡 `width: 100%`、内栏 `:has(#view-market.on)` 放宽到 1360px、面板内边距 20/24、输入区与提醒收紧）。
- 未验证：真实 App 里用真数据滚一遍（长回答、多轮追问）看滚动与吸底表现；窄屏 375px 未截。
- 全量 650 项：648 通过、0 失败、2 项既有跳过。

## 2026-11-01 有待审新版时审的是待审那一版（0.1.49-dev.23）

- 先查本机审查记录定位问题：dshana 那条记录（key `market:app:dshana`）审的是上架版 v1.2.1，不是待审的 v1.2.6。
- 新增用例 2 项：候审补读时待审条目要带上已上架基线（`listedVersion`/`listedTag`）；已上架列表里点开有待审新版的卡片，发的会话请求要落在待审条目的 key 上。
- 真实数据核对（未调模型）：dshana 待审条目现在带上基线 v1.2.1+dsh-0.2.1-rc.2；源码快照读到 tag `v1.2.6+dsh-0.2.1-rc.5`（commit 612aa941）；版本对比算出新增 1 个文件、改动 3 个、删除 0 个。
- 未验证：App 内真点一次（会消耗模型调用）；审查正文里“多了什么”的实际表述质量。
- 全量 650 项：648 通过、0 失败、2 项既有跳过。

## 2026-11-01 可选 GitHub 令牌与匿名回落（0.1.49-dev.22）

- 新增用例 `tests/github-token.test.js` 9 项：没填 / 格式不对 / 宿主没给设置接口都退回匿名；只有 `api.github.com` 的请求带 Authorization，`raw.githubusercontent.com` 不带；数据目录文件与设置页值的优先级；403/429 判定与提示文案。
- 接线用例：用假 sdk 跑 `createMarketCatalog`，断言填了令牌时打向 `api.github.com` 的请求带 Bearer 头、不填时不带。
- 本机核对：令牌写入真实数据目录后，用真目录跑 `readGithubToken` 与 `githubHeaders`，确认能读到并生成 Authorization 头（未在 App 界面里点刷新验证请求）。
- 未验证：App 内真实点一次“刷新目录”看请求是否带认证；分享给别人后的真实安装验证。
- 全量 648 项：646 通过、0 失败、2 项既有跳过。

## 2026-11-01 卡片版号截断与 TS 入口定位（0.1.49-dev.21）

- 真实数据核对：dshana 在待审里（v1.2.6 / PR #140），数据存在；用真实市场数据渲染卡片才看到两个长版号互相挤压、待审标记被省略号吃掉。
- 新增用例：长版号只显主版本，完整值留在 title；清单 entry 指向编译产物时按同名 TS 源码读且排在候选最前。
- 未完成：dshana 完整审查的真实跑分（GitHub 额度 0），但已用真实 tree 数据确认它的入口确实是编译产物、源码在 src/app.ts。
- 全量 639 项：637 通过、0 失败、2 项既有跳过。

## 2026-11-01 入口定位加固（0.1.49-dev.20）

- 新增用例：清单写的入口不存在（src/bin/app.mjs）时，改读同目录下实际入口，并在警告里写明换成了哪个。
- 市场扇扫：47 个已登记应用仓库、main/master × 根目录与 packages/app 两种清单位置，没有一个命中——那个应用不在已上架清单里，待本人确认后再复现。
- 全量 637 项：635 通过、0 失败、2 项既有跳过。

## 2026-11-01 审查失败可重试与报错具体化（0.1.49-dev.19）

- 真实链路：compare 路径终于跑通（提个醒 v0.2.0→v0.4.2，一次请求 2.4 秒，新增 15 / 改动 26）。之前因未认证 GitGitHub 额度打满没验证到。
- 报错：入口超大用例断言改为带路径与字节数（/没能读全应用入口 index\.js：文件 900000 字节/），旧断言只看“入口未能读全”会继续掩盖原因。
- 未验证：App 内真实点一次失败后重试的交互（需真实模型与网络环境）。
- 全量 636 项：634 通过、0 失败、2 项既有跳过。

## 2026-11-01 待审未过审提示（0.1.49-dev.18）

- 新增用例：待审应用打开后 pending-notice 必须可见，已上架应用必须隐藏（防往所有条目堆免责）；文案断言针对 html 源。
- 两份副本：market.html 与 panel.html 的 radar 片段必须一致，改一边忘了另一边会被测试抳住。
- 视觉：无头 Chromium 宽屏截图确认粉色便签底 + 左侧竖线，不刺眼。没测窄屏，没在真实 App 内点过。
- 全量 636 项：634 通过、0 失败、2 项既有跳过。

## 2026-11-01 审查提示词重写（0.1.49-dev.17）

- 断言更新：提示词含「不许这样回答」与「无法确认」（禁令清单仍在，并被显式命名）；开场白文案随“我是知意”变更。
- 未验证：提示词对真实模型输出的影响。本次不调真实模型，需要本人实际问一次“这版更新了什么”看是否给文件名与行号。
- 全量 635 项：633 通过、0 失败、2 项既有跳过。

## 2026-11-01 版本代差对比（0.1.49-dev.16）

- 真实数据（建基线前的文件树路径）：提个醒 0.2.0→0.4.2 新增 16 / 改动 30；拾光记 0.1.1→0.3.1 新增 26 / 改动 31；茶话会 0.10.2→0.15.1 新增 88 / 改动 71。表情包那次碰上 GitHub 限流，没有结果。
- 新增用例：新增/删除/改动行识别与行号、无基线返回 null、基线定位失败降级、两版同提交不读文件、compare 成功只发一次请求且不拉文件树、审查流程真的把 version_diff 交给模型。
- 未验证：compare 在线路径。未认证 GitHub 60 次/小时已打满，只等本人恢复额度后实点一次。
- 全量 635 项：633 通过、0 失败、2 项既有跳过。未调真实模型，未发布。

## 2026-11-01 候审单独补读（0.1.49-dev.13）

- 先用真实仓库跑两步式：catalog(includePending:false) 3.443 秒 / 47 个上架；pending() 16.984 秒 / 34 个待审，五款目标应用均在。对比 dev.12 一次性读全的 28.3 秒，列表提前出现且总量更短。
- 新增后端用例：pending() 不重读 index.v2.json、缓存命中后不重扫 /pulls；前端新增“候审先到不被后到的目录覆盖”。
- 修复了两个真实时序缺陷：目录结果覆盖已并入的待审条目、目录响应把 pendingLoaded 重置为 false 导致重扫。
- 全量 629 项：627 通过、0 失败、2 项既有跳过。未在真实 App 内点击、未调真实模型；未改配方，未发布。

## 2026-11-01 待审扫描上限与清空记录（0.1.49-dev.12）

- 先用独立只读探针列出开放 PR 及各自改动的 app，确认提个醒(#144)、拾光记(#136)、DSHana(#140)、表情包(#125)、茶话会(#132)都有开放申请，而默认页全显示上架版；对照代码定位于 PR_SCAN_LIMIT=20 按顺序截断。
- 修改后用真实公开仓库跑一次 createMarketCatalog：28.3 秒得到 47 上架 + 34 待审，五款目标应用均在结果里；本机安装信息 unavailable 是因为探针没接 environments，不是回归。
- 测试：候审总预算从 20 秒改 30 秒后，原“停掉后续申请”用例的时钟戳同步改 30000；截断用例改为两页共 41 个申请才能撞到新上限。新增清空按钮的前端两下确认用例、后端 clear 后 session 为空且能重建的用例。
- 全量 627 项：625 通过、0 失败、2 项既有跳过。未在真实 App 内点击、未调用真实模型；未改配方，未发布。

## 2026-11-01 默认页盯待审新版（0.1.49-dev.11）

- market 四文件 69/69 通过；全量 625 项：623 通过、0 失败、2 项既有跳过。
- 新增/更新用例：首屏只读市场索引并自动补读候审（两次请求参数分别为 includePending=0/1）、同一应用的待审版本只占一行且优先、卡片写「本机 X · 待审新版」、点开待审行发的是该 PR 的 key 且标题与来源写明待审/审核中、市场未收录的本机应用不进默认页、刷新时完整拉候审。
- 未连接真实 PR 列表，未在真实 App 内点击；真实待审数据下的首屏耗时与待审条目数量仍待本人验收。未改配方，未发布。

## 2026-11-01 应用图标显示修复（0.1.49-dev.10）

- 先查数据侧再改代码：拉当前 main 的 index.v2.json，47 个上架 app 全带 data 图（44 PNG + 3 SVG，最大 238,758 字符），无非法 base64，前后端原有限制都能通过——断言问题不在数据，不在过滤规则。
- 根因确认在样式与加载策略的相互卡死：图片默认 display:none + loading=lazy，浏览器不为隐藏容器里的懒加载图拉资源，load 不触发，is-loaded 永不添加。修改后图像默认可见，只留 error 退回字形，并去掉 data 图懒加载。
- 用真实索引前 6 条带 PNG 图标的应用 + 真实 market.js/market.css 在无头 Edge（1100×760）渲染实际列表页：六张真实图标全部显示，卡片高 104px、无横向溢出。夹具只在临时目录，已删；未进源码包。
- 定向 market 四文件 68/68 通过（图标用例改为断言“默认就显示、只有解码失败才隐藏”，并新增安全 SVG 放行、脚本/事件/外链 SVG 拒绝）；全量 624 项 622 通过 0 失败。
- 真实 App 内的图标仍以 App 自身窗口为准（本轮只验到同版本代码在 Chromium 里的效果），未改配方、未发布。

## 2026-11-01 已安装分类收窄（0.1.49-dev.9）

- 定向 market 四文件 68/68 通过；新增/重写用例覆盖：首屏只出上架且已装、上架未装不进默认分类、本机独有条目需到“全部”才可见（仍可打开无公开来源的说明）、同一应用的待审提案不重计入、版本未知但确实已装的仍保留、图标校验改用上架已装条目。
- 未仓促扩大范围，未调用模型；真实市场目录下首屏条目数与真机安装标识仍待本人验收。未改配方，未发布。

## 2026-11-01 雷达二级页与对话排版（0.1.49-dev.8）

- 定向运行 market-catalog、market-ui、market-embedded、market-review：68 项全过；全量 624 项：622 通过、0 失败、2 项既有跳过。
- 新增/更新前端用例：点应用后目录页隐藏且对话页全宽出现、开场白按应用名与版本生成、快捷条含四项常问且本机未装时不出对比项、快捷问题确实走 /market/chat、已装版本对比参数带上两个版本号、模型 markdown 渲染成 h4/ul/hr/code 且不残留星号与井号。
- 静态契约由“同页展开”改为“两级互斥”：目录页 hidden、对话页独立存在；付费防护、报告不声称通过、未检查项说明、无 innerHTML、无外部链接等原有断言保留。
- 本机 Edge 无头渲染真实 market.html + market.css（1200×900 / 600×900）看过对话页：返回按钮、两组折叠、开场白、左右气泡、快捷条、输入框与免责说明均在位，无横向溢出；600 宽下聊天提示语隐藏以给消息区腾高度。未在真实 App 内点击，未调真实模型。
- 临时预览服务与截图已删除，不进源码包；未改配方与交接技能，未发布。

## 2026-11-01 已安装主页与图标网格（0.1.49-dev.7）

- 定向运行 market-catalog、market-ui、market-embedded、market-review 四文件：64通过、0失败；前端语法、CRLF空白检查与recipes/skills无差异检查通过。覆盖未收录的安装身份、未知版本、安装状态不可用、data图校验与失败兜底、主页去重、候审按需、对话草稿与并发保护。
- 用localhost合成目录和SDK替身加载实际market.html/market.css/market.js，浏览器iframe视口1200/600/360px分别4/2/1列，长应用名下卡高均104px，无横向溢出。未连接真实App、未代点桌面、未用真实模型。隐藏浏览器的图片decode等待超时，不当成真实图标验收通过；几何检查单独完成，夹具服务及测试标签已关闭。
- 协作实例曾额外运行全量，超出本轮定向授权范围；已指出并关闭实例，此结果不作为本轮最终验收证据，后续不得自行扩大测试范围。
- extension_manager正式reload返回成功，开发版已加载。未发布，未改配方；真实宿主页面仍待本人验收。

## 2026-11-01 重载入口时序（0.1.49-dev.6）

- dev.5 正式重载报 App has no declared input status item zhiyi-suggest；核对 manifest 有声明，宿主加载日志没有先完成贡献表注册，显隐同步已报错。不以静态校验替代运行成功。
- 入口仅将 scheduleInputStatusSync 调用移至所有工具注册之后，延迟、按钮配置和权限不变。新增静态顺序/探针零残留断言，主页接入 2/2 及 index.js 语法通过。
- 最终五文件定向回归 127 项：125 通过、0 失败、2 项既有跳过；官方静态校验、空白检查及受保护配方无差异检查通过。正式 extension_manager reload 返回成功，宿主日志 07:38:45 明确记录 v0.1.49-dev.6 loaded。
- dev.5 实机服务读取 47 项的证据仍有效；此调整不改市场网络/解析实现。未操作桌面或调用真实模型，页面点击与连续追问仍待本人验收，未发布。

## 2026-11-01 首屏目录真实链路与候审延后（0.1.49-dev.5）

- 正式 App SDK 临时只读探针：raw 原文索引 10,918ms、HTTP 200、4,859,235 字符；证明该通道并非永久不可达，不能按先前一次超时认定主机封锁。API raw 媒体类型小文件成功但同一大索引也曾超时，因此未采用换域作为修复。
- 修改后调用真实 createMarketCatalog(sdk).catalog({includePending:false})：13,333ms 返回 47 个条目、installedStatus=available、pendingLoaded=false、commit=6e7d654904af4cd2af16a49ed945d86824b99a72。只读公开数据，无模型调用。这是服务+SDK 的实测，不代表 UI 已代为点击验收。
- 首屏仅取市场数据，按需读取候审；缓存区分是否扫描候审、等待并发首屏后可升级；市场 resolve 不顺带加载候审。大索引 35 秒，小文件 15 秒；含候审页面预算 90 秒，首屏 60 秒；原有 busy、草稿隔离、失败核实记录机制保留。
- 四个 market 测试文件 55/55 通过。新增首屏不扫描/并发升级/UI 首次切候审和首屏等待中切分类；大索引延迟 20 秒仍成功且不扩大其他请求期限。计时器测试先排空并行小文件已完成的 Promise，避免一次跳时造成虚假超时。
- 相邻装配定向回归：五文件 126 项，124 通过、0 失败、2 项既有跳过；官方静态校验通过，CRLF 工作树空白检查、index.js 语法检查及 recipes/skills 无差异检查通过。
- 独立只读复核无阻断。pendingLoaded 只表示已尝试候审扫描，不表示全量读完；部分结果会带警告并缓存，手动刷新重新扫描。不在失败后自动补读，避免无界重试；90 秒页面预算覆盖市场前置与20秒候审预算之和，未承诺候审本身扫描90秒。
- 临时探针已删除，最终源码不保留开发网络工具。完整 UI、候审实机点击与真实模型链路未代测；未发布，受保护配方未修改。

## 2026-10-31 目录卡死保护（0.1.49-dev.4）

- 来源为实际页面长期读取截图，不能由截图判定是安装元数据、GitHub、候审扫描还是宿主响应体阻塞。已查明代码确实缺少这些等待的本地最终期限，独立宿主链路复核尚未返回。
- 修复：安装元数据 3 秒降级；后端网络调用连同 JSON 体 15 秒截止；候审列表与扫描共用 20 秒预算、超时保留已完成条目并停止后续排队；页面 GET 全程 60 秒、付费 POST 240 秒，超时 AbortController 中断客户端读取并恢复操作，不重试模型。
- `node --test tests/market-catalog.test.js tests/market-review.test.js tests/market-ui.test.js tests/market-embedded.test.js`：50/50 通过，无跳过。新增 6 项 mock 超时回归，包括响应体永不结束、超时后手动重读恢复、迟到结果不覆盖、候审停止排队。
- 官方静态校验 0 错误 / 1 动态依赖未实测警告；未跑全量，未操作桌面、未调用真实模型、未发布。真实目录是否恢复成功仍需本人点击确认，不能以本节的模拟测试证明。

## 2026-10-31 页面内嵌与首问解答（0.1.49-dev.3）

- 交互依据：作者明确要求在知意页面里有输入框，围绕选中应用/更新与专属解答伙伴持续交流；替代前两版原生系统窗口方案，不再保留打开独立窗口的入口或权限声明。
- 定向：`node --test tests/market-catalog.test.js tests/market-review.test.js tests/market-ui.test.js tests/market-embedded.test.js`，44 项全部通过。UI 16 项、后台 11 项、目录 16 项、主页内嵌契约 1 项。
- 相邻装配回归：加上 tests/app-tool.test.js 的五文件定向运行，115 项，113 通过 / 0 失败 / 2 既有 VM 跳过。官方 validate_app --dir 校验先通过才执行这组测试；语法检查通过。按 CRLF 工作树口径的 git diff --check 无多余空白，recipes/skills 差异为空。
- 覆盖：直接首问真实内容入档与多轮保存；HTTP 响应 JSON 前缀/模拟十秒空白心跳/同应用并发仅一次推理；busy 时禁发可重读；失败先核实记录；主页与独立模板控件一致、无 iframe/dialog/native 入口且无重复 ID；首次打开市场才读取与反复切页不自动刷新；折叠证据、窄屏定位、reduced-motion、防串应用与草稿恢复。
- 流式业务失败通过 `{ok:false,error}` 返回，HTTP 头已发送时仍为 200，调用方必须检查 payload.ok。取消客户端读取不自动取消后台已确认推理，结果可完成并保存在本机，不会自动重新调用模型；界面提示核实记录后再操作。
- 独立只读复核未发现 Hono/宿主流契约阻断；已补空闲心跳与流编码/关闭错误兜底。未将模型原始异常写入响应或日志。宿主整条流总时长上限未知，单元测试不冒充宿主实机证据。
- 正式 extension_manager reload 已返回从当前源码重新加载成功，开发版为 0.1.49-dev.3，权限收窄无新增申请；未替作者打开或操作页面。
- 此版未操作桌面、未调用真实模型、未验证实际页面渲染/模型完整链路；作者自行点击验收。未跑全量、未发布，受保护配方及配套 Skill 无变化。下列原生窗口记录为历史，不代表当前版。

## 2026-10-31 应用雷达首版（0.1.49-dev.1）

- 新功能定向：`node --test tests/market-catalog.test.js tests/market-review.test.js tests/market-ui.test.js`，34 项通过。覆盖同提交数据快照、PR base/head 真差异、版本比较/权限未知、来源变更失效、只读网络/路径边界、首尾抽样真实行号、原生窗口创建复用、多轮追问保存、模型失败不覆旧记录与错误脱敏、界面防串应用及草稿恢复。
- 最终装配相邻回归：`node --test tests/app-tool.test.js tests/market-catalog.test.js tests/market-review.test.js tests/market-ui.test.js`，105 项，103 通过 / 0 失败 / 2 既有跳过（VM 模块用例）。额外开启 `--experimental-vm-modules` 运行同四文件时为 104 通过 / 1 失败：原有 panel 全模块测试夹具缺少 `./model-groups.js` 导入桩；已用 `git show HEAD:ui/assets/panel.js` 与 `HEAD:tests/app-tool.test.js` 确认该不匹配在本轮改动前已存在。没有绕过断言或修改无关测试，本轮不声称 VM 模式全绿。
- 静态官方 validate_app：0 错误，1 条动态依赖静态不可证明的通用警告；没有把静态校验写成宿主运行成功。
- 公开网络冒烟（仅模块逻辑，使用受限 GET 测试适配器，未证明宿主授权）：真实读到 47 项 Global 上架应用、17 项候审记录；最近 20 个开放 PR 的扫描限制明确提示。源码冒烟读取本应用 v0.1.49 的准确提交，14/81 个候选文本文件、9 万字符，首尾截断与未检查项如实返回。未调用真实模型。
- 测试纪律偏差：目录模块协作者在明确限定定向测试后额外运行了一次全量（其回报 587 项，585 通过 / 2 跳过）。这不属于已授权测试范围，不作为最终版本验收依据；主实例未重复全量运行，已记录委派边界教训。
- 独立只读审查后的修正：拒绝 Git symlink；模型超时后等待取消，底层推理结束前保持同应用锁（新增延迟取消/迟到响应回归）；源码读取一分钟整体 deadline；区分下载量与模型输入额度；closed 原生窗口不复用；展示目录包哈希并标明未验包；每轮重复发送源码快照及重新检查重建对话均有提示。未做历史删除/切换界面，本机长期记录仍需后续保留策略。
- 已通过正式 `extension_manager reload` 请求加载；宿主返回新增权限需本人审核，尚未证明新开发版已生效，没有自行批准或走文件绕行。
- 未验证：真实原生窗口渲染/窄屏布局、宿主新增权限批准后的目录/安装元数据链路、真实付费模型报告与追问、生产重载恢复、完整安装/升级。未打包或发布，Recipe 与配套 Skill 未改。

## 2026-10-30 发布 0.1.49（模型下拉按模型商分组与瞬态状态搬出全局账本）

- 全量：`node --test` 556 项 554 通过 / 0 失败 / 2 跳过（跳过项为原有）；`node tests/python-tests.mjs` 126 项 125 通过 / 1 跳过（跳过项为原有）。发布小工坊 verify 与最终副本测试均以同一组命令复跑通过（副本 554 项）。
- 独立审包（只读、带执行权限）实际解包 413 条目并复核：ZIP 与 entry 双指纹一致，字节数与条目 `archive.size` 相符；413 个文件逐字节相同 405、仅行尾规范化 8、0 个内容差异；三个配方与配套交接文件与仓库源码 SHA-256 相同；隐私扫描无真名、无本机路径、无未授权邮箱（唯一命中为 `sdk/components.css` 的 base64 块与封面 PNG 数据流内的随机字节碰撞，属已知假阳性；另有一处第三方开源组件版权署名邮箱，与仓库源码逐字节一致、非本版新增）；`node --check` 通过。
- 发布证据：CI run 41051723099 在 `1d8e1b7` 上 completed/success；回下载 Release 附件实测 SHA-256 与本地包一致（`00e4199e…a3c2`）；市场 PR #142 当前 head `0fd4b03` 的 validate-pr success。
- 未做：安装与升级实机验证、断电注入测试、厂商名映射扩充、entry 权限逐项语义比对。

## 2026-10-30 发布 0.1.48（Ask 三级回退与原生回包修复）

- 全量：`node --test` 550 项 548 通过 / 0 失败 / 2 跳过（跳过项为原有）；`node tests/python-tests.mjs` 126 项 125 通过 / 0 失败 / 1 跳过（跳过项为原有）。发布小工坊 verify 与最终副本测试均以同一组命令复跑通过（副本 548 项）。
- 本轮新增一条发布链路回归：`.gitattributes` 声明 `assets/install-input-zoom.ps1 -text`。发布副本默认会把 `.ps1` 规范成 LF，而该脚本要求 BOM+CRLF+纯 ASCII，否则 Windows PowerShell 5.1 按 ANSI 代码页解码时吞掉换行；副本测试先红（`tests/input-zoom-install.test.js:49` 报 46 !== 13），修复后包内副本与工作树逐字节相同（6445 字节、166 CRLF、带 BOM）。
- 独立审包（只读、带执行权限）实际解包 411 条目并复核：ZIP 与 entry 双指纹一致；403 个文件逐字节相同、8 个仅行尾规范化、0 个内容差异；两个配方文件与仓库源码 SHA-256 相同；隐私扫描无真名、无本机路径、无未授权邮箱（作者公开的反馈邮箱 4 处逐行对上公开授权，`sdk/components.css` 里与私名词表形近的 base64 片段为已知假阳性）。
- 发布证据：CI run 40981798907 在 `3f1c1f8` 上 completed/success；回下载 Release 附件实测 SHA-256 与本地包一致（`5af1595e…bd634b2`）；市场 PR #142 当前 head `173ce1d` 的 validate-pr success。
- 未做：安装/升级实机验证、多屏与全屏切换、原生询问十分钟超时取消、旧卡迟到提交、同一宿主内多道原生询问并发的边界。

## 2026-10-30 原生 Ask 工具回包与失败恢复（0.1.47-dev.2）

- 定向命令：`node --experimental-vm-modules --test tests/app-tool.test.js tests/card-handoff.test.js`，**91 通过 / 0 失败 / 0 跳过**。`node --check index.js`、`node --check lib/card-handoff.js` 均通过；未运行全量测试。
- 新回归在 App 装配前包装原生 ask 模拟宿主 inflight；旧实现于工具返回时 inflight 为 1，新实现回包时为 0、下一轮 timer 才开始等待真实答复。测试同时保留显式 drain 检查，不能只测 execute 自身的 Promise 是否结束。
- 失败覆盖：模糊发送超时不重试且保留原题作答；明确拒绝保留 failed 回执；错误 askId/跨会话不可读；重载后 sending 归未确认并恢复提示；内存保底与存储/清理不可用；已确认送达但副本清理失败不报未送达、不阻塞新题；prepared/ready 文案区分。原有同题接管、旧卡迟到拒绝、单多选与长说明回传均仍通过。
- dev.2 实机追加（2026-10-30，作者重载后）：① 缺失测试模板造成明确 show_failed，同题原生回退工具正常返回；随后计时 **35.1 秒**未作答，之后“展示正常回传验收”成功回到原会话。② 正常模板发卡并绑定，故意暂不写解锁数据；作者截图确认仍在等待绑定且不可作答后，先写 `{askId,ready:false,fallback:true}`，用原题及原卡编号执行 user_reported_unusable 接管，工具正常返回；原生提交“接管正常回传成功”，结果回到原会话。故障是验收注入，不算配方自发失效；业务配方未改。
- 证据边界：旧卡宿主停用数据写入成功；接管后的 DOM frame 未就绪、保存自检仍是 awaiting_binding，不能以此认定卡片渲染失败，也不能宣称已实测视觉转交提示或旧卡迟到提交。迟到拒绝、失败恢复仍以现有单元测试为证；多屏/全屏、十分钟取消/过期等未完整实测。
- 已知宿主边界：timer0 规避本次新询问拖住自身回包；另一道原生问答未结束时，同一 App 宿主的全局 drain 仍可能阻塞其他工具。此项不能以当前测试通过宣称解决，需要平台侧 detached/回包策略支持。配方源码和已安装配方均未改。

## 2026-10-26 子代理会话不许知意插手：补钩子级回归（未升版本）

- 需求：0.1.42 里两条钩子已经在开头认出子代理会话并直接退出，但只有 `resume-watch.test.js` 覆盖了那个识别函数本身，没有任何用例锁住「钩子真的提前返回」这个行为。重构 before-start 或者挪动那两行判断，删了也没人喊。
- 改法：`tests/app-tool.test.js` 在「子代理会话报错不进账本」之后新增三条，复用现成的 `createContext` harness。① `agent/before-start`：子代理路径返回 `undefined` 且 `modelCalls` 为 0（Ask 预检一次都不花）；同一段带决策线索的 prompt 落到用户窗口仍注入基础引导并跑一次预检，证明跳过是按会话认的。② `messages/post-assistant`：子代理路径不贴卡、不叫速览模型；同一段 720 字正文在用户窗口会跑一次（对照组）。③ 子代理会话里调 `jiegehua_zhiyi_ask`，回 `subagent_session`、`created: false`、不弹球不发问。
- 途中踩到的坑：速览那条一开始红了，不是闸门的事。`resolveFastModel` 要求先有一条配置好的模型，没有就抛 `MODEL_NOT_FOUND`，两条路径都跑不到模型，对照组变成空的。测试里必须 seed `fastTaskModel`，否则钉不住东西。这也顺带说明实机上没配快速档时速览本来就不工作。
- 命令与结果：`node --experimental-vm-modules --test --test-name-pattern="子代理" tests/app-tool.test.js` **4 通过 / 0 失败**（含原有的报错不进账本那条）；`node --experimental-vm-modules --test tests/app-tool.test.js` **69 通过 / 0 失败**（原 66 + 新 3）；全量 `node --experimental-vm-modules --test` **491 通过 / 0 失败 / 0 跳过**。
- 反向验证：临时把 `index.js` 两处 `isSubagentHook(invocation)` 判断改成 `false && isSubagentHook(invocation)`，两条新用例立刻变红（2 通过 / 2 失败）；恢复后复跑全绿。确认这不是写给自己看的瞎子测试。
- 未覆盖：本轮只加测试，`index.js` 逻辑一行没改，不需要重载 App。子代理实机没重新复验（0.1.42 那轮已经看过会话文件里不再出现速览卡）。`provider/before-request` 没加子代理判断是有意的：它只清洗历史里的旧速览卡格式，不追加任何内容。

## 2026-10-26 断点续接：额度用完、欠费、鉴权失效时不再自动续发（0.1.41）

- 需求：用户 2026-10-25 实测反馈，模型撞到限额或欠费时，知意把它当普通断联一并自动续发，反复往同一个窗口里灌「继续哈」，既花钱又推不动。
- 改法：`lib/resume-watch.js` 新增 `classifyResumeBlocker(signal)` 与会话 `blocked` 账；`onAbnormal` 撞上三类时不排队、不等待、不续发，`resolve`、`stuckCandidates`（90 秒卡住兜底）、`progressItems` 全部跳过它；解锁只认 `markRecovered`（真的回上一轮）或 `forget`（用户自己开口）。`index.js` 两条事件入口接上：回合失败信号走 `onAbnormal`，provider 的 `error` 事件只登记封锁（重试期间反复来，不当异常调度）。设置页「断了以后怎么办」补文案。
- 命令与结果：`node --test` **474 项，472 通过 / 0 失败 / 2 跳过**（跳过项为原有；`tests/resume-watch.test.js` 新增 4 条：分类、不排队不续发、撞上欠费不再等、用户开口后解锁）；`cd python && python -B -m unittest discover -p "test_*.py"` **122 通过 / 1 跳过（离屏 Qt）**。发布包核验：`validate-app.mjs --archive` 0 错误（1 条动态依赖静态不可证的通用警告）；暂存目录与解包树逐文件哈希对账 409/409 一致；`--smoke` 未跑（需要 Node 26+，本机 24）。
- 已知边界：① 宿主不生产额度/欠费错误码（查过 1.2.1-beta 的 server bundle），只能认 provider 原文，供应商若只回一句通用文案（如 "Connection error."）仍会按普通断联续一次；判据宁可漏判也不误判。② 「连着接几轮」（`continue-loop`）没动，仍会在失败轮继续推下一句。③ 实机只由用户在本地目录版上验过续接行为，未在空环境从 Release 重装复核。
- 顺手修掉的隐私问题：0.1.40 的公开包里，关机自检探针把本机用户名与计算机名写成了环境变量兜底值，已换成 `process.env.*` 链式兜底；发布前扫描本机用户名与本机路径无命中。
- 补提交：`ui/nav.html` 在 0.1.40 的市场包里，但当时漏了 `git add`，仓库里缺这个文件，本版补上。

## 2026-10-22 排队发送（话单）

- 需求：把旧版「写一句」弹窗借形加回来（用户：旧版解语花有这个功能，新版没加入），再加「一串话逐条发」——群里要的是「预先备一串话，每轮自动发一条，防 ta 自己收工」。
- 改法：新增 `lib/queue-plan.js`（话单状态机，纯逻辑）；`index.js` 接入钩子（`agent/before-start` 判插话即停、`messages/post-assistant` 轮末送下一句）与新桥通道（`/queue/request`·`/queue/state`·`/queue/push`）；`python/app_bridge.py` 加 `_queue` 段与三个端点（`/resume/state` 里顺带带一份 queue 快照，球已经每隔一会儿读它了）；`python/zhujian_app.py` 新增 `QueueInsertPanel`（借旧版 `QueueInsertDialog` 的形，多行输入 + 「每句排 N 轮」）、主面板「排队发送」工具行与状态行、模块级 `bridge_queue_call`。
- 关键判定（三条，都是踩过的坑）：
  ① **第一发不能一律用 `followUp`**。排队语义挂在空闲会话上会等一个永远不会来的轮次结束，表现是「点了没反应」（`index.js` 早有这条注释）。所以第一发按 `session:context` 判 ta 在不在回话：在回话 → `followUp` 排队；说完 → `steer` 直接发。之后每一轮在轮末一律 `steer`。
  ② **多轮不能把 N 句一起排进宿主**：会挤成同一轮里的一串 user 消息。轮数由 App 自己记，轮末才送下一句。
  ③ **轮末有两条信号**（`messages/post-assistant` 钩子 + `turn_end` 事件），相隔毫秒级，必须去重，复用 `shouldJudgeLoop` 那条 3 秒窗口；钩子撞上宿主的 App RPC 并发限制会漏判，所以 `turn_end` 那条兜底不能省。
- 命令与结果：`node --test tests/queue-plan.test.js` **13 通过 / 0 失败**（新增 13 条：轮数归一、写一句、写几句按行拆、同一句 N 轮、空内容与超长拒绝、总轮数超限拒绝、话单按序推进、插话即停、自己发的那句不算插话、pending 期间不送下一句、状态条文案、无会话编号不给建单、总轮数求和）；`node --test tests/continue-loop.test.js tests/send.test.js` **26 通过 / 0 失败**；`node --experimental-vm-modules --test tests/app-tool.test.js` **64 通过 / 0 失败**；`cd python && python -m unittest test_ask_dialog test_resume_dialog test_app_bridge test_queue_bridge` **102 通过 / 0 失败（1 跳过）**（新增 `python/test_queue_bridge.py` 8 条：请求带正文与轮数、类型非法拒收、无正文拒收、取消不需要正文、轮数夹到 1~50、状态推送球上读得到、`/resume/state` 带着 queue 快照、序号递增）；`node --check index.js lib/queue-plan.js tests/queue-plan.test.js` 通过，两个 `.py` 的 AST 通过，未留 `.pyc`。
- 途中踩到并修掉的一个坑：主面板里直接读 `self.ball.queue_panel`，而测试里的 `FakeBall` 没有这个属性 → PyQt6 把未捕获异常变成 `abort()`，整个 python 测试进程直接崩（退出码 0xC0000409，还不带 traceback，看起来像"随机崩溃"）。改法：面板侧一律 `getattr(self.ball, "queue_panel", None)`，同时给 `FakeBall` 补上这个属性。**教训：给球加新面板属性时，测试里的假球要同步补，否则整轮测试会以 native 崩掉的方式收场，看不出是谁的问题。**
- 未覆盖：**实机完全没验**——传音樱的排队弹窗没打开过、话单没真的排过一次、轮末推进、插话即停、关对话后的回执、App 重载后的话单丢失行为都还没跑。传音樱进程在这次重载前正好被关掉了（宿主日志：`传音樱用户关闭（0）`），要手动再开一次才能试。未跑全应用回归，未调付费模型。

## 2026-10-22 输入框面板改成「推荐回复 / 小工具 / 帮我理顺」

- 需求：把朗读页做成常用小功能汇总页，页面重命名放进去；理顺页改名「帮我理顺」；小工具页放理顺页右边；编辑常用仍属推荐回复页（她明确纠正了我把它划进「小功能」的错误）。
- 改法：`ui/suggest-panel.html` 页签换成 `推荐回复 / 小工具 / 帮我理顺`，新增 `tools-page`（`tools-grid` 两列入口格 + `rename-slug` 那一格 + `slug-note` 结果行），朗读的 `voice-list-view` / `voice-reader-view` 整体收进小工具页并加「← 小工具」；头部只剩「编辑常用」「收起」；`ui/assets/suggest-panel.js` 的 `PANEL_PAGES` 改成 `recommend / tools / polish`，新增 `showToolsView(sub)` 管两层与三档高度，`setRenameState()` 改格子上的小字；`ui/assets/suggest-panel.css` 新增格子样式。
- 关键判定：起名那格是复合结构（图标 + 标题 + 说明），改字只能改说明行 `rename-hint`；沿用 `textContent = '起名中…'` 会把整格内容抹平（图标和标题一起没）。`/suggest-panel/rename` 与「还原」链路没动，起名仍然只改面板所在那段对话。
- 命令与结果：`node --experimental-vm-modules --test tests/app-tool.test.js tests/suggest-panel.test.js tests/suggest-panel-ui.test.js tests/polish-panel.test.js tests/polish.test.js tests/session-title.test.js tests/voice-routes.test.js tests/voice-reader.test.js tests/voice.test.js tests/ball-bridge.test.js` **202 通过 / 0 失败**（`suggest-panel-ui` 与 `polish-panel` 各重写/新增用例：头部不再有起名、起名在小工具页里、朗读不再是一级页签且退路留全、页签顺序是 推荐回复 → 小工具 → 帮我理顺）；单跑 `suggest-panel-ui + polish-panel` **14 通过 / 0 失败**；`node --check ui/assets/suggest-panel.js` 通过；本轮改动的临时预览文件用完即删（`ui/__preview-*.html` 已删）。
- 视觉核对：用 Edge 无头把面板 HTML 离屏渲染成 PNG（本机工作台里的 `知意小工具页预览.png`、`知意朗读子页预览.png`），确认三页签排布、入口格两列、图标与说明不挤、「返回小工具」自己占一行。渲染用的是去掉脚本的静态副本，只看排版，不当作实机行为证据。
- 未覆盖：**实机没验**——真面板里的手感（小工具页高度 240 是否合适、朗读子页进出是否顺、起名结果行出现后面板会不会多出滚动条）、宿主重载后 iframe 是否拿到新 HTML、真实模型起的名字是否可用。未跑全应用回归，未调付费模型。

## 2026-10-22 面板头部加「起名」

- 需求：把「重新给这个对话框命名」从传音樱搬到输入框上方的知意面板（用户问放哪儿，给了两个方案，她选了头部小字那版）。
- 改法：`ui/suggest-panel.html` 头部那排加 `rename-slug`（排在「编辑常用」前、「收起」后），头下面加一行 `slug-note` 结果行；`ui/assets/suggest-panel.js` 新增 `renameCurrentSession()` / `undoTypedTitle()`；`index.js` 新增 `POST /suggest-panel/rename`；`lib/suggest-panel.js` 的 `estimatePanelHeight` 基数 90 → 110（多出的是结果行那一行的高度）。
- 关键判定：起名只改面板所在那段对话，用 `panelSessionId()` 报上去的编号，**不走** `pickMostActiveSession` 的「最近活跃那段」。测试里故意把另一段设成 `modified` 更新，钉住这条。
- 顺手修的真 bug：`applySessionTitle` 里记账那段条件写反了（`previousTitle === undefined` 才记，而两个真入口都会传旧标题），导致 `titleUndo` 一条也写不进去，两个入口的「还原」永远报「这段对话没有改过标题」。改成无条件记账，旧标题没读到就记 null。
- 命令与结果：`node --experimental-vm-modules --test tests/app-tool.test.js` **64 通过 / 0 失败**（新增 1 条「面板起名只改面板所在那段对话」）；`node --test tests/session-title.test.js` **12 通过 / 0 失败**（新增 1 条「写入标题要把旧值记下来」）；`tests/suggest-panel-ui.test.js` **6 通过**（新增 1 条头部按钮与结果行）；合跑 `app-tool + suggest-panel-ui + suggest-panel + polish-panel + session-title + ball-bridge + voice-routes` 共 **151 通过 / 0 失败**。`node --check index.js ui/assets/suggest-panel.js lib/suggest-panel.js lib/session-title.js` 通过，本轮改动文件无行尾空白。
- 未覆盖：**面板上实际观感没实机看过**——头部三个小字按钮跟「解语花·知意」在窄面板下挤不挤（已给品牌名加 `min-width:0` + 省略号兜底，但真实宽度没量）、结果行出现时面板会不会多出滚动条、真实模型起出来的名字是否可用。未跑全应用回归，未调付费模型。

## 2026-10-22 输入框面板加第三个页签「理顺」

- 需求：把传音樱的「把话理顺」搬进聊天输入框上方的知意面板（推荐回复、朗读之后第三个页签）。
- 改法：`ui/suggest-panel.html` 加 `tab-polish` / `polish-page`（多行输入框、补充要求、候选方向区、理顺/排队发给 ta/现在就发）；`ui/assets/suggest-panel.js` 的页签切换改成 `PANEL_PAGES` 列表驱动，理顺页走 `POST /polish`、`POST /polish/suggest`、`POST /send`；新模块 `ui/assets/polish-draft.js` 放纯逻辑（请求拼接、锚点判定、回包话术、候选方向过滤）。
- 关键判定：框里还是上一版结果 → 算迭代（带 `previous` + 最初原话 `source`）；用户改过输入框 → 算新原话（两个锚点都不传），后端的安全兜底才拦得住「越捋越不像本人」。
- 命令与结果：`node --test tests/polish-panel.test.js tests/suggest-panel.test.js tests/suggest-panel-ui.test.js` **22 通过 / 0 失败**（新增文件；含一条反向断言「输入栏只能有一个知意按钮、不得再出现 zhiyi_polish 与 startPage」）；`node --test tests/polish.test.js` 7/7；`node --experimental-vm-modules --test tests/app-tool.test.js` **63 通过 / 0 失败**；`node --check index.js ui/assets/suggest-panel.js ui/assets/polish-draft.js` 与 manifest JSON 解析通过。
- 撤回：当天实机否掉输入栏那个 🪄 独立按钮，已撤干净（manifest 第二条 inputStatus、工具 `jiegehua.zhiyi_polish`、`startPage` 那套全删），测试随之改成反向断言。
- 未覆盖：实机观感（面板第三页排版、输入栏是不是回到两个图标）、真实模型出的理顺结果、两个发送按钮是否真的落进当前对话（`/send` 走的是现有链路，本轮没实机点过）。未跑全应用回归，未调付费模型。

## 2026-10-22 输入栏 🌸 按钮做成开关

- 需求：跟表情包那个 🪄 一样，按一下开、再按一下收。
- 改法：`index.js` 模块级 `openSuggestPanels`（sessionId → 打开记录）；工具 `jiegehua.zhiyi_suggest` 里同一会话已有记录时先 `userInteraction.dismiss` 再清记录，否则照旧 show 并记一笔；新增 `POST /suggest-panel/hidden`（只清标记，不关面板），`/suggest-panel/dismiss` 与面板自己的收起按钮同步清；`ui/assets/suggest-panel.js` 在 `visibilitychange(hidden)` 与 `pagehide` 时用 `keepalive` 请求报一声，没 sessionId 就不报。
- 命令与结果：`node --test tests/app-tool.test.js` **45 通过 / 2 跳过 / 0 失败**；新增 1 条「输入栏 🌸 按钮是开关」（第一下 show、第二下 dismiss 且不重复 show、第三下再 show；先报 hidden 再点，应该是打开而不是收起）。测试 harness 的 `userInteraction` 补了 show/dismiss 记录。`node --check index.js` 与 `node --check ui/assets/suggest-panel.js` 通过。
- 未覆盖：实机上收起/重开的手感与草稿保留未验（需本人重载后点两下）；`openSuggestPanels` 是进程内 Map，App 重载会清，跨重载不保留——这是有意的（重载后面板本来就不在了）。

## 2026-10-22 朗读列表在长对话里拿不到最新回复

- 现象（实机截图）：朗读窗列出的是三轮前的三条（549/800/457 字），最上面标「最新」的那条其实很早，最新几轮完全不在列表里。
- 取证：日志 `朗读列表统计` 显示这段会话（600+ 条消息）两次都只 `读到 200 条消息 / 轮次 5 / 列出 4 轮`，`朗读列表末条：透明不是没设样式…`（三轮前）。200 条里只划出 5 轮，正好对应对话开头几轮；`REPLY_HISTORY_LIMIT` 传的 400 被封到 200。结论：`session:history` 给的是开头 200 条，不是最近的。
- 诊断：临时加了 `session:entries` 探测，实测返回 `形状=object 数量=643`，末三条带 `role` 与 timestamp 且落在最近一轮结束时间，说明它给的是全量条目。
- 改法：`lib/voice-replies.js` 新增 `readTimeline()`——优先 `session:entries`，按 `timestamp` 找最新一条，再沿 `parentId` 回溯成当前分支，只保留 user/assistant 两种 role；列表与合成（`resolveSpeakTarget`）都用它，entries 不可用时回落 `sessions.history`。
- 命令与结果：`node --test tests/voice-replies-entries.test.js tests/voice-reader.test.js tests/voice.test.js tests/voice-routes.test.js tests/app-tool.test.js` **101 通过 / 2 跳过 / 0 失败**；新增 `tests/voice-replies-entries.test.js` 2 条（①有 entries 时不走 history、沿 parentId 取到最新一轮、旧分支不进列表；②entries 抛错时回落 history 且列表不空）。`node --check lib/voice-replies.js` 通过。
- 未覆盖：真机上重载后列表是否立刻变新（需本人验收）；entries 在超长会话（上万条）下的耗时未测，当前 lambda 15s 超时，超时会自动回落旧方式。

## 2026-10-22 朗读页收藏按钮

- 范围：`ui/suggest-panel.html`（`#voice-favorite`，默认 hidden）、`ui/assets/suggest-panel.js`（`currentReadClip`、收藏事件、按钮显隐与文案）、`ui/assets/suggest-panel.css`（`.reader-status-actions`）、`tests/suggest-panel-ui.test.js`（新增 1 条）。
- 命令与结果：`node --experimental-vm-modules --test tests/suggest-panel-ui.test.js tests/voice-routes.test.js tests/app-tool.test.js` 94 通过 / 0 失败；`node --check ui/assets/suggest-panel.js` 与本轮 `git diff --check` 通过。
- 覆盖：按钮存在且默认隐藏、点开走 `POST /voice/favorites` 并带上当前 clipId、合成成功前不显示按钮。
- 验证边界：静态用例 + 本地 mock，未调用真实 TTS。收藏的实机行为需在面板里合成一段后点一次，看设置页「语音收藏」是否多出一条。manifest 版本、简介、README 未动。

## 2026-10-22 音色试听按钮

- 范围：`index.js`（新增 `POST /voice/preview`）、`ui/panel.html`（`#voice-tone-preview`）、`ui/assets/panel.js`（`previewVoiceTone()`、按钮状态同步、伙伴行试听按钮）、`ui/assets/panel.css`（`.partner-voice-preview`）、`tests/voice-routes.test.js`（新增 1 条）。
- 命令与结果：`node --experimental-vm-modules --test tests/app-tool.test.js tests/voice-routes.test.js tests/voice.test.js tests/voice-reader.test.js tests/suggest-panel-ui.test.js` 114 通过 / 0 失败；`node --check index.js`、`node --check ui/assets/panel.js`、`node --check tests/voice-routes.test.js` 与本轮 `git diff --check` 通过。
- 覆盖：指定音色确实进了请求（`voice_setting.voice_id`）、同一音色二次点不再出网且 clipId 相同、换音色重新合成、缓存里的音频仍能按 `GET /voice/clip/:clipId` 取回。
- 验证边界：全为本地 mock，未调用真实 TTS。试听功能本身要走真实语音服务，需在设置页实地点一次。manifest 版本、简介、README 未动。

## 2026-10-22 撤掉聊天区右键朗读与「就绪」状态位

- 范围：`manifest.json`（删 `contributes.ui.contextMenus` 与 `inputStatus` 里的 `read-aloud-status`）、`index.js`（删 `jiegehua.read_aloud` 工具与阶段状态写入整段）、`tests/app-tool.test.js`（删 5 条旧用例，换成 1 条反向断言）。
- 命令与结果：`node --experimental-vm-modules --test tests/app-tool.test.js tests/voice-routes.test.js tests/voice-reader.test.js tests/suggest-panel-ui.test.js tests/suggest-panel.test.js tests/ball-bridge.test.js tests/voice.test.js` 142 通过 / 0 失败；`node --check index.js`、`node --check ui/assets/suggest-panel.js`、`node --check tests/app-tool.test.js` 与 manifest JSON 解析通过；`git diff --check` 对本轮改动的 `index.js` / `manifest.json` / `ui/assets/suggest-panel.js` 通过。
- 已知噪声：`tests/app-tool.test.js` 整个文件是 CRLF，对它跑全文件 `git diff --check` 会把每一行都报成尾随空格（既有噪声，非本轮引入）；本轮只核了改动的 `index.js` / `manifest.json` / `ui/assets/suggest-panel.js`。
- 验证边界：全为本地 mock，删除的是入口声明与工具注册，不涉及真实 TTS。App 已重载，inspect `host=on / agent=on (hanako)`；右键菜单与输入栏状态位在重载后应消失，需本人在界面上看一眼确认。manifest 版本、简介、README 未动。

## 2026-10-21 朗读缓存与播放键状态

- 补测（同日追加）：`tests/suggest-panel-ui.test.js` 新增「播放/静音图标是 svg：显隐只能走 toggleAttribute」，钉住四个图标不得再用 `.hidden =` 属性切换（SVG 上不生成 HTML 属性，CSS `[hidden]` 选不中）。命令与结果：`node --experimental-vm-modules --test tests/suggest-panel-ui.test.js tests/voice-reader.test.js tests/voice-routes.test.js` 34 通过 / 0 失败；`node --check ui/assets/suggest-panel.js`、`node --check tests/suggest-panel-ui.test.js` 与本轮 `git diff --check` 通过。

- 范围：`lib/voice.js`（`clipExists`、`clipMetaFile`、`saveClipMeta`、`readClipMeta`）、`index.js`（`voiceFingerprint`、`readClipCacheIndex`、`rememberCachedSpeak`、`readCachedSpeak`，`speakByEntry` 支持 `allowCache`）、`ui/assets/suggest-panel.js`（命中缓存的提示文案）、`ui/assets/suggest-panel.css`（播放键 40→32）、`tests/voice-routes.test.js`（新增 2 条）、`tests/ball-bridge.test.js`（旧断言对齐）。
- 命令与结果：`node --experimental-vm-modules --test tests/app-tool.test.js tests/ball-bridge.test.js tests/ball.test.js tests/ball-ask-watch.test.js tests/voice-routes.test.js tests/voice.test.js tests/voice-reader.test.js tests/suggest-panel.test.js tests/suggest-panel-ui.test.js` 175 通过 / 0 失败；对 `index.js`、`lib/voice.js`、`ui/assets/suggest-panel.js`、`tests/voice-routes.test.js`、`tests/ball-bridge.test.js` 运行 `node --check`，对本轮改动文件跑 `git diff --check`，均通过。
- 新增用例：同一段话二次合成不出网（合成请求数仍为 1）、clipId 与逐词时间戳照旧返回、缓存里的音频仍能按 `GET /voice/clip/:clipId` 取回；改语速后不命中缓存且 clipId 不同。
- 验证边界：缓存命中与失效路径均用本地 mock，没有调用真实 TTS。App 已重载，inspect `host=on / agent=on (hanako)`；**缓存命中未经真实合成链路验收**，需在面板里对同一段话连点两次确认第二遍直接出（提示会写「这段以前合成过」），并在改语速后确认重新合成。版本、简介、README 未动。

## 2026-10-21 朗读专注阅读页与词级播放器

- 范围：`ui/suggest-panel.html`、`ui/assets/suggest-panel.js`、`ui/assets/suggest-panel.css`、新增 `ui/assets/voice-reader.js`；`tests/voice-reader.test.js`、`tests/suggest-panel-ui.test.js`、`tests/voice-routes.test.js`。覆盖选中后独立阅读视图、自绘播放器控件、MiniMax 时间戳路由回传、词与原文标点对齐、标点/换行/表情不稀释时间戳覆盖率、缺少或覆盖不足时完整显示原文；并静态核对列表响应序号守卫、阅读区跟随高亮词滚动及音量滑条填充。
- 命令与结果：`node --experimental-vm-modules --test --test-concurrency=1 tests/voice-reader.test.js tests/suggest-panel-ui.test.js tests/voice-routes.test.js` 31 通过 / 0 失败；分别对 `ui/assets/suggest-panel.js`、`ui/assets/voice-reader.js`、`tests/suggest-panel-ui.test.js`、`tests/voice-reader.test.js`、`tests/voice-routes.test.js` 运行 `node --check`，均通过；本轮源码与测试文件的 `git diff --check` 通过。
- 验证边界：全部使用本地 mock，没有调用真实 TTS。App 已从当前磁盘代码重载，inspect 为 `host=on / agent=on (hanako)`；朗读页的实际布局与试听仍待本人在输入栏面板点验。版本、简介、README 未动。

## 2026-10-21 朗读入口移入输入框多功能面板

- 范围：`suggest-panel.html/js/css` 增加「推荐回复 / 朗读」切页；朗读页按 `hana.inputPanel.getContext().sessionId` 取当前对话最近 8 条回复，点某条后调用现有 `/voice/speak` 与 `/voice/clip`，用 Blob URL 显示原生音频控件；面板页切换时调整高度、切会话时清掉旧音频；移除 manifest 的回复末尾朗读 `messageActions`，保留选中文字右键菜单；`resolveSpeakTarget` 依据稳定会话编号补取 `agentId`，确保面板朗读跟随当前伙伴音色。收到截图反馈后修正常用回复胶囊被 Flex 压窄并省略的问题，改为完整换行显示；`estimatePanelHeight` 纳入页签和多条常用回复的空间。
- 命令与结果：完整相关测试 `node --experimental-vm-modules --test --test-concurrency=1 tests/suggest-panel-ui.test.js tests/suggest-panel.test.js tests/voice-routes.test.js tests/app-tool.test.js` 102 通过 / 0 失败；布局修正后重跑 `tests/suggest-panel-ui.test.js tests/suggest-panel.test.js`，11 通过 / 0 失败；对相关 JS 运行 `node --check`，manifest JSON 解析通过。
- 验证边界：未由小花调用真实 TTS API；设置页测试播放器证明 Blob 播放路线可用，但新输入面板尚未实机点验。布局修正后 App 已再次从磁盘代码重载，`inspect` 为 `host=on / agent=on (hanako)`，但当前仍未完成新输入面板的实机点验。需在面板切到「朗读」并点一条回复确认合成及播放器；自动播放若被拦，会显示手动播放控件。版本、简介、README 未动。

## 2026-10-21 聊天区选中文字右键朗读与阶段状态

- 范围：`manifest.json` 的聊天选区右键菜单与纯显示朗读状态项；`index.js` 复用朗读工具，在输入栏显示准备、合成、结果阶段；修正 `sessionPath` 到稳定 `sessionId` 的映射（复用 `resolveSessionIdByPath()`）；加入缺失选区提示、状态写入失败/成功/过期跳过日志、音频字节数/时长估计/音频头标记诊断；`tests/app-tool.test.js` 覆盖菜单声明、选区优先与伙伴音色、消息行旧行为、成功/失败状态、空选区、缺失选区及路径映射到不同的稳定会话编号。
- 命令与结果：`node --experimental-vm-modules --test --test-name-pattern='context-menu|chat selection|read-aloud reports synthesis failure|empty right-click' tests/app-tool.test.js` 5 通过 / 0 失败；`node --check index.js`、`node --check tests/app-tool.test.js` 与 manifest JSON 解析通过。
- 验证边界：本地 mock 成功/失败响应，未由小花调用真实 TTS API。本人 19:20 的实测日志显示三阶段 `inputStatus.set` 均成功，TTS 回 18,132 字节、时长估算 2,267ms；19:48 重测仍无声，但状态三阶段仍全部成功，音频回 17,844 字节、`ID3` 头、时长估算 2,231ms。本人确认「语音服务」测试音频的播放器手动点击后能听见。代码对照发现 App 测试播放器使用 Blob URL，而宿主 ChatTranscript UI action helper 使用 `Audio(data:audio/mpeg;base64,...)`，并静默吞掉 `Audio.play()` 拒绝。桌面 `/desktop` 会重定向到 `/pad`；`pad.html` 加载的 CSP 设置 `default-src 'self'`，未声明 `media-src`，因此 `data:` 音频源被回退规则阻止。MDN 说明 `media-src` 缺失时会回退至 `default-src`（https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/media-src）。这是宿主 renderer 策略与播放实现的冲突，仍未捕获控制台 violation；App 本身不改宿主包。新增日志只记阶段、来源、序号、字节数、时长和安全头标记，不记正文、完整路径或原始音频。最新版已重载，inspect `host=on / agent=on`。版本、简介、README 未动。

## 2026-10-20 Ask 卡片回传核验修正

- 范围：`recipes/zhiyi-ask/SKILL.md`（第 4 条重写）、`skills/zhiyi-ask-handoff/SKILL.md`、`index.js`（`CARD_RESOLVE_TOOL` 工具描述）、`lib/ask-guidance.js`（引导语）、`recipes/zhiyi-ask/assets/ask.card.html`（`yes()` / `unwrapOptions()` / `pullData()`）、`tests/ask-handoff-prompt.test.js`（新增 3 条）、`tests/card-template.test.js`（补 3 条、改 1 条旧断言）。
- 背景一（回传核验）：用户在 Ask 卡里选完并点确认发送，事件带完整 payload 回到原对话，但伙伴因 `ui_inspect` 回 `UI_INSPECT_CARD_NOT_FOUND` 而误判成没收到，扔掉有效选择。病根是把 `ui_inspect` 当成来源核验硬门槛，而 `resolve_card` 本就是更强的裁判。
- 背景二（卡片不可点）：用户报「一直显示正在与原对话绑定」，实为四个坑叠加——宿主把 host data 的 `ready` 存成字符串 `"true"`（模板只认布尔）、`options` 被包成 `{item:[...]}`、调用方自己多包一层 `item`、以及 `data.onChange` 根本不响（必须主动去拉）。
- 命令与结果：`node --test tests/card-template.test.js` 12 通过 / 0 失败；`node --test tests/ask-handoff-prompt.test.js tests/card-handoff.test.js tests/card-template.test.js` 全绿；`node --experimental-vm-modules --test tests/app-tool.test.js` 61 通过 / 0 失败；`node --check index.js lib/ask-guidance.js` 通过。
- 覆盖边界：本轮只改规则文本、工具描述、引导语与卡片模板，`lib/card-handoff.js` 的 `resolve` 逻辑未动。**实机复验分两段**：① 选项可点已由用户确认（此前两张卡选项全灰）；② 事件回传的最终验收——用户点「确认发送」后回看 `resolve_card` 是否接住，尚未完成。旧卡不热更新。版本、简介、README 未动。

## 2026-10-20 面板按 UI 偏好重做

- 范围：`ui/assets/suggest-panel.css`（整块重写：配色、字体、圆角分档、按钮三档、滚动条）、`ui/suggest-panel.html`（标题改「解语花·知意」+ 手绘花枝 SVG）、`ui/assets/suggest-panel.js`（文案改「想一下…」「发好了 ✓」）、新增 `ui/assets/fonts/lxgw-wenkai.woff2`。
- 命令与结果：`node --test tests/suggest-panel.test.js tests/suggestions.test.js tests/recommendation.test.js tests/recommendation-config.test.js` 39 通过 / 0 失败；`node --experimental-vm-modules --test tests/app-tool.test.js` 61 通过 / 0 失败；`node --check ui/assets/suggest-panel.js` 通过；字体文件已确认存在于 `ui/assets/fonts/`。
- 未覆盖：真实桌面验收（文楷标题实际渲染、背景铺满不再透明、按钮层次）未实机确认。版本、简介、README 未动。

## 2026-10-20 面板铺满 + 常用回复面板内可管

- 范围：`ui/suggest-panel.html` + `ui/assets/suggest-panel.js` + `ui/assets/suggest-panel.css`（整块铺满、编辑态增删改常用回复）、`index.js`（新增 `POST /suggest-panel/quick-replies`）、`lib/suggest-panel.js`（高度估算加余量与编辑态行）。
- 命令与结果：`node --test tests/suggest-panel.test.js tests/suggestions.test.js tests/recommendation.test.js tests/recommendation-config.test.js` 39 通过 / 0 失败；`node --experimental-vm-modules --test tests/app-tool.test.js` 61 通过 / 0 失败；`node --check index.js lib/suggest-panel.js ui/assets/suggest-panel.js` 通过。
- 未覆盖：真实桌面验收（面板与宿主容器同色无透明缝、空态文字不再被裁、编辑态增删改落盘）未实机确认。版本、简介、README 未动。

## 2026-10-20 面板改两段式（常用回复 + 生成按钮）

- 范围：`lib/recommendation-config.js`（`quickReplies`）、`lib/suggest-panel.js`（状态带 `quickReplies`/`panelId`、高度估算）、`index.js`（工具只挂面板、新增 `/suggest-panel/generate`、状态路由实时读常用回复）、`ui/suggest-panel.html` + `ui/assets/suggest-panel.js` + `suggest-panel.css`、`ui/panel.html` + `ui/assets/panel.js` + `panel.css`（设置页常用回复编辑）。
- 命令与结果：`node --test tests/suggest-panel.test.js tests/suggestions.test.js tests/recommendation.test.js tests/recommendation-config.test.js` 39 通过 / 0 失败（新增：常用回复去重/限长/限量、配置归一化、无推荐时会话归属与 panelId 仍保留、高度估算随内容增长且不超上限）；`node --experimental-vm-modules --test tests/app-tool.test.js` 61 通过 / 0 失败；`node --check index.js ui/assets/panel.js ui/assets/suggest-panel.js` 通过。
- 未覆盖：真实桌面验收（点按钮立刻弹面板 → 生成推荐 → 改字 → 发出；常用回复按钮）未实机确认；生成推荐这条真实模型调用未在本轮触发（由用户在面板里点按钮触发）。版本、简介、README 未动。

## 2026-10-20 推荐面板跟设置打通 + 输入栏按钮开关

- 范围：`lib/recommendation-config.js`（`inputButton`）、`lib/suggest-panel.js`（候选带方向、上限四条）、`index.js`（显隐同步、设置保存后同步、`session_created` 合流、面板结构变更）、`ui/panel.html` + `ui/assets/panel.js`（新开关）、`ui/assets/suggest-panel.js` + `suggest-panel.css`（去复制、加方向标签）。
- 命令与结果：`node --test tests/suggest-panel.test.js tests/suggest-banner.test.js tests/suggestions.test.js tests/recommendation.test.js tests/recommendation-config.test.js` 44 通过 / 0 失败；`node --experimental-vm-modules --test tests/app-tool.test.js` 61 通过 / 0 失败；`node --check index.js lib/suggest-panel.js lib/recommendation-config.js ui/assets/suggest-panel.js ui/assets/panel.js` 与 manifest JSON 解析通过。
- 修过的两处回归：`app-tool` 的「自动续接」用例曾因另起一个 `bus.subscribe` 顶掉原有续接订阅而失败（mock 的 subscribe 只保留最后一个 handler），改为合进原订阅后恢复 61/61；`inputStatus.set` 曾在 App 加载过程中调用导致装载报 `has no declared input status item` 并中断重载，改为延后 2 秒调用后重载成功。
- 未覆盖：真实桌面验收（设置页开关 → 输入栏按钮显隐 → 新会话也生效）未实机确认；面板方向标签与设置勾选的对应只做了纯函数层校验。版本、简介、README 未动。

## 2026-10-20 推荐语改自绘面板（inputPanels）

- 范围：新增 `lib/suggest-panel.js` + `tests/suggest-panel.test.js`（7 条）、`ui/suggest-panel.html` 与 `ui/assets/suggest-panel.js` / `suggest-panel.css`；`index.js` 的工具 `jiegehua.zhiyi_suggest` 改为挂面板并加 `GET /suggest-panel/state`、`POST /suggest-panel/send` 两个路由；`manifest.json` 加能力词 `app/input.panels`。
- 命令与结果：`node --test tests/suggest-panel.test.js tests/suggest-banner.test.js tests/suggestions.test.js tests/recommendation.test.js` 36 通过 / 0 失败（覆盖候选归一化与上限三条、面板状态读写、跨会话不串内容、面板高度取值）；`node --experimental-vm-modules --test tests/app-tool.test.js` 61 通过 / 0 失败；`node --check index.js lib/suggest-panel.js ui/assets/suggest-panel.js` 与 manifest JSON 解析均通过。
- 未覆盖：真实桌面验收（点输入栏按钮 → 输入框上方挂出板子 → 点「发这句」→ 伙伴接话）需用户批准 `app/input.panels` 权限后实机确认；面板挂载失败退回横幅的降级路径未实机触发。版本、简介、README 未动。

## 2026-10-20 输入栏推荐按钮与推荐横幅

- 范围：新增 `lib/suggest-banner.js`（横幅构造纯函数）与 `tests/suggest-banner.test.js`（8 条），`index.js` 新增工具 `jiegehua.zhiyi_suggest`，`manifest.json` 声明 `contributes.ui.inputStatus` 与能力词 `app/input.status`。
- 命令与结果：`node --test tests/suggest-banner.test.js tests/suggestions.test.js tests/recommendation.test.js` 27 通过 / 0 失败（覆盖按钮上限 3、标题按字符数截断到 40 且带省略号、注入用完整原文、横幅正文 ≤200、字符串形式建议与空项过滤）；`node --experimental-vm-modules --test tests/app-tool.test.js` 61 通过 / 0 失败（index.js 装配与相邻回归）；`node --check index.js`、`node --check lib/suggest-banner.js` 与 manifest JSON 解析均通过。
- 未覆盖：真实桌面点击（输入栏按钮 → 横幅 → 点一条发出去 → 伙伴接话）需用户在设置里批准「在输入栏显示按钮和状态」后实机验收；宿主横幅按钮点击的 bus 事件名未在公开契约中找到，故未实现「换一批」按钮。版本、简介、README 未动。

## 2026-10-19 移除「等 ta 说完再发」整块

- 删除范围：`QueueInsertDialog` 类、主面板 `queue_tool` 工具行与「写一句」、`_open_queue_insert`、球的拖动跟随与关窗联动、`bridge_polish_call` 的 `rounds`、`index.js` 的 `queueLoop` 状态机与 `queue`/`queue-cancel` 两个 kind、`lib/queue-loop.js`、`tests/queue-loop.test.js`，以及 Python 四处用例。`followUp` 投递能力与捋一捋窗的发送/排队保留。
- 命令：`node --test tests/*.test.js` 353/353 全绿；Python 目录 `python -m unittest test_ask_dialog test_resume_dialog test_app_bridge` 88 项通过、1 跳过；`zhujian_app.py`、`app_bridge.py`、三个测试文件 ast 通过。
- 离屏复核：主面板渲染无「等 ta 说完再发」行且无空白缺口，`ZhujianMenu` 不再有 `queue_tool`，模块不再导出 `QueueInsertDialog`；App 已正式重新加载、球进程重启为新代码。
- 未覆盖：全量 Python 套件、真实桌面点击验收、宿主原生排队的实机对照。历史与恢复步骤见项目根 `已移除功能记录.md`。版本、简介、README 未动。

## 2026-10-19 快速档真实成功确认与结果提示

- 13:05:35真实调用账确认快速档实际模型为openai-codex/gpt-6-luna，状态ok，耗时3595ms，输入92/输出48 token，reasoningTokens为null。确认此前测错模型修复后新调用成功，但不能倒推旧服务商错误的唯一原因。界面显示0而账本缺思考用量，因此不把0当作已关闭思考的证明。
- 提示修正：后端effort保留原值，前端明确“测试通过”，将3595毫秒呈现为3.6秒；off文案只表示“已请求关闭”，默认文案“使用模型默认档”。仅正数思考用量显示具体数量，不将接口0解释为未思考；未改实际调用档位或模型。
- 补整模块DOM结果显示两场景，先在完整可用模型fixture复现旧提示导致2个断言失败（早期fixture缺目录引发按钮禁用不算业务复现）。修复后 `node --experimental-vm-modules --test --test-name-pattern='panel ES module|panel full-module|fast-model test|fast-model follow' tests/app-tool.test.js`：18/18通过，0跳过；index.js与ui/assets/panel.js语法检查通过。不运行全应用回归；本轮尚未额外发模型请求。

## 2026-10-19 快速档测试误用已保存模型

- 原始证据：12:55多次快速档测试实际调用MiniMax；后续一次才调用6luna并报APP_MODEL_PROVIDER_ERROR。同分钟6luna其他短任务有成功记录，不能判断模型整体不可用；泛化错误与附近HTTP2警告不能直接归为同一请求根因。
- 确认代码问题：测试路由将界面modelRef作为resolveFastModel的fallback，库却优先读取已保存fastTaskModel。新增三条装配路由测试：保存MiniMax但当前选6luna、当前选跟随Ask、当前选已删除模型。修前3/3失败，前两条实际调用旧模型，第三条竟然成功。
- 修复：resolveFastModel增加useStored选项，默认true保持正式任务语义；测试路由明确false，跳过已保存快速模型。目录查找结果必须与所选provider/model一致，防止resolveAskModel回退当前模型。测试不落盘、不改用户设置。
- 命令：`node --experimental-vm-modules --test --test-name-pattern='fast-model test|fast-model follow' tests/app-tool.test.js`：3/3通过；`node --test tests/fast-model.test.js tests/length-summary.test.js tests/session-title.test.js`：47/47通过。`node --check index.js`及`node --check lib/fast-model.js`通过。未全应用回归。
- 正式管理入口重新加载成功。真实6luna调用待验：卡片describe_elements返回Unknown UI action，Computer Use只取得无目标控件的窗口树，未绕过UI通道或猜坐标；已请在设置界面选6luna后点测试，以实际调用账验证。尚无本轮真实模型成功证据，不能宣称此前服务商失败解决。版本/简介/README未动；源码与测试改前已专项备份核SHA-256。

## 2026-10-19 不用管返回后一级面板右侧裁切

- 现场截图：工具卡片右边与按钮被同一边界截断，顶部目标说明、底部改名反馈均为未省略长单行。普通标题切页与五行目标菜单打开后切页未复现相同裁切；不能宣称断联页切换是必要触发条件，也未据此判断提醒本身是否误报。
- 增加长标题快照在主区隐藏时到达、点击不用管成功后返回的完整链路。修前真实断言失败：main_view宽776 > viewport宽304；独立长标题在切页前更新也可撑宽，因此定位为单行文本最小宽度传到滚动内容。底部反馈携带长标题亦需独立防护。
- 修复：只处理一级主面板的目标说明与反馈行，水平尺寸策略Ignored；显示按外框内宽与视口宽的较小值省略，tooltip保留全文。目标状态、存储标题、改名请求与反馈来源不截断；没有改提醒触发或不用管协议。
- `PYTHONDONTWRITEBYTECODE=1 QT_QPA_PLATFORM=offscreen python -B -m unittest test_resume_dialog test_ask_dialog`：55项中54通过、1个可选截图用例因未指定预览目录跳过。含隐藏时长目标/改名反馈到达→不用管→主区恢复、反馈独立撑宽，以及上轮旧版内嵌菜单和无闪动回归。两个修改文件ast.parse通过，目录无.pyc。改前四文件专项备份并核SHA-256。
- 另以合成中文长标题生成工作台“传音樱旧版恢复验收/不用管返回-长标题.png”，实际内容宽304、视口304、面板344。未全应用回归、未访问真实会话正文、未调用模型或发送真实消息；真实桌面同场景待关闭重开传音樱后验收。版本/简介/README不动。

## 2026-10-19 一级面板滚动条周期闪动

- 改前离屏复现：内容不变，连续三次 _sync_size 产生面板高度事件 `[324,522,324,522,324,522]`，对应 adjustSize 先缩、_fit_to_content 再撑回。新增稳定性断言修复前失败；长内容真实滚动用例原本通过。
- 修复仅分流 _sync_size：主视图可见时直接 _fit_to_content，其余（续接专页）保留 adjustSize。未改滚动条策略、宽度、旧版目标样式或刷新频率。测试进一步监听面板、视口尺寸和滚动条显隐，三轮不变内容同步均无事件；420px封顶的长内容仍可滚动，候选与推荐不重叠。
- 运行范围：Python目录设置 `PYTHONDONTWRITEBYTECODE=1 QT_QPA_PLATFORM=offscreen`，`python -B -m unittest test_ask_dialog test_resume_dialog`：53项中52通过、1跳过（可选预览产物用例未指定输出目录）。覆盖一级面板/Ask及直接受影响的续接专页，不是全应用回归。两个修改文件 ast.parse通过，目录无.pyc。改前四文件已专项备份并核SHA-256。
- 真实桌面闪动消除仍需关闭并重新打开传音樱确认，离屏测试不等同实机。未重启Hana、未调用模型、未向真实对话发消息、未发布；版本、简介、README未动。

## 2026-10-19 一级目标选择恢复旧版

- 参照旧版工作台源码的 TargetMenu 样式与内嵌结构；仅恢复样式和主面板展开方式，不回滚 App 请求、sessionId 匹配、modified 时间兼容及候选缓存。当前目标 QSS 与旧版逐字对比相同。
- 改前留存四文件备份并核 SHA-256；原浮层三条定向用例通过，仅说明原有结构符合旧测试，不作为视觉满意证据。恢复内嵌后新增非覆盖断言实际失败：目标菜单底边438，推荐区顶边262，重叠177px。停用 _fit_to_content、重新激活布局无效，父对象归属核对正确；原位置移出再插回该菜单布局项后推荐区恢复向下排列。仅在目标变化的延迟排布中采用此措施，保留顺序与显隐。
- 命令：python 目录设置 `PYTHONDONTWRITEBYTECODE=1 QT_QPA_PLATFORM=offscreen`，运行 `python -B -m unittest test_ask_dialog`：25/25通过、0跳过。覆盖旧版内嵌结构和选中样式、五条候选不重叠、后续推荐区不覆盖、固定/自动请求与收起、反复展开与切换，以及同模块直接相邻界面回归。两个修改 Python 文件 ast.parse 通过，目录无 .pyc。
- 离屏合成数据截图位于工作台“传音樱旧版恢复验收”，显式加载本机中文字体仅用于预览；截图目标底边408、推荐区顶边418。独立只读复核无阻断项。离屏验证不等于真实桌面验收，运行中的 Python 球需关闭重开才能加载源码；本次未重启 Hana、未调用模型或向真实会话发送消息、未全应用回归、未发布。版本/简介/README未改。

## 2026-10-19 推荐开关与状态文字矛盾

- 实际基线：截图选中传音樱，状态写已关闭；panel.js的renderRecommendationBehavior仍比较display==='card'，后端规范值已为ball/off。未读取或改写生产设置，不把单个截图当作保存失败证据。
- 先加整模块行为测试：GET返回ball时选中与文字一致；关闭→350ms自动保存→回显关闭；开启→保存PUT携带ball→响应后回显开启。修复前首次加载和保存开启两个子场景均得到已关闭，确认复现；关闭场景正常。
- 修复仅将开启判定改成ball；测试同时复验现有续接整模块交互，不改保存协议、次数或用户配置。
- 命令：`node --experimental-vm-modules --test --test-name-pattern='panel ES module|panel full-module|recommendation display setting' tests/app-tool.test.js`：14/14通过、0跳过。`node --test tests/recommendation-config.test.js`：7/7通过。无付费模型、未全应用回归；测试使用模拟接口与DOM，生产页面重新打开仍待反馈。

## 2026-10-19 断点续接整体策略与条件界面（本地验证通过，实机待验）

- 基线：App清单0.1.39，已有大量其他未提交修改，不回滚、不动版本/简介/README。改前14个直接相关文件及2个发送路径文件已复制到工作台专项备份目录并逐文件SHA-256比对通过。10-18默认enabled=true、球一级有“暂无待接”常驻入口；自动发送后立即noteResumeFailed是待修路径，不能把旧离屏截图或旧70/65测试计入本轮验收。
- 当前约定：整体开关默认关闭；开启默认手动。总关不检测/不发/不显示，撤提醒与未发送任务。手动无球安静、有球才弹操作页；自动不依赖球，按窗口独立计数，有球仅一级面板临时状态，不主动展开；达到上限且最后一次判定仍未恢复才弹。无球上限后安静停止，设置可查结果。恢复清对应窗口、正常新消息另起故障轮；发送成功不清零。总关不误停正常聊天循环。
- 接口验收：/resume-config的enabled/autoResume/maxConsecutive为统一设置；/resume/progress全量替换临时状态，携带开关与上限；空任务不占位。球重启/应用重载同步设置，不重放旧按钮动作。关闭与异步名单读取/发送排队并发时，过期决定不得触发新的发送；已经交给宿主的请求不能声称可撤回。
- 安全边界：只跑续接与直接相邻Ask/循环/桥测试，不跑全应用回归、不调用付费模型、不实际向对话发送继续哈、不启动桌面试验窗；显示预览使用离屏合成数据。需要实机恢复/误报观察的场景单列待验。
- 验收矩阵：总关×球开关；手动×球开关；自动×球开关；多窗口独立上限；最后一发恢复与失败；发送拒绝；关闭并发取消；恢复撤临时状态；设置保存失败与计数保留；球旧动作不重放；Ask选项和补充不丢；开关开/关/禁用配色及长来源/错误下底部按钮稳定。下述为模拟接口与离屏覆盖，不等同于桌面端到端实测。
- 最终Node命令：`node --experimental-vm-modules --test tests/resume-watch.test.js tests/app-tool.test.js tests/continue-loop.test.js tests/send.test.js tests/voice-routes.test.js tests/ask.test.js tests/card-template.test.js tests/ball-ask-watch.test.js tests/card-handoff.test.js tests/ball-bridge.test.js tests/ball.test.js`：188/188通过、0跳过。`--experimental-vm-modules`不能省，否则整文件ESM用例会跳过；8个子场景实际执行完整模块启动、单次开关请求、最大次数单字段保存、失败恢复、全窗口进度等。不是全应用回归。
- 最终Python命令：python目录设置`PYTHONDONTWRITEBYTECODE=1 QT_QPA_PLATFORM=offscreen ZHIYI_RESUME_PREVIEW_DIR=<预览目录>`，`python -B -m unittest test_resume_dialog test_ask_dialog test_app_bridge`：78/78通过、0跳过；四个修改Python文件ast.parse通过，无pyc残留。最后补按钮独立截图后，单独复验`test_resume_dialog.ResumeDialogTests.test_render_requested_previews`：1/1通过。
- 最后局部修正忽略接口的来源校验与循环提醒隔离后，`node --check index.js`通过，并运行`node --test --test-name-pattern='续接|继续哈|不用管' tests/voice-routes.test.js`：5/5通过。未把重复运行数量并入188项。
- 审查收尾：桥嵌套config现在进入同一applyResumeConfig；手动桥与路由都受总开/代次及发送前守卫约束。sendToConversation将beforeSend交给每次busy重试前guard；关闭配置后增加代次、clearAll，不把原任务在关→开后复活。turn_end异步解析后重新检查代次；手动报告不计作自动上限；恢复与忽略仅清同窗口、非loop_confirm提醒。
- 视觉检查：离屏生成手动、自动1/3、上限3/3、空任务隐藏、开关开/关/禁用及长来源/失败预览；另外独立保存三态开关按钮，避免整页滚动位置遮挡。使用测试中文字体不修改产品字体。真实球重开、真实异常是否恢复、同宿主请求拥堵与误报仍待实机观察。
- 保护核对：manifest与本轮改前备份SHA-256一致，版本/简介未改，README无diff。未安装更新、未发布、未push；采用正式重新加载使Node部分生效，运行中Python球须手动关闭重开。

## 2026-10-18 续接误报：现场与验证约束

- 修改前现场：宿主日志 `2026-10-18_12-20-10.log` 的 21:44:06.750，同一对话仍有 `message_end stopReason=toolUse`；21:44:07.723 出现“续接用尽，已在传音樱提醒”；21:44:09.338 同一对话 `turn done`。据此确认本次在对话进行中误报。截图同时显示推荐区会话名单超时，不能只凭该提示断言误报唯一原因。
- 已确认代码漏洞：续接复核在名单请求失败时沿用缓存，原逻辑没有区分旧缓存和新证据，可能把旧 modified 当“本轮没有进展”。这与现场一致；原日志未包含该次候选开始时间与复核快照，完整单一因果仍不可追溯，不宣称唯一根因。
- 验证要求：旧名单只允许提供来源名称，不可证明会话无进展；证据缺失/过期先等待，新鲜证据显示有进展则恢复；正常工具中间轮不算结束。必须校验缓存失败与后续恢复的集成路径，不以“新增导出尚不存在”这一失败代替行为复现。
- UI要求：球内独立断点续接视图，来源/原因/状态分清，操作栏稳定；自动与循环配置保留、单独成区，推荐刷新不能穿透。桥上登记请求不等于消息已送达，提示须区分提交与完成；失败保留页面与重试。
- 最终Node验证：`node --test tests/app-tool.test.js tests/resume-watch.test.js tests/continue-loop.test.js tests/card-handoff.test.js`，70/70通过。合成集成场景走App装配、钩子与定时器，覆盖旧索引+名单失败不记卡住、新鲜无进展仍可报告、连续失败freshAt不推进；纯逻辑补缺时间等待。测试输入均为合成数据，首次缺export失败不作为行为复现证据。index与resume-watch语法检查通过。
- Python相关验证：在python目录设 `PYTHONDONTWRITEBYTECODE=1 QT_QPA_PLATFORM=offscreen`，运行 `python -B -m unittest test_resume_dialog test_ask_dialog test_app_bridge`，65/65通过、0跳过（设置 `ZHIYI_RESUME_PREVIEW_DIR` 才执行预览用例）。覆盖专页空态/来源/长内容/失败重试/配置与循环能力、推荐刷新隔离、Ask选项和说明保留，以及桥接口；修改文件ast.parse通过，无pyc残留。
- 视觉复核：离屏fixture显式加载已安装的中文字体，不改变产品字体。首次预览发现滚动区系统灰底与缺字体，修补后复验正常与长来源/失败两张PNG；来源置于长失败信息前，内层滚动、420px上限、底部按钮位置保持。产物在工作台“知意续接界面预览”。
- 交叉复核已完成。未启动真实续接或付费模型，未全应用回归，未人为阻塞宿主名单请求；实机误报是否彻底消失须观察。现有总线正常结束事件已按同会话清旧提醒，本次未增全局清理。另读到设置页无实际元素的旧手动续接处理器（空来源回退最近会话）风险，当前新Qt专页有来源检查，不在本轮扩改该潜在旧入口。

## 2026-10-18 选项与补充说明同时提交

- 修改前基线（App 0.1.39）：球上多选已勾选＋文字会走 custom 分支、舍弃选择；单选点击立即提交，无法随后补充。配方卡“用我的答案”也会舍弃已选项。先增加测试复现：球UI 14项中3项失败；卡片9项中3项失败；桥34项中3失败＋1错误，均对应缺字段或旧交互。
- 修改：两种选择模式都先点选再确认；选项＋说明走 choice＋note；没有任何选项时，文字单独走原 customChoice 路径。卡片单一确认按钮，不再提供会覆盖选择的“用我的答案”；有部分多选时仍校验最少数量。桥校验补充说明类型与500字符限制。保留发送失败后的选择、说明与重试入口。
- Python：`PYTHONDONTWRITEBYTECODE=1 QT_QPA_PLATFORM=offscreen python -B -m unittest test_ask_dialog test_app_bridge`，49/49通过；含界面→HTTP请求中的 choice＋note、失败保留，以及桥端单双选、仅文字、非法说明校验。四个改动Python文件 ast.parse 通过，检查无 .pyc。
- Node：`node --test tests/card-template.test.js tests/ask.test.js tests/card-handoff.test.js tests/ball-ask-watch.test.js`，37/37通过；覆盖单双选＋说明、仅文字、失败重试、数量限制、真实卡片脚本语法、注册器核验和球回传文本。
- 未做全应用回归、未调用付费模型。lib/ask.js与球回传已有choice＋note支持，保留不改；此次只修上游实际提交的互斥，不扩充混用customChoice＋choice协议。全局Recipe通过正式安装确认同步；旧卡不热更新，球需关闭重开，新场景实机仍待验。

## 2026-10-18 Ask 来源标题微调

- 顶部改为动态“伙伴名 ·「窗口标题」”，保留题名单列；缺失伙伴/标题时只显示已有信息。
- 离屏运行 `PYTHONDONTWRITEBYTECODE=1 QT_QPA_PLATFORM=offscreen python -B -m unittest test_ask_dialog`：12/12 通过，覆盖新格式及三种缺失字段组合；未发现 .pyc。首次新增测试复用同一 askId 被界面去重而失败，改用独立 askId 后通过。
- 21:14 收到上一轮球上自定义回答，确认该次回到原会话；回传文本未含多选数组，多选仍未据此验收。发题工具曾30秒超时，但实际题目可作答并回传，不能据工具超时认定未发出。新标题需球重开后再实机检查。

## 2026-10-18 传音樱 Ask 回传与来源标题

- 修改前基线：20:39 发球题，20:40:47 日志记录回传 `APP_HOST_ERROR`；当时 send.js 已把原始错误改成泛化提示，无法从旧日志还原唯一原始原因。当前宿主 1.1.24 的 session:send 对 v2 调用额外校验 `app/session.start-turn`；修改前 manifest 和该 App 权限记录均缺此项，是已确认的阻断条件。标题链路则在 Python 桥写死来源名，未透传真实会话标题。
- 先新增错误 cause、来源字段透传和 Qt 顶部来源标题用例：修改前各失败；修复后相关 Node 测试 `node --test tests/send.test.js tests/ball.test.js tests/ball-ask-watch.test.js tests/app-tool.test.js` 66/66。
- Python 仅相关桥和离屏弹窗两个模块：在 python 目录 `PYTHONDONTWRITEBYTECODE=1 python -B -m unittest test_app_bridge test_ask_dialog`，40/40；ast.parse 通过，无新增 .pyc。Node 修改文件语法检查通过。
- 未做全应用回归、未调用付费模型。新增权限必须经正式更新与本人授权；球重开后再验新题的来源标题与回传，测试通过不替代实机结果。

## 2026-10-18 Ask 卡片排版恢复

- 范围：仅恢复 Recipe 原 CSS 与平铺结构，保留数值、包装数组、缺失标题兼容和单/多选回传。
- `node --test tests/card-template.test.js tests/card-handoff.test.js`：8/8 通过；覆盖普通/包装选项、字符串数值、多选确认数组回传、绑定与拒绝边界，以及防止重新引入本次限高包装。
- 与 Git HEAD 对比：CSS 逐字一致，main 去除标题兼容标签差异后逐字一致。
- Recipe 已经界面确认安装；20:32 核验本会话新卡的真实事件和 resolve_card：四个选项可见、勾选/取消正常、底部输入框与按钮可见，多选三项及补充说明成功回传。仅本次短内容场景通过，不代表任意长内容裁切已解决。
- 未通过：反馈「视觉上滑动还是有点拖沓」。撤回限高滚动布局没有消除这一现象，根因待查，不归咎宿主冻结机制或宣称整体验收通过。旧卡不会热更新。

## 2026-10-18 快速档与 Ask 卡片修复

- 全量：`node --test tests/*.test.js` → **301/301 通过**（含新增 `tests/fast-model.test.js` 9 条）。
- 语法：`node --check` 过 `lib/fast-model.js`、`lib/length-summary.js`、`lib/session-title.js`、`lib/custom-model.js`、`lib/ask-model.js`、`index.js`、`ui/assets/panel.js`。
- 新增用例覆盖：默认带 `off`；模型报 `APP_MODEL_UNSUPPORTED_REASONING` 时脱掉重发且重试留在同一模型；别的错误码不当成“不支持思考”；空正文时同模型加预算重试并带 `reasoningTokens`；两次都空才抛 `MODEL_EMPTY`；自定义直连档不发思考参数；快速档模型的选择与回落。
- 同步修了 `card-template.test.js` 的断言方向：它原先要求模板必须直接用 `snapshot.expiresAt` 比较，而这正是“卡片一出生就过期”的成因。
- **未调用真实付费模型**。三个目标模型（deepseek-flash / MiniMax-M3.1 / gpt-6-luna）关思考是否生效、耗时多少，需要在设置里点「测试一下」实机确认。

## 命令

```powershell
node --check index.js
node --check lib/ask.js
node --check lib/ball.js
node --check lib/card-handoff.js
node --check lib/ask-guidance.js
node --check lib/suggestions.js
node --check lib/recommendation.js
node --check lib/ask-model.js
node --check lib/length-summary.js
node --check ui/assets/panel.js
node --check ui/assets/ask-panel.js
node --check tests/ask.test.js
node --check tests/ask-model.test.js
node --check tests/app-tool.test.js
node --check tests/ball.test.js
node --check tests/card-handoff.test.js
node --check tests/card-template.test.js
node --check tests/suggestions.test.js
node --check tests/recommendation.test.js
node --check tests/recommendation-config.test.js
node --check tests/length-summary.test.js
node --test tests/ask.test.js tests/ask-model.test.js tests/app-tool.test.js tests/ball.test.js tests/card-handoff.test.js tests/card-template.test.js tests/suggestions.test.js tests/recommendation.test.js tests/recommendation-config.test.js tests/length-summary.test.js
$env:PYTHONDONTWRITEBYTECODE = '1'
python -c "import ast,pathlib; [ast.parse(pathlib.Path(p).read_text(encoding='utf-8'), filename=p) for p in ['python/app_bridge.py','python/zhujian_app.py','python/test_app_bridge.py','python/test_ask_dialog.py']]"
python -m unittest discover -s python -p 'test_*.py' -v
node <hana-app-creator>/scripts/validate_app.mjs --dir <app-source-dir> --json
node <hana-app-creator>/scripts/validate_app.mjs --dir <app-source-dir> --smoke --json
```

## 覆盖范围

- Ask 参数边界、推荐/备选项与自定义回答；按语义单选/多选、数量范围、数组答案与重复/伪造选项校验；拒绝、超时、关闭不能变成同意。
- 推荐回复基础纯逻辑：条数与方向映射、提示词的说话人/语言/JSON 约束、额外偏好清理、模型输出解析与大小上限、已知空话过滤；传音樱侧按目标会话编号读取最近 8 条可见文字、跟随本会话模型或使用显式选择的 Hana 模型，传递短时调用凭证，不读取隐藏思考；缺少模型、会话或调用凭证时拒绝静默换模型。展示方式只剩「传音樱内 / 关闭」，旧值 `card` 迁移到传音樱。
- 推荐卡片已于 2026-10-17 下线：`jiegehua_zhiyi_suggest_replies` 与 `jiegehua_zhiyi_send_recommendation` 两个工具不再注册，`lib/recommendation-card.js` 及其测试已删除，`buildRecommendationGuidance` / `appendRecommendationGuidance` / `isCardRecommendationEnabled` 一并移除；球面板在 `enabled: false` 时整块隐藏推荐区。`tests/app-tool.test.js` 保留反向断言，防止以后有人把它们加回来。
- App 工具注册、原会话归属、无球时登记配方卡待办、单/多选卡片绑定与数组作答/取消、数量范围和原生确认卡回退；配方卡脚本模拟验证勾选不提前提交、确认后按数组回传，花球分支不受影响；前端请求失败时保留后端报告的运行中/退出中状态。
- Ask 生成前引导与判断模型：注册 `agent/before-start` 钩子；普通输入不调用判断模型，候选决策输入最多触发一次有时限的模型预检；模型选择、聊天模型目录过滤、结构化结果解析、模型设置持久化与卡片交接提示均有覆盖。
- 浮球进程启动握手、App 专属数据目录、最小子进程环境、按 Windows `USERPROFILE` 推导的 Python 用户包 `APPDATA`、Python 启动器解释器枚举与 PyQt6/QtSvg 导入探测、回环请求令牌、忙碌回退；停止/重启并发、Python 探测期间停止、启动回包与关闭 marker 同批到达时不复活桥接；直接收球时采用 marker→父进程回执→关桥握手，父端无回应时有界退出；极端父端卡顿时 Ask 可返回“结果未确认”错误而非 aborted，但启动超时、等待中断联与传输故障都不把异常当作同意。
- Python 回环服务的令牌校验、问题入队/作答/过期状态机、多选范围校验与数组回传；离屏 Qt 测试验证多选勾选后再确认、数量上限及单选仍即时提交。桥接测试只用标准库；Qt 冒烟测试需要 PyQt6，另检查 Ask 问题/背景/建议分区、推荐标记和右键菜单关闭入口。
- 传音樱新主视觉：离屏 Qt 画布确认透明底樱花枝条资源可加载并实际绘制；该冒烟不替代桌面实机的视觉、拖动与悬停验收。
- Python 全部移植文件语法解析；不会生成 `.pyc`。

## 当前验证记录

2026-10-17（捋一捋按钮行重排）：离屏渲染实测三按钮宽度 97 / 98 / 97，高度与圆角一致，面板可见；Python `unittest` 37/37，无 `.pyc`。截图存过一份目测后已删（离屏无字体，只能看布局）。未在真实桌面看字体渲染后的观感。

2026-10-17（点球不弹面板）：`ball-crash.log` 实录 `AttributeError: 'ZhujianBall' object has no attribute 'ball'`（line 2725 `_toggle_expand`），定位为 `self.ball` 用错对象；修正后离屏调用 `_toggle_expand()` 两次：面板 `visible: True` → 收起正常，无异常。Python `unittest` 37/37，`ast.parse` 通过。未在真实桌面重实验证，需用户重启传音樱后点击确认。

2026-10-17（传音樱崩溃排除）：手动启动 `python zhujian_app.py` 两次（offscreen 与真实桌面平台各一次），均打出 `zhiyi-ball-ready`、无 stderr、`ball-crash.log` 为 0 字节，未能复现用户报告的崩溃；Python `unittest` 37/37、`node --check lib/ball.js` 通过。另：本轮改 import 时一度误删 `json` / `traceback`，已立即改回并复验通过（该失误发生在用户报告崩溃之后，与崩溃无关）。下一步需用户再点一次开关，靠 crash log / 宿主 stderr 日志取证。

2026-10-17（速览把 MOOD 算进原文）：`node --test` 16 个文件 186/186 通过（新增 `stripMoodBlock` 用例：MOOD 区块剥干净、无 MOOD 原样、null 空串）；`length-summary.test.js` 24/24。核实：`collectTextParts` 只收 `type==="text"`，所以 reasoning 本来就不在内；出问题的是写进正文的 `<mood>` 块。未用用户原消息逐字复算 1284 的构成（只做了结构核验）。

2026-10-17（速览插在回复中间）：`node --test` 16 个文件 185/185 通过（新增 `hasToolCalls` 用例：带 toolCall 为 true、纯文本/字符串正文/空为 false）；`length-summary.test.js` 23/23。查了用户实配：`summaryConfig = { enabled: true, minChars: 600 }`，速览卡上写的是 619 字，确实过了 600 的线，所以触发本身合规——真问题是插入位置（带工具调用的中间消息就被误当成结尾）。未实机验证修后是否只在末尾出现。

2026-10-17（循环续接补回）：`node --test`（16 个文件，含新增 `continue-loop.test.js` 6 条与 `queue-loop.test.js` 5 条）184/184 通过；Python `unittest` 37/37；`index.js`、`lib/continue-loop.js`、`lib/resume-watch.js`、`app_bridge.py`、`zhujian_app.py` 语法检查通过，无 `.pyc`。`continue-loop.test.js` 覆盖：轮数收敛、设 N 轮真发 N 轮、刚发完不重复发、收工话先问人、用户接话即停、弱询问词只在句尾算收工。**未覆盖**：index.js 里循环与钩子/桥的接线、球侧新 UI（勾选、轮数、状态行、停止、确认卡）均未实机验证。

2026-10-17（循环排队 + 插话停循环）：Python `unittest` 37/37；`node --test tests/app-tool.test.js tests/send.test.js tests/ball-bridge.test.js tests/polish.test.js tests/queue-loop.test.js` 79/79（新增 `queue-loop.test.js` 5 条：轮数收敛、自发消息不停、同会话插话停、别的会话不影响、无循环不动）；语法检查通过。**未覆盖**：钩子里“补发下一条”的 `queueLoop` 递减路径、真实多轮节奏与插话停止均未实机验证。

2026-10-17（循环排队 + 捋一捋排队钮）：Python `unittest` 37/37 通过（新增 `test_queue_loop_uses_queue_kind_with_rounds`：轮数>1 必须走 `kind=queue` 且带 rounds；`test_queue_request_carries_rounds_and_cancel_needs_no_text`：rounds 收敛到 1~50、`queue-cancel` 不要求正文）；`node --test tests/app-tool.test.js tests/send.test.js tests/ball-bridge.test.js tests/polish.test.js` 74/74；`index.js`、`app_bridge.py`、`zhujian_app.py` 语法检查通过。**未覆盖**：App 侧“每轮说完补下一条”的 `queueLoop` 状态机没有单元测试（在 `index.js` 钩子内），也没有真实多轮实机；未验证循环中途手动插话的行为。

2026-10-17（排队插话弹窗复刻旧版外形）：Python `unittest` 35/35 通过（新增 `test_queue_insert_dialog_queues_instead_of_steering`：点「就这么发」必须走 `followUp`，不能默默变插话）；`node --test tests/app-tool.test.js tests/send.test.js tests/ball-bridge.test.js tests/polish.test.js` 74/74；语法检查通过，无 `.pyc`。**排障记录**：测试进程退出时 0xC0000409，用 `git worktree` 拉 HEAD 对照定位到根因——`close_menu` 在缺少 `queue_insert_dialog` 属性的球对象上抛 AttributeError，PyQt 在槽函数里遇未捕获异常会直接 abort；改成 getattr 后退出 0。未做实机验收：新弹窗布局、目标行、排队与插话的真实投递时机。

2026-10-17（捋一捋排队发送）：Python `unittest` 34/34 通过（新增 `test_polish_request_keeps_delivery_timing`：followUp/steer/缺省三种情况在桥上都不丢）；`node --test tests/app-tool.test.js tests/send.test.js` 38/38；`app_bridge.py`、`zhujian_app.py`、`index.js` 语法检查通过，无 `.pyc`。未做桌面实机验收：三个按钮在 344px 宽下的排布、排队成功提示、真排队与插话两种投递时机都没在宿主里实测过。

2026-10-17（目标切换延迟实锤）：Python `unittest` 33/33 通过（轮询间隔断言改为 2000ms）；`zhujian_app.py` 语法解析通过。实证来自 `panel-diag.log`：18:30:26 push（目标=旧）/ 18:30:32 pick（sess_0mvc7z5bx）/ 18:30:35 pick（sess_0mvc6y2hd）/ 18:30:38 push（目标=新，polishBtn 已变），App 日志 18:30:34、18:30:35 两条 `球目标已固定`。结论：链路通，卡在延迟。乐观更新与 2 秒慢速轮询**未实机验收**。

2026-10-17（断联续接依旧无标题的真病根）：`node --test tests/*.test.js` 共 **256/256 通过**（`resume-watch.test.js` 23/23，新增 5 条：只有 UUID 没路径也能落到同一条会话、两套编号登记别名后收尾能清掉账、别名合并保留续接次数、没标题时用开头句当身份证、连开头也没有时用开窗时间）；Python `unittest` 33/33 通过；`index.js`、`lib/resume-watch.js` 语法检查通过；`zhujian_app.py` 内存 `compile()` 通过，未留 `.pyc`。现场取证：从 `app-data/jiegehua-zhiyi/ball-bridge.json` 取球地址与令牌，读 `/resume/state` 得到 `notice.title` 与 `notice.agentName` 均为空字符串、`sessionId` 是裸 UUID `01a14908-bc69-71c9-b629-2b6e8d424530`，而 `session:list` 里同一条会话的稳定编号是 `sess_…`、文件名带同一 UUID——即“两套编号对不上”的直接实证。顺带收紧了卡住复核：名单里查不到时不记账（以前会把“查不到”当成“没进展”直接判卡住，同一条提醒反复弹）。未覆盖：桌面实机未验收（需重载 App 后等一次真实断联；新版抬头文字要新代码写进桥才能看到）。

2026-10-17（二级弹窗目标行、真病根）：Python `unittest` 32/32 通过（新增 `test_recommend_polling_survives_while_only_subpanel_is_open`：主面板收起 + 子弹窗开着时轮询必须仍在跑且间隔 5000ms；都收起时才停）；`test_ask_dialog.py` 8/8；语法解析通过，无 `.pyc`。取证：球进程 17:47:24 启动（晚于 17:32:32 的代码修改），确认跑的是新代码，问题不在版本；`hideEvent → stop_recommend_polling()` 与 `_open_*_panel → close_menu()` 的先后关系是断管原因。未做桌面实机验收。

2026-10-17（二级弹窗目标栏不更新）：Python `unittest` 32/32 通过（新增 `test_voice_force_push_is_one_shot`）；`app_bridge.py`、`zhujian_app.py` 语法解析通过，`index.js` 语法检查通过，无 `.pyc`。现场取证：读 `/recommend/state` 看到 `request.kind=pin`、`push.target.mode=pinned`，日志里也有两条 `球目标已…` 写入记录，说明后台切换是成功的，坏的是弹窗那一层。未覆盖：三个面板的目标行重绘、朗读列表 forcePush 只做了静态检查与桥级单测，**未实机验收**（需重载 App + 重启球后点一次「跟随最近」和「固定某段对话」）。

2026-10-17（捋一捋没效果）：`node --test tests/polish.test.js` 17/17 通过（新增「提示词不再整段退回」「模型原样返回标 unchanged」两条）；Python 31/31；`lib/polish.js`、`index.js`、`python/zhujian_app.py` 语法检查通过。现场取证方式：从 `app-data/jiegehua-zhiyi/ball-bridge.json` 取球地址与令牌，读 `/polish/state` 看到 `result.ok=true / fellBack=false / text 与原文相同 / model=MiniMax M3.1 Flash`。本轮**未重新跑真实润色**（需用户重载 App + 重启球后自测），也未验证改后的提示词在 gpt-6-luna 等模型上是否真能产出可见改写。

2026-10-17（桥链路编号与模型取用全扫）：`node --test` 14 个测试文件共 171/171 通过（ball-bridge 新增「球重启后序号归零，刷新仍生效」「同场景固定目标仍生效」两条，polish 新增 `providerId/modelId` 变体一条）；`python -m unittest discover -s python -p 'test_*.py'` 31/31；`index.js`、`lib/polish.js`、`lib/ball-bridge.js` 语法检查通过，无 `.pyc`。覆盖：序号倒退不吞请求、模型 ref 变体、配置缓存与退避重试的代码路径。未覆盖：`index.js` 里朗读/续接/润色/标题四条定时轮的倒退处理没有自动化用例（需真实球重启才能验），`readConfig` 的退避重试未做失败注入测试；均未做实机验收。

2026-10-17（捋一捋卡在正在捋）：`node --test tests/ask.test.js tests/polish.test.js tests/recommendation.test.js tests/ball.test.js tests/app-tool.test.js tests/suggestions.test.js` 93/93 通过（polish 新增 3 条模型解析用例）；`python -m unittest discover -s python -p 'test_*.py'` 31/31 通过（新增 `test_bridge_result_keeps_local_request_seq`），四个 Python 文件 `ast.parse` 通过，无 `.pyc`。覆盖：桥回包里 App 侧 seq 不得覆盖本地序号、宿主模型列表为数组与对象两种形状都能选到已配置模型、两处未配时返回 null。未做真实模型调用与桌面实机验收：需重启传音樱 + 重载 App 后实测一次润色。

2026-10-17（推荐区「清空」按钮收窄与按需显隐）：`python -m unittest discover -s python -p 'test_ask_dialog.py' -v` 6/6 通过（新增 `test_clear_button_hides_when_there_is_nothing_to_clear`），`python -m unittest discover -s python -p 'test_*.py'` 30/30 通过，四个 Python 文件 `ast.parse` 通过，未留 `.pyc`。覆盖：初始无推荐时不占位、空状态与报错不显示、真渲染出条目才出现且 objectName 为 `clearBtn`、点清空后重新隐藏。未做桌面实机验收：50px 宽度与隐藏后的行内留白需重启传音樱后看真实面板。

2026-10-17（传音樱主视觉更新）：`python -m unittest discover -s python -p 'test_ask_dialog.py' -v` 5/5 通过；`python/zhujian_app.py` 与 `python/test_ask_dialog.py` AST 检查通过。新用例确认透明樱花枝条 PNG 成功加载，并能在离屏透明画布上实际绘出；未做桌面实机视觉、拖动/悬停或 Hana 重载验收，也未跑全量套件。

2026-10-17（推荐回复只留传音樱）：`node --test tests/recommendation-config.test.js tests/app-tool.test.js` 41/41 通过，`node --test tests/voice-routes.test.js tests/style-refine.test.js tests/recommendation.test.js tests/ball.test.js` 51/51 通过，`node --test tests/suggestions.test.js` 6/6 通过，`python -m unittest discover -s python -p 'test_*.py'` 27/27 通过，三个 Python 文件 `ast.parse` 通过。覆盖：旧值 `card` 迁移到传音樱、展示方式只剩两档、卡片专属配置键被丢弃、两个卡片工具确认不再注册、关闭时球面板收到 `enabled: false`。未运行全量套件（ask/card-handoff/card-template/length-summary/ask-model/ask/voice 等未跑）、未安装 App、未实机验证球面板显隐与真实模型调用。

2026-10-11（v0.1.31，速览设置失败保护与边界说明）：`node --check index.js`、`node --check ui/assets/panel.js`、`node --check tests/app-tool.test.js`、`node --check tests/length-summary.test.js` 通过，manifest JSON 可解析；`node --test tests/app-tool.test.js tests/length-summary.test.js` 38/38 通过，覆盖读取失败时锁定设置/重试入口，以及正文恰好达到阈值时会生成速览。未运行全量套件、App Host 安装或实机界面验收。

2026-10-11（v0.1.30，速览设置控件与文案）：`node --check ui/assets/panel.js`、`node --check tests/app-tool.test.js` 通过；`node --test tests/app-tool.test.js` 20/20 通过，新增设置页阈值步进器、自绘模型选择器、失效旧选择与原文保留文案的静态结构断言。未运行全量套件、App Host 安装或实机界面验收。

2026-10-11（v0.1.29，权限状态只读页）：`node --check index.js`、`node --check ui/assets/panel.js`、`node --check ui/assets/permission-status.js`、`node --check tests/app-tool.test.js` 全通过；`node --test tests/app-tool.test.js` 19/19 通过，覆盖权限查询成功/失败、各状态与未知值映射、主设置页及功能面板声明。未运行全量套件、App Host 安装或实机界面验收。

2026-10-11（恢复基线 v0.1.28）：仅运行 Ask、悬浮球、推荐回复三组定向单测，31/31 通过（`node --test tests/ask.test.js tests/ball.test.js tests/recommendation.test.js`）。这是归档源码恢复后的本地单测基线，不是全量测试，也不代表当前 Hana App Host 实机验收；未安装 App、未调用真实模型。

2026-09-29（v0.1.23，速览单独指定模型）：Node 语法检查通过，Node 测试 84/84。实机已定位根因为 `MODEL_TIMEOUT`（`last-summary-error.json` 实录 `timeoutMs: 20000`），即速览借用 Ask 判断模型 `gpt-6-luna` 时 20 秒仍等不到返回。新增 `GET/PUT /summary-model` 与 `POST /summary-model/test`，设置页在「长回复速览」分区加速览模型下拉与连通测试；`resolveSummaryModelRef` 决定优先级（速览模型 > Ask 判断模型 > Hana 当前）。**速览卡片形态实机仍未通过**，需在设置页选一条快模型后重测。已知待办：把已不在列表的旧选择显式提示而不是静默回落。

2026-09-29（v0.1.22，Ask options 字段说明补全）：Node 语法检查通过，Node 测试 82/82。`ASK_TOOL_SCHEMA.options.description` 补上每项的字段结构（`label` 必填、`detail` 可选）。实测确认调用方在参数说明里看不到每项结构时容易猜错字段名。注意：本次排障的直接原因不在本 App——`tool_call` 转发时把嵌套数组变成 object，导致宿主类型校验先于 App 执行报错；改用 JSON 字符串传 `arguments` 即可通过，同一症状在无关的 `gomoku_suggest_move` 上可复现。

2026-09-29（v0.1.21，速览改为引用块小卡）：Node 语法检查通过，Node 测试 82/82。速览不再改写正文，也不再只存归档，而是以引用块小卡的形式追加到**最后一个正文片段末尾**，保证落在全文最后、不插进正文中间；thinking 与工具片段原样保留。新增 `buildSummaryBlock` / `appendSummaryBlock` 及对应断言（多片段正文、字符串正文、无正文返回 null）。实机需重启 Hana 确认渲染效果与原文完整性。

2026-09-29（v0.1.20，长回复速览不再改写正文）：Node 语法检查通过，Node 测试 80/80。`messages/post-assistant` 钩子不再返回改写后的消息，原文在界面与会话历史里完整保留；简写仍由同一模型生成，与原文一同写入 `long-replies` 归档。删除了改写正文的 `replaceBodyText`/`buildRewrittenBody`/`alreadyRewritten` 及其断言，新增归档同时含原文与速览的落盘测试。**卡片形态尚未施工**：简写目前只存在归档里，没有出现在消息下方；实机需重启 Hana 确认长回复正文不再被替换。

2026-09-27（v0.1.18，Ask 选择与执行授权分界）：Node 语法检查通过，Node 测试 50/50、Python 测试 16/16；App 静态校验 0 错误、1 条 `DYNAMIC_DEPENDENCIES_NOT_PROVEN` 提醒。新增单选、多选、自定义选择回包断言：方案选择可用于继续原任务，但 Ask 回答本身不授权执行外部或不可逆操作；仅当缺少针对具体动作与后果的既有明确授权时，才需另行确认。App 源码与全局安装的 `zhiyi-ask` 配方已同步。隔离运行时 smoke 和真实卸载场景实机验收尚未完成。

2026-09-27（v0.1.17，高影响 Ask 与本地 App 更新护栏）：Node 语法检查通过；Node 测试 49/49、Python 测试 16/16；App 静态校验 0 错误、1 条 `DYNAMIC_DEPENDENCIES_NOT_PROVEN` 提醒。新增覆盖检查 Ask 工具说明、系统提示词及参数描述含有高影响动作后果、备份与替代路径要求，并保留 Ask 不构成破坏性动作授权的边界。隔离运行时 smoke 本轮未执行；实机尚未验证卡面文案在真实卸载场景的表现，且不因此授权卸载或重启。

2026-09-27（v0.1.16，Ask 模式显式校验）：Node 语法检查通过，Node 测试 49/49、Python 测试 16/16；App 静态校验 0 错误、1 条 `DYNAMIC_DEPENDENCIES_NOT_PROVEN` 提醒。覆盖按问题语义显式指定模式、漏填模式时拒绝发卡、数量范围校验、多选数组回传、卡片勾选后确认、悬浮球和原生回退；并覆盖预检模型、系统提示词引导、连通测试及既有单选/拒绝/过期边界。运行时 smoke 未完成：本机 Node v24.16.0，验证器要求 Node 26+。2026-09-27 实机复测发现 Ask 回包为 multiple，但全局已安装的 `zhiyi-ask` Recipe 仍是旧单选模板；已同步全局模板与 App 内源码，旧卡不会热更新，需重启 Hana 后新建卡片复验，当前实机多选尚未通过。

2026-09-26（配方卡交接施工中，未升版本）：App 无球分支改为待办登记、配方发卡交接；含来源卡片编号/原会话核对、选项约束、十分钟过期、重复消费拒绝、自定义答案、原生兜底。Node 32/32 全通过，Python 测试及 App 静态校验此前通过。`show_card.template` 无法从 App 自带 `recipes/` 直接发现；已通过 Hana 审核将 `zhiyi-ask` 单独安装到当前伙伴，extension_manager 显示 host=on、agent=on。卡片模板源码语法已验，**正式 Ask 发卡→绑定→点选→新回合核验→续原任务尚未实机完成**。内存中的待办在 App reload 后会安全失效；多伙伴配方启用和分享版双包安装尚待验收。

2026-09-26（消息流入口查证，未施工）：本机 Hana 0.1050.9 公开 SDK 可用 `contributes.messageRenderers` + `session:send-custom` 展示随对话滚动的卡片（hana-app-creator/SKILL.md「contributes.messageRenderers」）；`sdk.userInteraction.ask` 可阻塞工具直到用户回答（同文「sdk.userInteraction.ask」）。两者之间没有公开的卡片点击应答同一 `ask()` 的契约；`hana.emit` 另起 Agent turn，不能直接视为原工具续接。App 当前保持原生确认卡作为无球分支，但其遮挡问题已实机确认，尚未通过体验验收。补充：以上仅限 v2 App `messageRenderers`/原 Ask 的同一次工具调用接口；Hana Interactive Card/Recipe 的 `show_card` 可在聊天消息流中展示，卡内 `window.card.emit` 会把选择送回原会话并唤醒伙伴（本机 `card-guide/guide.md` §2.1；`solan` Recipe 是已落地例子）。这是一条「结束当前轮、点击后新回合继续」的路线，尚未在知意测试；不能宣称它恢复同一次工具 Promise。2026-09-26 实机卡片探针已通过：`show_card` 在当前会话生成「知意 · 配方卡交互试验」，卡片实例 `c_mui9grym_1_xyfl` 经 `ui_inspect` 确认位于原会话消息流、已挂载；用户点「不挡回复」，卡片发出 `zhiyi_recipe_probe`，事件携带相同实例 ID 与探针 ID，唤醒本会话的新一轮回复。此探针不涉及正式知意 Ask，也不证明原工具 Promise 会被恢复。下一步接入前仍需设计 pending Ask 的身份绑定、过期与重复点击护栏。

2026-09-26（原生确认卡试验，尚未完成）：因输入框上方自定义面板遮挡回复，且宿主「拒绝」和「关闭面板」同走 close 并把待答 Ask 结算为 rejected，无球分支已改回 Hana 原生确认卡。Node 测试 27/27 通过；应用重载日志显示新进程已加载，但在同一对话回合内调用工具两次均报 `RPC peer closed; cannot call callback.tools.execute`，均未展示确认卡，也未拿到用户回答。同日新回合重新取得工具入口后，原生确认卡实际弹出；用户选择「仍会挡住回复」，结果完整回到原会话。结论：原生确认卡没有解决遮挡，当前方案未通过布局验收。当前 manifest 仍为 0.1.10，未标记新方案完成。

2026-09-26（v0.1.10）：无球分支新增输入框上方的知意选择卡；Node 语法及 28/28 测试通过，Python 12/12 通过，App 静态校验 0 错误、1 条动态依赖未证明提醒。Hana 重启后首次因新增声明待审核而未加载，完成应用审核后 Ask 工具恢复。真实 Hana 当前对话实机验收：悬浮球未运行时，知意选择卡成功挂载；用户选「显示正常」，补充「好棒诶！」，两项内容完整回到发起调用的原会话。拒绝、超时和跨会话切换的实机行为本轮未单独测。

2026-09-26（v0.1.9）：右键关球菜单离屏 Qt 测试通过；Python 12/12 通过。关闭动作复用现有退出握手；运行中 Hana 的右键点击、进程退出和 Ask 中途关球仍待实机确认。

2026-09-26（v0.1.8）：Node 语法检查通过、测试 27/27 通过；Python 语法解析通过、测试 11/11 通过（含离屏 Qt 弹窗冒烟）。尚未通过运行中 Hana 宿主的真实 Ask 工具调用、弹窗点击及会话续接验收；需要由用户重启 Hana 后再测，静态/离屏结果不能替代实机验收。

2026-09-25（v0.1.7）：Node `--check` 全通过；Node 内置测试 27/27 通过；Python 语法检查通过，标准库测试 9/9 通过。Windows 子进程依据 `USERPROFILE` 恢复正确的 `APPDATA` 用户包目录，并枚举解释器验证 PyQt6/QtSvg；Hana 实机验收待完成。

2026-09-24（v0.1.3）：Node `--check` 全通过；Node 内置测试 25/25 通过；Python 语法检查通过，标准库测试 9/9 通过；官方 App 静态校验 0 错误、1 条 `DYNAMIC_DEPENDENCIES_NOT_PROVEN` 提醒。固定整页入口已通过静态校验；页面实际挂载仍需在 Hana 中验收。

2026-09-24（v0.1.4）：Node `--check` 全通过；Node 内置测试 26/26 通过；Python 语法检查通过，标准库测试 9/9 通过；`py.exe -3` 实测可导入 PyQt6/QtSvg；官方 App 静态校验 0 错误、1 条 `DYNAMIC_DEPENDENCIES_NOT_PROVEN` 提醒。Python 启动器选择逻辑仍待重启后的 Hana 实机确认。

同日 v0.1.4 修复前环境对比：Python 3.14 能导入 PyQt6/QtSvg，uv 管理的 Python 3.12 未安装 PyQt6；使用 Windows Python 启动器 `py.exe -3` 实测可导入 PyQt6/QtSvg。由于 Hana 实际解析到的 Python 路径无法从桌面截图单独确认，v0.1.4 改为优先使用该启动器；还需用户重启后实机复验。

仍未通过真实 Hana App Host 安装验收：`app/process.spawn` 权限审批、`sdk.network.fetch` 到本机回环服务、PyQt6 桌面窗口，以及悬浮球作答是否可靠返回并续接原工具调用，均待实际运行验证。隔离 UI smoke 也未能运行：环境没有独立 Electron 运行时（需设置 `HANA_APP_ELECTRON`）。模拟测试和静态校验不能替代这两项实机验收。

## 2026-11-23 自动整理独立模型隔离（0.4.1-dev.2）

- 新增 `lib/reading-model.js` 与正式业务工具 `jiegehua_zhiyi_reading_model`：自动整理有自己的模型键 `replyReadingModel`，设了就只认它（不再被共用快速档盖过），没设原样走旧速览链，既有行为一字不动。主对话模型、共用快速档、内容/备用模型、会话起名、Ask 判断与任何 Provider/凭据都不碰；工具只读写自己那一个键，set/reset 必须 `confirm:true`，写后回读核对，核对不上不算成功。list 只出 provider/model/name/厂商标签/通道名与本功能当前选择，不出界面复合 id、配置、凭据或地址。
- 永久回归 `tests/reading-model.test.js`：独立模型优先于共用快速档；未设独立模型时与旧链逐条一致（坏值按未设处理）；独立键读不到时回落旧链、不新增失败源；空链沿用既有 `MODEL_NOT_FOUND` 固定码；短源（去空白不足 300 字）在任何存储/目录/模型访问前返回；工具注册零读取；list/status 白名单且不泄密；set 的确认、非法引用、目录外模型拒绝与不写盘；set 合法写入归一化引用并回读；回读对不上不算成功；reset 只清自己的键、清完回旧链。另加一条中性 mock 回归：只验整理请求发给的是独立模型、提问/前段/末段原样透传——模型返回是预置文本，不构成对整理质量或跳过与否的评价。
- 真实验收（一次性，用完的请求额度未再重复）：先经正式工具把独立模型设为目录内既有的 DeepSeek Flash（也是旧降级链里的备用档），再用 4 次真实模型请求核对隔离与候选提示词：短源 0 次调用；一份已分条的验证方案**没有被跳过**，模型仍生成了总览，只是被 70% 压缩门槛拦下；两篇长文生成总览成功（5.667 秒 / 2.164 秒，都在 10 秒预算内）；边界样例生成总览（4.701 秒）。全程未换模型、未降级、无重试。
- 结论与边界：独立模型隔离这一项通过；**候选提示词未达标**——该跳过的分条方案仍被整理，摘要里仍保留大量像素/透明度类细节、首句偏长。候选提示词不进入运行源码（临时候选 helper 与临时评测探针连同注册块已删除），生产判定段、300 字/70% 门槛、10 秒超时与子代理隔离保持原样。本轮测的是「隔离档 + 候选提示词」这一个组合，没有与共用快速档做同材料对照，因此**这不是新旧提示词的 A/B 比较**，也不能据此说隔离档比原链首更好或更差；两个方案（沿用共用快速档 / 单独隔离一档）只按隔离需求取舍。宿主界面里自动整理附加卡的真实观感尚未实机验收。
- 版本递增到本机开发号 0.4.1-dev.2，仅表示独立模型隔离功能完成；无 package.json 镜像；正式 0.4.1 的提交、tag、Release 与市场 PR 未改。本轮仅本机开发存档，使用正式入口重载；未推送、未打 tag、未发布。实验配方、配套交接 skill、卡片模板与图标改动原样保留。

## 2026-11-23 复用现有模型链与通道标识错误提示（0.4.1-dev.3）

- 自动整理改为现有快速档 → 现有备用档，不维护独立模型选择。旧独立键已通过原正式业务工具 reset（confirm:true）清空，并由父代理再次 status 回读确认 modelRef:null；运行入口随正式重载移除。原有三档模型和 Provider 配置没有修改。
- resolveFastModelChain 新增 includeContent/includeCustom 可选参数，默认均为 true，其他任务保留原链。整理将两项设为 false，排除内容主档及自定义 HTTP 档；旧 summaryModel/Ask 引用不充当快速档。内容位在去重前排除，避免与备用相同的模型挤掉备用。快备均不可用仍报固定 MODEL_NOT_FOUND；短源、300 字/70% 门槛、10 秒总预算、子代理隔离与提示词不变。
- reading-model 的 11 项中性 mock 回归覆盖动态跟随设置、缺失快速档走备用、同模型去重、无独立键读取、无配置写入、故障转备用及默认其他任务链不变。reply-reading、reply-reading-quality 和 app-tool 的旧假宿主补上 fastTaskModel 种子，原业务断言保持不变。
- LongCat 故障依据：运行日志明确为 APP_MODEL_INVALID_REQUEST / provider must be 1-128 ASCII identifier characters。目录能够识别模型，但宿主 App 推理入口拒绝其含空格的通道标识；内部空格不应被知意删掉或猜成其他 ID。快速档测试现在对这条特定宿主错误给出准确解释，不再误导为模型或权限配置错误，其他非法参数不套用该提示。两条路由 mock 回归确认空格 provider、含斜杠 model ID 原样传递、失败不换模型、不保存测试选择，其他错误不误分类。仅修提示不等于 LongCat 已连通，实际兼容仍取决于宿主接口。
- 相关 7 个测试文件共 163 项：161 通过、0 失败、2 项既有跳过；index.js 语法检查通过。本轮零次真实推理请求，新链速度与宿主实际附加效果未实机验收，不能沿用上一轮候选的速度结果宣称达标。
- 本机开发号 0.4.1-dev.3，取代 dev2 的独立模型方案；后续发布不得把已撤的独立选择作为新增功能。仅本机开发存档、正式入口重载，不推送、不打 tag、不发布；原实验配方、交接规则、卡片测试和图标改动保留。


## 2026-12-29 下载签点击跳转

- 验证：`node --test tests/download-jump.test.js tests/download-status.test.js tests/app-tool.test.js` 96 通过 0 失败（2 跳过为原有）；`assets/exec/zhiyi-jump-install.mjs check` 在装着提个醒补丁的本机返回 `ok:true, bundlesReady:true, borrowedFromTigexing:true, mode:"tigexing"`；`install-module-only` 把 `modules/zhiyi-jump.js` 和 index.html 的带 `data-zhiyi-jump="1"` 的 script 标签装上后复查 `ok:true`。
- 边界：本机已借提个醒通道，没有在未装提个醒的 Hana 上实测过补丁锚点；端到端点击跳转需要先重载 Hana 主窗口（渲染层 index.html 才加载新 script），未在主窗口未重载时声称可用。


## 2026-12-29 进度签样式

- 验证：`node --test tests/download-style.test.js tests/download-status.test.js tests/download-jump.test.js` 22 项全过。宽度用 `Microsoft YaHei UI 12.5px` 量过：樱花最长（停住 141.2px）> 方块 112.7px > 圆点 105.2px > 纯文字 92.0px；新增样式都没超过默认。
- 未验：设置页卡片在宿主面板里的实际换行和点选观感；`/download-style` 路由的真实读写只经过单测和代码检查，等面板打开点一下确认。

- 进度签样式扩充后：`node --test tests/download-style.test.js tests/download-status.test.js tests/download-jump.test.js` 23 项全过；`Microsoft YaHei UI 12.5px` 量宽度最宽的是星星停住行 137.5px（仍低于樱花的 141.2px），月相 110.2、爱心 109.7、音符 106.2、细线 103.9、字符条 108.2。

- 再加盲文与花径后：`node --test tests/download-style.test.js tests/download-status.test.js tests/download-jump.test.js` 24 项全过；同批 `Microsoft YaHei UI 12.5px` 量得樱花停住行 149.6px，盲文停住行 124.2px、花径停住行 136.7px（花径下完行 113.5px），都不超过默认。未验：宿主输入栏里这两款字形回退后的实际渲染宽度。
- 同日按点名删掉方块、爱心、细线、字符条后：同三条测试 24 项仍全过，样式列表剩 8 款（樱花、圆点、盲文、月相、星星、音符、花径、纯文字）；旧存储里若还存着被删的四个 id，`normalizeDownloadStyle` 会退回樱花。
- 真机验（作者）：月相下载中/下完都正常显示；盲文八格下载中那行会缩进「…」，下完那行（7 ⣿ + 下好咯）正常。把盲文 `slots` 改 7 后重载再模拟：日志变为 7 格（`⣿⣿⣿⣿⣿⣦⣀ 72%` … `⣿⣿⣿⣿⣿⣿⣿ 下好咯`），24 项单测全过；真机是否还挤等作者看着确认（事后她说可以）。花径同步从十节缩到七节：`┄┄┄┄┄❀┄┄ 76%` / `┄┄┄┄┄❀┄┄ 停住了` / `┄┄┄┄┄┄❀ 下好咯`，雅黑 12.5px 下量得 101.5 / 113.5 / 105.8px；24 项单测全过；真机未测。
- 花径真机（七节全虚线版）作者说可以。随后改为走过的路用实线 ━、还没到的用虚线 ┄：`━━━━━❀┄┄ 76%` / `━━━━━❀┄┄ 停住了` / `━━━━━━❀ 下好咯`，雅黑 12.5px 宽度与改前一致（101.5 / 113.5 / 105.8px），24 项单测全过，重载后模拟一轮日志确认，等作者看实机观感。
- 文案改动（2026-12-29）：`停住了` → `停住啦`（全部样式的 stalled、tooltip、多下载列表的停住标记）；纯文字：`下载中 76%` / `哦豁，下载停住啦 76%` / `安逸，下载好啦`。雅黑 12.5px 量得 `哦豁，下载停住啦 76%` 137.5px、`100%` 145.1px（低于樱花 149.6px），`安逸，下载好啦` 94.3px。同三条测试 24 项全过，已重载。下载中也加词：`来咯，下载中 76%`（111.8px），同三条测试 24 项全过，已重载。
- 新增台阶样式后：同三条测试 25 项全过（样式列表 9 款，台阶样例 `▁▂▃▄▅░░ 76%` / `▁▂▃▄▅░░ 停住啦` / `▁▂▃▄▅▆▇ 下好咯` / 0% `░░░░░░░ 0%`）；雅黑 12.5px 量得 93.5 / 105.5 / 102.1px，比樱花窄。已重载，未真机验。
- 台阶真机（作者）：实物难看，方块粘成一条斜坡看不出台阶；点击下载签不跳转，并且点击后左边一直转圈。查：点一下 invoke `ui-actions/invoke` 跑了 12.4s（最后 200）——因为 `collectDownloadIds` 把 session:list 的 700+ 会话都算进去，收签要逐个 await `inputStatus.set`；跳转没看出效果是因为这次下载就跑在她当前那段对话，目标就是同一窗口。改：台阶换「清单」（`☑☑☑☑☑☐☐ 76%` / `☑☑☑☑☑☐☐ 停住啦` / `☑☑☑☑☑☑☑ 下好咯`，雅黑 12.5px 量 133.6 / 145.7 / 145.7px）；广播只盖热会话 + 见过事件的 + 当前亮着签的，几百个列表会话只在显隐同步时盖一次隐藏；点的那一窗先收。同三条测试 25 项全过，已重载；重载后模拟一轮下载（当时存的 `stairs` 失效退回樱花）日志正常，进度刷新仍约 0.4–0.5s 一档。未验：新「清单」真机观感、点击转圈是否真好了、跳转（需异会话下载才行）。
- 清单被否（作者：不好看），要台阶。用 Edge 无头 + KaiTi 渲染复现：`░` 在回退字体里是斜纹格（就是那个“花”），并且底边偏了一点；换成空位 `·` 后干净。改回 stairs：`▁▂▃▄▅·· 76%` / `▁▂▃▄▅·· 停住啦` / `▁▂▃▄▅▆▇ 下好咯` / 0% `······· 0%`。同三条测试 25 项全过，重载后模拟一轮日志正常（74% → 100% → 下好咯）。未验：新台阶真机观感。
- 作者仍说“下面没对齐”。定位：主题 `dongsen` 的 `--font-ui` 是 LXGW WenKai Screen → PingFang SC → Microsoft YaHei，前两个没装，落到雅黑；用 Edge 无头 + Microsoft YaHei 16px@1.25 复现：雅黑缺 `▄`、`█`，Chromium 给这俩换了回退字体，宽 14 vs 12、底边高 3px，正好对应她截图里第 4 块飘高 2px（像素列分析：x=116..136 宽 21、底 82，其余宽 18、底 84）。改六级：`▁▂▃▅▆▇` + `·` 空位，slots 6；雅黑 16px@1.25 与 13px 下六级同宽同底。同三条测试 25 项全过，重载后模拟一轮日志：`▁▂▃▅·· 69%` → `▁▂▃▅▆· 88%` → `▁▂▃▅▆▇ 100%`。未验：真机观感。
- 六级台阶作者说可以。问跳转慢：13:17:14 实测：invoke 5.82s（≈5.0s 宿主 event-loop-stall 后才进知意）、知意 session:get 0.74s、渲染层 0.02s 取到、switch 60ms。改渲染层轮询 1000→300ms、执行器把 queueDownloadJump 提前发；模块已 install-module-only 同步到 renderer，应用已 reload（其间一次 reload 撞上「no declared input status item」失败，重试成功）。未验：新轮询要 Hana 窗口重新载入后才生效。
- README 补「下载进度」节 + 表 + 隐私/限制/补丁口径；新图 attachments/09-download-styles.png 无头 Edge 2x、980宽，写真 view-download 标记与真 CSS、九款小样（当前台阶）。图看过：九卡排布正常、台阶选中态正常。改 panel.html 页头「七朵樱」→「开出花」。临时预览页已删。未换 07-settings.png（旧全屏实机图）。
- 简介：manifest.description 加下载进度一句（node 改回 \u 转义，JSON.parse 验过）。02-tools-grid.png 用作者发的真机小工具页截图裁掉输入栏（y 20..746）覆写，UTF-8 png 392,938 字节。未重新装包，未改版本号。
