import {NormalizedIssueNote} from '../Issues/issue-note';
import {
	buildInternalAuthorEvidenceIndex,
	findInternalIssueEvidence,
	InternalAuthorEvidence,
	normalizeInternalMemberDirectory,
	normalizeUsername,
} from '../Classification/internal-identity';
import {
	buildIssueKey,
	deduplicateIssues,
	isOnOrAfterStartMonth,
	normalizeStartMonth,
} from '../Issues/issue-scope';

export interface IssueLedgerSerialState {
	nextSerial: number;
	serialByIssueKey: Record<string, number>;
	issueStateByIssueKey?: Record<string, string>;
	startMonth?: string;
	/**
	 * Which Issues the ledger carries. `full` (current) means every Issue in scope; states written
	 * before 2026-12-14 have no scope and only carried open Issues plus previously tracked closed
	 * ones. A scope change re-allocates every serial in creation order so the sheet stays
	 * chronological from the first Issue on.
	 */
	scope?: 'tracked' | 'full';
}

export interface IssueLedgerSettings {
	internalMemberDirectory?: Record<string, string>;
	internalUserWhitelist?: string[];
	/** GitCode account -> partner label (e.g. 卓易); matched authors show this label in 内外部. */
	partnerMemberDirectory?: Record<string, string>;
	internalReferencePrefixes?: string[];
	startMonth?: string;
	/**
	 * 台账已无超期列，保留仅为兼容：sync-service 仍在传这两个字段，台账本身不再读取它们。
	 * 超期口径本身仍有使用者（其它报表/通知），只是这份 23 列台账不再承载。
	 */
	overdueDays?: number;
	/** 台账已无超期列，保留仅为兼容（同上）；不再参与任何列的计算。 */
	referenceTime?: string;
}

export interface IssueLedgerRow {
	/** Internal ordering key only — the 23-column model has no 序号 column, so it is never written. */
	serial: number;
	issueKey: string;
	/** 社区 (column A): the organization part of the Issue's project path, e.g. CPF-KMP-CMP. */
	community: string;
	repository: string;
	issueNumber: number;
	title: string;
	url: string;
	state: string;
	/** 姓名(账号)，例如 吴言(wuyan0)；没有姓名时只输出账号。 */
	creator: string;
	/** 内外部：内部 / 卓易 / 外部伙伴. */
	personnelType: string;
	/** bug / 需求 / ''（表头枚举含咨询，目前不产出）. */
	category: string;
	severity: string;
	createdAt: string;
	/** 首次响应人，格式同 creator；未扫描评论时间线时为空串。 */
	firstResponder: string;
	/**
	 * 首次响应时间（用户 2026-12-14 定口径）：创建时间 → 首个真人回复（与 L 列「首次响应人」同一
	 * 条回复）的耗时，形如 `0.96 天`；未扫描或没有真人回复时为空串。
	 */
	firstResponseDuration: string;
	cpfFirstReplyAt: string;
	partnerNextReplyAt: string;
	partnerStayDuration: string;
	/** 是 / 否 / ''（'' 表示尚未核查 pr 关联，不能断言「否」）. */
	hasRelatedPull: string;
	pullUrls: string[];
	labels: string;
	commentCount: string;
	closedAt: string;
	/**
	 * 伙伴最后停留时长（V 列，用户 2026-12-14 改口径）：「回复伙伴后，伙伴未响应，距离多少时间关单」，
	 * 即 关闭时间 − 成员最后一次回复时间，且只在成员那次回复之后伙伴再没说话时才有值。
	 */
	partnerLastStayDuration: string;
	closureDuration: string;
	updatedAt: string;
	newlyClosed: boolean;
	/** Identity evidence for the 内外部 verdict; diagnostic only, never written to the xlsx. */
	evidence: string;
}

export interface IssueLedgerBuildResult {
	rows: IssueLedgerRow[];
	serialState: IssueLedgerSerialState;
}

