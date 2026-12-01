# 未发布改动

发布完成后清空已发布条目，格式头保留。上一次发布：0.5.0（2026-11-25），内容见 `CHANGELOG.md`。

## 待发

### 删掉自带的「替你点」：Hana 内置电脑操控已经盖住了（作者拍板 2026-12-01）

- 背景：作者发现 Hana 新版的 Computer Use 已经能后台操作窗口，问「能不能替代，能就整套删」。核对后结论：能，而且能力面更全。
- 核对依据：
  - 宿主 1.6.8-beta，电脑操控 provider 为 `windows:cua-driver`（驱动 0.45.4，status 为 ready，无缺权限）；旧的 Windows UI Automation provider 已退役（bundle 里能看到对应的 legacy-cleanup 条目）。
  - 工具面对比：宿主有 list_apps / get_app_state（截图 + 元素树）/ click_point / **click_element** / **double_click** / **perform_secondary_action** / type_text / press_key / scroll / drag / **stop**；知意那套只有 windows / capture / click / type / key / scroll / drag。元素级点击、双击、右键、中途叫停都是宿主多出来的。
  - 不抢光标这一点宿主也认：默认后台投递，做不到才报 `ACTION_REQUIRES_FOREGROUND`，而且它不会自己把窗口提到前面。
- 删除清单（已全部完成）：
  - `lib/ti-ni-dian.js`、`assets/ti-ni-dian-sidecar.ps1`、`skills/ti-ni-dian/`（整个目录，含那份会指挥所有会话「优先用它、不要用 computer」的 SKILL.md）。
  - `index.js`：TiNiDianEngine 的 import；快照里的 `tiNiDianConfig` / `tiNiDianOnboarded` 两个键；系统提示里的替你点注入（含那条「开场提一次」的自荐）；整个引擎 + 工具注册 + `describeTiNiDianResult`；`/ti-ni-dian` 的 GET/POST 两个路由。
  - `ui/panel.html` 的 `#view-desk` 整块；`ui/permission-panel.html` 侧栏那颗「替你点」按钮；`ui/assets/panel.js` 里读写开关的整段逻辑。
  - `docs/DESIGN-SYSTEM.md` 的双按钮清单同步去掉 `#ti-ni-dian-enabled`，9 处改 8 处。
- 有意保留：
  - `manifest` 里的 `app/process.spawn` 不动：打开外部程序、环境检测另有三处在用（index.js 4010 / 4030 / 5105）。
  - 作者自己的截图留在 `app-data/jiegehua-zhiyi/ti-ni-dian/shots/`，那是她核对 AI 点了什么的凭据，属于她的文件，不跟着功能一起删。
  - 存储里的 `tiNiDianConfig` 残留键不影响任何逻辑（已不在读取路径上），未单独清理。
- 验证：`node --check` 过 index.js 与 panel.js；全量 `node --test "tests/*.test.js"` 952 项 950 过 0 失败 2 项既有跳过；全库 grep `ti-ni-dian|tiNiDian|TiNiDian` 只剩 CHANGELOG/PENDING_CHANGES 里的历史叙述。删除前先提交了 cb7edcf 作为还原点（那几个文件当时还是未跟踪状态，不先存就找不回来）。
- 未验证：真机重载后知意面板不再出现「替你点」入口；伙伴在需要操作窗口时会转到宿主 computer 工具（skill 已删，不再有反向引导）。
- 提示：宿主 computer 首次对某个应用动手会开 lease，可能需作者点一次同意，属于平台设计，App 侧绕不过。

### 输出预算不再靠猜模型会不会思考（作者反馈 2026-12-01）

- 反馈：上一轮改完，作者点「Hana 更新手记」仍然等半天出不来。并明确：不换模型来绕，知意是分享版，别人装了慢模型或思考模型也得能用。
- 取证（本机 app-data）：
  - `handbook-cache/` 里最近一份卡是 11-29 用 magpie 的 flash 算的 `v1.6.1-beta`；此后发布的 1.6.5、1.6.6、1.6.7、1.6.8 四版一张卡都没有，说明这条链路换了模型之后一次都没跑成过。
  - `handbook-releases.json` 在 20:19 已拉到 22 个版本并落盘，GitHub 这一段是通的，卡点只在模型挑卡。
  - 宿主用量账本：`langcat/LongCat-2.5` 当天 195 次调用 0 错误，平均输出约 710 token，最慢一条 105 秒。模型本身不坏，只是慢且会先思考。
- 病根（分两层，第二层是真正致命的那个）：
  - 第一层：上一轮把预算分成「不思考 3200 / 思考型 6000」，判据是宿主 `sdk.models.list()` 里有没有 `reasoning` 字段。宿主不报这个字段时一律当成不会思考，思考 token 跟正文共用这一份额度，很容易被吃光。
  - 第二层（12:19 与 12:52 两次真实调用的用量账本为证）：`zhiyi_handbook_83e3c3e4` 输出 8000 token，其中 **7999 是思考、正文 1 个**；上一轮那次 `zhiyi_handbook_c2c7732c` 输出 6000，思考 **5999**。也就是说这条模型在「挑卡」这件事上会一直想下去，给多少吃多少，**加预算治不了**。
  - 附带发现：`zhiyi_handbook_d1823e09` 跑了 182 秒后 `aborted`（第二轮），是重载 App 时打断的，不是用户取消。
