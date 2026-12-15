import {App} from "obsidian";
import GitlabLoader from "../GitlabLoader/gitlab-loader";
import {Issue} from "../GitlabLoader/issue-types";
import Filesystem from "../filesystem";
import MemberLoader from "../Members/member-loader";
import {GitlabIssuesSettings} from "../SettingsTab/settings-types";
import {InternalMemberIndex} from "../Members/member-types";
import {classifyIssue, matchInternalAuthor} from "../Classification/classification";
import {
	buildKnownInternalUsernameSet,
	findInternalIssueEvidence,
	isIssueInternal,
	normalizeInternalMemberDirectory,
	normalizeUsername,
} from '../Classification/internal-identity';
import {NormalizedIssueNote} from "../Issues/issue-note";
import {CommentParty} from '../Issues/issue-timeline';
import {parseIssueSeverity} from '../Issues/issue-severity';
import {extractLabelNames} from '../Issues/issue-labels';
import {
	buildIssuePullUrlMap,
	normalizePullLinkIndex,
	PullLinkIndex,
	rebuildRepoPullCache,
	selectPullsToVerify,
} from '../Issues/pull-links';
import {buildDailyReport, buildDailyReportMarkdown} from "../Reports/daily-report-builder";
import {buildAiBriefMarkdown} from "../Reports/ai-brief-builder";
import {buildIssueLedger, IssueLedgerSerialState} from "../Reports/issue-ledger-builder";
import {buildIssueLedgerWs2} from "../Reports/issue-ledger-ws2-builder";
import {buildIssueLedgerWs2Xlsx} from "../Reports/issue-ledger-ws2-xlsx-builder";
import {buildLegacyIssueLedger} from "../Reports/issue-ledger-legacy-builder";
import {buildLegacyIssueLedgerXlsx} from "../Reports/issue-ledger-legacy-xlsx-builder";
import {buildIssueClosureNotice, IssueClosureState} from "../Reports/issue-closure-notice-builder";
import {buildInternalMemberIdentityReview} from "../Reports/internal-member-identity-review-builder";
import {buildIssueKey, isOnOrAfterStartMonth, normalizeStartMonth} from '../Issues/issue-scope';
import {
	buildIssueNotificationState,
	findNewIssues,
	findPendingFeishuIssues,
	NewIssue,
	normalizeIssueNotificationState,
	queueFeishuIssueDeliveries,
	removeInternalFeishuIssueDeliveries,
} from '../Notifications/new-issue-notifications';
import {
	buildInternalIssueAutoReplyBaseline,
	findPendingInternalIssueAutoReplies,
	InternalIssueAutoReplyCandidate,
	InternalIssueAutoReplyState,
	migrateInternalIssueAutoReplyState,
	normalizeInternalIssueAutoReplyState,
	queueInternalIssueAutoReplies,
} from '../Notifications/internal-issue-auto-reply';
import {logger} from "../utils/utils";
import GitlabApi from "../GitlabLoader/gitlab-api";

export type SyncProgressPhase = 'starting' | 'members' | 'issues' | 'issue-files' | 'reports' | 'ledger' | 'closing' | 'complete';

export interface SyncProgress {
	phase: SyncProgressPhase;
	percent: number;
	message: string;
}

export interface SyncRunResult {
	syncStatus: 'success' | 'degraded';
	ledgerWriteFailed: boolean;
	newIssues: NewIssue[];
	pendingFeishuIssues: NewIssue[];
	pendingInternalAutoReplyIssues?: InternalIssueAutoReplyCandidate[];
	/**
	 * Normalized logins of the accounts behind the plugin's tokens. The delivery step builds its
	 * own loader to re-verify comments live, and the acknowledgement check is account+content, so
	 * it needs the same set the sync used — resolving it a second time would cost extra requests.
	 */
	botAccountUsernames?: string[];
}

type LedgerWriteStage = 'prepare' | 'state' | 'xlsx' | 'final-state' | 'cleanup';

const LEDGER_FAILURE_PROGRESS: Record<LedgerWriteStage, Pick<SyncProgress, 'percent' | 'message'>> = {
	prepare: {percent: 82, message: 'Excel 台账准备失败'},
	state: {percent: 82, message: 'Excel 台账状态保存失败'},
	xlsx: {percent: 96, message: 'Excel 台账刷新失败'},
	'final-state': {percent: 96, message: 'Excel 台账状态确认失败'},
	cleanup: {percent: 96, message: '旧 CSV 台账清理失败'},
};

interface SyncState {
	syncStatus: 'success' | 'degraded';
	failedRepos: string[];
	lastSuccessfulSyncAt: string | null;
	memberSyncStatus?: 'success' | 'degraded';
	repositorySyncStatus?: 'success' | 'degraded';
	warningMessages?: string[];
	memberSyncProgress?: InternalMemberIndex['syncProgress'];
}

interface CommentScanCandidate {
	repoName: string;
	note: NormalizedIssueNote;
	noteIndex: number;
}

interface CommentScanResult {
	notes: NormalizedIssueNote[];
	failureCount: number;
	failureExample: string;
}

export default class SyncService {
	private static readonly RECENT_REPORT_REPAIR_DAYS = 7;
	private static readonly FIRST_RESPONSE_CONCURRENCY = 4;
	// An unanswered open Issue is only re-checked when it has new activity since the last
	// check, or when the last check is older than this. Without the cap GitCode's updated_at
	// could hide a late response forever; without the activity gate every sync would re-fetch
	// comments for the whole unanswered backlog and trip the per-minute rate limit.
	private static readonly FIRST_RESPONSE_STALE_MS = 24 * 60 * 60 * 1000;
	// The 超期 clock follows the same activity gate, but with a longer staleness cap: it only
	// needs to be right to the day, and a weekly re-verify bounds the damage if a host ever
	// fails to bump updated_at for a comment. Verified on GitCode 2026-11-04: posting a
	// comment moves the Issue's updated_at to the comment time.
	private static readonly LAST_RESPONSE_STALE_MS = 7 * 24 * 60 * 60 * 1000;
	// Pull-request linkage is refreshed per repository at most once a day: the pull list is one
	// request per 100 pull requests, while the authoritative PR→Issues check is one request per
	// pull request, so the expensive part is budgeted per sync instead. 240 checks cost about six
	// minutes at the 40-requests/min limiter — still far below the 15-minute sync interval — and
	// drain a first-time backlog of ~1000 pull requests in a handful of syncs instead of ~17
	// (user decision 2026-12-14; the previous 60-per-sync cap took about four hours).
	private static readonly PULL_LINK_REPO_SCAN_STALE_MS = 24 * 60 * 60 * 1000;
	private static readonly PULL_LINK_VERIFY_BUDGET_PER_SYNC = 240;

	private readonly fs: Filesystem;
	private readonly loader: GitlabLoader;
	private readonly memberLoader: MemberLoader;

	constructor(
		app: App,
		private readonly settings: GitlabIssuesSettings,
		private readonly onProgress?: (progress: SyncProgress) => void,
	) {
		this.fs = new Filesystem(app.vault, settings);
		this.loader = new GitlabLoader(app, settings);
		this.memberLoader = new MemberLoader(settings);
	}

