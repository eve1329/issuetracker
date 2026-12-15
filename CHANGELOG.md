# Changelog

All notable changes to this local IssueTracker fork are documented in this file.

## 0.2.31 - 2026-12-14

- 新增两个设置开关（用户 2026-12-14）：
  - **台账产出**：`两份都写`（默认）/ `只写新表（工作表2 · 29 列）` / `只写旧表（18 列）`——不选的那份这轮完全不写；
  - **同步范围**：`增量`（默认，只扫有新动态或 open 单超 7 天未扫的）/ `全量`（强制重扫所有 issue 的评论时间线，两个令牌约 40 分钟）。
  全量仍遵守 `issueLedgerStartMonth`（早于开始月份的历史单不重扫）。

## 0.2.30 - 2026-12-14

- 台账产出改为**工作表 2 的 29 列**（用户 2026-12-14）：每轮同步写 `reports/issue-ledger-ws2.xlsx`（A 社区 … AC 最后更新时间；创建时间-数据化 / 创建时间-月-数据化 / 关闭时间-数据化 三列恒空；首次响应拆成「时间戳 + 时长」两列；新增「伙伴最后停留时长是否大于 14 天」）；**不再产出 24 列的 `issue-ledger.xlsx`**（生成器保留，新表复用它的行数据与序号）。旧版 18 列 `issue-ledger-legacy.xlsx` 不变。写表失败只记 warning，不把整轮同步判 degraded。

## 0.2.29 - 2026-12-14

- 分类列新增 **AI 判定通道**（用户 2026-12-14：「分类（咨询/需求/bug）这行也要给我分类用 ai」）：note 增加 `aiCategory` 字段并由同步保留；台账「分类」列取「**AI 值优先，规则值兜底**」（与严重级别相反——严重级别是模板值优先）。仓库内不含 AI 推理代码，AI 值由外部判定环节写入 note。

## 0.2.28 - 2026-12-14

- 严重级别新增 **AI 补齐通道**（用户 2026-12-14：「直接补进原列」）：note 增加 `aiSeverity` 字段并由同步保留（正文解析每轮会覆盖 `severity`，所以 AI 值不能直接写进 `severity`）；台账「严重级别」列取「**模板值优先，模板为空用 AI 值**」。仓库内不含 AI 推理代码，AI 值由外部判级环节写入 note。

## 0.2.27 - 2026-12-14

- 机器人回复判定改为**账号 + 内容双重条件**（用户 2026-12-14）：只有插件令牌对应的账号发出的、且内容命中 marker 或模板文本的评论才算机器人；**其他账号发的同样文案不再算机器人**，按真人回复处理。令牌账号集合在每轮同步开头解析（每个令牌一次 `GET /user`），解析失败退回「只看内容」并记一条 warning，不影响同步状态。
- 新增 `GitlabApi.loadWithToken`：按指定令牌读——解析令牌身份必须绑定具体令牌，不能走令牌池轮转（否则两个令牌的 `/user` 会落到同一个账号上）。

## 0.2.26 - 2026-12-14

