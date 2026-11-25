# AIHOT 上游更新评估（竞品情报站）

核查日期：2026-11-25（北京时间）。只读取上游（git show / git diff），未 merge、rebase、reset、checkout 或 stash，本地未提交改动全部保留。

## 基线

- 本地 main / HEAD：`005bd78`；上游 origin/main：`fff6771`，领先 32 个提交，共改 199 个文件（+7141/-2765）。
- 除 4 个提交外，其余提交信息都是“同步引擎”，正文只有 Engine-Commit，所以按文件 diff 分类。
- 上游改的文件里有 30 个和本地未提交改动重叠，主要是外壳、路由页面、seo、local-state、site.ts、jobs/content.ts 和若干测试。
- 迁移编号：本地已有 0185_spec_extractions、0186_spec_extractions_prompt_version。上游的 0185~0193 和本地编号冲突，这次移植的迁移从 0187 开始重新编号。

## 一、修复类

| 上游提交 | 内容 | 结论 | 冲突点 | 验收方法 |
|---|---|---|---|---|
| 16c433f、1dcf1db | json_list：itemsPath 取不到数组时，报错里写明路径停在哪一层、那一层有哪些键，以及上游返回的 message/msg/error；`data: null` 时不再因为 Object.keys(null) 再次抛错 | **已移植** | 无，直接应用 | tests/sources.standalone.test.ts 新增用例覆盖 4 种失败包体 |
| 6cafe77（反馈部分） | 模型判断反馈是否为空之后，把 judge_feedback 回执标为 completed，之前回执一直停在未完成 | **已移植** | 无 | tests/feedback.test.ts 新增断言两条回执为 completed（需要数据库） |
| 6cafe77（告警部分） | 每 10 分钟的 checkAlerts 只跑 INCIDENT_CHECKS；sourceFollowUps、百度推送、未知回执、排队等后续项只给日报摘要和运维页读取；新增 FollowUp 类型（level 固定为 later） | **已移植**；modules.ts 是本地手工同步的两行类型 | modules.ts 上游有 6 个提交（多数为英文版），整文件不能应用，只改了 Finding→FollowUp 两处 | 告警轮次不再执行后续项查询；摘要仍包含后续项（需要数据库跑 tests/alerts*） |

## 二、性能 / 索引类

| 上游 | 内容 | 结论 | 本地文件 | 验收方法 |
|---|---|---|---|---|
| 0189 story_signals_article_idx | 按 article_id 查找、删除事件证据（events/group.ts、corrections.ts 都按 article_id 删） | **已移植** | `database/migrations/0187_story_signals_article_idx.sql` | migrationPlan 识别为 index（CONCURRENTLY IF NOT EXISTS，执行器会校验 indisvalid） |
| 0190 + 2184634 | 查找文章首次出现的日报：jsonb_path_exists 全表扫描改为 GIN 表达式索引加 `?` 操作符 | **已移植** | `0188_reports_daily_items_idx.sql`、publication/reports.ts | 同上；文章页“首次收录日报”的链接结果不变 |
| 0192 / 0193 | fetch_runs、job_runs 的 running 部分索引 | **已移植** | `0189_fetch_runs_running.sql`、`0190_job_runs_running.sql` | jobs/runs.ts 第 71-72 行的 `WHERE status = 'running'` 会用上 |
| ff90c34 | 热榜读取拆分：参与者头像（rankingParticipants）和事件文字（hotTexts）分别按榜单缓存；loadStoryDetail 可以传入已知排名，省一次读榜 | **已移植** | publication/hot.ts（直接应用）、publication/stories.ts（手工适配，保留本地 480 字截断写法）、tests/hot.test.ts | 类型检查通过；tests/hot.test.ts 需要数据库 |
| 1602440 | providers/prices.ts：priceFor / estimatedCharge 统一价格匹配，并支持 per_request | **已移植** | providers/prices.ts（新）、admin/models.ts | 后台模型页估算金额不变 |
| 0186 / 0187 publications search hash 索引 | 配合英文版搜索的 pool.ts 改动 | 不移植 | 只有在 pool.ts 采用英文搜索时才有用 | — |
| 0188 / 0191 english_copy 索引 | 英文版专用 | 不移植 | 依赖 english_copy 表 | — |
| eda0842 | pool.ts / agent.ts 搜索提示文字 | 不移植 | 只改英文提示，依赖 436a70f | — |

## 三、新功能