/**
 * 23 columns, mirrored one-for-one from 腾讯文档「工作表 2」. Column A is 社区 (the organization
 * the Issue belongs to); the model has no 序号 column — the serial stays an internal ordering key
 * in `issue-ledger-state.json` and is never written to the sheet.
 */
export const ISSUE_LEDGER_HEADERS = [
	'社区',
	'仓库',
	'issue 编号',
	'标题',
	'链接',
	'状态',
	'创建人',
	'内外部',
	'分类（咨询/需求/bug）',
	'严重级别（致命/严重/一般/提示）',
	'创建时间',
	'首次响应人',
	'首次响应时间',
	'CPF 首次回复时间',
	'伙伴再次回复时间',
	'伙伴停留时间（停留时间计算“伙伴回复时间-成员上次回复时间，最后一次：关闭时间-上一次伙伴回复时间，多次累计）',
	'是否关联 pr',
	'pr 链接',
	'标签',
	'评论数',
	'关闭时间',
	'伙伴最后停留时长',
	'闭环时间',
	'最后更新时间',
];

/** Current ledger scope: every Issue in scope, open and closed alike. */
const LEDGER_SCOPE = 'full' as const;

const CREATED_AT_FORMATTER = new Intl.DateTimeFormat('en-US', {
	timeZone: 'Asia/Shanghai',
	year: 'numeric',
	month: 'numeric',
	day: 'numeric',
	hour: '2-digit',
	minute: '2-digit',
	second: '2-digit',
	hourCycle: 'h23',
});

export function buildIssueLedger(
	issues: NormalizedIssueNote[],
	settings: IssueLedgerSettings,
	previousState?: IssueLedgerSerialState | null,
): IssueLedgerBuildResult {
	const directory = normalizeInternalMemberDirectory(settings.internalMemberDirectory);
	const partnerDirectory = normalizeInternalMemberDirectory(settings.partnerMemberDirectory);
	const whitelist = new Set((settings.internalUserWhitelist ?? []).map(normalizeUsername).filter(Boolean));
	for (const username of directory.keys()) {
		whitelist.add(username);
	}

	const uniqueIssues = deduplicateIssues(issues);
	const startMonth = normalizeStartMonth(settings.startMonth);
	const internalEvidenceByUsername = buildInternalAuthorEvidenceIndex(uniqueIssues, settings, startMonth);
	const eligibleIssues = uniqueIssues.filter((issue) => isOnOrAfterStartMonth(issue, startMonth));
	const eligibleIssueKeys = new Set(eligibleIssues.map(buildIssueKey));
	// 全量口径（用户 2026-12-14：「现在我需要全量的数据」）：台账带上每一条 issue，不再只带 open
	// 与曾跟踪过的 closed。旧状态没有 scope 字段，第一次全量构建会重排序号——按创建时间从最早的
	// issue（2026-02-09 kotlin#1）开始编号，表才是真正的时间序。
	const shouldResetSerialState = normalizeStartMonth(previousState?.startMonth) !== startMonth
		|| (previousState?.scope ?? 'tracked') !== LEDGER_SCOPE;
	const serialByIssueKey = shouldResetSerialState
		? {}
		: Object.fromEntries(
			Object.entries(normalizeSerialByIssueKey(previousState?.serialByIssueKey))
				.filter(([issueKey]) => eligibleIssueKeys.has(issueKey)),
		);
	let nextSerial = shouldResetSerialState
		? 1
		: resolveNextSerial(previousState?.nextSerial, serialByIssueKey);
	const previouslyTrackedIssueKeys = new Set(Object.keys(serialByIssueKey));
	const previousIssueStates = shouldResetSerialState
		? {}
		: normalizeIssueStateByIssueKey(previousState?.issueStateByIssueKey);

	for (const issue of [...eligibleIssues].sort(compareNewIssues)) {
		const issueKey = buildIssueKey(issue);
		if (!serialByIssueKey[issueKey]) {
			serialByIssueKey[issueKey] = nextSerial;
			nextSerial += 1;
		}
	}

	const rows = eligibleIssues
		.map((issue) => {
			const issueKey = buildIssueKey(issue);
			const serial = serialByIssueKey[issueKey];
			if (serial === undefined) {
				throw new Error(`Missing ledger serial for ${issueKey}`);
			}

			return buildRow(
				issue,
				serial,
				directory,
				partnerDirectory,
				whitelist,
				internalEvidenceByUsername,
				settings,
				isClosedIssue(issue) && previouslyTrackedIssueKeys.has(issueKey) && isOpenIssueState(previousIssueStates[issueKey]),
			);
		})
		.sort((left, right) => left.serial - right.serial || left.issueKey.localeCompare(right.issueKey));

	return {
		rows,
		serialState: {
			nextSerial,
			serialByIssueKey,
			issueStateByIssueKey: Object.fromEntries(
				eligibleIssues
					.filter((issue) => serialByIssueKey[buildIssueKey(issue)] !== undefined)
					.map((issue) => [buildIssueKey(issue), issue.state]),
			),
			...(startMonth ? {startMonth} : {}),
			scope: LEDGER_SCOPE,
		},
	};
}

