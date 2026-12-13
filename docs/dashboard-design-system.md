# 业务仪表盘设计规范（第一阶段）

适用范围：活动数据、品牌影响力、品牌口碑三个业务仪表盘，以及之后新增的同类页面。
总览页、三个页面的布局、统计口径、数据库与外部接口不在本规范调整范围内。

## 1. 不变量

- 10 套主题与深浅模式全部保留；只改用户可见名称，主题内部 `value`（ID）、配色、字体与已保存的主题设置不变。
- 业务语义色的含义不随主题改变：正面绿 / 中性灰 / 负面红，成功绿 / 警告琥珀 / 错误红。
- 不硬编码任何主题专属颜色（例如 Discord 紫），不新增第二套主题系统。
- 页面布局、板块数量、数据口径保持不变；本阶段只统一主题与公共设计规范。

## 2. 主题显示名

`src/components/themes/theme.config.ts` 的 `name` 为用户可见名称，`value` 为内部 ID（保持不变）。

| 内部 ID       | 显示名   |
| ------------- | -------- |
| `claude`      | 暖陶橙   |
| `discord`     | 蓝紫     |
| `supabase`    | 翡翠绿   |
| `vercel`      | 琥珀蓝   |
| `mono`        | 石墨灰   |
| `notebook`    | 素纸手账 |
| `light-green` | 青柠绿   |
| `zen`         | 禅意暖灰 |
| `astro-vista` | 星空暖橙 |
| `whatsapp`    | 松石绿   |

主题选择器、外观设置、命令面板都从 `THEMES` 读取名称，不需要单独修改。

## 3. 颜色规则

### 3.1 主题令牌（跟随主题）

`--background` `--foreground` `--card` `--muted` `--muted-foreground` `--border` `--ring`
`--primary` `--accent` `--destructive` 以及 `--chart-1` … `--chart-5`。

- `--chart-1` … `--chart-5` 只表示**数据系列身份**（折线、柱、饼、同行对比、图例色块）。
- 图表色不保证能当文字：实测 `--chart-1` 直接作小字时，最低对比度只有 1.34:1（青柠绿·浅色）。

### 3.2 业务语义色（不跟随主题）

定义在 `src/styles/globals.css` 的 `:root` 与 `.dark`，不写进任何主题文件。
只随深浅模式变化，取值按“每套主题的卡片、弹层、页面背景上小字都不低于 4.5:1”选定。

| 令牌                       | 含义                       | 浅色                    | 深色                   |
| -------------------------- | -------------------------- | ----------------------- | ---------------------- |
| `--sentiment-positive`     | 正面评价                   | `oklch(0.46 0.12 157)`  | `oklch(0.77 0.14 157)` |
| `--sentiment-neutral`      | 中性评价                   | `var(--muted-foreground)` | `var(--muted-foreground)` |
| `--sentiment-negative`     | 负面评价                   | `oklch(0.52 0.17 25)`   | `oklch(0.74 0.17 25)`  |
| `--status-success`         | 操作成功 / 已处理          | `oklch(0.46 0.12 157)`  | `oklch(0.77 0.14 157)` |
| `--status-warning`         | 待关注、待核实、待确认     | `oklch(0.5 0.14 62)`    | `oklch(0.8 0.14 80)`   |
| `--status-error`           | 错误、采集失败、高风险     | `oklch(0.52 0.17 25)`   | `oklch(0.74 0.17 25)`  |

每个令牌都有 `*-soft` 变体（12% 混色到 `--card`），用于文字后面的浅色底。
Tailwind 工具类：`text-sentiment-positive`、`bg-status-warning-soft`、`text-status-error` 等。

实测最低对比度（10 主题 × 深浅 × 卡片/弹层/页面背景）：浅色 正面 5.78、负面 5.24、警告 4.91、中性 4.69；
深色 正面 6.46、负面 4.97、警告 6.67。

用法约定：

- 评价倾向（正面/中性/负面）用 `sentiment-*`；处理进度、采集状态、核对提示用 `status-*`。
- 语义色必须与文字或图标同时出现，不能只靠颜色表达含义。
- 中性色有意保留为主题的 `--muted-foreground`：它表达“无倾向”，且各主题下都已满足 4.5:1。
- 状态色按“只有健康状态是成功”分配：成功 → `--status-success`，
  未完成 / 未接入 / 待处理 → `--status-warning`，失败 / 异常 → `--status-error`。
