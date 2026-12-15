import {GitlabIssuesSettings} from "../../src/SettingsTab/settings-types";
import {
	detectGitHost,
	DEFAULT_SETTINGS,
	getGitlabApiVersion,
	getHostDocumentation,
	getSettingsUi,
	normalizeSettings,
	resolveGitlabApiBaseUrl,
	settings,
} from "../../src/SettingsTab/settings";

describe('DEFAULT_SETTINGS', () => {
	it('should have the correct default values', () => {
		const expectedDefaults: Omit<GitlabIssuesSettings, 'gitlabApiUrl'> = {
			gitlabUrl: 'https://gitcode.com',
			gitlabToken: '',
			gitlabReadTokens: [],
			uiLanguage: 'en',
			gitlabIssuesLevel: 'personal',
			apiBaseUrl: 'https://gitcode.com/api/v5',
			orgName: 'CPF-KMP-CMP',
			repoList: [],
			syncAllOrgRepos: false,
			gitlabAppId: '',
			internalUserWhitelist: [],
			internalMemberDirectory: {},
			partnerMemberDirectory: {},
			issueLedgerStartMonth: '',
			issueOverdueDays: 14,
			ledgerOutputs: 'both',
			syncScope: 'incremental',
			classificationRules: {
				titlePrefixes: {
					'[BUG]': 'bug',
					'[需求]': 'requirement',
					'[feature]': 'requirement',
				},
				titleKeywords: {
					'添加': 'requirement',
					'手册': 'requirement',
					'示例': 'requirement',
					'支持': 'requirement',
					'注释说明': 'requirement',
					'不易理解': 'requirement',
					'demo config': 'requirement',
					'support': 'requirement',
					'adapt': 'requirement',
					'feat(': 'requirement',
					'Implementation': 'requirement',
					'改用': 'requirement',
					'替换': 'requirement',
					'适配': 'requirement',
					'替代': 'requirement',
					'前移': 'requirement',
					'下沉': 'requirement',
					'兼容': 'requirement',
					'非兼容': 'requirement',
					'编译兼容': 'requirement',
					'零侵入': 'requirement',
					'打印模块名称': 'requirement',
					'自动化测试脚本': 'requirement',
					'fix:': 'bug',
					'fix(': 'bug',
					'failed': 'bug',
					'报错': 'bug',
					'失败': 'bug',
					'闪退': 'bug',
					'崩溃': 'bug',
					'体积偏大': 'bug',
					'UAF': 'bug',
					'修复': 'bug',
					'没有恢复': 'bug',
					'避让键盘': 'bug',
					'链接问题': 'bug',
					'安全键盘': 'bug',
					'页面上移高度不足': 'bug',
					'遮挡': 'bug',
				},
				labels: {},
			},
			templateFile: '',
			outputDir: 'GitCode Issues',
			issuesFolder: 'GitCode Issues/issues',
			metaFolder: 'GitCode Issues/meta',
			reportsFolder: 'GitCode Issues/reports',
			issueFilter: '',
			filter: '',
			generateDailyReports: true,
			showIcon: false,
			purgeIssues: false,
			refreshOnStartup: true,
		localNewIssueNotifications: true,
		feishuWebhookUrl: '',
		internalIssueAutoReplyEnabled: false,
		internalIssueAutoReplyTemplate: '已收到，感谢反馈，我们会尽快跟进。',
		internalIssueAutoReplyDelayHours: 24,
		intervalOfRefresh: '15',
		};

		expect(DEFAULT_SETTINGS).toEqual({...expectedDefaults, gitlabApiUrl: expect.any(Function)});
	});

	it('gitlabApiUrl should return correct API URL', () => {
		expect(DEFAULT_SETTINGS.gitlabApiUrl()).toBe('https://gitcode.com/api/v5');
	});

	it('detects the GitLab API version from the configured base URL', () => {
		expect(getGitlabApiVersion('https://gitcode.com/api/v5')).toBe('v5');
		expect(getGitlabApiVersion('https://gitlab.example.com/api/v4')).toBe('v4');
	});

	it('detects the configured host from URL settings', () => {
		expect(detectGitHost('https://github.com', 'https://api.github.com')).toBe('github');
		expect(detectGitHost('https://gitee.com', 'https://gitee.com/api/v5')).toBe('gitee');
		expect(detectGitHost('https://gitlab.example.com', 'https://gitlab.example.com/api/v4')).toBe('gitlab');
		expect(detectGitHost('https://gitcode.com', 'https://gitcode.com/api/v5')).toBe('gitcode');
	});

	it('keeps an explicit API base URL as-is when it already points at /api/v4', () => {
		expect(resolveGitlabApiBaseUrl('https://gitlab.example.com', 'https://gitlab.example.com/api/v4'))
			.toBe('https://gitlab.example.com/api/v4');
	});

	it('uses the explicit GitCode api base URL when provided', () => {
		const customSettings = {
			...DEFAULT_SETTINGS,
			gitlabUrl: 'https://gitcode.com',
			apiBaseUrl: 'https://gitcode.com/api/v5',
		};

		expect(customSettings.gitlabApiUrl()).toBe('https://gitcode.com/api/v5');
	});

	it('defaults the GitCode-specific folders and report toggle', () => {
		expect(DEFAULT_SETTINGS.issuesFolder).toBe('GitCode Issues/issues');
		expect(DEFAULT_SETTINGS.metaFolder).toBe('GitCode Issues/meta');
		expect(DEFAULT_SETTINGS.reportsFolder).toBe('GitCode Issues/reports');
		expect(DEFAULT_SETTINGS.generateDailyReports).toBe(true);
		expect(DEFAULT_SETTINGS.classificationRules.labels).toEqual({});
		expect(DEFAULT_SETTINGS.classificationRules.titleKeywords).toMatchObject({
			'添加': 'requirement',
			'前移': 'requirement',
			'自动化测试脚本': 'requirement',
			'不易理解': 'requirement',
			'注释说明': 'requirement',
			'demo config': 'requirement',
			'support': 'requirement',
			'fix:': 'bug',
			'fix(': 'bug',
			'崩溃': 'bug',
			'安全键盘': 'bug',
			'页面上移高度不足': 'bug',
			'遮挡': 'bug',
		});
	});

	it('migrates the legacy external-only notification toggle without exposing a webhook default', () => {
		const normalized = normalizeSettings({
			localNewExternalIssueNotifications: false,
			feishuWebhookUrl: '  https://open.feishu.cn/hook/test  ',
		});

		expect(normalized).toEqual(expect.objectContaining({
			localNewIssueNotifications: false,
			feishuWebhookUrl: 'https://open.feishu.cn/hook/test',
		}));
		expect(normalized).not.toHaveProperty('localNewExternalIssueNotifications');
	});

	it('normalizes the internal Issue auto-reply settings', () => {
		const normalized = normalizeSettings({
			internalIssueAutoReplyEnabled: true,
			internalIssueAutoReplyTemplate: '  收到 {{repo}}#{{iid}}  ',
			internalIssueAutoReplyDelayHours: 12,
		});

		expect(normalized.internalIssueAutoReplyEnabled).toBe(true);
		expect(normalized.internalIssueAutoReplyTemplate).toBe('收到 {{repo}}#{{iid}}');
		expect(normalized.internalIssueAutoReplyDelayHours).toBe(12);
		expect(normalizeSettings({internalIssueAutoReplyDelayHours: -1}).internalIssueAutoReplyDelayHours).toBe(24);
	});
});