function isClosedIssue(issue: Pick<NormalizedIssueNote, 'state'>) {
	return issue.state.trim().toLowerCase() === 'closed';
}

function isOpenIssueState(state: string | undefined) {
	const normalizedState = state?.trim().toLowerCase();
	return normalizedState === 'open' || normalizedState === 'opened';
}

function buildRow(
	issue: NormalizedIssueNote,
	serial: number,
	directory: Map<string, string>,
	partnerDirectory: Map<string, string>,
	whitelist: Set<string>,
	internalEvidenceByUsername: Map<string, InternalAuthorEvidence[]>,
	settings: IssueLedgerSettings,
	newlyClosed: boolean,
): IssueLedgerRow {
	const authorUsername = (issue.authorUsername ?? '').trim();
	const normalizedAuthorUsername = normalizeUsername(authorUsername);
	const directoryName = directory.get(normalizedAuthorUsername);
	const isWhitelisted = whitelist.has(normalizedAuthorUsername);
	const internalEvidence = findInternalIssueEvidence(issue.title, settings.internalReferencePrefixes)?.value;
	const relatedIdentityEvidence = findRelatedIdentityEvidence(
		internalEvidenceByUsername.get(normalizedAuthorUsername),
		buildIssueKey(issue),
	);
	// A configured partner label wins over the internal/external identity: the 内外部 column
	// answers "which organization filed this", and partner members keep their existing
	// whitelist-driven behavior (auto-reply, notifications) because those paths read the
	// whitelist and member directory directly, never this row.
	const partnerSource = (partnerDirectory.get(normalizedAuthorUsername) ?? '').trim();
	const identity = partnerSource
		? {personnelType: partnerSource, evidence: '伙伴目录'}
		: resolveConfirmedInternalIdentity(issue, directoryName, isWhitelisted);
	const personnelType = identity?.personnelType
		?? (internalEvidence || relatedIdentityEvidence ? '内部' : '外部伙伴');
	const evidence = identity?.evidence
		?? internalEvidence
		?? (relatedIdentityEvidence ? formatRelatedIdentityEvidence(relatedIdentityEvidence) : null)
		?? (authorUsername ? '外部账号' : '未提供账号，未命中内部编号或工作标记');
	// Without a completed comment scan every timeline cell stays empty: an unscanned note has no
	// evidence either way, and a placeholder like "从未回复" would state a fact nobody checked.
	const timelineScanned = Boolean((issue.timelineCheckedAt ?? '').trim());
	const pullUrls = normalizePullUrls(issue.relatedPulls);

	return {
		serial,
		issueKey: buildIssueKey(issue),
		community: resolveCommunity(issue),
		repository: resolveRepository(issue),
		issueNumber: issue.iid,
		title: issue.title,
		url: issue.webUrl,
		state: issue.state,
		creator: formatPersonCell(authorUsername, resolveNameCell(directoryName, issue.authorName)),
		personnelType,
		// 分类这一列反过来：AI 值优先（用户 2026-12-14：这一行也要用 AI 分类），规则值只在没有 AI 值
		// 时兜底。列名、位置与表头都不变，AI 值只是填同一格（I 列），所以下游 XLSX 映射无需改动。
		category: (issue.aiCategory ?? '').trim() || formatCategory(issue.requestKind, personnelType),
		// 模板值优先，模板为空时用 AI 判断值补齐（用户 2026-12-14：直接补进原列）。列名、位置与
		// 表头都不变，AI 值只是填同一格（J 列），所以下游 XLSX 映射无需改动。
		severity: (issue.severity ?? '').trim() || (issue.aiSeverity ?? '').trim(),
		createdAt: formatOptionalCreatedAt(issue.createdAt),
		firstResponder: formatFirstResponderCell(issue, directory, timelineScanned),
		firstResponseDuration: formatFirstResponseDuration(issue),
		cpfFirstReplyAt: timelineScanned ? formatResponseTimestamp(issue.createdAt, issue.cpfFirstReplyAt) : '',
		partnerNextReplyAt: timelineScanned ? formatResponseTimestamp(issue.createdAt, issue.partnerNextReplyAt) : '',
		partnerStayDuration: formatPartnerStayDuration(issue, timelineScanned),
		hasRelatedPull: formatRelatedPullCell(issue, pullUrls),
		pullUrls,
		labels: (Array.isArray(issue.labels) ? issue.labels : []).join('、'),
		commentCount: formatCommentCount(issue.commentCount),
		closedAt: formatOptionalCreatedAt(issue.closedAt),
		partnerLastStayDuration: formatPartnerLastStayDuration(issue, timelineScanned),
		closureDuration: formatDurationBetween(issue.createdAt, issue.closedAt),
		updatedAt: formatOptionalCreatedAt(issue.updatedAt),
		newlyClosed,
		evidence,
	};
}

