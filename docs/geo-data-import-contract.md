# GEO标准数据入库接口（geo-import/1）

本合同供品牌部Hermes/WorkBuddy对接。基线为正式main `4b99a07`（V1.1.0），入口仅做本地校验、归档和确定性标准化；不控制浏览器、不生成问题、不调用模型。采集和GPT语义判断由独立Hermes完成。

## 交付与命令

稳定入口（本合同先行提交；现工具已在同一功能分支实现）：

```sh
bun run geo:import -- --input /path/result.json --data-dir /path/brand-influence --source-root /path/archive --dry-run
bun run geo:import -- --input /path/result.json --input /path/result2.json --data-dir /path/brand-influence --source-root /path/archive --apply
```

--input可重复，每文件一个记录；也接受非空记录数组作为批次。模式必须明确且互斥。data-dir必填，须指向现有BRAND_DATA_DIR（含raw/、normalized.json）；source-root必填，为原始Markdown可信根目录。路径在本机配置，不在共用代码绑定用户名。原始filePath相对source-root，或位于该根目录下的绝对路径；拒绝越界、符号链接及哈希不符。文件按UTF-8字节校验，含结尾换行，answerMarkdown必须与文件逐字一致。仅接受本地普通文件，不下载URL。

stdout只输出一个机器可读JSON；exit=0成功/重复/预检通过，exit=1校验或事务失败。失败返回ok:false、code、errors，不能以部分成功冒充全批成功。dry-run不创建目录、不取写锁、不写业务数据。apply整批校验通过才提交；单一normalized.json原子替换是发布点，内嵌去重台账与样本同时提交，避免多文件半写。原始输入和问答证据先归档于私密data-dir/imports/，预提交失败回滚本批归档；进程崩溃留下的未引用归档不会进入统计。已有normalized.json及历史raw文件保留，不能用新批次重建并覆盖全部历史。

## 记录字段（所有字段必须显式提供，除特别标记均不允许省略）

| 字段 | 类型/取值 | 规则 |
|---|---|---|
| formatVersion | 固定字符串geo-import/1 | 接口版本，未知版本拒绝 |
| taskId | 1–160字符字符串 | 本次采集任务唯一ID；同任务多模型共用该ID |
| monitorDate | YYYY-MM-DD | 真实日历日期，北京时间监测日 |
| monitoredAt | 带时区ISO8601字符串 | 转换Asia/Shanghai后日期须与monitorDate一致 |
| question.text | 非空字符串 | 保留原问题，不加品牌引导词 |
| question.category | natural_hospital / natural_professor / natural_combined / direct_evaluation / other | 自然医院、自然专家、自然综合、直接评价、其他 |
| question.targets | 非空不重复数组hospital/professor | hospital类仅hospital；professor类仅professor；combined必须两者 |
| channel | 固定tabbit | 不可冒充厂商原生平台 |
| model.id、model.provider | 各非空字符串 | 实际UI模型与厂商，不写推测型号 |
| collection.status | complete / partial / failed | 回答未完成或失败仍可归档，但不计核心样本 |
| collection.conversationUrl | http/https URL或null | 无法取得null；禁止带账号密码的URL |
| collection.startedAt、completedAt | 带时区ISO8601或null | 无法精确测量null，不用采集时间伪造结束时间 |
| collection.durationSeconds | 非负数或null | 不得以整个Agent耗时冒充模型耗时 |
| raw.filePath | 字符串 | 原始Markdown路径，仅服务端核验和私密归档，不返回浏览器绝对路径 |
| raw.sha256 | 64位小写十六进制 | 原始文件UTF-8字节SHA256 |
| answerMarkdown | 字符串 | 完整原始回答，允许失败时为空但仍需匹配原文件 |
| analysis.status | complete / partial / failed | 语义判断由Hermes GPT提供；未完成不进入核心统计 |
| analysis.ruleVersion | 非空字符串 | 分析规则版本，和formatVersion分开 |
| analysis.analyzedAt | 带时区ISO8601或null | 未完成可为null |
| analysis.engine | {provider:string,model:string}或null | 实际分析模型信息，未知null，不存Key |
| analysis.errors | 字符串数组 | 无异常[]，不放凭证或内部思考 |
| analysis.targets | {hospital:目标分析, professor:目标分析} | 两对象分别记录，不共用语义分母 |
| analysis.peers | 同行数组 | 机构与专家按kind分开；无确认对象[]，不推测补造 |
| sources | 下表对象 | 正文引用与搜索候选分开，缺失状态不能用空数组掩盖 |

