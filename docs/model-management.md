# 品牌部 AI 模型管理（第一阶段）

## 当前状态与使用

入口：`系统管理 → 模型管理`（仅管理员可见、服务端同样校验权限）。原「AI 对话」已由预设演示改为真实模型流式调用。现有页面布局、主题和其他业务不变。

1. 添加供应商：选择 **DeepSeek**，Base URL 填 `https://api.deepseek.com`，在本地页面输入自己的 API Key，模型名优先用 `deepseek-flash`。提交后不会回显或提供读取密钥的按钮。编辑时 Key 留空表示保留。
2. 可从供应商获取模型列表，也可手动填写。逗号分隔；从列表移除某模型会禁止工作台通过该供应商调用该模型。供应商还可以整体启用/停用。
3. 点击模型名称设置新业务配置的默认模型；已配置的业务继续使用自己明确分配的模型。
4. 分别配置 **AI 对话** 和 **连接测试** 的供应商、模型、累计额度及限制。建议先各给少量额度（如 $0.10），并发 1。连接测试输出可设为 64 Token。
5. 点击「测试模型连接」，成功后到「AI 对话」输入问题，确认实时输出。
6. 回到模型管理查看员工、来源、模型、Token、费用、状态、时间及网关请求编号。点击「核对账单」重新匹配消费日志。

**真实 DeepSeek 验收待用户输入密钥后完成。自动化测试使用独立模拟供应商，不代表真实 DeepSeek 已连通。**

## 检查结论及选型

原项目已经安装 `ai` 7 和 `@ai-sdk/react` 4，原 AI 对话是 `@shadcn/helpers` 的本地脚本。保留这些依赖，仅补充官方 `@ai-sdk/openai-compatible`，没有自建 SDK 或独立认证服务器。

调用链：浏览器 → Next.js（Better Auth、业务限额与审计）→ New API → 供应商。

管理链：管理员页面 → Next.js（实时管理员校验、Origin 检查、白名单操作）→ New API 官方管理 API。浏览器既不直接调用网关，也不持有网关管理凭证或业务调用令牌。

New API 使用未修改的官方镜像 **v1.0.0-rc.52**，固定镜像摘要 `sha256:3015ce453f9a0cc1b4f332e145b5006a813f0b9a03e7c7573fde9a6ae528f015`。升级前备份并重新执行接口验收。其 AGPL-3.0 许可由上游项目提供，本项目通过 HTTP 接口集成，不复制网关源码。

本机已有 NocoBase、WeKnora、PostgreSQL、Redis 等容器，原工作台使用 localhost:3000。本次只新增独立 Compose 项目 `heping-model-gateway`，使用空闲 **127.0.0.1:3011**；不修改、复用或迁移现有服务和数据库。

第一阶段为单实例、本机品牌部试点，采用 New API 官方支持的 SQLite 持久化，不新增 PostgreSQL/Redis。New API 官方更推荐 PostgreSQL 用于生产及更大规模；扩容前另行迁移和验证。

## 部署、重启与数据

在项目根目录执行：

```sh
bun run models:setup
bun run dev
```

初始化脚本生成随机网关管理员密码和加密密钥（无固定默认密码），在已获准运行的 Docker 引擎中启动 New API 容器，通过 `/api/setup`、登录和 `/api/option/` 完成初始化。注册和密码注册关闭，网关重试次数为 0，消费日志开启。脚本不会启动 Docker Desktop；主开发电脑引擎未运行时应先说明原因，不执行自动启动。Docker 启动与真实收费调用各需对应授权，参见 AGENTS.md。

网关只发布 `127.0.0.1:3011:3000`，不添加公网反向代理或隧道。Next.js 的部署文件追踪也明确排除 `data/` 和 `.env*`，数据与密钥只在运行时挂载。网关管理 API 需要服务端登录凭证，模型 API 需要独立受限令牌。员工只访问工作台；模型管理继续使用工作台自身的管理员身份。

