# 未发布改动

发布完成后清空已发布条目，格式头保留。上一次发布：0.6.0（2026-12-06），内容见 `CHANGELOG.md`。

## 待发

- 新增「模型排序」页（2026-12-13）：拖拽调整供应商先后、每家供应商里模型的先后，以及收藏模型的先后。
  - 分工：知意只认名字——目录来自 `sdk.models.list()`（宿主公开模型目录，不含任何 Key），拖好的顺序存 `sdk.storage.global` 的 `modelOrderPlan`，另写一份可读清单到 `dataDir/model-order-plan.json`；真正改 `provider-catalog.json` / `preferences.json` 的是对话里的伙伴，点「跟伙伴说一声」会往最新会话发一条带清单路径的消息（按钮下有这行说明）。
  - 为什么不让知意自己改：宿主有屏蔽清单，`provider-catalog.json` / `models.json` / `auth.json` / `users.json` 都精确列在里面，源码注释写明「外部读授权也不能覆盖这条判定：授权目录若包住 Hana home，凭证与记录器数据仍然不可读」。实测 `ctx.resources.read` 读 `provider-catalog.json` 直接 `resource_access_denied`。
  - 所以本页不需要 `app/resources.write`，manifest 权限未变；也不会有任何 Key 经手知意。
  - 收藏只读不写：走 `resources.read` 读 `user/preferences.json` 的 `modelFavorites`，读不到就把收藏块收起来并把原因写在页面上，不拿空列表冒充「没收藏过」。
  - 只排对话模型：`NON_CHAT_RE`（ask-model）加向量名缩写（bge/gte/m3e/e5）一起筛，语音、ASR、向量、生图不上屏；整家都是语音的供应商也不显示。被藏起来的不丢——写回清单时按原顺序接在对话模型后面，`buildPlanRecord` 的测试覆盖了这条。
  - 修：保存成功后组装回包时 `payloadOf` 拿不到 favorites 会抛 `reading 'items'/'chatItems'`，页面显示「没记下来」。现在 `payloadOf` 对 favorites 全程可选链，路由也把 favorites 一起传回去，另加两条回归测试。
  - 未验：宿主 `providers` 的键序是否就是界面上的先后，要真机改一次、重启看一眼才能确认。
  - 待核：`models.list()` 给的 provider id 与 `provider-catalog.json` 的键不是同一套（实测清单里是 `openai-codex`，catalog 里是 `openai-codex-oauth`；`long cat` 在 catalog 里叫 `langcat`）。所以清单新增 `details`（id → label + channel），伙伴写回时靠它对名字，不光凭 id 猜。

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