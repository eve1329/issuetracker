import {App} from 'obsidian';
import * as Filesystem from '../../src/filesystem';
import {GitlabIssuesSettings} from '../../src/SettingsTab/settings-types';
import {normalizeSettings} from '../../src/SettingsTab/settings';
import GitlabLoader from "../../src/GitlabLoader/gitlab-loader";
import GitlabApi from "../../src/GitlabLoader/gitlab-api";
import {Issue} from "../../src/GitlabLoader/issue-types";
import {GitlabIssue} from "../../src/GitlabLoader/issue";
import {resolveGitlabApiBaseUrl} from "../../src/SettingsTab/settings";

const mockPurgeExistingIssues = jest.fn();
const mockProcessIssues = jest.fn();
const mockFileSystem = jest.spyOn(Filesystem, 'default').mockReturnValue({
	purgeExistingIssues: mockPurgeExistingIssues,
	processIssues: mockProcessIssues
} as any);

const mockLoad = jest.spyOn(GitlabApi, "load");
const mockLoadWithToken = jest.spyOn(GitlabApi, "loadWithToken");
const mockLoadAllPages = jest.spyOn(GitlabApi, "loadAllPages");

const mockSettings: GitlabIssuesSettings = normalizeSettings({
	gitlabUrl: 'https://gitlab.com',
	apiBaseUrl: 'https://gitcode.com/api/v5',
	gitlabToken: 'test-token',
	gitlabIssuesLevel: 'project',
	orgName: 'CPF-KMP-CMP',
	repoList: [],
	syncAllOrgRepos: false,
	gitlabAppId: '12345',
	internalUserWhitelist: [],
	classificationRules: {
		titlePrefixes: {
			'[BUG]': 'bug',
			'[需求]': 'requirement',
		},
		labels: {},
	},
	templateFile: 'template.md',
	outputDir: '/IssueTracker/',
	issuesFolder: 'GitCode Issues/issues',
	metaFolder: 'GitCode Issues/meta',
	reportsFolder: 'GitCode Issues/reports',
	issueFilter: '',
	filter: 'due_date=month',
	generateDailyReports: true,
	showIcon: false,
	purgeIssues: true,
	refreshOnStartup: true,
	intervalOfRefresh: "15",
	gitlabApiUrl(): string {
		return resolveGitlabApiBaseUrl(this.gitlabUrl, this.apiBaseUrl);
	}
});

const mockApp = {} as App;