function findRelatedIdentityEvidence(
	evidence: InternalAuthorEvidence[] | undefined,
	currentIssueKey: string,
) {
	return evidence?.find((entry) => entry.issueKey !== currentIssueKey) ?? null;
}

function formatRelatedIdentityEvidence(evidence: InternalAuthorEvidence) {
	const source = evidence.state.trim().toLowerCase() === 'closed'
		? '历史关闭 Issue'
		: '已同步 Issue';
	return `${source}：${evidence.kind} ${evidence.value}（${evidence.issueKey}）`;
}

function resolveConfirmedInternalIdentity(
	issue: Pick<NormalizedIssueNote, 'isInternalAuthor' | 'internalMatchedBy'>,
	directoryName: string | undefined,
	isWhitelisted: boolean,
): {personnelType: '内部'; evidence: string} | null {
	if (directoryName !== undefined) {
		return {personnelType: '内部', evidence: '成员目录'};
	}

	if (isWhitelisted) {
		return {personnelType: '内部', evidence: '白名单'};
	}

	if (issue.isInternalAuthor) {
		return {personnelType: '内部', evidence: `协作者目录:${issue.internalMatchedBy}`};
	}

	return null;
}

/**
 * 社区 = projectPath 的组织部分（`CPF-KMP-CMP/kotlin` → `CPF-KMP-CMP`）。用户 2026-12-14 拍板这一列
 * 是固定值：同一个组织下的 Issue 填同一个社区名，所以直接取自 Issue 自身的 projectPath，
 * 组织换名时不需要改代码。projectPath 缺失（只剩仓库名）时留空，而不是编一个社区名。
 */