	async run(): Promise<SyncRunResult> {
		this.reportProgress('starting', 0, '开始同步 Issue');
		// Spread read requests across the pooled tokens before members/issues are fetched;
		// MemberLoader shares this GitlabApi, so its reads benefit too. Comments keep the
		// primary token. No teardown needed: the next sync sets the pool again.
		GitlabApi.setReadTokenPool([this.settings.gitlabToken, ...(this.settings.gitlabReadTokens ?? [])]);
		const reportDate = new Date().toISOString().slice(0, 10);
		const syncTime = new Date().toISOString();
		const dailyReportsFolder = `${this.settings.reportsFolder}/daily`;
		const dailyBriefsFolder = `${this.settings.reportsFolder}/daily-brief`;
		const previousSyncState = await this.fs.readJson<SyncState>(`${this.settings.metaFolder}/sync-state.json`);
		const previousLedgerState = await this.fs.readJson<IssueLedgerSerialState>(
			`${this.settings.metaFolder}/issue-ledger-state.json`,
		);
		const warningMessages: string[] = [];
		// Whether a comment is the plugin's own acknowledgement is now account AND content, so the
		// token accounts must be known before the first comment scan. One request per pooled token;
		// a failure only downgrades the robot check to the older content-only rule — it must never
		// block the sync or mark it degraded, because a swallowed warning would hide a real
		// partner reply being counted as the bot's.
		let botAccountUsernames: Set<string> = new Set<string>();
		try {
			botAccountUsernames = await this.loader.resolveBotAccountUsernames();
			this.loader.setBotAccountUsernames(botAccountUsernames);
		} catch (error) {
			const message = `Failed to resolve the plugin token account; the robot acknowledgement check falls back to content-only: ${this.getErrorMessage(error)}`;
			warningMessages.push(message);
			logger(message);
		}
		const repoNames = await this.loader.resolveRepoNames();
		this.reportProgress('members', 5, `已发现 ${repoNames.length} 个仓库，正在同步内部成员`);

		await this.fs.ensureFolders([
			this.settings.outputDir,
			this.settings.issuesFolder,
			this.settings.metaFolder,
			dailyReportsFolder,
			dailyBriefsFolder,
		]);

		let memberSyncStatus: NonNullable<SyncState['memberSyncStatus']> = 'success';
		let internalMembers: InternalMemberIndex;
		const previousInternalMembers = await this.fs.readJson<InternalMemberIndex>(`${this.settings.metaFolder}/internal-members.json`);
		try {
			const memberLoadResult = await this.memberLoader.loadInternalMemberIndex(repoNames, previousInternalMembers);
			internalMembers = memberLoadResult.index;
			await this.fs.writeJson(`${this.settings.metaFolder}/internal-members.json`, internalMembers);
			if (
				memberLoadResult.warningMessages.length > 0
				|| (internalMembers.syncProgress?.pendingRepoCount ?? 0) > 0
			) {
				memberSyncStatus = 'degraded';
				warningMessages.push(...memberLoadResult.warningMessages);
				memberLoadResult.warningMessages.forEach((message) => logger(message));
				if ((internalMembers.syncProgress?.pendingRepoCount ?? 0) > 0) {
					const message = `Internal member sync is still catching up: `
						+ `${internalMembers.syncProgress?.successRepoCount ?? 0}/${internalMembers.syncProgress?.totalRepos ?? repoNames.length} repos fetched successfully`;
					warningMessages.push(message);
					logger(message);
				}
			}
		} catch (error) {
			memberSyncStatus = 'degraded';
			const message = `Failed to sync internal members: ${this.getErrorMessage(error)}`;
			warningMessages.push(message);
			logger(message);
			internalMembers = previousInternalMembers ?? {usernames: {}};
		}
		this.reportProgress('issues', 12, '正在获取仓库 Issue');

		const normalizedNotes: NormalizedIssueNote[] = [];
		const knownInternalUsernames = buildKnownInternalUsernameSet(this.settings);
		const isEffectivelyInternal = (issue: NormalizedIssueNote) => isIssueInternal(issue, knownInternalUsernames);
		const repoIssueBatches: Array<{repoName: string; issues: Issue[]}> = [];
		const failedRepos: string[] = [];
		const failedRepoSet = new Set<string>();
		let issueStorageFailed = false;
		let responseFetchFailed = false;

		for (const [repoIndex, repoName] of repoNames.entries()) {
			const percent = 12 + Math.round((repoIndex / Math.max(repoNames.length, 1)) * 43);
			this.reportProgress('issues', percent, `正在同步 Issue（${repoIndex + 1}/${repoNames.length}）：${repoName}`);
			try {
				const repoIssues = await this.loader.loadRepoIssues(repoName);
				repoIssueBatches.push({repoName, issues: repoIssues});
			} catch (error) {
				failedRepos.push(repoName);
				failedRepoSet.add(repoName);
				logger(`Failed to sync ${repoName}: ${this.getErrorMessage(error)}`);
				warningMessages.push(`Failed to sync ${repoName}: ${this.getErrorMessage(error)}`);
			}
		}
		this.reportProgress('issue-files', 55, '正在准备 Issue 数据');

		const existingIssueNotes = await this.fs.readIssueNotes();
		const existingNotesByKey = new Map(
			existingIssueNotes.map((note) => [this.buildIssueKey(note.sourceRepo, note.iid), note]),
		);
		const pullLinkIndex = await this.refreshPullLinkIndex(
			repoNames,
			syncTime,
			warningMessages,
			this.buildExternalIssueKeySet(existingIssueNotes),
		);
		const issuePullUrls = buildIssuePullUrlMap(pullLinkIndex);
		const classifyParty = this.buildCommentPartyClassifier(internalMembers);
		const startMonth = normalizeStartMonth(this.settings.issueLedgerStartMonth);
		const previousTrackedIssueKeys = normalizeStartMonth(previousLedgerState?.startMonth) === startMonth
			? new Set(Object.keys(previousLedgerState?.serialByIssueKey ?? {}))
			: new Set<string>();
		const commentScanCandidates: CommentScanCandidate[] = [];
		const syncTimeMs = Date.parse(syncTime);
		for (const {repoName, issues} of repoIssueBatches) {
			for (const issue of issues) {
				const note = this.normalizeIssue(issue, repoName, internalMembers, existingNotesByKey);
				const existingNote = existingNotesByKey.get(this.buildIssueKey(note.sourceRepo, note.iid));
				// Whether an Issue has a linked pull request is only a fact once its repository's
				// pull requests have been scanned; until then the ledger leaves the cells blank
				// instead of claiming 否.
				note.relatedPulls = issuePullUrls.get(`${note.sourceRepo}#${note.iid}`) ?? [];
				note.pullLinksCheckedAt = pullLinkIndex.repos[note.sourceRepo]?.scannedAt ?? '';
				normalizedNotes.push(note);
				if (this.shouldScanComments(note, existingNote, previousTrackedIssueKeys, startMonth, syncTimeMs)) {
					commentScanCandidates.push({
						repoName,
						note,
						noteIndex: normalizedNotes.length - 1,
					});
				}
			}
		}

		if (commentScanCandidates.length > 0) {
			this.reportProgress('issue-files', 58, `正在补充回复时间（0/${commentScanCandidates.length} 条）`);
		}
		const commentScanResult = await this.loadCommentScans(commentScanCandidates, syncTime, classifyParty);
		for (const [candidateIndex, note] of commentScanResult.notes.entries()) {
			normalizedNotes[commentScanCandidates[candidateIndex].noteIndex] = note;
		}
		if (commentScanResult.failureCount > 0) {
			responseFetchFailed = true;
			const message = `Failed to load issue responses for ${commentScanResult.failureCount} Issue(s): ${commentScanResult.failureExample}`;
			warningMessages.push(message);
			logger(message);
		}

		if (this.settings.purgeIssues) {
			try {
				const successfulRepos = repoNames.filter((repoName) => !failedRepoSet.has(repoName));
				await this.fs.purgeIssueNotes(successfulRepos, (completed, total) => {
					this.reportProgress('issue-files', 67, `正在清理旧 Issue 文件（${completed}/${total}）`);
				});
			} catch (error) {
				issueStorageFailed = true;
				const message = `Failed to purge issue notes: ${this.getErrorMessage(error)}`;
				warningMessages.push(message);
				logger(message);
			}
		}

		const issueWriteFailures = await this.fs.writeIssueNotes(normalizedNotes, (completed, total) => {
			this.reportProgress('issue-files', 67, `正在写入 Issue 文件（${completed}/${total}）`);
		});
		if (issueWriteFailures.length > 0) {
			issueStorageFailed = true;
			for (const failure of issueWriteFailures) {
				const message = `Failed to persist issue notes: ${failure.path} (${failure.message})`;
				warningMessages.push(message);
				logger(message);
			}
		}

		let repositorySyncStatus: NonNullable<SyncState['repositorySyncStatus']> = failedRepos.length > 0 || issueStorageFailed || responseFetchFailed
			? 'degraded'
			: 'success';
		let reportWriteFailed = false;
		let persistedNotes: NormalizedIssueNote[] | null = null;

		if (this.settings.generateDailyReports) {
			this.reportProgress('reports', 68, '正在更新日报和摘要');
			try {
				persistedNotes = await this.fs.readIssueNotes();
				const provisionalStatus: SyncState['syncStatus'] = memberSyncStatus === 'degraded' || repositorySyncStatus === 'degraded'
					? 'degraded'
					: 'success';
				const reportDates = await this.resolveReportDatesToWrite(
					previousSyncState?.lastSuccessfulSyncAt,
					syncTime,
					reportDate,
					dailyReportsFolder,
					dailyBriefsFolder,
				);

				for (const date of reportDates) {
					const report = buildDailyReport(date, persistedNotes, {
						internalMemberDirectory: this.settings.internalMemberDirectory,
						internalUserWhitelist: this.settings.internalUserWhitelist,
					});
					report.syncStatus = provisionalStatus;

					await this.fs.upsertTextFile(
						`${dailyReportsFolder}/${date}.md`,
						buildDailyReportMarkdown(report),
					);
					await this.fs.upsertTextFile(
						`${dailyBriefsFolder}/${date}-brief.md`,
						buildAiBriefMarkdown(report),
					);
				}
			} catch (error) {
				reportWriteFailed = true;
				const message = `Failed to write reports: ${this.getErrorMessage(error)}`;
				warningMessages.push(message);
				logger(message);
			}
		}

		if (reportWriteFailed) {
			repositorySyncStatus = 'degraded';
		}

		let ledgerWriteFailed = false;
		let ledgerWriteStage: LedgerWriteStage = 'prepare';
		let ledgerFailureMessage = '台账刷新失败';
		this.reportProgress('ledger', 82, '正在准备 Excel 台账');
		try {
			persistedNotes ??= await this.fs.readIssueNotes();
			const ledgerSettings = {
				internalMemberDirectory: this.settings.internalMemberDirectory,
				internalUserWhitelist: this.settings.internalUserWhitelist,
				partnerMemberDirectory: this.settings.partnerMemberDirectory,
				startMonth: this.settings.issueLedgerStartMonth,
				overdueDays: this.settings.issueOverdueDays,
				// 旧版 18 列台账的「超期」列仍在用这个阈值（新版台账已无超期列）。
				issueOverdueDays: this.settings.issueOverdueDays,
				referenceTime: syncTime,
			};
			const ledger = buildIssueLedger(persistedNotes, ledgerSettings, previousLedgerState);

			// Persist serials before Excel so a retry cannot reallocate them, but retain the
			// last durable state baseline until the Excel file itself has been written.
			ledgerWriteStage = 'state';
			await this.fs.writeJson(
				`${this.settings.metaFolder}/issue-ledger-state.json`,
				this.buildPreExcelLedgerState(ledger.serialState, previousLedgerState),
			);
			ledgerWriteStage = 'xlsx';
			this.reportProgress('ledger', 94, '正在写入 Excel 台账');
			// 线上「工作表 2」29 列台账（用户 2026-12-14：改成按线上当前表头出这份，24 列的
			// issue-ledger.xlsx「这版本可以不需要了」）。与旧版 18 列台账同级、单独 try/catch：
			// 写不出来只记一条 warning，既不拦掉后面的状态推进，也不把整轮同步判成 degraded。
			// 台账产出开关（用户 2026-12-14「可以只同步新或者旧表」）：被关掉的那份既不写入、
			// 也不进 warning —— 它没失败，只是这轮不产出。
			if (this.settings.ledgerOutputs !== 'legacy') {
				try {
					await this.fs.writeBinary(
						`${this.settings.reportsFolder}/issue-ledger-ws2.xlsx`,
						buildIssueLedgerWs2Xlsx(buildIssueLedgerWs2(persistedNotes, ledgerSettings, previousLedgerState)),
					);
				} catch (ws2Error) {
					const message = `Failed to write ws2 issue ledger: ${this.getErrorMessage(ws2Error)}`;
					warningMessages.push(message);
					logger(message);
				}
			}
			// 旧版 18 列台账（用户 2026-12-14：与新版并行输出，对标线上腾讯文档「工作表1」）。它单独
			// try/catch：这张表是线上手工表的镜像，写不出来只记一条 warning —— 既不影响刚写完的
			// 工作表2 台账，也不把整轮同步判成 degraded。
			if (this.settings.ledgerOutputs !== 'ws2') {
				try {
					await this.fs.writeBinary(
						`${this.settings.reportsFolder}/issue-ledger-legacy.xlsx`,
						buildLegacyIssueLedgerXlsx(
							buildLegacyIssueLedger(persistedNotes, ledgerSettings, previousLedgerState),
						),
					);
				} catch (legacyError) {
					const message = `Failed to write legacy issue ledger: ${this.getErrorMessage(legacyError)}`;
					warningMessages.push(message);
					logger(message);
				}
			}
			ledgerWriteStage = 'final-state';
			await this.fs.writeJson(`${this.settings.metaFolder}/issue-ledger-state.json`, ledger.serialState);
			ledgerWriteStage = 'cleanup';
			await this.fs.removeFileIfExists(`${this.settings.reportsFolder}/issue-ledger.csv`);
			this.reportProgress('ledger', 96, 'Excel 台账已刷新');
		} catch (error) {
			ledgerWriteFailed = true;
			const message = `Failed to write issue ledger: ${this.getErrorMessage(error)}`;
			warningMessages.push(message);
			logger(message);
			const failureProgress = LEDGER_FAILURE_PROGRESS[ledgerWriteStage];
			ledgerFailureMessage = failureProgress.message;
			this.reportProgress('ledger', failureProgress.percent, failureProgress.message);
		}

		if (ledgerWriteFailed) {
			repositorySyncStatus = 'degraded';
		}

		let identityReviewWriteFailed = false;
		try {
			persistedNotes ??= await this.fs.readIssueNotes();
			const identityReview = buildInternalMemberIdentityReview(persistedNotes, {
				internalMemberDirectory: this.settings.internalMemberDirectory,
				startMonth: this.settings.issueLedgerStartMonth,
			});
			await this.fs.upsertTextFile(
				`${this.settings.reportsFolder}/internal-member-identity-review.md`,
				identityReview.markdown,
			);
		} catch (error) {
			identityReviewWriteFailed = true;
			const message = `Failed to write internal member identity review: ${this.getErrorMessage(error)}`;
			warningMessages.push(message);
			logger(message);
		}

		if (identityReviewWriteFailed) {
			repositorySyncStatus = 'degraded';
		}

		let closureNoticeWriteFailed = false;
		this.reportProgress('closing', 98, '正在更新 Issue 关闭提醒');
		try {
			persistedNotes ??= await this.fs.readIssueNotes();
			const previousClosureState = await this.fs.readJson<IssueClosureState>(
				`${this.settings.metaFolder}/issue-closure-state.json`,
			);
			const closureNotice = buildIssueClosureNotice(persistedNotes, previousClosureState, {
				startMonth: this.settings.issueLedgerStartMonth,
			});

			const hadClosedIssues = (previousClosureState?.closedIssueKeys ?? []).length > 0;
			if (closureNotice.currentlyClosed.length > 0 || hadClosedIssues) {
				// Only advance the reminder baseline after the user-visible document is durable.
				await this.fs.upsertTextFile(`${this.settings.reportsFolder}/issue-close-reminders.md`, closureNotice.markdown);
				await this.fs.writeJson(`${this.settings.metaFolder}/issue-closure-state.json`, closureNotice.state);
			}
		} catch (error) {
			closureNoticeWriteFailed = true;
			const message = `Failed to write issue closure reminder: ${this.getErrorMessage(error)}`;
			warningMessages.push(message);
			logger(message);
		}

		if (closureNoticeWriteFailed) {
			repositorySyncStatus = 'degraded';
		}

		let syncStatus: SyncState['syncStatus'] = memberSyncStatus === 'degraded'
			|| repositorySyncStatus === 'degraded'
			? 'degraded'
			: 'success';
		// New-Issue notifications and the internal auto-reply safety net depend only on the
		// core inputs: member classification, a complete Issue list, and durable Issue notes.
		// A rate-limited first-response comment backfill (or a report/ledger write failure)
		// must NOT disable them — that is exactly what starved the auto-reply for weeks while
		// responses were slow, because the backfill burst tripped GitCode's 429 limit and the
		// resulting 'degraded' status gated the safety net off. Posting is separately guarded
		// by a live comment re-check (shouldSkipInternalAutoReply) so a stale first-response value
		// can never cause a duplicate or wrong auto-reply.
		const downstreamHealthy = memberSyncStatus !== 'degraded'
			&& failedRepos.length === 0
			&& !issueStorageFailed;
		let newIssues: NewIssue[] = [];
		let pendingFeishuIssues: NewIssue[] = [];
		let pendingInternalAutoReplyIssues: InternalIssueAutoReplyCandidate[] = [];
		const notificationStatePath = `${this.settings.metaFolder}/issue-notification-state.json`;
		let nextNotificationState: ReturnType<typeof buildIssueNotificationState> | null = null;
		const autoReplyStatePath = `${this.settings.metaFolder}/internal-issue-auto-reply-state.json`;
		let nextInternalAutoReplyState: InternalIssueAutoReplyState | null = null;

		if (downstreamHealthy) {
			try {
				const previousNotificationState = normalizeIssueNotificationState(
					await this.fs.readJson<unknown>(notificationStatePath),
				);
				newIssues = findNewIssues(normalizedNotes, previousNotificationState, isEffectivelyInternal);
				nextNotificationState = buildIssueNotificationState(normalizedNotes, previousNotificationState);
				nextNotificationState = removeInternalFeishuIssueDeliveries(
					nextNotificationState,
					normalizedNotes,
					isEffectivelyInternal,
				);
				if (this.settings.feishuWebhookUrl.trim()) {
					nextNotificationState = queueFeishuIssueDeliveries(
						nextNotificationState,
						newIssues.filter((issue) => issue.authorType === 'external'),
					);
					pendingFeishuIssues = findPendingFeishuIssues(nextNotificationState);
				}
			} catch (error) {
				syncStatus = 'degraded';
				newIssues = [];
				pendingFeishuIssues = [];
				const message = `Failed to persist issue notification state: ${this.getErrorMessage(error)}`;
				warningMessages.push(message);
				logger(message);
			}
		}

		if (downstreamHealthy && this.settings.internalIssueAutoReplyEnabled) {
			try {
				const previousAutoReplyState = normalizeInternalIssueAutoReplyState(
					await this.fs.readJson<unknown>(autoReplyStatePath),
				);
				if (!previousAutoReplyState) {
					nextInternalAutoReplyState = buildInternalIssueAutoReplyBaseline(
						normalizedNotes,
						syncTime,
						this.settings.internalIssueAutoReplyDelayHours,
						isEffectivelyInternal,
					);
				} else {
						nextInternalAutoReplyState = queueInternalIssueAutoReplies(
							migrateInternalIssueAutoReplyState(
								previousAutoReplyState,
								normalizedNotes,
								syncTime,
								this.settings.internalIssueAutoReplyDelayHours,
								isEffectivelyInternal,
							),
							normalizedNotes,
							isEffectivelyInternal,
						);
					pendingInternalAutoReplyIssues = findPendingInternalIssueAutoReplies(
						nextInternalAutoReplyState,
						syncTime,
						this.settings.internalIssueAutoReplyDelayHours,
					);
				}
			} catch (error) {
				syncStatus = 'degraded';
				pendingInternalAutoReplyIssues = [];
				nextInternalAutoReplyState = null;
				const message = `Failed to persist internal Issue auto-reply state: ${this.getErrorMessage(error)}`;
				warningMessages.push(message);
				logger(message);
			}
		}

		const writeSyncState = async () => {
			const lastSuccessfulSyncAt = syncStatus === 'success'
				? syncTime
				: previousSyncState?.lastSuccessfulSyncAt ?? null;

			await this.fs.writeJson(`${this.settings.metaFolder}/sync-state.json`, {
				syncStatus,
				failedRepos,
				lastSuccessfulSyncAt,
				memberSyncStatus,
				repositorySyncStatus,
				warningMessages,
				memberSyncProgress: internalMembers.syncProgress,
			} as SyncState);
		};

		// The final sync marker must be durable before an Issue is marked as notified.
		await writeSyncState();
		if (downstreamHealthy && nextNotificationState) {
			try {
				await this.fs.writeJson(notificationStatePath, nextNotificationState);
			} catch (error) {
				syncStatus = 'degraded';
				newIssues = [];
				pendingFeishuIssues = [];
				const message = `Failed to persist issue notification state: ${this.getErrorMessage(error)}`;
				warningMessages.push(message);
				logger(message);
				await writeSyncState();
			}
		}
		if (downstreamHealthy && nextInternalAutoReplyState) {
			try {
				await this.fs.writeJson(autoReplyStatePath, nextInternalAutoReplyState);
			} catch (error) {
				syncStatus = 'degraded';
				pendingInternalAutoReplyIssues = [];
				const message = `Failed to persist internal Issue auto-reply state: ${this.getErrorMessage(error)}`;
				warningMessages.push(message);
				logger(message);
				await writeSyncState();
			}
		}

		this.reportProgress(
			'complete',
			100,
			ledgerWriteFailed
				? `同步完成，但 ${ledgerFailureMessage}`
				: syncStatus === 'success'
					? '同步完成，Excel 台账已刷新'
					: '同步完成，但部分任务有异常',
		);

		const result: SyncRunResult = {syncStatus, ledgerWriteFailed, newIssues, pendingFeishuIssues};
		if (botAccountUsernames.size > 0) {
			result.botAccountUsernames = [...botAccountUsernames];
		}
		if (this.settings.internalIssueAutoReplyEnabled && downstreamHealthy && nextInternalAutoReplyState) {
			result.pendingInternalAutoReplyIssues = pendingInternalAutoReplyIssues;
		}
		return result;
	}

