# V1.2.1正式整合（2026-12-17）

管理者已提供并授权整合品牌部PR #3，head为 `86838755f03688ce4df5104c075087dd8dd69112`，同时保留本机文档提交 `387839b`。本次经独立release/v1.2.1工作树审查、合并及技术检查后，通过发布PR进入main；最终Hash由 `git rev-parse v1.2.1^{commit}` 核对。下方此前“等待提交”的段落为历史审计记录。

- 范围：四个品牌部文件（LaunchAgent模板、Python控制器、运行README、GEO及部署交接）与本机五份架构/规范文档。工作台、Hermes、知识库、标准入库工具分工统一，重复说明合并；移除不适用的Clerk部署要求。没有新增业务功能，没有重置数据库或模型策略，没有改布局/主题。
- 控制器审查补强：已安装服务Label和控制器路径匹配、构建/运行时校验、端口状态未知拒绝操作；只禁用/卸载自己的LaunchAgent，不按端口杀进程。Bun/Node采用独立进程组，SIGTERM后最多10秒结束仍在运行的本组进程，避免子进程遗留；启动/停止不默认拉起Docker。
- Python专项14项（临时配置、路径与XML转义、shell语法、重复入口保护、模拟启停和端口错误、有限等待、真实临时父子进程退出、日志轮转）通过。测试不安装/加载LaunchAgent，不监听端口、不触及业务库。日志5MiB并保留3份旧文件；KeepAlive只属于已获批常驻设备，其15秒间隔不是重试总次数上限。
- 既有104项业务回归（无跳过）、Schema同步、Typecheck、Lint及Build全部通过；Lint仅13条既有警告，Build保留既有字体及metadataBase提示；技术日志只保存在本机忽略目录。正式3000沿用既有进程与构建，业务代码不变，源代码main快进更新；不因模板发布重启管理者正在使用的服务。
- 品牌部已报告首次完整定时GEO运行和去重验收，本次不重复采集或调用模型；保持原Hermes配置及排程。整机重启后的登录恢复仍需品牌部实机检查，不把隔离测试当作已验证该能力。
- 品牌部同步见docs/releases/v1.2.1-upgrade.md：保留dev/brand-department、本机安装脚本/plist/.env.local、账号、所有业务库及人工纠错/报警/审计/追踪、模型配置/限额、腾讯Token和知识库。代码快进更新不自动覆盖已安装控制器，迁移在品牌部获批维护窗口完成。
- 本次仍保留项目外审计归档 `project-archives/heping-hospital-console/2026-12-17-stability-audit-BsJIPm/`，清理仅限已合并发布分支、工作树及无用构建。正式服务、数据和dev/brand-department不删除；最终发布记录以远程PR与标签为准。

---

# 项目稳定性审计与架构归档（2026-12-17，整合待品牌部提交）

- 正式main与origin/main均为 `b8458b91ad442170d27a46045af3fe2665522be8`，与已发布v1.2.0标签一致；本地v2.0.0为上游模板标签，不改动。本次准备分支为release/v1.2.1，未因创建分支而变更正式版本或标签。
- 管理者确认品牌部GEO自动化和常驻运行完成阶段性验收。审计时远程dev/brand-department仍为 `d2f2f80`，已包含在main；GitHub没有待审核PR，未见feat/brand-runtime-handover。已请求品牌部提供实际PR/提交；在取得代码前不能声称已合并常驻模板或启动/停止/重启脚本。
- 本轮通用文档补齐四层架构及双设备职责，见docs/workbench-architecture.md。docs/deployment.md移除不适用的Clerk变量和旧容器示例，改为实际Better Auth、持久数据、配置及安全升级说明；AGENTS和品牌部协同说明同步。业务代码、页面布局、主题、Hermes及既有定时任务均未改。
- 已核对旧GEO标签/模型图表分支、geo-data-import和release/v1.2.0均无main之外的提交，三个旧Worktree干净且无运行进程。清理前创建全refs Git bundle并验证；逐文件复制和SHA256校验私密数据/测试/配置，SQLite另做12份在线备份并检查完整性，V1.1 sibling-work迁移与兼容记录也归档。
- 私密恢复目录在项目外 `project-archives/heping-hospital-console/2026-12-17-stability-audit-BsJIPm/`；原已废弃GEO采集归档、历史业务备份、原始资料及正式数据均保留。不得上传归档或从其中的隔离库恢复正式库。
- 已移除geo-data-import、release-v1.1.0、release-v1.2.0旧Worktree及其中的构建/依赖/测试缓存；本地feat/geo-data-import、feat/geo-dashboard-tags-model-chart、release/v1.2.0删除。远程已合并功能/发布分支按核验后的原head清理。origin/dev/brand-department保留，不合并、不删除、不断言其本机未提交文件不存在。
- 正式3000继续由原main目录提供服务，登录页200；3107和3132无监听，不额外启动预览。正式四库逐表内容摘要与审计前相同，未改正式数据库、人工纠错、配置或密钥；主目录运行构建和回退产物保留，不停止服务、不启动Docker、不发起模型调用。
- 隔离数据副本技术回归104/104通过，无跳过；Schema同步、Typecheck、Lint（仅13条既有警告）、Build通过。技术自测和架构说明不替代品牌部待提交脚本的审查及实际部署验收。
- 后续：取得品牌部真实提交后选择性审查通用模板/服务控制与GEO交接文档，保护dev/brand-department和本地配置，经必要回归后决定发布v1.2.1；在此之前保持正式v1.2.0，不制造空版本、不把Hermes采集调度重新内置工作台。

