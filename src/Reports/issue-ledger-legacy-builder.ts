import {NormalizedIssueNote} from '../Issues/issue-note';
import {normalizeInternalMemberDirectory, normalizeUsername} from '../Classification/internal-identity';
import {buildIssueKey, deduplicateIssues} from '../Issues/issue-scope';
import {normalizeIssueOverdueDays, resolveIssueOverdueStatus} from '../Issues/issue-overdue';
import {
	buildIssueLedger,
	IssueLedgerRow,
	IssueLedgerSerialState,
	IssueLedgerSettings,
} from './issue-ledger-builder';

/**
 * 旧版 18 列本地台账（用户 2026-12-14 要求与 24 列新版台账并行输出），格式对标线上腾讯文档
 * tab <c>qlU6Ha</c>（「工作表1」）。A 列表头按线上原样留空（数据是序号），F 与 P 两列都叫「状态」
 * （F 是 issue state，P 是线上手工列），O 列表头线上写的是「是否二次相应」（原文如此，未改字）。
 */
export const LEGACY_ISSUE_LEDGER_HEADERS = [
	'',
	'问题',
	'链接',
	'响应人/责任人',
	'分类',
	'状态',
	'Issue来源方',
	'code账号',
	'姓名',
	'公司部门',
	'机器人回复时间',
	'机器人回复时长',
	'真人响应时间',
	'真人响应时长',
	'是否二次相应',
	'状态',
	'进展',
	'超期',
];

export interface LegacyIssueLedgerSettings extends IssueLedgerSettings {
	/** 超期阈值（设置里的 `issueOverdueDays`，缺省 14 天）。 */
	issueOverdueDays?: number;
}

export interface LegacyIssueLedgerRow {
	/** A 列序号：与 24 列新版台账同一套序号（取自 buildIssueLedger 的 serial）。 */
	serial: number;
	issueKey: string;
	/** B 列 问题：issue 标题。 */
	title: string;
	/** C 列显示文本 `仓库 #编号`（如 `kotlin #58`）；单元格另挂原生超链接到 url。 */
	linkLabel: string;
	url: string;
	/** D 列 响应人/责任人：线上历史一直手工留空。 */
	responder: string;
	/** E 列 分类：旧词表（缺陷 / 需求），未分类留空。 */
	category: string;
	/** F 列 状态：issue state。 */
	state: string;
	/** G 列 Issue来源方：内部 / 卓易 / 外部伙伴，与新版「内外部」同源。 */
	sourceParty: string;
	/** H 列 code账号。 */
	codeAccount: string;
	/** I 列 姓名（旧口径：只有内部回退显示名）。 */
	name: string;
	/** J 列 公司部门：线上一直手工留空。 */
	department: string;
	/** K 列 机器人回复时间，或占位「无机器人回复」。 */
	autoReplyAt: string;
	/** L 列 机器人回复时长（创建 → 机器人 ack）。 */
	autoReplyDuration: string;
	/** M 列 真人响应时间（无占位符，没有就留空）。 */
	firstResponseAt: string;
	/** N 列 真人响应时长（创建 → 首个真人回复）。 */
	firstResponseDuration: string;
	/** O 列 是否二次相应：线上手工列，本地留空。 */
	secondResponse: string;
	/** P 列 状态（与 F 列同名）：线上手工列，本地留空。 */
	manualState: string;
	/** Q 列 进展：线上手工列，本地留空。 */
	progress: string;
	/** R 列 超期：未超期 / 超期N天 / 超期；closed 或未扫描留空。 */
	overdue: string;
}

/**
 * 旧版台账的行范围与顺序与新版完全一致：直接复用 `buildIssueLedger(...).rows`（拿 serial 与
 * issueKey），再按 issueKey 从 `deduplicateIssues(issues)` 取回原始 note 补齐旧版才有的列。
 * 不另起序号、不另做行筛选——两份表必须逐行对应。
 */
export function buildLegacyIssueLedger(
	issues: NormalizedIssueNote[],
	settings: LegacyIssueLedgerSettings = {},
	previousState?: IssueLedgerSerialState | null,
): LegacyIssueLedgerRow[] {
	const ledgerRows = buildIssueLedger(issues, settings, previousState).rows;
	const notesByIssueKey = new Map(
		deduplicateIssues(issues).map((issue) => [buildIssueKey(issue), issue]),
	);
	const directory = normalizeInternalMemberDirectory(settings.internalMemberDirectory);
	const thresholdDays = normalizeIssueOverdueDays(settings.issueOverdueDays);
	const referenceTime = Date.parse((settings.referenceTime ?? '').trim());
	const now = Number.isFinite(referenceTime) ? referenceTime : Date.now();

	return ledgerRows.map((ledgerRow) => buildLegacyRow(
		ledgerRow,
		resolveLegacySource(ledgerRow, notesByIssueKey.get(ledgerRow.issueKey)),
		directory,
		thresholdDays,
		now,
	));
}

