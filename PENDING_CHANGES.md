# 未发布改动

发布完成后清空已发布条目，格式头保留。上一次发布：0.6.1（2026-12-15），内容见 `CHANGELOG.md`。

## 待发

- 随手记（未发布）：
  - 修焦点绿框被裁：新建区 `.notes-editor` / `.notes-editor-body` 靠 `overflow:hidden` 做收起，原来 `outline-offset: 2px` 的外扩描边会被裁掉半圈。焦点描边改为内收 `outline-offset: -2px`（内联与外链两份 CSS 同步），实心主按钮和选中分组胶囊改反色描边；`select` 也补进焦点规则。
  - 分组候选（自绘菜单）：原生 datalist 面板是白底方角 + 系统字体，太丑，已改掉。新建与编辑的分组框都是 `role=combobox`，输入框内右侧自绘小箭头 `.notes-group-caret`；候选菜单 `.notes-group-menu[role=listbox]` 放在 `.notes-view` 里取同一套奶油色板，`position: fixed` 按输入框定位（躲开新建区的裁切，空间不够时向上翻），圆角卡片 + 轻阴影，选中项带勾，悬停/键盘高亮用主色浅底。候选来自已有笔记的分组（`controller.groups()`），聚焦/点击展开，打字按子串筛选，↑↓ 选、Enter 确认、Esc 收起，点候选直接填入并触发原有输入事件。只动界面，不改后端数据格式；`docs/DESIGN-SYSTEM.md` 控件家族补了这一行。
  - 箭头可点：`.notes-group-caret` 从装饰用的 span 换成真 `<button>`（22px 透明热区里画箭头，悬停亮主色浅底），点一下展开、再点收起，编辑框的分组框也有同一颗；`elementFromPoint` 实测命中箭头按钮。
  - 删除分组：候选每行右侧带 `×`（`.notes-group-remove`），点了不直接删，先把那行变成确认条「删掉「xx」？组内笔记变未分组」+「删除 / 取消」（Esc 或点外面也取消）。确认后走新接口 `POST /quick-notes/delete-group` → 后端 `removeGroup` 把组内笔记的 `group` 清空、`revision`+1、`updatedAt` 更新，正文/置顶/处理状态/发送状态都不动，整批一次落盘，返回全部 items；控制器同步清掉当前分组筛选、把未保存编辑稿里的同名分组清掉并追上版本。状态行提示「已删掉分组「xx」，n 条笔记移出该分组。」不升数据版本，不改存储结构。
  - 删单条：详情页底部右侧新增「删除」（`.notes-delete-trigger`，悬停亮警色），点了就地变确认行「删掉这条？」+「删除 / 取消」（Esc 取消），确认后走新接口 `POST /quick-notes/delete`（带 id + revision）→ 后端 `removeItem` 按版本号删掉这条并整批落盘，返回剩余 items；控制器移除该条与编辑稿、收起详情、清掉展开态并写回草稿。正在发送（sending）时按钮禁用并提示「正在发送，等结果出来再删」，后端也会拒（`delivery_locked` 409）；结果未确认（uncertain）的允许确认后删除；版本冲突时带回最新条目、不删列表。不改存储结构。
  - 定向测试：`node --test tests/quick-notes-ui.test.js tests/quick-notes.test.js tests/suggest-panel-ui.test.js tests/dark-theme.test.js tests/ui-consistency.test.js` 72 项全过；`node tests/helpers/quick-notes-browser.mjs` 18 组假宿主检查通过；临时假宿主探针实测详情删除按钮、就地确认/取消/真删、发送中禁用并截图看过详情与确认行（探针已删）。未验：真实宿主面板里点删除确认的手感。
- 输入栏「解语花·知意」按钮图标（未发布）：单朵花在十几像素下显得孤零零，换成以标题樱枝为参考生的紧凑小樱枝 `ui/assets/input-icon-sakura-branch.png`（一枝一花一叶一花苞，透明底 256×256 居中），`manifest.json` 的 `contributes.ui.inputStatus[zhiyi-suggest].icon` 指向新路径；此前试过的 `input-icon-pink.png`、`input-icon-flower.png`、`input-icon-sakura.png` 已删。未动 `input-icon.svg`。
- 输入框面板标题图标（未发布）：内联手画 SVG 换成 `ui/assets/brand-sakura.png`（213×128 透明底，以传音樱插画为参考生成的横向樱枝：粉瓣黄蕊、暖棕枝、一个花苞一片嫩叶），HTML `<img class="brand-mark" width="37" height="22">`，CSS `.brand-mark` 改 `width: auto; height: 22px; object-fit: contain`；此前两版花朵素材 `brand-flower.png` 已删，`brand-mark.svg` 未动。`tests/suggest-panel-ui.test.js` 守护同步更新。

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