function resolveCommunity(issue: Pick<NormalizedIssueNote, 'projectPath'>) {
	const segments = (issue.projectPath ?? '').split('/').filter(Boolean);
	return segments.length > 1 ? segments.slice(0, -1).join('/') : '';
}

/**
 * 首次响应时间 = 创建时间 → 首个真人回复的耗时。firstResponseAt 与 L 列「首次响应人」是同一条回复
 * （首个非机器人、非提问人本人的回复），由评论扫描写入；没扫过或确实没有真人回复时留空，不用
 * 创建时间或机器人 ack 时间冒充实测。
 */
function formatFirstResponseDuration(issue: NormalizedIssueNote) {
	const scanned = Boolean((issue.timelineCheckedAt ?? '').trim()) || Boolean((issue.firstResponseCheckedAt ?? '').trim());
	if (!scanned) {
		return '';
	}

	return formatDurationBetween(issue.createdAt, issue.firstResponseAt);
}

/**
 * 仓库 = projectPath 的最后一段（`CPF-KMP-CMP/kotlin` → `kotlin`），projectPath 缺失时回退
 * sourceRepo。两者都没有就留空，而不是编一个仓库名。
 */
function resolveRepository(issue: Pick<NormalizedIssueNote, 'projectPath' | 'sourceRepo'>) {
	const segment = (issue.projectPath ?? '').split('/').filter(Boolean).pop();
	return segment ?? (issue.sourceRepo ?? '').trim();
}

/**
 * 姓名解析：成员目录里的姓名（权威拼写）优先，回退 GitCode 显示名。内部、卓易、外部伙伴
 * 三个分支同此口径——台账的 创建人 列只关心「能不能摆出一个像人的名字」，再由
 * formatPersonCell 决定是否值得和账号一起打印。
 */
function resolveNameCell(directoryName: string | undefined, authorName: string | undefined) {
	return (directoryName ?? '').trim() || (authorName ?? '').trim();
}

/**
 * 姓名(账号)，例如 吴言(wuyan0)。姓名为空、或姓名与账号只差大小写时只输出账号——`kyoma(kyoma)`
 * 这种单元格没有信息量。
 */
function formatPersonCell(username: string, name: string) {
	const account = username.trim();
	const displayName = name.trim();

	if (!account) {
		return displayName;
	}

	if (!displayName || displayName.toLowerCase() === account.toLowerCase()) {
		return account;
	}

	return `${displayName}(${account})`;
}

function formatFirstResponderCell(
	issue: NormalizedIssueNote,
	directory: Map<string, string>,
	timelineScanned: boolean,
) {
	const username = (issue.firstResponderUsername ?? '').trim();
	if (!timelineScanned || !username) {
		return '';
	}

	const directoryName = directory.get(normalizeUsername(username));
	return formatPersonCell(username, directoryName ?? issue.firstResponderName ?? '');
}

/** `relatedPulls ?? []`，顺带吃掉空串条目，避免 pr 链接 列出现空行。 */
function normalizePullUrls(relatedPulls: string[] | undefined) {
	return (Array.isArray(relatedPulls) ? relatedPulls : [])
		.map((url) => (typeof url === 'string' ? url.trim() : ''))
		.filter(Boolean);
}

/**
 * 是否关联 pr: 三态。pullLinksCheckedAt 为空说明这个仓库的 pr 还没核查过，此时「否」是断言
 * 而非事实，所以留空。
 */
function formatRelatedPullCell(issue: Pick<NormalizedIssueNote, 'pullLinksCheckedAt'>, pullUrls: string[]) {
	if (!(issue.pullLinksCheckedAt ?? '').trim()) {
		return '';
	}

	return pullUrls.length > 0 ? '是' : '否';
}

/**
 * 伙伴停留时间 = 每轮「成员回复 → 伙伴下一次回复」的累计（由评论扫描写进 partnerStayMs），
 * 关闭后补上末段「关闭时间 − 上一次伙伴回复时间」（用户拍板：未关闭的末段不计）。
 */