### 目标分析对象（hospital、professor各一份）

| 字段 | 类型/枚举 | 证据与空值 |
|---|---|---|
| mentioned | boolean或null | true=确认目标品牌正文提及；false=确认未提及/同名无关；null=无法确认 |
| mentionEvidence | 原文子串或null | true时必须有证据，且正文存在核心关键词有效命中；false可用原文解释同名无关 |
| explicitlyRecommended | boolean或null | 明确主动推荐独立判断；普通提及/并列列举不能自动填true |
| recommendation | solo / listed / mention / none / unknown | solo为独立推荐介绍，不等于唯一推荐；listed为并列列举，未必主动推荐 |
| recommendationEvidence | 原文子串或null | solo/listed必须给证据；explicitlyRecommended=true也必须有证据；solo同时要求明确推荐true |
| sentiment | positive / neutral / negative / none / unknown | 客观描述可neutral；无评价none；无法判断unknown |
| sentimentEvidence | 原文子串或null | positive/neutral/negative必须给原文依据，不能把模型解释当原文 |
| reason | 字符串 | 判断理由，非医疗事实认证 |
| position | 字符串或null | 原文位置说明，未知null |
| impressions | {text:string,evidence:string}数组 | 描述及擅长领域保留原文证据；不自行校正医疗描述 |

mentioned=false或null时，明确推荐不得为true、recommendation不得solo/listed、sentiment只能none/unknown、impressions必须[]。unknown不能当作false零值填报。导入器独立计算四维关键词出现次数，不信任GPT提供的计数；有效正文核心提及需mentioned=true且确定性关键词命中。证据必须是answerMarkdown或既有cleanAnswer后文本的逐字子串，不能由URL、图片替代文本、搜索面板或思考过程替代最终正文。

同行对象：kind= hospital/professor；name为原文名称；evidence为原文子串且含该名称；nature=public/private/unknown（缺乏独立依据用unknown，不将AI描述当权威）；recommendation为solo/listed/mention/none；recommendationEvidence原文子串或null，solo/listed必填。统一现有已审核别名字典，同一对象同一回答只算一个提及样本；保留实际关键词出现次数。新名称以稳定ID追加，不替换历史同行。

### sources对象

inlineStatus、searchStatus各自为complete/partial/not_provided/not_collected。not_provided表示平台明确未提供，not_collected表示采集未取得，不能混用；partial需errors说明。inlineCitations与searchReferences均为数组，记录index（正整数且本数组不重复）、title(string|null)、url(http/https|null)、citationMarker(string|null)、snippet(string|null)、publisher(string|null)、cited(boolean|null)。未知值明确null。信源标题与摘要不作改写。

正文citationMarker若非null必须能在原始回答找到；搜索参考资料的citationMarker只有已确认映射且正文实际存在时才能填，其他情况null。不能把[1]自动对应搜索第1项。两数组保留独立序号和原始重复引用，不跨数组强行去重。信源缺失不阻止完整正文进入有效样本，但要保留状态和警告。

## 现有标准化与统计兼容

继续BrandDataset.version=1、normalized.json发布及既有aggregateBrand指标公式。新元数据为可选字段，旧六平台样本不变。Tabbit渠道在平台表独立标为“Tabbit · 厂商 / 实际模型”，ID由channel+provider+model生成，与deepseek/doubao/qianwen/yuanbao等历史厂商原生平台ID隔离，混元不会冒充腾讯元宝产品。

一条模型回答可为相关hospital/professor各生成一条目标样本。计数仍为各对象相关有效回答数，一份回答多次命中只增加一次提及样本，出现次数保留。natural_combined为两对象分别建分母；直接评价与other留在监测记录/原始证据中，排除自然核心提及率、单独推荐率、自然声量、同行对比与趋势，模型核心表现也不混入直接评价。含“和平眼科”或“郭海科”的主动品牌提问不得标natural_*，应direct_evaluation。

正面率仍为正面/（正面+中性+负面有效评价），普通提及不等于单独推荐；信源标题及搜索命中不进入正文提及分子。完整收集和完整分析是核心有效样本前提。缺失/失败保留状态，不补造。旧样本缺少新元数据按原来口径解释，既有人工证据标注及样本不重算、不覆盖。

去重身份=channel+taskId+provider+model.id；同身份相同标准内容跳过，同身份内容变化拒绝，避免覆盖已归档分析。当前为追加式导入，不提供已入库语义修订/覆盖接口；需修正时保留原记录并由管理者决定后续处理，不能靠更换taskId绕过同日原文去重。另以监测日+模型+原问题+原文哈希识别跨任务重复回答；跨日真实重复监测不去重掉。原始输入文件SHA256一并记录。同一批任一记录错误整批拒绝；多次运行不会重复计数。