| 上游 | 内容 | 结论与原因 |
|---|---|---|
| 英文版（65c6550、5a245e1、81056ac、7266c0f、a5b7123、b3e1378、bae95ec、abd8ae6、64dea9a、61f9ae8、436a70f、fbf3957、3e5c210、fff6771） | english_copy 表加模型翻译、/en 路由、LanguageSwitch、EnglishHint、OG/海报/RSS/MCP/llms 英文输出、translate-copy-en.md 提示词、i18n 合约 | **只评估，不移植**。范围约 100 个文件，和本地外壳、路由、seo、site.ts 大面积重叠，还要新表 english_copy（编号要重排）和额外的模型调用预算。如果要做，建议单独开分支，先合入 contracts/i18n.ts 和 lib/i18n.ts，再逐页接入 |
| 59c3d52 | 全站 UI 文案抽到 i18n（t()）、lib/link.tsx，涉及几乎所有组件和路由 | 不移植。这是英文版的前置大重构，和本地定制页面冲突最多 |
| 4e03f81、9bad98b | MoreMenu（更多菜单）、FontSelect（字体选择）、ThemeSwitch 调整 | 暂不移植。功能小，但改到 Sidebar.tsx、more.tsx、modules.ts，这些文件本地都有未提交改动；59c3d52 又把它们改成了 i18n 写法。可以等英文版决策之后，单独移植 FontSelect |
| 1dc5340 | 日报导航与期号（ReportNav、report-ordinals、topic-fixtures、tsconfig） | 未细读，建议下一轮评估。改到 daily-archive.tsx，本地也有改动 |
| bcfd8e6、5758564 | sitemap / story-text 调整；events/copy.ts 抽出事件文案，改 group.ts、jobs/content.ts、jobs/queue.ts | 未移植。5758564 改到 jobs/content.ts（本地有改动），bcfd8e6 有一部分依赖英文版 modules 类型，需要单独比对 |
| 964d4be | Filters、seo、all.tsx 的筛选页元数据 | 未移植。三个文件本地都有改动 |

## 四、你在改、我没碰的文件

- apps/web/app/routes/specs.tsx、apps/api/src/routes/admin.ts：上游这次没有改这两个文件。
- apps/web/app/routes/admin/*.tsx（audit、content-item、content、layout、models、module-layout、runs、selectbench-run、selectbench、source-new、source、sources）：上游只在 59c3d52 里把文案换成 i18n 写法，没有功能修复。不采用英文版的话可以忽略。
- packages/backend/src/editorial/specs.ts、industry/prompts/spec-extract.md、tests/specs*.test.ts、database/migrations/0186_spec_extractions_prompt_version.sql：都没有改动。

## 五、验证结果

- `npm run typecheck`（contracts、backend、api、worker、tests、modules、web）：通过，退出码 0。
- `node --import ./tests/standalone.ts --test tests/sources.standalone.test.ts`：24 个用例全部通过，包括新增的 json_list 报错用例。
- 4 个新迁移用 scripts/migration-safety.ts 的 migrationPlan 检查过，都识别为 index 计划，能走执行器的并发建索引和有效性校验流程。
- **未运行**数据库测试（tests/feedback.test.ts、tests/hot.test.ts、告警与日报相关测试）。原因：当前没有指向 *_test 库的 DATABASE_URL，rugged-intel-db-1 也没有映射端口；按要求没有改动或重启任何容器。补跑方法：`DATABASE_URL=postgres://…/rugged_test npm test`，或只跑 `node --test-global-setup=tests/databases.ts --import ./tests/databases.ts --test tests/feedback.test.ts tests/hot.test.ts`。

## 六、本次改动文件

- packages/backend/src/sources/json-list.ts、tests/sources.standalone.test.ts、docs/sources.md
- packages/backend/src/publication/reports.ts
- packages/backend/src/notify/feishu.ts、packages/backend/src/operations/alerts.ts、packages/backend/src/operations/feedback.ts、packages/backend/src/modules.ts、tests/feedback.test.ts
- packages/backend/src/providers/prices.ts（新）、packages/backend/src/admin/models.ts
- packages/backend/src/publication/hot.ts、packages/backend/src/publication/stories.ts、tests/hot.test.ts
- database/migrations/0187_story_signals_article_idx.sql、0188_reports_daily_items_idx.sql、0189_fetch_runs_running.sql、0190_job_runs_running.sql（新）

未提交，未推送，未部署。
