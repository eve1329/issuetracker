import {GitlabIssuesSettings, LedgerOutputs, SettingsTab, SupportedGitHost, SyncScope, UiLanguage} from "./settings-types";
import {
	DEFAULT_INTERNAL_ISSUE_AUTO_REPLY_DELAY_HOURS,
	DEFAULT_INTERNAL_ISSUE_AUTO_REPLY_TEMPLATE,
	normalizeInternalIssueAutoReplyDelayHours,
} from '../Notifications/internal-issue-auto-reply';
import {DEFAULT_ISSUE_OVERDUE_DAYS, normalizeIssueOverdueDays} from '../Issues/issue-overdue';

export function detectGitHost(gitlabUrl: string, apiBaseUrl?: string): SupportedGitHost {
	const combined = `${gitlabUrl} ${apiBaseUrl ?? ''}`.toLowerCase();

	if (combined.includes('github.com') || combined.includes('api.github.com')) {
		return 'github';
	}

	if (combined.includes('gitee.com')) {
		return 'gitee';
	}

	if (combined.includes('gitcode.com')) {
		return 'gitcode';
	}

	if (combined.includes('gitlab')) {
		return 'gitlab';
	}

	return 'unknown';
}

interface HostDocumentation {
	repoScopeUrl: string;
	groupScopeUrl: string;
	issuesApiUrl: string;
	displayName: string;
}

const HOST_DOCUMENTATION: Record<SupportedGitHost, HostDocumentation> = {
	gitcode: {
		repoScopeUrl: 'https://docs.gitcode.com/en/docs/repos/',
		groupScopeUrl: 'https://docs.gitcode.com/en/docs/orgs/',
		issuesApiUrl: 'https://docs.gitcode.com/en/docs/repos/issues/',
		displayName: 'GitCode',
	},
	gitlab: {
		repoScopeUrl: 'https://docs.gitlab.com/api/projects/',
		groupScopeUrl: 'https://docs.gitlab.com/api/groups/',
		issuesApiUrl: 'https://docs.gitlab.com/api/issues/',
		displayName: 'GitLab',
	},
	github: {
		repoScopeUrl: 'https://docs.github.com/en/rest/repos/repos?apiVersion=2022-11-28#list-organization-repositories',
		groupScopeUrl: 'https://docs.github.com/en/rest/repos/repos?apiVersion=2022-11-28#list-organization-repositories',
		issuesApiUrl: 'https://docs.github.com/en/rest/issues/issues?apiVersion=2022-11-28#list-repository-issues',
		displayName: 'GitHub',
	},
	gitee: {
		repoScopeUrl: 'https://gitee.com/api/v5/swagger#/getV5ReposOwnerRepoIssues',
		groupScopeUrl: 'https://gitee.com/api/v5/swagger#/getV5OrgsOrgRepos',
		issuesApiUrl: 'https://gitee.com/api/v5/swagger#/getV5ReposOwnerRepoIssues',
		displayName: 'Gitee',
	},
	unknown: {
		repoScopeUrl: 'https://docs.gitlab.com/api/projects/',
		groupScopeUrl: 'https://docs.gitlab.com/api/groups/',
		issuesApiUrl: 'https://docs.gitlab.com/api/issues/',
		displayName: 'configured host',
	},
};

export function getHostDocumentation(host: SupportedGitHost) {
	return HOST_DOCUMENTATION[host];
}

export function getGitlabApiVersion(apiBaseUrl: string): 'v4' | 'v5' {
	const normalizedApiBaseUrl = apiBaseUrl.trim().replace(/\/+$/, '');

	return /\/api\/v4(?:\/|$)/.test(normalizedApiBaseUrl) ? 'v4' : 'v5';
}

export function resolveGitlabApiBaseUrl(gitlabUrl: string, apiBaseUrl?: string): string {
	const explicitApiBaseUrl = apiBaseUrl?.trim().replace(/\/+$/, '');

	if (explicitApiBaseUrl) {
		return explicitApiBaseUrl;
	}

	return `${gitlabUrl.trim().replace(/\/+$/, '')}/api/v5`;
}