	private reportProgress(phase: SyncProgressPhase, percent: number, message: string) {
		try {
			this.onProgress?.({
				phase,
				percent: Math.max(0, Math.min(100, Math.round(percent))),
				message,
			});
		} catch (error) {
			logger(`Could not report sync progress: ${this.getErrorMessage(error)}`);
		}
	}

	// One comment scan feeds every reply metric, so an Issue becomes a candidate when the
	// first-response backfill, the ledger's 超期 clock, the robot acknowledgement column, or the
	// member/partner timeline still needs fresh data. Adding a metric must never add a second
	// scan of the same comments.
	private shouldScanComments(
		note: NormalizedIssueNote,
		existingNote: NormalizedIssueNote | undefined,
		previouslyTrackedIssueKeys: Set<string>,
		startMonth: string,
		nowMs: number,
	) {
		if (!isOnOrAfterStartMonth(note, startMonth)) {
			return false;
		}

		// 同步范围开关（用户 2026-12-14「然后并且可以增量或者全量的弄」）：全量把每个 issue 都当
		// 候选，即忽略「有新动态 / 超 7 天未扫 / 已有 timelineCheckedAt」这些增量门槛，强制把评论
		// 时间线重扫一遍。它只管这一段 —— PR 关联预算、成员拉取、issue 列表拉取都不受影响。
		if (this.settings.syncScope === 'full') {
			return true;
		}

		return this.shouldLoadFirstResponse(note, existingNote, previouslyTrackedIssueKeys, nowMs)
			|| this.shouldLoadLastResponse(note, nowMs)
			|| this.shouldLoadAutoReply(note, nowMs)
			|| this.shouldLoadTimeline(note, nowMs);
	}

