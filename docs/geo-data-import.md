# GEO标准数据导入操作说明

## 入口与职责

接口见[geo-data-import-contract.md](./geo-data-import-contract.md)。独立Hermes负责采集及GPT分析；工作台仅提供确定性本地导入。无需Docker、模型网关、SQL或浏览器。沿用BRAND_DATA_DIR的raw/和normalized.json，不更换数据库架构。

```sh
# 仅用明确标注的技术示例，预检不写入任何数据
bun run geo:import -- --input docs/examples/geo-import/record.json --source-root docs/examples/geo-import --data-dir /tmp/geo-import-example --dry-run

# 真实归档预检；路径按实际机器部署配置
bun run geo:import -- --input /path/to/analyzed-model1.json --input /path/to/analyzed-model2.json --source-root /path/to/GEO数据采集 --data-dir /path/to/brand-influence --dry-run

# 确认同一批预检通过后，将--dry-run替换成--apply
```

stdout为单一JSON，错误exit=1；标准输出不含模型答案原文或凭证。--data-dir和--source-root必须明确指定，不默认写正式数据。Node通过项目现有scripts规范执行，使用已安装的Zod，不新增第三方依赖。

## 发布、去重与恢复

- 先核验每条记录结构、日期、渠道、目标、原文文件、SHA256及逐字证据；任一错误整批不写。source-root越界、符号链接和输入过大拒绝。
- 正式写入取得`.geo-import.lock`，重新读取当前快照进行冲突检查。相同任务/模型同内容跳过；变化则拒绝覆盖。同日同模型同问题同原文跨任务去重，跨日不错误去重。重复别名任务也保存身份台账，防止之后改内容绕过检查。
- 归档存放`imports/<批次UUID>/inputs/`、`answers/`、manifest.json及normalized-before.json；原文和输入以内容哈希命名。目录0700、文件0600。每条原始回答和来源证据可审计，不上传Git。
- 新样本和台账一起在normalized.json内发布，一次原子替换是提交点。普通预提交异常删除本批临时归档，旧快照保持不变。崩溃遗留未引用归档不会进入统计。不要将新导入目录当整库备份替换其他业务库。
- 写锁阻塞时先核查原导入进程和快照引用，备份后处理；不提供盲目清锁或无限重试。恢复旧快照前需停用写入并经管理者确认，保留后续批次，不能直接覆盖造成新数据丢失。
- 当前追加式工具不自动修订已入库分析，不用新taskId绕过同日去重；有误标记录交由管理者决定修订方案。信源补采或重新分析若改变已有任务内容会被明确拒绝，防止静默覆盖。

## 仪表盘

现有Bento布局、CSS及主题不变。新渠道显示Tabbit、厂商和实际模型，与六个历史平台并存。品牌页每30秒GET最新发布快照，不因页面刷新触发采集或模型。

完整回答+完整分析+明确提及判断才可作为核心有效样本；自然问题按各目标独立分母，直接品牌问题/其他问题保留历史但不计自然指标。关键词计数、正文清洗、既有词典及指标公式均复用；新同行仅通过原文证据追加。机构性质未经独立核对仍为unknown。搜索标题/摘要不进入正文提及分子。缺失信源不等于没有信源，未知费用和耗时不显示为真实零。

## 技术检查

运行`bun run test:geo-import`、`bun run test:brand`、`node --experimental-strip-types --test tests/overview.test.ts`、`bun run typecheck`、`bun run lint`、`bun run build`。

专项覆盖正常/批次、重复、任务冲突、部分分析、信源缺失、日期/证据/版本错误、路径越界、符号链接、发布I/O失败回滚、并发写锁、CLI JSON、旧brand:import保留新数据、历史真实六平台副本统计不变。所有测试写入临时目录；历史样本只读使用本地副本，不提交公开仓库。技术示例仅用于测试，不在预览或正式页面冒充业务数据。

## 废弃旧路线

主线本无内置geo-auto模块，不合并旧分支。3107停止，旧代码及隔离数据在私密project-archives归档，旧本地分支已删除。旧geo-analysis配置及历史审计保留，仅建议管理者另行决定停用。新工具不依赖该模型业务配置。

### 本轮技术自测结果（2026-12-16）

- GEO入库专项17/17、原GEO 11/11、总览5/5、口碑16/16、模型限额4/4通过；活动规则11/11通过，另1项依赖未复制的私有活动快照而明确跳过，未触发远程同步。
- Typecheck通过；Lint通过，13条既有警告无新增；生产Build通过（既有字体回退和metadataBase提示）。
- 历史6份GEO样本及其统计保持不变；正式目录7份GEO文件与未经导入修改的预览副本逐个SHA256一致。
- 隔离预览3132：登录页200，未登录GEO页面307到登录页，API401，认证边界有效。使用已有账号登录预览；当前显示历史真实数据副本，未将技术示例冒充品牌部新采集结果。
- 未执行品牌部真实新批次入库：需其按合同导出分析JSON及原始Markdown，再先dry-run后apply；本机正式数据从未写入。

这些是功能分支开发时的技术结果。管理者现已通过页面视觉与交互验收，V1.2.0正式整合以 `docs/releases/v1.2.0-upgrade.md` 和最新开发交接为准；不将该验收扩大为品牌部新真实批次入库验收。


## V1.2.0发布技术核对

- 独立Schema已补齐为 `docs/geo-data-import.schema.json`，`bun run geo:schema`保证与可执行合同同步。Schema不能替代CLI证据、哈希、安全路径及跨字段检查。
- 发布整合回归104/104通过（无跳过），包括GEO入库、动态模型、历史六平台、活动、口碑、模型限额、账号、社媒处理与总览；鼠标拖动、刷新/用户隔离、三主题深浅与响应式浏览器回归通过。
- 全量回归中旧社媒测试的固定采集日期已相对发布时间失效；仅调整该测试的输入时间先后关系，不改变社媒生产代码或业务规则。
- Typecheck、Lint（13条既有警告）、Build通过。正式数据采用在线备份和内容摘要保护，无真实批次导入、收费调用、Docker启动或新任务配置。
