# 知意前端设计规范

新增或改写任何 `ui/**` 文件之前，先读完这一份。这里写的不是审美建议，是这个 App 已经落地的既有语言；新页面照抄它，不要另起一套。

本文件是知意界面的唯一真源。发现代码与本文件冲突时，先确认哪边是当前事实，再改其中一边，不要两边各说各话。

## 一、色板

界面颜色只从这些变量取，不写新色值。

| 变量 | 亮色 | 暗色 | 用途 |
| --- | --- | --- | --- |
| `--paper` | `var(--bg, #f5f8f3)` | `var(--bg, #202923)` | 页面底色，跟随宿主 |
| `--surface` | `#fffdf8` | `#2f3c36` | 卡片、输入框、浮层 |
| `--ink` | `var(--text, #35493e)` | `var(--text, #ecf2eb)` | 正文，跟随宿主 |
| `--muted` | `var(--text-muted, #718077)` | `var(--text-muted, #b1bcb3)` | 说明文、次要标签 |
| `--mint` | `#e7f1e9` | `#34483b` | 浅色块、选中底、徽标底 |
| `--mint-deep` | `#477a66` | `#a5d0b5` | 主操作、强调文字 |
| `--pink` | `#e9a7b4` | 同值 | 焦点环、提醒类强调 |
| `--line` | `#e6e4da` | `#47564c` | 分隔线、描边 |

定义位置：`ui/assets/panel.css` 顶部 `:root` 与 `html[data-appearance="dark"]`。

**语义色**：粉色系（`#faedf0` / `#a4576a` / `#8a4f60`）只用于提醒、错误、反馈这类需要区别于主色的地方，不当中性色用。

### 已存在的局部色板（冻结，不许扩散）

下面几套是历史现状，只属于各自那一页，新页面不许再开第六套：

- `ui/assets/suggest-panel.css`：输入框快捷面板专用。整套色板由 `ui/assets/suggest-theme.js` 按 Hana 当前内置主题换算（`--primary` / `--card` / `--ink` 等）；拿不到宿主主题时才落到原米黄纸色 + 橄榄绿兜底。
- `ui/assets/market.css`：`--radar-*`，应用雷达专用。
- `ui/assets/handbook.css`：`--hb-*`，应用手记专用。
- `ui/assets/quick-notes.css`：不定义色值，全部继承宿主变量。

新页面要配色，一律复用 `--paper` / `--surface` / `--ink` / `--muted` / `--mint` / `--mint-deep` / `--line` 这一套。

## 二、字体与字号

面板主栈（导航、设置页、Ask 卡、反馈弹窗都用这一条）：

```
"霞鹜文楷", "LXGW WenKai", "Microsoft YaHei", "Noto Sans SC", sans-serif
```

字号档位：`11px`（角标、eyebrow）、`12px`（辅助说明、次要按钮）、`13px`（正文与设置说明）、`14px`（设置项标题）、`17px`（区块标题 h2）、视图主标题 h1 用 `h1` 默认档。

长文阅读页（应用手记）正文用黑体栈 `"Noto Sans SC", ...`，正文里需要手写感的片段加 `.hb-wk` 切回文楷。这是刻意的分工，不算违规。

## 三、圆角与间距

圆角只用这几档，不要再造中间值：

| 档位 | 用在哪 |
| --- | --- |
| `5px`–`6px` | 行内 code、小标签 |
| `9px`–`10px` | 按钮、输入框、下拉触发 |
| `12px` | 卡片内的块（setting 说明块、聊天气泡） |
| `18px` | 区块卡片 `settings-section` |
| `20px` | 大块容器（雷达页） |
| `99px` / `999px` | 胶囊、拨杆轨道 |

间距沿用既有骨架：`settings-section` 内边距 `22px 24px 18px`，行内 `setting-row` 上下 `16px`，行与行之间靠底部分隔线，不加额外外边距。

## 四、控件家族（最重要的一节）

同一个语义，全 App 只用一种控件。要做新东西，先在下面的表里找；找不到再说，不要就地手搓。

