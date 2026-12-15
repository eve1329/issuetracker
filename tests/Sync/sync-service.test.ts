import {App} from "obsidian";
import * as FilesystemModule from "../../src/filesystem";
import * as GitlabLoaderModule from "../../src/GitlabLoader/gitlab-loader";
import * as MemberLoaderModule from "../../src/Members/member-loader";
import SyncService from "../../src/Sync/sync-service";
import GitlabApi from "../../src/GitlabLoader/gitlab-api";
import {Issue} from "../../src/GitlabLoader/issue-types";
import {GitlabIssuesSettings} from "../../src/SettingsTab/settings-types";
import {normalizeSettings} from "../../src/SettingsTab/settings";
import {InternalMemberIndex} from "../../src/Members/member-types";
import {NormalizedIssueNote} from "../../src/Issues/issue-note";
import {IssueTimeline} from "../../src/Issues/issue-timeline";
import {PullRequestSummary} from "../../src/Issues/pull-links";

const mockEnsureFolders = jest.fn();
const mockWriteJson = jest.fn();
const mockWriteIssueNotes = jest.fn();
const mockUpsertTextFile = jest.fn();
const mockWriteBinary = jest.fn();
const mockRemoveFileIfExists = jest.fn();
const mockReadJson = jest.fn();
const mockReadIssueNotes = jest.fn();
const mockPurgeIssueNotes = jest.fn();
const mockListMarkdownFileBasenames = jest.fn();
const mockLoadRepoIssues = jest.fn();
const mockLoadIssueTimeline = jest.fn();
const mockLoadRepoPulls = jest.fn();
const mockLoadPullLinkedIssueKeys = jest.fn();
const mockLoadInternalMemberIndex = jest.fn();
const mockResolveRepoNames = jest.fn();
const mockResolveBotAccountUsernames = jest.fn();
const mockSetBotAccountUsernames = jest.fn();

jest.spyOn(FilesystemModule, "default").mockImplementation(() => ({
	ensureFolders: mockEnsureFolders,
	writeJson: mockWriteJson,
	writeIssueNotes: mockWriteIssueNotes,
	upsertTextFile: mockUpsertTextFile,
	writeBinary: mockWriteBinary,
	removeFileIfExists: mockRemoveFileIfExists,
	readJson: mockReadJson,
	readIssueNotes: mockReadIssueNotes,
	purgeIssueNotes: mockPurgeIssueNotes,
	listMarkdownFileBasenames: mockListMarkdownFileBasenames,
}) as any);

jest.spyOn(GitlabLoaderModule, "default").mockImplementation(() => ({
	loadRepoIssues: mockLoadRepoIssues,
	loadIssueTimeline: mockLoadIssueTimeline,
	loadRepoPulls: mockLoadRepoPulls,
	loadPullLinkedIssueKeys: mockLoadPullLinkedIssueKeys,
	resolveRepoNames: mockResolveRepoNames,
	resolveBotAccountUsernames: mockResolveBotAccountUsernames,
	setBotAccountUsernames: mockSetBotAccountUsernames,
}) as any);

jest.spyOn(MemberLoaderModule, "default").mockImplementation(() => ({
	loadInternalMemberIndex: mockLoadInternalMemberIndex,
}) as any);

/**
 * The token accounts the mocked resolver hands back by default. Every run() injects them into the
 * loader (the acknowledgement check is account AND content) and returns them for the delivery step,
 * so a strict result assertion has to include them.
 */
const DEFAULT_BOT_ACCOUNT_USERNAMES = ['vin_chen'];

function makeSettings(overrides: Partial<GitlabIssuesSettings> = {}): GitlabIssuesSettings {
	return normalizeSettings({
		gitlabUrl: 'https://gitcode.com',
		apiBaseUrl: 'https://gitcode.com/api/v5',
		gitlabToken: 'test-token',
		gitlabIssuesLevel: 'project',
		orgName: 'CPF-KMP-CMP',
		repoList: ['repo-a'],
		syncAllOrgRepos: false,
		gitlabAppId: '',
		internalUserWhitelist: [],
		classificationRules: {
			titlePrefixes: {
				'[BUG]': 'bug',
				'[需求]': 'requirement',
			},
			labels: {},
		},
		templateFile: 'template.md',
		outputDir: 'GitCode Issues',
		issuesFolder: 'GitCode Issues/issues',
		metaFolder: 'GitCode Issues/meta',
		reportsFolder: 'GitCode Issues/reports',
		issueFilter: '',
		filter: '',
		generateDailyReports: true,
		showIcon: false,
		purgeIssues: false,
		refreshOnStartup: false,
		intervalOfRefresh: 'off',
		...overrides,
	});
}

function makeInternalMemberIndex(): InternalMemberIndex {
	return {
		usernames: {
			dev_a: {
				username: 'dev_a',
				source: 'org',
			},
		},
	};
}

function makeInternalMemberLoadResult(overrides: Partial<{index: InternalMemberIndex; warningMessages: string[]}> = {}) {
	return {
		index: makeInternalMemberIndex(),
		warningMessages: [],
		...overrides,
	};
}

// Every timeline field is present so a scan can never write `undefined` into a note; the
// default models an empty scan (no readable comment), which the sync must treat as "no
// evidence" and never let erase recorded history.
function makeIssueTimeline(overrides: Partial<IssueTimeline> = {}): IssueTimeline {
	return {
		firstResponseAt: '',
		lastResponseAt: '',
		firstAutoReplyAt: '',
		firstResponderUsername: '',
		firstResponderName: '',
		cpfFirstReplyAt: '',
		partnerNextReplyAt: '',
		lastPartnerReplyAt: '',
		lastMemberReplyAt: '',
		partnerStayMs: 0,
		readableCommentCount: 0,
		...overrides,
	};
}

function makePullRequest(overrides: Partial<PullRequestSummary> = {}): PullRequestSummary {
	return {
		number: 615,
		htmlUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/pull/615',
		title: 'feat: 支持侧边栏容器',
		body: '',
		updatedAt: '2026-06-17T09:00:00+08:00',
		...overrides,
	};
}

/** writeJson calls for one path, in call order. */
function writeJsonCallsFor(path: string): unknown[][] {
	return mockWriteJson.mock.calls.filter(([callPath]) => callPath === path);
}

function makeIssue(partial: Partial<Issue> = {}): Issue {
	return {
		id: 123456,
		iid: 78,
		title: '[BUG] 登录失败',
		description: '',
		due_date: '',
		project_id: 1001,
		state: 'opened',
		created_at: '2026-06-17T09:12:00+08:00',
		updated_at: '2026-06-17T10:05:00+08:00',
		web_url: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/78',
		references: {
			short: '#78',
			relative: '#78',
			full: 'CPF-KMP-CMP/repo-a#78',
		},
		assignees: [],
		author: {
			avatar_url: '',
			id: 1,
			locked: false,
			name: 'Partner A',
			state: 'active',
			username: 'partner_a',
			web_url: '',
		},
		closed_by: null as any,
		epic: null as any,
		labels: ['P1'],
		upvotes: 0,
		downvotes: 0,
		merge_requests_count: 0,
		user_notes_count: 0,
		imported: false,
		imported_from: '',
		has_tasks: false,
		task_status: '',
		confidential: false,
		discussion_locked: false,
		issue_type: 'issue',
		time_stats: {
			time_estimate: 0,
			total_time_spent: 0,
			human_time_spent: 0,
			human_total_time_spent: 0,
		},
		severity: 'UNKNOWN',
		_links: {
			self: '',
			notes: '',
			award_emoji: '',
			project: '',
			closed_as_duplicate_of: '',
		},
		task_completion_status: {
			count: 0,
			completed_count: 0,
		},
		milestone: null as any,
		...partial,
	};
}

function makeGitCodeIssue(partial: Partial<Issue> = {}): Issue {
	return {
		id: 4102300,
		number: '76',
		state: 'open',
		title: '[需求] 添加侧边栏容器用户手册',
		description: '添加侧边栏容器用户手册',
		created_at: '2026-06-17T19:07:15+08:00',
		updated_at: '2026-06-17T19:07:15+08:00',
		html_url: 'https://gitcode.com/CPF-KMP-CMP/docs/issues/76',
		labels: [],
		user: {
			id: 2,
			login: 'bearboyxp',
			name: 'hid72949189',
			avatar_url: '',
			html_url: 'https://gitcode.com/bearboyxp',
		},
		repository: {
			id: 9384224,
			full_name: 'CPF-KMP-CMP/docs',
			path: 'docs',
			name: 'docs',
		},
		issue_type: 'issue',
		...partial,
	} as Issue;
}

function makePersistedIssueNote(overrides: Partial<NormalizedIssueNote> = {}): NormalizedIssueNote {
	return {
		id: 123456,
		iid: 78,
		title: '[BUG] 登录失败',
		state: 'opened',
		createdAt: '2026-06-17T09:12:00+08:00',
		updatedAt: '2026-06-17T10:05:00+08:00',
		webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/78',
		projectId: 1001,
		projectPath: 'CPF-KMP-CMP/repo-a',
		sourceScope: 'project',
		sourceRepo: 'repo-a',
		authorUsername: 'partner_a',
		authorName: 'Partner A',
		isInternalAuthor: false,
		internalMatchedBy: 'none',
		firstResponseAt: '',
		firstResponseCheckedAt: '',
		lastResponseAt: '',
		lastResponseCheckedAt: '',
		firstAutoReplyAt: '',
		autoReplyCheckedAt: '',
		closedAt: '',
		commentCount: 0,
		severity: '',
		firstResponderUsername: '',
		firstResponderName: '',
		cpfFirstReplyAt: '',
		partnerNextReplyAt: '',
		lastPartnerReplyAt: '',
		partnerStayMs: 0,
		// A note that was fully scanned a while after the Issue's last activity: without this
		// default every fixture would look like it predates the timeline columns and be scanned.
		timelineCheckedAt: '2026-06-17T11:00:00.000Z',
		relatedPulls: [],
		pullLinksCheckedAt: '2026-06-17T11:00:00.000Z',
		labels: [],
		issueTypeRaw: 'issue',
		requestKind: 'bug',
		requestKindMatchedBy: 'title-prefix',
		referencesFull: 'CPF-KMP-CMP/repo-a#78',
		...overrides,
	};
}