export const DEFAULT_SETTINGS: GitlabIssuesSettings = {
	gitlabUrl: 'https://gitcode.com',
	apiBaseUrl: 'https://gitcode.com/api/v5',
	gitlabToken: '',
	gitlabReadTokens: [],
	uiLanguage: 'en',
	gitlabIssuesLevel: 'personal',
	orgName: 'CPF-KMP-CMP',
	repoList: [],
	syncAllOrgRepos: false,
	gitlabAppId: '',
	internalUserWhitelist: [],
	internalMemberDirectory: {},
	partnerMemberDirectory: {},
	issueLedgerStartMonth: '',
	issueOverdueDays: DEFAULT_ISSUE_OVERDUE_DAYS,
	ledgerOutputs: 'both',
	syncScope: 'incremental',
	classificationRules: {
		titlePrefixes: {
			'[BUG]': 'bug',
			'[需求]': 'requirement',
			'[feature]': 'requirement',
		},
		titleKeywords: {
			'fix(': 'bug',
			'fix:': 'bug',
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
			'添加': 'requirement',
			'手册': 'requirement',
			'示例': 'requirement',
			'支持': 'requirement',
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
			'注释说明': 'requirement',
			'不易理解': 'requirement',
			'demo config': 'requirement',
			'打印模块名称': 'requirement',
			'自动化测试脚本': 'requirement',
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
	internalIssueAutoReplyTemplate: DEFAULT_INTERNAL_ISSUE_AUTO_REPLY_TEMPLATE,
	internalIssueAutoReplyDelayHours: DEFAULT_INTERNAL_ISSUE_AUTO_REPLY_DELAY_HOURS,
	intervalOfRefresh: "15",
	gitlabApiUrl(): string {
		return resolveGitlabApiBaseUrl(this.gitlabUrl, this.apiBaseUrl);
	}
};

type PersistedSettings = Partial<GitlabIssuesSettings> & {
	localNewExternalIssueNotifications?: unknown;
};

export function normalizeSettings(loadedData?: PersistedSettings): GitlabIssuesSettings {
	const rawData = loadedData ?? {};
	const legacyLocalNewExternalIssueNotifications = rawData.localNewExternalIssueNotifications;
	const canonicalData = {...rawData};
	delete canonicalData.localNewExternalIssueNotifications;
	const mergedSettings = Object.assign({}, DEFAULT_SETTINGS, canonicalData);
	const hasExplicitIssueFilter = Object.prototype.hasOwnProperty.call(rawData, 'issueFilter');
	const canonicalFilter = hasExplicitIssueFilter
		? rawData.issueFilter ?? ''
		: rawData.filter ?? DEFAULT_SETTINGS.issueFilter;
	const rawClassificationRules = rawData.classificationRules;
	const internalMemberDirectory = normalizeInternalMemberDirectory(rawData.internalMemberDirectory);
	const partnerMemberDirectory = normalizeInternalMemberDirectory(rawData.partnerMemberDirectory);
	const issueLedgerStartMonth = normalizeIssueLedgerStartMonth(rawData.issueLedgerStartMonth);
	const issueOverdueDays = normalizeIssueOverdueDays(rawData.issueOverdueDays);
	const ledgerOutputs = normalizeLedgerOutputs(rawData.ledgerOutputs);
	const syncScope = normalizeSyncScope(rawData.syncScope);
	const gitlabReadTokens = normalizeReadTokens(rawData.gitlabReadTokens, mergedSettings.gitlabToken);
	const localNewIssueNotifications = typeof rawData.localNewIssueNotifications === 'boolean'
		? rawData.localNewIssueNotifications
		: typeof legacyLocalNewExternalIssueNotifications === 'boolean'
			? legacyLocalNewExternalIssueNotifications
			: DEFAULT_SETTINGS.localNewIssueNotifications;
	const feishuWebhookUrl = typeof rawData.feishuWebhookUrl === 'string'
		? rawData.feishuWebhookUrl.trim()
		: '';
	const internalIssueAutoReplyEnabled = typeof rawData.internalIssueAutoReplyEnabled === 'boolean'
		? rawData.internalIssueAutoReplyEnabled
		: DEFAULT_SETTINGS.internalIssueAutoReplyEnabled;
	const internalIssueAutoReplyTemplate = typeof rawData.internalIssueAutoReplyTemplate === 'string'
		? rawData.internalIssueAutoReplyTemplate.trim()
		: DEFAULT_SETTINGS.internalIssueAutoReplyTemplate;
	const internalIssueAutoReplyDelayHours = normalizeInternalIssueAutoReplyDelayHours(rawData.internalIssueAutoReplyDelayHours);
	const classificationRules = {
		titlePrefixes: {
			...DEFAULT_SETTINGS.classificationRules.titlePrefixes,
			...(rawClassificationRules?.titlePrefixes ?? {}),
		},
		titleKeywords: {
			...DEFAULT_SETTINGS.classificationRules.titleKeywords,
			...(rawClassificationRules?.titleKeywords ?? {}),
		},
		labels: {
			...DEFAULT_SETTINGS.classificationRules.labels,
			...(rawClassificationRules?.labels ?? {}),
		},
	};

	return {
		...mergedSettings,
		internalMemberDirectory,
		partnerMemberDirectory,
		gitlabReadTokens,
		issueLedgerStartMonth,
		issueOverdueDays,
		ledgerOutputs,
		syncScope,
		classificationRules,
		localNewIssueNotifications,
		feishuWebhookUrl,
		internalIssueAutoReplyEnabled,
		internalIssueAutoReplyTemplate,
		internalIssueAutoReplyDelayHours,
		issueFilter: canonicalFilter,
		filter: canonicalFilter,
	};
}

function normalizeIssueLedgerStartMonth(value: unknown) {
	const startMonth = typeof value === 'string' ? value.trim() : '';
	return /^\d{4}-(0[1-9]|1[0-2])$/.test(startMonth) ? startMonth : '';
}

/**
 * An unknown or missing value falls back to writing both ledgers instead of throwing: a bad
 * persisted value must never be able to break every sync.
 */
function normalizeLedgerOutputs(value: unknown): LedgerOutputs {
	return value === 'ws2' || value === 'legacy' || value === 'both' ? value : DEFAULT_SETTINGS.ledgerOutputs;
}

/** An unknown or missing value falls back to the incremental (cheap) default, never to 'full'. */
function normalizeSyncScope(value: unknown): SyncScope {
	return value === 'full' || value === 'incremental' ? value : DEFAULT_SETTINGS.syncScope;
}

/**
 * Extra read-only tokens. Accepts an array or a comma/newline separated string, trims
 * entries, drops empties and duplicates, and removes any copy of the primary token so the
 * same account is never counted twice in the pacing pool.
 */
function normalizeReadTokens(value: unknown, primaryToken: unknown): string[] {
	const rawValues: unknown[] = Array.isArray(value)
		? value
		: typeof value === 'string'
			? value.split(/[\n,]/)
			: [];
	const primary = typeof primaryToken === 'string' ? primaryToken.trim() : '';
	const tokens: string[] = [];
	for (const rawValue of rawValues) {
		if (typeof rawValue !== 'string') {
			continue;
		}
		const token = rawValue.trim();
		if (token.length === 0 || (primary.length > 0 && token === primary) || tokens.includes(token)) {
			continue;
		}
		tokens.push(token);
	}

	return tokens;
}

function normalizeInternalMemberDirectory(directory: unknown): Record<string, string> {
	if (!directory || typeof directory !== 'object' || Array.isArray(directory)) {
		return {};
	}

	return Object.fromEntries(
		Object.entries(directory)
			.filter(([username, name]) => username.trim().length > 0 && typeof name === 'string')
			.map(([username, name]) => [username.trim(), name.trim()]),
	);
}

const SHARED_OPTIONS = {
	refreshRates: {off: "off", "15": "15", "30": "30", "45": "45", "60": "60", "120": "120"},
	scopeOptionsEn: {personal: "Personal", project: "Project", group: "Group"},
	scopeOptionsZh: {personal: "个人", project: "项目", group: "组织"},
	ledgerOutputsEn: {
		both: 'Both workbooks',
		ws2: 'Only 工作表2 (29 columns)',
		legacy: 'Only the legacy ledger (18 columns)',
	},
	ledgerOutputsZh: {
		both: '两份都写',
		ws2: '只写新表（工作表2 · 29 列）',
		legacy: '只写旧表（18 列）',
	},
	syncScopeEn: {
		incremental: 'Incremental (only changed Issues)',
		full: 'Full (re-scan every Issue comment timeline)',
	},
	syncScopeZh: {
		incremental: '增量（只处理有变化的）',
		full: '全量（重扫所有 issue 的评论时间线）',
	},
} as const;

const SETTINGS_BY_LANGUAGE: Record<UiLanguage, SettingsTab> = {
	en: {
		title: 'IssueTracker Configuration',
		languageSetting: {
			title: 'Interface Language',
			description: 'Choose the display language for this settings page.',
			options: {
				en: 'English',
				'zh-CN': '中文',
			},
		},
		settingInputs: [{
			title: 'Git Host URL',
			description: 'Base URL for the Git host you want to sync from.',
			placeholder: 'https://gitcode.com',
			value: "gitlabUrl",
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
				value: "gitlabToken"
			},
			{
				title: 'Additional Read-only Tokens',
				description: 'One token per line. Read requests are spread across these tokens, each paced against its own rate-limit budget; comments are always posted with the personal access token above.',
				placeholder: 'token-a\ntoken-b',
				value: 'gitlabReadTokens',
				modifier: 'stringArray',
				inputType: 'textarea'
			},
			{
				title: 'Legacy Template File',
				description: 'Optional Obsidian note path used by the legacy compatibility importer.',
				placeholder: 'your-template-file.md',
				value: "templateFile"
			},
			{
				title: "Output Folder",
				description: 'Root folder for generated issue notes, metadata, and reports.',
				placeholder: "GitCode Issues",
				value: "outputDir",
				modifier: "normalizePath"
			},
			{
				title: 'Organization Name',
				description: 'The organization, owner, or group that owns the repositories.',
				placeholder: 'CPF-KMP-CMP',
				value: 'orgName'
			},
			{
				title: 'Repository List',
				description: 'One repository per line. Ignored when syncing all organization repositories.',
				placeholder: 'repo-a\nrepo-b',
				value: 'repoList',
				modifier: 'stringArray',
				inputType: 'textarea'
			},
			{
				title: 'Internal User Whitelist',
				description: 'One internal username per line.',
				placeholder: 'alice\nbob',
				value: 'internalUserWhitelist',
				modifier: 'stringArray',
				inputType: 'textarea'
			},
			{
				title: 'Internal Member Directory',
				description: 'Authoritative GitCode account-to-name mapping for ledgers, reports, and roster-gap review. Listed accounts are confirmed internal.',
				placeholder: '{\n  "alice": "Alice"\n}',
				value: 'internalMemberDirectory',
				modifier: 'json',
				inputType: 'textarea'
			},
			{
				title: 'Partner Source Directory',
				description: 'GitCode account-to-partner mapping for the ledger "Issue来源方" column. Matched authors are labeled with the partner name (e.g. 卓易) instead of 内部/外部伙伴. Internal whitelists and auto-reply behavior are unaffected.',
				placeholder: '{\n  "alice": "Acme"\n}',
				value: 'partnerMemberDirectory',
				modifier: 'json',
				inputType: 'textarea'
			},
			{
				title: 'Issue Ledger Start Month',
				description: 'Only include issues created in this month or later. Use YYYY-MM; leave empty to include all dates.',
				placeholder: '2026-07',
				value: 'issueLedgerStartMonth'
			},
			{
				title: 'Issue Overdue Threshold (days)',
				description: 'An open Issue is marked overdue in the Excel ledger once no reply from someone other than the author landed within this many days. Bot acknowledgements count as replies; an Issue nobody (bot included) ever replied to counts from its creation time. Defaults to 14.',
				placeholder: String(DEFAULT_ISSUE_OVERDUE_DAYS),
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
				inputType: 'textarea'
			},
			{
				title: 'Issues Folder',
				description: 'Path to the folder that stores issue notes.',
				placeholder: 'GitCode Issues/issues',
				value: 'issuesFolder',
				modifier: 'normalizePath'
			},
			{
				title: 'Meta Folder',
				description: 'Path to the folder that stores sync metadata.',
				placeholder: 'GitCode Issues/meta',
				value: 'metaFolder',
				modifier: 'normalizePath'
			},
			{
				title: 'Reports Folder',
				description: 'Path to the folder that stores generated reports.',
				placeholder: 'GitCode Issues/reports',
				value: 'reportsFolder',
				modifier: 'normalizePath'
			},
			{
				title: "Issues Filter",
				description: 'Raw query string appended to issue list endpoints for the configured host.',
				placeholder: '',
				value: 'issueFilter'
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
				placeholder: DEFAULT_INTERNAL_ISSUE_AUTO_REPLY_TEMPLATE,
				value: 'internalIssueAutoReplyTemplate',
				inputType: 'textarea',
			},
			{
				title: 'Internal Issue auto-reply delay (hours)',
				description: 'Wait this many hours after Issue creation before replying when no non-author comment exists. Use 0 to reply on the next successful sync.',
				placeholder: String(DEFAULT_INTERNAL_ISSUE_AUTO_REPLY_DELAY_HOURS),
				value: 'internalIssueAutoReplyDelayHours',
				modifier: 'number',
				inputType: 'number',
			}
		],
		dropdowns: [{
			title: 'Refresh Rate',
			description: "How often IssueTracker should refresh issues.",
			options: SHARED_OPTIONS.refreshRates,
			value: "intervalOfRefresh",
		},
			{
				title: "Legacy API Scope",
				description: "Compatibility mode for the original single-endpoint importer.",
				options: SHARED_OPTIONS.scopeOptionsEn,
				value: "gitlabIssuesLevel"
			},
			{
				title: 'Ledger Output',
				description: 'Which Excel ledgers a sync writes: both, only 工作表2 (29 columns), or only the legacy 18-column ledger.',
				options: SHARED_OPTIONS.ledgerOutputsEn,
				value: 'ledgerOutputs',
			},
			{
				title: 'Sync Scope',
				description: 'Incremental only re-reads the comment timeline of Issues that changed or went stale. Full re-scans every Issue instead and is very slow: roughly 40 minutes with two tokens.',
				options: SHARED_OPTIONS.syncScopeEn,
				value: 'syncScope',
			}
		],
		checkBoxInputs: [{
			title: 'Purge generated issues that are no longer returned by the configured host?',
			value: "purgeIssues",
		},
			{
				title: 'Show the manual sync icon in the left ribbon?',
				value: 'showIcon',
			},
			{
				title: 'Refresh issues on startup?',
				value: 'refreshOnStartup'
			},
			{
				title: 'Show local notifications for new Issues?',
				value: 'localNewIssueNotifications'
			},
			{
				title: 'Automatically reply once to internal Issues after their configured delay?',
				value: 'internalIssueAutoReplyEnabled'
			},
			{
				title: 'Generate daily reports?',
				value: 'generateDailyReports'
			},
			{
				title: 'Sync all organization repositories?',
				value: 'syncAllOrgRepos'
			}
		],
		getGitlabIssuesLevel: (currentLevel, host) => {
			const docs = getHostDocumentation(host);
			return currentLevel === 'group'
				? {title: "Organization", url: docs.groupScopeUrl}
				: {title: "Repository", url: docs.repoScopeUrl};
		},
		getGitlabIdSettingName: (currentLevelTitle) => `Set ${currentLevelTitle} identifier`,
		getGitlabIdLinkText: (currentLevelTitle) => `Open the ${currentLevelTitle} documentation.`,
		moreInformationTitle: 'References',
		getGitlabDocumentation: (host) => {
			const docs = getHostDocumentation(host);
			return {
				title: `View the ${docs.displayName} issues API documentation`,
				url: docs.issuesApiUrl,
			};
		}
	},
	'zh-CN': {
		title: 'IssueTracker 配置',
		languageSetting: {
			title: '界面语言',
			description: '选择当前设置页的显示语言。',
			options: {
				en: 'English',
				'zh-CN': '中文',
			},
		},
		settingInputs: [{
			title: 'Git 主机地址',
			description: '需要同步的 Git 主机基础地址。',
			placeholder: 'https://gitcode.com',
			value: "gitlabUrl",
		},
			{
				title: 'API 基础地址',
				description: '需要时可覆盖当前主机 API 的基础地址。',
				placeholder: 'https://gitcode.com/api/v5',
				value: 'apiBaseUrl',
			},
			{
				title: '个人访问令牌',
				description: '在当前主机上创建 personal access token，并填写到这里。',
				placeholder: 'Token',
				value: "gitlabToken"
			},
			{
				title: '额外只读令牌（每行一个）',
				description: '读请求与发评论都会在这些令牌之间轮流发出，每个令牌各自按自己的限流配额排队；「已收到」可能由其中任一账号发出（识别按内容，不看账号）。',
				placeholder: 'token-a\ntoken-b',
				value: 'gitlabReadTokens',
				modifier: 'stringArray',
				inputType: 'textarea'
			},
			{
				title: '兼容模式模板文件',
				description: '仅供旧兼容导入流程使用的 Obsidian 模板笔记路径。',
				placeholder: 'your-template-file.md',
				value: "templateFile"
			},
			{
				title: "输出目录",
				description: '生成 issue、元数据和报告的根目录。',
				placeholder: "GitCode Issues",
				value: "outputDir",
				modifier: "normalizePath"
			},
			{
				title: '组织名称',
				description: '拥有这些仓库的组织、owner 或 group 名称。',
				placeholder: 'CPF-KMP-CMP',
				value: 'orgName'
			},
			{
				title: '仓库列表',
				description: '每行一个仓库名。开启同步全部组织仓库时会忽略这里。',
				placeholder: 'repo-a\nrepo-b',
				value: 'repoList',
				modifier: 'stringArray',
				inputType: 'textarea'
			},
			{
				title: '内部用户名白名单',
				description: '每行一个内部用户名。',
				placeholder: 'alice\nbob',
				value: 'internalUserWhitelist',
				modifier: 'stringArray',
				inputType: 'textarea'
			},
			{
				title: '内部成员目录',
				description: '用于台账、日报和名单待补全报告的权威 GitCode 账号到姓名映射，目录中的账号均视为已确认内部人员。',
				placeholder: '{\n  "alice": "Alice"\n}',
				value: 'internalMemberDirectory',
				modifier: 'json',
				inputType: 'textarea'
			},
			{
				title: '伙伴来源目录',
				description: 'GitCode 账号到伙伴公司的映射，用于台账「Issue来源方」列：命中的作者显示为伙伴名（如「卓易」），不再显示内部/外部伙伴。不影响内部白名单与自动回复等既有判定。',
				placeholder: '{\n  "alice": "卓易"\n}',
				value: 'partnerMemberDirectory',
				modifier: 'json',
				inputType: 'textarea'
			},
			{
				title: 'Issue 台账开始月份',
				description: '仅导出该月份及之后创建的 issue，格式为 YYYY-MM；留空则不过滤创建时间。修改月份会重新建立台账序号。',
				placeholder: '2026-07',
				value: 'issueLedgerStartMonth'
			},
			{
				title: 'Issue 超期天数',
				description: '台账中 open 状态的 issue，距最后一次「提问人以外的回复」（机器人「已收到」也算回复）满此天数即标记为超期；从未有任何回复（含机器人）时按创建时间起算。默认 14 天。',
				placeholder: String(DEFAULT_ISSUE_OVERDUE_DAYS),
				value: 'issueOverdueDays',
				modifier: 'number',
				inputType: 'number',
			},
			{
				title: '分类规则',
				description: '用于控制 issue 分类的 JSON 对象。',
				placeholder: '{\n  "titlePrefixes": {\n    "[BUG]": "bug"\n  },\n  "titleKeywords": {\n    "添加": "requirement"\n  },\n  "labels": {}\n}',
				value: 'classificationRules',
				modifier: 'json',
				inputType: 'textarea'
			},
			{
				title: 'Issues 目录',
				description: '存放 issue 笔记的文件夹路径。',
				placeholder: 'GitCode Issues/issues',
				value: 'issuesFolder',
				modifier: 'normalizePath'
			},
			{
				title: '元数据目录',
				description: '存放同步元数据的文件夹路径。',
				placeholder: 'GitCode Issues/meta',
				value: 'metaFolder',
				modifier: 'normalizePath'
			},
			{
				title: '报告目录',
				description: '存放生成报告的文件夹路径。',
				placeholder: 'GitCode Issues/reports',
				value: 'reportsFolder',
				modifier: 'normalizePath'
			},
			{
				title: "Issues 过滤条件",
				description: '附加到当前主机 issue 列表接口后的原始查询字符串。',
				placeholder: '',
				value: 'issueFilter'
			},
			{
				title: '飞书群机器人 Webhook',
				description: '可选。插件只会将新增外部 Issue 发送到此群机器人；内部 Issue 不会发送飞书。留空则只在本机提醒。',
				placeholder: 'https://open.feishu.cn/open-apis/bot/v2/hook/...',
				value: 'feishuWebhookUrl',
				inputType: 'password',
			},
			{
				title: '内部 Issue 自动回复模板',
				description: '内部 Issue 创建后等待设定时长；若仍为打开状态且没有非作者评论，则只回复一次。支持占位符：{{repo}}、{{iid}}、{{title}}、{{author}}、{{authorUsername}}、{{url}}、{{createdAt}}。',
				placeholder: DEFAULT_INTERNAL_ISSUE_AUTO_REPLY_TEMPLATE,
				value: 'internalIssueAutoReplyTemplate',
				inputType: 'textarea',
			},
			{
				title: '内部 Issue 自动回复延迟（小时）',
				description: 'Issue 创建后等待指定小时数；若仍无非作者评论则回复。填 0 表示下一次成功同步即可回复。',
				placeholder: String(DEFAULT_INTERNAL_ISSUE_AUTO_REPLY_DELAY_HOURS),
				value: 'internalIssueAutoReplyDelayHours',
				modifier: 'number',
				inputType: 'number',
			}
		],
		dropdowns: [{
			title: '刷新频率',
			description: "IssueTracker 拉取 issues 的频率。",
			options: SHARED_OPTIONS.refreshRates,
			value: "intervalOfRefresh",
		},
			{
				title: "兼容模式范围",
				description: "兼容原始单接口导入路径的旧设置。",
				options: SHARED_OPTIONS.scopeOptionsZh,
				value: "gitlabIssuesLevel"
			},
			{
				title: '台账产出',
				description: '每轮同步写哪几份 Excel 台账：两份都写、只写工作表2（29 列），或只写旧版 18 列台账。',
				options: SHARED_OPTIONS.ledgerOutputsZh,
				value: 'ledgerOutputs',
			},
			{
				title: '同步范围',
				description: '「增量」只重扫有变化或已过期的 issue 的评论时间线；「全量」强制把所有 issue 的评论时间线重扫一遍，非常慢 —— 两个令牌约 40 分钟。',
				options: SHARED_OPTIONS.syncScopeZh,
				value: 'syncScope',
			}
		],
		checkBoxInputs: [{
			title: '清理当前主机中已不再返回的生成 issue？',
			value: "purgeIssues",
		},
			{
				title: '在左侧边栏显示手动同步图标？',
				value: 'showIcon',
			},
			{
				title: '启动时自动刷新 issues？',
				value: 'refreshOnStartup'
			},
			{
				title: '新增 Issue 时本机提醒？',
				value: 'localNewIssueNotifications'
			},
			{
				title: '内部 Issue 在设定延迟后自动回复一次？',
				value: 'internalIssueAutoReplyEnabled'
			},
			{
				title: '生成日报？',
				value: 'generateDailyReports'
			},
			{
				title: '同步该组织下的全部仓库？',
				value: 'syncAllOrgRepos'
			}
		],
		getGitlabIssuesLevel: (currentLevel, host) => {
			const docs = getHostDocumentation(host);
			return currentLevel === 'group'
				? {title: "组织", url: docs.groupScopeUrl}
				: {title: "仓库", url: docs.repoScopeUrl};
		},
		getGitlabIdSettingName: (currentLevelTitle) => `设置${currentLevelTitle}标识`,
		getGitlabIdLinkText: (currentLevelTitle) => `打开${currentLevelTitle}文档。`,
		moreInformationTitle: '参考文档',
		getGitlabDocumentation: (host) => {
			const docs = getHostDocumentation(host);
			return {
				title: `查看 ${docs.displayName} issues API 文档`,
				url: docs.issuesApiUrl,
			};
		}
	}
};

export function getSettingsUi(language: UiLanguage): SettingsTab {
	return SETTINGS_BY_LANGUAGE[language];
}

export const settings = getSettingsUi(DEFAULT_SETTINGS.uiLanguage);