```sh
# 启动 / 更新配置（不会重置已用额度）
bun run models:setup
# 查看状态
 docker compose --env-file data/gateway.env -f deploy/new-api/compose.yml ps
# 重启网关
 docker compose --env-file data/gateway.env -f deploy/new-api/compose.yml restart
```

持久数据（全部被 Git 和 Docker 构建忽略）：

| 位置 | 用途 |
| --- | --- |
| `data/new-api/` | New API 自己管理的 SQLite、供应商密钥、模型渠道、令牌及消费日志 |
| `data/models.sqlite` | 工作台业务分配、限制、预占账本和员工审计 |
| `data/gateway-secrets.json` | 随机网关管理员凭证及 AES-256-GCM 加密主密钥，权限 0600 |
| `data/gateway.env` | Docker 会话和加密随机密钥，权限 0600 |
| `data/auth.sqlite` | 原有员工认证数据库，本次不更换 |

工作台数据库中的业务令牌使用 AES-256-GCM 加密，供应商密钥只提交给 New API，由 New API 原生存储。New API 数据库和密钥文件均须作为私密服务器文件管理；不会把“遮住输入框”当作安全存储。

备份时停下工作台和网关，完整备份 `data/` 与原 `.env.local`，限制备份访问权限。恢复时还原整个目录及权限，再启动服务；不要只拷贝 SQLite 主文件而丢掉 WAL 或加密密钥。不同环境不要共用此目录。禁止将 `data/`、密钥或备份上传公开仓库。

可选服务端环境变量：`MODELS_GATEWAY_URL`（默认本机 3011）、`MODELS_DATABASE_PATH`、`MODELS_SECRET_PATH`。这些变量都不使用 `NEXT_PUBLIC_`。

## 计费与实际额度限制

截至 2026-12-10 官方文档推荐 `deepseek-flash`。初始化仅在缺失时补充其保守高峰单价：输入未命中 $0.30、缓存命中 $0.006、输出 $1.20 / 百万 Token。低峰价格可能更低，网关统计不是供应商发票。价格不自动跟随上游调整，应通过「模型计费」按官方最新价格维护；界面可读取当前网关单价。

New API 固定使用 500,000 额度单位 / 美元。配置单价时调用官方选项接口更新模型、输出和缓存倍率。每次请求都读取网关实际倍率，按最保守的输入/输出费率计算预占。非 Token 计费、表达式计费、未明确配置费率或计费单位不兼容时，拒绝调用；不会猜价格后继续扣费。

两层限制同时存在：

- **New API**：每个业务独立有限额度令牌，限制模型、禁用跨组重试；令牌不交给浏览器。业务停用时同时停用令牌。连接测试也走独立令牌和同一受控调用链。
- **工作台服务端**：SQLite `BEGIN IMMEDIATE` 事务预占，校验累计额度、并发数、每分钟次数和业务状态。使用 UTF-8 字节数加消息开销保守估算输入上限，并预留最大输出。更新配置不会清空历史消耗，两个并发请求不能重复使用同一份余额。

成功完成并匹配官方消费日志后，用网关真实扣减额结算；未匹配日志、断流、超时或进程中断时保留预占，避免故障期间恢复余额被反复利用。服务异常结束的记录在租约到期后标为中断，预占仍然保留。官方日志到达后可点击核对；没有消费证据的请求不会自动退款。第一阶段采用这项保守策略，可能导致可用余额低于真实余额。

所有请求受服务端最大输入、最大输出、5–90 秒超时、1–4 并发、每分钟 1–30 次限制。SDK 和网关均为 **0 次重试**，不提供工具执行、Agent 循环或模型自主连续调用。DeepSeek 明确关闭思考模式，避免短连接测试把输出预算消耗在思考内容上。超额请求返回 429 和中文原因，停用返回 403，输入过长返回 413。

费用限制是共享业务额度，第一阶段未设置员工个人钱包。后续增加 Agent 时，应新增明确的业务配置和独立受限令牌，不能共用已有凭证。