describe('GitlabLoader', () => {
	let gitlabLoader: GitlabLoader;

	beforeEach(() => {
		mockPurgeExistingIssues.mockReset();
		mockProcessIssues.mockReset();
		mockLoad.mockReset();
		mockLoadWithToken.mockReset();
		mockLoadAllPages.mockReset();
		mockSettings.gitlabUrl = 'https://gitlab.com';
		mockSettings.apiBaseUrl = 'https://gitcode.com/api/v5';
		mockSettings.gitlabAppId = '12345';
		mockSettings.orgName = 'CPF-KMP-CMP';
		mockSettings.repoList = [];
		mockSettings.syncAllOrgRepos = false;
		mockSettings.gitlabIssuesLevel = 'project';
		mockSettings.issueFilter = 'due_date=month';
		mockSettings.filter = 'due_date=month';
		mockSettings.gitlabReadTokens = [];
		gitlabLoader = new GitlabLoader(mockApp, mockSettings);
	});

	afterEach(() => {
		jest.clearAllMocks();
	});

	it('should initialize with correct properties', () => {
		expect(gitlabLoader['settings']).toEqual(mockSettings);
	});

	it('should construct correct URL for project level', () => {
		const expectedUrl = `${mockSettings.gitlabApiUrl()}/projects/${mockSettings.gitlabAppId}/issues?${mockSettings.issueFilter}`;
		expect(gitlabLoader.getUrl()).toBe(expectedUrl);
	});

	it('should construct correct GitLab v4 URL for project level', () => {
		mockSettings.gitlabUrl = 'https://gitlab.example.com';
		mockSettings.apiBaseUrl = 'https://gitlab.example.com/api/v4';
		mockSettings.gitlabAppId = 'group/project';

		const expectedUrl = `${mockSettings.gitlabApiUrl()}/projects/${encodeURIComponent(mockSettings.gitlabAppId)}/issues?${mockSettings.issueFilter}`;
		expect(gitlabLoader.getUrl()).toBe(expectedUrl);
	});

	it('should construct correct URL for group level', () => {
		mockSettings.gitlabIssuesLevel = 'group';
		const expectedUrl = `${mockSettings.gitlabApiUrl()}/groups/${encodeURIComponent(mockSettings.gitlabAppId)}/issues?${mockSettings.issueFilter}`;
		expect(gitlabLoader.getUrl()).toBe(expectedUrl);
	});

	it('should construct correct URL for personal level', () => {
		mockSettings.gitlabIssuesLevel = 'personal';
		const expectedUrl = `${mockSettings.gitlabApiUrl()}/issues?${mockSettings.issueFilter}`;
		expect(gitlabLoader.getUrl()).toBe(expectedUrl);
	});

	it('should load issues and process them', async () => {
		const mockIssues = [
			{id: 1, title: 'Issue 1', description: '', due_date: '', web_url: '', references: ''},
			{id: 2, title: 'Issue 2', description: '', due_date: '', web_url: '', references: ''},
		] as Issue[];

		mockLoad.mockResolvedValue(mockIssues);

		await gitlabLoader.loadIssues();

		expect(GitlabApi.load).toHaveBeenCalledWith(
			encodeURI(gitlabLoader.getUrl()),
			mockSettings.gitlabToken
		);
		expect(mockPurgeExistingIssues).toHaveBeenCalled();
		expect(mockProcessIssues).toHaveBeenCalledWith(
			expect.arrayContaining([expect.any(GitlabIssue)])
		);
	});

	it('loads repo issues with the repo endpoint and paginated API helper', async () => {
		const mockIssues = [
			{id: 78, title: '[BUG] 登录失败', description: '', due_date: '', web_url: '', references: ''},
		] as Issue[];
		mockSettings.gitlabUrl = 'https://gitcode.com';
		mockSettings.apiBaseUrl = 'https://gitcode.com/api/v5';
		mockSettings.issueFilter = '';
		mockSettings.filter = '';
		mockLoadAllPages.mockResolvedValue(mockIssues);

		const issues = await gitlabLoader.loadRepoIssues('repo-a');

		expect(issues).toEqual(mockIssues);
		expect(mockLoadAllPages).toHaveBeenCalledWith(
			'https://gitcode.com/api/v5/repos/CPF-KMP-CMP/repo-a/issues?state=all',
			mockSettings.gitlabToken,
		);
	});

	it('loads repo issues with the GitLab project endpoint on v4', async () => {
		mockSettings.gitlabUrl = 'https://gitlab.example.com';
		mockSettings.apiBaseUrl = 'https://gitlab.example.com/api/v4';
		mockSettings.issueFilter = '';
		mockSettings.filter = '';
		mockLoadAllPages.mockResolvedValue([]);

		await gitlabLoader.loadRepoIssues('repo-a');

		expect(mockLoadAllPages).toHaveBeenCalledWith(
			'https://gitlab.example.com/api/v4/projects/CPF-KMP-CMP%2Frepo-a/issues?state=all',
			mockSettings.gitlabToken,
		);
	});

	it('uses the repository comments endpoint for GitCode Issues', () => {
		mockSettings.gitlabUrl = 'https://gitcode.com';
		mockSettings.apiBaseUrl = 'https://gitcode.com/api/v5';

		expect(gitlabLoader.getIssueCommentsUrl('docs', 16)).toBe(
			'https://gitcode.com/api/v5/repos/CPF-KMP-CMP/docs/issues/16/comments',
		);
	});

	it('uses the GitLab project notes endpoint for Issue comments', () => {
		mockSettings.gitlabUrl = 'https://gitlab.example.com';
		mockSettings.apiBaseUrl = 'https://gitlab.example.com/api/v4';

		expect(gitlabLoader.getIssueCommentsUrl('docs', 16)).toBe(
			'https://gitlab.example.com/api/v4/projects/CPF-KMP-CMP%2Fdocs/issues/16/notes',
		);
	});

	it('selects the first and last non-author, non-system Issue comment in one scan', async () => {
		mockSettings.gitlabUrl = 'https://gitcode.com';
		mockSettings.apiBaseUrl = 'https://gitcode.com/api/v5';
		mockLoadAllPages.mockResolvedValueOnce([
			{created_at: '2026-06-17T09:15:00+08:00', user: {login: 'Partner_A'}},
			{created_at: '2026-06-17T09:30:00+08:00', author: {username: 'system'}, system: true},
			{created_at: '2026-06-17T09:45:00+08:00', user: {login: 'reviewer_b', name: 'Reviewer B'}},
			{created_at: '2026-06-17T10:00:00+08:00', author: {username: 'reviewer_c'}},
		]);

		const timeline = await gitlabLoader.loadIssueTimeline('docs', 16, 'partner_a', () => 'member');

		expect(timeline).toMatchObject({
			firstResponseAt: '2026-06-17T09:45:00+08:00',
			lastResponseAt: '2026-06-17T10:00:00+08:00',
			firstAutoReplyAt: '',
			firstResponderUsername: 'reviewer_b',
			firstResponderName: 'Reviewer B',
			readableCommentCount: 3,
		});
		expect(mockLoadAllPages).toHaveBeenCalledWith(
			'https://gitcode.com/api/v5/repos/CPF-KMP-CMP/docs/issues/16/comments',
			mockSettings.gitlabToken,
		);
	});

	it('keeps the plugin auto-reply out of the human metric but reports its own timestamp', async () => {
		mockSettings.gitlabUrl = 'https://gitcode.com';
		mockSettings.apiBaseUrl = 'https://gitcode.com/api/v5';
		mockLoadAllPages.mockResolvedValueOnce([
			// The bot's own "已收到" reply is posted with our token account (not the author),
			// so it must be excluded or it would mask a slow human first response.
			{created_at: '2026-06-17T09:20:00+08:00', author: {username: 'vin_chen'}, body: '已收到，感谢反馈，我们会尽快跟进。\n\n<!-- issuetracker-auto-reply:CPF-KMP-CMP/docs#16 -->'},
			{created_at: '2026-06-17T09:45:00+08:00', author: {username: 'reviewer_b'}, body: 'looking into this'},
		]);

		const timeline = await gitlabLoader.loadIssueTimeline('docs', 16, 'partner_a', () => 'member');

		expect(timeline).toMatchObject({
			firstResponseAt: '2026-06-17T09:45:00+08:00',
			lastResponseAt: '2026-06-17T09:45:00+08:00',
			firstAutoReplyAt: '2026-06-17T09:20:00+08:00',
			firstResponderUsername: 'reviewer_b',
		});
	});

	it('reports an acknowledgement posted without the auto-reply marker as the robot reply', async () => {
		mockSettings.gitlabUrl = 'https://gitcode.com';
		mockSettings.apiBaseUrl = 'https://gitcode.com/api/v5';
		mockLoadAllPages.mockResolvedValueOnce([
			// The 2026-10-29 bulk acknowledgement went out from a one-off script: same template
			// text, no marker. It must not reset the ledger's overdue clock.
			{created_at: '2026-10-29T15:00:00+08:00', author: {username: 'vin_chen'}, body: '已收到，感谢反馈，我们会尽快跟进。'},
			{created_at: '2026-06-17T09:45:00+08:00', author: {username: 'reviewer_b'}, body: 'looking into this'},
		]);

		const timeline = await gitlabLoader.loadIssueTimeline('docs', 16, 'partner_a', () => 'member');

		expect(timeline).toMatchObject({
			firstResponseAt: '2026-06-17T09:45:00+08:00',
			lastResponseAt: '2026-06-17T09:45:00+08:00',
			firstAutoReplyAt: '2026-10-29T15:00:00+08:00',
		});
	});

	it('honours a customized auto-reply template when tagging acknowledgements', async () => {
		mockSettings.gitlabUrl = 'https://gitcode.com';
		mockSettings.apiBaseUrl = 'https://gitcode.com/api/v5';
		const defaultTemplate = mockSettings.internalIssueAutoReplyTemplate;
		mockSettings.internalIssueAutoReplyTemplate = '机器人已受理';
		mockLoadAllPages.mockResolvedValueOnce([
			{created_at: '2026-10-29T15:00:00+08:00', author: {username: 'vin_chen'}, body: '机器人已受理，请稍候。'},
			{created_at: '2026-06-17T09:45:00+08:00', author: {username: 'reviewer_b'}, body: 'looking into this'},
		]);

		try {
			const timeline = await gitlabLoader.loadIssueTimeline('docs', 16, 'partner_a', () => 'member');

			expect(timeline).toMatchObject({
				firstResponseAt: '2026-06-17T09:45:00+08:00',
				lastResponseAt: '2026-06-17T09:45:00+08:00',
				firstAutoReplyAt: '2026-10-29T15:00:00+08:00',
			});
		} finally {
			mockSettings.internalIssueAutoReplyTemplate = defaultTemplate;
		}
	});

	it('returns empty human timestamps and the robot time when only the auto-reply exists', async () => {
		mockSettings.gitlabUrl = 'https://gitcode.com';
		mockSettings.apiBaseUrl = 'https://gitcode.com/api/v5';
		mockLoadAllPages.mockResolvedValueOnce([
			{created_at: '2026-06-17T09:20:00+08:00', author: {username: 'vin_chen'}, body: '已收到\n\n<!-- issuetracker-auto-reply:CPF-KMP-CMP/docs#16 -->'},
		]);

		const timeline = await gitlabLoader.loadIssueTimeline('docs', 16, 'partner_a', () => 'member');

		expect(timeline).toMatchObject({
			firstResponseAt: '',
			lastResponseAt: '',
			firstAutoReplyAt: '2026-06-17T09:20:00+08:00',
			firstResponderUsername: '',
			cpfFirstReplyAt: '',
			partnerNextReplyAt: '',
			partnerStayMs: 0,
		});
	});

	it('tags the acknowledgement as the robot reply only when the author is a token account', async () => {
		mockSettings.gitlabUrl = 'https://gitcode.com';
		mockSettings.apiBaseUrl = 'https://gitcode.com/api/v5';
		gitlabLoader.setBotAccountUsernames(['Vin_Chen']);
		mockLoadAllPages.mockResolvedValueOnce([
			// Account AND content: the plugin's own token account acknowledges.
			{created_at: '2026-06-17T09:20:00+08:00', author: {username: 'vin_chen'}, body: '已收到，感谢反馈，我们会尽快跟进。'},
			{created_at: '2026-06-17T09:45:00+08:00', author: {username: 'reviewer_b'}, body: 'looking into this'},
		]);

		const timeline = await gitlabLoader.loadIssueTimeline('docs', 16, 'partner_a', () => 'member');

		expect(timeline).toMatchObject({
			firstResponseAt: '2026-06-17T09:45:00+08:00',
			firstAutoReplyAt: '2026-06-17T09:20:00+08:00',
		});
	});

	it('counts the same acknowledgement wording from another account as a human reply', async () => {
		mockSettings.gitlabUrl = 'https://gitcode.com';
		mockSettings.apiBaseUrl = 'https://gitcode.com/api/v5';
		// Only the plugin's token accounts are the robot (user decision 2026-12-14): a partner who
		// pastes the same wording is a person answering, not the bot.
		gitlabLoader.setBotAccountUsernames(['vin_chen']);
		mockLoadAllPages.mockResolvedValueOnce([
			{created_at: '2026-06-17T09:20:00+08:00', author: {username: 'partner_boss'}, body: '已收到，感谢反馈，我们会尽快跟进。'},
		]);

		const timeline = await gitlabLoader.loadIssueTimeline('docs', 16, 'partner_a', () => 'member');

		expect(timeline).toMatchObject({
			firstResponseAt: '2026-06-17T09:20:00+08:00',
			lastResponseAt: '2026-06-17T09:20:00+08:00',
			firstAutoReplyAt: '',
			firstResponderUsername: 'partner_boss',
		});
	});

	it('counts a hand-written reply from the token account as a human reply', async () => {
		mockSettings.gitlabUrl = 'https://gitcode.com';
		mockSettings.apiBaseUrl = 'https://gitcode.com/api/v5';
		gitlabLoader.setBotAccountUsernames(['vin_chen']);
		mockLoadAllPages.mockResolvedValueOnce([
			// The token account is a real person's account; a genuine answer from it is a reply.
			{created_at: '2026-06-17T09:20:00+08:00', author: {username: 'vin_chen'}, body: '已经定位到是配置问题，今天给修复版本'},
		]);

		const timeline = await gitlabLoader.loadIssueTimeline('docs', 16, 'partner_a', () => 'member');

		expect(timeline).toMatchObject({
			firstResponseAt: '2026-06-17T09:20:00+08:00',
			firstAutoReplyAt: '',
			firstResponderUsername: 'vin_chen',
		});
	});

	it('keeps the content-only rule when the token accounts could not be resolved', async () => {
		mockSettings.gitlabUrl = 'https://gitcode.com';
		mockSettings.apiBaseUrl = 'https://gitcode.com/api/v5';
		// No set injected (a failed /user lookup): fall back to the older content-only rule rather
		// than losing the robot column entirely.
		mockLoadAllPages.mockResolvedValueOnce([
			{created_at: '2026-06-17T09:20:00+08:00', author: {username: 'anyone'}, body: '已收到，感谢反馈，我们会尽快跟进。'},
		]);

		const timeline = await gitlabLoader.loadIssueTimeline('docs', 16, 'partner_a', () => 'member');

		expect(timeline).toMatchObject({
			firstResponseAt: '',
			firstAutoReplyAt: '2026-06-17T09:20:00+08:00',
		});
	});

	it('derives the member/partner timeline from the same comment scan', async () => {
		mockSettings.gitlabUrl = 'https://gitcode.com';
		mockSettings.apiBaseUrl = 'https://gitcode.com/api/v5';
		mockLoadAllPages.mockResolvedValueOnce([
			{created_at: '2026-06-17T09:00:00+08:00', author: {username: 'partner_a'}, body: '补充信息'},
			{created_at: '2026-06-17T10:00:00+08:00', author: {username: 'member_1', name: '成员一'}, body: '收到'},
			{created_at: '2026-06-17T12:00:00+08:00', author: {username: 'partner_a'}, body: '还有问题'},
			{created_at: '2026-06-17T13:00:00+08:00', author: {username: 'member_2'}, body: '已修复'},
		]);

		const timeline = await gitlabLoader.loadIssueTimeline(
			'docs',
			16,
			'partner_a',
			(username) => (username.startsWith('member') ? 'member' : 'partner'),
		);

		expect(timeline).toMatchObject({
			firstResponderUsername: 'member_1',
			firstResponderName: '成员一',
			cpfFirstReplyAt: '2026-06-17T10:00:00+08:00',
			partnerNextReplyAt: '2026-06-17T12:00:00+08:00',
			lastPartnerReplyAt: '2026-06-17T12:00:00+08:00',
			// Only the member→partner round trip counts; the partner comment before any member
			// reply is not a stay.
			partnerStayMs: 2 * 60 * 60 * 1000,
		});
	});

	it('posts a comment to the repository Issue comments endpoint', async () => {
		const mockCreate = jest.spyOn(GitlabApi, 'create').mockResolvedValue(undefined);
		mockSettings.gitlabUrl = 'https://gitcode.com';
		mockSettings.apiBaseUrl = 'https://gitcode.com/api/v5';

		await gitlabLoader.postIssueComment('docs', 16, '已收到');

		expect(mockCreate).toHaveBeenCalledWith(
			'https://gitcode.com/api/v5/repos/CPF-KMP-CMP/docs/issues/16/comments',
			mockSettings.gitlabToken,
			{body: '已收到'},
		);
		mockCreate.mockRestore();
	});

	it('detects an existing auto-reply or human comment before posting', async () => {
		mockSettings.gitlabUrl = 'https://gitcode.com';
		mockSettings.apiBaseUrl = 'https://gitcode.com/api/v5';
		mockLoadAllPages.mockResolvedValueOnce([
			{body: '<!-- issuetracker-auto-reply:CPF-KMP-CMP/docs#16 -->', author: {username: 'vin_chen'}},
		]);

		// A prior auto-reply (posted by our own token account, not the author) counts as an
		// existing acknowledgement so we never double-post.
		await expect(gitlabLoader.shouldSkipInternalAutoReply('docs', 16, 'partner_a')).resolves.toBe(true);
	});

	it('reports no skip when only the author and system notes exist', async () => {
		mockSettings.gitlabUrl = 'https://gitcode.com';
		mockSettings.apiBaseUrl = 'https://gitcode.com/api/v5';
		mockLoadAllPages.mockResolvedValueOnce([
			{body: 'my own update', author: {username: 'Partner_A'}},
			{body: 'label changed', author: {username: 'system'}, system: true},
		]);

		await expect(gitlabLoader.shouldSkipInternalAutoReply('docs', 16, 'partner_a')).resolves.toBe(false);
	});

	it('detects a human response from another account', async () => {
		mockSettings.gitlabUrl = 'https://gitcode.com';
		mockSettings.apiBaseUrl = 'https://gitcode.com/api/v5';
		mockLoadAllPages.mockResolvedValueOnce([
			{body: 'we will fix this', author: {username: 'reviewer_b'}},
		]);

		await expect(gitlabLoader.shouldSkipInternalAutoReply('docs', 16, 'partner_a')).resolves.toBe(true);
	});

	it('skips when the server-side acknowledgement lands on an Issue opened by the token account itself', async () => {
		mockSettings.gitlabUrl = 'https://gitcode.com';
		mockSettings.apiBaseUrl = 'https://gitcode.com/api/v5';
		mockLoadAllPages.mockResolvedValueOnce([
			// The user's server bot posts the same template + marker under the shared token
			// account; when that account is also the Issue author, the other-person check
			// alone would miss it — the acknowledgement content must suppress the duplicate.
			{body: '已收到，感谢反馈，我们会尽快跟进。\n\n<!-- issuetracker-auto-reply:CPF-KMP-CMP/docs#16 -->', author: {username: 'vin_chen'}},
		]);

		await expect(gitlabLoader.shouldSkipInternalAutoReply('docs', 16, 'vin_chen')).resolves.toBe(true);
	});

	it('skips when the author posted the acknowledgement template without any marker', async () => {
		mockSettings.gitlabUrl = 'https://gitcode.com';
		mockSettings.apiBaseUrl = 'https://gitcode.com/api/v5';
		mockLoadAllPages.mockResolvedValueOnce([
			{body: '已收到，感谢反馈，我们会尽快跟进。', author: {username: 'Partner_A'}},
		]);

		await expect(gitlabLoader.shouldSkipInternalAutoReply('docs', 16, 'partner_a')).resolves.toBe(true);
	});

	it('still posts when the author only wrote a non-acknowledgement update', async () => {
		mockSettings.gitlabUrl = 'https://gitcode.com';
		mockSettings.apiBaseUrl = 'https://gitcode.com/api/v5';
		mockLoadAllPages.mockResolvedValueOnce([
			{body: '补充一下复现步骤：先打开设置页', author: {username: 'Partner_A'}},
		]);

		await expect(gitlabLoader.shouldSkipInternalAutoReply('docs', 16, 'partner_a')).resolves.toBe(false);
	});

	it('skips when a token account already acknowledged under the injected account set', async () => {
		mockSettings.gitlabUrl = 'https://gitcode.com';
		mockSettings.apiBaseUrl = 'https://gitcode.com/api/v5';
		gitlabLoader.setBotAccountUsernames(['vin_chen']);
		mockLoadAllPages.mockResolvedValueOnce([
			{body: '<!-- issuetracker-auto-reply:CPF-KMP-CMP/docs#16 -->', author: {username: 'Vin_Chen'}},
		]);

		await expect(gitlabLoader.shouldSkipInternalAutoReply('docs', 16, 'vin_chen')).resolves.toBe(true);
	});

	it('does not treat an acknowledgement from another account as a robot reply', async () => {
		mockSettings.gitlabUrl = 'https://gitcode.com';
		mockSettings.apiBaseUrl = 'https://gitcode.com/api/v5';
		gitlabLoader.setBotAccountUsernames(['vin_chen']);
		mockLoadAllPages.mockResolvedValueOnce([
			// The Issue author answered with the same wording; that is a human reply, so the gate
			// must not suppress the plugin's acknowledgement.
			{body: '已收到，感谢反馈，我们会尽快跟进。', author: {username: 'Partner_A'}},
		]);

		await expect(gitlabLoader.shouldSkipInternalAutoReply('docs', 16, 'partner_a')).resolves.toBe(false);
	});

	it('resolves the token accounts from every pooled token with GET /user', async () => {
		mockSettings.gitlabUrl = 'https://gitcode.com';
		mockSettings.apiBaseUrl = 'https://gitcode.com/api/v5';
		mockSettings.gitlabReadTokens = ['token-b'];
		mockLoadWithToken
			.mockResolvedValueOnce({login: ' Vin_Chen '})
			.mockResolvedValueOnce({login: 'AI-Bot'});

		try {
			const usernames = await gitlabLoader.resolveBotAccountUsernames();

			// Trimmed and lowercased so a host that echoes the login in another case still matches.
			expect([...usernames].sort()).toEqual(['ai-bot', 'vin_chen']);
			// Pinned per token, not through the pooled rotation: asking both through the pool would
			// answer with whichever account had the earliest slot and miss the other one.
			expect(mockLoadWithToken).toHaveBeenNthCalledWith(1, 'https://gitcode.com/api/v5/user', 'test-token');
			expect(mockLoadWithToken).toHaveBeenNthCalledWith(2, 'https://gitcode.com/api/v5/user', 'token-b');
			expect(mockLoad).not.toHaveBeenCalled();
		} finally {
			mockSettings.gitlabReadTokens = [];
		}
	});

	it('fails the token account resolution when an account cannot be named', async () => {
		mockSettings.gitlabUrl = 'https://gitcode.com';
		mockSettings.apiBaseUrl = 'https://gitcode.com/api/v5';
		mockSettings.gitlabReadTokens = ['token-b'];
		mockLoadWithToken
			.mockResolvedValueOnce({login: 'vin_chen'})
			.mockRejectedValueOnce(new Error('401 Unauthorized'));

		try {
			// One unknown account would silently change the robot rule for that token, so the whole
			// resolution fails and the caller keeps the content-only fallback.
			await expect(gitlabLoader.resolveBotAccountUsernames()).rejects.toThrow(/401 Unauthorized/);
		} finally {
			mockSettings.gitlabReadTokens = [];
		}
	});

	it('loads repo issues with the GitHub repository endpoint when configured against GitHub', async () => {
		mockSettings.gitlabUrl = 'https://github.com';
		mockSettings.apiBaseUrl = 'https://api.github.com';
		mockSettings.issueFilter = '';
		mockSettings.filter = '';
		mockLoadAllPages.mockResolvedValue([]);

		await gitlabLoader.loadRepoIssues('repo-a');

		expect(mockLoadAllPages).toHaveBeenCalledWith(
			'https://api.github.com/repos/CPF-KMP-CMP/repo-a/issues?state=all',
			mockSettings.gitlabToken,
		);
	});

	it('encodes repo issue URLs before loading paginated results', async () => {
		mockSettings.gitlabUrl = 'https://gitcode.com';
		mockSettings.apiBaseUrl = 'https://gitcode.com/api/v5';
		mockSettings.orgName = 'CPF KMP/Platform';
		mockSettings.issueFilter = 'labels=needs review';
		mockLoadAllPages.mockResolvedValue([]);

		await gitlabLoader.loadRepoIssues('repo a#1');

		expect(mockLoadAllPages).toHaveBeenCalledWith(
			'https://gitcode.com/api/v5/repos/CPF%20KMP%2FPlatform/repo%20a%231/issues?labels=needs%20review&state=all',
			mockSettings.gitlabToken,
		);
	});

	it('replaces a configured state filter with state=all while preserving other parameters', () => {
		mockSettings.gitlabUrl = 'https://gitcode.com';
		mockSettings.apiBaseUrl = 'https://gitcode.com/api/v5';
		mockSettings.issueFilter = 'state=opened&labels=needs review';

		expect(gitlabLoader.getRepoIssuesUrl('repo-a')).toBe(
			'https://gitcode.com/api/v5/repos/CPF-KMP-CMP/repo-a/issues?state=all&labels=needs%20review',
		);
	});

	it('loads organization repositories with the paginated API helper', async () => {
		mockSettings.gitlabUrl = 'https://gitcode.com';
		mockSettings.apiBaseUrl = 'https://gitcode.com/api/v5';
		mockLoadAllPages.mockResolvedValueOnce([
			{path: 'repo-a', name: 'repo-a'},
		] as any);

		const repos = await gitlabLoader.loadOrgRepos();

		expect(repos).toEqual([{path: 'repo-a', name: 'repo-a'}]);
		expect(mockLoadAllPages).toHaveBeenCalledWith(
			'https://gitcode.com/api/v5/orgs/CPF-KMP-CMP/repos',
			mockSettings.gitlabToken,
		);
	});

	it('loads organization repositories from the GitLab group projects endpoint on v4', async () => {
		mockSettings.gitlabUrl = 'https://gitlab.example.com';
		mockSettings.apiBaseUrl = 'https://gitlab.example.com/api/v4';
		mockSettings.syncAllOrgRepos = true;
		mockLoadAllPages.mockResolvedValueOnce([
			{path: 'repo-a', name: 'repo-a'},
		] as any);

		await gitlabLoader.loadOrgRepos();

		expect(mockLoadAllPages).toHaveBeenCalledWith(
			'https://gitlab.example.com/api/v4/groups/CPF-KMP-CMP/projects',
			mockSettings.gitlabToken,
		);
	});

	it('loads organization repositories from the GitHub org repos endpoint', async () => {
		mockSettings.gitlabUrl = 'https://github.com';
		mockSettings.apiBaseUrl = 'https://api.github.com';
		mockLoadAllPages.mockResolvedValueOnce([
			{name: 'repo-a'},
		] as any);

		await gitlabLoader.loadOrgRepos();

		expect(mockLoadAllPages).toHaveBeenCalledWith(
			'https://api.github.com/orgs/CPF-KMP-CMP/repos',
			mockSettings.gitlabToken,
		);
	});

	it('returns configured repo list when syncAllOrgRepos is disabled', async () => {
		mockSettings.repoList = ['repo-a', 'repo-b'];
		mockSettings.syncAllOrgRepos = false;

		const repoNames = await gitlabLoader.resolveRepoNames();

		expect(repoNames).toEqual(['repo-a', 'repo-b']);
		expect(mockLoadAllPages).not.toHaveBeenCalled();
	});

	it('resolves repo names from the organization repository list when syncAllOrgRepos is enabled', async () => {
		mockSettings.syncAllOrgRepos = true;
		mockLoadAllPages.mockResolvedValueOnce([
			{path: 'repo-a', name: 'repo-a'},
			{path: 'repo-b', name: 'repo-b'},
			{path: 'repo-a', name: 'repo-a duplicate'},
		] as any);

		const repoNames = await gitlabLoader.resolveRepoNames();

		expect(repoNames).toEqual(['repo-a', 'repo-b']);
	});

	it('skips renamed repository aliases that share a project id', async () => {
		mockSettings.syncAllOrgRepos = true;
		mockLoadAllPages.mockResolvedValueOnce([
			{id: 9299657, path: 'akinterop', name: 'akinterop'},
			{id: 9299657, path: 'mpcore-ffi', name: 'mpcore-ffi'},
			{id: '42', path: 'repo-a', name: 'repo-a'},
			{id: 42, path: 'repo-a-alias', name: 'repo-a-alias'},
		] as any);

		const repoNames = await gitlabLoader.resolveRepoNames();

		// GitCode answers both the old and the new path of a renamed repository with the same
		// project id (mpcore-ffi → akinterop, verified live 2026-11-09); the first entry per id
		// wins so the same Issues are never synced — and counted — twice. Numeric and string ids
		// must dedup identically.
		expect(repoNames).toEqual(['akinterop', 'repo-a']);
	});

	it('lists pull requests from the repository pulls endpoint', async () => {
		mockSettings.gitlabUrl = 'https://gitcode.com';
		mockSettings.apiBaseUrl = 'https://gitcode.com/api/v5';
		mockLoadAllPages.mockResolvedValueOnce([
			{
				number: 615,
				html_url: 'https://gitcode.com/CPF-KMP-CMP/kotlin/merge_requests/615',
				title: 'fix: update common-rt',
				body: '关联 #510',
				updated_at: '2026-12-11T10:00:00+08:00',
			},
			{
				iid: 12,
				web_url: 'https://gitcode.com/CPF-KMP-CMP/kotlin/merge_requests/12',
				title: 'docs: 更新说明',
				body: '',
				updated_at: '2026-12-01T10:00:00+08:00',
			},
			{title: 'no number at all'},
		] as any);

		const pulls = await gitlabLoader.loadRepoPulls('kotlin');

		expect(pulls).toEqual([
			{
				number: 615,
				htmlUrl: 'https://gitcode.com/CPF-KMP-CMP/kotlin/merge_requests/615',
				title: 'fix: update common-rt',
				body: '关联 #510',
				updatedAt: '2026-12-11T10:00:00+08:00',
			},
			{
				number: 12,
				htmlUrl: 'https://gitcode.com/CPF-KMP-CMP/kotlin/merge_requests/12',
				title: 'docs: 更新说明',
				body: '',
				updatedAt: '2026-12-01T10:00:00+08:00',
			},
		]);
		expect(mockLoadAllPages).toHaveBeenCalledWith(
			'https://gitcode.com/api/v5/repos/CPF-KMP-CMP/kotlin/pulls?state=all',
			mockSettings.gitlabToken,
		);
	});

	it('resolves the Issues a pull request is linked to', async () => {
		mockSettings.gitlabUrl = 'https://gitcode.com';
		mockSettings.apiBaseUrl = 'https://gitcode.com/api/v5';
		mockLoadAllPages.mockResolvedValueOnce([
			{number: '510', html_url: 'https://gitcode.com/CPF-KMP-CMP/kotlin/issues/510'},
			{number: '499', html_url: 'https://gitcode.com/CPF-KMP-CMP/kotlin/issues/499'},
			{number: '510', html_url: 'https://gitcode.com/CPF-KMP-CMP/kotlin/issues/510'},
			{number: '1', html_url: 'https://gitcode.com/CPF-KMP-CMP/kotlin/pull/1'},
		] as any);

		const issueKeys = await gitlabLoader.loadPullLinkedIssueKeys('kotlin', 615);

		expect(issueKeys).toEqual(['kotlin#510', 'kotlin#499']);
		expect(mockLoadAllPages).toHaveBeenCalledWith(
			'https://gitcode.com/api/v5/repos/CPF-KMP-CMP/kotlin/pulls/615/issues',
			mockSettings.gitlabToken,
		);
	});

	it('skips pull-request linkage on GitLab v4, which has no pulls endpoint', async () => {
		mockSettings.gitlabUrl = 'https://gitlab.example.com';
		mockSettings.apiBaseUrl = 'https://gitlab.example.com/api/v4';

		expect(gitlabLoader.getRepoPullsUrl('repo-a')).toBe('');
		await expect(gitlabLoader.loadRepoPulls('repo-a')).resolves.toEqual([]);
		await expect(gitlabLoader.loadPullLinkedIssueKeys('repo-a', 1)).resolves.toEqual([]);
		expect(mockLoadAllPages).not.toHaveBeenCalled();
	});
});
