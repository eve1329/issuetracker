import {NormalizedIssueNote} from '../Issues/issue-note';
import {buildIssueKey, deduplicateIssues} from '../Issues/issue-scope';
import {
	buildIssueLedger,
	IssueLedgerRow,
	IssueLedgerSerialState,
	IssueLedgerSettings,
} from './issue-ledger-builder';

/**
 * 线上腾讯文档「工作表 2」当前表头（用户 2026-12-14：按线上这版 29 列出本地表）。逐字照抄，
 * 包括两个同名的「内外部」（H 与 I 填同一个值）和三列以「-数据化」结尾的列（一律留空）。
 */
export const ISSUE_LEDGER_WS2_HEADERS = [
	'社区',
	'仓库',
	'issue 编号',
	'标题',
	'链接',
	'状态',
	'创建人',
	'内外部',
	'内外部',
	'分类（咨询/需求/bug）',
	'严重级别（致命/严重/一般/提示）',
	'创建时间',
	'创建时间-数据化',
	'创建时间-月-数据化',
	'首次响应时间',
	'首次响应时长',
	'CPF 首次回复时间',
	'伙伴再次回复时间',
	'伙伴停留时间（按照现状保留）',
	'是否关联 pr',
	'pr 链接',
	'标签',
	'评论数',
	'关闭时间',
	'关闭时间-数据化',
	'伙伴最后停留时长',
	'伙伴最后停留时长是否大于 14 天',
	'闭环时间',
	'最后更新时间',
];

/**
 * 29 列台账的一行。字段名尽量与 24 列 `IssueLedgerRow` 对齐，只多出 ws2 才有的两处：
 * `firstResponseAt`（O 列时间戳，24 列表只有首次响应人）与
 * `partnerLastStayOver14Days`（AA 列是/否，由 Z 列的天数换算）。
 */
export interface IssueLedgerWs2Row {
	issueKey: string;
	/** A 社区。 */
	community: string;
	/** B 仓库。 */
	repository: string;
	/** C issue 编号。 */
	issueNumber: number;
	/** D 标题。 */
	title: string;
	/** E 链接（xlsx builder 另挂原生超链接）。 */
	url: string;
	/** F 状态。 */
	state: string;
	/** G 创建人，格式 `姓名(账号)`。 */
	creator: string;
	/** H 与 I 两列「内外部」共用这一个值。 */
	personnelType: string;
	/** J 分类（咨询/需求/bug），AI 值优先、规则值兜底。 */
	category: string;
	/** K 严重级别（致命/严重/一般/提示），模板值优先、AI 值兜底。 */
	severity: string;
	/** L 创建时间，`YYYY/M/D HH:MM:SS`。 */
	createdAt: string;
	/** O 首次响应时间：note 的 `firstResponseAt` 时间戳；未扫描或没有真人回复时为空串。 */
	firstResponseAt: string;
	/** P 首次响应时长（创建 → 首个真人回复），形如 `0.96 天`。 */
	firstResponseDuration: string;
	/** Q CPF 首次回复时间。 */
	cpfFirstReplyAt: string;
	/** R 伙伴再次回复时间。 */
	partnerNextReplyAt: string;
	/** S 伙伴停留时间。 */
	partnerStayDuration: string;
	/** T 是否关联 pr：是 / 否 / ''（'' 表示尚未核查）。 */
	hasRelatedPull: string;
	/** U pr 链接，多条时换行分隔（xlsx builder 只给第一条挂超链接）。 */
	pullUrls: string[];
	/** V 标签，顿号分隔。 */
	labels: string;
	/** W 评论数。 */
	commentCount: string;
	/** X 关闭时间。 */
	closedAt: string;
	/** Z 伙伴最后停留时长，形如 `31.00 天`。 */
	partnerLastStayDuration: string;
	/** AA 由 Z 列换算：天数 > 14 为 是，否则 否；Z 列没有值时空串。 */
	partnerLastStayOver14Days: string;
	/** AB 闭环时间（创建 → 关闭）。 */
	closureDuration: string;
	/** AC 最后更新时间。 */
	updatedAt: string;
}

/** 「伙伴最后停留时长是否大于 14 天」的门槛（用户 2026-12-14 口径：正好 14 天不算「大于」）。 */
const PARTNER_LAST_STAY_OVER_DAYS = 14;

/**
 * 29 列台账的行范围、顺序、序号**完全复用** 24 列新版台账：直接取 `buildIssueLedger` 的 rows，
 * 再按 issueKey 从 `deduplicateIssues(issues)` 取回 note 补「首次响应时间」时间戳。不另起序号、
 * 不另做行筛选——两份本地表与状态文件里的 serial 必须逐行对应。
 */
export function buildIssueLedgerWs2(
	issues: NormalizedIssueNote[],
	settings: IssueLedgerSettings = {},
	previousState?: IssueLedgerSerialState | null,
): IssueLedgerWs2Row[] {
	const ledgerRows = buildIssueLedger(issues, settings, previousState).rows;
	const notesByIssueKey = new Map(
		deduplicateIssues(issues).map((issue) => [buildIssueKey(issue), issue]),
	);

	return ledgerRows.map((ledgerRow) => buildWs2Row(ledgerRow, notesByIssueKey.get(ledgerRow.issueKey)));
}

