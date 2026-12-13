# 第三阶段 · 品牌影响力（GEO）仪表盘

日期：2026-12-13。状态：独立分支开发及验收环境，等待管理者确认；不合并、不推送 main。

## 1. 基准与并行开发保护

- 第一阶段已提交基准：`b17c0745a310f79623533765416aa11bc0e2f740`（`feat: unify dashboard themes and design system`）。
- 分支：`feat/geo-dashboard-redesign`。
- Worktree：`/Users/zhiqian/.codex/worktrees/geo-dashboard-redesign/heping-hospital-console`。
- 原项目：`/Users/zhiqian/Documents/Codex/2026-12-09/https-github-com-kiranism-next-shadcn/heping-hospital-console`。
- 从正式提交创建工作树，没有复制原目录内 CodeBuddy 未提交的活动页、公共组件或规范变更。原目录的审计报告、第一阶段验收材料及 DEVELOPMENT-HANDOVER.md 仅只读参考；其中“未提交”说明早于 Git 提交，以上述正式提交为准。
- 3000 保持原服务。独立预览使用 **3113**、独立工作树内 `.next-brand-test` 构建目录，未占用活动页测试端口。
- 未修改共享 DEVELOPMENT-HANDOVER.md、主题、导航、总览、活动、口碑、员工管理、模型模块、认证逻辑或数据库结构。

## 2. 页面与功能迁移

沿用第一阶段尺寸/主题/业务语义令牌及 `DashboardPageHeader`、`DashboardGrid`、`MetricCard`、`ChartCard`、`DetailEntry`。没有修改公共组件文件。

| 区域 | 12列布局 | 内容及交互 |
| --- | --- | --- |
| 顶部 | 全宽 | 标题、对象、日期、AI平台、关键词、原问题、有效分母、最后监测日期、本地样本状态；检测口径/样本说明入口 |
| 第一排 | 3＋3＋3＋3 | 提及率、单独推荐率、正面率、声量排名；Hover解释、点击样本或完整同行分析，保留并列与缺失状态 |
| 第二排 | 7＋5 | 真实可见度趋势、紧凑自身声量环与排名；历史详情、声量明细入口 |
| 第三排 | 7＋5 | 自身固定置顶＋同行前五横向比例条；右侧六平台列表及正中负横向评价条；保留证据下钻 |
| 第四排 | 4＋4＋4 | 品牌印象摘要、原始信源/去重链接/明确引用摘要、监测记录入口 |

主面板下移除的大表、复杂图与说明没有删除，进入同一个大规格 Sheet：

- 完整同行排名：搜索、医院性质筛选、分页、自身保留、平台覆盖、声量分母、各对象原文证据；完整声量环和历史声量趋势保留。
- 历史/监测记录：原问题搜索、分页、推荐/情感/出现位置/信源数、原始回答四标签（原文、品牌分析、信源、搜索过程）、分享链接及复制功能。
- 品牌印象：全部标签、来源平台、原文及相关性证据；保留“未经核实”。
- 信源：原始返回记录、文章网站排行、实际搜索词、品牌相关/全部切换、标题摘要链接、引用状态；不推断官方归属或引用关系。
- 检测口径：最终正文/实际搜索词/信源标题摘要/执行过程独立统计，跨问题辅助线索保留；样本限制与原始采集积分说明仍可查看。
- 正面、中性、负面、无评价/待判断均能打开实际样本列表；无样本保持空状态。

Sheet 使用 `--dashboard-sheet-width-lg`（850px，上限100vw），通过内联宽度避免基础 Sheet 的响应式 max-width 覆盖。详情内部按内容自然滚动，复杂表格可局部横向滚动，不裁切原文。由详情进入回答后支持返回分析/样本列表。

## 3. 颜色与数据边界

- 图标、自身高亮、声量图形使用 `--dashboard-accent`；强调文字使用 `--dashboard-accent-text`。
- 趋势与同行系列来自 `--chart-*`。局部 `--geo-series-solo` 只由既有 chart-2 与 foreground 混合，保护浅色可读性；配合虚线/标记区分，不新增主题配置或硬编码调色板。
- 评价使用 `--sentiment-*`；未测试/失败使用既有 `--status-*`。不把“未提及”标为错误。
- 样本按对象原问题、日期及平台过滤，医院与专家分母独立，统计模块、命中/别名/人工证据规则未改。
- 单日期只显示真实点，不补曲线或涨跌幅。声量是所有识别对象的提及样本数之和，不是有效回答数或现实市场份额。
- 新摘要中的“去重链接”仅对非空 URL 去重，不声称完成文章实体去重；明确引用只计 cited=true，unknown 保持未知。完整来源仍可追溯。

## 4. 测试及统计一致性

运行记录、截图与 JSON 在本工作树同级 `../work/phase3-geo/`，并收录本阶段 ZIP。

| 检查 | 结果/依据 |
| --- | --- |
| Typecheck | `bun run typecheck`；通过 |
| Lint | `bun run lint`；0错误，13条既有警告（未扩展修改其他模块） |
| Build | `bun run build`；独立 `.next-brand-test` 生产构建通过 |
| 现有GEO规则测试 | `bun run test:brand`；11项通过，无真实数据用例跳过 |
| 新布局浏览器回归 | `bun run test:brand:ui`，使用3113临时账号及本地数据副本；2组：交互/筛选/权限/尺寸＋全部主题明暗 |
| 统计一致性 | `node scripts/verify-geo-layout-data.mjs`；同一快照、2对象×7平台选项×4日期范围，共56组完整 aggregate 对象与基准逐项一致 |
| 数据保护 | aggregate/types/config/parse/annotations 与第一阶段逐字相同；6份数据、169条原始来源；不改原始JSON |
| 外部调用 | 浏览器测试记录外部请求0、业务写请求0、页面脚本错误0；同步关闭，模型网关指向不可用回环端口，未调用业务模型 |

