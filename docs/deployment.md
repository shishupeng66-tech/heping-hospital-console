# Deployment

## 医院工作台设备运行规范（2026-12-15）

本项目的实际部署须先遵守 [AGENTS.md 的设备运行与授权边界](../AGENTS.md#设备运行与授权边界管理者确认2026-12-15) 和 [开发交接文档](../DEVELOPMENT-HANDOVER.md)。下方通用模板示例不构成启动服务、Docker 或收费调用的授权；当前认证和模型部署分别以 [本地认证说明](./local-auth.md) 和 [模型管理说明](./model-management.md) 为准。

- 主开发电脑关闭 Docker Desktop 开机/登录自动启动；启动 Docker Desktop、真实模型调用和收费测试各需相应明确授权。网关不可用先只读检查并告知管理者，不自动拉起或创建后台恢复、定时任务；保护在用服务和容器。
- 品牌部电脑是未来正式业务及自动化终端；后续按获批部署方案配置 Docker、New API 和工作台常驻运行，在批准的业务规则及预算内进行自动化。正式自动化方案验收前不提前启用每日任务。
- 设备差异通过本地配置、环境变量、命令参数与部署规范区分，不在公共代码中硬编码电脑用户名或绝对路径。本次不修改 `models:setup`、DockerHelper、容器重启策略及 macOS 后台任务。

The starter deploys to Vercel out of the box, or anywhere Docker runs. `next.config.ts` sets `output: 'standalone'`, so production builds are optimized for self-hosting.

## Vercel (Recommended)

1. Connect the repository to Vercel
2. Add environment variables in the dashboard
3. Deploy

For other platforms, see the [Next.js deployment docs](https://nextjs.org/docs/app/getting-started/deploying).

## Environment Variables for Production

Ensure these are set in your deployment platform:

- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
- `CLERK_SECRET_KEY`
- All `NEXT_PUBLIC_*` variables for client-side access
- `SENTRY_*` variables if using error tracking

Sentry source maps are uploaded automatically in CI.

## Docker

Two production-ready Dockerfiles are included: `Dockerfile` (Node.js) and `Dockerfile.bun` (Bun). Pass `NEXT_PUBLIC_*` variables as `--build-arg` at build time and runtime secrets via `-e` at run time.

Build the image:

```bash
# Node.js
docker build \
  --build-arg NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_live_xxxxx \
  -t shadcn-dashboard .

# OR Bun
docker build -f Dockerfile.bun \
  --build-arg NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_live_xxxxx \
  -t shadcn-dashboard .
```

Run the container:

```bash
docker run -d -p 3000:3000 \
  -e NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_live_xxxxx \
  -e CLERK_SECRET_KEY=sk_live_xxxxx \
  --restart unless-stopped \
  --name shadcn-dashboard \
  shadcn-dashboard
```