- 改法（作者拍板的方向：默认快模型，不行再逐级降）：
  - `lib/handbook-cards.js`：挑卡改走项目已有的降级链 `resolveFastModelChain`（快速档 → 内容档 → 备用档，跟应用雷达、速览同一套设置，不另开设置项）。默认落在快速档；快速档空手或不能用，自动往内容档、备用档顶上去，三条都不成再由上层拿原文条目铺底。
  - 每条模型内部三道闸：先传 `reasoningEffort: "off"`（宿主把思考档位统一成标准档，不用按厂商写映射表）；不吃这一档（`APP_MODEL_UNSUPPORTED_REASONING`）就脱掉参数、同一条模型重发，此时预算压到 4000，让它尽快出结果或尽快失败去换下一条；空手则换更短的输出要求再来一次。
  - 时间闸重排：单条空闲 40 秒、总闸 90 秒，第二轮 60 秒；整条链封顶 180 秒，到点就收，让上层铺原文卡，不再让人对着「最多五分钟」干等。
  - `modelThinks` 换成 `modelCapability`，只回答「目录里被标了什么」，标不全就留空；新增 `cardOutputBudget` 按材料长度换算，下限 6000、上限 16000，模型声明的 `maxTokens` 更小时不越界；关思考生效时不再额外留 2000 的思考余量。
  - `lib/handbook-chat.js`：追问走同一条链、同样先传 off；预算 900 → 2400；顺手修掉一个真 bug：旧代码末尾的 catch 里引用了已经出了作用域的 `requestId`，报错时会抛 ReferenceError，把原始错误盖掉。
  - `ui/assets/handbook.js`：慢提示从「最多五分钟」改成「最多三分钟，出不来我就先拿原文条目摆着」。
- 验证：
  - 真机实测思考档位：用同一条 `langcat/LongCat-2.5` 以 `thinkingLevel: off` 跑一次短任务，账本里 `reasoning=65`（对比挑卡那两次的 5999 / 7999），确认这条通道吃关思考这一档。
  - `node --test` handbook 五个测试文件 74 项全过；`node --check` 三个改动文件通过。新增用例：「第一轮就带 `reasoningEffort: off`」、「模型不吃关思考就脱参数重发且预算压到 4000」、「快速档空手就换内容档，下面那条接住也算成功」、「权限错误不重试」。
- 未验证：真机重载后再点一次，快速档（dashscope `deepseek-v4.1-flash-1017`）能不能几十秒内挑出 6 到 12 张卡；降级链在真机上的实际顺序（设置里快速档/内容档/备用档各是什么）未逐个核对账本。
- 同类未改：`lib/market-review.js` 的 AI 检查走同一条内容模型、预算 2000，思考型模型下可能有同样问题，留待确认后再动。

### 挑卡别按钟点掐：慢模型也该能出结果（作者反馈 2026-11-30）

- 作者反馈「查看更新内容一直在转圈，等好久也没有内容」，并明确：适配要做成通用的，别的用户选了慢模型也不能一进去就空白。
- 取证（宿主用量账本）：22:55:01 与 22:55:21 两条 `langcat/LongCat-2.5`，分别跑满 90.96s、90.59s，状态 `aborted`，错误写的是「The App cancelled the model request」。知意 App 当天除此两条外全是 1 到 10 秒的短调用。
- 实测该通道速度（真实调用，900 token）：总耗时 19.4s，约 46 token/s，其中 541 token 是思考、正文只出到 359 就顶到 max_tokens。按 4800 输出预算折算，光生成就一百秒以上，90 秒硬上限必然收不了工。11-29 用 magpie 的 flash 时 21 到 71 秒能出（输出 3200/4800），所以不是功能坏了。
- 病根两条：①`extractCards` 用 90 秒总时长当判据，等于规定「每秒不到五十个 token 的模型不许用」；②挑不出来时交一片空白，而原文条目本来就在本地 `handbook-releases.json` 里。
- 改法（通用，不依赖用户挑快模型）：
  - `lib/ask-model.js` 抽出 `parseModelRaw`，新增 `readModelTextIdle`：边读边等，`idleTimeoutMs` 是两段输出之间允许的最长安静，`totalTimeoutMs` 只做防挂死的总闸。宿主没给可读流时退回整读，但总闸照样看住。
  - `lib/custom-model.js` 的 `invokeTextModel` 多收 `idleTimeoutMs` / `totalTimeoutMs`，宿主模型走新读取口；自定义档仍用 fetch 的 `timeoutMs`，行为不变。
  - `lib/handbook-cards.js`：挑卡改成空闲 60 秒、总闸 5 分钟；输出预算按卡片数折算，不思考的 3200、思考型 6000（思考 token 跟正文共用预算，给少会回来一串空白）。新增 `rawCardsFor`，用原文条目拼降级卡（无 before/why、rank 中位、每张指回一条原文）。
  - `lib/handbook-service.js`：某一版挑失败时，只给「正在看的这一版」（`shown[0]`）垫降级卡，翻历史时逐版都拿原文充数会把墙塞满；返回体带 `degraded: true` 与 `error`。
  - `lib/handbook-chat.js` 追问同口径改空闲超时。
  - `ui/assets/handbook.js`：前端等待从固定 120 秒改成「90 秒没收到新字节才算断」，总闸 6 分钟；过了 25 秒仍未回，状态行改说「这条模型写得慢，还在挑，只要它还在出内容就会一直等」，不再一分钟没动静像卡死；状态条把降级说成人话（「这版没挑出来，先拿原文条目摆着」），不再冒充成功。