/**
 * 29 个单元格，顺序与 `ISSUE_LEDGER_WS2_HEADERS` 一一对应（A–AC）。列序只在这里定义一次，
 * xlsx builder 直接按位置写，避免表头与取值两处各排一遍顺序。
 */
export function buildIssueLedgerWs2RowValues(row: IssueLedgerWs2Row): string[] {
	return [
		row.community, // A 社区
		row.repository, // B 仓库
		String(row.issueNumber), // C issue 编号
		row.title, // D 标题
		row.url, // E 链接
		row.state, // F 状态
		row.creator, // G 创建人
		row.personnelType, // H 内外部
		row.personnelType, // I 内外部（线上第二列同值）
		row.category, // J 分类（咨询/需求/bug）
		row.severity, // K 严重级别
		row.createdAt, // L 创建时间
		'', // M 创建时间-数据化：用户 2026-12-14 要求留空
		'', // N 创建时间-月-数据化：同上
		row.firstResponseAt, // O 首次响应时间
		row.firstResponseDuration, // P 首次响应时长
		row.cpfFirstReplyAt, // Q CPF 首次回复时间
		row.partnerNextReplyAt, // R 伙伴再次回复时间
		row.partnerStayDuration, // S 伙伴停留时间
		row.hasRelatedPull, // T 是否关联 pr
		row.pullUrls.join('\n'), // U pr 链接
		row.labels, // V 标签
		row.commentCount, // W 评论数
		row.closedAt, // X 关闭时间
		'', // Y 关闭时间-数据化：同上
		row.partnerLastStayDuration, // Z 伙伴最后停留时长
		row.partnerLastStayOver14Days, // AA 伙伴最后停留时长是否大于 14 天
		row.closureDuration, // AB 闭环时间
		row.updatedAt, // AC 最后更新时间
	];
}

/**
 * 正常情况下 note 一定存在（行来自同一批 note）。仍留降级分支：万一下游在两次去重之间改写了
 * issues，缺一格时间戳总好过整轮同步失败。
 */
function buildWs2Row(ledgerRow: IssueLedgerRow, note: NormalizedIssueNote | undefined): IssueLedgerWs2Row {
	return {
		issueKey: ledgerRow.issueKey,
		community: ledgerRow.community,
		repository: ledgerRow.repository,
		issueNumber: ledgerRow.issueNumber,
		title: ledgerRow.title,
		url: ledgerRow.url,
		state: ledgerRow.state,
		creator: ledgerRow.creator,
		personnelType: ledgerRow.personnelType,
		category: ledgerRow.category,
		severity: ledgerRow.severity,
		createdAt: ledgerRow.createdAt,
		firstResponseAt: formatResponseTimestamp(note?.firstResponseAt),
		firstResponseDuration: ledgerRow.firstResponseDuration,
		cpfFirstReplyAt: ledgerRow.cpfFirstReplyAt,
		partnerNextReplyAt: ledgerRow.partnerNextReplyAt,
		partnerStayDuration: ledgerRow.partnerStayDuration,
		hasRelatedPull: ledgerRow.hasRelatedPull,
		pullUrls: Array.isArray(ledgerRow.pullUrls) ? ledgerRow.pullUrls : [],
		labels: ledgerRow.labels,
		commentCount: ledgerRow.commentCount,
		closedAt: ledgerRow.closedAt,
		partnerLastStayDuration: ledgerRow.partnerLastStayDuration,
		partnerLastStayOver14Days: formatOver14Days(ledgerRow.partnerLastStayDuration),
		closureDuration: ledgerRow.closureDuration,
		updatedAt: ledgerRow.updatedAt,
	};
}

/**
 * Z 列 → AA 列：Z 是有值才判（`31.00 天` → 31 > 14 → 是），Z 空就是空串——「没有停留时长」不能
 * 断言成「不大于 14 天」。天数解析不出来时同样留空，不猜。
 */
function formatOver14Days(partnerLastStayDuration: string) {
	const normalized = (partnerLastStayDuration ?? '').trim();
	if (!normalized) {
		return '';
	}

	const days = Number.parseFloat(normalized);
	if (!Number.isFinite(days)) {
		return '';
	}

	return days > PARTNER_LAST_STAY_OVER_DAYS ? '是' : '否';
}

/**
 * 时间戳格式 `YYYY/M/D HH:MM:SS`（Asia/Shanghai）。与 24 列台账同一套写法，本文件自带一份是因为
 * `issue-ledger-builder.ts` 保持不改动；两处若哪天分叉，以 24 列台账为准。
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

/** 解析不出来的时间戳留空，而不是把原始脏值写进表里。 */
function formatResponseTimestamp(responseAt: string | undefined) {
	const normalized = (responseAt ?? '').trim();
	if (!normalized) {
		return '';
	}

	const date = new Date(normalized);
	if (Number.isNaN(date.getTime())) {
		return '';
	}

	const parts = new Map(
		TIMESTAMP_FORMATTER.formatToParts(date)
			.map((part) => [part.type, part.value]),
	);
	return `${parts.get('year')}/${Number(parts.get('month'))}/${Number(parts.get('day'))}`
		+ ` ${parts.get('hour')}:${parts.get('minute')}:${parts.get('second')}`;
}