describe('settings', () => {
	it('migrates legacy filter into issueFilter when issueFilter is missing', () => {
		const normalized = normalizeSettings({
			filter: 'due_date=month',
		});

		expect(normalized.issueFilter).toBe('due_date=month');
		expect(normalized.filter).toBe('due_date=month');
	});

	it('prefers explicit issueFilter over legacy filter', () => {
		const normalized = normalizeSettings({
			issueFilter: 'state=opened',
			filter: 'due_date=month',
		});

		expect(normalized.issueFilter).toBe('state=opened');
		expect(normalized.filter).toBe('state=opened');
	});

	it('keeps explicit empty issueFilter and clears legacy filter', () => {
		const normalized = normalizeSettings({
			issueFilter: '',
			filter: 'due_date=month',
		});

		expect(normalized.issueFilter).toBe('');
		expect(normalized.filter).toBe('');
	});

	it('normalizes the internal member directory to string account-to-name mappings', () => {
		const normalized = normalizeSettings({
			internalMemberDirectory: {
				' Dev_A ': ' 开发甲 ',
				invalid: 123 as any,
				'': 'ignored',
			},
		});

		expect(normalized.internalMemberDirectory).toEqual({Dev_A: '开发甲'});
	});

	it('normalizes the partner member directory to string account-to-partner mappings', () => {
		const normalized = normalizeSettings({
			partnerMemberDirectory: {
				' justciffer ': ' 卓易 ',
				invalid: 123 as any,
				'': 'ignored',
			},
		});

		expect(normalized.partnerMemberDirectory).toEqual({justciffer: '卓易'});
		expect(normalizeSettings({}).partnerMemberDirectory).toEqual({});
	});

	it('normalizes extra read-only tokens and drops copies of the primary token', () => {
		expect(normalizeSettings({gitlabToken: 'token-primary'}).gitlabReadTokens).toEqual([]);
		expect(normalizeSettings({gitlabToken: ' token-primary '}).gitlabReadTokens).toEqual([]);

		expect(normalizeSettings({
			gitlabToken: 'token-primary',
			gitlabReadTokens: [' token-a ', 'token-primary', '', 'token-a', 42 as any],
		}).gitlabReadTokens).toEqual(['token-a']);

		expect(normalizeSettings({
			gitlabToken: 'token-primary',
			gitlabReadTokens: 'token-a, token-b\ntoken-primary\n\ntoken-b' as any,
		}).gitlabReadTokens).toEqual(['token-a', 'token-b']);

		expect(normalizeSettings({gitlabReadTokens: {token: 'ignored'} as any}).gitlabReadTokens).toEqual([]);
	});

	it('accepts a positive overdue threshold and falls back to 14 days', () => {
		expect(normalizeSettings({issueOverdueDays: 7}).issueOverdueDays).toBe(7);
		expect(normalizeSettings({issueOverdueDays: 0}).issueOverdueDays).toBe(14);
		expect(normalizeSettings({issueOverdueDays: -3}).issueOverdueDays).toBe(14);
		expect(normalizeSettings({}).issueOverdueDays).toBe(14);
	});

	it('accepts a valid issue ledger start month and rejects invalid values', () => {
		expect(normalizeSettings({issueLedgerStartMonth: '2026-05'}).issueLedgerStartMonth).toBe('2026-05');
		expect(normalizeSettings({issueLedgerStartMonth: '2026-5'}).issueLedgerStartMonth).toBe('');
		expect(normalizeSettings({issueLedgerStartMonth: '2026-13'}).issueLedgerStartMonth).toBe('');
	});

	it('defaults the ledger output and sync scope switches', () => {
		// 用户 2026-12-14：默认保持既有行为 —— 两份台账都写、只做增量扫描。
		expect(DEFAULT_SETTINGS.ledgerOutputs).toBe('both');
		expect(DEFAULT_SETTINGS.syncScope).toBe('incremental');
		expect(normalizeSettings({}).ledgerOutputs).toBe('both');
		expect(normalizeSettings({}).syncScope).toBe('incremental');
	});

	it('accepts every allowed ledger output and sync scope value', () => {
		expect(normalizeSettings({ledgerOutputs: 'both'}).ledgerOutputs).toBe('both');
		expect(normalizeSettings({ledgerOutputs: 'ws2'}).ledgerOutputs).toBe('ws2');
		expect(normalizeSettings({ledgerOutputs: 'legacy'}).ledgerOutputs).toBe('legacy');
		expect(normalizeSettings({syncScope: 'incremental'}).syncScope).toBe('incremental');
		expect(normalizeSettings({syncScope: 'full'}).syncScope).toBe('full');
	});

	it('falls back to the defaults instead of throwing for an unknown ledger output or sync scope', () => {
		// A stale or hand-edited settings.json must never be able to break every sync.
		expect(normalizeSettings({ledgerOutputs: 'ws1'} as never).ledgerOutputs).toBe('both');
		expect(normalizeSettings({ledgerOutputs: ''} as never).ledgerOutputs).toBe('both');
		expect(normalizeSettings({ledgerOutputs: null} as never).ledgerOutputs).toBe('both');
		expect(normalizeSettings({ledgerOutputs: 29} as never).ledgerOutputs).toBe('both');
		expect(normalizeSettings({syncScope: 'weekly'} as never).syncScope).toBe('incremental');
		expect(normalizeSettings({syncScope: ''} as never).syncScope).toBe('incremental');
		expect(normalizeSettings({syncScope: true} as never).syncScope).toBe('incremental');
	});

	it('exposes the ledger output switch in both languages', () => {
		expect(getSettingsUi('en').dropdowns).toContainEqual({
			title: 'Ledger Output',
			description: 'Which Excel ledgers a sync writes: both, only 工作表2 (29 columns), or only the legacy 18-column ledger.',
			options: {
				both: 'Both workbooks',
				ws2: 'Only 工作表2 (29 columns)',
				legacy: 'Only the legacy ledger (18 columns)',
			},
			value: 'ledgerOutputs',
		});
		expect(getSettingsUi('zh-CN').dropdowns).toContainEqual({
			title: '台账产出',
			description: '每轮同步写哪几份 Excel 台账：两份都写、只写工作表2（29 列），或只写旧版 18 列台账。',
			options: {
				both: '两份都写',
				ws2: '只写新表（工作表2 · 29 列）',
				legacy: '只写旧表（18 列）',
			},
			value: 'ledgerOutputs',
		});
	});

	it('exposes the sync scope switch in both languages and warns that full is slow', () => {
		expect(getSettingsUi('en').dropdowns).toContainEqual({
			title: 'Sync Scope',
			description: 'Incremental only re-reads the comment timeline of Issues that changed or went stale. Full re-scans every Issue instead and is very slow: roughly 40 minutes with two tokens.',
			options: {
				incremental: 'Incremental (only changed Issues)',
				full: 'Full (re-scan every Issue comment timeline)',
			},
			value: 'syncScope',
		});
		const zhSyncScope = getSettingsUi('zh-CN').dropdowns.find((dropdown) => dropdown.value === 'syncScope');
		expect(zhSyncScope).toEqual({
			title: '同步范围',
			description: '「增量」只重扫有变化或已过期的 issue 的评论时间线；「全量」强制把所有 issue 的评论时间线重扫一遍，非常慢 —— 两个令牌约 40 分钟。',
			options: {
				incremental: '增量（只处理有变化的）',
				full: '全量（重扫所有 issue 的评论时间线）',
			},
			value: 'syncScope',
		});
		// 全量很慢这件事必须写在设置项说明里（用户 2026-12-14 明确要求）。
		expect(zhSyncScope?.description ?? '').toContain('约 40 分钟');
	});

	it('deep-merges classification rules so saved overrides keep new default keyword rules', () => {
		const normalized = normalizeSettings({
			classificationRules: {
				titlePrefixes: {
					'[Task]': 'requirement',
				},
				labels: {
					bug: 'bug',
				},
			},
		});

		expect(normalized.classificationRules.titlePrefixes).toEqual({
			'[BUG]': 'bug',
			'[需求]': 'requirement',
			'[feature]': 'requirement',
			'[Task]': 'requirement',
		});
		expect(normalized.classificationRules.labels).toEqual({
			bug: 'bug',
		});
		expect(normalized.classificationRules.titleKeywords).toMatchObject({
			'添加': 'requirement',
			'前移': 'requirement',
			'自动化测试脚本': 'requirement',
			'不易理解': 'requirement',
			'注释说明': 'requirement',
			'demo config': 'requirement',
			'support': 'requirement',
			'fix:': 'bug',
			'fix(': 'bug',
			'崩溃': 'bug',
			'安全键盘': 'bug',
			'页面上移高度不足': 'bug',
			'遮挡': 'bug',
		});
	});

	it('should have the correct title', () => {
		expect(settings.title).toBe('IssueTracker Configuration');
	});

	it('defaults uiLanguage to English', () => {
		expect(DEFAULT_SETTINGS.uiLanguage).toBe('en');
	});

	it('returns Chinese settings copy when requested', () => {
		const zhSettings = getSettingsUi('zh-CN');

		expect(zhSettings.title).toBe('IssueTracker 配置');
		expect(zhSettings.languageSetting).toEqual({
			title: '界面语言',
			description: '选择当前设置页的显示语言。',
			options: {
				en: 'English',
				'zh-CN': '中文',
			},
		});
		expect(zhSettings.dropdowns[1]).toEqual({
			title: '兼容模式范围',
			description: '兼容原始单接口导入路径的旧设置。',
			options: { personal: '个人', project: '项目', group: '组织' },
			value: 'gitlabIssuesLevel',
		});
		expect(zhSettings.getGitlabIssuesLevel('project', 'gitcode')).toEqual({
			title: '仓库',
			url: 'https://docs.gitcode.com/en/docs/repos/',
		});
		expect(zhSettings.getGitlabIdSettingName('仓库')).toBe('设置仓库标识');
		expect(zhSettings.getGitlabIdLinkText('仓库')).toBe('打开仓库文档。');
		expect(zhSettings.moreInformationTitle).toBe('参考文档');
		expect(zhSettings.getGitlabDocumentation('gitcode')).toEqual({
			title: '查看 GitCode issues API 文档',
			url: 'https://docs.gitcode.com/en/docs/repos/issues/',
		});
	});

	it('should have the correct setting inputs', () => {
		const expectedSettingInputs = [
			{
				title: 'Git Host URL',
				description: 'Base URL for the Git host you want to sync from.',
				placeholder: 'https://gitcode.com',
				value: 'gitlabUrl',
			},
			{
				title: 'API Base URL',
				description: 'Override the host API base URL when needed.',
				placeholder: 'https://gitcode.com/api/v5',
				value: 'apiBaseUrl',
			},
			{
				title: 'Personal Access Token',
				description: 'Create a personal access token for the configured host and enter it here.',
				placeholder: 'Token',
				value: 'gitlabToken',
			},
			{
				title: 'Additional Read-only Tokens',
				description: 'One token per line. Read requests are spread across these tokens, each paced against its own rate-limit budget; comments are always posted with the personal access token above.',
				placeholder: 'token-a\ntoken-b',
				value: 'gitlabReadTokens',
				modifier: 'stringArray',
				inputType: 'textarea',
			},
			{
				title: 'Legacy Template File',
				description: 'Optional Obsidian note path used by the legacy compatibility importer.',
				placeholder: 'your-template-file.md',
				value: 'templateFile',
			},
			{
				title: 'Output Folder',
				description: 'Root folder for generated issue notes, metadata, and reports.',
				placeholder: 'GitCode Issues',
				value: 'outputDir',
				modifier: 'normalizePath',
			},
			{
				title: 'Organization Name',
				description: 'The organization, owner, or group that owns the repositories.',
				placeholder: 'CPF-KMP-CMP',
				value: 'orgName',
			},
			{
				title: 'Repository List',
				description: 'One repository per line. Ignored when syncing all organization repositories.',
				placeholder: 'repo-a\nrepo-b',
				value: 'repoList',
				modifier: 'stringArray',
				inputType: 'textarea',
			},
			{
				title: 'Internal User Whitelist',
				description: 'One internal username per line.',
				placeholder: 'alice\nbob',
				value: 'internalUserWhitelist',
				modifier: 'stringArray',
				inputType: 'textarea',
			},
			{
				title: 'Internal Member Directory',
				description: 'Authoritative GitCode account-to-name mapping for ledgers, reports, and roster-gap review. Listed accounts are confirmed internal.',
				placeholder: '{\n  "alice": "Alice"\n}',
				value: 'internalMemberDirectory',
				modifier: 'json',
				inputType: 'textarea',
			},
			{
				title: 'Partner Source Directory',
				description: 'GitCode account-to-partner mapping for the ledger "Issue来源方" column. Matched authors are labeled with the partner name (e.g. 卓易) instead of 内部/外部伙伴. Internal whitelists and auto-reply behavior are unaffected.',
				placeholder: '{\n  "alice": "Acme"\n}',
				value: 'partnerMemberDirectory',
				modifier: 'json',
				inputType: 'textarea',
			},
			{
				title: 'Issue Ledger Start Month',
				description: 'Only include issues created in this month or later. Use YYYY-MM; leave empty to include all dates.',
				placeholder: '2026-07',
				value: 'issueLedgerStartMonth',
			},
			{
				title: 'Issue Overdue Threshold (days)',
				description: 'An open Issue is marked overdue in the Excel ledger once no reply from someone other than the author landed within this many days. Bot acknowledgements count as replies; an Issue nobody (bot included) ever replied to counts from its creation time. Defaults to 14.',
				placeholder: '14',
				value: 'issueOverdueDays',
				modifier: 'number',
				inputType: 'number',
			},
			{
				title: 'Classification Rules',
				description: 'JSON object that controls issue classification.',
				placeholder: '{\n  "titlePrefixes": {\n    "[BUG]": "bug"\n  },\n  "titleKeywords": {\n    "添加": "requirement"\n  },\n  "labels": {}\n}',
				value: 'classificationRules',
				modifier: 'json',
				inputType: 'textarea',
			},
			{
				title: 'Issues Folder',
				description: 'Path to the folder that stores issue notes.',
				placeholder: 'GitCode Issues/issues',
				value: 'issuesFolder',
				modifier: 'normalizePath',
			},
			{
				title: 'Meta Folder',
				description: 'Path to the folder that stores sync metadata.',
				placeholder: 'GitCode Issues/meta',
				value: 'metaFolder',
				modifier: 'normalizePath',
			},
			{
				title: 'Reports Folder',
				description: 'Path to the folder that stores generated reports.',
				placeholder: 'GitCode Issues/reports',
				value: 'reportsFolder',
				modifier: 'normalizePath',
			},
			{
				title: 'Issues Filter',
				description: 'Raw query string appended to issue list endpoints for the configured host.',
				placeholder: '',
				value: 'issueFilter',
			},
			{
				title: 'Feishu Bot Webhook',
				description: 'Optional group-bot webhook for newly discovered external Issues. Internal Issues are never sent to Feishu. Leave empty to keep notifications local.',
				placeholder: 'https://open.feishu.cn/open-apis/bot/v2/hook/...',
				value: 'feishuWebhookUrl',
				inputType: 'password',
			},
			{
				title: 'Internal Issue auto-reply template',
				description: 'Used once when an internal Issue remains open and has no non-author comment after the configured delay from creation. Supported placeholders: {{repo}}, {{iid}}, {{title}}, {{author}}, {{authorUsername}}, {{url}}, {{createdAt}}.',
				placeholder: '已收到，感谢反馈，我们会尽快跟进。',
				value: 'internalIssueAutoReplyTemplate',
				inputType: 'textarea',
			},
			{
				title: 'Internal Issue auto-reply delay (hours)',
				description: 'Wait this many hours after Issue creation before replying when no non-author comment exists. Use 0 to reply on the next successful sync.',
				placeholder: '24',
				value: 'internalIssueAutoReplyDelayHours',
				modifier: 'number',
				inputType: 'number',
			},
		];

		expect(settings.settingInputs).toEqual(expectedSettingInputs);
	});

	it('exposes the internal member directory in Chinese settings', () => {
		expect(getSettingsUi('zh-CN').settingInputs).toContainEqual({
			title: '内部成员目录',
			description: '用于台账、日报和名单待补全报告的权威 GitCode 账号到姓名映射，目录中的账号均视为已确认内部人员。',
			placeholder: '{\n  "alice": "Alice"\n}',
			value: 'internalMemberDirectory',
			modifier: 'json',
			inputType: 'textarea',
		});
	});

	it('exposes the extra read-only token pool in Chinese settings', () => {
		expect(getSettingsUi('zh-CN').settingInputs).toContainEqual({
			title: '额外只读令牌（每行一个）',
			description: '读请求与发评论都会在这些令牌之间轮流发出，每个令牌各自按自己的限流配额排队；「已收到」可能由其中任一账号发出（识别按内容，不看账号）。',
			placeholder: 'token-a\ntoken-b',
			value: 'gitlabReadTokens',
			modifier: 'stringArray',
			inputType: 'textarea',
		});
	});

	it('exposes the partner member directory in Chinese settings', () => {
		expect(getSettingsUi('zh-CN').settingInputs).toContainEqual({
			title: '伙伴来源目录',
			description: 'GitCode 账号到伙伴公司的映射，用于台账「Issue来源方」列：命中的作者显示为伙伴名（如「卓易」），不再显示内部/外部伙伴。不影响内部白名单与自动回复等既有判定。',
			placeholder: '{\n  "alice": "卓易"\n}',
			value: 'partnerMemberDirectory',
			modifier: 'json',
			inputType: 'textarea',
		});
	});

	it('should expose the language selector config', () => {
		expect(settings.languageSetting).toEqual({
			title: 'Interface Language',
			description: 'Choose the display language for this settings page.',
			options: {
				en: 'English',
				'zh-CN': '中文',
			},
		});
	});

	it('should have the correct dropdowns', () => {
		const expectedDropdowns = [
			{
				title: 'Refresh Rate',
				description: 'How often IssueTracker should refresh issues.',
				options: { off: 'off', '15': '15', '30': '30', '45': '45', '60': '60', '120': '120' },
				value: 'intervalOfRefresh',
			},
			{
				title: 'Legacy API Scope',
				description: 'Compatibility mode for the original single-endpoint importer.',
				options: { personal: 'Personal', project: 'Project', group: 'Group' },
				value: 'gitlabIssuesLevel',
			},
			{
				title: 'Ledger Output',
				description: 'Which Excel ledgers a sync writes: both, only 工作表2 (29 columns), or only the legacy 18-column ledger.',
				options: {
					both: 'Both workbooks',
					ws2: 'Only 工作表2 (29 columns)',
					legacy: 'Only the legacy ledger (18 columns)',
				},
				value: 'ledgerOutputs',
			},
			{
				title: 'Sync Scope',
				description: 'Incremental only re-reads the comment timeline of Issues that changed or went stale. Full re-scans every Issue instead and is very slow: roughly 40 minutes with two tokens.',
				options: {
					incremental: 'Incremental (only changed Issues)',
					full: 'Full (re-scan every Issue comment timeline)',
				},
				value: 'syncScope',
			},
		];

		expect(settings.dropdowns).toEqual(expectedDropdowns);
	});

	it('should have the correct checkBoxInputs', () => {
		const expectedCheckBoxInputs = [
			{
				title: 'Purge generated issues that are no longer returned by the configured host?',
				value: 'purgeIssues',
			},
				{
					title: 'Show the manual sync icon in the left ribbon?',
					value: 'showIcon',
				},
			{
				title: 'Refresh issues on startup?',
				value: 'refreshOnStartup',
			},
			{
				title: 'Show local notifications for new Issues?',
				value: 'localNewIssueNotifications',
			},
			{
				title: 'Automatically reply once to internal Issues after their configured delay?',
				value: 'internalIssueAutoReplyEnabled',
			},
				{
					title: 'Generate daily reports?',
					value: 'generateDailyReports',
				},
				{
					title: 'Sync all organization repositories?',
					value: 'syncAllOrgRepos',
				},
			];

		expect(settings.checkBoxInputs).toEqual(expectedCheckBoxInputs);
	});

	it('should correctly return IssueTracker scope information', () => {
		expect(settings.getGitlabIssuesLevel('group', 'gitcode')).toEqual({
			title: 'Organization',
			url: 'https://docs.gitcode.com/en/docs/orgs/',
		});

		expect(settings.getGitlabIssuesLevel('project', 'gitcode')).toEqual({
			title: 'Repository',
			url: 'https://docs.gitcode.com/en/docs/repos/',
		});
	});

	it('should have the correct Gitlab documentation information', () => {
		expect(settings.getGitlabDocumentation('gitcode')).toEqual({
			title: 'View the GitCode issues API documentation',
			url: 'https://docs.gitcode.com/en/docs/repos/issues/',
		});
	});

	it('returns host-specific documentation links for GitHub', () => {
		expect(getHostDocumentation('github')).toEqual({
			repoScopeUrl: 'https://docs.github.com/en/rest/repos/repos?apiVersion=2022-11-28#list-organization-repositories',
			groupScopeUrl: 'https://docs.github.com/en/rest/repos/repos?apiVersion=2022-11-28#list-organization-repositories',
			issuesApiUrl: 'https://docs.github.com/en/rest/issues/issues?apiVersion=2022-11-28#list-repository-issues',
			displayName: 'GitHub',
		});
		expect(settings.getGitlabDocumentation('github')).toEqual({
			title: 'View the GitHub issues API documentation',
			url: 'https://docs.github.com/en/rest/issues/issues?apiVersion=2022-11-28#list-repository-issues',
		});
	});
});
