import {NormalizedIssueNote} from "../Issues/issue-note";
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
import {
	normalizeIssueOverdueDays,
	resolveIssueOverdueStatus,
} from '../Issues/issue-overdue';

export interface IssueLedgerSerialState {
	nextSerial: number;
	serialByIssueKey: Record<string, number>;
	issueStateByIssueKey?: Record<string, string>;
	startMonth?: string;
}

export interface IssueLedgerSettings {
	internalMemberDirectory?: Record<string, string>;
	internalUserWhitelist?: string[];
	/** GitCode account -> partner label (e.g. 卓易); matched authors show this label in Issue来源方. */
	partnerMemberDirectory?: Record<string, string>;
	internalReferencePrefixes?: string[];
	startMonth?: string;
	/** Silence threshold in days before an open Issue counts as 超期; defaults to 14. */
	overdueDays?: number;
	/** ISO timestamp used as "now" for the overdue computation; defaults to the current time. */
	referenceTime?: string;
}

export interface IssueLedgerRow {
	serial: number;
	issueKey: string;
	title: string;
	url: string;
	responsible: string;
	category: string;
	state: string;
	createdAt: string;
	username: string;
	name: string;
	/** Ledger Issue来源方: 内部, 外部伙伴, or a configured partner label such as 卓易. */
	personnelType: string;
	department: string;
	/** When the plugin's bot acknowledged the Issue; kept apart from the human first response. */
	robotResponseAt: string;
	robotResponseDuration: string;
	firstResponseAt: string;
	firstResponseDuration: string;
	lastResponseAt: string;
	overdue: string;
	isOverdue: boolean;
	newlyClosed: boolean;
	evidence: string;
}

export interface IssueLedgerBuildResult {
	rows: IssueLedgerRow[];
	serialState: IssueLedgerSerialState;
}

interface IssueOverdueContext {
	thresholdDays: number;
	now: number;
}

