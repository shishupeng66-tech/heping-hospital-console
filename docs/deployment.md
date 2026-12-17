# 医院品牌工作台部署

采用Next.js、Better Auth本地账号、各机独立业务数据及本地运行配置。系统不使用Clerk；旧模板中的Clerk环境变量和容器示例不再适用于本项目。

架构与设备分工以 [workbench-architecture.md](./workbench-architecture.md)、[AGENTS.md](../AGENTS.md) 及 [开发交接](../DEVELOPMENT-HANDOVER.md) 为准。现有正式版本和升级步骤见 `docs/releases/`；部署不授权新增采集任务、Docker启动或收费模型调用。

## 运行条件与配置

使用项目已验证的Node.js 24和Bun，安装锁定依赖。实际路径由本机配置确定，不能从开发机复制.env.local覆盖业务机。

| 配置 | 用途 |
| --- | --- |
| BETTER_AUTH_URL | 实际服务地址，本地正式服务通常为http://localhost:3000。 |
| BETTER_AUTH_SECRET、AUTH_DATABASE_PATH | 本机账号和会话；升级保留，不重新初始化管理员。 |
| ACTIVITY_DATABASE_PATH、TENCENT_DOCS_TOKEN | 活动库及服务器端腾讯凭证；升级核对期间以进程级ACTIVITY_AUTO_SYNC=false避免触发同步。 |
| BRAND_DATA_DIR | GEO的raw、normalized.json及imports根目录；geo:import的--data-dir与其一致。 |
| REPUTATION_DATABASE_PATH | 本机口碑库，包括人工纠错、报警、审计及追踪。 |
| MODELS_DATABASE_PATH、MODELS_SECRET_PATH、MODELS_GATEWAY_URL及既有网关配置 | 保留现有供应商、业务映射、额度及加密凭证；仅GEO入库不需要网关。 |
| NEXT_PUBLIC_SENTRY_DISABLED | 本地试点可设true；启用监控须按批准方案配置，服务端密钥不得使用NEXT_PUBLIC_前缀。 |

只向服务器配置密钥。公开模板仅含变量名、占位说明或本地配置读取方式；实际凭证、数据库、原始Excel/GEO JSON和日志不提交Git。

## 代码升级和首次核对

1. 检查Git状态、分支、Worktree及在用服务，保留dev/brand-department和其他有效开发成果。正式目录有独有修改时先保护，不强制覆盖。
2. 使用SQLite Online Backup机制备份业务及账号库并验证完整性；在没有入库写进程时备份完整GEO目录和台账。备份保存在项目外私密目录。不要用隔离测试库恢复正式数据。
3. 获取已发布main/标签，以快进方式更新干净的正式代码目录，执行bun install --frozen-lockfile及技术检查。代码升级不等于重新迁移数据，不运行auth:setup或models:setup重置现有配置。
4. 用本机配置构建。直接终端运行的基本命令如下；已部署常驻方案的品牌部电脑使用其已经获批的运行脚本，不再并行启动第二套进程。

```sh
bun install --frozen-lockfile
bun run typecheck
bun run lint
ACTIVITY_AUTO_SYNC=false bun run build
ACTIVITY_AUTO_SYNC=false bun run start -- --port 3000
```

停止或重启先核实项目目录、进程和构建身份，仅控制本项目进程。更新Git本身不会安装常驻任务。管理者在用服务及容器不能因清理而随意停止。

## 设备差异

主开发电脑负责核心开发及发布，不默认启用登录自启、后台恢复或每日任务；Docker保持既定关闭自启状态，启动和真实收费调用各需相应授权。网关不可用先说明原因，不自动恢复。

品牌部电脑负责实际业务和Agent联调。已阶段性验收的常驻、GEO自动化按已批准配置运行；新增权限、任务和预算变更另行审批。本次项目整合不操作品牌部电脑，不修改其Hermes、任务、容器策略或本地运行文件。

## 私有数据和备份

持久数据目录需备份且可写；保留认证secret、全部历史库、人工纠错和报警、模型限额/配置、腾讯Token、原始知识库及启动配置。迁移资料采用管理者批准的私有传输，不通过公开仓库。回退代码不直接覆盖新数据，恢复数据库须单独保护之后新增记录。

构建默认使用普通Next运行产物；只有显式BUILD_STANDALONE=true时next.config.ts才启用standalone。现存Dockerfile是可选部署材料，不构成本次启动Docker或安装容器服务的指令。不要把私有业务数据或运行凭证打包进镜像。


## 已整合的macOS运行模板

V1.2.1整合品牌部PR #3的 [LaunchAgent模板、控制器及维护说明](../scripts/macos-workbench/README.md)。模板只在安装参数中接收实际路径，代码不含设备用户名或密钥。代码更新不自动安装、停止、重启或升级已安装的控制器；需要在对应设备获批的维护窗口按说明处理。

品牌部GEO首次定时采集、分析及入库的验收由品牌部记录，本次不重复收费运行。主开发电脑保持既定手动服务与Docker授权规则，不因发布常驻模板启用自身后台任务。