## 官方管理接口与范围

已经使用并对固定版本实测：

| 功能 | New API 接口 |
| --- | --- |
| 初始化与服务端管理登录 | `GET/POST /api/setup`，`POST /api/user/login` |
| 添加 / 修改 / 查看渠道 | `POST/PUT/GET /api/channel/`，`GET /api/channel/:id` |
| 启停渠道 | `POST /api/channel/:id/status` |
| 获取上游模型 | `GET /api/channel/fetch_models/:id` |
| 独立业务令牌 | `POST/PUT/GET /api/token/`，`GET /api/token/search`，`POST /api/token/:id/key` |
| 计费倍率与安全选项 | `GET/PUT /api/option/` |
| 费用核对与消耗 | `GET /api/log/?type=2&request_id=...` |
| 真实模型调用 | OpenAI 兼容 `POST /v1/chat/completions`，由 AI SDK 调用 |

管理 API 随 New API 版本可能变化，部分官方接口文档没有完整响应 schema；本次参考固定版本官方源码并用真实容器验证。没有直接修改 New API 内部数据库，没有暴露通用管理代理、读取密钥接口或让浏览器拿到上游原始响应。

默认模型、工作台业务映射和员工来源是工作台自身概念，不冒充 New API 原生能力，保存在独立工作台数据库。第一阶段仅实现 DeepSeek / OpenAI 兼容文本对话；不承诺其他模型协议、图像、音视频、表达式计费或全量网关管理面板。

审计保存请求元数据和计费，不保存完整问题或回答。拒绝调用也记录来源、员工、模型和拒绝状态。网关管理权限与调用权限始终在服务端检查，侧边栏隐藏只是界面行为。

## 验证

```sh
bun run test:models
bun run test:auth
# 先停止本地 dev，避免 Next 开发目录锁冲突；需 Docker 和 Google Chrome
bun run test:e2e
bun run typecheck
bun run lint
bun run build
```

模型单元测试覆盖实际额度拒绝、并发、配置竞争、频率、停用、超长输入、异常预占和数据库重新打开后的持久化。

浏览器测试在 localhost:3100 使用临时 Better Auth / 模型数据库、临时 New API 容器（127.0.0.1:3012）和验证调用凭证的模拟供应商，测试结束清理。覆盖管理员 UI 创建供应商、计费配置、业务表单保存、模型列表获取、默认模型、多轮流式输出、Token/费用审计、普通员工合法对话与管理拒绝、工作台与网关实际额度拦截、停用、超长输入、0 次重试、真实超时中断、并发及网关重启后的配置保留。不会使用真实供应商密钥，也不修改生产认证数据库。

真实 DeepSeek 待手工验收：输入本地密钥 → 连接测试 → AI 对话 → 核对 Token/费用 → 将业务额度设为 0 后验证拒绝 → 恢复小额预算 → 重启服务后复验。

## 官方资料

- [New API 项目与许可](https://github.com/QuantumNous/new-api)
- [Docker 部署](https://docs.newapi.pro/en/docs/installation/deployment-methods/docker-installation)
- [数据库与环境配置](https://docs.newapi.pro/en/docs/installation/config-maintenance/environment-variables)
- [管理 API 及鉴权](https://docs.newapi.pro/en/docs/api/management/auth)
- [渠道 API](https://docs.newapi.pro/en/docs/api/management/channel-management/channel-get)
- [令牌 API](https://docs.newapi.pro/en/docs/api/management/token-management/token-get)
- [日志 API](https://docs.newapi.pro/en/docs/api/management/logs/log-get)
- [Vercel AI SDK](https://github.com/vercel/ai)
- [OpenAI Compatible Provider](https://ai-sdk.dev/providers/openai-compatible-providers)
- [DeepSeek 最新模型及价格](https://api-docs.deepseek.com/quick_start/pricing/)
- [DeepSeek 思考模式控制](https://api-docs.deepseek.com/guides/thinking_mode/)