	private shouldLoadFirstResponse(
		note: NormalizedIssueNote,
		existingNote: NormalizedIssueNote | undefined,
		previouslyTrackedIssueKeys: Set<string>,
		nowMs: number,
	) {
		const issueKey = buildIssueKey(note);
		const isClosed = note.state.trim().toLowerCase() === 'closed';
		if (!isClosed) {
			if (note.firstResponseAt.trim()) {
				return false;
			}
			return this.shouldRecheckUnansweredIssue(note, nowMs);
		}

		if (!previouslyTrackedIssueKeys.has(issueKey)) {
			return false;
		}

		const wasOpen = existingNote && ['open', 'opened'].includes(existingNote.state.trim().toLowerCase());
		return Boolean(wasOpen) || (!note.firstResponseAt.trim() && !note.firstResponseCheckedAt.trim());
	}

	// Re-fetch comments for a still-unanswered open Issue only when it changed since the last
	// check or that check went stale; this keeps the per-sync comment budget small enough to
	// stay under GitCode's 50-requests/min limit instead of bursting the whole backlog.
	private shouldRecheckUnansweredIssue(note: NormalizedIssueNote, nowMs: number): boolean {
		const checkedAtMs = Date.parse(note.firstResponseCheckedAt);
		if (!Number.isFinite(checkedAtMs)) {
			return true;
		}

		const updatedAtMs = Date.parse(note.updatedAt);
		if (Number.isFinite(updatedAtMs) && updatedAtMs > checkedAtMs) {
			return true;
		}

		return nowMs - checkedAtMs >= SyncService.FIRST_RESPONSE_STALE_MS;
	}

