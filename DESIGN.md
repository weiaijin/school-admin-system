# DESIGN.md —— 榮玲康胶队中小学师生管理系统 设计规范

> 版本：2026-12-01（本轮重构后按磁盘实测重写，旧版数据已全部作废）
> 适用范围：`pages/` 46 个业务页 + 根 `index.html` 登录页，共 47 页
> 唯一真源：`assets/css/theme.css`（令牌层，360 行）→ `assets/css/ds.css`（实现层，1729 行）。本文所有数值都取自这两个文件；改代码必须同步改本文。

---

## 1. 设计定位

这是一套**佤邦本地学校（纳威区榮玲康胶队中小学）的教务工作台**，不是通用 SaaS 后台，更不是"电脑软件设置界面"。判断一切设计只有一条标准：**教务老师在 1366×768 的办公电脑上连坐 4 小时，眼睛不累、找得到按钮、不会看错数字。**

- 视觉基调：深色专业工作台。扁平、克制、低饱和——靠层级灰度和一根细线分隔，不靠渐变、堆叠阴影和发光。
- 信息密度：中高密度（表单页 8–14 行可见、台账页 11–20 行可见），行高 1.55，字号以 14px 为基准。
- 语言：中文为主，校名三语并列（佤文 / 拉丁转写 / 中文）。佤文文本值一律保留老师原始录入写法，**不做大小写、空格、缩写规范化**。

### 三条硬否决（用户明确要求，违反即返工）

| 否决项 | 具体含义 |
|---|---|
| 紫蓝渐变 | 任何紫→蓝过渡的 `linear-gradient` / `radial-gradient`；按钮、横幅、卡片头一律禁止 |
| emoji 当标题图标 | 标题、按钮、页签图标只用 Bootstrap Icons（`bi bi-*`），不用 📚 📄 🔄 之类字符 |
| 白色原生控件 | `select` / `input` / `checkbox` / `file` 不允许露出浏览器默认白底白框，必须走令牌 |

补充：纯黑底 `#000` + 纯白字 `#fff` 同样禁止（长时间注视刺眼）。最低用 `#0e1116` / `#e7ecf4`。

---

## 2. 架构：三层 CSS，令牌驱动

```
bootstrap.min.css          ← 第三方，保持原样不改
        ↓
theme.css        360 行    ← 只定义 --ds-* 变量，零规则、零 !important
        ↓
ds.css          1729 行    ← 令牌 → 基础 → 外壳 → 页面骨架 → 组件 → 断点 → 打印
        ↓
sj-datepicker.css 23 行    ← 日期选择器，同样只用令牌（layout.js 动态注入）
        ↓
页面私有 <style>  ≤40 行   ← 只允许引用 --ds-*，只放本页独有的布局
```

**为什么这样分层**：旧版是 `style.css`(1706 行/148 处 `!important`) → `design-system.css`(3192 行/110) → `v2-override.css`(136 行/65) → `theme-switcher.css`(1013 行/241) 四层互殴，同一个按钮被反复覆盖，换主题必崩。现在改成"变量在上、规则在下"：换主题 = 换一组变量，规则一行不动。

**退役 `!important`**：`theme.css` 与 `ds.css` 中实际 0 处（文件里仅注释提及该字样）。要压过第三方组件时，用 **Bootstrap 5.3 变量映射**（见 §4）或**选择器特异性**（见 §10），不写 `!important`。

### 页面 head 固定模板（逐字照抄，顺序不许变）

```html
<html data-theme="ink" data-accent="brass" data-font="std">
<head>
  <script src="../assets/js/theme-boot.js"></script>   <!-- head 第一个脚本，必须同步执行 -->
  <link href="../assets/lib/bootstrap.min.css" rel="stylesheet">
  <link href="../assets/lib/bootstrap-icons.css" rel="stylesheet">
  <link href="../assets/css/theme.css" rel="stylesheet">
  <link href="../assets/css/ds.css" rel="stylesheet">
  <style> /* 本页私有，≤40 行，只用 var(--ds-*) */ </style>
</head>
<body>
  ...
  <script src="../assets/lib/jquery.min.js"></script>
  <script src="../assets/lib/bootstrap.bundle.min.js"></script>
  <script src="../assets/js/common.js"></script>
  <script src="../assets/js/sj-datepicker.js"></script>
  <script src="../assets/js/layout.js"></script>
  <script src="../assets/js/theme-switcher.js"></script>
  <script src="../assets/js/ui.js"></script>
  <script>/* 本页业务（结尾不要再重复挂 layout/theme/ui）*/</script>
</body>
```