- 本地台账改为腾讯文档「工作表 2」的 **24 列**格式（A–X）：社区 / 仓库 / issue 编号 / 标题 / 链接 / 状态 / 创建人 / 内外部 / 分类 / 严重级别 / 创建时间 / 首次响应人 / 首次响应时间 / CPF 首次回复时间 / 伙伴再次回复时间 / 伙伴停留时间 / 是否关联 pr / pr 链接 / 标签 / 评论数 / 关闭时间 / 伙伴最后停留时长 / 闭环时间 / 最后更新时间。v0.2.24 的 17 列 A–Q 契约作废；账号与姓名合并进「创建人」（`姓名(账号)`）；序号列不再输出（仍作为内部排序键存在 `issue-ledger-state.json`）。
- **全量口径**：台账带上全部 issue（当前 3530 条，最早 2026-02-09 `kotlin#1`），序号按创建时间全量重排（状态文件新增 `scope: full`，旧状态触发一次性重排），评论时间线对 closed 单也补扫。
- 新增数据：关闭时间取 `issue.finished_at`；评论数取 `issue.comments`；严重级别解析正文「### 严重程度」（GitCode 的 `priority` 恒为 0、`issue_state` 恒为「待办的」，都不承载严重程度）；评论时间线一次扫描给出 首次响应人 / CPF 首次回复时间 / 伙伴再次回复时间 / 伙伴停留时间 / 成员最后一次回复时间。
- 口径定义：**M 首次响应时间** = 创建时间 → 首个真人回复的耗时；**V 伙伴最后停留时长** = 关闭时间 − 成员最后一次回复时间，且只在「伙伴在那之后没有再回复、并且已关单」时才有值；所有耗时列统一渲染为「天数、2 位小数」（`105.02 天`）。
- 分类新增 **咨询**：已判 bug/需求 的保持原判；未识别的外部单（外部伙伴 / 卓易）判为「咨询」，内部留空。
- PR 关联：GitCode 只有 PR→Issues 一个方向，索引靠走 PR 建；仓库清单每日刷新，每轮 240 条校验预算（新 PR 优先、外部 issue 优先），按 `updated_at` 缓存；未核查的仓留空而不是断言「否」。
- 修复：标签此前被写成 `[object Object]`（GitCode 返回标签对象），现在统一取标签名。
- 限速从 40 提到 **45 请求/分钟**（匀速发牌）；新增「额外只读令牌」设置，读写请求都在令牌池里轮转（每令牌独立限速、429 只退避自己），发评论不再固定主令牌（ack 识别按内容，不看账号）。
- 同步进度改为按完成度递增；同步失败追加到 `meta/sync-error.log`（含阶段与堆栈）。
- 同时输出**旧版 18 列**台账 `issue-ledger-legacy.xlsx`（对标线上「工作表1」布局），与新版共用序号与行序。
- 已知待办：「伙伴最后停留时长」的「专门超时回复」一支未定；线上表同步（整表重写）暂缓；`purgeIssues` 建议关闭——本次曾因「先删后写」中途卡死导致笔记缺失、下一轮被迫重扫 1500 条。

## 0.2.25 - 2026-11-23

- The internal auto-reply's live pre-post gate now recognises acknowledgements by content, not only by commenter identity: any non-system comment matching the auto-reply marker or the configured template text («已收到，感谢反馈，我们会尽快跟进。») suppresses the local reply — including the identical acknowledgement posted by the user's server-side bot, and including one that lands on an Issue opened by the token account itself (user directive 2026-11-23: 「有人回复已收到…都算你的，记录到 excel 表里面，然后你这边就不用回复了」). Renamed `hasOtherPersonComment` → `shouldSkipInternalAutoReply` to match the broadened semantics; the ledger's robot column already partitioned acks by content, so the gate and the metric now share one definition. No extra API request: the gate reuses its single comment scan.

## 0.2.24 - 2026-11-13

- REVERTED v0.2.23's merge-and-move on user directive (「本地表是在线表的来源，不要有过大的改动」): the ledger is back to the **17-column A–Q contract** the Tencent-Docs sync prompt pins (L/M 机器人回复时间/时长, N/O 真人响应时间/时长, P 最后回复时间, Q 超期) — i.e. the v0.2.22 layout. The user's original sync prompt works against it unchanged; the 16-column experiment and its updated-prompt file are void.
- Kept from v0.2.22 (index-neutral, content-level): the 机器人回复/真人响应 header wording and the removed 无真人响应 placeholder.
- Column positions now carry a CONTRACT comment in the xlsx builder: never reorder/merge/drop a ledger column without updating the sync prompt first.

## 0.2.23 - 2026-11-13

