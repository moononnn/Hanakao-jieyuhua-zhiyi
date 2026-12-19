# 未发布改动

发布完成后清空已发布条目，格式头保留。上一次发布：0.7.0（2026-12-17），内容见 `CHANGELOG.md`。

## 待发

- 珠贝细粉重做：闲聊 / 聊天 / Code 三处珠贝去掉循环闪粉图，换成 28 颗手摆极细彩点（五组错峰呼吸、逐点混色）+ 两枚小四芒星，渲染层按条补星芒空 span 与 `--fx-delay` 错相位，设置页样张另用 8 颗稀疏点；补上渲染层悬停珠光（珠贝）与金边翻箔（金箔）的跟随光层（之前只搬了 CSS、没搬 JS）；样式生成器不再给 `@property` 描述符加 `!important`，自定义属性动画恢复平滑插值。
- 消息气泡换壳：闲聊 / 聊天 / Code 页各两侧可选茶话会 32 款皮肤，每个分类第一格固定一个「原版」点一下就不换气泡；设置页样张网格，挑皮肤上方注明更推荐只换闲聊（长回复套气泡不好看）。
- 闲聊右键贴表情：可换成茶话会的投喂 8 + 情绪 18（茶杯 / 小圆子二选一）图，支持替换原 emoji 或保留并追加；伙伴侧回应也按茶话会图显示。
- 开了右键贴表情后，知意在发给闲聊模型的请求末尾附带 emoji 编码 ↔ 茶话会图对照，其他用户的伙伴也能看懂并回贴这套图；关掉即不注入。
- 气泡安装器收尾：设置页加「从 Hana 卸下气泡效果 / 装进 Hana」；卸下会删掉气泡素材、右键贴表情的 44 张图与两页 HTML 的标签行，并还原 `VoiceCallStage-*.js` 的 `fi` 补丁，卸下后重载 App 不会自动装回；自检改成逐文件哈希（不再只比大小）；认不出宿主菜单脚本时直接标明、不乱改；气泡素材只留 `ui/assets/bubble-art/` 一份（省 6.4MB）；渲染层右键贴表情的 DOM 监听只在开启时挂、每帧最多重画一次；闲聊工具识别扩到整组 casual 工具，没有 `chat_react` 时不催模型去调它。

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