- 验证：`node --check` 六个文件通过；8 个相关测试文件 79 过 0 失败。顺手修了上一批未提交工作新增的「盘外读主目录走资源通道」：它只在终端里跑会摸到真实 `HANA_HOME/server-info.json`（读到 1.6.6）而在 App 沙箱内过，给 `hostHomes(sdk)` 加了一个显式覆盖入口（生产不传，行为不变），测试用它模拟沙箱。新增/改写：`已是最新时不再往后算版本，模型没配也拿原文兜底`。另用临时脚本验过空闲读的三个分支（慢但在吐字 → 成功、安静过久 → `MODEL_IDLE_TIMEOUT`、总闸到点 → `MODEL_TIMEOUT`）。App 已重载。
- 未验证：真机用 LongCat-2.5 挑一次 1.6.6 是否能在新预算下出完整卡；宿主 `sdk.models.stream` 返回的 Response 是否一定带可读 body（不带也能跑，退回整读 + 总闸）。
- 附带记录：这轮之后作者说明，那句「已经换了别的模型」是把另一个窗口的内容误发进来，已忽略。设置里的 `recommendationModel` 仍是 `langcat/LongCat-2.5`（22:28 最后写入），日志里也没有 `/content-model` 或 `/recommendation-model` 的 PUT，两边对得上，不存在保存失败。

### 更新手记读不到本机版本 + 加「只看最新这版」（作者反馈 2026-11-29）

- 作者反馈两件事：①「你装的是哪版没读到」，而本机确实装着 1.6.2-beta；②只想看最新一版改了什么，没有单独入口，每次都被拉着讲最近 5 版。
- ①根因（已核实，不是代码逻辑错）：`readHostVersion` 用裸 `fs.readFileSync` 读 `<HANA_HOME>/server-info.json` 与 `last-update-version`。App 后端是受限进程，可读范围只有安装目录、自己的 app-data、宿主语言包，主目录不在其中，所以那两个文件**确实存在也读不到**（与表情包应用 2026-10-31 的沙箱实测结论一致）。两个候选 home（dataDir 上两级、app 目录上两级）指向同一个 HANA_HOME，全灭，返回空串。
- ①改法（`lib/handbook-service.js`）：盘外读改走 `sdk.resources.read({ kind: "local-file", path })`，裸 fs 退为兜底；成功读到后写一份 `dataDir/host-version.json` 快照，通道和 fs 都失灵时还有得用。`readHostVersion` 因此变 async，`loadWall` 里加了 await。
- ①附带一个必须说清的边界：读 dataDir 以外的路径需要 `app/resources.read` 能力，manifest 原先没声明，已在 `capabilities` 补上。**新增权限要作者在重载确认里点一次才生效**，这是平台设计，没有绕过它的写法。
- ①次生病：本机 1.6.2-beta 是 release 列表里没有的内测包（GitHub 最新 v1.6.1-beta）。`pickRecentReleases` 旧逻辑找不到就退最近 5 版，读到了版本号也照样退化。新增 `compareVersions`：装得比公开最新还新时判 `ahead`，按「已是最新」处理，不再拉一墙旧卡。
- ②改法：`/handbook/wall` 支持 `scope=latest`，只算最新一版，少调模型也快。页面头部加分段按钮组（`.segmented`，颜色回到 `--hb-*`）：「最新这版 / 我漏掉的 N 版」。默认落在「最新这版」，没漏东西时第二颗灰住；落后多少仍然写在头部文案里，不藏。
- 文案跟着分叉：装的和公开最新对不上时，不再冒充「你装的就是这一版」，改成「你装的是 X，比公开这版还新」或「这一版还没装上」。
- 验证：`node --test "tests/*.test.js"` 941 项 939 过 0 失败 2 项既有跳过。新增用例：版本比较三种边界（补丁号高、正式版高于预发布、差一截不 ahead）、资源通道读版本并落快照、装得比公开新时 upToDate、`scope=latest` 只算一版、UI 有档位入口。
- **真机诊断（2026-11-29 晚，加了临时 probe 路由拿到的实测）：**
  - `sdk.resources.read` 能读 `<HANA_HOME>/last-update-version`（返回 content/version/filePath，content 是 Uint8Array），但读 `server-info.json` 被单拦：`resource_access_denied: Resource access is denied by sandbox policy`。同一个目录里两个文件待遇不一样，是宿主对这个含 owner token 的文件做的定向屏蔽，不是目录权限。
  - 裸 fs 两个都 `ERR_ACCESS_DENIED`，确定走不通。
  - 于是 `last-update-version` 成了唯一能读到的，但它写着 `1.6.0-beta`，而实际在跑 `1.6.2-beta`；GitHub 上 `v1.6.0-beta` 这个 tag 已经 404。**拿它当当前版本就是错的**，这也是上一版修完仍然显示 1.6.0 的原因。
  - 真正的版本来源在环境变量里：`HANA_LOCALE_DIR` = `...\artifacts\server\1.6.2-beta-win32-x64-fe1a8f5e...-g...\desktop\src\locales`，路径里带着正在跑的那一版，宿主主动注入的，不是绕过沙箱。