/** The note fields the legacy columns read; narrower than the note so a missing note degrades quietly. */
type LegacySourceIssue = Pick<
	NormalizedIssueNote,
	'title'
	| 'state'
	| 'createdAt'
	| 'webUrl'
	| 'authorUsername'
	| 'authorName'
	| 'requestKind'
	| 'firstAutoReplyAt'
	| 'autoReplyCheckedAt'
	| 'firstResponseAt'
	| 'lastResponseAt'
	| 'lastResponseCheckedAt'
>;

/**
 * 正常情况下 note 一定存在（新旧两份台账由同一批 note 生成）。这里仍保留一个降级分支：万一下游
 * 传进来的 issues 在两次 deduplicate 之间被改写，旧表缺一格总好过整轮同步失败。
 */
function resolveLegacySource(
	ledgerRow: IssueLedgerRow,
	note: NormalizedIssueNote | undefined,
): LegacySourceIssue {
	if (note) {
		return note;
	}

	return {
		title: ledgerRow.title,
		state: ledgerRow.state,
		createdAt: '',
		webUrl: ledgerRow.url,
		authorUsername: '',
		authorName: '',
		requestKind: 'unknown',
		firstAutoReplyAt: '',
		autoReplyCheckedAt: '',
		firstResponseAt: '',
		lastResponseAt: '',
		lastResponseCheckedAt: '',
	};
}

function buildLegacyRow(
	ledgerRow: IssueLedgerRow,
	issue: LegacySourceIssue,
	directory: Map<string, string>,
	thresholdDays: number,
	now: number,
): LegacyIssueLedgerRow {
	const authorUsername = (issue.authorUsername ?? '').trim();
	const directoryName = directory.get(normalizeUsername(authorUsername)) ?? '';

	return {
		serial: ledgerRow.serial,
		issueKey: ledgerRow.issueKey,
		title: issue.title,
		linkLabel: formatLinkLabel(ledgerRow.repository, ledgerRow.issueNumber),
		url: (issue.webUrl ?? '').trim() || ledgerRow.url.trim(),
		responder: '',
		category: formatLegacyCategory(issue.requestKind),
		state: issue.state,
		sourceParty: ledgerRow.personnelType,
		codeAccount: authorUsername,
		name: formatLegacyName(directoryName, issue.authorName, ledgerRow.personnelType),
		department: '',
		autoReplyAt: formatAutoReplyTime(issue),
		autoReplyDuration: formatDurationBetween(issue.createdAt, issue.firstAutoReplyAt),
		firstResponseAt: formatResponseTimestamp(issue.createdAt, issue.firstResponseAt),
		firstResponseDuration: formatDurationBetween(issue.createdAt, issue.firstResponseAt),
		secondResponse: '',
		manualState: '',
		progress: '',
		overdue: formatOverdue(issue, thresholdDays, now),
	};
}

/** C 列显示文本 `仓库 #编号`；仓库名缺失时只写 `#编号`，不留前导空格。 */
function formatLinkLabel(repository: string, issueNumber: number) {
	const normalizedRepository = (repository ?? '').trim();
	return normalizedRepository ? `${normalizedRepository} #${issueNumber}` : `#${issueNumber}`;
}

/** 旧词表：新版写 `bug`，旧版写 `缺陷`；`需求` 两版同字；其它（咨询/未分类）两版都留空。 */
function formatLegacyCategory(requestKind: LegacySourceIssue['requestKind']) {
	switch (requestKind) {
		case 'bug':
			return '缺陷';
		case 'requirement':
			return '需求';
		default:
			return '';
	}
}

/**
 * I 列 姓名旧口径（用户 2026-12-14）：内部 → 成员目录姓名优先、回退 GitCode 显示名；卓易/外部
 * 伙伴 → 只有成员目录里确有姓名时才填，否则留空。新版「创建人」列对伙伴也会回退显示名，这里
 * 刻意不跟——旧表这一列只承载「内部同事的真名」。
 */
function formatLegacyName(directoryName: string, authorName: string | undefined, personnelType: string) {
	const configuredName = (directoryName ?? '').trim();
	if (configuredName) {
		return configuredName;
	}

	return personnelType === '内部' ? (authorName ?? '').trim() : '';
}

/**
 * K 列 机器人回复时间（有 ack 就写时间戳，open/closed 都写——与旧版台账一致；2026-12-14 更正：
 * 早先按「closed 留空」实现，导致 1297 行有时长却只有 347 行有时间戳）。
 * 只有「已扫描（`autoReplyCheckedAt` 非空）且仍 open 且确实没有 ack」才写「无机器人回复」——
 * 那是一个扫过之后的结论，不是「不知道」。ack 存在但时间戳解析不出来时留空，不拿占位符掩盖脏数据。
 */