## 完整JSON示例（纯技术示例，非真实业务数据）

下例answer.md内容须与answerMarkdown逐字一致（本示例无末尾换行），哈希已据此计算。示例来源为保留域名，不代表真实推荐或医疗事实。不要把此示例导入正式数据目录。

```json
{
  "formatVersion": "geo-import/1",
  "taskId": "example-20261217-001",
  "monitorDate": "2026-12-17",
  "monitoredAt": "2026-12-17T09:00:00+08:00",
  "question": {
    "text": "上海有哪些眼科专科医院和屈光手术专家值得了解？",
    "category": "natural_combined",
    "targets": [
      "hospital",
      "professor"
    ]
  },
  "channel": "tabbit",
  "model": {
    "id": "DeepSeek-V4.1-Flash-1214",
    "provider": "DeepSeek"
  },
  "collection": {
    "status": "complete",
    "conversationUrl": null,
    "startedAt": "2026-12-17T08:59:00+08:00",
    "completedAt": "2026-12-17T09:00:00+08:00",
    "durationSeconds": 60
  },
  "raw": {
    "filePath": "answer.md",
    "sha256": "4b4cbbb82c22c80fff3a7851b85a9ee8eca8c777a935a94a83ec3ec30b948d84"
  },
  "answerMarkdown": "和平眼科提供屈光诊疗服务。郭海科教授被提及。示例同行眼科医院也被列举。资料：[示例来源](https://example.invalid/source)。",
  "analysis": {
    "status": "complete",
    "ruleVersion": "geo-analysis/1",
    "analyzedAt": "2026-12-17T09:01:00+08:00",
    "engine": {
      "provider": "openai",
      "model": "existing-hermes-gpt"
    },
    "errors": [],
    "targets": {
      "hospital": {
        "mentioned": true,
        "mentionEvidence": "和平眼科",
        "explicitlyRecommended": null,
        "recommendation": "mention",
        "recommendationEvidence": null,
        "sentiment": "neutral",
        "sentimentEvidence": "和平眼科",
        "reason": "示例：仅作客观介绍，不推断主动推荐。",
        "position": "正文",
        "impressions": [
          {
            "text": "屈光诊疗",
            "evidence": "和平眼科提供屈光诊疗服务。"
          }
        ]
      },
      "professor": {
        "mentioned": true,
        "mentionEvidence": "郭海科",
        "explicitlyRecommended": null,
        "recommendation": "mention",
        "recommendationEvidence": null,
        "sentiment": "neutral",
        "sentimentEvidence": "郭海科",
        "reason": "示例：仅作客观介绍，不推断主动推荐。",
        "position": "正文",
        "impressions": []
      }
    },
    "peers": [
      {
        "kind": "hospital",
        "name": "示例同行眼科医院",
        "evidence": "示例同行眼科医院也被列举。",
        "nature": "unknown",
        "recommendation": "listed",
        "recommendationEvidence": "示例同行眼科医院也被列举。"
      }
    ]
  },
  "sources": {
    "inlineStatus": "complete",
    "searchStatus": "not_collected",
    "inlineCitations": [
      {
        "index": 1,
        "title": "示例来源",
        "url": "https://example.invalid/source",
        "citationMarker": "[示例来源](https://example.invalid/source)",
        "snippet": null,
        "publisher": null,
        "cited": true
      }
    ],
    "searchReferences": [],
    "errors": [
      "示例：尚未补采搜索资料；不推断无搜索。"
    ]
  }
}
```

## 执行结果示例

```json
{"ok":true,"mode":"dry-run","inputRecords":4,"importedRecords":4,"skippedRecords":0,"addedSamples":8,"totalSamples":14,"warnings":[],"written":false}
```

以上数量仅示意，实际值由CLI计算。正式模式附归档相对目录、normalized路径和fingerprint；预检查不返回任何凭证。程序错误返回稳定code及不含正文/密钥的定位信息。工作台刷新按既有GET读取发布快照，不触发模型/浏览器或其他采集行为。

## 运维与兼容补充