- 改法升级：新增 `versionFromEnv()`，`readHostVersion` 的顺序变成 **环境变量 → 资源通道 → 裸 fs → 快照**。顺序不能倒，实测先读 last-update-version 就报错版本。
- 第三个问题（作者截图里「这版没读出来：模型这次没给出能读的卡片列表」）：1.6.1-beta 的说明正文 15524 字，条目多，模型输出被 `maxTokens` 截在半路，JSON 结尾少一个 `]`，`readJsonArray` 直接整份丢掉。
  - 修法（`lib/handbook-cards.js`）：新增 `salvageJsonArray`，整体解析失败时从最后一个完整的 `}` 往回退、补 `]` 再试，能抢回前几张就先给前几张；输出预算 3200 → 4800。注意抢救要看完整原文，不能看被最后一个 `]` 提前切短的 body（items 数组里的 `]` 会把对象切成一半）。
- 另加了常驻「刷新」按钮（`/handbook/wall?refresh=1` 绕过十分钟内存列表），不再只在出错时才有「再试一次」。
- 未验证：真机重载后页面是否显示 1.6.2-beta（单元层面已覆盖）；`versionFromEnv` 依赖宿主继续注入 `HANA_LOCALE_DIR`，宿主改目录结构就会失效，到时退到资源通道。App 未发布。
- 遗留：`lib/handbook-service.js` 的 `probeHostVersion`、`/handbook/probe` 路由、前端 `activate` 里那一行诊断请求，验证完删。

### 总览不再硬写「该你做啥」（作者实测反馈）

- 作者反馈：「没有需要我拍板决定的内容，总览也会强制写一行该我做啥」。
- 病根在提示词：「最后一段交代归属，不能省」+「不需要作者做任何事时，也要用一句话写明他不用动，例如『你不用动，等下一次回复出来看一眼就行』」。后一句把「没事」也变成了一条必须完成的内容，模型只能凑话。
- 改法（`lib/reply-reading.js`）：改成「只在真有事要他拍板时才写」，段内不再举「不用动」这种例子。
- 作者追问「每次都是独立调用，哪来的习惯性」，问得对，上一轮那个词用得不准确。真实原因是体裁先验：总结类文本的标准骨相就是结论＋要点＋行动项，单次调用也会往那边靠；加上「必须写」比「不要写」在单次提示里效力强，光靠一句负向要求压不住，而且句子里提到那个词反而会激活它。
- 所以第二道防线是确定性的：新增 `dropIdleVeto`，在落库前检查「要你定」那段，段首是「你不用／不需要／无需／不必」、整段不超过 60 字、没有钩号清单、没有「但／不过／另还需要」这类转折，就把整段（连标题）删掉。有一件真事就一个字节不动。顺序是先 `dropIdleVeto` 再 `mergeSingleVeto`（先删段再合行，两者不互相干扰）。
- 测试：`tests/reply-reading.test.js` 的提示词契约同步改断言，除了验证新句，还反向禁掉旧句；新增 6 例覆盖空话段删除、真事保留、无「不用」开头不动、带转折不删、无该段不动。全量 935 项 933 过 0 失败 2 既有跳过。已重载 App。
- 未验证：真实模型如果是「要你定」写成别的标题（如「需要你定」）或没有标题直接一段「你不用动」，`dropIdleVeto` 不会认，这是有意保守。

### 实验：总览换成大白话口吻（已做完，默认关闭）

- 作者要求：「总览别是总结性的了，改成大白话」，附带一条实测反馈：**差别不大**。
- 结论：这个词子层的实验不成立，默认关闭（`PLAIN_TALK_EXPERIMENT = false`）。
- 为什么没用：术语在更早的规则层就被删了（文件名、版本号、测试跑了几项本来就不列），到措辞层已经没有多少行话可换；3 条 30 字的条目本身就没什么专业味。读起来像纪要的根源在结构（统一句式、条条对仗），不在用词。
- 代码保留：`PLAIN_TALK_RULES` 与常量都留着，注释写了实测结论，以后想再试一个开关就能开；测试里的实验期断言受常量守卫，关着时自动失效。
- 未做（超出作者要求，未动）：改条目结构、按内容类型改版式。若她以后想动结构再单开。