`theme-boot.js` 必须在 head 首位：挪到 body 尾部，首屏一定闪一下白。

---

## 3. 令牌字典（theme.css）

### 3.1 几何与字体（与主题无关，全站恒定）

| 令牌 | 值 | 用途 |
|---|---|---|
| `--ds-font` | `"Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", "Noto Sans", system-ui` | 正文字体栈；佤文是拉丁字母，Segoe UI 可正常显示 |
| `--ds-font-mono` | `"Cascadia Mono", "Consolas", "SF Mono"` | 金额、编号、卡号 |
| `--ds-fs-xs / sm / md / lg / xl / 2xl` | 12 / 13 / 14 / 16 / 20 / 26 px × `--ds-fs-scale` | 全部字号只能走这 6 档，不许写裸 px |
| `--ds-lh` | 1.55 | 行高 |
| `--ds-r-1 … 4` | 4 / 7 / 10 / 14 px | 输入框 4、按钮 7、卡片 10、大面板 14 |
| `--ds-sp-1 … 7` | 4 / 8 / 12 / 16 / 20 / 24 / 32 px | 间距阶 |
| `--ds-sidebar-w` | 250px（≤1440 时 232px） | 侧栏宽 |
| `--ds-rail-w` | 64px | 侧栏折叠成图标条 |
| `--ds-topbar-h` | 56px（≤640 时 50px） | 顶栏高 |
| `--ds-pad-x` / `--ds-pad-y` | `clamp(14–26px)` / `clamp(12–20px)` | 内容区留白，随视口流体 |
| `--ds-ease` / `--ds-dur` | `cubic-bezier(.2,.7,.3,1)` / 140ms | 动效只做状态反馈，不做装饰 |

### 3.2 语义色（每套预设各定义一份）

| 令牌 | 语义 | 用在哪 |
|---|---|---|
| `--ds-bg` | 最底层画布 | `html`、滚动缝 |
| `--ds-bg-elev-1` | 一级面板 | 表格卡、侧栏、弹窗底 |
| `--ds-bg-elev-2` | 二级面板 | 工具条、下拉菜单、内嵌块 |
| `--ds-bg-elev-3` | 三级面板 | 表头、分组标题、嵌套卡片 |
| `--ds-bg-hover` / `--ds-bg-active` | 悬停 / 按下 | 行 hover、按钮按下、当前项 |
| `--ds-bg-sunken` | 凹陷 | 输入框内底、代码块 |
| `--ds-line` / `--ds-line-2` | 分隔线 / 强分隔 | 表格行线、卡片边框 |
| `--ds-text` / `-2` / `-3` | 主 / 次 / 弱文字 | 正文 / 说明 / 占位与辅助 |
| `--ds-text-inv` | 反色文字 | 强调色块上的字 |
| `--ds-ok` / `warn` / `danger` / `info` | 状态 | 成功 / 待办 / 删除与告警 / 提示 |
| `--ds-accent` / `-text` / `-ink` | 强调 | 主按钮底 / 强调文字 / 强调底上的字 |
| `--ds-sh-1…3` | 阴影 | 卡片 / 浮层 / 抽屉 |
| `--ds-ring` | 焦点环 | 输入框 focus、键盘焦点 |

### 3.3 7 套预设（`data-theme`）

| key | 名称 | 画布 `--ds-bg` | 正文 | 定位 |
|---|---|---|---|---|
| `ink` | 墨黑（默认） | `#0e1116` | `#e7ecf4` | 中性墨底 + 黄铜强调，标准工作台 |
| `graphite` | 石墨 | `#121416` | `#e4e7ea` | 冷灰、对比略低，适合长时间读表 |
| `navy` | 深海 | `#0b1017` | `#e3ebf4` | 近黑蓝面 + 冷青强调，**无紫蓝渐变** |
| `wine` | 酒红 | `#120e10` | `#f0e7e9` | 保留旧"酒红"气质但压暗到可读范围 |
| `forest` | 墨绿 | `#0d1211` | `#e4eee9` | 旧 `green` 的正式名 |
| `amber` | 暖棕 | `#13100c` | `#f1eade` | 旧 `orange` 的正式名，去掉刺眼饱和橙 |
| `paper` | 暖纸（唯一浅色） | `#f3f0e9` | `#1a1c18` | 白天/打印阅读，暖纸底不用纯白 |

