# 未发布改动

发布完成后清空已发布条目，格式头保留。上一次发布：0.6.0（2026-12-06），内容见 `CHANGELOG.md`。

## 待发

### 全屏保护：全屏时先别关机（2026-12-08）

宿主 SDK 没有「用户是否全屏」这个状态，桌面观察只给前台应用名、窗口标题、网址和空闲秒数，所以判定是自己问 Windows 的。

- 新增 `lib/fullscreen-guard.js`：探针管理与判定。取不到判定（探针没起、卡住、非 Windows、开关关着）一律**放行**，不拿它卡死用户点名要的关机。
- 新增 `lib/fsprobe/Program.cs` + 编译产物 `lib/fsprobe/fsprobe.exe`（7.7 KB，.NET Framework 4.x，Windows 专用）。常驻，stdin 收 `probe`、stdout 吐一行 JSON。判据：`SHQueryUserNotificationState` 报 忙／Direct3D 独占全屏／演示模式，或前台窗口盖满整块显示器且无标题栏。编译命令写在源码头部，发布包必须带上这个 exe。
- `lib/sleep-guard.js`：加 `setFullscreenProbe()` 注入与 `judgeFullscreenHold()`；守门采样时全屏一律当忙（连倒计时都不进）；`executeShutdown` 前再问一次，全屏则撤倒计时回到「接着守」，**不发通知**（通知本身会弹在画面上）。
- `index.js`：启动探针、注入判定、`/fullscreen-guard` 读写路由、启动 3 秒后把当前判定报进日志。
- `ui/panel.html` + `ui/assets/panel-layout.js`：概览页「桌面传音樱」卡里加「全屏时，先别关机」拨杆，默认开；平台不支持时置灰。
- 测试：`tests/fullscreen-guard.test.js` 14 项，`tests/sleep-guard.test.js` 补 2 项（共 51）。

真机已验证：黑神话全屏时判为「全屏中（Project_Plague-Win64-Shipping）」并拦下，退出后判为「没在全屏」；探针即时询问往返 10 ms。

**未验证**：倒计时走完那一刻正好才进全屏的拦截路径（要真机跑到那个时点）、非 Windows 平台的降级（只有单测）。

### 前一批（同上，2026-12-08 之前）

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