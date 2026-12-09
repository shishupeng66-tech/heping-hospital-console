# 品牌部本地账号系统

## 方案与兼容性

使用 Better Auth 1.7.30、官方 Admin / Username 插件、官方 Kysely SQLite 适配，以及 better-sqlite3。当前依赖支持 Next.js 16、React 19；Node.js 24 是本项目运行基线。认证在现有 Next.js Route Handler 中运行，没有独立认证服务器，不使用云数据库、外部身份提供商或 NocoBase。

官方资料：[Next.js 集成](https://better-auth.com/docs/integrations/next)、[Admin](https://better-auth.com/docs/plugins/admin)、[Username](https://better-auth.com/docs/plugins/username)、[SQLite](https://better-auth.com/docs/adapters/sqlite)、[限流](https://better-auth.com/docs/concepts/rate-limit)。

## 初始化与日常管理

1. 在 GitHub Desktop 选中此仓库，使用 Repository → Open in Terminal。
2. 运行 `bun run auth:setup`。命令会创建随机认证密钥并执行官方迁移。
3. 按提示输入首位管理员的用户名/工号、姓名和初始密码。密码至少 12 位，输入不回显；不通过聊天、命令行参数、仓库或日志保存密码。
4. 运行 `bun run dev`，打开 http://localhost:3000 。首次登录必须修改密码并重新登录。
5. 管理员通过「系统管理 → 员工管理」分配员工账号；初始/重置密码应通过内部可靠渠道交给对应员工。

用户名/工号是同一个登录标识，2–40 位，支持字母、数字、点、下划线、短横线，不区分大小写。姓名支持中文。账号角色只有 `admin`（管理员）和 `user`（普通员工），所有角色入口均验证白名单，未来可以统一扩展。

Better Auth 核心需要非空且唯一的 email 字段，因此在创建账号时生成随机 UUID 加 `@accounts.invalid` 占位地址；它不是联系方式，不可投递，不出现在员工表单。系统没有邮件/短信发送、邮箱登录、密码找回或邮箱验证流程。

公开注册页面已删除，`disableSignUp` 在服务端开启；认证 HTTP 路由仅开放用户名登录、获取自身会话及退出。直接注册、Admin、改资料、角色分配、第三方登录等其他框架 HTTP 入口均返回 404。Admin 插件通过服务端 SDK 调用，并在每次员工管理请求验证当前数据库会话、管理员角色和首次改密状态。

原模板独立的 Users 页面仍是业务演示数据，和「员工管理」的真实登录账号无关。云组织、订阅管理和第三方身份资料页面不再提供服务，原有业务演示、布局、组件、主题保留。

## 会话与权限

- 密码哈希、密码校验、会话签名、Cookie、Admin 账号启停与密码设置使用 Better Auth 官方实现。
- 会话有效期 8 小时，30 分钟刷新；不缓存 Cookie 中的用户权限。每次受保护请求读取数据库会话和当前用户状态，服务端验证角色。
- Cookie 使用 HttpOnly、SameSite=Lax；`BETTER_AUTH_URL` 为 HTTPS 时启用 Secure。试点仅 localhost HTTP，Cookie 不设 Secure，便于本地访问；不得将 HTTP 直接用于跨设备生产访问。
- 账号首次登录及管理员重置密码后，只能访问改密页、改密接口及退出；业务 API 返回 403。改密必须提供当前密码，新密码不得与旧密码相同。成功后清除强制改密状态，撤销其他设备会话，页面要求重新登录。
- 停用通过官方 banUser 实现，禁止再次登录并撤销会话；启用不会复活旧会话。重置密码及调整角色/资料后也会撤销已有会话。
- 管理员不能停用或降级当前账号；数据库触发器原子保护最后一个可用管理员，避免并发操作导致无人可管理。
- 所有写接口校验 Origin；认证框架自身的 CSRF / 来源检查保持开启，不放宽跨域和 Cookie 安全检查。

## 登录限流

使用 Better Auth 官方数据库限流，在开发环境也启用。品牌部单机试点每分钟共享最多 5 次用户名登录请求；不信任浏览器提交的 IP 头，因此伪造 `X-Forwarded-For` 无法绕过。限制持久化到 SQLite，重启服务不清零。这个保守的共享桶适用于当前小规模试点，会让所有人共同等待限流窗口；扩展到局域网多人部署时，需要明确可信反向代理后再配置真实客户端 IP，不能直接信任任意转发头。

## 本地数据与备份

默认数据库为 `data/auth.sqlite`，包括 user、account、session、verification 和 rateLimit 等官方表及插件字段。目录默认 0700，数据库和 `.env.local` 默认 0600。全部被 Git 忽略。使用 `AUTH_DATABASE_PATH` 可以改为本机绝对路径；扩展多进程时必须共享同一个本地数据库及认证密钥，不支持跨服务器复制 SQLite 文件运行。

停止应用后备份 `data/` 和 `.env.local`，保管在受限本地位置。不要只复制正在运行中的主 SQLite 文件而丢失 WAL；在线备份应使用 SQLite backup API。数据库包含密码哈希和有效会话，应按员工账号资料管理。

迁移命令：`bun run auth:migrate`。不在每个请求或应用构建时自动修改表结构。`auth:setup` 使用文件系统独占初始化锁，已有账号时拒绝再次创建管理员；初始化中断留下锁时，先确认没有初始化进程，再由本机操作者移除对应 `.initialize-lock` 空目录。

当前以本地 Node.js 运行方式验证。上游 Docker 示例不是本次验收范围；两个 Dockerfile 均使用 Node.js 运行 better-sqlite3 原生驱动（旧 Dockerfile.bun 文件名保留）。若后续部署容器，需要为 SQLite 配置可写的持久卷、运行迁移，并使用同一个外部注入的认证密钥。

## 验证

`bun run test:auth` 在临时 SQLite 中验证认证、权限、初始化、强制改密、重置、角色与资料修改、启停、会话失效、来源检查及持久化限流。

`bun run test:e2e` 使用独立临时数据库和隔离的 Chrome 测试浏览器，覆盖完整登录、首次改密、员工表格及弹窗、角色权限、启停和重置密码的实际页面流程，不使用真实员工账号。要求本机已安装 Google Chrome，且 3100 端口可用；测试与开发服务不要同时运行，以免 Next.js 开发目录锁冲突。

发布前运行 `bun run typecheck`、`bun run lint`、`bun run test:auth`、`bun run test:e2e`、`bun run build`。