旧主题名兼容：`dark → ink`、`green → forest`、`orange → amber`。`theme-boot.js` 里做 canonical 映射，`theme.css` 里用选择器属性列表兜底，老用户的偏好不会失效。

### 3.4 8 个强调色（`data-accent`，与预设解耦）

`brass`（默认，黄铜 `#d8a24a`）、`copper`（`#c07a55`）、`teal`（`#45a89a`）、`green`（`#63a86f`）、`steel`（`#6494bd`）、`crimson`（`#c9605c`）、`sand`（`#c3ad82`）、`slate`（`#8b9db1`）。

浅色预设下强调色自动压深一档并改白字（8 条 `[data-theme="paper"][data-accent="..."]` 规则），保证纸底上 ≥4.5:1。

### 3.5 4 档字号（`data-font`）

| key | `--ds-fs-scale` | 适用 |
|---|---|---|
| `compact` | 0.92 | 1024 小屏、台账页想多看几行 |
| `std` | 1（默认） | 标准 |
| `comfort` | 1.08 | 视力较弱的老教师 |
| `large` | 1.18 | 投影 / 远程查看 |

字号只以 `--ds-fs-*` + `--ds-fs-scale` 表达，所以切档位是**全站等比缩放**，不是单点放大。旧变量 `--font-scale` 仍同步写一份，兼容历史引用。

---

## 4. Bootstrap 5.3 变量映射（不用覆盖层的核心手段）

`theme.css` 末尾把 Bootstrap 自己的 CSS 变量接到我们的令牌上，Bootstrap 组件就自动变深色，完全不必写 `.btn-primary { background: xxx !important }` 这类补丁。

```
--bs-body-bg: var(--ds-bg)              --bs-body-color: var(--ds-text)
--bs-border-color: var(--ds-line)       --bs-secondary-bg: var(--ds-bg-elev-2)
--bs-primary: var(--ds-accent)          --bs-link-color: var(--ds-accent-text)
--bs-modal-bg: var(--ds-bg-elev-1)      --bs-dropdown-bg: var(--ds-bg-elev-2)
--bs-table-bg: transparent              --bs-table-border-color: var(--ds-line)
--bs-table-striped-bg: color-mix(in srgb, var(--ds-text) 4%, transparent)
--bs-table-hover-bg: var(--ds-bg-hover)
--bs-focus-ring-color: color-mix(in srgb, var(--ds-accent) 35%, transparent)
```

新增组件前先问：能不能靠映射 `--bs-*` 解决？能就不写覆盖规则。

---

## 5. 外壳布局（ds.css B 段）

```
.app-shell      grid: [--ds-sidebar-w] [1fr]      侧栏 + 主区
├─ .app-sidebar   .app-sidebar-brand + .app-sidebar-nav + .app-sidebar-footer
└─ .app-main
   ├─ .app-topbar   左：面包屑 .app-breadcrumb；右：搜索 / 学期选择 / 主题 / 用户 .app-user
   └─ .app-content   ← 每页内容从这里开始，可加 .is-fill 让面板撑满
```

- 侧栏分组用 `.app-nav-group` + `.app-nav-group-label`；当前项 `.app-nav-link.is-active`，左侧 2px 强调色竖条 + 强调色图标。
- 折叠态 `.app-shell.is-rail`（64px 图标条）；移动端 `body.sidebar-mobile-open` 抽屉 + `.app-sidebar-overlay` 遮罩。
- `.app-content.is-fill`：面板撑满可视高、表格内部滚动，用于台账/名册这类"整屏一张表"的页面；不写死像素高。

### 页面骨架（C 段）

```
.page-header       .page-title + .page-desc + 右侧主操作 .ds-head-actions
.panel             面板容器（.panel.is-fill 可撑满）
  .panel-toolbar   工具条：左 .search-box / 筛选，右 .btn-group-action
  .table-card      表格卡（自带圆角、边框、横向滚动）
    .data-table    数据表
```

**工具条铁律**：可见按钮 ≤2 个，其余全部收进 `.ds-more`（"更多"菜单）；表格行内操作 ≥3 个时折叠成 `.ds-kebab`（竖三点）。这条由 `ui.js` 自动执行，但页面也要按这个写，别指望脚本兜底。

---

## 6. 组件规范