---

# V1.2.0 GEO正式整合（2026-12-16）

管理者已验收GEO视觉和交互，并明确授权本次提交、推送、PR合并及正式版本发布，无需再次产品审批。已验收提交为 `ddf25dccdb2eed301d9af3a8e69449370bd26b84`；最终主分支提交以 `v1.2.0^{commit}` 和远程main核对。下文此前“未合并/待验收”段落是历史开发记录，不撤销本次授权。

- 远程main发布前为 `4b99a07` / V1.1.0。医院仓库远程没有V2.0.0；本地同名标签来自上游模板，不改动它。本次使用新标签V1.2.0，不覆盖历史标签。
- 在独立 `release/v1.2.0` 工作树整合GEO分支的4个提交，保留 `ddf25dc` 的完整祖先链。仅追加版本号、发布/交接规范、由既有Zod合同导出的JSON Schema及日期稳定的旧测试输入修正；没有其他功能分支或废弃内置GEO采集器。
- 标准数据接口、独立JSON Schema、完整技术示例、CLI、归档/去重/锁/原子发布及失败回滚均已完成。`geo:import`不调用模型、不控制浏览器、不改SQLite架构。动态模型偏好、12类本地图标、厂商/版本/渠道分隔、历史六平台兼容保持。
- 入口及品牌部升级方式见 [V1.2.0升级说明](./docs/releases/v1.2.0-upgrade.md)。接口为 `docs/geo-data-import-contract.md`，结构Schema为 `docs/geo-data-import.schema.json`，实际校验还须CLI进行路径/哈希/证据及跨字段检查。
- 正式数据升级前使用SQLite在线备份并核对完整性及逐表内容摘要；四个正式数据库、GEO JSON、必要口碑文件与本地私密配置备份在仓库外 `project-archives/heping-hospital-console/2026-12-16-v1.2.0-before-release/`，不上传。正式与隔离数据不互相恢复；人工纠错、报警、审计、追踪及模型限额账本保留。
- 发布技术回归104/104通过，无跳过；Schema同步、Typecheck、Lint、Build及实际浏览器模型交互通过。旧社媒测试的固定采集日期已失效，仅调整测试输入时间顺序，未修改该模块生产代码。8个业务/管理页面、5个API与总览同源数据核对结果在本机私密技术日志保留，不上传。
- 本机3000发布前没有监听，本次授权恢复正式服务；新服务保留本机正式路径和密钥，进程级关闭活动自动同步，不触发腾讯文档同步、模型调用、每日任务或Docker。3132隔离预览在正式服务就绪后停止。正式路径只在本地运行配置中指定。
- UI验收通过不等于真实数据批次入库验收。本次技术回归使用隔离目录和正式数据只读副本，未导入品牌部新批次。品牌部下一步按实际Hermes分析文件先dry-run，再由管理者按本机正式路径apply并核对；不重新配置或操作Hermes。
- 已完成：标准接口和入库技术链路、历史保留、模型图表及全部证据详情。未执行：品牌部新真实批次正式入库验收、跨电脑展示偏好同步、已有任务分析修订/信源补采的覆盖机制、其他渠道输入扩展。后几项不在本次已验收范围，不应通过改taskId绕过保护。
- 保留 `dev/brand-department` 等独立开发成果，不合并社媒采集模块，不扩大清理范围。本次发布完成即停止开发，等待品牌部同步。

---

# GEO动态模型展示追加（2026-12-16，待管理者验收）