### 修总览开关点不动（拨杆换成 button 时漏了取反）

- 作者反馈：总览开关打不开，怀疑是上次改样式弄坏的。核实成立：0.5.1-dev.10 把这颗开关从原生 checkbox 换成 `button.zy-tg`，事件同步从 `change` 改成 `click`，但 `saveSummary` 里`const enabled = summaryEnabled.checked` 只换成了 `classList.contains('on')`——checkbox 点一下会自己翻，button 不会，于是每次都读到点击前的旧值、再把旧值存回去，界面表现就是怎么点都不动。
- 修法：`ui/assets/panel.js` 的 `saveSummary` 改成取反（`!summaryEnabled.classList.contains('on')`），并先 `paintSummaryToggle` 给即时反馈再禁用防重点。`paintSummaryToggle` 加空值保护和 `zhiyi:summary-state` 事件。
- 顺手修一处掩盖很久的不同步：概览页那颗总览拨杆读的是 `#summary-enabled` 的 `.on`，而设置页读完/保存完只画自己那颗，概览要等 3 秒定时器才追上。`ui/assets/panel-layout.js` 改为监听 `zhiyi:summary-state` 即时重画。
- 其他开关逐颗核查，无同类问题：概览的问/回/声三行走 `clickReal` 点真实 `data-value` 按钮；`#ball-auto-open`、`#popup-on-top` 都是先 `!toggleOn(el)` 算出新值再画；替你点、Ask、推荐、念出来这几组是双按钮 `data-value`，不靠自身状态做新值；`#ov-sleep-action` 走接口后重新拉状态。
- 测试：新增 `tests/ui-consistency.test.js` 反向守门断言（禁止再把自身 `.on` 当新值存）；全量 934 项 932 过 0 失败 2 既有跳过。已重载 App。
- 未验证：真机点一下的开、关往返（App 窗口当前没开，未当场验）；保存失败时的回滚提示未实试。

### 配方同步方式定案，附一份副本漂移自检（0.5.1-dev.11）

- 作者问「为啥会有副班和仓库两个地方，不能统一一下」。核查后确认两者不是冗余拷贝：仓库 `recipes/<id>/` 是源码（随发布包走），`%HANA_HOME%\recipes\<id>\` 是平台托管副本（`show_card` 的 `template` 只解析这里）；平台对非市场来源的配方关掉 update 入口，只剩 install 通道。
- 作者在 Ask 卡上定：**维持现状，每次同步确认一次**。不改成目录联接（绕过平台入口，平台重装或升级可能冲掉链接），不把配方拆成独立项目。
- 落地：`AGENTS.md` 新增《配方同步到已安装副本》一节，写清两处副本的职责、install 通道的用法、以及「真机表现没变先跑同步自检」的排查次序；新增 `tests/recipe-sync.test.js`，逐文件比对仓库源码与已安装副本的 SHA-256，漂移时报出具体文件名，没装配方的机器自动跳过。
- 验证：新增用例在本机通过（副本与仓库一致）；用临时副本注入差异验证比对逻辑确实能抓到漂移（报出 `assets\ask.card.html`）。全量 933 项 931 过 0 失败 2 既有跳过。
- 未验证：CI 环境里该用例走跳过分支；平台重装配方后自检仍应通过（未实测）。

### Ask 卡片按钮与提示框留出间距（0.5.1-dev.11）

- 作者反馈：知意 Ask 卡片「框框都挤到一块了」，要求按钮之间留出间距。
- 授权：作者在本轮对话明确要求改（“你改一下哈，留出一点间距”）。范围限本次问题：`recipes/zhiyi-ask/assets/ask.card.html` 的样式间距，不动卡片逻辑、文案、选项与交接规则。
- 改动：`.actions` 的 `gap` 9px → 14px，并加 `margin-top:16px`（原按钮行紧贴过期提示框）；`.deadline.expired` 补 `margin-bottom:0`，避免与下方留白叠加。
- 验证：`node --test tests/card-template.test.js` 19/19 通过。
- 已安装副本同步：`extension_manager` 的 recipe update 入口仍拒绝（非市场来源），改用 `install`（source=local，仓库内 `recipes/zhiyi-ask`）走暂存流程，作者已在 App 内确认，托管副本与仓库源码逐文件哈希一致。
- 真机验收：作者当场发了一张真 Ask 卡（十分钟有效期），看过过期态的提示框与按钮间距后确认通过。窄屏换行与非过期态观感未验，留待后续改到相关界面时补。
- 未验证：见上。

### 总览开关换成拨杆，界面规范落地（0.5.1-dev.10）

- 作者反馈：关总览时发现那个开关是「多选打勾样式」，要求按知意其他 UI 调整，并把整个界面过一遍看还有没有同类不统一。
- `ui/panel.html`：`#summary-enabled` 从 `label.switch` + 原生 checkbox 换成 `button.zy-tg`（`role="switch"` / `aria-checked`），去掉多余的 `.model-controls` 包裹让它跟其它设置行一样贴右；概览六颗拨杆补 `role="switch"` + `aria-checked`，`aria-label` 去掉「切换：」前缀。
- `ui/assets/panel.js`：总览开关读写走 `.on` 类 + `aria-checked`，事件 `change` 改 `click`，失败回滚同步。
- `ui/assets/panel-layout.js`：新增 `paintToggle` / `toggleOn`，七处 `classList.toggle('on')` 统一走它；`checkboxValue` 换成 `toggleValue`。
- `ui/assets/panel-layout.css`：补 `.zy-tg:disabled` 与 `.zy-tg:focus-visible`。
- 新增文件：`docs/DESIGN-SYSTEM.md`（界面真源：色板 / 字体 / 圆角 / 控件家族表 / 页面骨架 / 禁区）、`tests/ui-consistency.test.js`（4 项静态守门）。`AGENTS.md` 加「改界面先读设计规范」一节。
- 已知但未改：九处布尔开关仍是 `.segmented`「开／关」双按钮；`ui/nav.html` 无运行时引用；四套色板并存。均已写进规范第四节与 PROJECT_LOG。
- 全量 932 项 930 过 0 失败 2 跳过。已重载 App。未验证真机保存往返与读屏朗读。

