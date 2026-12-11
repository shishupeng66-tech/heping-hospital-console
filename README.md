# 和平医院中控台

品牌部内部试点，基于 [Kiranism/next-shadcn-dashboard-starter](https://github.com/Kiranism/next-shadcn-dashboard-starter) 的 Next.js 16、React 19、shadcn/ui 和主题系统。保留上游 MIT 许可证与历史。

界面默认使用简体中文，日期与日历采用中文显示；筛选枚举、接口字段和路由保持原值。

## 本地启动

需要 Node.js 24、Bun，使用本地 SQLite 保存所有账号、密码哈希、会话和登录限流数据。

```bash
bun install --frozen-lockfile
bun run auth:setup
bun run dev
```

`auth:setup` 在本机交互终端中生成认证密钥、执行官方数据库迁移，并要求设置首位管理员的用户名/工号、姓名和密码。密码不回显，没有预设默认密码。第一次登录必须改密。已有账号时不会再次创建管理员。只迁移数据库可运行 `bun run auth:migrate`。

打开 http://localhost:3000 。启动命令绑定 `localhost`，避开当前框架对回环 IP 重写的兼容问题。

## 员工账号

管理员在「系统管理 → 员工管理」创建账号、修改资料、重置密码、启停账号和分配角色。员工只需用户名/工号和密码，不需要真实邮箱或手机号。没有公开注册、Google 登录或外部认证服务。

详细配置、安全机制、备份、测试与部署限制见 [本地账号说明](docs/local-auth.md)。

## 检查与构建

```bash
bun run typecheck
bun run lint
bun run test:auth
bun run test:e2e
bun run build
bun run start
```

浏览器测试使用独立临时数据库，不接触实际员工数据。

## GitHub Desktop

选择 `heping-hospital-console`。开发前 Fetch/Pull；提交修改后 Push origin。`.env.local`、`data/` 和 SQLite 文件均不提交。业务页面仍使用模板演示数据，未接入医院业务系统。


## 品牌部 AI 模型管理

系统管理新增模型管理，使用本地 Docker New API + 现有 Vercel AI SDK。初始化网关：`bun run models:setup`。供应商密钥仅在本地管理员页面输入。部署、额度控制、备份和验收范围见 [模型管理说明](docs/model-management.md)。