| 组件 | 类 / 规格 | 要点 |
|---|---|---|
| 按钮 | `.btn`，高 34（默认）/ 28（`.btn-sm`）/ 40（`.btn-lg`），圆角 7 | 主操作 `.btn-primary`、次级 `.btn-secondary`、危险 `.btn-danger` 或 `.btn-outline-danger`、纯图标 `.btn-icon`、无边框 `.btn-ghost`；一屏只允许一个 primary |
| 输入 | `.form-control` / `.form-select`，高 34，圆角 4 | 底 `--ds-bg-sunken`、边框 `--ds-line`、focus 用 `--ds-ring`；不许出现原生白底 |
| 表格 | `.table-card > .data-table` | 表头 `--ds-bg-elev-3` 且 sticky；斑马纹为 `--ds-text` 4% 混合（极淡）；hover `--ds-bg-hover`；选中 `--ds-bg-active` + 首列 inset 2px 强调色；数字列右对齐（`.col-money` / `.col-num`），等宽字体 |
| 徽章 | `.badge` + `-primary/-success/-danger/-warning/-info` | 高 20、全圆角、16% 底色 + 35% 边框 + 原色文字；禁止实心高饱和大色块 |
| 弹窗 | `.modal-dialog-centered`，大表单加 `modal-xl` | 底 `--ds-bg-elev-1`，头/脚 1px `--ds-line` 分隔；按钮顺序固定"取消在左、确认在右"；必须带 `aria-label` |
| 下拉 / 更多 | `.ds-more` + `.ds-more-btn`；表格行 `.ds-kebab` | 点击外部或 Esc 关闭；同一工具栏只允许一个"更多"（`ui.js` 会复用已有 `.ds-more`） |
| 主题面板 | `.ds-theme-panel`（由 `theme-switcher.js` 生成） | 工作台内轻量浮层：7 个色块（4 列栅格）+ 8 个强调点 + 4 个字号档 + 重置；实时预览、立即落库；**禁止**做成拟物对话框 |
| 空状态 | `td.empty-tip` / `.ds-empty` | 居中、`--ds-text-3`、垂直内边距 30px |
| 提示条 | `SJ.Dialog.toast()` | 顶部居中，4 秒自动消失，`data-kind` 区分 ok / warn / danger |

---

## 7. 响应式断点（L 段，9 个 @media）

| 断点 | 动作 |
|---|---|
| `min-width: 1800px` | 留白放大到 32 / 24，统计卡最小 200px |
| `max-width: 1440px` | 侧栏 232px，留白 18 / 14，页面标题降一档 |
| `max-width: 1180px` | 侧栏转抽屉（`fixed` + `translateX(-100%)`），主区占满 |
| `max-width: 1024px` | 工具条强制换行：`.search-box` 与 `.btn-group-action` 各占 100% 宽；学期选择器只留控件 |
| `max-width: 860px` | 顶栏搜索隐藏、用户只留头像；弹窗宽 `calc(100vw - 20px)`；双列栅格转单列 |
| `max-width: 640px` | 单列、按钮整行、页头竖排、表格横滑、弹窗页脚按钮满宽 |
| `prefers-reduced-motion` | 动效降到 0.01ms，关闭滚动字幕 |

**五个验收视口**：1920×1080 / 1600×900 / 1366×768 / 1280×720 / 1024×768。任何页面在这五档上出现横向溢出、元素重叠、文本截断，即判不合格（判定脚本 `tools/ui-check.js`）。

---

## 8. 主题运行时（theme-boot.js + theme-switcher.js）

### 8.1 防首屏闪白三重保险

1. `<html>` 上写死静态默认 `data-theme="ink" data-accent="brass" data-font="std"` —— 浏览器解析到第一行就是深色；
2. `theme-boot.js` 作为 head 第一个**同步**脚本，读到偏好立刻改写 `data-*` 与 `--ds-fs-scale`；
3. `theme.css` 里 `html { background: var(--ds-bg) }` + `color-scheme` —— 即使样式表还没加载完，画布底也不是白的。

### 8.2 存储与账号隔离

| 键 | 作用 |
|---|---|
| `sj_theme_pref:<username>` | 账号级偏好。一台电脑多位老师共用，各记各的 |
| `sj_theme_pref` | 未登录 / 旧版全局键，作兜底 |
| 同名 cookie | Electron `file://` 场景 localStorage 不可靠时的兜底 |
| 旧结构 `{theme:'auto', fontScale:1.1}` | 读入即归一化为 `{theme,accent,font}`，老偏好不丢 |