function resolvePartnerStayMs(issue: NormalizedIssueNote) {
	const accumulated = typeof issue.partnerStayMs === 'number' && Number.isFinite(issue.partnerStayMs)
		? issue.partnerStayMs
		: 0;
	if (!isClosedIssue(issue)) {
		return accumulated;
	}

	const closedTime = Date.parse((issue.closedAt ?? '').trim());
	const lastPartnerReplyTime = Date.parse((issue.lastPartnerReplyAt ?? '').trim());
	if (!Number.isFinite(closedTime) || !Number.isFinite(lastPartnerReplyTime) || closedTime <= lastPartnerReplyTime) {
		return accumulated;
	}

	return accumulated + (closedTime - lastPartnerReplyTime);
}

/**
 * 伙伴最后停留时长（用户 2026-12-14 改口径，仍是 关闭时间 与 闭环时间 之间的 V 列，表头不变）：
 * 「回复伙伴后，伙伴未响应，距离多少时间关单」= 关闭时间 − **成员**最后一次回复时间，也就是
 * 伙伴停留时间「最后一次」那一段，前提是伙伴在那次成员回复之后确实再没说话。
 *
 * 留空（不猜）的情形：
 *   - 没扫过评论时间线、Issue 未关闭、没有成员回复（或只有提问人本人回复，成员判定同
 *     `classifyParty`）、关闭时间不晚于成员最后一次回复；
 *   - 伙伴在成员最后一次回复之后又回复了（lastPartnerReplyAt >= lastMemberReplyAt）——那不是
 *     「伙伴未响应」，等待窗口是伙伴自己关掉的；此时该段已由 伙伴停留时间 列计入。
 */
function formatPartnerLastStayDuration(issue: NormalizedIssueNote, timelineScanned: boolean) {
	if (!timelineScanned || !isClosedIssue(issue)) {
		return '';
	}

	const closedTime = Date.parse((issue.closedAt ?? '').trim());
	const lastMemberReplyTime = Date.parse((issue.lastMemberReplyAt ?? '').trim());
	if (!Number.isFinite(closedTime) || !Number.isFinite(lastMemberReplyTime) || closedTime <= lastMemberReplyTime) {
		return '';
	}

	const lastPartnerReplyRaw = (issue.lastPartnerReplyAt ?? '').trim();
	if (lastPartnerReplyRaw) {
		const lastPartnerReplyTime = Date.parse(lastPartnerReplyRaw);
		// An unparsable partner timestamp cannot prove the partner stayed silent, so it blanks the
		// cell instead of asserting a wait nobody verified.
		if (!Number.isFinite(lastPartnerReplyTime) || lastPartnerReplyTime >= lastMemberReplyTime) {
			return '';
		}
	}

	return formatDurationMs(closedTime - lastMemberReplyTime);
}

function formatPartnerStayDuration(issue: NormalizedIssueNote, timelineScanned: boolean) {
	if (!timelineScanned) {
		return '';
	}

	const totalMs = resolvePartnerStayMs(issue);
	return totalMs > 0 ? formatDurationMs(totalMs) : '';
}

/** 评论数：0 是真值要输出 "0"；缺失或非数字留空（老笔记没有这个字段）。 */
function formatCommentCount(commentCount: number | undefined) {
	return typeof commentCount === 'number' && Number.isFinite(commentCount)
		? String(commentCount)
		: '';
}

function formatOptionalCreatedAt(value: string | undefined) {
	const trimmed = (value ?? '').trim();
	return trimmed ? formatCreatedAt(trimmed) : '';
}

function formatCreatedAt(createdAt: string) {
	const date = new Date(createdAt);
	if (Number.isNaN(date.getTime())) {
		return createdAt;
	}

	const parts = new Map(
		CREATED_AT_FORMATTER.formatToParts(date)
			.map((part) => [part.type, part.value]),
	);
	return `${parts.get('year')}/${Number(parts.get('month'))}/${Number(parts.get('day'))}`
		+ ` ${parts.get('hour')}:${parts.get('minute')}:${parts.get('second')}`;
}