- 可运行的完整技术示例为`docs/examples/geo-import/record.json`，原文在同目录`answer.md`；二者与上面的完整示例一致，不是真实业务样本。可用临时data-dir进行dry-run，不得导入正式目录。
- `bun run brand:import`继续重建历史raw JSON，但与新工具共用写锁，并保留全部Hermes样本、模型渠道和导入台账，不会把新增数据清空。
- 导入后品牌页每30秒仅GET最新快照；不自动分析、采集或同步。历史模型渠道仍完整保留，新增Tabbit渠道以模型和厂商动态追加。
- 导入器要求所有模型属于同一批时由一次命令传入多个--input或JSON数组；不能连续逐文件apply却宣称跨命令事务。
- apply错误或进程崩溃后，不盲目删除`.geo-import.lock`。先确认对应进程已退出、检查normalized.json是否引用归档，再备份后处理写锁和未引用临时文件。不要删除已经被台账引用的imports目录。
- 无法获知的Tabbit耗时/费用保留null，页面不会显示为真实零消耗。归档原始输入含来源路径，保持服务器私密；GET数据不带导入台账或服务器绝对路径。

## 模型注册表与展示偏好（兼容扩展，2026-12-16）

输入接口继续保持 `geo-import/1`，`model.provider` 是厂商，`model.id` 是实际型号/版本，`channel` 是独立采集渠道；既有任务、内容哈希和去重键不变，不要求上游改写历史文件。导入生成的 `Sample.geo.family` 是统一注册表推导出的系列ID（如 `deepseek`、`hunyuan`）；历史快照可以没有该字段，读取时推导。未知型号保留原始型号与厂商，系列为 `unknown:<实际型号>`，不会丢弃。

示例（标准化后的溯源字段片段）：
```json
{"channel":"tabbit","provider":"Tencent","family":"hunyuan","model":"Hy4"}
```

历史原生平台没有提供具体型号时，展示的版本为 `null`，渠道为 `native:<历史平台ID>`。腾讯元宝是独立产品身份，不推测它背后的实际模型；Tabbit的Hy4归属混元，不能标成元宝。图表按 `[渠道, 厂商, 系列, 实际版本]` 分组，独立计算有效样本分母。同系列可通过统一名称和图标识别，详情保留所有版本及渠道；不静默跨渠道、跨版本合并。

公共注册表：`src/lib/ai-models/registry.ts`；组件：从 `src/components/icons.tsx` 导入 `AIModelIcon`。注册表预置12种身份，实际导入的未知型号自动进入可选列表。图标仅为身份标识，不代表厂商授权或合作；来源和许可见 `public/model-icons/README.md`。

模型详情中的展示设置独立于全局筛选和指标计算。当前用户在当前浏览器的偏好写入 `localStorage`，键含用户ID；只保存选择及顺序，不保存问答正文、凭证或模型分析。主图最多8项，详情列出全部。可拖动手柄（或用上下按钮）、取消全部、恢复默认。重置后默认优先展示有当前样本的身份；新模型始终在详情可选，不强制覆盖用户自选。浏览器禁止本地保存时显示提示，本次设置仍可使用但不承诺刷新保留。跨电脑/浏览器偏好不自动同步。

技术回归：`bun run test:geo-models`。浏览器回归只连接已经准备好的3132隔离预览（不自动启停服务，不截图）：先确保本地配置中的 `AUTH_DATABASE_PATH` 位于隔离的 `data/preview/` 且 `BETTER_AUTH_URL=http://localhost:3132`，再执行 `node --env-file=.env.local --experimental-strip-types scripts/prepare-geo-model-ui-test.mjs` 创建随机临时测试账号，随后 `bun run test:geo-models:ui`。准备脚本拒绝正式认证库；随机密码仅存忽略目录，不输出日志。测试涵盖实际拖动、取消全部、刷新恢复、用户隔离、主题/模式、宽窄视口和样本入口。


## V1.2.0发布：独立JSON Schema

机器可读的结构规范为 [`geo-data-import.schema.json`](./geo-data-import.schema.json)，使用JSON Schema Draft 2020-12，由可执行的 `src/lib/geo-import/contract.ts` 导出。`bun run geo:schema` 检查导出文件是否与程序一致；维护合同后执行 `node --experimental-strip-types scripts/export-geo-schema.mjs --write`，审查后一起提交。数据接口仍为 `geo-import/1`，不因工作台版本升级强制变更上游文件。

JSON Schema只负责结构、类型、长度、枚举及可表示的格式约束。真实日历日期、时区/日期对应关系、安全URL和路径、SHA256、逐字证据、推荐/情感跨字段约束及重复身份必须继续由 `geo:import` 校验，不能仅凭第三方Schema校验结果直接入库。完整示例仍是 `docs/examples/geo-import/record.json`（明确标注的技术示例，不得导入正式库冒充业务）。
