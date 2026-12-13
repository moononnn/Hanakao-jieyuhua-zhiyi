# 未发布改动

发布完成后清空已发布条目，格式头保留。上一次发布：0.6.0（2026-12-06），内容见 `CHANGELOG.md`。

## 待发

- 新增「模型排序」页（2026-12-13）：拖拽调整三处顺序——供应商先后、每家供应商里模型的先后、收藏模型先后。写的是 Hana 自己的 `provider-catalog.json`（providers 键序 + models 数组序）和 `user/preferences.json`（modelFavorites 数组序）。
  - 通道：`ctx.resources.read/write/writeExpectedVersion`，所以 manifest 新声明了 `app/resources.write`（装新版会弹一次授权）。
  - 安全：写前把原文备份到 `dataDir/model-order-backups/`（供事后核对），带版本号写，写完读回校验，任何一步不对就用内存里的原文回滚；顺序没变时不动文件。
  - 凭据护栏：这两个文件里存着 API Key。改顺序必须整份重写 JSON（键序就是顺序），所以加了两道闸——凭据字段（api_key / token / secret 这类）写前、新内容、写回磁盘后三段指纹必须一致；整体内容除顺序外必须完全一致，多一个字段少一个字段都拒绝写。
  - 备份脱敏：`dataDir/model-order-backups/` 里的备份把凭据字段换成 `***`，回滚用内存里的原文，不靠备份。这样知意自己的目录里不会多出一份明文 Key 副本（用户打包 app-data 或传诊断包时不会跟着跑出去）。
  - 限制：`provider-catalog.json` 若是 `HANA-SECRET-` 开头的加密封装形态，只能读不能写，页面会如实降级并说明原因。
  - 生效：宿主内存里有供应商 store 和设置缓存，**必须重启 Hana**；页面已写明重启前别在 Hana 设置里动供应商和收藏。
  - 未验：供应商列表在界面上的先后是否严格按 `providers` 键序渲染，还没有真机证据（改一次顺序重启后看一眼即可确认）；加密封装形态那一段只有单元测试，没在真机上遇到过。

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