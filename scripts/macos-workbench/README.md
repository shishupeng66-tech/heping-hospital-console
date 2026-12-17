# macOS 正式工作台常驻运行

适用于已经批准常驻运行的工作站。服务使用现有的 V1.2.0 或兼容生产构建，通过本机用户的 LaunchAgent 在登录后启动，绑定 localhost:3000。15 秒重启间隔可限制快速失败后的重试频率。桌面入口通过同一个控制器启用、卸载或重启服务。停止会禁用后续自动启动，须再次手动启动才能恢复。

## 首次部署或迁移

先核对现有 3000 服务、生产构建、Bun 和 Node.js 24。项目的本地环境配置留在项目目录，由生产程序加载。LaunchAgent 中只设置运行时路径和 `ACTIVITY_AUTO_SYNC=false`。业务数据、凭证和模型网关继续使用各机本地设置。

已有常驻部署时，请先备份当前控制器、plist 和三个入口，再安排维护时间迁移。以下命令用于首次部署，或在已备份并停止旧服务后，从仓库根目录执行。将 Node 和 Bun 的示例路径替换为该机实际使用的可执行文件。使用空暂存目录，先审查生成的文件，避免覆盖已有部署。

```sh
project="$(pwd -P)"
stage="$(mktemp -d)"
support="$HOME/Library/Application Support/Heping Workbench"
install -d -m 700 "$support"
install -m 700 scripts/macos-workbench/service.py "$support/service.py"
/usr/bin/python3 "$support/service.py" configure \
  --project "$project" --node /path/to/node --bun /path/to/bun \
  --template scripts/macos-workbench/com.heping.workbench.production.plist.in \
  --launchers "$stage/launchers" > "$stage/com.heping.workbench.production.plist"
plutil -lint "$stage/com.heping.workbench.production.plist"
```

确认 3000 空闲后，把审核过的 plist 安装到 `~/Library/LaunchAgents/com.heping.workbench.production.plist`，将三个入口放到日常操作目录，运行「启动工作台.command」。首次遇到 macOS 桌面文件夹访问提示时，由本机用户批准所需权限。不要直接用模板替代渲染后的 plist。

## 日常维护与升级

- 启动会在指定端口空闲时加载服务。重复启动保持现有服务。若端口已被其他进程占用，先查明归属。
- 停止会禁用并卸载 LaunchAgent。重启执行停止和启动。
- 查看 `~/Library/Logs/Heping Workbench/workbench.log`，单个日志文件约 5 MiB，保留三份旧日志。
- 升级前备份并停止服务；更新代码和依赖，按发行说明检查并生产构建；构建成功才启动。核对 HTTP、GEO 目录和历史样本。失败时使用备份版本和构建回滚。
- 控制器迁移或权限变动后，安排一次重复启动、进程退出恢复、手动停止及重启验证。机器重启后的实际登录恢复需另行确认。

## 本地配置

配置模板的项目目录、Node 和 Bun 路径通过安装参数提供。现有 `.env.local` 保留在各机项目目录。核对 `BRAND_DATA_DIR` 与标准入库工具的 `--data-dir` 一致，并保留原有 `BETTER_AUTH_URL`、`BETTER_AUTH_SECRET`、`AUTH_DATABASE_PATH`、`ACTIVITY_DATABASE_PATH`、`REPUTATION_DATABASE_PATH`、`MODELS_DATABASE_PATH`、`MODELS_SECRET_PATH` 和 `MODELS_GATEWAY_URL`。其他本地设置参见 [发行说明](../../docs/releases/v1.2.0-upgrade.md)。部署时独立保管账号、密钥和业务数据。