- 同一状态在徽章与纯文字中要用同一个令牌（例如“采集失败”文字与徽章都用 `--status-error`），
  不需要给所有状态都加颜色。
- 行悬停高亮（背景为 `--accent`）时，块内文字改用 `--accent-foreground`；
  保持 `--muted-foreground` 会在部分主题下低于 4.5:1。
- 小方块、序号、标签这类压在 `--muted` 上的次要文字用 `--foreground`；
  `--muted-foreground` 压在 `--muted` 上最低只有 4.12:1。

### 3.3 强调色（跟随主题但带对比度保护）

定义在 `src/styles/globals.css`，由主题的 `--chart-1` 与 `--foreground` 混合得到。

| 令牌                       | 组成                                   | 用途                                   | 实测最低对比度 |
| -------------------------- | -------------------------------------- | -------------------------------------- | -------------- |
| `--dashboard-accent`       | `color-mix(in oklch, var(--chart-1) 55%, var(--foreground))` | 图标、进度条、边框、高亮底色等图形     | 3.67（页面背景）/ 3.78（卡片） |
| `--dashboard-accent-text`  | `color-mix(in oklch, var(--chart-1) 45%, var(--foreground))` | 链接、小字强调、悬停文字               | 4.79（弹层）/ 5.00（页面背景）/ 5.15（卡片） |

Tailwind 工具类：`text-dashboard-accent-text`、`bg-dashboard-accent`、`border-dashboard-accent`。

规则：

- 需要“跟随主题的强调色”时，用这两个令牌，不要直接写 `--chart-1`。
- 文字背景染色用 `--dashboard-accent` 的 22% 透明度：实测前景文字最低 5.03:1。
  原来的 25% / 32% `--chart-1` 染色在素纸手账·深色下只有 4.45:1 / 3.66:1。
- 数据系列颜色保持 `--chart-*`，不要改成强调色。

## 4. 尺寸令牌

定义在 `src/styles/globals.css`，使用 px/rem，避免主题的 `--spacing`、`--radius` 改变密度。
数值与三个页面现状一致，接入后不会移动任何现有板块。

| 令牌                                  | 值                            |
| ------------------------------------- | ----------------------------- |
| `--dashboard-page-padding`            | `16px 20px`（移动端 `14px`）  |
| `--dashboard-page-title-size`         | `20px`，行高 `1.3`            |
| `--dashboard-page-description-size`   | `12px`                        |
| `--dashboard-grid-gap`                | `12px`                        |
| `--dashboard-card-padding`            | `12px 16px`（移动端 `12px`）  |
| `--dashboard-card-gap`                | `8px`                         |
| `--dashboard-card-title-size`         | `14px`                        |
| `--dashboard-metric-size`             | `clamp(23px, 2.1vw, 34px)`（移动端 `25px`） |
| `--dashboard-metric-note-size`        | `10px`                        |
| `--dashboard-kpi-min-height`          | `100px`（建议 100–115px）     |
| `--dashboard-chart-min-height`        | `200px`（建议 200–230px）     |
| `--dashboard-sheet-width-sm/md/lg`    | `480px` / `720px` / `850px`   |

抽屉宽度预设已定义。第一阶段三个页面未统一接入（现状 384 / 850 / 780px），
第二阶段活动数据仪表盘已按内容类型接入：单项活动用 `--dashboard-sheet-width-md`（720px），
明细列表、科室分析详情、口径与目标、数据质量用 `--dashboard-sheet-width-lg`（850px），
并保留 `max-width: 90vw`。品牌影响力与品牌口碑页面仍待各自布局重构时处理。

## 5. 公共组件

### 5.1 共享皮肤 `src/components/dashboard/dashboard-visuals.module.css`