	// The 超期 clock only matters while an Issue is open, and only needs a re-scan when the
	// Issue moved since the last scan (GitCode bumps updated_at on every comment, verified
	// 2026-11-04) or that scan went stale. An empty lastResponseCheckedAt marks an Issue that
	// predates this metric, so it is scanned once to backfill the last reply time.
	private shouldLoadLastResponse(note: NormalizedIssueNote, nowMs: number): boolean {
		if (note.state.trim().toLowerCase() === 'closed') {
			return false;
		}

		const checkedAtMs = Date.parse(note.lastResponseCheckedAt);
		if (!Number.isFinite(checkedAtMs)) {
			return true;
		}

		const updatedAtMs = Date.parse(note.updatedAt);
		if (Number.isFinite(updatedAtMs) && updatedAtMs > checkedAtMs) {
			return true;
		}

		return nowMs - checkedAtMs >= SyncService.LAST_RESPONSE_STALE_MS;
	}

	// The robot acknowledgement time is a historical fact, so it follows the 超期 clock's gating:
	// closed Issues are never scanned, an empty autoReplyCheckedAt marks an Issue that predates
	// this column and is scanned once to backfill it, and afterwards only new activity (GitCode
	// bumps updated_at when the bot posts) or a stale scan re-opens it. Gating on the recorded
	// value instead of this timestamp would re-queue every Issue the bot never acknowledged, on
	// every sync, forever — the failure mode that once burst through the 50-requests/min limit.
	private shouldLoadAutoReply(note: NormalizedIssueNote, nowMs: number): boolean {
		if (note.state.trim().toLowerCase() === 'closed') {
			return false;
		}

		const checkedAtMs = Date.parse(note.autoReplyCheckedAt ?? '');
		if (!Number.isFinite(checkedAtMs)) {
			return true;
		}

		const updatedAtMs = Date.parse(note.updatedAt);
		if (Number.isFinite(updatedAtMs) && updatedAtMs > checkedAtMs) {
			return true;
		}

		return nowMs - checkedAtMs >= SyncService.LAST_RESPONSE_STALE_MS;
	}