export const ISSUE_LEDGER_HEADERS = [
	'序号',
	'问题',
	'链接',
	'响应人/责任人',
	'分类',
	'状态',
	'Issue来源方',
	'code账号',
	'姓名',
	'公司部门',
	'创建时间',
	'机器人响应时间',
	'机器人响应时长',
	'首次响应时间',
	'首次响应时长',
	'最后回复时间',
	'超期',
];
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
	const overdueContext = {
		thresholdDays: normalizeIssueOverdueDays(settings.overdueDays),
		now: resolveReferenceTime(settings.referenceTime),
	};
	const internalEvidenceByUsername = buildInternalAuthorEvidenceIndex(uniqueIssues, settings, startMonth);
	const eligibleIssues = uniqueIssues.filter((issue) => isOnOrAfterStartMonth(issue, startMonth));
	const eligibleIssueKeys = new Set(eligibleIssues.map(buildIssueKey));
	const shouldResetSerialState = normalizeStartMonth(previousState?.startMonth) !== startMonth;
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

	for (const issue of [...eligibleIssues].filter((issue) => !isClosedIssue(issue)).sort(compareNewIssues)) {
		const issueKey = buildIssueKey(issue);
		if (!serialByIssueKey[issueKey]) {
			serialByIssueKey[issueKey] = nextSerial;
			nextSerial += 1;
		}
	}

	const rows = eligibleIssues
		.filter((issue) => !isClosedIssue(issue) || previouslyTrackedIssueKeys.has(buildIssueKey(issue)))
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
				overdueContext,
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
	overdueContext: IssueOverdueContext,
	newlyClosed: boolean,
): IssueLedgerRow {
	const username = normalizeUsername(issue.authorUsername);
	const directoryName = directory.get(username);
	const isWhitelisted = whitelist.has(username);
	const internalEvidence = findInternalIssueEvidence(issue.title, settings.internalReferencePrefixes)?.value;
	const relatedIdentityEvidence = findRelatedIdentityEvidence(
		internalEvidenceByUsername.get(username),
		buildIssueKey(issue),
	);
	// A configured partner label wins over the internal/external identity: the Issue来源方
	// column answers "which organization filed this", and partner members keep their existing
	// whitelist-driven behavior (auto-reply, notifications) because those paths read the
	// whitelist and member directory directly, never this row.
	const partnerSource = (partnerDirectory.get(username) ?? '').trim();
	const identity = partnerSource
		? {personnelType: partnerSource, evidence: '伙伴目录'}
		: resolveConfirmedInternalIdentity(issue, directoryName, isWhitelisted);
	const personnelType = identity?.personnelType
		?? (internalEvidence || relatedIdentityEvidence ? '内部' : '外部伙伴');
	const evidence = identity?.evidence
		?? internalEvidence
		?? (relatedIdentityEvidence ? formatRelatedIdentityEvidence(relatedIdentityEvidence) : null)
		?? (username ? '外部账号' : '未提供账号，未命中内部编号或工作标记');
	// Without a completed comment scan the last reply time is unknown, and a creation-time
	// fallback would accuse an Issue that may well have been answered yesterday. Blank beats
	// wrong: the cell stays empty until a scan records either a reply or a confirmed silence.
	// Tolerate a note written before this metric existed (or hand-edited in the vault): one
	// malformed note must not take down the whole ledger write and mark the sync degraded.
	const repliesScanned = Boolean((issue.lastResponseCheckedAt ?? '').trim());
	// The robot acknowledgement column carries the same honesty rule: a note written before the
	// column existed has never been scanned for acks, and "无机器人回复" there would state a fact
	// nobody checked. Only a completed scan of a still-open Issue may say so.
	const autoReplyScanned = Boolean((issue.autoReplyCheckedAt ?? '').trim());
	const overdueStatus = resolveIssueOverdueStatus(
		{
			state: issue.state,
			createdAt: issue.createdAt,
			// 超期口径（用户 2026-11-06 定义）：最后一次「提问人以外的回复」起算静默时钟，
			// 机器人「已收到」ack 也算回复。ack 每 issue 至多一条（投递状态表 + 投递前实时
			// 校验 + marker/模板双通道判重），故 firstAutoReplyAt 就是机器人回复的时刻。
			lastResponseAt: resolveOverdueClockResponse(issue.lastResponseAt, issue.firstAutoReplyAt),
		},
		{thresholdDays: overdueContext.thresholdDays, now: overdueContext.now},
	);

	return {
		serial,
		issueKey: buildIssueKey(issue),
		title: issue.title,
		url: issue.webUrl,
		responsible: '',
		category: formatCategory(issue.requestKind),
		state: issue.state,
		createdAt: formatCreatedAt(issue.createdAt),
		username: issue.authorUsername,
		name: resolveNameCell(personnelType, directoryName, issue.authorName),
		personnelType,
		department: '',
		robotResponseAt: formatRobotResponseCell(
			issue.createdAt,
			issue.firstAutoReplyAt,
			autoReplyScanned && overdueStatus.isOpen,
		),
		robotResponseDuration: formatResponseDuration(issue.createdAt, issue.firstAutoReplyAt),
		firstResponseAt: formatFirstResponseCell(
			issue.createdAt,
			issue.firstResponseAt,
			repliesScanned && overdueStatus.isOpen,
		),
		firstResponseDuration: formatResponseDuration(issue.createdAt, issue.firstResponseAt),
		lastResponseAt: formatLastResponseCell(
			issue.createdAt,
			issue.lastResponseAt,
			repliesScanned && overdueStatus.isOpen,
		),
		overdue: formatOverdueLabel(overdueStatus, repliesScanned),
		isOverdue: overdueStatus.isOverdue && repliesScanned,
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

/**
 * The 超期 clock runs from the latest reply by anyone other than the author, robot acks
 * included (user-defined 2026-11-06): a bot "已收到" restarts the silence window exactly like
 * a human reply does. The 最后回复时间 column deliberately stays human-only — the robot column
 * already shows the ack — so the merge happens here, at the overdue input, and nowhere else.
 */
function resolveOverdueClockResponse(lastResponseAt: string | undefined, firstAutoReplyAt: string | undefined) {
	const humanReply = (lastResponseAt ?? '').trim();
	const robotReply = (firstAutoReplyAt ?? '').trim();
	const humanTime = Date.parse(humanReply);
	const robotTime = Date.parse(robotReply);
	return Number.isFinite(robotTime) && (!Number.isFinite(humanTime) || robotTime > humanTime)
		? robotReply
		: humanReply;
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
 * 内部 rows keep the authoritative directory name with the GitCode display name as fallback.
 * Partner-labeled rows (e.g. 卓易) show the directory name when the account is also listed in
 * the internal member directory and stay blank otherwise; plain 外部伙伴 rows never have a
 * directory name, so their cell stays blank exactly as before.
 */
function resolveNameCell(personnelType: string, directoryName: string | undefined, authorName: string) {
	if (personnelType === '内部') {
		return (directoryName || authorName).trim();
	}

	return directoryName?.trim() ?? '';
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

function formatResponseTimestamp(createdAt: string, responseAt: string | undefined) {
	const normalizedResponseAt = responseAt?.trim() ?? '';
	const createdTime = Date.parse(createdAt);
	const responseTime = Date.parse(normalizedResponseAt);
	if (!normalizedResponseAt || !Number.isFinite(createdTime) || !Number.isFinite(responseTime) || responseTime < createdTime) {
		return '';
	}

	return formatCreatedAt(normalizedResponseAt);
}

/**
 * A scanned open Issue with no other-person reply has genuinely never been answered, so say
 * that instead of leaving the cell blank. Anything else stays blank on purpose: an unscanned
 * Issue is unknown, and closed Issues are never scanned, where "从未回复" would be a guess
 * presented as a fact.
 */
function formatLastResponseCell(createdAt: string, lastResponseAt: string | undefined, neverAnswered: boolean) {
	return formatResponseTimestamp(createdAt, lastResponseAt) || (neverAnswered ? '从未回复' : '');
}

/**
 * Same rule as the last-reply cell, on the robot side: a scanned open Issue the bot never
 * acknowledged says so explicitly — an empty cell would be indistinguishable from "not scanned
 * yet", and this ledger is read as an accountability record. Unscanned and closed Issues stay
 * blank, because "无机器人回复" there would be a guess presented as a fact.
 */
function formatRobotResponseCell(createdAt: string, firstAutoReplyAt: string | undefined, neverAcknowledged: boolean) {
	return formatResponseTimestamp(createdAt, firstAutoReplyAt) || (neverAcknowledged ? '无机器人回复' : '');
}

/**
 * The first-response cell follows the same rule as the two columns beside it: a scanned open
 * Issue nobody answered says so, because a blank would be indistinguishable from "not scanned
 * yet" and this column is the responsiveness KPI. Closed and unscanned rows stay blank — their
 * comments were never fetched, so "无真人响应" there would be a guess presented as a fact.
 */
function formatFirstResponseCell(createdAt: string, firstResponseAt: string | undefined, neverResponded: boolean) {
	return formatResponseTimestamp(createdAt, firstResponseAt) || (neverResponded ? '无真人响应' : '');
}

function formatOverdueLabel(
	status: {isOpen: boolean; isOverdue: boolean; daysOverdue: number},
	repliesScanned: boolean,
) {
	if (!status.isOpen || !repliesScanned) {
		return '';
	}

	if (!status.isOverdue) {
		return '未超期';
	}

	return status.daysOverdue > 0 ? `超期${status.daysOverdue}天` : '超期';
}

function resolveReferenceTime(referenceTime: string | undefined) {
	const parsed = Date.parse(referenceTime?.trim() ?? '');
	return Number.isFinite(parsed) ? parsed : Date.now();
}

/**
 * Creation-to-reply elapsed time, shared by the robot and the human columns so both are rounded
 * and rendered identically and can be compared cell by cell.
 */
function formatResponseDuration(createdAt: string, responseAt: string | undefined) {
	const normalizedResponseAt = responseAt?.trim() ?? '';
	if (!normalizedResponseAt) {
		return '';
	}

	const createdTime = Date.parse(createdAt);
	const responseTime = Date.parse(normalizedResponseAt);
	if (!Number.isFinite(createdTime) || !Number.isFinite(responseTime) || responseTime < createdTime) {
		return '';
	}

	let remainingMinutes = Math.floor((responseTime - createdTime) / 60_000);
	const days = Math.floor(remainingMinutes / (24 * 60));
	remainingMinutes -= days * 24 * 60;
	const hours = Math.floor(remainingMinutes / 60);
	const minutes = remainingMinutes - hours * 60;
	return [
		...(days ? [`${days}天`] : []),
		...(hours ? [`${hours}小时`] : []),
		`${minutes}分钟`,
	].join(' ');
}

function formatCategory(requestKind: NormalizedIssueNote['requestKind']) {
	switch (requestKind) {
		case 'bug':
			return '缺陷';
		case 'requirement':
			return '需求';
		default:
			return '';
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
