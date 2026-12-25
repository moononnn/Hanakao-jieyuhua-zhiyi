# 未发布改动

发布完成后清空已发布条目，格式头保留。上一次发布：0.9.1（2026-12-23），内容见 `CHANGELOG.md`。

## 待发

- 面板打开先被切一截、过一会才显示全（`0.10.0-dev.7`）：打开时的初高来自 `lib/suggest-panel.js` 的 `estimatePanelHeight`，它只给小工具页算了 308（118+190），而真实高度是 361（无头 Edge 按真实 CSS 量过，400~1200 宽恒定），头一帧就把「随手记/收藏」那行切一刀，要等面板页面自量完才长回去；理顺页更重，落进推荐页公式只算出 180，实测 394。现在 `firstPage === "tools"` 给 368（实测 361 + 7 余量）、`firstPage === "polish"` 给 400（实测 394 + 6）。页面自量还是照跑，多退少补。测试：`tests/suggest-panel.test.js` 新增一条初值不得矮于实测值的用例。
- 输入栏知意按钮再点一下收起（`0.10.0-dev.6`）：`jiegehua.zhiyi_suggest` 以前一律 show（怕内存开关表和宿主真实状态分歧变成空 dismiss），所以面板开着再点没反应。现在拿宿主 show 返回的 panelId 当凭据：同一 (session, app, id) 还摆着时返回同一个 panelId，被叉叉/切会话/重载收掉后再 show 会换新 panelId。`suggestPanelOwners`（sessionId → panelId）记上每次 show 的 panelId（输入栏按钮与右键收藏自动弹面板两处）；点击时账上若有一块，先不带 presentation 试探 show 一次，返回同一个 panelId 就是「收」（dismiss 并抹账），不一样就当「开」继续走原路径（多一次 show 是合法开销）。`/suggest-panel/dismiss` 与 `dismissSuggestPanel` 同步抹账。测试：`tests/app-tool.test.js` 的开关用例改成开→收→重开，并模拟宿主自己关掉面板（无通知）后第一下必须能开；79 条通过。真机点两下待验收。
- 新增「收藏」：`manifest.json` 声明宿主选区右键项 `contextMenus`（`hana/chat.selection.contextMenu`，标题「收藏」）与权限 `app/session.read-selection`（首次点右键会弹一次读取选区授权）。新增 `lib/favorites.js`（独立存储键 `replyFavorites`，带分类列表与乐观锁，删分类只摘标签保留正文）、`lib/favorites-routes.js`、`lib/favorites-tool.js`（只存库不写聊天，收好后在输入栏知意按钮上短暂亮「已收藏」提示 3.5 秒）及 `index.js` 注册。知意设置页左栏「对话」组与 `panel.html` 新增「收藏」视图（`view-favorites`）与 `ui/assets/favorites.js` / `favorites.css`：分类筛选胶囊、新建/重命名/删分类、搜索、单条下拉换分类（含就地新建分类）、改字、置顶、复制、二次确认删除；停留该页时 4 秒静默同步。测试：新增 `tests/favorites.test.js`，更新 `tests/app-tool.test.js` 的右键菜单断言；manifest 版本升至 `0.10.0-dev.1`。真机右键点击与选区权限弹窗待实机验收。
- 收藏入口下沉到快捷面板「小工具」并加右键后当场选分类（`0.10.0-dev.2`）：① 快捷面板 `tools-grid` 新增「收藏」格与 `fav-view` 子页（`ui/assets/quick-favorites.js` + `suggest-panel.js` 接线 + `suggest-panel.html` 内联 `data-fav-layout` 样式），含分类筛选胶囊、搜索、复制（`hana.clipboard.writeText`）、置顶、点分类标签直接换分类、二次确认删除。② 右键收藏后默认先保底存进「未分类」，再写 `favoritePendingPick` 状态并调 `sdk.userInteraction.show` 把快捷面板弹到输入框上方、自动切到收藏子页显示顶部「刚收了这句，放进哪个分类？」横条：点分类胶囊即改分类（含底部输入新分类直接建并放入，复用 `store.update` 自动收录新分类）；点 ✕ 只关横条保留未分类。面板已存在时靠 `hana.storage.global.onChanged` 监听 `favoritePendingPick` 实时切换，首次创建靠 `load()` 后查 30 秒内新鲜 pending 并记 `sessionStorage` token 防重复跳。③ 新增开关存 `favoriteAutoPickOpen`（默认 true），`/quick-panel-config` GET 返回、POST 支持单独改它；设置页「快捷面板 → 页面怎么排」新增「右键收藏后顺手选分类」开关（自动弹出 / 只收藏）。`favorites-routes` 新增 `GET /favorites/pending-pick` 与 `POST /favorites/pending-pick/clear`，`GET /favorites` 响应附带 `pending`。真机右键自动弹面板、点胶囊归类与开关切换待实机验收。
- 修收藏小工具两处（`0.10.0-dev.3`）：① 输入框面板挂载位不放行宿主 `clipboard.writeText`（报 not allowed in input-panel slots），「复制」改走页面原生复制（新增 `ui/assets/panel-copy.js`：临时只读 textarea + `execCommand('copy')`，失败再退回宿主接口，再不行选中正文提示按 Ctrl+C）；② 小工具「收藏」每条补「改字」（行内 textarea + 保存修改/取消，走 `/favorites/update` 改正文，失败保留输入框不冲掉已打的字）与 `.fav-text-form` 样式。测试：`tests/favorites.test.js` 新增 2 项。真机复制与改字待实机验收。
- 收藏小工具改字改成点正文就地改（`0.10.0-dev.4`）：去掉「改字」按钮，点收藏那句文字（或键盘聚焦后回车）就展开 textarea 编辑，Ctrl+Enter 保存、Esc 取消，改失败保留已打的字；正文 hover 有淡底提示可点。测试更新 1 项。真机点击改字待验收。
- 小工具「关机」格子加 `tool-tile-wide` 横跨两列（`0.10.0-dev.5`）：加了「收藏」格后一共 7 格，关机本来落单在左列；现在用回原有的 `.tool-tile-wide` 变成整行长条（`grid-column: 1 / -1`，提示靠右）。测试：`tests/suggest-panel-ui.test.js` 补 2 条断言。真机观感待验收。
- 收藏补三样（`0.10.0-dev.8`）：① 正文恢复只读，编辑改回行内小按钮「编辑」（不再点正文就改）；② 新增「批注」字段（`note`，上限 2000 字，`/favorites/update` 可存/改/清，旧数据读入补空串），小工具与设置页收藏视图都显示批注和入口；③ 每条收藏显示收藏时间（`createdAt`）与收自哪段对话：后端接入 `resolveSessionTitle`（`session:get` 按编号查会话名，缓存 60 秒，拿不到再走续接索引），`GET /favorites`、`/favorites/update`、`/favorites/delete`、分组三条路由的返回都附带 `sessionTitle`。设置页那页的按钮「改字」也改叫「编辑」。测试：`tests/favorites.test.js` 改 1 项新增 2 项（批注校验/旧数据、标题注入与解析失败兑底）。真机看名字能不能查到待验。
- 收藏页不再自动缩一下（`0.10.0-dev.9`）：进收藏时不再先量空视图（空列表量得 240，面板会先缩再回弹），改成等数据渲染完由 `quickFavorites.isReady()` 把关后只报一次准高度；`watchPanelHeight` 在收藏首次加载完之前也不插手；`#fav-status` 清空后仍占一行高，提示消失也不矮一截。真机观感待验。
- 面板打开不再往下缩（`0.10.0-dev.10`）：上一版为了不切卡片给小工具页初值留了余量（368 = 实测 361 + 7），面板一开页面自量完报 361，高度被收回 7px，看着就是「整个面板打开先往下缩一下」；理顺页同理（400 对实测 392）。`lib/suggest-panel.js` 的 `estimatePanelHeight` 改成与页面自量一分不差：小工具页 361、理顺页 392（无头 Edge 按真实 CSS/HTML 量：小工具页 400 宽以上恒 361，380 宽 378，360 及以下 394；更窄时页面会自己补高）。测试：`tests/suggest-panel.test.js` 那条从「不得矮于实测」改成必须相等。真机观感待验。
- 朗读面板不再先撑长再缩回（`0.10.0-dev.11`）：进朗读时拍的是写死的 460，退到列表时也拍 460，阅读页拍 560；真需要的只有：回复列表 8 条 448（无头 Edge 实测，420~720 宽同值）、3 条 386、1 条 271、0 条 220，阅读页随窗宽与字数 554~603。现在 `ui/assets/suggest-panel.js` 新增 `setVoiceHeight()`（rAF + `measureToolsPageHeight`），进朗读先等 `loadVoiceReplies` 拉完再量（不在加载中提前拍高），列表填完、选一条进阅读页、全文取回、点朗读、退回列表都重新量；`watchPanelHeight` 在列表还在读（`voiceLoading`）时不插手；`measureToolsPageHeight` 的 `minimum` 给 `voice` 160（空列表只两百出头，不吃 300 下限）。删掉 `VOICE_LIST_PANEL_HEIGHT` / `VOICE_READER_PANEL_HEIGHT`。测试：`tests/suggest-panel-ui.test.js` 新增一条。真机观感待验。