| 语义 | 控件 | 类名 / 结构 | 用在哪 |
| --- | --- | --- | --- |
| 开 / 关（布尔） | 拨杆 | `button.zy-tg` > `i`，开时加 `.on`，属性带 `role="switch"` + `aria-checked` | 概览卡、设置行、总览开关 |
| 开 / 关（布尔，小一号） | 拨杆 `.sm` | 同上 + `.sm` | 概览卡子项 |
| 从几项里选一个（含"开/关"当取值） | 分段按钮组 | `.segmented` > `button[data-value][aria-pressed]` | 设置行里的取值选择 |
| 从列表里勾多个 | 勾选框 | `label.switch` > `input[type=checkbox]` + `span` | 推荐方向多选 |
| 主操作 / 次操作 | 实心 / 描边按钮 | `.model-save` / `.model-test` | 保存、测试、重试 |
| 纯文本输入 | 输入框 | `.text-input` | 接口地址、Key、模型名 |
| 输入 + 选已有项（仍可手打） | 输入框 + 自绘候选菜单 | `.notes-group-wrap` > `input[role=combobox][aria-expanded]` + `.notes-group-caret`，菜单 `.notes-group-menu[role=listbox]`（fixed 定位） | 随手记分组（新建 / 编辑） |
| 数值增减小 | 步进器 | `.stepper-button` + `.stepper-value` | 续接次数、空闲分钟 |
| 选一个具体时刻 | 两档胶囊 + 时间输入 | `.queue-when-btn`（`.on` 表示选中）+ `input[type=time]` | 排队发送的定时 |
| 区块标题 | 带图标的头部 | `.section-heading` > `.section-mark` + `.eyebrow` + `h2` | 所有设置区块 |

**禁止**：给布尔开关用勾选框；为同一个语义再造第四种开关形态；把 `.segmented` 用在真正的多选上；页面里新写一套按钮类。

时间选择只有「排队发送」这一处用，所以没有抽成公共组件：面板里是 `.queue-when-btn` 两颗胶囊 + `input[type=time]`，悬浮球里是同一套语义的 `qpWhenBtn` + `QTimeEdit`。再出现第二处要选时刻的地方，就把它抽成公共控件再补这张表。

### 已知的两处待收敛

1. 布尔开关目前两种形态并存：`.zy-tg` 拨杆（概览卡 6 颗 + 设置页总览 1 颗）与 `.segmented` 的「开／关」双按钮（`#ask-display`、`#rec-display`、`#rec-input-button`、`#voice-enabled`、`#resume-enabled`、`#resume-auto`、`#custom-enabled`、`#voice-hana-key` 共 8 处）。要收敛成拨杆需逐个改 JS 读法，属于独立改动，做之前先跟作者对口径。
2. 传音樱顶栏那颗 `.ball-toggle` 是胶囊形状，带状态文字，是独立组件，不并入拨杆。

## 五、页面骨架

每个视图必须是这个形状（`market`、`handbook` 是嵌入的完整页面，不套这层壳）：

```html
<section class="view" id="view-名字" aria-labelledby="标题id">
  <header class="view-head">
    <h1 id="标题id">这一页做什么</h1>
    <p>一句白话，说清楚它解决什么问题。</p>
  </header>

  <section class="settings-section" aria-labelledby="区块id">
    <div class="section-heading">
      <span class="section-mark" aria-hidden="true">一个字</span>
      <div>
        <p class="eyebrow">分类词</p>
        <h2 id="区块id">区块标题</h2>
      </div>
    </div>
    <div class="setting-row">
      <div class="setting-copy">
        <h3>这一项是什么</h3>
        <p>开了会怎样、关了会怎样，用大白话。</p>
      </div>
      <!-- 右侧控件 -->
    </div>
  </section>
</section>
```

**导航与视图必须一一对应**：`ui/permission-panel.html` 里每个 `button[data-view]` 都要有对应的 `#view-*`，反过来也一样。加页面就两边同时加。

文案一律用耳朵能听懂的话，不写"启用/禁用/配置项"这类系统腔。开关状态由状态行 `.ball-status` 或 `role="status"` 的元素反馈，不在控件内部塞状态词。

## 六、新旧页面都要守的几条

1. 深色模式成对写：加一条亮色规则，就在 `html[data-appearance="dark"]` 里补对应规则；颜色走变量就不用补。
2. 焦点可见：可点元素要写 `:focus-visible` 描边，用 `--pink` 或 `--mint-deep`，不要 `outline: none`。
3. 禁用态给 `opacity: .5` 左右并改 `cursor`，不要只是不能点却没有视觉反馈。
4. 改完 `ui/**` 走平台入口重载一次（`extension_manager` reload，`kind=app`，`id=jiegehua-zhiyi`），不要只保存文件就报完成。
5. 新增控件或页面后，跑 `node --test tests/ui-consistency.test.js`，它会拦住最常见的漂移。