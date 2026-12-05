# 未发布改动

发布完成后清空已发布条目，格式头保留。上一次发布：0.5.1（2026-12-01），内容见 `CHANGELOG.md`。

## 待发

- 撤掉「压缩键点一下就压」（2026-12-03 才刚做、未发布过，所以不进 CHANGELOG）：概览那一行、`index.js` 的三条 `/compact-click` 路由与 import、`lib/compact-click.js`、`assets/one-click-compact-script.js`、`assets/install-one-click-compact.ps1`、`tests/one-click-compact-install.test.js`、`.gitattributes` 里专为那个 ps1 写的 `-text` 规矩，全部删干净。当前这版 Hana 的 renderer 目录里从来没装过这一层（本机 `status` 为 installed=false），所以不留要撤的残留。为什么撤、怎么接回来见 `已移除功能记录.md` 第三条。
- 新增「排队发送可以定个时间」：面板和悬浮球那个排队弹窗都多一行「什么时候发」：`现在就发` / `定个时间`，选后者露出一个时刻，到点才发第一句，之后的每一句还是原来那一轮一句的节奏。服务端把定时存成毫秒时间戳（`at`）：`index.js` 的 `normalizeQueueScheduleAt` 先把关（已经过去的、超过七天的当场退回，不静默改成现在就发），`QueuePlanRegistry` 多一个 `scheduledAt`，`pumpQueue` 没到点就直接 return，到点那一下由一个独立的 `setTimeout` 推（不等轮末信号——没开口之前根本没有轮，球没开时退心跳也不跑）。状态条与输入框上方那条提示都说成「定时 20:30 发」。停止条件不变，用户自己开口照样停。**定时中的话单会落盘**（`runtime-state.json` 的 `queueScheduledPlans`，只存还没发过一句的），Hana 重载/重启后还没到点的接着等；过了点但不足两小时的立刻发，更久的丢掉不补，免得醒来一句莫名其妙的话。面板：`ui/suggest-panel.html` 的 `.queue-when`、`ui/assets/suggest-panel.js` 的 `renderQueueWhen`/`queueTimeToStamp`、`ui/assets/suggest-panel.css`，排队层高度 420 → 456，切到「定个时间」再 +36。悬浮球：`python/zhujian_app.py` 的 `qpWhenBtn`/`QTimeEdit`、`bridge_queue_call(at=)`，`python/app_bridge.py` 的 `/queue/request` 多透一个 `at` 字段。

## 记着但不在待发里的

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