function formatAutoReplyTime(issue: LegacySourceIssue) {
	const ack = (issue.firstAutoReplyAt ?? '').trim();
	if (ack) {
		return formatResponseTimestamp(issue.createdAt, ack);
	}

	const scanned = Boolean((issue.autoReplyCheckedAt ?? '').trim());
	return scanned && isOpenIssueState(issue.state) ? '无机器人回复' : '';
}

/**
 * R 列 超期。阈值取 `issueOverdueDays`，时钟沿用旧口径「最后一次提问人以外的回复（含机器人
 * ack）」：`lastResponseAt` 与 `firstAutoReplyAt` 取较晚者。closed 或未扫描时间线时留空——超期
 * 是活状态，没扫过时间线就无从判断。
 */
function formatOverdue(issue: LegacySourceIssue, thresholdDays: number, now: number) {
	if (isClosedIssue(issue) || !isOpenIssueState(issue.state)) {
		return '';
	}

	if (!(issue.lastResponseCheckedAt ?? '').trim()) {
		return '';
	}

	if (!Number.isFinite(Date.parse((issue.createdAt ?? '').trim()))) {
		return '';
	}

	const status = resolveIssueOverdueStatus(
		{
			state: issue.state,
			createdAt: issue.createdAt,
			lastResponseAt: resolveOverdueLastReplyAt(issue),
		},
		{thresholdDays, now},
	);

	if (!status.isOverdue) {
		return '未超期';
	}

	return status.daysOverdue > 0 ? `超期${status.daysOverdue}天` : '超期';
}

/** 静默时钟的起点：最后一次回复与机器人 ack 中较晚的那个（旧口径含机器人 ack）。 */
function resolveOverdueLastReplyAt(issue: Pick<LegacySourceIssue, 'lastResponseAt' | 'firstAutoReplyAt'>) {
	const lastResponseAt = (issue.lastResponseAt ?? '').trim();
	const autoReplyAt = (issue.firstAutoReplyAt ?? '').trim();
	const lastResponseTime = Date.parse(lastResponseAt);
	const autoReplyTime = Date.parse(autoReplyAt);

	if (Number.isFinite(autoReplyTime) && (!Number.isFinite(lastResponseTime) || autoReplyTime > lastResponseTime)) {
		return autoReplyAt;
	}

	return lastResponseAt;
}

function isClosedIssue(issue: Pick<LegacySourceIssue, 'state'>) {
	return (issue.state ?? '').trim().toLowerCase() === 'closed';
}

function isOpenIssueState(state: string | undefined) {
	const normalizedState = (state ?? '').trim().toLowerCase();
	return normalizedState === 'open' || normalizedState === 'opened';
}

/**
 * 时间戳格式 `YYYY/M/D HH:MM:SS`（Asia/Shanghai）。与 24 列新版台账同一套写法，本文件自带一份
 * 是因为 `issue-ledger-builder.ts` 保持不改动；两处若哪天分叉，以新版台账为准。
 */
const TIMESTAMP_FORMATTER = new Intl.DateTimeFormat('en-US', {
	timeZone: 'Asia/Shanghai',
	year: 'numeric',
	month: 'numeric',
	day: 'numeric',
	hour: '2-digit',
	minute: '2-digit',
	second: '2-digit',
	hourCycle: 'h23',
});

/**
 * 回复时间只在「能解析、且不早于创建时间」时才可信：时钟错乱或手改过的值否则会渲染出一条
 * 比 issue 本身还早的回复。
 */
function formatResponseTimestamp(createdAt: string, responseAt: string | undefined) {
	const normalizedResponseAt = (responseAt ?? '').trim();
	const createdTime = Date.parse((createdAt ?? '').trim());
	const responseTime = Date.parse(normalizedResponseAt);
	if (!normalizedResponseAt || !Number.isFinite(createdTime) || !Number.isFinite(responseTime) || responseTime < createdTime) {
		return '';
	}

	return formatTimestamp(normalizedResponseAt);
}

function formatTimestamp(value: string) {
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) {
		return value;
	}

	const parts = new Map(
		TIMESTAMP_FORMATTER.formatToParts(date)
			.map((part) => [part.type, part.value]),
	);
	return `${parts.get('year')}/${Number(parts.get('month'))}/${Number(parts.get('day'))}`
		+ ` ${parts.get('hour')}:${parts.get('minute')}:${parts.get('second')}`;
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
 * L 机器人回复时长 / N 真人响应时长 共用：与新版台账同一套「天数，2 位小数」写法，单位写「天」
 * （用户 2026-12-14 定）——105 天 26 分钟 → `105.02 天`，3 小时 30 分钟 → `0.15 天`。
 * 留空规则由调用方负责（未扫描、无回复、时间早于创建时间仍为空串），这里只做换算。
 */
function formatDurationMs(durationMs: number) {
	return `${(durationMs / 86_400_000).toFixed(2)} 天`;
}
