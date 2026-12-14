# 社媒自动导入与分析：独立开发版本

基准 `b122e8f`；独立分支 `feat/social-data-pipeline`。本阶段仅技术开发及模拟测试，没有合并main、推送、修改正式数据库、调用付费模型或安装每日任务。原3000保持运行。

## 数据目录与处理方式

默认只读扫描：

```text
~/Desktop/工作台数据知识库/
├─ 抖音和平眼科数据采集/*.xlsx
└─ 小红书和平眼科采集/*.xlsx
```

作品和评论放在同一平台目录。文件名只用于识别.xlsx及跳过临时文件，平台/类型由视频ID、笔记ID、评论ID、内容、采集时间等字段共同判断。不执行Excel公式、宏或文档指令。读取缓存值；拒绝存在长数字数值单元格精度风险的ID，而不是猜测恢复。支持抖音视频及图文链接。

默认两次观察文件大小/修改时间至少稳定10秒，且修改时间距今至少10秒；读取前后再次检查文件属性及SHA256。原始文件不删除、不覆盖、不移动。同哈希改名或复制不重复处理；同平台原始ID、同作品采集批次快照去重。空计数与明确0分别保留。按采集时间处理内容版本，旧文件晚到不会覆盖新文本；同采集时刻出现冲突文本或计数时回滚该文件。缺少对应作品时评论文件等待后续补齐。

一级/引用评论保留为上下文，不重复生成评论行。已知父评论的较新文本会更新子评论分析上下文；缺少文本时不虚构。临时队列只保留完成任务需要的字段，不存评论者昵称/用户UID。

## 启动（当前隔离工作树）

需要现有Node 24、Bun、Python3，依赖安装：`bun install --frozen-lockfile`。

```sh
cd /Users/zhiqian/.codex/worktrees/social-data-pipeline/heping-hospital-console

# 一次扫描、解析及暂存；默认完全不调用模型
bun run social:process scan --db "$PWD/data/reputation.sqlite"

# 查看文件/队列/最近任务及暂停原因
bun run social:process status --db "$PWD/data/reputation.sqlite"

# 持续扫描；默认仍只导入，不调用模型。Ctrl+C停止。
bun run social:process watch --db "$PWD/data/reputation.sqlite"
```

必须指定数据库绝对路径，不能意外落入新空库。默认拒绝写原项目data目录（包括符号链接指向）；正式部署需另行授权并显式 `--allow-formal`，本阶段不要使用。程序没有安装LaunchAgent、cron或Dot调度。

`once`/`scan`首次发现文件时会等稳定窗口，再扫描一次；`watch`默认每30秒扫描。`--platform xiaohongshu|douyin|all` 可限制平台，`--root` 可覆盖输入根目录。程序有单进程租约锁及心跳，重复启动被拒绝。

## 管理者确认后的小规模真实测试（本次未执行）

当前历史文件已入库，正常扫描不会为224条历史内容重新排队。第一次真实测试可由管理者明确选择隔离库中最多3条已有样本：

```sh
bun run social:process once \
  --db "$PWD/data/reputation.sqlite" \
  --platform douyin --sample-existing --limit 3 \
  --max-calls 1 --token-budget 16000 \
  --live --confirm-paid
```

这是**真实付费调用开关**，不要作为普通检查命令执行。最多3条、1次调用，剩余条目留在队列；不保证一次处理完3条。历史抽样最多10条，不允许用于正式库或watch；已有未完成任务时不会继续追加历史样本。后续只处理新内容时去掉 `--sample-existing`。

真实调用复用主项目当前 `reputation-analysis` 策略、New API及正式模型额度账本/审计；**口碑结果写隔离库，但模型实际额度仍按真实账本扣减**，不能复制账本绕过费用。Key不进入本程序、输出或浏览器。配置缺失、业务停用、模型或价格配置变化会暂停。预览页面使用同一个隔离口碑库，每30秒GET读取有效结果；预览的手动模型入口与真实网关隔离。

只有上述小样本通过管理者确认后，才考虑授权运行带 `--live --confirm-paid` 的watch。该模式可以在新Excel落地后自动完成导入→队列→分析→发布，不需要每天点击分析按钮。当前没有启动该模式。

## 历史保护、发布与人工纠错

首次启用为已有作品/评论建立基线，不批量重分析历史，包括已有人工分类/历史模型结果。正常队列只接收新增或文本/必要上下文变化；互动量、采集时间或文件名变化不触发情感重分析。

新增和变更文本先存入social_items，不作为有效样本进入统计。成功时在同一事务中发布对应原文、结构化分析及队列状态；读取端复用原统计、主题、TOP3及报警逻辑。旧内容分析失败则保留原有正常原文/统计，失败记录不冒充新判断。AI无法确认品牌则排除；明确品牌但返回不确定情感按中性处理。普通负面不自动等于报警，仍依现有风险及阈值规则。

人工纠错在请求前及提交结果时都检查，优先于模型；现有管理者明确排除的高热度作品继续保护。已替代的报警仍由现有refreshAlerts逻辑维护，不重置人工处理状态。官方账号和疑似合作/待确认账号沿用原登记。

新作者策略可一次性选择：