### 待发卡直接给可照抄参数，校验失败不再当渲染失败（0.5.1-dev.9）

- 触发：作者贴 Pulse 会话截图问「知意为啥弹出来原生询问」。查 `2026-11-26T12-32-21` 那段会话记录：`jiegehua_zhiyi_ask` 返回待发卡后，`show_card` 连续 9 次报 `title: must have required properties title`（模型把 title 只写进 `state`），伙伴按 `failure:"show_failed"` 回退，用户看到的是输入框上方的长表单。
- 授权：同一对话作者先问「两条都动效果会更好吗」，确认后回「行，那就改一下哈」。范围限本次问题：`index.js` 待发卡提示文本 + `recipes/zhiyi-ask/SKILL.md` 第一步与故障判定边界。
- `index.js`：待发卡返回加一组可照抄的 `show_card` 参数（顶层 `title` + `template` + `state`），并写明「参数校验失败不属于渲染失败，先核顶层必填项再重试」。
- 配方（授权范围内）：第一步补「`title` 是顶层字段，优先照抄工具给的参数，不用 `code` 手写卡」；故障判定边界补「`must have required properties title` 这类校验失败属于调用方拼错，不构成渲染失败」。
- 已安装副本未同步：`C:\Users\laotv\.hanako\recipes\zhiyi-ask\SKILL.md` 仍是 2026-11-12 的旧副本。`extension_manager` 的 recipe update 入口拒绝（“not installed from a market source; remove and reinstall it instead”）。按配方冻结规则没有删除重装，也没有直改底层文件，等作者定同步方式。
- 验证：`node --check index.js` 通过；全量 928 项 926 过 0 失败 2 既有跳过（新增 1 项：待发卡返回里的骨架能被单独解析，顶层 title 与 state 均与 handoff 一致）。
- 未验证：真实会话里照抄骨架能否落成卡片；落卡后的绑定与回传链路。

### 抬头换成 🌸，并修正面板里的模型描述（0.5.1-dev.8）

- 作者选定彩色花：`🌸 解语花 · 知意总览`。`READING_HEAD_RE` 同时认 🌸、上一版的 ✿ 以及旧两种抬头，带不带变体选择符 U+FE0F 都行；弹窗标题、页面标题同步。
- 顺带修两处误导：面板「内容模型」原来写「推荐回复、判断要不要问你、长回复概括都走这一条」，但总览早已不走内容模型（`lib/reading-model.js` 显式 `includeContent:false`），改为「推荐回复、判断要不要问你」；「快速模型」那条把「长回复概括」改为「自动总览」，并补一句「总览没配就退到备用模型」。
- 术语扫尾：`ui/assets/panel.js` 六处「速览」改「总览」或删掉（推荐/Ask 两处本就不含总览），`ui/panel.html` 反馈占位符示例同步。
- 全量 927 项 925 过 0 失败 2 既有跳过。
- 未验证：🌸 在聊天引用块里的实际大小与对齐（卡内预览与聊天字体不完全一致）。

### 单条拍板不再挂①（0.5.1-dev.7）

- 作者反馈真机截图：只有一件要定的事也标了①，看着像漏了②。提示词里本已写了「只有一件时不分条」，模型没遵守。
- 改法：不只靠提示词。`lib/reply-reading.js` 新增 `mergeSingleVeto`，在 `prepareReading` 里落库前把「单独成行的**要你定：** + 正好一条圈号项」合回同一行并去掉圈号；后面还有第二件时原样保留。提示词同时补强为「不换行、不加①②③」。
- 测试：新增用例覆盖单条合并、两条保留分条、中间隔空行也能合、无拍板段一字不动。全量 927 项 925 过 0 失败 2 既有跳过。
- 未验证：真实生成路径下清洗后的行宽（合并行会突破单件 25 字的提示上限，但只此一行）。