	// The ledger's 首次响应人 / CPF 首次回复时间 / 伙伴再次回复时间 / 伙伴停留时间 columns all come
	// from one timeline scan. The ledger now carries every Issue (user directive 2026-12-14: 全量
	// 数据), so closed Issues are scanned too — that is a one-time backfill of the closed history
	// (~1700 requests at the 40/min limiter). An Issue that was never scanned is scanned once;
	// after that only new activity (GitCode bumps updated_at on every comment) or a stale open
	// Issue re-opens it.
	private shouldLoadTimeline(note: NormalizedIssueNote, nowMs: number): boolean {
		const isClosed = note.state.trim().toLowerCase() === 'closed';
		const checkedAtMs = Date.parse(note.timelineCheckedAt ?? '');
		if (!Number.isFinite(checkedAtMs)) {
			return true;
		}

		const updatedAtMs = Date.parse(note.updatedAt);
		if (Number.isFinite(updatedAtMs) && updatedAtMs > checkedAtMs) {
			return true;
		}

		return !isClosed && nowMs - checkedAtMs >= SyncService.LAST_RESPONSE_STALE_MS;
	}

	/**
	 * 成员 = 内部账号（成员目录 / 白名单 / 协作者目录）且不在伙伴目录里；伙伴 = 其余所有真人
	 * （外部、卓易伙伴、提问人本人）。伙伴目录优先于内部白名单，因为卓易账号两边都登记，而
	 * 台账「内外部」列也把卓易单列。
	 */
	private buildCommentPartyClassifier(internalMembers: InternalMemberIndex) {
		const partnerUsernames = new Set(normalizeInternalMemberDirectory(this.settings.partnerMemberDirectory).keys());
		const internalUsernames = buildKnownInternalUsernameSet(this.settings);
		for (const username of Object.keys(internalMembers.usernames ?? {})) {
			const normalized = normalizeUsername(username);
			if (normalized) {
				internalUsernames.add(normalized);
			}
		}

		return (username: string): CommentParty => {
			const normalized = normalizeUsername(username);
			if (!normalized || partnerUsernames.has(normalized)) {
				return 'partner';
			}
			return internalUsernames.has(normalized) ? 'member' : 'partner';
		};
	}

	/**
	 * Issue keys (`repo#iid`) whose author is not one of ours: 外部伙伴 and 卓易 partners. The
	 * pull-request verification budget is spent on these first (user directive 2026-12-14), so the
	 * rows external partners care about get their 是否关联 pr / pr 链接 before the internal ones.
	 * This mirrors the ledger's 内外部 verdict closely enough to order work; it is not the verdict
	 * itself.
	 */
	private buildExternalIssueKeySet(notes: NormalizedIssueNote[]) {
		const partnerUsernames = new Set(normalizeInternalMemberDirectory(this.settings.partnerMemberDirectory).keys());
		const internalUsernames = buildKnownInternalUsernameSet(this.settings);
		const externalIssueKeys = new Set<string>();

		for (const note of notes) {
			const username = normalizeUsername(note.authorUsername);
			const isExternal = !username
				|| partnerUsernames.has(username)
				|| (!internalUsernames.has(username)
					&& !note.isInternalAuthor
					&& !findInternalIssueEvidence(note.title));
			if (isExternal) {
				externalIssueKeys.add(`${note.sourceRepo}#${note.iid}`);
			}
		}

		return externalIssueKeys;
	}

	private cacheLacksPriorityHints(cache: {pulls: Record<string, {hintIssueKeys?: string[]}>} | undefined) {
		return Boolean(cache) && Object.values(cache?.pulls ?? {}).some((entry) => entry.hintIssueKeys === undefined);
	}

	/**
	 * Refreshes the Issue↔pull-request index. Listing a repository's pull requests is cheap (one
	 * request per 100 pull requests) and happens at most once a day; the authoritative
	 * PR→Issues check costs one request per pull request, so it is budgeted per sync and cached
	 * until the pull request's updated_at moves. Failures only add a warning: a missing link must
	 * never degrade the sync or the auto-reply safety net.
	 */
	private async refreshPullLinkIndex(
		repoNames: string[],
		syncTime: string,
		warningMessages: string[],
		priorityIssueKeys: ReadonlySet<string>,
	): Promise<PullLinkIndex> {
		const indexPath = `${this.settings.metaFolder}/pull-links.json`;
		const index = normalizePullLinkIndex(await this.fs.readJson<unknown>(indexPath));
		const nowMs = Date.parse(syncTime);
		let remainingBudget = SyncService.PULL_LINK_VERIFY_BUDGET_PER_SYNC;

		for (const [repoIndex, repoName] of repoNames.entries()) {
			const previousCache = index.repos[repoName];
			const scannedAtMs = Date.parse(previousCache?.scannedAt ?? '');
			const repoScanStale = !Number.isFinite(scannedAtMs)
				|| nowMs - scannedAtMs >= SyncService.PULL_LINK_REPO_SCAN_STALE_MS
				// A cache written before priority hints existed cannot be ordered by them, so it is
				// re-listed once.
				|| this.cacheLacksPriorityHints(previousCache);

			this.reportProgress(
				'issue-files',
				55,
				`正在核查 PR 关联（${repoIndex + 1}/${repoNames.length} 仓：${repoName}）`,
			);

			if (repoScanStale) {
				try {
					const pulls = await this.loader.loadRepoPulls(repoName);
					index.repos[repoName] = rebuildRepoPullCache(previousCache, pulls, syncTime, repoName);
				} catch (error) {
					const message = `Failed to list pull requests for ${repoName}: ${this.getErrorMessage(error)}`;
					warningMessages.push(message);
					logger(message);
					continue;
				}
			}

			const cache = index.repos[repoName];
			if (!cache) {
				continue;
			}

			const pullsToVerify = selectPullsToVerify(cache, remainingBudget, priorityIssueKeys);
			let verifiedHere = 0;
			for (const pullNumber of pullsToVerify) {
				const entry = cache.pulls[String(pullNumber)];
				remainingBudget -= 1;
				verifiedHere += 1;
				// One request per pull request at 40/min makes this the longest phase of a steady-state
				// sync; without a counter it looks exactly like a hang.
				this.reportProgress(
					'issue-files',
					56,
					`正在校验 PR 关联（${repoName} ${verifiedHere}/${pullsToVerify.length}，本轮预算剩 ${remainingBudget}）`,
				);
				try {
					entry.issueKeys = await this.loader.loadPullLinkedIssueKeys(repoName, pullNumber);
					entry.verified = true;
				} catch (error) {
					const message = `Failed to resolve linked issues for ${repoName} !${pullNumber}: ${this.getErrorMessage(error)}`;
					warningMessages.push(message);
					logger(message);
				}
			}
		}

		await this.fs.writeJson(indexPath, index);
		return index;
	}

