# 未发布改动

发布完成后清空已发布条目，格式头保留。上一次发布：0.5.1（2026-12-01），内容见 `CHANGELOG.md`。

## 待发

- 新增「压缩键点一下就压」：概览多一行，点「装上」把一层脚本写进当前这版 Hana 的界面目录，之后输入框旁边那颗上下文圆环点一下就直接开始压缩，不必再走「先弹菜单、再点压缩」两步。**默认不装**：App 启动时不会往 Hana 界面目录写任何东西，只有用户自己在概览上点「装上」才动手（`compactClickStatus` 只读不写），装完那行描述就固定挂一句「要完全退出 Hana 再启动一次才算生效」。涉及 `assets/one-click-compact-script.js`、`assets/install-one-click-compact.ps1`、`lib/compact-click.js`、`index.js` 三条 `/compact-click` 路由、`ui/panel.html` 的 `#ov-compact`、`ui/assets/panel-layout.js`。安装助手会先读回文件确认真在位，装不上就照实报错。界面那层只在点击后 700ms 内、页面上新出现且只有一个可点菜单项时才替用户点，一旦上游给这个菜单加了第二项就自动停手，把菜单原样留着。
- ~~上面这条需要在真机上验收~~（2026-12-03 已验）：重启 Hana 后点圆环直接开始压，一步到位。剩下没验的是「压缩菜单将来多一项时补丁会不会停手」，那条靠候选计数把守，只有上游真给菜单加了第二项才会走到。Hana 每次更新会换 renderer 目录，补丁会消失，届时进知意点一次「装上」再重启即可。

## 记着但不在待发里的

- ~~输入框图片放大只下了 UI~~（已清）：`index.js` 的 `/input-zoom` 三条路由、`lib/input-zoom.js`、`assets/install-input-zoom.ps1`、`assets/input-zoom-script.js`、`tests/input-zoom-install.test.js` 均已删除，`.gitattributes` 的 `-text` 保护改指新的 `assets/install-one-click-compact.ps1`。现在引 `powershell.exe` 走 `-ExecutionPolicy Bypass` 的只剩「一点即压」这一条，有对应测试盯着。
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