### 术语统一为「总览」（0.5.1-dev.6）

- 作者：卡上叫“总览”、设置里叫“整理版”，两边不同名，让统一。
- 口径：产物名统一「总览」，动作词保留「整理」（描述判断过程），避免把“自动整理回复”改成拗口的词。
- 改动：`ui/panel.html`（概览格、页面标题、小节标题、开关 aria-label、说明文）、`ui/assets/panel.js`（保存后提示）、`ui/nav.html`、`ui/permission-panel.html`、`ui/assets/permission-status.js`（两条权限说明）、`ui/reply-reading.html`（待取文与页标题）、`ui/assets/reply-reading-view.js`（取不到提示）、`README.md` 8 处。
- 未改：`index.js` 的背景日志名「知意整理诊断」与「知意整理版跳过」保持原样，属内部诊断标识，不是界面术语；`CHANGELOG.md` / `TESTING.md` / `PROJECT_LOG.md` 的历史记录保留旧名。
- 全量 926 项 924 过 0 失败 2 既有跳过；无测试断言依赖旧文案。

### 抬头换成「✿ 解语花 · 知意总览」（0.5.1-dev.5）

- 需求：作者认为「知意整理版」不够好看，没有品牌字也没有标志；讨论后在 A/B/C 三案里选「B 的文字 + A 的图标」。
- 改动：`lib/reading-card.js` 新增导出常量 `READING_CARD_TITLE = '✿ 解语花 · 知意总览'`，单条与整轮结果共用；`ui/assets/reply-reading-view.js` 与 `ui/reply-reading.html` 的弹窗标题同步。
- 清理兼容（关键）：`lib/length-summary.js` 的 `READING_HEAD_RE` 同时认新抬头与旧两种（知意整理版 / 知意整理 · 这件事的结果），历史消息里的旧卡仍能整块摘净；`stripSummaryFromPayload` 的快速筛选原来只认「速览」「知意整理」，补上「知意总览」，否则新抬头的历史会绕过清洗。
- 测试：三处旧标题断言换新；两处 app-tool 断言从 `/知意整理/` 改 `/解语花 · 知意总览/`；新增两项用例（三种抬头都能识别并摘净、请求体里带新抬头的历史会被洗掉）。全量 926 项 924 过 0 失败 2 既有跳过。
- 未验证：✿ 在宿主字体下会不会被渲染成彩色 emoji（若是则需退回纯文字方案）；真机引用块里标题行的观感。

### 整理版改成状态总览（0.5.1-dev.4）

- 作者否定上一轮提的方向：「不需要我决定什么的时候输出内容还是很多，我需要一个总览的功能」。确认整理版的定位是长回复常备总览，不依赖是否有决策。
- 形态经预览卡确认后落地（`lib/reply-reading.js` 提示词）：① 首行从「局部结论」改为「一句话总览」，只回答成了没/能不能用/卡在哪，同时保留「先回应提问、建议要有原文依据」；② 新增硬规则：只要存在没做完或没核实的内容，必须单独占一条写明「没验」和范围，不许并进结论；③ 末尾必须交代归属：要拍板按圈号列，不需要作者动手时也要用一句话写明「你不用动」，不许留白。
- 测试同步：两处「一句话结论」断言改总览措辞，新增没验单列、不用动交代两类断言。定向 33 项全过；全量 924 项 922 过 0 失败 2 既有跳过。
- 未验证：真实模型是否稳定把「没验」单列、是否每次都写归属行；真机引用块里「不用动」那句的观感。

### 拍板多件时逐行分开（0.5.1-dev.3）

- 作者追问「有时候要我定的事情会有好几条，会分条做可读性处理嘛」。dev.2 把拍板项挤在同一段里当三句话写，多件时仍难扫。
- 改动（`lib/reply-reading.js` 提示词）：拍板段第一行仍为加粗「要你定：」；下面一件事一行，行首依次用①②③，每件不超 25 字、最多三件，只写决什么与取舍；只有一件时写在同一行、不分条。
- 新增用例「拍板多件时逐行分开」：拍板项不计入 `> - ` 列表、逐行带引用前缀、圈号可数，且多行拍板段能随整块被 `stripSummaryBlocks` 摘净。定向 33 项全过；全量 924 项 922 过 0 失败 2 既有跳过。
- 未验证：真实模型是否稳定按圈号分行、真机引用块里的行间距。

### 整理版只留重点、拍板单独成段（0.5.1-dev.2）