	private buildPreExcelLedgerState(
		currentState: IssueLedgerSerialState,
		previousState: IssueLedgerSerialState | null,
	): IssueLedgerSerialState {
		const previousStates = normalizeStartMonth(previousState?.startMonth) === normalizeStartMonth(currentState.startMonth)
			? previousState?.issueStateByIssueKey ?? {}
			: {};
		return {
			...currentState,
			issueStateByIssueKey: Object.fromEntries(
				Object.entries(currentState.issueStateByIssueKey ?? {}).map(([issueKey, state]) => [
					issueKey,
					previousStates[issueKey] ?? state,
				]),
			),
		};
	}

	private async loadCommentScans(
		candidates: CommentScanCandidate[],
		syncTime: string,
		classifyParty: (username: string) => CommentParty,
	): Promise<CommentScanResult> {
		if (candidates.length === 0) {
			return {notes: [], failureCount: 0, failureExample: ''};
		}

		const notes = new Array<NormalizedIssueNote>(candidates.length);
		let nextIndex = 0;
		let completed = 0;
		let failureCount = 0;
		let failureExample = '';
		// The scan is the longest phase of a first sync (one comments request per Issue, paced by
		// the 40-requests/min limiter), so progress has to move while it runs — a single "58%"
		// report made a healthy hour-long backfill look exactly like a hang.
		const reportEvery = Math.max(1, Math.floor(candidates.length / 100));
		const reportScanProgress = () => {
			if (completed % reportEvery !== 0 && completed !== candidates.length) {
				return;
			}
			const percent = 58 + Math.round((completed / candidates.length) * 9);
			this.reportProgress('issue-files', percent, `正在补充回复时间（${completed}/${candidates.length} 条）`);
		};
		const worker = async () => {
			while (nextIndex < candidates.length) {
				const candidateIndex = nextIndex;
				nextIndex += 1;
				const candidate = candidates[candidateIndex];

				try {
					const timeline = await this.loader.loadIssueTimeline(
						candidate.repoName,
						candidate.note.iid,
						candidate.note.authorUsername,
						classifyParty,
					);
					// A scan that saw no usable comment at all is treated as "no evidence": keep the
					// recorded timeline so a partial read cannot erase it, exactly like the
					// first-response fields below.
					const timelineFields = timeline.readableCommentCount > 0
						? {
							firstResponderUsername: timeline.firstResponderUsername,
							firstResponderName: timeline.firstResponderName,
							cpfFirstReplyAt: timeline.cpfFirstReplyAt,
							partnerNextReplyAt: timeline.partnerNextReplyAt,
							lastPartnerReplyAt: timeline.lastPartnerReplyAt,
							lastMemberReplyAt: timeline.lastMemberReplyAt,
							partnerStayMs: timeline.partnerStayMs,
						}
						: {};
					notes[candidateIndex] = {
						...candidate.note,
						// An empty scan result never erases recorded history: keep the previous
						// value so a deleted comment page or a partial read cannot reset a clock.
						firstResponseAt: timeline.firstResponseAt || candidate.note.firstResponseAt,
						firstResponseCheckedAt: syncTime,
						lastResponseAt: timeline.lastResponseAt || candidate.note.lastResponseAt,
						lastResponseCheckedAt: syncTime,
						// `?? ''` also covers notes written before this column existed.
						firstAutoReplyAt: timeline.firstAutoReplyAt
							|| candidate.note.firstAutoReplyAt
							|| '',
						autoReplyCheckedAt: syncTime,
						timelineCheckedAt: syncTime,
						...timelineFields,
					};
				} catch (error) {
					failureCount += 1;
					failureExample ||= `${buildIssueKey(candidate.note)} (${this.getErrorMessage(error)})`;
					notes[candidateIndex] = candidate.note;
				}

				completed += 1;
				reportScanProgress();
			}
		};

		await Promise.all(Array.from(
			{length: Math.min(SyncService.FIRST_RESPONSE_CONCURRENCY, candidates.length)},
			() => worker(),
		));

		return {notes, failureCount, failureExample};
	}

	private normalizeIssue(
		issue: Issue,
		repoName: string,
		internalMembers: InternalMemberIndex,
		existingNotesByKey: Map<string, NormalizedIssueNote> = new Map(),
	): NormalizedIssueNote {
		const authorUsername = issue.author?.username ?? issue.user?.login ?? issue.user?.username ?? '';
		const authorName = issue.author?.name ?? issue.user?.name ?? '';
		const iid = this.resolveIssueIid(issue);
		const webUrl = issue.web_url ?? issue.html_url ?? '';
		const projectId = this.resolveProjectId(issue);
		const internalAuthor = matchInternalAuthor(authorUsername, internalMembers);
		const classification = classifyIssue(issue, this.settings.classificationRules);
		const issueKey = this.buildIssueKey(repoName, iid);
		const existingNote = existingNotesByKey.get(issueKey);
		const requestKind = classification.requestKind === 'unknown' && existingNote && existingNote.requestKind !== 'unknown'
			? existingNote.requestKind
			: classification.requestKind;
		const requestKindMatchedBy = classification.requestKindMatchedBy === 'none' && existingNote && existingNote.requestKind !== 'unknown'
			? existingNote.requestKindMatchedBy
			: classification.requestKindMatchedBy;

		return {
			id: issue.id,
			iid,
			title: issue.title,
			state: issue.state,
			createdAt: issue.created_at,
			updatedAt: issue.updated_at,
			closedAt: issue.finished_at ?? '',
			webUrl,
			projectId,
			projectPath: this.resolveProjectPath(issue, repoName),
			sourceScope: this.settings.gitlabIssuesLevel,
			sourceRepo: repoName,
			authorUsername,
			authorName,
			isInternalAuthor: internalAuthor.isInternalAuthor,
			internalMatchedBy: internalAuthor.internalMatchedBy,
			firstResponseAt: existingNote?.firstResponseAt ?? '',
			firstResponseCheckedAt: existingNote?.firstResponseCheckedAt ?? '',
			lastResponseAt: existingNote?.lastResponseAt ?? '',
			lastResponseCheckedAt: existingNote?.lastResponseCheckedAt ?? '',
			firstAutoReplyAt: existingNote?.firstAutoReplyAt ?? '',
			autoReplyCheckedAt: existingNote?.autoReplyCheckedAt ?? '',
			// A host that reports no comment count leaves the field unknown rather than 0, so the
			// ledger can leave the cell blank instead of asserting an Issue has no comments.
			commentCount: typeof issue.comments === 'number' ? issue.comments : existingNote?.commentCount,
			severity: this.resolveSeverity(issue, existingNote),
			// Never re-derived from the body: the AI channel fills the gap the template leaves, and
			// blanking it here would erase it before it ever reached the ledger.
			aiSeverity: existingNote?.aiSeverity ?? '',
			// Same reason: the AI 分类 judgement (咨询/需求/bug) is written outside the sync, so the
			// rule-recomputed requestKind above must never overwrite or blank it.
			aiCategory: existingNote?.aiCategory ?? '',
			firstResponderUsername: existingNote?.firstResponderUsername ?? '',
			firstResponderName: existingNote?.firstResponderName ?? '',
			cpfFirstReplyAt: existingNote?.cpfFirstReplyAt ?? '',
			partnerNextReplyAt: existingNote?.partnerNextReplyAt ?? '',
			lastPartnerReplyAt: existingNote?.lastPartnerReplyAt ?? '',
			lastMemberReplyAt: existingNote?.lastMemberReplyAt ?? '',
			partnerStayMs: existingNote?.partnerStayMs ?? 0,
			timelineCheckedAt: existingNote?.timelineCheckedAt ?? '',
			// Filled in by the caller from the pull-request index once every repository has been
			// scanned; an empty pullLinksCheckedAt keeps the ledger from claiming 否.
			relatedPulls: existingNote?.relatedPulls ?? [],
			pullLinksCheckedAt: existingNote?.pullLinksCheckedAt ?? '',
			labels: extractLabelNames(issue.labels),
			issueTypeRaw: issue.issue_type ?? '',
			requestKind,
			requestKindMatchedBy,
			referencesFull: this.resolveReferencesFull(issue, repoName),
		};
	}