## 记着但不在待发里的

- ~~模型排序页~~（2026-12-13 已撤）：`lib/model-order.js`、`lib/model-order-routes.js`、`ui/assets/model-order.js`、`ui/assets/model-order.css`、`tests/model-order.test.js`，以及 `index.js` 的注册、`panel.html` 的视图与样式与脚本、`nav.html` / `permission-panel.html` 的入口均已删除；`ask-model.js` 的 `NON_CHAT_RE` 还原为非导出。运行数据也清了：`app-data/jiegehua-zhiyi/model-order-plan.json` 删除，`storage/global.json` 的 `modelOrderPlan` 键删除（备份 `global.json.bak-remove-model-order-20261213`）。
  - 撤掉的原因：宿主把 `provider-catalog.json`、`preferences.json` 划进屏蔽名单，App 拿不到写权限；改用「通知对话里的伙伴去改」这条路，在分享版里对别人不成立——别人的知意点了按钮，得有一个活着的会话、且那个会话的伙伴愿意改宿主配置，等于为看不到效果的功能开一个改配置的口子。
  - 如果以后还想做，只剩一种能分享的形态：只排知意自己的模型选择顺序，不碰宿主配置。

- ~~输入框图片放大只下了 UI~~（已清）：`index.js` 的 `/input-zoom` 三条路由、`lib/input-zoom.js`、`assets/install-input-zoom.ps1`、`assets/input-zoom-script.js`、`tests/input-zoom-install.test.js` 均已删除。一点即压撤掉之后，仓库里再没有需要 `-ExecutionPolicy Bypass` 跑的外部脚本，`.gitattributes` 随之删除；还会 spawn `powershell` 的只剩 `lib/crypto.js` 那两条 `-Command`（不经过脚本文件，不涉行尾转换）。
- 发布包里的 `sdk/` 只带真实 import 的 5 个文件（server-client / bus-requests / model-stream / sdk-error / rpc-error），与仓库跟踪范围一致；宿主升级 SDK 时要手工同步这 5 个，否则会悄悄落后于宿主版本。整箱备份在本机工作台外的备份目录。
- README 里的 8 张 `attachments/*.png` 与 `TESTING.md`、`PUBLISHING.md`、`旧版功能迁移清单.md` 链接指向的文件不在包内，装好后从包内读 README 会看到死链（0.3.2 起就这样）。
- `python/test_*.py` 6 个仍在包内（0.1.46 起遗留）。想剥掉得先让发布小工坊的测试支架认识 `python/` 目录：现在副本测试只补 `tests/`、`scripts/`、`node_modules/`、`package*.json`，一排除 `python/` 下的测试，副本里就没有 python 用例，pytest 以「NO TESTS RAN」exit 5，整条 release-tests 断掉。
- 火绒把 Python 字节码缓存当成木马：`python/__pycache__/zhujian_app.cpython-314.pyc` 判 `HEUR:Trojan/Python.ShellLoader.bd`（2026-12-05 拦了两次，之前 `ball_app.cpython-314.pyc` 反复中同一家族 `ShellLoader.am`）。源码干净，被删的只是编译缓存；跑 python 一律带 `PYTHONDONTWRITEBYTECODE=1`，别让它再生成。发布前核实包里不带 `__pycache__`。
- 降级链只用单元测试模拟过额度、限流、服务商不可用三类错误；真实限额下的端到端降级没跑过。
- 宿主 `cancel()` 是 reject 还是安静结束取决于 Hana 实现，已证明两种情况都不会再发 `_a2`，但真机行为没观察过。
- 速览卡上那行斜体小字（`> _这条是「X」拟的_`）在真机引用块里的观感没逐屏确认。
- 脚注残留边界：`> _斜体_` 若紧贴最后一条要点的下一行，仍会被当脚注吃掉。要彻底消掉可让 `SUMMARY_NOTE_RE` 只认我们自己的固定前缀（`这条是「`）。
- `tests/app-tool.test.js:249` 那条 vm 测试在带 `--experimental-vm-modules` 时会失败（`ui/assets/panel.js` 引了 `model-groups.js`，测试的 link 白名单没加）。`6cbfee4` 就存在，平时被 `skip` 跳过，正是「2 跳过」的来源，该单独修一次。
- `WORKFLOW.md:75` 写「python/ 目录本身不进包」，但 `lib/ball.js` 要 spawn `python/zhujian_app.py`，这句与运行需求矛盾，属平台文档口径问题。
- 输入栏按钮显隐：没点过按钮的新 Code 页窗口，没有历史会话号可补，那颗按钮暂时藏不住；宿主目前没有「切换会话时通知 App」的通道。
- 真实 Windows 关机与撤销、App 重载后的恢复分支、宿主对 `sessionPermission: { readOnly: false }` 的处理、Hana 宿主是否接受主题接口的 `Authorization` 头，都要在真机上跑一次才算数。