- 页面级：`frame`、`metric`、`metricValue`、`metricNote`、`panel`、`panelTitle`。
- 组件级：`pageHeader`、`pageTitle`、`pageDescription`、`pageActions`、`grid`、`metricCard`、
  `metricLabel`、`metricIcon`、`chartCard`、`panelHeader`、`panelDescription`、`compactCard`、
  `compactLabel`、`compactValue`、`ranking`、`rankingItem`、`rankingHighlight`、`rankingRank`、
  `rankingBody`、`rankingValue`、`detailEntry`。
- 语义类：`statusSuccess` / `statusWarning` / `statusError`、`sentimentPositive` / `sentimentNeutral` / `sentimentNegative`。

### 5.2 组件 `src/components/dashboard/dashboard-primitives.tsx`

| 组件                  | 用途                                   |
| --------------------- | -------------------------------------- |
| `DashboardPageHeader` | 页面标题、说明与右侧操作               |
| `DashboardGrid`       | 网格容器（列数由业务页面决定）         |
| `MetricCard`          | 核心指标卡：一个主数字 + 标签 + 备注   |
| `ChartCard`           | 普通图表卡：标题行 + 图表内容          |
| `CompactCard`         | 紧凑数据卡：标签 + 数值，无图表        |
| `RankingList` / `RankingItem` | 排行列表：顺序表达含义，颜色只做高亮 |
| `DetailEntry`         | 打开详情的入口：正文色 + 下划线        |
| `ToneText`            | 带业务语义的文字（`tone` 决定语义色）  |

`MetricCard` 的可选属性（第二阶段新增，向后兼容）：

| 属性          | 作用                                                                 |
| ------------- | -------------------------------------------------------------------- |
| `hint`        | 标签行内的附加控件（例如口径 Tooltip 触发器），位于卡片按钮之外，避免交互元素嵌套 |
| `actionLabel` | 卡片可下钻时按钮的无障碍名称，例如 `查看活动场次明细`                 |

卡片可点击时，整张卡片都是点击目标（按钮 `::after` 覆盖卡片），`hint` 通过 `.metricHint` 保持可交互。

用法示例：

```tsx
import {
  ChartCard,
  DashboardGrid,
  DetailEntry,
  MetricCard,
  RankingItem,
  RankingList,
  ToneText
} from '@/components/dashboard/dashboard-primitives';

<DashboardGrid className='grid-cols-4'>
  <MetricCard label='活动场次' value='128' note='目标 150 场' onClick={openDetail} />
</DashboardGrid>;

<ChartCard title='各 AI 平台表现' description='未测试与未提及分别展示'>
  <ChartContainer config={config}>…</ChartContainer>
</ChartCard>;

<RankingList>
  <RankingItem rank={1} value='32 场' highlighted onClick={open}>
    消化内科
  </RankingItem>
</RankingList>;

<ToneText tone='warning'>待核实</ToneText>;
<DetailEntry onClick={open}>查看详情</DetailEntry>;
```

第一阶段不把现有三个页面重构到这些组件上（避免任何布局变化），它们用于新增板块与后续经确认的步骤。
第二阶段起，活动数据仪表盘已改用 `MetricCard`、`ChartCard`、`DetailEntry` 与共享皮肤类；
品牌影响力与品牌口碑页面仍保持第一阶段状态。

## 6. 图表约定

- 统一使用 `ChartContainer` + `ChartTooltip` + `ChartTooltipContent`；不要直接使用 Recharts 的 `Tooltip`，
  裸 Tooltip 不跟随主题的弹层与边框。
- 数据系列颜色用 `--chart-1` … `--chart-5`；系列超过 5 个时用排序、交互或标签区分，不盲目加色。
- 目标线/参考线同时用线型区分，不只靠颜色。

## 7. 验证方式

- 对比度：在真实 Chrome 中解析主题 CSS，用 canvas 取色后按 WCAG 计算（10 主题 × 深浅 × 卡片/弹层/页面背景）。
  文字 ≥ 4.5:1，大字与图形 ≥ 3:1。
- 每个主题、每种模式检查页面无横向溢出（`documentElement.scrollWidth <= innerWidth + 1`）。
- 主题切换后检查 `html[data-theme]` 与 `.dark` 是否按预期变化，页面内部不出现局部主题副本。
- 回归测试：`bun run test:reputation:ui`（3104 隔离服务，10 主题 × 深浅 + 无溢出 + 统一卡片皮肤）。