- Merged the robot pair into ONE column and moved it to the tail (user directive, 缩一列): 机器人回复时间 + 机器人回复时长 → single 机器人回复时长 after 超期. The ledger is 16 columns now, and local A–O line up letter-for-letter with the online sheet (K 创建时间 / L 真人响应时间 / M 真人响应时长 / N 最后回复时间 / O 超期), so the online/local column-letter trap is gone for A–M; the robot column is local-only at P. (Corrected 2026-11-13: alignment holds for A–M only — the online sheet's N/O/P are human-maintained columns and its Q takes local O; the local→online sync prompt maps by index, see the vault issue folder sync-prompt-20261113-v0.2.23.md.)
- The acknowledgement timestamp drops out of the sheet but stays in the meta state and the Issue frontmatter; the 无机器人回复 label rule is unchanged (scanned open + no ack says so, unscanned/closed stay blank).

## 0.2.22 - 2026-11-13

- Renamed the ledger response columns on user directive: 机器人响应时间/机器人响应时长 → 机器人回复时间/机器人回复时长, 首次响应时间/首次响应时长 → 真人响应时间/真人响应时长, so the robot and human metrics read as two plainly-named column pairs (L/M and N/O).
- Dropped the 无真人响应 placeholder from the human column: the cell now shows a timestamp or stays blank. The confirmed-negative fact remains in the meta state and still drives the 超期 clock; only the sheet spelling changed. 无机器人回复 and 从未回复 labels are untouched.

## 0.2.18 - 2026-11-05

- Split the robot's acknowledgement from the human first response in the Excel ledger: the new 机器人响应时间 and 机器人响应时长 columns sit between 创建时间 and 首次响应时间, so a bot "已收到" is visible as its own fact instead of only being invisible. 首次响应时间 keeps its meaning — the first non-robot reply from someone other than the Issue author — and the ledger grew from 15 to 17 columns.
- Tag acknowledgement comments by content on both channels (the auto-reply marker and the configured template text) during the same single comment scan that already yields the first and last human reply, so the new columns cost no extra API request per Issue.
- Persist `firstAutoReplyAt` / `autoReplyCheckedAt` in the Issue frontmatter. Open Issues are scanned once to backfill the new field and afterwards only when `updated_at` moved or the previous scan is older than 7 days; closed Issues are never scanned for it and their cells stay blank.
- Label a scanned open Issue the bot never acknowledged as `无机器人回复`, and leave the cell blank while an Issue has not been scanned for acknowledgements yet, so one empty cell never mixes "not checked" with "confirmed none".
- Apply the same explicitness to 首次响应时间: a scanned open Issue with no reply from a real person now reads `无真人响应` instead of sharing its blank with "not scanned yet". Closed and unscanned rows stay blank, as their comments were never fetched.

## 0.2.17 - 2026-11-04

- Mark open Issues as 超期 (overdue) in the Excel ledger once no reply from someone other than the author landed within the threshold (default 14 days), counted from the last such reply — or from the creation time when nobody ever replied. Adds the 最后回复时间 and 超期 columns (`超期N天` / `超期` / `未超期`), labels a scanned open Issue with no reply as `从未回复` instead of leaving the cell blank, leaves closed Issues blank, and highlights an overdue cell.
- Persist `lastResponseAt` / `lastResponseCheckedAt` in the Issue frontmatter from the same single comment scan that already yields the first-response time, so the new metric costs no extra API request per Issue. Open Issues are re-scanned only when `updated_at` moved (GitCode bumps it on every comment, verified 2026-11-04) or the previous scan is older than 7 days; Issues that predate the metric are backfilled once.
- Recognize acknowledgement comments by template text as well as by the auto-reply marker, so the unmarked bulk "已收到" replies posted on 2026-10-29 can no longer count as human responses or restart the overdue clock.
- Leave the 超期 cell blank until an Issue's comments have actually been scanned instead of reporting a creation-time guess, and tolerate notes written before these fields existed so one malformed note cannot fail the whole ledger write.
- Make the threshold configurable via `Issue 超期天数` / `Issue Overdue Threshold (days)`.

## 0.2.16 - 2026-10-29

- Pace all Git host API requests (~40/min) and retry HTTP 429 with exponential backoff (honoring `Retry-After`) so the first-response comment backfill no longer bursts past GitCode's 50-requests/min limit and fails wholesale. Reads also retry transient 5xx; comment writes never retry 5xx to avoid duplicate posts.
- Re-check comments for unanswered open Issues only when the Issue has new activity since the last check or the last check is older than 24 hours, keeping each sync far below the API budget.
- Keep new-Issue notifications and internal auto-replies running when only the first-response backfill fails; they remain gated on member classification, a complete Issue list, and durable Issue notes. This ends the weeks-long outage where a rate-limited backfill marked the sync degraded and silently starved the auto-reply safety net.
- Re-verify live comments before posting an internal auto-reply (`hasOtherPersonComment`) so a stale local first-response value can never cause a duplicate or wrong reply.
- Exclude the plugin's own auto-reply comments from first-response statistics so the ledger measures human responsiveness instead of the bot's acknowledgment.

## 0.2.15 - 2026-08-07

- Use the complete internal-Issue decision for new-Issue notifications and internal auto-replies. Titles matching `IR` / `SR` or internal workflow markers such as `门禁测试` and `【bug】` are therefore excluded from Feishu even when the author is not yet in the member directory or whitelist; matching legacy pending deliveries are removed on the next successful sync.

## 0.2.14 - 2026-08-07

- Send Feishu notifications only for new external Issues. Internal Issues are excluded from new and legacy pending Feishu delivery queues.
- Reply once to an internal Issue that remains open without a non-author comment after the configured delay from its creation time.
- Migrate prior first-response reply state by queueing this week's unanswered internal Issues while keeping older overdue history suppressed.

## 0.2.13 - 2026-08-07

- Fix GitCode internal Issue auto-replies by sending the required form-encoded comment body.

## 0.2.12 - 2026-08-06

- Make the internal Issue auto-reply delay configurable in hours, defaulting to 24 hours from the first non-author comment and allowing `0` for the next successful sync.

## 0.2.11 - 2026-08-06

- Optionally reply once to internal Issues after the first non-author comment is detected, with a configurable template and durable retry state.
- Keep external Issues on the existing local and Feishu notification path without automatic comment write-back.

## 0.2.10 - 2026-08-01

- Stabilize the same-day Feishu delivery-reconciliation coverage across CI runner time zones.

## 0.2.9 - 2026-08-01

- Record each successful Feishu webhook delivery by Issue key, timestamp, and author type; keep failed or unrecorded deliveries pending for retry on the next successful sync.
- Split large Feishu deliveries into durable batches, recording each successful batch before sending the next one.
- Directly backfill same-day internal Issues that were already synchronized before delivery tracking existed, without replaying historical internal Issues.

## 0.2.8 - 2026-08-01

- Prevent overlapping startup, interval, ribbon, and command sync triggers from creating duplicate progress notices or racing to write the same generated file.
- Treat a concurrent file-creation collision as an update when the expected file has already appeared.
- Notify about newly discovered internal and external Issues, identify the author type in local and Feishu notifications, and migrate the prior local-notification preference without changing its saved value.

## 0.2.7 - 2026-07-31

- Move the sync progress notice layout from static inline assignments into packaged CSS classes so it passes the Obsidian Community static-style validation.

## 0.2.6 - 2026-07-31

- Notify about newly discovered external Issues with an Obsidian notice, using a durable silent baseline to avoid first-sync and retry duplicates.
- Add an optional Feishu group-bot webhook that sends linked Issue summaries directly from the running Obsidian plugin.
- Keep notification state unchanged when a sync is degraded or its state file cannot be persisted.

## 0.2.5 - 2026-07-30

- Replace the CSV ledger with the native-hyperlink XLSX ledger; a successful Excel refresh removes the retired CSV output.
- Populate first response time from the first non-author, non-system Issue comment, retaining only the selected timestamp and check time rather than comment content.
- Show a dark high-contrast XLSX row for a tracked Issue that transitions from open to closed during the current sync, and retain the previous state baseline if Excel writing fails so a retry is still highlighted.
- Keep historical closed Issues out of first-time ledger rows while reusing their internal-reference and collaborator evidence for same-account identity checks in ledger and daily-report counts.
- Treat `IR` / `SR` references and internal workflow markers, including `【bug】` and plain `门禁测试`, as internal-person evidence even when an author account is present.
- Apply the confirmed member directory and internal title evidence consistently to ledger, daily-report, and AI-brief external counts.
- Generate `internal-member-identity-review.md` on every sync, grouping accounts missing from the confirmed directory with the exact reason and related Issues.

## 0.2.4 - 2026-07-29

- Show a persistent in-Obsidian progress bar while IssueTracker synchronizes repositories, files, reports, and CSV/XLSX ledger outputs, with visible success, degraded, and failure completion states.
- Leave the ledger name blank for unmapped external accounts instead of copying an unverified API display name. Confirmed internal members continue to use the configured directory or API name.

## 0.2.3 - 2026-07-29

- Resolve the ledger author as internal or external before evaluating internal workflow references or title markers. Markers such as `【fix】` are now a fallback only when no author account is available, so they cannot turn a known external author into an internal record.

## 0.2.2 - 2026-07-28

- Mark ledger Issues as internal when their titles contain one of the configured internal workflow markers: `【fix】`, `【门禁测试】`, `【release】`, `【next】`, or `【需求】`.

## 0.2.1 - 2026-07-27

- Added a 13-column issue ledger with stable serial allocation, category/source classification, and retention of previously tracked issues after closure.
- Added raw-URL CSV and native-hyperlink XLSX ledger exports. The XLSX uses external hyperlink relationships instead of `HYPERLINK()` formulas for Tencent Docs imports.
- Added a configurable `YYYY-MM` issue-ledger start month, which resets ledger serial state when changed.
- Added a separate Markdown Issue-closure reminder with new-closure and current-closed sections, plus durable closure state for repeat-close detection.

## 0.2.0 - 2026-06-23

- Added GitLab API v4 routing for repo issue sync, organization repo discovery, and collaborator sync while preserving the current GitCode v5 behavior.
- Kept the Community README language switch on-page so the `中文` link stays within the same document instead of opening a separate file.

## 0.1.13 - 2026-06-22

- Raised `minAppVersion` to `0.12.16` so the settings tab matches the Obsidian Community preview requirement for `Setting.setName(...)`.
- Added a release regression test that keeps the declared minimum version aligned with the settings-tab APIs used by the source.

## 0.1.12 - 2026-06-22

- Fixed the Obsidian Community preview blockers by removing `Obsidian` branding from the manifest description.
- Replaced manual settings-page headings with `Setting(...).setHeading()` for reviewer-compatible UI structure.
- Preserved the declared `0.12.0` minimum app version by avoiding newer Obsidian APIs in timer cleanup and folder creation paths.

## 0.1.11 - 2026-06-22

- Republished the release on a fresh version number so Obsidian Community can rescan against a new GitHub tag.
- Kept the GitHub release workflow aligned with plain semantic tags and the required downloadable assets.

## 0.1.10 - 2026-06-22

- Repositioned the plugin as a GitCode-focused IssueTracker workspace with reporting and classification.
- Defaulted configuration to `https://gitcode.com` and `https://gitcode.com/api/v5`.
- Added GitCode organization and repository sync support.
- Added collaborator-based internal member matching plus manual whitelist support.
- Added issue classification rules for `bug`, `requirement`, and `unknown`.
- Added generated daily reports and AI briefs under `GitCode Issues/reports`.
- Hardened degraded-sync handling so cached notes and the previous successful sync marker survive partial failures.
- Updated README and user-facing plugin copy to match the current GitCode workflow.