- 可选 `--new-author-mode confirmed-only`：未确认作者的作品暂不计入外部作品口碑，但有效第三方评论仍可分析统计。
- 默认 `--new-author-mode ai-assessed`：按管理者确认，仅对从未登记/出现的新公开作者，将作品作为外部候选，再由AI判断是否有效、官方内容或推广；不是身份认证或事实核实，不建立作者知识库。已有官方/待确认/合作标记不被推断覆盖。

管理者已确认默认方案一：新作者未登记不是排除理由。AI在原统一请求中明确返回第三方性质thirdParty及推广性质marketing，只有品牌明确、第三方为true且推广为false才进入统计；无法确认仅后台排除，不生成审核待办。作品与其评论相互独立。不引入逐条审核Agent；人工纠错仍是可选补偿。

## 调用及费用控制

共用原提示词与解析schema（抽到analysis-core.ts），调用仍经现有prepareInvocation与AI SDK，0重试。按作品分组，每批最多20条，作品正文只在上下文根节点发送一次；模型只接收不透明批次ID及必要正文/父/引用上下文，仅补充必要且脱敏的作品作者公开名称/既有账号性质，不传用户ID、评论者身份或原始链接。邮箱、手机号、证件号、带标签姓名/地址等本地脱敏，输出理由/主题再次脱敏。自由文本中未标记姓名不能保证完全识别；含内部材料或高敏感文本的文件不应进入此目录。

保留累计业务额度、有限网关令牌、输入输出Token上限、1–4并发、1–30 RPM、5–90秒超时及费用预占。额外按单任务记录样本数、调用次数、保守Token预占和已确认Token。每次调用前预扣本任务输入字节保守界限＋最大输出；异常或不确定请求不退回任务预占。模型策略在任务中途变化也暂停，避免输出上限变更突破任务预算。

额度/频率429、认证/停用401/403、配置409、网关502/503及超时/中止立即暂停；其他连续失败默认2批后暂停。失败条目不会在下一次watch自动重试。未完成/格式错误响应不发布部分伪造结果。空内容及明确官方/合作作品不调用模型即可排除。

重试流程：先停止worker、核对网关/计费和错误原因，再由管理员显式恢复。

```sh
# 解除暂停，不自动重试失败请求
bun run social:process resume --db "$PWD/data/reputation.sqlite" --acknowledge

# 明确重试失败记录，每个内容版本总共最多2次
bun run social:process resume --db "$PWD/data/reputation.sqlite" --acknowledge --retry-failed

# 进程中断后的请求可能已扣费：先核对账单，必要时才使用此选项
bun run social:process resume --db "$PWD/data/reputation.sqlite" --acknowledge --retry-uncertain
```

文件解析失败保留原因，`--retry-files` 显式重试同一哈希，最多3次；文件修复成为新哈希后可重新识别。等待作品文件不消耗模型重试次数。进程中断时inflight转为uncertain并全局暂停，不自动重发可能已付费的请求。Ctrl+C/SIGTERM终止在途调用；SIGKILL后的不确定费用保留。

## Dot追踪计划文件

当前默认写隔离库旁 `data/social-tasks/social-tracking-tasks.json`，不是实际Dot执行任务。本阶段没有向真实采集任务目录写入。

以后确认接入Dot后可用 `--tasks-dir "$HOME/Desktop/工作台数据知识库/采集任务"`。通过临时文件＋原子重命名发布，权限0600，不含用户身份或Key。

```json
{
  "schemaVersion": 1,
  "generatedAt": "ISO时间",
  "execution": "plan-only-no-Dot-actions",
  "tasks": [{
    "taskId": "平台作品日期的稳定哈希",
    "platform": "douyin",
    "postId": "原始字符串ID",
    "url": "原平台作品链接",
    "firstSeen": "首次发现时间",
    "trackingUntil": "常规追踪结束时间",
    "continuous": false,
    "reasons": ["发现当天起5天常规追踪"],
    "needsDetailLookup": true
  }]
}
```

只生成有效品牌关联作品的计划；发现当天为第1天，重复发现不重置。近30天正/负TOP3、未处理预警及管理员持续标记保留持续追踪理由；零评论、缺失互动或无评论明细保留补查询标记。此文件是供Dot读取的声明，不会打开Dot或执行采集。

## 数据表与回滚边界

在同一口碑SQLite增加 `social_files`、`social_observations`、`social_items`、`social_jobs`、`social_control`；CREATE IF NOT EXISTS及captured字段迁移可重复执行。处理文件、快照、队列同事务；结果、原文及队列发布同事务。不会清空原表或删除源文件。首次正式启用前必须备份正式库；停止worker后可以回退旧代码继续读取原有表，但已确认发布的业务分析不应通过删除新表“回滚”。恢复业务数据应采用审核过的备份/迁移方案。

技术验证：`bun run test:social`、`bun run test:reputation`、`bun run test:models`、`bun run typecheck`、`bun run lint`、`bun run build`。历史真实文件＋临时库＋模拟模型：`SOCIAL_SOURCE_PROJECT=/absolute/main bun run social:verify`。技术预览启动：`SOCIAL_SOURCE_PROJECT=/absolute/main node scripts/social-preview.mjs`（先构建，3118，隔离认证/业务数据，不连接真实网关）。