- 保留已认可的Bento网格、卡片尺寸、柱状图及全局主题；将标题调整为「各AI模型表现」。已认可的品牌标签及柱状图提交 `4f91dc5` 安全快进整合至 `feat/geo-data-import`，未修改main或其他工作树。
- 公共模型注册表位于 `src/lib/ai-models/registry.ts`，覆盖12类身份及未知型号；`AIModelIcon` 从中央 `src/components/icons.tsx` 导出。图标全部本地发布，来源、许可及SHA256见 `public/model-icons/`，GEO使用主题色而非品牌色。
- 模型表现按渠道、厂商、系列、实际版本独立分组；Tabbit混元不等于腾讯元宝。历史版本未知保持未知；标准入库增加可选系列及采集状态元数据，不改变原任务键、内容哈希、去重或统计口径。
- 原详情抽屉增加多选/拖动/上下按钮/恢复默认，主图最多8个，全部模型可在详情查看并追溯原始样本。按登录用户隔离保存本浏览器偏好，刷新恢复，不跨电脑同步，不影响全局统计。新型号自动进入选项，真实0%、未测试、失败及分析未完成分开。
- 技术自测：模型纯逻辑8项、原GEO13项、入库17项、总览5项；实际Chrome浏览器测试涵盖鼠标拖动、取消全部、刷新保存、双用户隔离、三主题×深浅模式及1920/1440/768/390宽度。Typecheck、Lint、Build通过；既有13条Lint警告及字体/metadataBase提示未扩展处理。
- 当前预览：http://localhost:3132/dashboard/brand-influence 。仅使用隔离数据副本；3000、正式数据、Docker、模型调用、自动任务均未操作。浏览器控制工具本轮连接超时，实际交互回归改用项目现有Playwright及临时隔离账号，无批量截图。
- 准备与运行浏览器技术回归的命令见 `docs/geo-data-import-contract.md`。仍等待管理者亲自验收，不自动合并main。

---

# GEO架构调整与标准入库开发（2026-12-16，未合并main）

- 工作分支：`feat/geo-data-import`；基线正式V1.1.0 `4b99a07`。合同先行提交为`57482d0`，已推送origin/feat/geo-data-import供品牌部WorkBuddy读取。
- 正式路线：独立Hermes采集→原始知识库→Hermes GPT分析→本地geo:import→既有raw/normalized JSON与仪表盘。工作台不负责浏览器、问题生成、模型调度、采集任务或每日计划。
- `feat/geo-auto-collector`最新`3a28dce`有7个未合并提交，工作区无未提交成果。main不含该模块；未合并旧模块，也未从main做无意义删除。已停止确认属于旧预览的3107及父进程，无遗留独立geo-auto执行器。
- 旧代码bundle、patch、44份隔离任务/数据/日志共147459字节已逐文件SHA256核对，保留本机私密归档`project-archives/heping-hospital-console/2026-12-16-geo-auto-retired/`。已验证bundle可恢复，原项目切回main，旧本地分支及.geo-auto-*、旧预览.next缓存已清理；保留正式data、发布构建及其他开发分支。远程不存在旧采集分支，无远程删除操作。
- 本机检查时3000没有监听；本次不启动/停止正式服务。开发预览使用3132、独立worktree、SQLite在线备份副本、GEO数据副本及新本地认证secret，关闭活动自动同步，模型网关指向不可用隔离地址。未启动Docker，未调用模型，未修改正式数据库/原始GEO文件。
- `geo-analysis`正式模型配置1条、历史审计1条，均只读检查并原样保留。建议管理者确认不再使用后单独停用/清理策略；不能删除审计、历史调用或费用记录，不能直接改New API内部数据库。
- 入口：`bun run geo:import -- --input FILE --data-dir DIR --source-root DIR --dry-run`；正式写入改`--apply`。批次全校验、持久化原文及原始JSON、单一normalized快照原子发布、内嵌台账去重，失败不影响旧快照。
- 自然推荐与直接品牌评价分开；直接评价保留记录不计自然核心分母。Tabbit/模型渠道独立于历史六平台，不冒充厂商官网产品。归属/分析不明排除核心统计，来源缺失独立记录。原六平台样本和人工标注保持不变。
- 旧brand:import已兼容保留新增样本及台账；品牌页每30秒只读刷新。布局、主题CSS及卡片排列未改。
- 技术检查和维护说明见`docs/geo-data-import.md`，接口及完整JSON示例见`docs/geo-data-import-contract.md`。公开仓库只提交代码、说明和明确标注的技术示例，不包含真实回答、数据库、认证、环境配置或原始采集数据。
- 此分支允许推送协作；未经管理者确认不合并main。既有Hermes Agent、12月17–23日采集计划及品牌部采集开发均未操作。

---

# 开发交接 · 和平医院中控台


## V1.1.0正式版本整合（2026-12-15）