/**
 * A reply timestamp is only trusted when it parses and is not earlier than the creation time:
 * a clock-skewed or hand-edited value would otherwise render a reply that happened before the
 * Issue existed.
 */
function formatResponseTimestamp(createdAt: string, responseAt: string | undefined) {
	const normalizedResponseAt = responseAt?.trim() ?? '';
	const createdTime = Date.parse(createdAt);
	const responseTime = Date.parse(normalizedResponseAt);
	if (!normalizedResponseAt || !Number.isFinite(createdTime) || !Number.isFinite(responseTime) || responseTime < createdTime) {
		return '';
	}

	return formatCreatedAt(normalizedResponseAt);
}

function formatDurationBetween(startAt: string | undefined, endAt: string | undefined) {
	const startTime = Date.parse((startAt ?? '').trim());
	const endTime = Date.parse((endAt ?? '').trim());
	if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || endTime < startTime) {
		return '';
	}

	return formatDurationMs(endTime - startTime);
}

/**
 * 所有耗时列（M 首次响应时间、P 伙伴停留时间、V 伙伴最后停留时长、W 闭环时间）共用这一套写法：
 * 「天数，2 位小数」，单位写「天」（用户 2026-12-14 定）——105 天 26 分钟 → `105.02 天`，
 * 3 小时 30 分钟 → `0.15 天`，2 天整 → `2.00 天`。留空规则由各调用方负责，本函数只负责换算。
 */
function formatDurationMs(durationMs: number) {
	return `${(durationMs / 86_400_000).toFixed(2)} 天`;
}

/**
 * 分类（咨询/需求/bug）的**规则兜底**。用户 2026-12-14 给出「咨询」的定义：外部咨询单——既不是需求、
 * 也不是框架库自身 bug 的单子。落到可执行口径：标题前缀/关键词/标签已经判成 bug 或 需求 的保持原判（判成
 * bug 的默认按框架库自身 bug 处理）；**未识别**的单子里，外部（外部伙伴 / 卓易）判为「咨询」，内部仍留空——
 * 内部单没有「外部咨询」这层含义，留空比硬塞一个分类诚实。
 * 同一天用户要求这一列改由 AI 判定，所以这里只在 note 没有 `aiCategory` 时兜底。
 */
function formatCategory(requestKind: NormalizedIssueNote['requestKind'], personnelType: string) {
	switch (requestKind) {
		case 'bug':
			return 'bug';
		case 'requirement':
			return '需求';
		default:
			return personnelType === '内部' ? '' : '咨询';
	}
}

function normalizeSerialByIssueKey(serialByIssueKey: Record<string, number> | undefined) {
	return Object.fromEntries(
		Object.entries(serialByIssueKey ?? {}).filter(([, serial]) => Number.isSafeInteger(serial) && serial > 0),
	);
}

function normalizeIssueStateByIssueKey(issueStateByIssueKey: Record<string, string> | undefined) {
	return Object.fromEntries(
		Object.entries(issueStateByIssueKey ?? {})
			.filter(([issueKey, state]) => issueKey.trim().length > 0 && typeof state === 'string' && state.trim().length > 0),
	);
}

function resolveNextSerial(nextSerial: number | undefined, serialByIssueKey: Record<string, number>): number {
	const maximumExistingSerial = Math.max(0, ...Object.values(serialByIssueKey));
	const candidate = typeof nextSerial === 'number' ? nextSerial : 0;
	return Number.isSafeInteger(candidate) && candidate > maximumExistingSerial
		? candidate
		: maximumExistingSerial + 1;
}

function compareNewIssues(left: NormalizedIssueNote, right: NormalizedIssueNote) {
	return left.createdAt.localeCompare(right.createdAt) || buildIssueKey(left).localeCompare(buildIssueKey(right));
}