- 作者第二次反馈（附真实截图）：表情已去，但条目列了 8 条，全是改动清单与过程细节；需要拍板的项埋在列表里读不出来。
- 改动（`lib/reply-reading.js` 提示词）：① 条数 1–4 → 1–3，明确「只写会改变读者判断或行动的信息」，按重要性取前三、第四件起直接删掉不合并；文件路径、代码段名、版本号、测试计数这类过程细节不列；② 需要作者拍板的事不进列表，列表后空一行另起一段，以加粗「要你定：」开头，一件事一句、最多三句，只说清决什么和各自取舍，不复述结论、不替人做决定；③ 粗体位置改为只给结论行与拍板行。
- 测试同步：两处「1 到 4 条」断言改为新措辞，新增重点筛选与拍板段断言四项。定向 32 项全过；全量 923 项 921 过 0 失败 2 既有跳过。
- 未加代码兜底：条数超限仍只靠提示词约束，宁可多一条也不静默截断（截断可能吃掉拍板段）；若下轮仍超，再补超限丢弃并记诊断。

### 自动整理回复不再用表情、单条限长（0.5.1-dev.1）

- 作者反馈：整理出来的内容还是乱，带 emoji 更乱。核实后定位为 `buildReadingPrompt` 的版式要求：每条强制一个「贴合类别的表情做路标」，标签与关键短语加粗，单条没有字数上限。
- 改动（仅 `lib/reply-reading.js` 的生成表达段与压缩门槛）：① 去掉表情路标，粗体只留给第一行结论，标签不再加粗；② 结论限 40 字、只留一个判断；③ 单条限 30 字、一条一件事，不许用括号或分号并列多件事；④ 压缩门槛从「超过原文 70% 丢弃」收到 60%。判定段、300 字底线、SKIP 语义、诊断与子代理过滤均未动。
- 测试同步：`tests/reply-reading.test.js` 的表情断言换成无表情与字数断言（含 `doesNotMatch` 防回潮），70% 用例改为 60%（601 拒 / 600 留）；`tests/reply-reading-quality.test.js` 顶部注明夹具沿用旧表情版式、只验透传。定向三文件 32 项全过。
- 未验证：真实模型是否每次照新格式写（提示词约束，非硬排版）；收紧门槛后整理卡出现频率会下降，实际接受度待作者实机。

## 记着但不在待发里的

- 输入框图片放大只下了 UI：`index.js` 的 `/input-zoom` 三条路由、`lib/input-zoom.js`、`assets/install-input-zoom.ps1`、`assets/input-zoom-script.js` 都还在包里，但已无调用方。安装那条会以 `-ExecutionPolicy Bypass` 起 `powershell.exe` 往 Hana 的 renderer 目录写脚本，属没有用处的特权写入路径，下一版该删净。
- 发布包里的 `sdk/` 只带真实 import 的 5 个文件（server-client / bus-requests / model-stream / sdk-error / rpc-error），与仓库跟踪范围一致；宿主升级 SDK 时要手工同步这 5 个，否则会悄悄落后于宿主版本。整箱备份在本机工作台外的备份目录。
- README 里的 8 张 `attachments/*.png` 与 `TESTING.md`、`PUBLISHING.md`、`旧版功能迁移清单.md` 链接指向的文件不在包内，装好后从包内读 README 会看到死链（0.3.2 起就这样）。
- `python/test_*.py` 6 个仍在包内（0.1.46 起遗留）。想剥掉得先让发布小工坊的测试支架认识 `python/` 目录：现在副本测试只补 `tests/`、`scripts/`、`node_modules/`、`package*.json`，一排除 `python/` 下的测试，副本里就没有 python 用例，pytest 以「NO TESTS RAN」exit 5，整条 release-tests 断掉。
- 降级链只用单元测试模拟过额度、限流、服务商不可用三类错误；真实限额下的端到端降级没跑过。
- 宿主 `cancel()` 是 reject 还是安静结束取决于 Hana 实现，已证明两种情况都不会再发 `_a2`，但真机行为没观察过。
- 速览卡上那行斜体小字（`> _这条是「X」拟的_`）在真机引用块里的观感没逐屏确认。
- 脚注残留边界：`> _斜体_` 若紧贴最后一条要点的下一行，仍会被当脚注吃掉。要彻底消掉可让 `SUMMARY_NOTE_RE` 只认我们自己的固定前缀（`这条是「`）。
- `tests/app-tool.test.js:249` 那条 vm 测试在带 `--experimental-vm-modules` 时会失败（`ui/assets/panel.js` 引了 `model-groups.js`，测试的 link 白名单没加）。`6cbfee4` 就存在，平时被 `skip` 跳过，正是「2 跳过」的来源，该单独修一次。
- `WORKFLOW.md:75` 写「python/ 目录本身不进包」，但 `lib/ball.js` 要 spawn `python/zhujian_app.py`，这句与运行需求矛盾，属平台文档口径问题。
- 输入栏按钮显隐：没点过按钮的新 Code 页窗口，没有历史会话号可补，那颗按钮暂时藏不住；宿主目前没有「切换会话时通知 App」的通道。
- 真实 Windows 关机与撤销、App 重载后的恢复分支、宿主对 `sessionPermission: { readOnly: false }` 的处理、Hana 宿主是否接受主题接口的 `Authorization` 头，都要在真机上跑一次才算数。