管理者已验收品牌经营总览、社媒自动处理模块及设备授权规范，并明确授权本次提交、推送、PR合并和版本标签；本次不再等待额外产品审批。集成基准为 `b122e8f`，正式发布提交以 `v1.1.0^{commit}` 和远程main为准，发布PR为 [#1](https://github.com/shishupeng66-tech/heping-hospital-console/pull/1)。此前各阶段的“未发布/待验收”描述为历史记录，不撤销本次明确授权。

- 合并范围：`feat/overview-dashboard`、`feat/social-data-pipeline`、`dev/brand-department`及Docker启动授权规范。`feat/social-collector`不在范围内，不合并、不清理、不覆盖。
- 总览复用现有活动、GEO、口碑查询与计算口径，保持原11卡片Bento结构和主题；不触发采集、同步或模型调用。
- 自动处理支持原始Excel稳定扫描、幂等去重、上下文关联、受限分析、事务发布、人工纠错优先及追踪JSON生成。已有口碑库通过`openPipeline`的可重复建表/补列与历史基线初始化升级，不用开发库替换。
- 品牌部按 [V1.1.0升级说明](./docs/releases/v1.1.0-upgrade.md) 保留本地账号、全部业务库、人工纠错/报警、DeepSeek配置与限额、腾讯Token、原始Excel、启动脚本及运行配置。实际数据目录必须显式传`--root`，不在公共代码内绑定用户名或绝对路径。
- 版本发布不代表已授权每日自动化。品牌部继续负责采集分支、浏览器自动化、Excel落盘、与正式处理模块联调及实际运行测试；通过正式自动化方案验收后才启用每日任务、常驻处理及获批预算内的自动模型分析。
- 主开发电脑维持Docker开机/登录自启关闭；启动Docker、收费测试各需对应授权。本次发布不启动Docker、不调用收费模型、不触发腾讯同步、不分析全量历史、不安装每日任务。
- 本机3000升级前使用SQLite在线备份保存业务库及必要本地运行配置，备份在仓库外私密归档目录；不从3118/3120恢复正式数据。新3000进程显式关闭活动自动同步，保留原Token及本地配置文件，避免启动时触发同步。
- 发布后关闭已验收的3118/3120；只清理干净且已完全合入main的本次功能分支和工作树，保留品牌部分支及本地恢复记录，不上传业务数据或真实模型分析记录。
- 隔离整合技术检查：77/77专项及回归测试通过（无跳过）；Typecheck、Lint（仅既有警告）、Build、冻结依赖安装通过。总览与三个业务API一致，8个业务/管理员页面返回正常，口碑30秒GET刷新正常，页面未产生业务写请求或外部请求。
- 升级兼容检查：在正式口碑库的安全副本连续初始化两次，原有业务表、人工纠错/报警、各品牌/平台统计保持不变；无新增历史待分析任务，完整性及外键检查通过。历史Excel去重及显式模拟小样本发布通过，模拟库删除；本次发布收费请求为0。
- 发布提交需经过公开仓库敏感信息扫描，仅提交代码、测试与说明。版本数据及逐条真实模型分析记录均保留本地，不作为Git交付物。


## 当前补充规范 · 双设备运行边界（2026-12-15）

本节由管理者确认，随 `feat/social-data-pipeline` 自动数据处理模块一并接受审核，尚未据此合并 main 或执行部署。后文第一至第六部分为阶段归档记录，其中“模型网关未配置”“仅保留 main”等描述保留当时历史，不作为当前设备运行状态。完整约束以 [AGENTS.md 的设备运行与授权边界](./AGENTS.md#设备运行与授权边界管理者确认2026-12-15) 为准。

| 事项 | 主开发电脑 | 品牌部正式运行电脑 |
| --- | --- | --- |
| 设备职责 | 开发、隔离测试和管理者预览 | 未来正式业务及自动化运行终端 |
| Docker 自动启动 | 保持关闭开机/登录自动启动；不得擅自调整配置 | 后续按获批的正式部署方案配置常驻运行 |
| 启动 Docker Desktop | `open -a Docker` 及任何等效命令均须明确授权 | 仅在管理者批准的部署及运行方案范围内执行 |
| 模型网关不可用 | 先只读检查 Docker 状态，说明原因，不自动启动或恢复 | 依照已批准的运维方案处置，不擅自新增恢复机制 |
| 模型测试与调用 | 常规开发优先使用模拟响应、隔离数据；真实调用及收费测试须获得相应授权 | 可在已批准的业务规则、权限和预算内自动采集及分析 |
| 定时及后台任务 | 不擅自创建后台恢复或定时任务 | 正式自动化方案验收前不提前启用每日任务 |
| 现有服务 | 不擅自停止管理者在用的服务或容器，包括 3000、3118 | 按获批运维方案保护正式运行和数据 |

主开发电脑的真实模型测试授权与 Docker 启动授权相互独立；一次受限测试不构成后续持续调用授权。品牌部获批方案内的自动化无需逐条重复请求测试授权，但超范围或超预算必须重新获批。技术自测通过不等于正式自动化方案通过管理者验收。

设备差异由本地配置、环境变量、命令参数及部署规范表达，不在共用业务代码中硬编码电脑用户名或绝对路径，不根据机器用户名、主机名或端口隐式决定授权。路径、凭证和数据库均使用各机本地配置，不复制主开发电脑密钥。

本次只修改规范文档：不修改 `models:setup`、DockerHelper、容器重启策略或 macOS 后台任务，不启动/停止服务或容器，不调用模型。相关操作说明见 [社媒自动处理模块的品牌部部署衔接](./docs/social-data-pipeline.md#品牌部部署衔接)；后续代码提交、推送及 PR 仍等待管理者验收授权，不自行合并 main。

---

当前状态：**第一至第四阶段均已通过管理者产品验收并归档，项目清理已完成**。第四阶段代码已合并至 `main`（集成提交 `a00a03baaa06c2898960c3a452ef4b57bfae1e78`），正式口碑数据库已完成可重复执行的增量迁移，`http://localhost:3000` 已完成现有管理员会话下的页面与 API 验证。已建立并推送版本标签 `v1.0.0`；历史分支、Worktree 与临时中间产物已清理，保留数据已迁至稳定归档目录。模型网关仍未配置，未调用付费模型 API。

---

## 第一部分 · 第一阶段：全局主题与设计规范（已归档）

| 项目 | 值 |
| ---- | ---- |
| 归档提交 | `b17c0745a310f79623533765416aa11bc0e2f740`（`feat: unify dashboard themes and design system`） |
| 推送 | 已推送 `origin/main` |
| 备份标签 | `backup/phase1-start`（`e7451ba21cb397749a3599caab40882ca82fb637`） |
| 验收包 | `第一阶段-全局主题与设计规范验收.zip`（28 文件，4.09MB） |

已确认的决策：10 套中文主题名称；主题内部 ID、配色与用户设置不变；业务语义色独立于主题；`dashboard-accent` / `dashboard-accent-text` 与 chart 数据系列色分离；排行序号小方块静止态文字改用 `--foreground`。

收尾四项修复：活动排行悬停次要文字（最低 3.23 → 6.34）；活动同步状态徽章改用业务状态色；品牌状态文字与徽章一致；排行序号小方块（最低 4.12 → 7.92）。

规范文档：`docs/dashboard-design-system.md`；公共组件：`src/components/dashboard/dashboard-primitives.tsx`。

---

## 第二部分 · 第二阶段：活动数据仪表盘布局重构（已归档）

### 1. 版本与归档

| 项目 | 值 |
| ---- | ---- |
| 开发前标签 | `backup/phase2-start`（指向 `b17c074`） |
| 正式提交 | `11b6a70fa7f536b5caf1194db17e8be7b0b129b2` |
| 提交信息 | `feat: redesign activities dashboard with shared design system` |
| 推送结果 | 成功：`b17c074..11b6a70  main -> main`，推送后本地/远程 ahead-behind 为 0/0 |
| 提交范围 | 仅 8 个已跟踪文件，未执行 `git add .`，未提交数据库、环境变量、凭证、原始业务数据或验收压缩包 |
| 回滚方式 | `git revert 11b6a70`（保留历史）或 `git reset --hard backup/phase2-start`（回到开发前） |

提交钩子 lint-staged 对 6 个文件执行了 `oxfmt --write` 并重新暂存；钩子执行后重跑 `bun run typecheck` 与 `bun run lint` 均通过。

其他 Codex 任务使用的独立 Worktree 与开发分支未合并、未修改、未清理：`feat/geo-dashboard-redesign`、`feature/brand-influence-v1`、`feature/brand-reputation-v1`、`feature/activity-dashboard-v1` 等。

### 2. 管理者已确认的决策（不再调整）

1. 保留 12 列网格布局。
2. 保留四张核心指标卡片。
3. 保留月度趋势与年度目标左右布局。
4. 保留科室活动贡献及活动业绩排行。
5. 保留 720px 及 850px 详情抽屉规格。
6. 保留目前响应式高度策略，不强制限制大屏趋势图高度。
7. 1280×800 等较小视口允许纵向滚动。
8. 不再进行其他布局调整。

### 3. 修改文件（8 个已跟踪文件）

| 文件 | 改动 |
| ---- | ---- |
| `src/features/activities/components/activity-dashboard.tsx` | 12 列网格重组；公共 `MetricCard`/`ChartCard`/`DetailEntry`；新增年度目标完成情况与科室活动贡献；科室占比分布与预算业绩对比移入科室分析详情；抽屉宽度令牌 |
| `src/features/activities/components/activity-dashboard.module.css` | 12 列网格、趋势图区域、目标进度条、科室横向条形、单行排行、抽屉图表；断点拆分 |
| `src/components/dashboard/dashboard-primitives.tsx` | `MetricCard` 新增 `hint` 与 `actionLabel` |
| `src/components/dashboard/dashboard-visuals.module.css` | `.metricAction`、`.metricHint` |
| `tests/activity-e2e/dashboard.spec.ts` | 适配新结构与新增断言 |
| `tests/activity-e2e/chart-stability.spec.ts` | 科室对比图改在抽屉内测量 |
| `docs/dashboard-design-system.md` | 抽屉令牌接入说明、`MetricCard` 新属性 |
| `docs/activity-dashboard-v1.md` | 布局与交互章节更新 |

未改动：`api/aggregate.ts`、`src/lib/activities/*`（解析、同步、数据库）、总览页、品牌影响力页、品牌口碑页、左侧导航、主题体系。

### 4. 页面结构（1440×900 实测）

| 区域 | 列宽 | 实测 |
| ---- | ---- | ---- |
| 顶部标题与筛选区 | 整行 | 标题、年度/月份/科室、口径与目标、手动同步；下一行同步状态、最后同步时间、自动同步周期、核对提示 |
| 四张核心指标卡 | 4 × 3 列 | 各 275×100px |
| 年度月度趋势 | 左 7 列 | 658×300px，图内 229px |
| 年度目标完成情况 | 右 5 列 | 466×300px |
| 科室活动贡献 | 左 7 列 | 658×250px，前 6 个有效科室 |
| 活动业绩排行 | 右 5 列 | 466×250px，前 5 名 |

抽屉：单项活动 720px（`--dashboard-sheet-width-md`）；明细列表、科室分析详情、口径与目标、数据质量 850px（`--dashboard-sheet-width-lg`），保留 `max-width: 90vw`。

### 5. 主题状态检查结论

验收包里「图表颜色已切换但右上角仍显示极简黑白」**只是截图脚本的直接 DOM 属性设置造成的显示差异，不是应用状态不同步**：脚本直接改 `data-theme` 与 `.dark`，CSS 立即跟随，但选择器标签来自 React context `activeTheme`（cookie `active_theme`），深浅来自 `next-themes`，两者未被脚本更新。

通过真实选择器交互验证 9/9 通过：蓝紫、翡翠绿、极简黑白依次切换时 `data-theme`、选择器文案、cookie 与 `--chart-1` 同步变化；深浅按钮切换正常；选择蓝紫 + 深色后刷新仍保持。未修改任何业务代码。证据见验收包 `主题状态检查报告.md`、`主题状态检查数据.json` 与 4 张 `real-selector-*.png`。

### 6. 公共组件改动（GEO 并行合并必须保留）

- `src/components/dashboard/dashboard-primitives.tsx`：`MetricCardProps` 新增可选 `hint`（ReactNode，标签行内、卡片按钮之外的 Tooltip 触发器，避免交互元素嵌套）与 `actionLabel`（string，下钻按钮无障碍名称）。标签行移到按钮之外，按钮用 `skin.metricAction` 通过 `::after` 覆盖整卡；`data-slot='dashboard-metric-value'` 保持不变。
- `src/components/dashboard/dashboard-visuals.module.css`：新增 `.metricAction`（整卡点击区域，`button.metricAction::after` 绝对定位 `inset:0`）与 `.metricHint`（`position: relative; z-index: 1`，保证 Tooltip 触发器位于点击覆盖层之上，默认 `--muted-foreground`、悬停 `--foreground`）。其余共享类未改动。
- `docs/dashboard-design-system.md`：§4 抽屉令牌接入说明；§5.2 `MetricCard` 新属性表、整卡点击说明、活动页已改用公共组件。

详细合并检查清单见 `第二阶段-活动数据仪表盘验收/公共组件改动与合并注意.md`。

### 7. 测试结果

| 检查 | 结果 |
| ---- | ---- |
| `bun run typecheck` | 通过 |
| `bun run lint` | 0 错误；13 条警告均为改动前既有 |
| `bun run build`（独立 distDir 与提交钩子） | 通过，未影响 3000 开发服务 |
| `bun run test:activities` | 12/12 通过 |
| `bun run test:activities:ui` | 2/2 通过（3101 隔离服务，含真实只读同步） |
| 自建隔离验收（3105 + 冻结快照） | 18/18 通过 |
| 数据一致性 | 13/13 一致（同一冻结快照，snapshotId 2，syncedAt 2026-12-13T07:52:07.148Z） |
| 真实主题选择器交互 | 9/9 通过（含刷新后状态保持） |
| 主题与响应式 | 10 主题 × 深浅无横向溢出；1440×900、1440×1000、1920×1080 无纵向溢出；390×844 无横向溢出 |

### 8. 已知问题（管理者已确认保留）

1. 趋势图在 1440×1000 实测 284px（1440×900 为 229px）：按已确认决策，不强制限制大屏趋势图高度。
2. 1280×800（高度 ≤820px）保持 12 列但需要纵向滚动（约 180px），趋势图固定 230px：按已确认决策允许。
3. 科室条形使用 `--dashboard-accent`（图形对比度保护），趋势图与抽屉内对比图仍用 `--chart-*`。
4. 顺带修复：科室对比图最长名称标签底部 1px 被 SVG 裁切（轴高由 68 调整为 `max(72, 字数×11+18)`）。
5. 运行 `bun run test:activities:ui` 前需先删除 `.next-activities-test`（遗留 `dev/logs` 会让 Next 启动清理失败）。

### 9. 验收材料

`第二阶段-活动数据仪表盘验收/`（含 `README.md`、`数据一致性报告.md`、`主题状态检查报告.md`、`公共组件改动与合并注意.md`、`修改文件清单.md`、`测试结果.md`、`已知问题.md`、42 张截图）与同名压缩包。

### 10. 当前工作区

已跟踪文件无修改；以下未跟踪文件保持原样，未纳入提交：`DEVELOPMENT-HANDOVER.md`、`dashboard-audit-screenshots/`、`dashboard-theme-audit.md`、`dashboard-ui-audit.md`、`归档.zip`、两阶段验收文件夹与压缩包。

---

## 第三部分 · 第三阶段：GEO/品牌影响力（已归档）

| 项目 | 值 |
| ---- | ---- |
| 功能提交 | `1a8cfda`（`feat(geo): align Bento hierarchy and chart palette with overview`） |
| 归档合并 | `a304f6f`（`merge: archive approved phase3 GEO Bento dashboard`） |
| 归档文档 | `e28573c`（`docs: finalize approved phase3 archive and renamed-theme regression`） |
| 集成前主线 | `baa302e`（`fix(theme): map business sentiment and charts to active theme palette`） |

保留管理者已确认的 Bento 层级、12 列密度、品牌影响力数据与图表配色；业务情感色、图表系列色与主题强调色分离，所有颜色使用主题令牌，不写死调色板色值。

---

## 第四部分 · 第四阶段：品牌口碑与舆情 AI 分析（已归档）

| 项目 | 值 |
| ---- | ---- |
| 功能分支 | `feat/reputation-dashboard-redesign` |
| 集成提交 | `a00a03baaa06c2898960c3a452ef4b57bfae1e78`（`feat(reputation): finalize phase4 dashboard and AI analysis`） |
| 提交范围 | 20 个代码/文档文件；未执行 `git add .`；未提交数据库、Excel、环境变量、凭证、构建产物、截图或验收压缩包 |
| 合并结果 | 主线快进至 `a00a03b`，包含阶段 1–4 全部已验收祖先提交 |

### 1. 已验收并必须保留的行为

- 口碑页采用管理者确认的最终布局：统一网格、左右双板块与最新舆情区域，入口与卡片顺序不再重排。
- 卡片 hover 独立触发，不牵连同排或同组卡片；交互覆盖层与内部按钮分层保持现有实现。
- 主题配色继续通过 CSS 变量与主题令牌生效；业务情感色、`--dashboard-accent` 与 `--chart-*` 系列色职责不混用。
- AI 分析保留提示词解析与主题/话题提取；未配置模型时不调用付费 API，不展示伪造分析结果。
- 人工修正具有最高优先级；修正情感后重新计算关联报警，旧报警标记为 `superseded` 且不再出现在有效监测记录。
- 新增抖音数据与既有小红书数据合并展示，导入去重与事务回滚逻辑保持不变。

### 2. 受保护的人工修正

正式库中保留两条管理员人工修正：

- `classify:comment:7644930078225056564` → `hospital / neutral`（中性）
- `classify:post:7644575352871106432` → `hospital / neutral`（中性）

对应旧报警均已标记 `superseded: true`：

- `hospital:comment:7644930078225056564`
- `hospital:post:7644575352871106432`

不得重置、覆盖或重新激活上述修正与报警状态。

---

## 第五部分 · 正式数据迁移与 3000 交付验证

### 1. 备份与迁移

| 项目 | 值 |
| ---- | ---- |
| 正式库 | `data/reputation.sqlite` |
| 备份目录 | `/Users/zhiqian/Documents/Codex/2026-12-09/https-github-com-kiranism-next-shadcn/project-archives/heping-hospital-console/2026-12-13-cleanup/worktrees/reputation-dashboard-redesign/work/backups/2026-12-13-phase4-integration/` |
| 迁移前正式库 | `reputation-formal-before.sqlite`，SHA-256 `25768f5e83520e755e824535ad331044a8332e10b487613dcaa35ca7c675d8ee` |
| 迁移前开发库 | `reputation-dev-before.sqlite`，SHA-256 `9b46894e7fcc222ad434a33f4fd6f33f67e306931ffe1822fca89a3849e0bbc2` |
| 迁移脚本 | `/Users/zhiqian/Documents/Codex/2026-12-09/https-github-com-kiranism-next-shadcn/project-archives/heping-hospital-console/2026-12-13-cleanup/worktrees/reputation-dashboard-redesign/work/migrate-reputation-phase4.mjs` |
| 策略 | 冲突检查 + `INSERT OR IGNORE`；仅受控更新账号/元数据/报警；新增 `reputation_ai_analysis` 表；不使用开发库覆盖正式库 |

先在正式库副本验证：第一次执行文档 `232→765`、人工修正 `0→2`、报警 `1→3`、审计 `0→4`；第二次执行无变化，确认幂等。随后对正式库执行一次，结果与副本一致。迁移后 `PRAGMA integrity_check` 为 `ok`；正式库现有 765 份文档、2 条人工修正、3 条报警、4 条审计记录，既有小红书记录变更数为 0。

### 2. 3000 验证

服务：`http://localhost:3000`，由当前主项目目录运行 `bun run dev`；正式认证库现有管理员账号 `001 / shishupeng / admin` 未重置密码、未新增账号、未撤销权限。使用现有有效会话签名 Cookie 完成验证，未修改账号或密码。

页面全部 200：`/dashboard/overview`、`/dashboard/activities`、`/dashboard/brand-influence`、`/dashboard/reputation/xiaohongshu`、`/dashboard/reputation/douyin`、`/dashboard/reputation/wechat`、`/dashboard/reputation/channels`、`/dashboard/system/models`、`/dashboard/system/employees`。

API 全部 200：`/api/activities`、`/api/brand-influence`、`/api/reputation`、`/api/models`、`/api/employees`。其中 `/api/models` 返回 `ready:false` 与“模型网关无法连接”，为未配置模型的预期状态；没有触发连接测试或付费调用。

### 3. 最终技术自测

| 检查 | 结果 |
| ---- | ---- |
| `bun run typecheck` | 通过 |
| `bun run lint` | 0 错误，13 条既有警告 |
| `ACTIVITY_TEST_DIST_DIR=.next-final-integration-a00a03b bun run build` | 通过；构建目录不属于交付物，校验后已删除 |
| `bun run test:reputation` | 16/16 通过 |
| `bun run test:models` | 4/4 通过 |
| `bun run test:activities` | 12/12 通过 |

### 4. 流程与后续范围

流程规则：**开发者负责技术自测；管理者负责产品验收**。技术检查通过不等于产品验收通过；后续任何改动仍需管理者确认。

管理者已记录的下一阶段范围仅限：微信公众号数据、微信视频号数据、新媒体仪表盘、真实模型 API、社交数据自动采集、GEO 自动监测、总览仪表盘重建。未授权前不新增功能、不重做已验收页面、不自行接入付费模型。

临时预览服务 3113/3114/3116 在 3000 验证通过后停止；3000 保留供管理者验收。完成交接后停止开发，等待管理者下一步明确指令。

---

## 第六部分 · 项目清理与版本归档

| 项目 | 值 |
| ---- | ---- |
| 正式版本标签 | `v1.0.0`，指向 `01e917ce68a4a33ddfb81954527846ab2a20a849`，已正常推送；原本地同名旧标签未推送，已改指当前验收提交 |
| 分支状态 | 本地与远程均仅保留 `main` |
| 删除的本地分支 | `chore/dashboard-theme-palette`、`feat/geo-dashboard-redesign`、`feat/reputation-dashboard-redesign`、`feature/activity-dashboard-v1`、`feature/brand-influence-v1`、`feature/brand-reputation-v1`、`feature/unified-workbench`、`hide-demo-nav`、`release/phase3-geo-archive` |
| 删除的远程分支 | `feature/brand-influence-v1`、`feature/unified-workbench` |
| 删除的 Worktree | `activity-dashboard-v1`、`brand-reputation-v1`、`geo-dashboard-redesign`、`phase3-archive`、`reputation-dashboard-redesign`、`unified-workbench` |
| 清理产物 | 159 个未跟踪中间产物 + 4445 个停用 `.next-brand-test` 构建文件，合计 4604 文件，约 930,769,280 字节 |
| 清理方式 | 按清单逐项删除；未使用 `git clean -fdx` |

重要数据已先迁移到稳定归档目录：

`/Users/zhiqian/Documents/Codex/2026-12-09/https-github-com-kiranism-next-shadcn/project-archives/heping-hospital-console/2026-12-13-cleanup/`

其中包含第四阶段正式库/开发库迁移前备份、迁移脚本、开发预览数据、迁移验证库、阶段 3/4 报告及审计文本。复制后逐文件比较 SHA-256 与文件大小：正式库备份为 `25768f5e83520e755e824535ad331044a8332e10b487613dcaa35ca7c675d8ee`，开发库备份为 `9b46894e7fcc222ad434a33f4fd6f33f67e306931ffe1822fca89a3849e0bbc2`，迁移脚本为 `e8389951749cd2aa948150e3e8d916230bc43099765c598aa2abb32457980b93`，全部一致。正式数据库、`data/` 下的小红书与抖音原始采集文件、认证库、凭证和环境配置均保留在原位，未因 Worktree 删除而受影响。