	/**
	 * GitCode carries no severity field, so it is parsed from the Issue body. A host that returns
	 * no body at all keeps whatever the previous scan recorded instead of blanking the cell.
	 */
	private resolveSeverity(issue: Issue, existingNote: NormalizedIssueNote | undefined) {
		const body = issue.body ?? issue.description;
		if (body === undefined) {
			return existingNote?.severity ?? '';
		}

		return parseIssueSeverity(body);
	}

	private buildIssueKey(repoName: string, iid: number) {
		return `${repoName}#${iid}`;
	}

	private resolveReferencesFull(issue: Issue, repoName: string) {
		const issueIid = this.resolveIssueIid(issue);

		if (typeof issue.references === 'string') {
			if (issue.references.includes('#')) {
				const [projectPath] = issue.references.split('#');
				if (projectPath.split('/').filter(Boolean).length >= 2) {
					return issue.references;
				}
			}

			if (issue.references.trim().length > 0) {
				return `${this.settings.orgName}/${repoName}#${issueIid}`;
			}

			return `${this.settings.orgName}/${repoName}#${issueIid}`;
		}

		if (issue.references?.full) {
			return issue.references.full;
		}

		if (issue.repository?.full_name) {
			return `${issue.repository.full_name}#${issueIid}`;
		}

		return `${this.settings.orgName}/${repoName}#${issueIid}`;
	}

	private resolveProjectPath(issue: Issue, repoName: string) {
		const referencesFull = this.resolveReferencesFull(issue, repoName);

		if (referencesFull.includes('#')) {
			const projectPath = referencesFull.split('#')[0];
			if (projectPath.trim().length > 0) {
				return projectPath;
			}
		}

		try {
			const issueUrl = issue.web_url ?? issue.html_url;
			if (!issueUrl) {
				throw new Error('Missing issue URL');
			}
			const url = new URL(issueUrl);
			const pathSegments = url.pathname.split('/').filter(Boolean);
			const issuesSegmentIndex = pathSegments.lastIndexOf('issues');

			if (issuesSegmentIndex >= 2) {
				const projectEndIndex = pathSegments[issuesSegmentIndex - 1] === '-'
					? issuesSegmentIndex - 1
					: issuesSegmentIndex;
				const projectSegments = pathSegments.slice(0, projectEndIndex);

				if (projectSegments.length >= 2) {
					return projectSegments.join('/');
				}
			}
		} catch (error) {
			logger(`Could not parse project path for ${repoName}: ${this.getErrorMessage(error)}`);
		}

		return `${this.settings.orgName}/${repoName}`;
	}

	private resolveIssueIid(issue: Issue) {
		if (typeof issue.iid === 'number') {
			return issue.iid;
		}

		const numberValue = issue.number;
		if (typeof numberValue === 'number') {
			return numberValue;
		}

		if (typeof numberValue === 'string') {
			const parsed = Number(numberValue);
			if (Number.isFinite(parsed)) {
				return parsed;
			}
		}

		return issue.id;
	}

	private resolveProjectId(issue: Issue) {
		if (typeof issue.project_id === 'number') {
			return issue.project_id;
		}

		if (typeof issue.repository?.id === 'number') {
			return issue.repository.id;
		}

		if (typeof issue.repository?.id === 'string') {
			const parsed = Number(issue.repository.id);
			if (Number.isFinite(parsed)) {
				return parsed;
			}
		}

		return 0;
	}

	private getErrorMessage(error: unknown) {
		return error instanceof Error ? error.message : String(error);
	}

	private resolveReportDates(previousLastSuccessfulSyncAt: string | null | undefined, syncTime: string, fallbackDate: string) {
		const currentDate = this.extractUtcDate(syncTime) ?? fallbackDate;
		const previousDate = this.extractUtcDate(previousLastSuccessfulSyncAt);

		if (!previousDate || previousDate >= currentDate) {
			return [currentDate];
		}

		const dates: string[] = [];
		let cursor = this.addUtcDays(previousDate, 1);

		while (cursor <= currentDate) {
			dates.push(cursor);
			cursor = this.addUtcDays(cursor, 1);
		}

		return dates;
	}

	private async resolveReportDatesToWrite(
		previousLastSuccessfulSyncAt: string | null | undefined,
		syncTime: string,
		fallbackDate: string,
		dailyReportsFolder: string,
		dailyBriefsFolder: string,
	) {
		const scheduledDates = this.resolveReportDates(previousLastSuccessfulSyncAt, syncTime, fallbackDate);
		const currentDate = this.extractUtcDate(syncTime) ?? fallbackDate;
		const repairDates = await this.resolveMissingRecentReportDates(
			dailyReportsFolder,
			dailyBriefsFolder,
			currentDate,
		);

		return Array.from(new Set([...scheduledDates, ...repairDates])).sort();
	}

	private async resolveMissingRecentReportDates(
		dailyReportsFolder: string,
		dailyBriefsFolder: string,
		currentDate: string,
	) {
		const dailyDates = new Set(await this.fs.listMarkdownFileBasenames(dailyReportsFolder));
		const briefDates = new Set(await this.fs.listMarkdownFileBasenames(dailyBriefsFolder));
		const existingDates = Array.from(new Set([...dailyDates, ...briefDates]))
			.filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date))
			.sort();

		if (existingDates.length === 0) {
			return [];
		}

		const lookbackStartDate = this.addUtcDays(currentDate, -(SyncService.RECENT_REPORT_REPAIR_DAYS - 1));
		const earliestExistingDate = existingDates[0];
		const startDate = earliestExistingDate > lookbackStartDate
			? earliestExistingDate
			: lookbackStartDate;
		const missingDates: string[] = [];
		let cursor = startDate;

		while (cursor <= currentDate) {
			if (!dailyDates.has(cursor) || !briefDates.has(cursor)) {
				missingDates.push(cursor);
			}
			cursor = this.addUtcDays(cursor, 1);
		}

		return missingDates;
	}

	private extractUtcDate(value: string | null | undefined) {
		if (!value) {
			return null;
		}

		const date = new Date(value);
		if (Number.isNaN(date.getTime())) {
			return null;
		}

		return date.toISOString().slice(0, 10);
	}

	private addUtcDays(dateValue: string, days: number) {
		const date = new Date(`${dateValue}T00:00:00.000Z`);
		date.setUTCDate(date.getUTCDate() + days);
		return date.toISOString().slice(0, 10);
	}
}