describe('SyncService', () => {
	const mockApp = {vault: {}} as App;

	beforeEach(() => {
		jest.useFakeTimers().setSystemTime(new Date('2026-06-17T12:00:00.000Z'));
		mockEnsureFolders.mockReset();
		mockWriteJson.mockReset();
		mockWriteIssueNotes.mockReset();
		mockUpsertTextFile.mockReset();
		mockWriteBinary.mockReset();
		mockRemoveFileIfExists.mockReset();
		mockReadJson.mockReset();
		mockReadIssueNotes.mockReset();
		mockPurgeIssueNotes.mockReset();
		mockListMarkdownFileBasenames.mockReset();
		mockLoadRepoIssues.mockReset();
		mockLoadIssueTimeline.mockReset();
		mockLoadRepoPulls.mockReset();
		mockLoadPullLinkedIssueKeys.mockReset();
		mockLoadInternalMemberIndex.mockReset();
		mockResolveRepoNames.mockReset();
		mockResolveBotAccountUsernames.mockReset();
		mockSetBotAccountUsernames.mockReset();
		mockEnsureFolders.mockResolvedValue(undefined);
		mockWriteJson.mockResolvedValue(undefined);
		mockWriteIssueNotes.mockResolvedValue([]);
		mockUpsertTextFile.mockResolvedValue(undefined);
		mockWriteBinary.mockResolvedValue(undefined);
		mockRemoveFileIfExists.mockResolvedValue(undefined);
		mockReadJson.mockResolvedValue(null);
		mockReadIssueNotes.mockResolvedValue([]);
		mockPurgeIssueNotes.mockResolvedValue(undefined);
		mockListMarkdownFileBasenames.mockResolvedValue([]);
		mockLoadIssueTimeline.mockResolvedValue(makeIssueTimeline());
		// Defaults keep the pull-request index cheap and inert: no pull requests to link, so no
		// per-pull-request verification request is made unless a test asks for one.
		mockLoadRepoPulls.mockResolvedValue([]);
		mockLoadPullLinkedIssueKeys.mockResolvedValue([]);
		mockLoadInternalMemberIndex.mockResolvedValue(makeInternalMemberLoadResult());
		mockResolveRepoNames.mockImplementation(async () => ['repo-a']);
		// A resolved token account by default: the acknowledgement check is account+content, and
		// without a set every sync would log the content-only fallback warning.
		mockResolveBotAccountUsernames.mockResolvedValue(new Set(['vin_chen']));
	});

	afterEach(() => {
		jest.useRealTimers();
		jest.clearAllMocks();
	});

	it('registers the configured read token pool before any member or issue fetch', async () => {
		const setReadTokenPool = jest.spyOn(GitlabApi, 'setReadTokenPool');
		const settings = makeSettings({repoList: ['repo-a'], gitlabReadTokens: ['token-a', 'token-b']});
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue()]);

		try {
			await new SyncService(mockApp, settings).run();

			// Primary token first, then the extra read-only ones; comments keep using the primary.
			expect(setReadTokenPool).toHaveBeenCalledWith(['test-token', 'token-a', 'token-b']);
		} finally {
			setReadTokenPool.mockRestore();
		}
	});

	it('resolves the token accounts and injects the robot account set before scanning comments', async () => {
		const settings = makeSettings({repoList: ['repo-a'], internalIssueAutoReplyEnabled: true});
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue()]);

		const result = await new SyncService(mockApp, settings).run();

		// The acknowledgement check is account AND content, so the loader must know which accounts
		// the plugin's tokens belong to before the first timeline scan.
		expect(mockResolveBotAccountUsernames).toHaveBeenCalledTimes(1);
		expect(mockSetBotAccountUsernames).toHaveBeenCalledWith(new Set(['vin_chen']));
		// The delivery step builds its own loader for the live re-check, so it reuses this set
		// instead of spending another request per token.
		expect(result.botAccountUsernames).toEqual(['vin_chen']);
	});

	it('keeps syncing and warns when the token account cannot be resolved', async () => {
		const settings = makeSettings({repoList: ['repo-a']});
		const loggerSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
		mockResolveBotAccountUsernames.mockRejectedValueOnce(new Error('401 Unauthorized'));
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue()]);

		try {
			const result = await new SyncService(mockApp, settings).run();

			// An unresolvable /user only downgrades the robot check to content-only: the sync must
			// still succeed, the loader keeps no account set, and the reason stays visible.
			expect(result.syncStatus).toBe('success');
			expect(result.botAccountUsernames).toBeUndefined();
			expect(mockSetBotAccountUsernames).not.toHaveBeenCalled();
			expect(mockWriteJson).toHaveBeenCalledWith(
				'GitCode Issues/meta/sync-state.json',
				expect.objectContaining({
					syncStatus: 'success',
					warningMessages: [
						expect.stringContaining('falls back to content-only'),
					],
				}),
			);
			expect(loggerSpy).toHaveBeenCalledWith(expect.stringContaining('falls back to content-only'));
		} finally {
			loggerSpy.mockRestore();
		}
	});

	it('writes meta artifacts, normalized issue notes, daily report, and daily brief for repo sync', async () => {
		const settings = makeSettings({repoList: ['repo-a']});
		mockLoadRepoIssues.mockResolvedValueOnce([
			makeIssue(),
		]);

		await new SyncService(mockApp, settings).run();

		expect(mockEnsureFolders).toHaveBeenCalledWith([
			'GitCode Issues',
			'GitCode Issues/issues',
			'GitCode Issues/meta',
			'GitCode Issues/reports/daily',
			'GitCode Issues/reports/daily-brief',
		]);
		expect(mockWriteJson).toHaveBeenNthCalledWith(
			1,
			'GitCode Issues/meta/internal-members.json',
			makeInternalMemberIndex(),
		);
		expect(mockLoadRepoIssues).toHaveBeenCalledWith('repo-a');
		expect(mockWriteIssueNotes).toHaveBeenCalledWith([
			expect.objectContaining<Partial<NormalizedIssueNote>>({
				id: 123456,
				iid: 78,
				title: '[BUG] 登录失败',
				projectPath: 'CPF-KMP-CMP/repo-a',
				sourceScope: 'project',
				sourceRepo: 'repo-a',
				authorUsername: 'partner_a',
				authorName: 'Partner A',
				isInternalAuthor: false,
				internalMatchedBy: 'none',
				requestKind: 'bug',
				requestKindMatchedBy: 'title-prefix',
				referencesFull: 'CPF-KMP-CMP/repo-a#78',
			}),
		], expect.any(Function));
		expect(mockUpsertTextFile).toHaveBeenNthCalledWith(
			1,
			'GitCode Issues/reports/daily/2026-06-17.md',
			expect.stringContaining('syncStatus: success'),
		);
		expect(mockUpsertTextFile).toHaveBeenNthCalledWith(
			2,
			'GitCode Issues/reports/daily-brief/2026-06-17-brief.md',
			expect.stringContaining('# Issue Daily Brief - 2026-06-17'),
		);
		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/sync-state.json',
			expect.objectContaining({
				syncStatus: 'success',
				failedRepos: [],
				lastSuccessfulSyncAt: '2026-06-17T12:00:00.000Z',
				memberSyncStatus: 'success',
				repositorySyncStatus: 'success',
				memberSyncProgress: undefined,
			}),
		);
	});

	it('reports Excel ledger refresh progress and a successful completion', async () => {
		const settings = makeSettings({repoList: ['repo-a'], generateDailyReports: false});
		const onProgress = jest.fn();
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue()]);
		mockReadIssueNotes.mockResolvedValue([makePersistedIssueNote()]);

		const result = await new SyncService(mockApp, settings, onProgress).run();

		expect(onProgress).toHaveBeenCalledWith(expect.objectContaining({
			phase: 'ledger',
			percent: 94,
			message: '正在写入 Excel 台账',
		}));
		expect(onProgress).toHaveBeenCalledWith(expect.objectContaining({
			phase: 'ledger',
			percent: 96,
			message: 'Excel 台账已刷新',
		}));
		expect(onProgress).toHaveBeenLastCalledWith({
			phase: 'complete',
			percent: 100,
			message: '同步完成，Excel 台账已刷新',
		});
		expect(result).toEqual({
			syncStatus: 'success',
			ledgerWriteFailed: false,
			newIssues: [],
			pendingFeishuIssues: [],
			botAccountUsernames: DEFAULT_BOT_ACCOUNT_USERNAMES,
		});
	});

	it('reports comment-scan progress as candidates complete', async () => {
		const settings = makeSettings({repoList: ['repo-a'], generateDailyReports: false});
		const onProgress = jest.fn();
		mockLoadRepoIssues.mockResolvedValueOnce([
			makeIssue({id: 1, iid: 1, web_url: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/1', references: {short: '#1', relative: '#1', full: 'CPF-KMP-CMP/repo-a#1'}}),
			makeIssue({id: 2, iid: 2, web_url: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/2', references: {short: '#2', relative: '#2', full: 'CPF-KMP-CMP/repo-a#2'}}),
			makeIssue({id: 3, iid: 3, web_url: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/3', references: {short: '#3', relative: '#3', full: 'CPF-KMP-CMP/repo-a#3'}}),
		]);
		mockReadIssueNotes.mockResolvedValue([]);

		await new SyncService(mockApp, settings, onProgress).run();

		// The scan is the longest phase of a first sync, so the counter has to move while it runs;
		// a single report made a healthy backfill look like a hang.
		const scanMessages = onProgress.mock.calls
			.map(([progress]) => progress.message)
			.filter((message): message is string => typeof message === 'string' && message.startsWith('正在补充回复时间'));
		expect(scanMessages).toEqual([
			'正在补充回复时间（0/3 条）',
			'正在补充回复时间（1/3 条）',
			'正在补充回复时间（2/3 条）',
			'正在补充回复时间（3/3 条）',
		]);
	});

	it('establishes a silent baseline, then returns newly discovered internal and external Issues', async () => {
		const settings = makeSettings({generateDailyReports: false});
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue({iid: 78})]);

		const initialResult = await new SyncService(mockApp, settings).run();

		expect(initialResult.newIssues).toEqual([]);
		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/issue-notification-state.json',
			{seenIssueKeys: ['CPF-KMP-CMP/repo-a#78']},
		);

		mockWriteJson.mockClear();
		mockReadJson.mockImplementation(async (path: string) => (
			path === 'GitCode Issues/meta/issue-notification-state.json'
				? {seenIssueKeys: ['CPF-KMP-CMP/repo-a#78']}
				: null
		));
		mockLoadRepoIssues.mockResolvedValueOnce([
			makeIssue({
				iid: 79,
				title: '外部新增 Issue',
				web_url: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/79',
				references: {short: '#79', relative: '#79', full: 'CPF-KMP-CMP/repo-a#79'},
			}),
			makeIssue({
				iid: 80,
				title: '内部新增 Issue',
				web_url: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/80',
				references: {short: '#80', relative: '#80', full: 'CPF-KMP-CMP/repo-a#80'},
				author: {
					avatar_url: '',
					id: 2,
					locked: false,
					name: 'Developer A',
					state: 'active',
					username: 'dev_a',
					web_url: '',
				},
			}),
		]);

		const nextResult = await new SyncService(mockApp, settings).run();

		expect(nextResult).toEqual(expect.objectContaining({
			syncStatus: 'success',
			newIssues: expect.arrayContaining([
				expect.objectContaining({
					issueKey: 'CPF-KMP-CMP/repo-a#79',
					title: '外部新增 Issue',
					authorType: 'external',
				}),
				expect.objectContaining({
					issueKey: 'CPF-KMP-CMP/repo-a#80',
					title: '内部新增 Issue',
					authorType: 'internal',
				}),
			]),
		}));
		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/issue-notification-state.json',
			{seenIssueKeys: [
				'CPF-KMP-CMP/repo-a#78',
				'CPF-KMP-CMP/repo-a#79',
				'CPF-KMP-CMP/repo-a#80',
			]},
		);
	});

		it('keeps a title-only internal Issue out of the Feishu delivery queue', async () => {
		const settings = makeSettings({generateDailyReports: false, feishuWebhookUrl: 'https://example.test/hook'});
		mockReadJson.mockImplementation(async (path: string) => (
			path === 'GitCode Issues/meta/issue-notification-state.json'
				? {seenIssueKeys: ['CPF-KMP-CMP/repo-a#78']}
				: null
		));
		mockLoadRepoIssues.mockResolvedValueOnce([
			makeIssue({iid: 79}),
			makeIssue({
				iid: 80,
				title: '门禁测试',
				author: {
					avatar_url: '', id: 2, locked: false, name: 'liaoyiming', state: 'active', username: 'liaoyiming365', web_url: '',
				},
				references: {short: '#80', relative: '#80', full: 'CPF-KMP-CMP/repo-a#80'},
				web_url: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/80',
			}),
		]);

		const result = await new SyncService(mockApp, settings).run();

		expect(result.newIssues).toEqual(expect.arrayContaining([
			expect.objectContaining({issueKey: 'CPF-KMP-CMP/repo-a#79', authorType: 'external'}),
			expect.objectContaining({issueKey: 'CPF-KMP-CMP/repo-a#80', title: '门禁测试', authorType: 'internal'}),
		]));
		expect(result.pendingFeishuIssues).toEqual([
			expect.objectContaining({issueKey: 'CPF-KMP-CMP/repo-a#79'}),
		]);
		expect(result.pendingFeishuIssues).not.toEqual(
			expect.arrayContaining([expect.objectContaining({authorType: 'internal'})]),
		);
		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/issue-notification-state.json',
			expect.objectContaining({
				feishuDelivery: expect.objectContaining({
					pendingIssues: [expect.objectContaining({issueKey: 'CPF-KMP-CMP/repo-a#79'})],
					deliveries: {},
				}),
			}),
		);
	});

	it('tracks a title-only internal Issue from creation and returns it after the configured delay', async () => {
		const settings = makeSettings({
			generateDailyReports: false,
			internalIssueAutoReplyEnabled: true,
			internalIssueAutoReplyDelayHours: 24,
		});
		const internalIssue = makeIssue({
			title: '门禁测试',
			author: {
				avatar_url: '', id: 2, locked: false, name: 'liaoyiming', state: 'active', username: 'liaoyiming365', web_url: '',
			},
		});
		let autoReplyState: unknown = null;
		mockReadJson.mockImplementation(async (path: string) => {
			if (path === 'GitCode Issues/meta/internal-issue-auto-reply-state.json') {
				return autoReplyState;
			}
			return null;
		});
		mockLoadRepoIssues.mockResolvedValueOnce([internalIssue]);

		const baselineResult = await new SyncService(mockApp, settings).run();

		expect(baselineResult.pendingInternalAutoReplyIssues).toEqual([]);
		autoReplyState = mockWriteJson.mock.calls.find(([path]) => path === 'GitCode Issues/meta/internal-issue-auto-reply-state.json')?.[1];
		expect(autoReplyState).toEqual(expect.objectContaining({
			initialized: true,
			pendingIssues: [expect.objectContaining({issueKey: 'CPF-KMP-CMP/repo-a#78'})],
		}));

		mockWriteJson.mockClear();
		mockLoadRepoIssues.mockResolvedValueOnce([internalIssue]);
		jest.setSystemTime(new Date('2026-06-18T01:12:00.000Z'));

		const queuedResult = await new SyncService(mockApp, settings).run();

		expect(queuedResult.pendingInternalAutoReplyIssues).toEqual([
			expect.objectContaining({
				issueKey: 'CPF-KMP-CMP/repo-a#78',
				iid: 78,
				createdAt: '2026-06-17T09:12:00+08:00',
			}),
		]);
		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/internal-issue-auto-reply-state.json',
			expect.objectContaining({
				pendingIssues: [expect.objectContaining({issueKey: 'CPF-KMP-CMP/repo-a#78'})],
			}),
		);
	});

	it('still returns due internal auto-replies and notifications when the first-response backfill is rate-limited', async () => {
		const settings = makeSettings({
			generateDailyReports: false,
			internalIssueAutoReplyEnabled: true,
			internalIssueAutoReplyDelayHours: 0,
		});
		const internalIssue = makeIssue({
			title: '门禁测试',
			author: {
				avatar_url: '', id: 2, locked: false, name: 'liaoyiming', state: 'active', username: 'liaoyiming365', web_url: '',
			},
		});
		mockReadJson.mockImplementation(async (path: string) => {
			if (path === 'GitCode Issues/meta/issue-notification-state.json') {
				return {seenIssueKeys: []};
			}
			if (path === 'GitCode Issues/meta/internal-issue-auto-reply-state.json') {
				return {
					trackingVersion: 2,
					initialized: true,
					observedUnansweredIssueKeys: [],
					pendingIssues: [],
					deliveries: {},
				};
			}
			return null;
		});
		mockLoadRepoIssues.mockResolvedValueOnce([internalIssue]);
		// Simulate a GitCode 429 while backfilling the first-response comments.
		mockLoadIssueTimeline.mockRejectedValue(
			new Error('429 The number of times the user invokes this API is too large.'),
		);

		const result = await new SyncService(mockApp, settings).run();

		// The comment backfill failed, so the sync still reports degraded for visibility...
		expect(result.syncStatus).toBe('degraded');
		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/sync-state.json',
			expect.objectContaining({
				warningMessages: expect.arrayContaining([
					expect.stringContaining('Failed to load issue responses for 1 Issue(s)'),
				]),
			}),
		);
		// ...but a rate-limited backfill must NOT starve the safety nets: the due internal
		// auto-reply is still returned (posting re-verifies live) and notifications survive.
		expect(result.pendingInternalAutoReplyIssues).toEqual([
			expect.objectContaining({issueKey: 'CPF-KMP-CMP/repo-a#78'}),
		]);
		expect(result.newIssues).toEqual(expect.arrayContaining([
			expect.objectContaining({issueKey: 'CPF-KMP-CMP/repo-a#78'}),
		]));
		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/internal-issue-auto-reply-state.json',
			expect.objectContaining({initialized: true}),
		);
		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/issue-notification-state.json',
			expect.anything(),
		);
	});

	it('does not return notifications when their durable state cannot be written', async () => {
		const settings = makeSettings({generateDailyReports: false});
		mockReadJson.mockImplementation(async (path: string) => (
			path === 'GitCode Issues/meta/issue-notification-state.json'
				? {seenIssueKeys: []}
				: null
		));
		mockWriteJson.mockImplementation(async (path: string) => {
			if (path === 'GitCode Issues/meta/issue-notification-state.json') {
				throw new Error('notification state unavailable');
			}
		});
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue()]);

		const result = await new SyncService(mockApp, settings).run();

		expect(result).toEqual({
			syncStatus: 'degraded',
			ledgerWriteFailed: false,
			newIssues: [],
			pendingFeishuIssues: [],
			botAccountUsernames: DEFAULT_BOT_ACCOUNT_USERNAMES,
		});
		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/sync-state.json',
			expect.objectContaining({
				warningMessages: expect.arrayContaining([
					expect.stringContaining('Failed to persist issue notification state'),
				]),
			}),
		);
	});

	it('keeps the sync successful when the 工作表2 workbook write fails', async () => {
		const settings = makeSettings({repoList: ['repo-a'], generateDailyReports: false});
		const onProgress = jest.fn();
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue()]);
		mockReadIssueNotes.mockResolvedValue([makePersistedIssueNote()]);
		mockWriteBinary.mockRejectedValueOnce(new Error('XLSX write failed'));

		const result = await new SyncService(mockApp, settings, onProgress).run();

		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/sync-state.json',
			expect.objectContaining({
				syncStatus: 'success',
				warningMessages: expect.arrayContaining([
					expect.stringContaining('Failed to write ws2 issue ledger: XLSX write failed'),
				]),
			}),
		);
		expect(onProgress).toHaveBeenLastCalledWith({
			phase: 'complete',
			percent: 100,
			message: '同步完成，Excel 台账已刷新',
		});
		expect(result).toEqual({
			syncStatus: 'success',
			ledgerWriteFailed: false,
			newIssues: [],
			pendingFeishuIssues: [],
			botAccountUsernames: DEFAULT_BOT_ACCOUNT_USERNAMES,
		});
	});

	it('persists the first other-person response metadata without changing Issue write order', async () => {
		const settings = makeSettings({generateDailyReports: false});
		mockLoadRepoIssues.mockResolvedValueOnce([
			makeIssue({iid: 78}),
			makeIssue({
				iid: 79,
				state: 'closed',
				web_url: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/79',
				references: {short: '#79', relative: '#79', full: 'CPF-KMP-CMP/repo-a#79'},
			}),
		]);
		mockLoadIssueTimeline.mockResolvedValueOnce(makeIssueTimeline({
			firstResponseAt: '2026-06-17T10:30:00+08:00',
			lastResponseAt: '2026-06-17T10:30:00+08:00',
			readableCommentCount: 1,
		}));

		await new SyncService(mockApp, settings).run();

		expect(mockLoadIssueTimeline).toHaveBeenCalledWith('repo-a', 78, 'partner_a', expect.any(Function));
		expect(mockWriteIssueNotes).toHaveBeenCalledWith([
			expect.objectContaining({
				iid: 78,
				firstResponseAt: '2026-06-17T10:30:00+08:00',
				firstResponseCheckedAt: '2026-06-17T12:00:00.000Z',
			}),
			expect.objectContaining({iid: 79}),
		], expect.any(Function));
	});

	it('skips the comment re-check for an unanswered open Issue with no activity since a recent check', async () => {
		const settings = makeSettings({generateDailyReports: false});
		const existingNote = makePersistedIssueNote({
			state: 'opened',
			firstResponseAt: '',
			firstResponseCheckedAt: '2026-06-17T11:30:00.000Z', // 30 min before now, no new activity
			lastResponseCheckedAt: '2026-06-17T11:30:00.000Z',
			autoReplyCheckedAt: '2026-06-17T11:30:00.000Z',
		});
		mockReadIssueNotes.mockResolvedValue([existingNote]);
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue({state: 'opened', updated_at: '2026-06-17T10:05:00.000Z'})]);

		await new SyncService(mockApp, settings).run();

		expect(mockLoadIssueTimeline).not.toHaveBeenCalled();
	});

	it('re-checks an unanswered open Issue when it has new activity since the last check', async () => {
		const settings = makeSettings({generateDailyReports: false});
		const existingNote = makePersistedIssueNote({
			state: 'opened',
			firstResponseAt: '',
			firstResponseCheckedAt: '2026-06-17T11:00:00.000Z',
		});
		mockReadIssueNotes.mockResolvedValue([existingNote]);
		// updated_at 19:30+08:00 == 11:30Z, newer than the 11:00Z last check.
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue({state: 'opened', updated_at: '2026-06-17T19:30:00+08:00'})]);
		mockLoadIssueTimeline.mockResolvedValueOnce(makeIssueTimeline({readableCommentCount: 1}));

		await new SyncService(mockApp, settings).run();

		expect(mockLoadIssueTimeline).toHaveBeenCalledWith('repo-a', 78, 'partner_a', expect.any(Function));
	});

	it('re-checks an unanswered open Issue when the last check is older than a day even without activity', async () => {
		const settings = makeSettings({generateDailyReports: false});
		const existingNote = makePersistedIssueNote({
			state: 'opened',
			firstResponseAt: '',
			firstResponseCheckedAt: '2026-06-16T11:00:00.000Z', // 25h before now
		});
		mockReadIssueNotes.mockResolvedValue([existingNote]);
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue({state: 'opened', updated_at: '2026-06-16T10:00:00.000Z'})]);
		mockLoadIssueTimeline.mockResolvedValueOnce(makeIssueTimeline({readableCommentCount: 1}));

		await new SyncService(mockApp, settings).run();

		expect(mockLoadIssueTimeline).toHaveBeenCalledWith('repo-a', 78, 'partner_a', expect.any(Function));
	});

	it('backfills the last reply time for an open Issue that predates the overdue metric', async () => {
		const settings = makeSettings({generateDailyReports: false});
		const existingNote = makePersistedIssueNote({
			state: 'opened',
			firstResponseAt: '2026-06-17T10:30:00+08:00',
			firstResponseCheckedAt: '2026-06-17T11:00:00.000Z',
			lastResponseAt: '',
			lastResponseCheckedAt: '',
		});
		mockReadIssueNotes.mockResolvedValue([existingNote]);
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue({state: 'opened'})]);
		mockLoadIssueTimeline.mockResolvedValueOnce(makeIssueTimeline({
			firstResponseAt: '2026-06-17T10:30:00+08:00',
			lastResponseAt: '2026-06-17T11:20:00+08:00',
			readableCommentCount: 1,
		}));

		await new SyncService(mockApp, settings).run();

		expect(mockLoadIssueTimeline).toHaveBeenCalledWith('repo-a', 78, 'partner_a', expect.any(Function));
		expect(mockWriteIssueNotes).toHaveBeenCalledWith([
			expect.objectContaining({
				firstResponseAt: '2026-06-17T10:30:00+08:00',
				lastResponseAt: '2026-06-17T11:20:00+08:00',
				lastResponseCheckedAt: '2026-06-17T12:00:00.000Z',
			}),
		], expect.any(Function));
	});

	it('skips the overdue re-scan for an answered open Issue with no new activity', async () => {
		const settings = makeSettings({generateDailyReports: false});
		const existingNote = makePersistedIssueNote({
			state: 'opened',
			firstResponseAt: '2026-06-17T10:30:00+08:00',
			firstResponseCheckedAt: '2026-06-17T11:00:00.000Z',
			lastResponseAt: '2026-06-17T10:30:00+08:00',
			lastResponseCheckedAt: '2026-06-17T11:00:00.000Z',
			autoReplyCheckedAt: '2026-06-17T11:00:00.000Z',
		});
		mockReadIssueNotes.mockResolvedValue([existingNote]);
		// updated_at 10:05+08:00 == 02:05Z, older than the 11:00Z scan.
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue({state: 'opened'})]);

		await new SyncService(mockApp, settings).run();

		expect(mockLoadIssueTimeline).not.toHaveBeenCalled();
	});

	it('re-scans an answered open Issue when new activity bumps updated_at', async () => {
		const settings = makeSettings({generateDailyReports: false});
		const existingNote = makePersistedIssueNote({
			state: 'opened',
			firstResponseAt: '2026-06-17T10:30:00+08:00',
			firstResponseCheckedAt: '2026-06-17T11:00:00.000Z',
			lastResponseAt: '2026-06-17T10:30:00+08:00',
			lastResponseCheckedAt: '2026-06-17T11:00:00.000Z',
		});
		mockReadIssueNotes.mockResolvedValue([existingNote]);
		// updated_at 19:30+08:00 == 11:30Z, newer than the 11:00Z scan.
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue({state: 'opened', updated_at: '2026-06-17T19:30:00+08:00'})]);
		mockLoadIssueTimeline.mockResolvedValueOnce(makeIssueTimeline({
			firstResponseAt: '2026-06-17T10:30:00+08:00',
			lastResponseAt: '2026-06-17T19:25:00+08:00',
			readableCommentCount: 1,
		}));

		await new SyncService(mockApp, settings).run();

		expect(mockLoadIssueTimeline).toHaveBeenCalledWith('repo-a', 78, 'partner_a', expect.any(Function));
		expect(mockWriteIssueNotes).toHaveBeenCalledWith([
			expect.objectContaining({lastResponseAt: '2026-06-17T19:25:00+08:00'}),
		], expect.any(Function));
	});

	it('re-scans an open Issue when the overdue check is older than a week', async () => {
		const settings = makeSettings({generateDailyReports: false});
		const existingNote = makePersistedIssueNote({
			state: 'opened',
			firstResponseAt: '2026-06-10T10:30:00+08:00',
			firstResponseCheckedAt: '2026-06-09T11:00:00.000Z',
			lastResponseAt: '2026-06-10T10:30:00+08:00',
			lastResponseCheckedAt: '2026-06-09T11:00:00.000Z', // 8 days before now
		});
		mockReadIssueNotes.mockResolvedValue([existingNote]);
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue({state: 'opened', updated_at: '2026-06-09T10:00:00.000Z'})]);
		mockLoadIssueTimeline.mockResolvedValueOnce(makeIssueTimeline({
			firstResponseAt: '2026-06-10T10:30:00+08:00',
			lastResponseAt: '2026-06-10T10:30:00+08:00',
			readableCommentCount: 1,
		}));

		await new SyncService(mockApp, settings).run();

		expect(mockLoadIssueTimeline).toHaveBeenCalledWith('repo-a', 78, 'partner_a', expect.any(Function));
	});

	it('backfills the robot acknowledgement time for an open Issue that predates the column', async () => {
		const settings = makeSettings({generateDailyReports: false});
		const existingNote = makePersistedIssueNote({
			state: 'opened',
			firstResponseAt: '2026-06-17T10:30:00+08:00',
			firstResponseCheckedAt: '2026-06-17T11:00:00.000Z',
			lastResponseAt: '2026-06-17T10:30:00+08:00',
			lastResponseCheckedAt: '2026-06-17T11:00:00.000Z',
			firstAutoReplyAt: '',
			autoReplyCheckedAt: '',
		});
		mockReadIssueNotes.mockResolvedValue([existingNote]);
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue({state: 'opened'})]);
		mockLoadIssueTimeline.mockResolvedValueOnce(makeIssueTimeline({
			firstResponseAt: '2026-06-17T10:30:00+08:00',
			lastResponseAt: '2026-06-17T10:30:00+08:00',
			firstAutoReplyAt: '2026-06-17T09:20:00+08:00',
			readableCommentCount: 1,
		}));

		await new SyncService(mockApp, settings).run();

		// One extra scan for the backfill round, and it feeds all three metrics at once.
		expect(mockLoadIssueTimeline).toHaveBeenCalledWith('repo-a', 78, 'partner_a', expect.any(Function));
		expect(mockWriteIssueNotes).toHaveBeenCalledWith([
			expect.objectContaining({
				firstAutoReplyAt: '2026-06-17T09:20:00+08:00',
				autoReplyCheckedAt: '2026-06-17T12:00:00.000Z',
				lastResponseAt: '2026-06-17T10:30:00+08:00',
			}),
		], expect.any(Function));
	});

	it('records a scanned Issue the bot never acknowledged without re-queueing it forever', async () => {
		const settings = makeSettings({generateDailyReports: false});
		const existingNote = makePersistedIssueNote({
			state: 'opened',
			firstResponseCheckedAt: '2026-06-17T11:00:00.000Z',
			lastResponseCheckedAt: '2026-06-17T11:00:00.000Z',
			autoReplyCheckedAt: '',
		});
		mockReadIssueNotes.mockResolvedValue([existingNote]);
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue({state: 'opened'})]);
		mockLoadIssueTimeline.mockResolvedValueOnce(makeIssueTimeline({
			firstResponseAt: '',
			lastResponseAt: '',
			firstAutoReplyAt: '',
			readableCommentCount: 1,
		}));

		await new SyncService(mockApp, settings).run();

		// The gate is the checked timestamp, not the empty value: an Issue with no ack must not
		// come back as a candidate on every sync.
		expect(mockWriteIssueNotes).toHaveBeenCalledWith([
			expect.objectContaining({
				firstAutoReplyAt: '',
				autoReplyCheckedAt: '2026-06-17T12:00:00.000Z',
			}),
		], expect.any(Function));
	});

	it('re-scans the robot column when new activity bumps updated_at', async () => {
		const settings = makeSettings({generateDailyReports: false});
		const existingNote = makePersistedIssueNote({
			state: 'opened',
			firstResponseAt: '2026-06-17T10:30:00+08:00',
			firstResponseCheckedAt: '2026-06-17T11:00:00.000Z',
			lastResponseAt: '2026-06-17T10:30:00+08:00',
			lastResponseCheckedAt: '2026-06-17T11:00:00.000Z',
			firstAutoReplyAt: '',
			autoReplyCheckedAt: '2026-06-17T11:00:00.000Z',
		});
		mockReadIssueNotes.mockResolvedValue([existingNote]);
		// updated_at 19:30+08:00 == 11:30Z, newer than the 11:00Z scan: the bot just acked.
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue({state: 'opened', updated_at: '2026-06-17T19:30:00+08:00'})]);
		mockLoadIssueTimeline.mockResolvedValueOnce(makeIssueTimeline({
			firstResponseAt: '2026-06-17T10:30:00+08:00',
			lastResponseAt: '2026-06-17T10:30:00+08:00',
			firstAutoReplyAt: '2026-06-17T19:25:00+08:00',
			readableCommentCount: 1,
		}));

		await new SyncService(mockApp, settings).run();

		expect(mockWriteIssueNotes).toHaveBeenCalledWith([
			expect.objectContaining({firstAutoReplyAt: '2026-06-17T19:25:00+08:00'}),
		], expect.any(Function));
	});

	it('never scans a closed Issue for the robot acknowledgement time', async () => {
		const settings = makeSettings({generateDailyReports: false});
		const existingNote = makePersistedIssueNote({
			state: 'closed',
			firstResponseAt: '2026-06-17T10:30:00+08:00',
			firstResponseCheckedAt: '2026-06-17T11:00:00.000Z',
			lastResponseCheckedAt: '2026-06-17T11:00:00.000Z',
			autoReplyCheckedAt: '',
		});
		mockReadIssueNotes.mockResolvedValue([existingNote]);
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue({state: 'closed'})]);

		await new SyncService(mockApp, settings).run();

		expect(mockLoadIssueTimeline).not.toHaveBeenCalled();
	});

	it('scans the timeline of a first-seen historical closed Issue (full scope)', async () => {
		const settings = makeSettings({generateDailyReports: false});
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue({state: 'closed'})]);

		await new SyncService(mockApp, settings).run();

		// The ledger now carries every Issue, so a closed Issue's reply columns have to be filled
		// too — the legacy first-response gates still skip it, the timeline gate does not.
		expect(mockLoadIssueTimeline).toHaveBeenCalledWith('repo-a', 78, 'partner_a', expect.any(Function));
	});

	it('checks a tracked Issue once more when it transitions from open to closed', async () => {
		const settings = makeSettings({generateDailyReports: false});
		const existingNote = makePersistedIssueNote({
			state: 'opened',
			firstResponseAt: '2026-06-17T10:30:00+08:00',
			firstResponseCheckedAt: '2026-06-17T11:00:00.000Z',
		});
		mockReadJson.mockImplementation(async (path: string) => (
			path === 'GitCode Issues/meta/issue-ledger-state.json'
				? {
					nextSerial: 2,
					serialByIssueKey: {'CPF-KMP-CMP/repo-a#78': 1},
					issueStateByIssueKey: {'CPF-KMP-CMP/repo-a#78': 'opened'},
				}
				: null
		));
		mockReadIssueNotes.mockResolvedValue([existingNote]);
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue({state: 'closed'})]);
		mockLoadIssueTimeline.mockResolvedValueOnce(makeIssueTimeline({
			firstResponseAt: '2026-06-17T10:30:00+08:00',
			lastResponseAt: '2026-06-17T10:30:00+08:00',
			readableCommentCount: 1,
		}));

		await new SyncService(mockApp, settings).run();

		expect(mockLoadIssueTimeline).toHaveBeenCalledWith('repo-a', 78, 'partner_a', expect.any(Function));
		expect(mockWriteIssueNotes).toHaveBeenCalledWith([
			expect.objectContaining({
				state: 'closed',
				firstResponseAt: '2026-06-17T10:30:00+08:00',
				firstResponseCheckedAt: '2026-06-17T12:00:00.000Z',
			}),
		], expect.any(Function));
	});

	it('writes the scanned comment timeline into the note', async () => {
		const settings = makeSettings({generateDailyReports: false});
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue({state: 'opened'})]);
		mockLoadIssueTimeline.mockResolvedValueOnce(makeIssueTimeline({
			firstResponseAt: '2026-06-17T09:40:00+08:00',
			lastResponseAt: '2026-06-17T11:10:00+08:00',
			firstAutoReplyAt: '2026-06-17T09:20:00+08:00',
			firstResponderUsername: 'dev_a',
			firstResponderName: '开发甲',
			cpfFirstReplyAt: '2026-06-17T09:40:00+08:00',
			partnerNextReplyAt: '2026-06-17T10:15:00+08:00',
			lastPartnerReplyAt: '2026-06-17T11:10:00+08:00',
			lastMemberReplyAt: '2026-06-17T10:00:00+08:00',
			partnerStayMs: 2100000,
			readableCommentCount: 4,
		}));

		await new SyncService(mockApp, settings).run();

		expect(mockWriteIssueNotes).toHaveBeenCalledWith([
			expect.objectContaining({
				iid: 78,
				firstResponseAt: '2026-06-17T09:40:00+08:00',
				firstAutoReplyAt: '2026-06-17T09:20:00+08:00',
				timelineCheckedAt: '2026-06-17T12:00:00.000Z',
				firstResponderUsername: 'dev_a',
				firstResponderName: '开发甲',
				cpfFirstReplyAt: '2026-06-17T09:40:00+08:00',
				partnerNextReplyAt: '2026-06-17T10:15:00+08:00',
				lastPartnerReplyAt: '2026-06-17T11:10:00+08:00',
				lastMemberReplyAt: '2026-06-17T10:00:00+08:00',
				partnerStayMs: 2100000,
			}),
		], expect.any(Function));
	});

	it('keeps the recorded timeline columns when the scan reads no comment at all', async () => {
		const settings = makeSettings({generateDailyReports: false});
		const existingNote = makePersistedIssueNote({
			state: 'opened',
			firstResponderUsername: 'dev_a',
			firstResponderName: '开发甲',
			cpfFirstReplyAt: '2026-06-17T09:40:00+08:00',
			partnerNextReplyAt: '2026-06-17T10:15:00+08:00',
			lastPartnerReplyAt: '2026-06-17T11:10:00+08:00',
			lastMemberReplyAt: '2026-06-17T10:00:00+08:00',
			partnerStayMs: 2100000,
		});
		mockReadIssueNotes.mockResolvedValue([existingNote]);
		// updated_at 19:30+08:00 == 11:30Z re-opens every scan gate, but the read comes back empty.
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue({state: 'opened', updated_at: '2026-06-17T19:30:00+08:00'})]);
		mockLoadIssueTimeline.mockResolvedValueOnce(makeIssueTimeline({readableCommentCount: 0}));

		await new SyncService(mockApp, settings).run();

		expect(mockLoadIssueTimeline).toHaveBeenCalledWith('repo-a', 78, 'partner_a', expect.any(Function));
		expect(mockWriteIssueNotes).toHaveBeenCalledWith([
			expect.objectContaining({
				// A partial or empty read must never wipe the recorded timeline...
				firstResponderUsername: 'dev_a',
				firstResponderName: '开发甲',
				cpfFirstReplyAt: '2026-06-17T09:40:00+08:00',
				partnerNextReplyAt: '2026-06-17T10:15:00+08:00',
				lastPartnerReplyAt: '2026-06-17T11:10:00+08:00',
				lastMemberReplyAt: '2026-06-17T10:00:00+08:00',
				partnerStayMs: 2100000,
				// ...while the check timestamp still advances, so the empty scan is not repeated.
				timelineCheckedAt: '2026-06-17T12:00:00.000Z',
			}),
		], expect.any(Function));
	});

	it('scans the timeline of a closed Issue the ledger already tracks', async () => {
		const settings = makeSettings({generateDailyReports: false});
		mockReadJson.mockImplementation(async (path: string) => (
			path === 'GitCode Issues/meta/issue-ledger-state.json'
				? {
					nextSerial: 2,
					serialByIssueKey: {'CPF-KMP-CMP/repo-a#78': 1},
					issueStateByIssueKey: {'CPF-KMP-CMP/repo-a#78': 'closed'},
				}
				: null
		));
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue({state: 'closed'})]);
		mockLoadIssueTimeline.mockResolvedValueOnce(makeIssueTimeline({
			firstResponseAt: '2026-06-17T09:40:00+08:00',
			lastResponseAt: '2026-06-17T11:10:00+08:00',
			firstResponderUsername: 'dev_a',
			firstResponderName: '开发甲',
			cpfFirstReplyAt: '2026-06-17T09:40:00+08:00',
			readableCommentCount: 2,
		}));

		await new SyncService(mockApp, settings).run();

		expect(mockLoadIssueTimeline).toHaveBeenCalledTimes(1);
		expect(mockLoadIssueTimeline).toHaveBeenCalledWith('repo-a', 78, 'partner_a', expect.any(Function));
		expect(mockWriteIssueNotes).toHaveBeenCalledWith([
			expect.objectContaining({
				state: 'closed',
				timelineCheckedAt: '2026-06-17T12:00:00.000Z',
				firstResponderUsername: 'dev_a',
				cpfFirstReplyAt: '2026-06-17T09:40:00+08:00',
			}),
		], expect.any(Function));
	});

	it('scans the timeline of a closed Issue that was never tracked in the ledger', async () => {
		const settings = makeSettings({generateDailyReports: false});
		mockReadJson.mockImplementation(async (path: string) => (
			path === 'GitCode Issues/meta/issue-ledger-state.json'
				? {
					nextSerial: 5,
					serialByIssueKey: {'CPF-KMP-CMP/repo-a#15': 1},
					issueStateByIssueKey: {'CPF-KMP-CMP/repo-a#15': 'closed'},
				}
				: null
		));
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue({state: 'closed'})]);

		await new SyncService(mockApp, settings).run();

		expect(mockLoadIssueTimeline).toHaveBeenCalledWith('repo-a', 78, 'partner_a', expect.any(Function));
	});

	/**
	 * 一个「什么都变了、什么都扫过了」的 issue：所有增量门槛同时关闭。增量模式下它不该被扫，
	 * 全量模式下它必须被扫 —— 这正是同步范围开关的意义。
	 */
	function makeSettledIssueNote(iid: number): NormalizedIssueNote {
		return makePersistedIssueNote({
			iid,
			state: 'opened',
			firstResponseAt: '2026-06-17T10:30:00+08:00',
			firstResponseCheckedAt: '2026-06-17T11:00:00.000Z',
			lastResponseAt: '2026-06-17T10:30:00+08:00',
			lastResponseCheckedAt: '2026-06-17T11:00:00.000Z',
			firstAutoReplyAt: '',
			autoReplyCheckedAt: '2026-06-17T11:00:00.000Z',
			timelineCheckedAt: '2026-06-17T11:00:00.000Z',
		});
	}

	it('skips every settled Issue under the incremental scope', async () => {
		const settings = makeSettings({generateDailyReports: false, syncScope: 'incremental'});
		mockReadIssueNotes.mockResolvedValue([
			makeSettledIssueNote(78),
			makeSettledIssueNote(79),
			makeSettledIssueNote(80),
		]);
		mockLoadRepoIssues.mockResolvedValueOnce([
			makeIssue({id: 78, iid: 78}),
			makeIssue({id: 79, iid: 79}),
			// A closed Issue steals no scan either: 超期 and 机器人回复 never apply to it.
			makeIssue({id: 80, iid: 80, state: 'closed'}),
		]);

		await new SyncService(mockApp, settings).run();

		// updated_at is older than every recorded check, so no gate opens.
		expect(mockLoadIssueTimeline).not.toHaveBeenCalled();
	});

	it('re-scans every Issue under the full scope, ignoring the change and staleness gates', async () => {
		const settings = makeSettings({generateDailyReports: false, syncScope: 'full'});
		const onProgress = jest.fn();
		mockReadIssueNotes.mockResolvedValue([
			makeSettledIssueNote(78),
			makeSettledIssueNote(79),
			makeSettledIssueNote(80),
		]);
		mockLoadRepoIssues.mockResolvedValueOnce([
			makeIssue({id: 78, iid: 78}),
			makeIssue({id: 79, iid: 79}),
			// 全量连「closed 不重扫」也放开：所有 issue 都重扫一遍。
			makeIssue({id: 80, iid: 80, state: 'closed'}),
		]);

		await new SyncService(mockApp, settings, onProgress).run();

		expect(mockLoadIssueTimeline).toHaveBeenCalledTimes(3);
		expect(mockLoadIssueTimeline).toHaveBeenCalledWith('repo-a', 78, 'partner_a', expect.any(Function));
		expect(mockLoadIssueTimeline).toHaveBeenCalledWith('repo-a', 79, 'partner_a', expect.any(Function));
		expect(mockLoadIssueTimeline).toHaveBeenCalledWith('repo-a', 80, 'partner_a', expect.any(Function));
		// 进度文案沿用既有格式，全量时总数就是全部 issue 数。
		const scanMessages = onProgress.mock.calls
			.map(([progress]) => progress.message)
			.filter((message): message is string => typeof message === 'string' && message.startsWith('正在补充回复时间'));
		expect(scanMessages[0]).toBe('正在补充回复时间（0/3 条）');
		expect(scanMessages[scanMessages.length - 1]).toBe('正在补充回复时间（3/3 条）');
		// 每条的 timelineCheckedAt 都被推进到本轮同步时间。
		expect(mockWriteIssueNotes).toHaveBeenCalledWith([
			expect.objectContaining({iid: 78, timelineCheckedAt: '2026-06-17T12:00:00.000Z'}),
			expect.objectContaining({iid: 79, timelineCheckedAt: '2026-06-17T12:00:00.000Z'}),
			expect.objectContaining({iid: 80, timelineCheckedAt: '2026-06-17T12:00:00.000Z'}),
		], expect.any(Function));
	});

	it('still applies the ledger start month under the full scope', async () => {
		// 全量只放开「有新动态 / 超 7 天 / 已扫过」这三个门槛；台账开始月份是台账口径，不放开。
		const settings = makeSettings({generateDailyReports: false, syncScope: 'full', issueLedgerStartMonth: '2026-07'});
		mockReadIssueNotes.mockResolvedValue([makeSettledIssueNote(78)]);
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue({state: 'opened'})]);

		await new SyncService(mockApp, settings).run();

		// The fixture Issue was created 2026-06-17, before the 2026-07 start month.
		expect(mockLoadIssueTimeline).not.toHaveBeenCalled();
	});

	it('indexes pull requests for a stale repo cache and links them onto the note', async () => {
		const settings = makeSettings({generateDailyReports: false});
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue({state: 'closed'})]);
		mockLoadRepoPulls.mockResolvedValueOnce([
			makePullRequest({number: 615, title: 'feat: 支持侧边栏容器 #78'}),
			makePullRequest({
				number: 614,
				title: 'chore: 无 Issue 引用',
				htmlUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/pull/614',
			}),
		]);
		mockLoadPullLinkedIssueKeys.mockResolvedValueOnce(['repo-a#78']);

		await new SyncService(mockApp, settings).run();

		expect(mockLoadRepoPulls).toHaveBeenCalledWith('repo-a');
		// Only the pull request that mentions an Issue is checked against the authoritative endpoint.
		expect(mockLoadPullLinkedIssueKeys).toHaveBeenCalledWith('repo-a', 615);
		expect(mockLoadPullLinkedIssueKeys).toHaveBeenCalledTimes(1);
		expect(writeJsonCallsFor('GitCode Issues/meta/pull-links.json')).toEqual([
			[
				'GitCode Issues/meta/pull-links.json',
				{
					repos: {
						'repo-a': {
							scannedAt: '2026-06-17T12:00:00.000Z',
							pulls: {
								'615': {
									updatedAt: '2026-06-17T09:00:00+08:00',
									pullUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/pull/615',
									issueKeys: ['repo-a#78'],
									verified: true,
									needsVerification: true,
									hintIssueKeys: ['repo-a#78'],
								},
								'614': {
									updatedAt: '2026-06-17T09:00:00+08:00',
									pullUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/pull/614',
									issueKeys: [],
									verified: true,
									needsVerification: false,
									hintIssueKeys: [],
								},
							},
						},
					},
				},
			],
		]);
		expect(mockWriteIssueNotes).toHaveBeenCalledWith([
			expect.objectContaining({
				iid: 78,
				relatedPulls: ['https://gitcode.com/CPF-KMP-CMP/repo-a/pull/615'],
				pullLinksCheckedAt: '2026-06-17T12:00:00.000Z',
			}),
		], expect.any(Function));
	});

	it('reuses a fresh repo pull cache without listing pull requests again', async () => {
		const settings = makeSettings({generateDailyReports: false});
		mockReadJson.mockImplementation(async (path: string) => (
			path === 'GitCode Issues/meta/pull-links.json'
				? {
					repos: {
						'repo-a': {
							scannedAt: '2026-06-17T11:00:00.000Z',
							pulls: {
								'615': {
									updatedAt: '2026-06-17T09:00:00+08:00',
									pullUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/pull/615',
									issueKeys: ['repo-a#78'],
									verified: true,
									needsVerification: true,
									hintIssueKeys: ['repo-a#78'],
								},
							},
						},
					},
				}
				: null
		));
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue({state: 'closed'})]);

		await new SyncService(mockApp, settings).run();

		expect(mockLoadRepoPulls).not.toHaveBeenCalled();
		expect(mockLoadPullLinkedIssueKeys).not.toHaveBeenCalled();
		expect(mockWriteIssueNotes).toHaveBeenCalledWith([
			expect.objectContaining({
				iid: 78,
				relatedPulls: ['https://gitcode.com/CPF-KMP-CMP/repo-a/pull/615'],
				pullLinksCheckedAt: '2026-06-17T11:00:00.000Z',
			}),
		], expect.any(Function));
	});

	it('spends the verification budget on pull requests that mention an external Issue first', async () => {
		const settings = makeSettings({generateDailyReports: false});
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue({state: 'closed'})]);
		// The only Issue the vault knows as external is repo-a#79; every other pull request hints at
		// an Issue that does not exist, so nothing else can be prioritised.
		mockReadIssueNotes.mockResolvedValue([
			makePersistedIssueNote({iid: 79, authorUsername: 'partner_a', authorName: 'Partner A', isInternalAuthor: false}),
		]);
		const pulls = Array.from({length: 300}, (_, index) => {
			const number = index + 1;
			return makePullRequest({
				number,
				htmlUrl: `https://gitcode.com/CPF-KMP-CMP/repo-a/pull/${number}`,
				title: number <= 2 ? `fix: 修复 #79` : `fix: 修复 #${1000 + number}`,
				updatedAt: `2026-06-17T09:00:00+08:00`,
			});
		});
		mockLoadRepoPulls.mockResolvedValueOnce(pulls);
		mockLoadPullLinkedIssueKeys.mockResolvedValue([]);

		await new SyncService(mockApp, settings).run();

		// The budget is 240 of 300 pending pull requests; without the priority the two oldest
		// (which mention the external Issue) would fall outside the newest-first window.
		expect(mockLoadPullLinkedIssueKeys).toHaveBeenCalledTimes(240);
		expect(mockLoadPullLinkedIssueKeys).toHaveBeenCalledWith('repo-a', 1);
		expect(mockLoadPullLinkedIssueKeys).toHaveBeenCalledWith('repo-a', 2);
	});

	it('only warns when a pull link lookup fails, leaving the link unverified', async () => {
		const settings = makeSettings({generateDailyReports: false});
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue({state: 'closed'})]);
		mockLoadRepoPulls.mockResolvedValueOnce([
			makePullRequest({number: 615, title: 'feat: 支持侧边栏容器 #78'}),
		]);
		mockLoadPullLinkedIssueKeys.mockRejectedValueOnce(new Error('429 too many requests'));

		const result = await new SyncService(mockApp, settings).run();

		expect(result.syncStatus).toBe('success');
		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/sync-state.json',
			expect.objectContaining({
				syncStatus: 'success',
				repositorySyncStatus: 'success',
				warningMessages: expect.arrayContaining([
					expect.stringContaining('Failed to resolve linked issues for repo-a !615'),
				]),
			}),
		);
		const writtenIndex = writeJsonCallsFor('GitCode Issues/meta/pull-links.json')[0][1] as {
			repos: Record<string, {pulls: Record<string, {verified: boolean; issueKeys: string[]}>}>;
		};
		expect(writtenIndex.repos['repo-a'].pulls['615']).toEqual(expect.objectContaining({
			verified: false,
			issueKeys: [],
		}));
		expect(mockWriteIssueNotes).toHaveBeenCalledWith([
			expect.objectContaining({
				iid: 78,
				relatedPulls: [],
				pullLinksCheckedAt: '2026-06-17T12:00:00.000Z',
			}),
		], expect.any(Function));
	});

	it('preserves response metadata and completes as degraded when a comment request fails', async () => {
		const settings = makeSettings({generateDailyReports: false});
		const existingNote = makePersistedIssueNote({
			state: 'opened',
			firstResponseAt: '2026-06-17T10:30:00+08:00',
			firstResponseCheckedAt: '2026-06-17T11:00:00.000Z',
		});
		mockReadJson.mockImplementation(async (path: string) => (
			path === 'GitCode Issues/meta/issue-ledger-state.json'
				? {
					nextSerial: 2,
					serialByIssueKey: {'CPF-KMP-CMP/repo-a#78': 1},
					issueStateByIssueKey: {'CPF-KMP-CMP/repo-a#78': 'opened'},
				}
				: null
		));
		mockReadIssueNotes.mockResolvedValue([existingNote]);
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue({state: 'closed'})]);
		mockLoadIssueTimeline.mockRejectedValueOnce(new Error('comments unavailable'));

		const result = await new SyncService(mockApp, settings).run();

		expect(mockWriteIssueNotes).toHaveBeenCalledWith([
			expect.objectContaining({
				firstResponseAt: '2026-06-17T10:30:00+08:00',
				firstResponseCheckedAt: '2026-06-17T11:00:00.000Z',
			}),
		], expect.any(Function));
		expect(result).toEqual({
			syncStatus: 'degraded',
			ledgerWriteFailed: false,
			newIssues: [],
			pendingFeishuIssues: [],
			botAccountUsernames: DEFAULT_BOT_ACCOUNT_USERNAMES,
		});
		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/sync-state.json',
			expect.objectContaining({
				warningMessages: expect.arrayContaining([
					expect.stringContaining('Failed to load issue responses for 1 Issue(s)'),
				]),
			}),
		);
	});

	it('keeps syncing remaining repos and marks outputs degraded when one repo fails', async () => {
		const settings = makeSettings({repoList: ['repo-a', 'repo-b']});
		mockResolveRepoNames.mockResolvedValueOnce(['repo-a', 'repo-b']);
		mockReadJson.mockResolvedValueOnce({
			syncStatus: 'success',
			failedRepos: [],
			lastSuccessfulSyncAt: '2026-06-16T12:00:00.000Z',
		});
		mockLoadRepoIssues
			.mockResolvedValueOnce([
				makeIssue({
					iid: 79,
					web_url: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/79',
					references: {
						short: '#79',
						relative: '#79',
						full: 'CPF-KMP-CMP/repo-a#79',
					},
				}),
			])
			.mockRejectedValueOnce(new Error('repo-b failed'));

		await new SyncService(mockApp, settings).run();

		expect(mockLoadRepoIssues).toHaveBeenNthCalledWith(1, 'repo-a');
		expect(mockLoadRepoIssues).toHaveBeenNthCalledWith(2, 'repo-b');
		expect(mockWriteIssueNotes).toHaveBeenCalledWith([
			expect.objectContaining({sourceRepo: 'repo-a'}),
		], expect.any(Function));
		expect(mockUpsertTextFile).toHaveBeenNthCalledWith(
			1,
			'GitCode Issues/reports/daily/2026-06-17.md',
			expect.stringContaining('syncStatus: degraded'),
		);
		expect(mockUpsertTextFile).toHaveBeenNthCalledWith(
			2,
			'GitCode Issues/reports/daily-brief/2026-06-17-brief.md',
			expect.any(String),
		);
		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/sync-state.json',
			expect.objectContaining({
				syncStatus: 'degraded',
				failedRepos: ['repo-b'],
				lastSuccessfulSyncAt: '2026-06-16T12:00:00.000Z',
				repositorySyncStatus: 'degraded',
			}),
		);
	});

	it('falls back to cached internal members when member sync fails and still syncs repos as degraded', async () => {
		const settings = makeSettings({repoList: ['repo-a']});
		mockResolveRepoNames.mockResolvedValueOnce(['repo-a']);
		mockLoadInternalMemberIndex.mockRejectedValueOnce(new Error('members failed'));
		mockReadJson.mockImplementation(async (path: string) => {
			if (path === 'GitCode Issues/meta/sync-state.json') {
				return null;
			}

			if (path === 'GitCode Issues/meta/internal-members.json') {
				return {
					usernames: {
						dev_a: {
							username: 'dev_a',
							source: 'org',
						},
					},
				};
			}

			return null;
		});
		mockLoadRepoIssues.mockResolvedValueOnce([
			makeIssue({
				author: {
					avatar_url: '',
					id: 2,
					locked: false,
					name: 'Dev A',
					state: 'active',
					username: 'dev_a',
					web_url: '',
				},
			}),
		]);

		await new SyncService(mockApp, settings).run();

		expect(mockReadJson).toHaveBeenNthCalledWith(1, 'GitCode Issues/meta/sync-state.json');
		expect(mockReadJson).toHaveBeenCalledWith('GitCode Issues/meta/internal-members.json');
		expect(mockLoadRepoIssues).toHaveBeenCalledWith('repo-a');
		expect(mockWriteIssueNotes).toHaveBeenCalledWith([
			expect.objectContaining({isInternalAuthor: true, internalMatchedBy: 'org'}),
		], expect.any(Function));
		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/sync-state.json',
			expect.objectContaining({
				syncStatus: 'degraded',
				failedRepos: [],
				memberSyncStatus: 'degraded',
			}),
		);
	});

	it('uses repo collaborator matches without degrading sync when collaborator loading succeeds', async () => {
		const settings = makeSettings({repoList: ['docs']});
		mockResolveRepoNames.mockResolvedValueOnce(['docs']);
		mockLoadInternalMemberIndex.mockResolvedValueOnce(
			makeInternalMemberLoadResult({
				index: {
					usernames: {
						openharmony_ci: {
							username: 'openharmony_ci',
							source: 'repo',
							repo: 'docs',
						},
					},
				},
				warningMessages: [],
			}),
		);
		mockLoadRepoIssues.mockResolvedValueOnce([
			makeGitCodeIssue({
				title: '[BUG] 内部成员提的缺陷',
				user: {
					id: 2,
					login: 'openharmony_ci',
					name: 'openharmony_ci',
					avatar_url: '',
					html_url: 'https://gitcode.com/openharmony_ci',
				},
			}),
		]);

		await new SyncService(mockApp, settings).run();

		expect(mockWriteJson).toHaveBeenNthCalledWith(
			1,
			'GitCode Issues/meta/internal-members.json',
			expect.objectContaining({
				usernames: expect.objectContaining({
					openharmony_ci: expect.objectContaining({
						source: 'repo',
						repo: 'docs',
					}),
				}),
			}),
		);
		expect(mockWriteIssueNotes).toHaveBeenCalledWith([
			expect.objectContaining<Partial<NormalizedIssueNote>>({
				authorUsername: 'openharmony_ci',
				isInternalAuthor: true,
				internalMatchedBy: 'repo',
			}),
		], expect.any(Function));
		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/sync-state.json',
			expect.objectContaining({
				syncStatus: 'success',
				memberSyncStatus: 'success',
				repositorySyncStatus: 'success',
				warningMessages: [],
			}),
		);
	});

	it('keeps stale notes from failed repos in degraded daily reports', async () => {
		const settings = makeSettings({repoList: ['repo-a', 'repo-b']});
		mockResolveRepoNames.mockResolvedValueOnce(['repo-a', 'repo-b']);
		mockLoadRepoIssues
			.mockResolvedValueOnce([
				makeIssue({
					iid: 79,
					title: '[BUG] 新问题',
					web_url: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/79',
					references: {
						short: '#79',
						relative: '#79',
						full: 'CPF-KMP-CMP/repo-a#79',
					},
				}),
			])
			.mockRejectedValueOnce(new Error('repo-b failed'));
		mockReadIssueNotes.mockResolvedValue([
			{
				id: 222,
				iid: 15,
				title: '[需求] 老需求',
				state: 'opened',
				createdAt: '2026-06-17T07:00:00+08:00',
				updatedAt: '2026-06-17T07:00:00+08:00',
				webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-b/issues/15',
				projectId: 1002,
				projectPath: 'CPF-KMP-CMP/repo-b',
				sourceScope: 'project',
				sourceRepo: 'repo-b',
				authorUsername: 'partner_b',
				authorName: 'Partner B',
				isInternalAuthor: false,
				internalMatchedBy: 'none',
				labels: [],
				issueTypeRaw: 'issue',
				requestKind: 'requirement',
				requestKindMatchedBy: 'title-prefix',
				referencesFull: 'CPF-KMP-CMP/repo-b#15',
			},
		]);
		mockReadJson.mockResolvedValueOnce({
			syncStatus: 'success',
			failedRepos: [],
			lastSuccessfulSyncAt: '2026-06-16T12:00:00.000Z',
		});

		await new SyncService(mockApp, settings).run();

		expect(mockReadIssueNotes).toHaveBeenCalledWith();
		expect(mockUpsertTextFile).toHaveBeenNthCalledWith(
			1,
			'GitCode Issues/reports/daily/2026-06-17.md',
			expect.stringContaining('- repo-b #15: [需求] 老需求'),
		);
	});

	it('uses persisted issue notes when generating the daily report', async () => {
		const settings = makeSettings({repoList: ['repo-a']});
		mockResolveRepoNames.mockResolvedValueOnce(['repo-a']);
		mockLoadRepoIssues.mockResolvedValueOnce([
			makeIssue({
				title: '[BUG] 当前同步结果',
			}),
		]);
		mockReadIssueNotes.mockResolvedValue([
			{
				id: 222,
				iid: 15,
				title: '[需求] 持久化日报条目',
				state: 'opened',
				createdAt: '2026-06-17T07:00:00+08:00',
				updatedAt: '2026-06-17T07:00:00+08:00',
				webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/15',
				projectId: 1001,
				projectPath: 'CPF-KMP-CMP/repo-a',
				sourceScope: 'project',
				sourceRepo: 'repo-a',
				authorUsername: 'partner_a',
				authorName: 'Partner A',
				isInternalAuthor: false,
				internalMatchedBy: 'none',
				labels: [],
				issueTypeRaw: 'issue',
				requestKind: 'requirement',
				requestKindMatchedBy: 'title-prefix',
				referencesFull: 'CPF-KMP-CMP/repo-a#15',
			},
		]);
		mockReadJson.mockResolvedValueOnce({
			syncStatus: 'success',
			failedRepos: [],
			lastSuccessfulSyncAt: '2026-06-16T12:00:00.000Z',
		});

		await new SyncService(mockApp, settings).run();

		expect(mockReadIssueNotes).toHaveBeenCalledWith();
		expect(mockUpsertTextFile).toHaveBeenNthCalledWith(
			1,
			'GitCode Issues/reports/daily/2026-06-17.md',
			expect.stringContaining('- repo-a #15: [需求] 持久化日报条目'),
		);
	});

	it('preserves manually corrected classifications when the source issue still remains unknown', async () => {
		const settings = makeSettings({repoList: ['repo-a']});
		mockResolveRepoNames.mockResolvedValueOnce(['repo-a']);
		mockLoadRepoIssues.mockResolvedValueOnce([
			makeIssue({
				iid: 81,
				title: '没有前缀的标题',
				web_url: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/81',
				references: {
					short: '#81',
					relative: '#81',
					full: 'CPF-KMP-CMP/repo-a#81',
				},
				labels: [],
			}),
		]);
		mockReadIssueNotes.mockResolvedValue([
			{
				id: 222,
				iid: 81,
				title: '没有前缀的标题',
				state: 'opened',
				createdAt: '2026-06-17T07:00:00+08:00',
				updatedAt: '2026-06-17T07:00:00+08:00',
				webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/81',
				projectId: 1001,
				projectPath: 'CPF-KMP-CMP/repo-a',
				sourceScope: 'project',
				sourceRepo: 'repo-a',
				authorUsername: 'partner_a',
				authorName: 'Partner A',
				isInternalAuthor: false,
				internalMatchedBy: 'none',
				labels: [],
				issueTypeRaw: 'issue',
				requestKind: 'requirement',
				requestKindMatchedBy: 'title-keyword',
				referencesFull: 'CPF-KMP-CMP/repo-a#81',
			},
		]);

		await new SyncService(mockApp, settings).run();

		expect(mockReadIssueNotes).toHaveBeenCalledWith();
		expect(mockWriteIssueNotes).toHaveBeenCalledWith([
			expect.objectContaining({
				iid: 81,
				requestKind: 'requirement',
				requestKindMatchedBy: 'title-keyword',
			}),
		], expect.any(Function));
		expect(mockUpsertTextFile).toHaveBeenCalledWith(
			'GitCode Issues/reports/daily-brief/2026-06-17-brief.md',
			expect.not.stringContaining('## Unknown Classification'),
		);
	});

	it('keeps the AI severity in the note instead of re-deriving it from the Issue body', async () => {
		const settings = makeSettings({repoList: ['repo-a']});
		mockResolveRepoNames.mockResolvedValueOnce(['repo-a']);
		// No 「### 严重程度」 section: the template value parses to '', which is exactly the case
		// the AI channel exists to fill.
		mockLoadRepoIssues.mockResolvedValueOnce([
			makeIssue({description: '### 问题描述\n登录按钮点击无响应。'}),
		]);
		mockReadIssueNotes.mockResolvedValue([
			makePersistedIssueNote({severity: '', aiSeverity: '一般'}),
		]);

		await new SyncService(mockApp, settings).run();

		// severity comes from the body every round; the AI value must survive that overwrite,
		// otherwise it would be erased here before the ledger ever read it.
		expect(mockWriteIssueNotes).toHaveBeenCalledWith([
			expect.objectContaining({iid: 78, severity: '', aiSeverity: '一般'}),
		], expect.any(Function));
	});

	it('records a template severity and still carries the AI severity beside it', async () => {
		const settings = makeSettings({repoList: ['repo-a']});
		mockResolveRepoNames.mockResolvedValueOnce(['repo-a']);
		mockLoadRepoIssues.mockResolvedValueOnce([
			makeIssue({description: '### 严重程度\n\n严重\n'}),
		]);
		mockReadIssueNotes.mockResolvedValue([
			makePersistedIssueNote({severity: '', aiSeverity: '提示'}),
		]);

		await new SyncService(mockApp, settings).run();

		// Both are kept: the ledger prefers the template value, and the AI value stays available
		// without the sync having to guess which one the template meant.
		expect(mockWriteIssueNotes).toHaveBeenCalledWith([
			expect.objectContaining({iid: 78, severity: '严重', aiSeverity: '提示'}),
		], expect.any(Function));
	});

	it('keeps the AI 分类 in the note instead of letting the rules recompute it', async () => {
		const settings = makeSettings({repoList: ['repo-a']});
		mockResolveRepoNames.mockResolvedValueOnce(['repo-a']);
		// The title matches no rule, so this round's rules say "unknown" — exactly the case the
		// AI 分类 channel exists to answer.
		mockLoadRepoIssues.mockResolvedValueOnce([
			makeIssue({title: '登录按钮点击无响应'}),
		]);
		mockReadIssueNotes.mockResolvedValue([
			makePersistedIssueNote({requestKind: 'unknown', requestKindMatchedBy: 'none', aiCategory: 'bug'}),
		]);

		await new SyncService(mockApp, settings).run();

		// requestKind comes from the rules every round; the AI 分类 must survive that overwrite,
		// otherwise it would be erased here before the ledger ever read it.
		expect(mockWriteIssueNotes).toHaveBeenCalledWith([
			expect.objectContaining({iid: 78, aiCategory: 'bug'}),
		], expect.any(Function));
	});

	it('writes an empty AI 分类 for a note that never carried one', async () => {
		const settings = makeSettings({repoList: ['repo-a']});
		mockResolveRepoNames.mockResolvedValueOnce(['repo-a']);
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue({title: '[BUG] 登录失败'})]);
		mockReadIssueNotes.mockResolvedValue([makePersistedIssueNote({requestKind: 'bug'})]);

		await new SyncService(mockApp, settings).run();

		// No AI value means the ledger keeps using the rule-derived 分类, so the note states that
		// emptiness explicitly instead of omitting the key on some notes and not others.
		expect(mockWriteIssueNotes).toHaveBeenCalledWith([
			expect.objectContaining({iid: 78, requestKind: 'bug', aiCategory: ''}),
		], expect.any(Function));
	});

	it('backfills missing daily reports after the last successful sync date', async () => {
		jest.setSystemTime(new Date('2026-06-22T12:00:00.000Z'));
		const settings = makeSettings({repoList: ['docs']});
		mockResolveRepoNames.mockResolvedValueOnce(['docs']);
		mockReadJson.mockResolvedValueOnce({
			syncStatus: 'success',
			failedRepos: [],
			lastSuccessfulSyncAt: '2026-06-18T12:00:00.000Z',
		});
		mockLoadRepoIssues.mockResolvedValueOnce([]);
		mockReadIssueNotes.mockResolvedValue([
			{
				id: 4102400,
				iid: 80,
				title: 'androidx.room3适配了但是没发布room-compiler',
				state: 'open',
				createdAt: '2026-06-19T09:30:00+08:00',
				updatedAt: '2026-06-19T09:30:00+08:00',
				webUrl: 'https://gitcode.com/CPF-KMP-CMP/docs/issues/80',
				projectId: 9384224,
				projectPath: 'CPF-KMP-CMP/docs',
				sourceScope: 'project',
				sourceRepo: 'docs',
				authorUsername: 'partner_a',
				authorName: 'Partner A',
				isInternalAuthor: false,
				internalMatchedBy: 'none',
				labels: [],
				issueTypeRaw: 'issue',
				requestKind: 'unknown',
				requestKindMatchedBy: 'none',
				referencesFull: 'CPF-KMP-CMP/docs#80',
			},
		]);

		await new SyncService(mockApp, settings).run();

		expect(mockUpsertTextFile).toHaveBeenCalledTimes(9);
		expect(mockUpsertTextFile).toHaveBeenNthCalledWith(
			1,
			'GitCode Issues/reports/daily/2026-06-19.md',
			expect.stringContaining('- docs #80: androidx.room3适配了但是没发布room-compiler'),
		);
		expect(mockUpsertTextFile).toHaveBeenNthCalledWith(
			2,
			'GitCode Issues/reports/daily-brief/2026-06-19-brief.md',
			expect.stringContaining('# Issue Daily Brief - 2026-06-19'),
		);
		expect(mockUpsertTextFile).toHaveBeenNthCalledWith(
			3,
			'GitCode Issues/reports/daily/2026-06-20.md',
			expect.stringContaining('newIssueCount: 0'),
		);
		expect(mockUpsertTextFile).toHaveBeenNthCalledWith(
			4,
			'GitCode Issues/reports/daily-brief/2026-06-20-brief.md',
			expect.stringContaining('# Issue Daily Brief - 2026-06-20'),
		);
		expect(mockUpsertTextFile).toHaveBeenNthCalledWith(
			5,
			'GitCode Issues/reports/daily/2026-06-21.md',
			expect.stringContaining('newRequirementCount: 0'),
		);
		expect(mockUpsertTextFile).toHaveBeenNthCalledWith(
			6,
			'GitCode Issues/reports/daily-brief/2026-06-21-brief.md',
			expect.stringContaining('# Issue Daily Brief - 2026-06-21'),
		);
		expect(mockUpsertTextFile).toHaveBeenNthCalledWith(
			7,
			'GitCode Issues/reports/daily/2026-06-22.md',
			expect.stringContaining('unknownClassifications: 0'),
		);
		expect(mockUpsertTextFile).toHaveBeenNthCalledWith(
			8,
			'GitCode Issues/reports/daily-brief/2026-06-22-brief.md',
			expect.stringContaining('# Issue Daily Brief - 2026-06-22'),
		);
		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/sync-state.json',
			expect.objectContaining({
				syncStatus: 'success',
				lastSuccessfulSyncAt: '2026-06-22T12:00:00.000Z',
			}),
		);
	});

	it('repairs recent missing report dates even after sync-state already advanced', async () => {
		jest.setSystemTime(new Date('2026-06-22T12:00:00.000Z'));
		const settings = makeSettings({repoList: ['docs']});
		mockResolveRepoNames.mockResolvedValueOnce(['docs']);
		mockReadJson.mockResolvedValueOnce({
			syncStatus: 'success',
			failedRepos: [],
			lastSuccessfulSyncAt: '2026-06-22T03:25:09.683Z',
		});
		mockLoadRepoIssues.mockResolvedValueOnce([]);
		mockReadIssueNotes.mockResolvedValue([
			{
				id: 4102400,
				iid: 80,
				title: 'androidx.room3适配了但是没发布room-compiler',
				state: 'open',
				createdAt: '2026-06-19T13:29:29+08:00',
				updatedAt: '2026-06-19T13:29:29+08:00',
				webUrl: 'https://gitcode.com/CPF-KMP-CMP/docs/issues/80',
				projectId: 9384224,
				projectPath: 'CPF-KMP-CMP/docs',
				sourceScope: 'project',
				sourceRepo: 'docs',
				authorUsername: 'partner_a',
				authorName: 'Partner A',
				isInternalAuthor: false,
				internalMatchedBy: 'none',
				labels: [],
				issueTypeRaw: 'issue',
				requestKind: 'unknown',
				requestKindMatchedBy: 'none',
				referencesFull: 'CPF-KMP-CMP/docs#80',
			},
		]);
		mockListMarkdownFileBasenames
			.mockResolvedValueOnce(['2026-06-17', '2026-06-18', '2026-06-22'])
			.mockResolvedValueOnce(['2026-06-17', '2026-06-18', '2026-06-22']);

		await new SyncService(mockApp, settings).run();

		expect(mockListMarkdownFileBasenames).toHaveBeenNthCalledWith(1, 'GitCode Issues/reports/daily');
		expect(mockListMarkdownFileBasenames).toHaveBeenNthCalledWith(2, 'GitCode Issues/reports/daily-brief');
		expect(mockUpsertTextFile).toHaveBeenNthCalledWith(
			1,
			'GitCode Issues/reports/daily/2026-06-19.md',
			expect.stringContaining('- docs #80: androidx.room3适配了但是没发布room-compiler'),
		);
		expect(mockUpsertTextFile).toHaveBeenNthCalledWith(
			2,
			'GitCode Issues/reports/daily-brief/2026-06-19-brief.md',
			expect.stringContaining('# Issue Daily Brief - 2026-06-19'),
		);
		expect(mockUpsertTextFile).toHaveBeenNthCalledWith(
			3,
			'GitCode Issues/reports/daily/2026-06-20.md',
			expect.stringContaining('newIssueCount: 0'),
		);
		expect(mockUpsertTextFile).toHaveBeenNthCalledWith(
			4,
			'GitCode Issues/reports/daily-brief/2026-06-20-brief.md',
			expect.stringContaining('# Issue Daily Brief - 2026-06-20'),
		);
		expect(mockUpsertTextFile).toHaveBeenNthCalledWith(
			5,
			'GitCode Issues/reports/daily/2026-06-21.md',
			expect.stringContaining('newRequirementCount: 0'),
		);
		expect(mockUpsertTextFile).toHaveBeenNthCalledWith(
			6,
			'GitCode Issues/reports/daily-brief/2026-06-21-brief.md',
			expect.stringContaining('# Issue Daily Brief - 2026-06-21'),
		);
		expect(mockUpsertTextFile).toHaveBeenNthCalledWith(
			7,
			'GitCode Issues/reports/daily/2026-06-22.md',
			expect.stringContaining('unknownClassifications: 0'),
		);
		expect(mockUpsertTextFile).toHaveBeenNthCalledWith(
			8,
			'GitCode Issues/reports/daily-brief/2026-06-22-brief.md',
			expect.stringContaining('# Issue Daily Brief - 2026-06-22'),
		);
		expect(mockUpsertTextFile).toHaveBeenCalledTimes(9);
		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/sync-state.json',
			expect.objectContaining({
				syncStatus: 'success',
				lastSuccessfulSyncAt: '2026-06-22T12:00:00.000Z',
			}),
		);
	});

	it('continues syncing repos and marks member sync degraded when collaborator loading returns warnings', async () => {
		const settings = makeSettings({repoList: ['repo-a', 'repo-b']});
		mockResolveRepoNames.mockResolvedValueOnce(['repo-a', 'repo-b']);
		mockLoadInternalMemberIndex.mockResolvedValueOnce(
			makeInternalMemberLoadResult({
				index: {
					usernames: {
						dev_b: {
							username: 'dev_b',
							source: 'repo',
							repo: 'repo-b',
						},
					},
				},
				warningMessages: [
					'Failed to sync repo collaborators for repo-a: 403 Forbidden - Unauthorized access',
				],
			}),
		);
		mockLoadRepoIssues
			.mockResolvedValueOnce([
				makeIssue({
					iid: 79,
					web_url: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/79',
					references: {
						short: '#79',
						relative: '#79',
						full: 'CPF-KMP-CMP/repo-a#79',
					},
				}),
			])
			.mockResolvedValueOnce([
				makeIssue({
					iid: 80,
					web_url: 'https://gitcode.com/CPF-KMP-CMP/repo-b/issues/80',
					references: {
						short: '#80',
						relative: '#80',
						full: 'CPF-KMP-CMP/repo-b#80',
					},
					author: {
						avatar_url: '',
						id: 2,
						locked: false,
						name: 'Dev B',
						state: 'active',
						username: 'dev_b',
						web_url: '',
					},
				}),
			]);

		await new SyncService(mockApp, settings).run();

		expect(mockLoadInternalMemberIndex).toHaveBeenCalledWith(['repo-a', 'repo-b'], null);
		expect(mockLoadRepoIssues).toHaveBeenNthCalledWith(1, 'repo-a');
		expect(mockLoadRepoIssues).toHaveBeenNthCalledWith(2, 'repo-b');
		expect(mockWriteIssueNotes).toHaveBeenCalledWith(
			expect.arrayContaining([
				expect.objectContaining({sourceRepo: 'repo-a'}),
				expect.objectContaining({sourceRepo: 'repo-b', isInternalAuthor: true, internalMatchedBy: 'repo'}),
			]),
			expect.any(Function),
		);
		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/sync-state.json',
			expect.objectContaining({
				syncStatus: 'degraded',
				memberSyncStatus: 'degraded',
				repositorySyncStatus: 'success',
				warningMessages: expect.arrayContaining([
					'Failed to sync repo collaborators for repo-a: 403 Forbidden - Unauthorized access',
				]),
			}),
		);
	});

	it('passes the cached internal member index into the incremental member sync and persists sync progress', async () => {
		const settings = makeSettings({repoList: ['repo-a', 'repo-b']});
		const cachedIndex: InternalMemberIndex = {
			usernames: {
				dev_a: {username: 'dev_a', source: 'repo', repo: 'repo-a'},
			},
			repoMembers: {
				'repo-a': ['dev_a'],
			},
			repoSyncState: {
				'repo-a': {status: 'success', lastSuccessAt: '2026-06-17T12:00:00.000Z'},
			},
		};
		mockResolveRepoNames.mockResolvedValueOnce(['repo-a', 'repo-b']);
		mockReadJson.mockImplementation(async (path: string) => {
			if (path === 'GitCode Issues/meta/sync-state.json') {
				return null;
			}

			if (path === 'GitCode Issues/meta/internal-members.json') {
				return cachedIndex;
			}

			return null;
		});
		mockLoadInternalMemberIndex.mockResolvedValueOnce(
			makeInternalMemberLoadResult({
				index: {
					...cachedIndex,
					usernames: {
						dev_a: {username: 'dev_a', source: 'repo', repo: 'repo-a'},
						dev_b: {username: 'dev_b', source: 'repo', repo: 'repo-b'},
					},
					repoMembers: {
						'repo-a': ['dev_a'],
						'repo-b': ['dev_b'],
					},
					repoSyncState: {
						'repo-a': {status: 'success', lastSuccessAt: '2026-06-17T12:00:00.000Z'},
						'repo-b': {status: 'success', lastSuccessAt: '2026-06-17T12:05:00.000Z'},
					},
					syncProgress: {
						totalRepos: 2,
						cachedRepoCount: 2,
						successRepoCount: 2,
						forbiddenRepoCount: 0,
						rateLimitedRepoCount: 0,
						errorRepoCount: 0,
						pendingRepoCount: 0,
						attemptedReposThisRun: ['repo-b'],
					},
				},
			}),
		);
		mockLoadRepoIssues.mockResolvedValue([makeIssue()]);

		await new SyncService(mockApp, settings).run();

		expect(mockReadJson).toHaveBeenCalledWith('GitCode Issues/meta/internal-members.json');
		expect(mockLoadInternalMemberIndex).toHaveBeenCalledWith(['repo-a', 'repo-b'], cachedIndex);
		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/sync-state.json',
			expect.objectContaining({
				memberSyncProgress: {
					totalRepos: 2,
					cachedRepoCount: 2,
					successRepoCount: 2,
					forbiddenRepoCount: 0,
					rateLimitedRepoCount: 0,
					errorRepoCount: 0,
					pendingRepoCount: 0,
					attemptedReposThisRun: ['repo-b'],
				},
			}),
		);
	});

	it('preserves the previous lastSuccessfulSyncAt value on degraded syncs', async () => {
		const settings = makeSettings({repoList: ['repo-a', 'repo-b']});
		mockResolveRepoNames.mockResolvedValueOnce(['repo-a', 'repo-b']);
		mockLoadRepoIssues
			.mockResolvedValueOnce([makeIssue()])
			.mockRejectedValueOnce(new Error('repo-b failed'));
		mockReadJson.mockResolvedValueOnce({
			syncStatus: 'success',
			failedRepos: [],
			lastSuccessfulSyncAt: '2026-06-16T12:00:00.000Z',
		});

		await new SyncService(mockApp, settings).run();

		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/sync-state.json',
			expect.objectContaining({
				syncStatus: 'degraded',
				lastSuccessfulSyncAt: '2026-06-16T12:00:00.000Z',
			}),
		);
	});

	it('purges issue notes before rewriting when purgeIssues is enabled', async () => {
		const settings = makeSettings({repoList: ['repo-a'], purgeIssues: true});
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue()]);

		await new SyncService(mockApp, settings).run();

		expect(mockPurgeIssueNotes).toHaveBeenCalled();
	});

	it('marks sync degraded when purging issue notes fails', async () => {
		const settings = makeSettings({repoList: ['repo-a'], purgeIssues: true});
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue()]);
		mockPurgeIssueNotes.mockRejectedValueOnce(new Error('purge failed'));
		mockReadJson.mockResolvedValueOnce({
			syncStatus: 'success',
			failedRepos: [],
			lastSuccessfulSyncAt: '2026-06-16T12:00:00.000Z',
		});

		await new SyncService(mockApp, settings).run();

		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/sync-state.json',
			expect.objectContaining({
				syncStatus: 'degraded',
				repositorySyncStatus: 'degraded',
				lastSuccessfulSyncAt: '2026-06-16T12:00:00.000Z',
				warningMessages: expect.arrayContaining([
					expect.stringContaining('Failed to purge issue notes: purge failed'),
				]),
			}),
		);
	});

	it('falls back to the issue URL when references is only a short string', async () => {
		const settings = makeSettings({repoList: ['repo-a']});
		mockLoadRepoIssues.mockResolvedValueOnce([
			makeIssue({
				references: '#78',
			}),
		]);

		await new SyncService(mockApp, settings).run();

		expect(mockWriteIssueNotes).toHaveBeenCalledWith([
			expect.objectContaining({
				projectPath: 'CPF-KMP-CMP/repo-a',
				referencesFull: 'CPF-KMP-CMP/repo-a#78',
			}),
		], expect.any(Function));
	});

	it('still writes degraded sync-state when report generation fails after issue sync', async () => {
		const settings = makeSettings({repoList: ['repo-a']});
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue()]);
		mockReadJson.mockResolvedValueOnce({
			syncStatus: 'success',
			failedRepos: [],
			lastSuccessfulSyncAt: '2026-06-16T12:00:00.000Z',
		});
		mockUpsertTextFile
			.mockResolvedValueOnce(undefined)
			.mockRejectedValueOnce(new Error('report write failed'));

		await new SyncService(mockApp, settings).run();

		expect(mockWriteIssueNotes).toHaveBeenCalled();
		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/sync-state.json',
			expect.objectContaining({
				syncStatus: 'degraded',
				lastSuccessfulSyncAt: '2026-06-16T12:00:00.000Z',
			}),
		);
	});

	it('marks sync degraded and still writes reports/state when some issue notes fail to persist', async () => {
		const settings = makeSettings({repoList: ['repo-a']});
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue()]);
		mockWriteIssueNotes.mockResolvedValueOnce([
			{
				path: 'GitCode Issues/issues/CPF-KMP-CMP__repo-a__78.md',
				message: 'disk full',
			},
		]);
		mockReadIssueNotes.mockResolvedValue([
			{
				id: 123456,
				iid: 78,
				title: '[BUG] 登录失败',
				state: 'opened',
				createdAt: '2026-06-17T09:12:00+08:00',
				updatedAt: '2026-06-17T10:05:00+08:00',
				webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/78',
				projectId: 1001,
				projectPath: 'CPF-KMP-CMP/repo-a',
				sourceScope: 'project',
				sourceRepo: 'repo-a',
				authorUsername: 'partner_a',
				authorName: 'Partner A',
				isInternalAuthor: false,
				internalMatchedBy: 'none',
				labels: ['P1'],
				issueTypeRaw: 'issue',
				requestKind: 'bug',
				requestKindMatchedBy: 'title-prefix',
				referencesFull: 'CPF-KMP-CMP/repo-a#78',
			},
		]);
		mockReadJson.mockResolvedValueOnce({
			syncStatus: 'success',
			failedRepos: [],
			lastSuccessfulSyncAt: '2026-06-16T12:00:00.000Z',
		});

		await new SyncService(mockApp, settings).run();

		expect(mockUpsertTextFile).toHaveBeenNthCalledWith(
			1,
			'GitCode Issues/reports/daily/2026-06-17.md',
			expect.stringContaining('- repo-a #78: [BUG] 登录失败'),
		);
		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/sync-state.json',
			expect.objectContaining({
				syncStatus: 'degraded',
				repositorySyncStatus: 'degraded',
				lastSuccessfulSyncAt: '2026-06-16T12:00:00.000Z',
				warningMessages: expect.arrayContaining([
					expect.stringContaining('Failed to persist issue notes'),
				]),
			}),
		);
	});

	it('falls back to org and repo when references only contain a short repo fragment', async () => {
		const settings = makeSettings({repoList: ['repo-a']});
		mockLoadRepoIssues.mockResolvedValueOnce([
			makeIssue({
				references: 'repo-a#78',
			}),
		]);

		await new SyncService(mockApp, settings).run();

		expect(mockWriteIssueNotes).toHaveBeenCalledWith([
			expect.objectContaining({
				projectPath: 'CPF-KMP-CMP/repo-a',
				referencesFull: 'CPF-KMP-CMP/repo-a#78',
			}),
		], expect.any(Function));
	});

	it('normalizes GitCode repo issues that use number html_url user and repository fields', async () => {
		const settings = makeSettings({
			repoList: ['docs'],
			classificationRules: {
				titlePrefixes: {
					'[需求]': 'requirement',
				},
				labels: {},
			},
		});
		mockResolveRepoNames.mockResolvedValueOnce(['docs']);
		mockLoadRepoIssues.mockResolvedValueOnce([
			makeGitCodeIssue(),
		]);
		mockReadIssueNotes.mockResolvedValue([
			{
				id: 4102300,
				iid: 76,
				title: '[需求] 添加侧边栏容器用户手册',
				state: 'open',
				createdAt: '2026-06-17T19:07:15+08:00',
				updatedAt: '2026-06-17T19:07:15+08:00',
				webUrl: 'https://gitcode.com/CPF-KMP-CMP/docs/issues/76',
				projectId: 9384224,
				projectPath: 'CPF-KMP-CMP/docs',
				sourceScope: 'project',
				sourceRepo: 'docs',
				authorUsername: 'bearboyxp',
				authorName: 'hid72949189',
				isInternalAuthor: false,
				internalMatchedBy: 'none',
				labels: [],
				issueTypeRaw: 'issue',
				requestKind: 'requirement',
				requestKindMatchedBy: 'title-prefix',
				referencesFull: 'CPF-KMP-CMP/docs#76',
			},
		]);

		await new SyncService(mockApp, settings).run();

		expect(mockWriteIssueNotes).toHaveBeenCalledWith([
			expect.objectContaining<Partial<NormalizedIssueNote>>({
				id: 4102300,
				iid: 76,
				title: '[需求] 添加侧边栏容器用户手册',
				state: 'open',
				webUrl: 'https://gitcode.com/CPF-KMP-CMP/docs/issues/76',
				projectId: 9384224,
				projectPath: 'CPF-KMP-CMP/docs',
				sourceRepo: 'docs',
				authorUsername: 'bearboyxp',
				authorName: 'hid72949189',
				requestKind: 'requirement',
				referencesFull: 'CPF-KMP-CMP/docs#76',
			}),
		], expect.any(Function));
		expect(mockUpsertTextFile).toHaveBeenNthCalledWith(
			1,
			'GitCode Issues/reports/daily/2026-06-17.md',
			expect.stringContaining('newRequirementCount: 1'),
		);
		expect(mockUpsertTextFile).toHaveBeenNthCalledWith(
			1,
			'GitCode Issues/reports/daily/2026-06-17.md',
			expect.stringContaining('- docs #76: [需求] 添加侧边栏容器用户手册'),
		);
	});

	it('classifies GitCode docs titles as requirements using keyword fallback', async () => {
		const settings = makeSettings({
			repoList: ['docs'],
			classificationRules: {
				titlePrefixes: {
					'[BUG]': 'bug',
					'[需求]': 'requirement',
				},
				titleKeywords: {
					'添加': 'requirement',
					'手册': 'requirement',
				},
				labels: {},
			} as GitlabIssuesSettings['classificationRules'],
		});
		mockResolveRepoNames.mockResolvedValueOnce(['docs']);
		mockLoadRepoIssues.mockResolvedValueOnce([
			makeGitCodeIssue({
				title: '添加媒体查询用户手册',
			}),
		]);
		mockReadIssueNotes.mockResolvedValue([
			{
				id: 4102300,
				iid: 76,
				title: '添加媒体查询用户手册',
				state: 'open',
				createdAt: '2026-06-17T19:07:15+08:00',
				updatedAt: '2026-06-17T19:07:15+08:00',
				webUrl: 'https://gitcode.com/CPF-KMP-CMP/docs/issues/76',
				projectId: 9384224,
				projectPath: 'CPF-KMP-CMP/docs',
				sourceScope: 'project',
				sourceRepo: 'docs',
				authorUsername: 'bearboyxp',
				authorName: 'hid72949189',
				isInternalAuthor: false,
				internalMatchedBy: 'none',
				labels: [],
				issueTypeRaw: 'issue',
				requestKind: 'requirement',
				requestKindMatchedBy: 'title-keyword',
				referencesFull: 'CPF-KMP-CMP/docs#76',
			},
		]);

		await new SyncService(mockApp, settings).run();

		expect(mockWriteIssueNotes).toHaveBeenCalledWith([
			expect.objectContaining<Partial<NormalizedIssueNote>>({
				title: '添加媒体查询用户手册',
				requestKind: 'requirement',
				requestKindMatchedBy: 'title-keyword',
			}),
		], expect.any(Function));
		expect(mockUpsertTextFile).toHaveBeenNthCalledWith(
			1,
			'GitCode Issues/reports/daily/2026-06-17.md',
			expect.stringContaining('newRequirementCount: 1'),
		);
	});

	it('writes a stable Excel ledger and removes the retired CSV after it closes', async () => {
		const settings = makeSettings({
			generateDailyReports: false,
			internalMemberDirectory: {dev_a: '开发甲'},
		});
		const openedNote = makePersistedIssueNote({
			authorUsername: 'Dev_A',
			authorName: 'GitCode Dev',
		});
		const closedNote = {...openedNote, state: 'closed', updatedAt: '2026-06-18T10:05:00+08:00'};
		let previousSerialState: {
			nextSerial: number;
			serialByIssueKey: Record<string, number>;
			issueStateByIssueKey?: Record<string, string>;
			scope?: 'tracked' | 'full';
		} | null = null;

		mockReadJson.mockImplementation(async (path: string) => (
			path === 'GitCode Issues/meta/issue-ledger-state.json' ? previousSerialState : null
		));
		mockLoadRepoIssues
			.mockResolvedValueOnce([makeIssue()])
			.mockResolvedValueOnce([makeIssue({state: 'closed'})]);
		let issueNoteReadCount = 0;
		mockReadIssueNotes.mockImplementation(async () => {
			issueNoteReadCount += 1;
			return issueNoteReadCount <= 3 ? [openedNote] : [closedNote];
		});

		await new SyncService(mockApp, settings).run();

		const initialSerialState = {
			nextSerial: 2,
			serialByIssueKey: {'CPF-KMP-CMP/repo-a#78': 1},
			issueStateByIssueKey: {'CPF-KMP-CMP/repo-a#78': 'opened'},
			scope: 'full' as const,
		};
		expect(mockWriteBinary).toHaveBeenNthCalledWith(
			1,
			'GitCode Issues/reports/issue-ledger-ws2.xlsx',
			expect.any(Uint8Array),
		);
		expect(mockRemoveFileIfExists).toHaveBeenCalledWith('GitCode Issues/reports/issue-ledger.csv');
		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/issue-ledger-state.json',
			initialSerialState,
		);

		previousSerialState = initialSerialState;
		await new SyncService(mockApp, settings).run();

		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/issue-ledger-state.json',
			expect.objectContaining({
				issueStateByIssueKey: {'CPF-KMP-CMP/repo-a#78': 'closed'},
			}),
		);
	});

	it('writes the 工作表2 29-column ledger and the legacy 18-column ledger, and no 24-column workbook', async () => {
		const settings = makeSettings({generateDailyReports: false});
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue()]);
		mockReadIssueNotes.mockResolvedValue([makePersistedIssueNote()]);

		await new SyncService(mockApp, settings).run();

		expect(mockWriteBinary).toHaveBeenNthCalledWith(
			1,
			'GitCode Issues/reports/issue-ledger-ws2.xlsx',
			expect.any(Uint8Array),
		);
		expect(mockWriteBinary).toHaveBeenNthCalledWith(
			2,
			'GitCode Issues/reports/issue-ledger-legacy.xlsx',
			expect.any(Uint8Array),
		);
		// 用户 2026-12-14：「这版本可以不需要了」—— 24 列那份不再产出，但不删 builder 文件。
		const writtenPaths = mockWriteBinary.mock.calls.map(([path]) => path as string);
		expect(writtenPaths).not.toContain('GitCode Issues/reports/issue-ledger.xlsx');
		expect(new TextDecoder().decode(mockWriteBinary.mock.calls[0][1] as Uint8Array)).toContain('<sheet name="工作表2"');
		const legacyText = new TextDecoder().decode(mockWriteBinary.mock.calls[1][1] as Uint8Array);
		expect(legacyText).toContain('<sheet name="工作表1"');
		expect(legacyText).toContain('机器人回复时间');
		expect(legacyText).toContain('<autoFilter ref="A1:R2"/>');
	});

	it('writes the 工作表2 ledger with 29 columns ending at AC and three blank 数据化 columns', async () => {
		const settings = makeSettings({generateDailyReports: false});
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue()]);
		mockReadIssueNotes.mockResolvedValue([makePersistedIssueNote()]);

		await new SyncService(mockApp, settings).run();

		const ws2Text = new TextDecoder().decode(mockWriteBinary.mock.calls[0][1] as Uint8Array);
		expect(ws2Text).toContain('<c r="A1" s="1" t="inlineStr"><is><t>社区</t></is></c>');
		expect(ws2Text).toContain('<c r="AC1" s="1" t="inlineStr"><is><t>最后更新时间</t></is></c>');
		expect(ws2Text).toContain('<autoFilter ref="A1:AC2"/>');
		expect(ws2Text).toContain('<c r="M1" s="1" t="inlineStr"><is><t>创建时间-数据化</t></is></c>');
		expect(ws2Text).toContain('<c r="M2" s="3" t="inlineStr"><is><t></t></is></c>');
		expect(ws2Text).toContain('<c r="N2" s="3" t="inlineStr"><is><t></t></is></c>');
		expect(ws2Text).toContain('<c r="Y2" s="3" t="inlineStr"><is><t></t></is></c>');
	});

	it('writes only the 工作表2 ledger when ledgerOutputs is ws2', async () => {
		// 用户 2026-12-14「可以只同步新或者旧表」：关掉旧表就完全不碰它。
		const settings = makeSettings({generateDailyReports: false, ledgerOutputs: 'ws2'});
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue()]);
		mockReadIssueNotes.mockResolvedValue([makePersistedIssueNote()]);

		await new SyncService(mockApp, settings).run();

		const writtenPaths = mockWriteBinary.mock.calls.map(([path]) => path as string);
		expect(writtenPaths).toEqual(['GitCode Issues/reports/issue-ledger-ws2.xlsx']);
		expect(writtenPaths).not.toContain('GitCode Issues/reports/issue-ledger-legacy.xlsx');
		// 没写的那份不算失败：状态照常推进，也不留一条 legacy warning。
		const syncStateCalls = writeJsonCallsFor('GitCode Issues/meta/sync-state.json');
		const lastState = syncStateCalls[syncStateCalls.length - 1][1] as Record<string, unknown>;
		expect(lastState.syncStatus).toBe('success');
		expect(lastState.warningMessages).toEqual([]);
		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/issue-ledger-state.json',
			expect.objectContaining({nextSerial: 2}),
		);
	});

	it('writes only the legacy 18-column ledger when ledgerOutputs is legacy', async () => {
		const settings = makeSettings({generateDailyReports: false, ledgerOutputs: 'legacy'});
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue()]);
		mockReadIssueNotes.mockResolvedValue([makePersistedIssueNote()]);

		await new SyncService(mockApp, settings).run();

		const writtenPaths = mockWriteBinary.mock.calls.map(([path]) => path as string);
		expect(writtenPaths).toEqual(['GitCode Issues/reports/issue-ledger-legacy.xlsx']);
		const legacyText = new TextDecoder().decode(mockWriteBinary.mock.calls[0][1] as Uint8Array);
		expect(legacyText).toContain('<sheet name="工作表1"');
		const syncStateCalls = writeJsonCallsFor('GitCode Issues/meta/sync-state.json');
		const lastState = syncStateCalls[syncStateCalls.length - 1][1] as Record<string, unknown>;
		expect(lastState.syncStatus).toBe('success');
		expect(lastState.warningMessages).toEqual([]);
	});

	it('does not report a failure for a ledger it was configured not to write', async () => {
		// 只写新表时旧表根本没被调用：即使写入层对旧表会抛错，也不该冒出 legacy warning。
		const settings = makeSettings({generateDailyReports: false, ledgerOutputs: 'ws2'});
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue()]);
		mockReadIssueNotes.mockResolvedValue([makePersistedIssueNote()]);
		mockWriteBinary.mockImplementation(async (path: string) => {
			if (path === 'GitCode Issues/reports/issue-ledger-legacy.xlsx') {
				throw new Error('legacy store unavailable');
			}
		});

		await new SyncService(mockApp, settings).run();

		expect(mockWriteBinary).toHaveBeenCalledWith(
			'GitCode Issues/reports/issue-ledger-ws2.xlsx',
			expect.any(Uint8Array),
		);
		const syncStateCalls = writeJsonCallsFor('GitCode Issues/meta/sync-state.json');
		const lastState = syncStateCalls[syncStateCalls.length - 1][1] as Record<string, unknown>;
		expect(lastState.warningMessages).not.toEqual(expect.arrayContaining([
			expect.stringContaining('legacy issue ledger'),
		]));
	});

	it('only warns when the legacy ledger write fails, leaving sync and the 工作表2 ledger intact', async () => {
		const settings = makeSettings({generateDailyReports: false});
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue()]);
		mockReadIssueNotes.mockResolvedValue([makePersistedIssueNote()]);
		mockWriteBinary.mockImplementation(async (path: string) => {
			if (path === 'GitCode Issues/reports/issue-ledger-legacy.xlsx') {
				throw new Error('legacy store unavailable');
			}
		});

		await new SyncService(mockApp, settings).run();

		expect(mockWriteBinary).toHaveBeenCalledWith(
			'GitCode Issues/reports/issue-ledger-ws2.xlsx',
			expect.any(Uint8Array),
		);
		// 状态从 pre-Excel 基线推进到最终 serial state —— 旧表失败不能拦掉这一步。
		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/issue-ledger-state.json',
			expect.objectContaining({nextSerial: 2}),
		);
		const syncStateCalls = writeJsonCallsFor('GitCode Issues/meta/sync-state.json');
		const lastState = syncStateCalls[syncStateCalls.length - 1][1] as Record<string, unknown>;
		expect(lastState.syncStatus).toBe('success');
		expect(lastState.repositorySyncStatus).toBe('success');
		expect(lastState.warningMessages).toEqual(expect.arrayContaining([
			expect.stringContaining('Failed to write legacy issue ledger: legacy store unavailable'),
		]));
	});

	it('writes a separate roster-gap report for title-evidence authors outside the confirmed directory', async () => {
		const settings = makeSettings({
			generateDailyReports: false,
			internalMemberDirectory: {known_member: '已确认成员'},
			issueLedgerStartMonth: '2026-05',
		});
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue()]);
		mockReadIssueNotes.mockResolvedValue([
			makePersistedIssueNote({
				title: '【bug】 登录失败',
				authorUsername: 'missing_a',
				authorName: '开发甲',
				isInternalAuthor: false,
				internalMatchedBy: 'none',
			}),
		]);

		await new SyncService(mockApp, settings).run();

		expect(mockUpsertTextFile).toHaveBeenCalledWith(
			'GitCode Issues/reports/internal-member-identity-review.md',
			expect.stringContaining('为什么可能是内部人员：标题命中内部工作标记 `【bug】`'),
		);
		expect(mockUpsertTextFile).toHaveBeenCalledWith(
			'GitCode Issues/reports/internal-member-identity-review.md',
			expect.stringContaining('`missing_a`'),
		);
	});

	it('degrades sync but preserves ledger outputs when the roster-gap report write fails', async () => {
		const settings = makeSettings({generateDailyReports: false});
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue()]);
		mockReadIssueNotes.mockResolvedValue([makePersistedIssueNote()]);
		mockUpsertTextFile.mockImplementation(async (path: string) => {
			if (path === 'GitCode Issues/reports/internal-member-identity-review.md') {
				throw new Error('review store unavailable');
			}
		});

		await new SyncService(mockApp, settings).run();

		expect(mockWriteBinary).toHaveBeenCalledWith(
			'GitCode Issues/reports/issue-ledger-ws2.xlsx',
			expect.any(Uint8Array),
		);
		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/sync-state.json',
			expect.objectContaining({
				syncStatus: 'degraded',
				repositorySyncStatus: 'degraded',
				warningMessages: expect.arrayContaining([
					expect.stringContaining('Failed to write internal member identity review: review store unavailable'),
				]),
			}),
		);
	});

	it('writes an issue-close reminder only when a tracked issue transitions to closed', async () => {
		const settings = makeSettings({generateDailyReports: false, issueLedgerStartMonth: '2026-05'});
		const openedNote = makePersistedIssueNote();
		const closedNote = {...openedNote, state: 'closed', updatedAt: '2026-06-18T10:05:00+08:00'};
		let previousLedgerState: {
			nextSerial: number;
			serialByIssueKey: Record<string, number>;
			issueStateByIssueKey?: Record<string, string>;
			startMonth?: string;
		} | null = null;
		let previousClosureState: {closedIssueKeys: string[]; startMonth?: string} | null = null;

		mockReadJson.mockImplementation(async (path: string) => {
			if (path === 'GitCode Issues/meta/issue-ledger-state.json') {
				return previousLedgerState;
			}
			if (path === 'GitCode Issues/meta/issue-closure-state.json') {
				return previousClosureState;
			}
			return null;
		});
		mockLoadRepoIssues
			.mockResolvedValueOnce([makeIssue()])
			.mockResolvedValueOnce([makeIssue({state: 'closed', updated_at: '2026-06-18T10:05:00+08:00'})]);
		let issueNoteReadCount = 0;
		mockReadIssueNotes.mockImplementation(async () => {
			issueNoteReadCount += 1;
			return issueNoteReadCount <= 3 ? [openedNote] : [closedNote];
		});

		await new SyncService(mockApp, settings).run();

		expect(mockUpsertTextFile).toHaveBeenCalledTimes(1);

		previousLedgerState = {
			nextSerial: 2,
			serialByIssueKey: {'CPF-KMP-CMP/repo-a#78': 1},
			issueStateByIssueKey: {'CPF-KMP-CMP/repo-a#78': 'opened'},
			startMonth: '2026-05',
		};
		await new SyncService(mockApp, settings).run();

		expect(mockUpsertTextFile).toHaveBeenCalledWith(
			'GitCode Issues/reports/issue-close-reminders.md',
			expect.stringContaining('首次建立提醒基线'),
		);
		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/issue-closure-state.json',
			{closedIssueKeys: ['CPF-KMP-CMP/repo-a#78'], startMonth: '2026-05'},
		);
	});

	it('marks sync degraded and skips Excel output when the issue ledger state cannot be persisted', async () => {
		const settings = makeSettings({generateDailyReports: false});
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue()]);
		mockReadIssueNotes.mockResolvedValue([makePersistedIssueNote()]);
		mockWriteJson.mockImplementation(async (path: string) => {
			if (path === 'GitCode Issues/meta/issue-ledger-state.json') {
				throw new Error('state store unavailable');
			}
		});

		await new SyncService(mockApp, settings).run();

		expect(mockWriteBinary).not.toHaveBeenCalled();
		expect(mockUpsertTextFile).toHaveBeenCalledWith(
			'GitCode Issues/reports/internal-member-identity-review.md',
			expect.stringContaining('# 内部人员名单收集待补全报告'),
		);
		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/sync-state.json',
			expect.objectContaining({
				syncStatus: 'degraded',
				repositorySyncStatus: 'degraded',
				warningMessages: expect.arrayContaining([
					expect.stringContaining('Failed to write issue ledger: state store unavailable'),
				]),
			}),
		);
	});

	it('only warns when the 工作表2 workbook cannot be persisted, keeping the ledger state advancing', async () => {
		const settings = makeSettings({generateDailyReports: false});
		mockLoadRepoIssues.mockResolvedValueOnce([makeIssue()]);
		mockReadIssueNotes.mockResolvedValue([makePersistedIssueNote()]);
		mockWriteBinary.mockRejectedValueOnce(new Error('XLSX store unavailable'));

		await new SyncService(mockApp, settings).run();

		// The pre-Excel state must be durable before the workbook is attempted. Asserted by path
		// (not by call index) because the pull-link index now writes on every sync too.
		expect(writeJsonCallsFor('GitCode Issues/meta/issue-ledger-state.json')[0]).toEqual([
			'GitCode Issues/meta/issue-ledger-state.json',
			expect.objectContaining({
				nextSerial: 2,
				serialByIssueKey: {'CPF-KMP-CMP/repo-a#78': 1},
			}),
		]);
		// 工作表2 写失败只记一条 warning：状态照样推进到最终 serial state，整轮同步不判 degraded。
		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/issue-ledger-state.json',
			expect.objectContaining({nextSerial: 2}),
		);
		expect(mockWriteJson).toHaveBeenCalledWith(
			'GitCode Issues/meta/sync-state.json',
			expect.objectContaining({
				syncStatus: 'success',
				repositorySyncStatus: 'success',
				warningMessages: expect.arrayContaining([
					expect.stringContaining('Failed to write ws2 issue ledger: XLSX store unavailable'),
				]),
			}),
		);
	});

	it('normalizes GitHub-style issues that use html_url login and object labels', async () => {
		const settings = makeSettings({
			gitlabUrl: 'https://github.com',
			apiBaseUrl: 'https://api.github.com',
			orgName: 'CPF-KMP-CMP',
			repoList: ['repo-a'],
			classificationRules: {
				titlePrefixes: {
					'[BUG]': 'bug',
					'[需求]': 'requirement',
				},
				titleKeywords: {
					support: 'requirement',
				},
				labels: {
					bug: 'bug',
				},
			} as GitlabIssuesSettings['classificationRules'],
		});
		mockResolveRepoNames.mockResolvedValueOnce(['repo-a']);
		mockLoadRepoIssues.mockResolvedValueOnce([
			{
				id: 501,
				iid: 9,
				number: 9,
				state: 'open',
				title: 'support github issue normalization',
				description: 'compatibility check',
				due_date: '',
				project_id: 0,
				created_at: '2026-06-17T19:07:15Z',
				updated_at: '2026-06-17T19:07:15Z',
				html_url: 'https://github.com/CPF-KMP-CMP/repo-a/issues/9',
				labels: {
					bug: 'bug',
					P1: 'P1',
				},
				user: {
					id: 11,
					login: 'octocat',
					name: 'Octo Cat',
					avatar_url: '',
					html_url: 'https://github.com/octocat',
				},
				repository: {
					id: '42',
					full_name: 'CPF-KMP-CMP/repo-a',
					name: 'repo-a',
				},
				issue_type: 'issue',
			} as Issue,
		]);
		mockReadIssueNotes.mockResolvedValue([
			{
				id: 501,
				iid: 9,
				title: 'support github issue normalization',
				state: 'open',
				createdAt: '2026-06-17T19:07:15Z',
				updatedAt: '2026-06-17T19:07:15Z',
				webUrl: 'https://github.com/CPF-KMP-CMP/repo-a/issues/9',
				projectId: 0,
				projectPath: 'CPF-KMP-CMP/repo-a',
				sourceScope: 'project',
				sourceRepo: 'repo-a',
				authorUsername: 'octocat',
				authorName: 'Octo Cat',
				isInternalAuthor: false,
				internalMatchedBy: 'none',
				labels: ['bug', 'P1'],
				issueTypeRaw: 'issue',
				requestKind: 'bug',
				requestKindMatchedBy: 'label',
				referencesFull: 'CPF-KMP-CMP/repo-a#9',
			},
		]);

		await new SyncService(mockApp, settings).run();

		expect(mockWriteIssueNotes).toHaveBeenCalledWith([
			expect.objectContaining<Partial<NormalizedIssueNote>>({
				id: 501,
				iid: 9,
				webUrl: 'https://github.com/CPF-KMP-CMP/repo-a/issues/9',
				projectId: 0,
				projectPath: 'CPF-KMP-CMP/repo-a',
				sourceRepo: 'repo-a',
				authorUsername: 'octocat',
				authorName: 'Octo Cat',
				labels: ['bug', 'P1'],
				requestKind: 'bug',
				requestKindMatchedBy: 'label',
				referencesFull: 'CPF-KMP-CMP/repo-a#9',
			}),
		], expect.any(Function));
	});
});