### 8.3 对外 API

`ThemeSwitcher.mount(target)` / `.open()` / `.close()` / `.set({theme,accent,font})` / `.read()` / `.apply()` / `.presets()` / `.accents()` / `.fonts()`。跨标签页靠 `storage` 事件同步；切换只改变量、不重载页面，因此零闪烁。

---

## 9. 无障碍与可读性

- **对比度硬指标**：正文 ≥ 4.5:1，弱文字也 ≥ 4.5:1（实测见 §12），大字号标题 ≥ 3:1。
- 焦点必须可见：键盘 Tab 落到输入框、按钮、行内操作都要有 `--ds-ring`，不许用 `outline: none` 了事。
- 图标按钮补 `aria-label`（`ui.js` 会兜底补，但页面自己写更准）。
- 颜色不单独承载语义：状态 = 颜色 + 文字/图标，不能只靠红点。
- 佤文与中文混排不做 `text-transform`，不按英文规则首字母大写。

---

## 10. 打印与白纸（受保护区，不要令牌化）

打印链路（成绩单、政教记录、公文通知、值周安排、证件卡）保持**白纸黑字 + 固定列宽**——这是"交出去贴在墙上的纸"，不是屏幕 UI：

- 所有打印规则必须写在 `@media print` 内，或独立的 `.wd-paper` / `.notice-paper` / 证件卡预览容器里；
- 这些区块允许保留 `!important` 与固定 px 列宽（A3 横向成绩表 41 列、A4 纵向公文），因为目标是纸质还原，不是响应式；
- 白底容器在核验时会命中"白底"告警，属**预期内**：目前全站唯一命中就是 `week-duty` 的 `div.wd-paper`（5 个视口各 1 条，共 5 条）。

屏幕面规则一律不许用 `!important`。要压过第三方注入样式时，用选择器特异性，例如公告模块：

```css
/* 公告模块注入浅色样式表且后加载，用 (0,3,1) 特异性稳压，不用 !important */
html[data-theme][data-accent][data-font] .notice-cat-btn {
  background: var(--ds-bg-elev-1);
  border-color: var(--ds-line);
  color: var(--ds-text);
}
```

---

## 11. 开发约定（写页面的人照这个做）

1. 新页面从 `pages/grade.html` 复制骨架（它是冻结的样板页），只换内容与数据逻辑。
2. 私有 `<style>` ≤ 40 行，只允许 `var(--ds-*)`；禁止出现十六进制硬编码颜色（打印段除外）。
3. 颜色、字号、间距、圆角，一个裸值都不许写；需要新值先在 `theme.css` 加令牌。
4. 不要动这七个基座文件：`theme.css`、`ds.css`、`layout.js`、`ui.js`、`common.js`、`theme-boot.js`、`theme-switcher.js`。要改先改规范、再改基座、最后全站回归。
5. 交付前必跑：`node tools/ui-check.js --pages <你的页> --viewports 1366x768,1920x1080,1024x768`，要求 `hOverflow:false`、`white:[]`（白纸段除外）、`ready:true`。
6. 佤文/中文文本值不做规范化；导入导出保留原始空格与写法。

---

## 12. 实测基线（2026-12-01）

| 指标 | 改前 | 改后 |
|---|---|---|
| 自研 CSS 行数 | 6047（style 1706 + design-system 3192 + v2-override 136 + theme-switcher 1013） | **2112**（theme 360 + ds 1729 + datepicker 23） |
| 设计系统层 `!important` | 564 | **0**（仅注释出现字样） |
| 页面内 `!important` | 564 | 440，其中 415 在 `@media print`；屏幕面仅 23，全在公文/证件的打印 HTML 字符串 |
| `@media` 查询 | 14 | 9（另有 `prefers-reduced-motion`） |
| 正文对比度 | 未测 | 7 预设正文 **12.86–15.08:1**；次级 6.44–8.19:1；弱文字 ≥4.5（graphite 4.81、paper 4.76） |
| 全站核验 | 无 | 47 页 × 5 视口 = **235 条全 ok**（溢出 0 / 重叠 0 / 截断 0 / 硬宽 0；白底 5 条全为 `.wd-paper`） |

回滚：旧四件已归档到 `.backup-ui-rebuild-20261201/css-legacy/`，把各页 `<link>` 改回 `style.css + design-system.css + v2-override.css + theme-switcher.css` 即可回到旧外观。