GEO 浏览器入口配置改为本阶段新套件。旧 `tests/brand-e2e` 保留供历史参考，其“GEO与活动布局像素完全一致”等第一阶段断言不再适用于本次已授权布局变化；新套件覆盖对应数据、主题、权限及详情行为，而不锁死活动页布局。

首轮构建曾因新工作树缺少认证密钥失败，随后使用独立随机本地密钥通过；没有导入正式服务密钥。测试编写期间修正了选择器与路由播报器的匹配问题、单点图无曲线路径的取样方式，以及Tooltip实际使用data-slot而非tooltip角色的匹配方式；指标解释使用独立信息图标，不嵌套在卡片按钮里，截图等待既有主题切换动画结束。密集重复登录触发过原有限流，未放宽认证策略。

## 5. 实际尺寸与可读性

蓝紫、侧栏展开：KPI约100px高；趋势/声量约225px高；第三排对比约318px高（六个完整对象），右侧平台约182px、评价约113px；底部入口约108px高。网格间隔12px。

| 视口 | 内容高/可用高 | 结果 |
| --- | --- | --- |
| 1440×900 | 934/821px | 主要分析板块可见；辅助入口少量滚动；无整页横向溢出 |
| 1280×800 | 934/721px | 保留12列桌面布局、完整名称和六个平台，允许必要纵向滚动；无整页横向溢出 |
| 1440×1000 | 934/921px | 接近一屏；无整页横向溢出 |
| 390×844 | 自然纵向布局 | 两列指标、单列分析/详情入口；无整页横向溢出 |

以上为实际数据、默认筛选下的测量，不承诺任意长名称/浏览器缩放/未来数据量都无需滚动。未用极小字号、隐藏重要内容或固定裁切强行凑一屏。

## 6. 修改文件与潜在冲突

| 文件 | 原因 |
| --- | --- |
| src/features/brand-influence/components/brand-dashboard.tsx | GEO独占布局、公共组件接入、详情内容迁移与入口 |
| src/features/brand-influence/components/brand-dashboard.module.css | GEO独占响应式网格及局部样式 |
| playwright.brand.config.ts | GEO现有测试入口转到第三阶段套件 |
| playwright.geo-phase3.config.ts | 独立3113 Chrome验收配置 |
| tests/geo-phase3/dashboard.spec.ts | 新布局的真实数据、交互及20主题模式回归 |
| scripts/geo-preview-server.mjs | 从原库只读备份到临时目录，独立认证、数据及生产预览 |
| scripts/verify-geo-layout-data.mjs | 与第一阶段同快照完整统计结果比较 |
| docs/handover/phase3-geo-dashboard.md | 本交付说明 |

公共业务文件修改：**0**。与 CodeBuddy 活动页预期无直接文件重叠；未来合并仍须检查其公共 MetricCard/皮肤/设计规范的修改是否向后兼容，并重跑本阶段套件。不得以本工作树的旧公共文件覆盖活动分支的新实现。

## 7. 预览及复现

当前预览：`http://localhost:3113/dashboard/brand-influence`。复制的账号库允许用原有账号密码登录；建议使用独立浏览器窗口/隐私窗口，避免同一localhost的认证Cookie与3000相互替换。正式账号库未写入。

环境只保留独立数据副本；不会自动同步腾讯文档，也不连接真实模型管理网关。临时测试账号只存在预览副本，随机密码不写入交付包。不要把本地数据、`.env.local`、`../work/*runtime*.json`或浏览器认证状态上传Git。

停止/重启只操作本工作树的预览进程。复现时先安装既有依赖、设置本工作树私有随机认证配置，再构建；明确指定原项目只读源：

```sh
bun install --frozen-lockfile
# 在本工作树.env.local配置随机BETTER_AUTH_SECRET、BETTER_AUTH_URL=http://localhost:3113、
# ACTIVITY_TEST_DIST_DIR=.next-brand-test、ACTIVITY_AUTO_SYNC=false、NEXT_PUBLIC_SENTRY_DISABLED=true
bun run build
GEO_SOURCE_PROJECT=/原项目绝对路径 node scripts/geo-preview-server.mjs
# 另一个终端
bun run test:brand:ui
node scripts/verify-geo-layout-data.mjs
```

统计一致性脚本另需工作树忽略目录 `data/brand-influence/normalized.json` 的同一份私有快照；规则测试真实样本用例另需 raw/。不重新采集或调用付费API。

## 8. 已知限制及待验收

- 当前仅单日、每对象3份有效回答，不能证明长期趋势；教授未被提及、无有效评价，按原逻辑显示0%/暂无样本。
- 没有真实失败采集样本、负面GEO评价、多个监测日期；这些分支保留原数据处理及空状态，未伪造样本完成视觉验收。
- 没有新加官方来源分类、自动语义判断或实体级信源去重；医院性质及同行单独推荐保持待核验。
- 浏览器套件需本地私有样本；公开仓库缺样本不能冒称完成真实链路验证。
- 原框架已有Google Sans Flex回退字体警告、metadataBase提示和13条Lint警告，本次未越界修复。
- 保留独立分支、工作树和3113预览，等待管理者验收；不得自动合并、推送main或进入口碑页重构。
