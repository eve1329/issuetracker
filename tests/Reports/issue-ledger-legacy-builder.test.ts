import {
	buildLegacyIssueLedger,
	LEGACY_ISSUE_LEDGER_HEADERS,
} from '../../src/Reports/issue-ledger-legacy-builder';
import {buildIssueLedger} from '../../src/Reports/issue-ledger-builder';
import {NormalizedIssueNote} from '../../src/Issues/issue-note';

const BASE_ISSUE: NormalizedIssueNote = {
	id: 1,
	iid: 1,
	title: '普通外部问题',
	state: 'open',
	createdAt: '2026-07-27T09:00:00+08:00',
	updatedAt: '2026-07-27T09:00:00+08:00',
	webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/1',
	projectId: 1,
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
	timelineCheckedAt: '',
	relatedPulls: [],
	pullLinksCheckedAt: '',
	labels: [],
	issueTypeRaw: 'issue',
	requestKind: 'unknown',
	requestKindMatchedBy: 'none',
	referencesFull: 'CPF-KMP-CMP/repo-a#1',
};

/** Spreading a Partial over the base widens every key with `undefined`; the cast restores the note. */
function makeIssue(overrides: Partial<NormalizedIssueNote> = {}): NormalizedIssueNote {
	return {...BASE_ISSUE, ...overrides} as NormalizedIssueNote;
}

describe('LEGACY_ISSUE_LEDGER_HEADERS', () => {
	it('mirrors 线上「工作表1」的 18 列，A 列表头留空、两个「状态」列原样保留', () => {
		expect(LEGACY_ISSUE_LEDGER_HEADERS).toEqual([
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
		]);
		expect(LEGACY_ISSUE_LEDGER_HEADERS).toHaveLength(18);
		expect(LEGACY_ISSUE_LEDGER_HEADERS[0]).toBe('');
		// 线上原文就是「是否二次相应」（不是「响应」），逐字照抄，不要顺手改字。
		expect(LEGACY_ISSUE_LEDGER_HEADERS[14]).toBe('是否二次相应');
		expect(LEGACY_ISSUE_LEDGER_HEADERS.filter((header) => header === '状态')).toHaveLength(2);
	});
});

describe('buildLegacyIssueLedger 行范围与序号', () => {
	it('reuses the 24-column ledger serials and row order issue for issue', () => {
		const issues = [
			makeIssue({iid: 3, createdAt: '2026-07-03T09:00:00+08:00', updatedAt: '2026-07-03T09:00:00+08:00'}),
			makeIssue({
				iid: 5,
				createdAt: '2026-07-01T09:00:00+08:00',
				updatedAt: '2026-07-01T09:00:00+08:00',
				state: 'closed',
				closedAt: '2026-07-02T09:00:00+08:00',
			}),
			makeIssue({iid: 9, createdAt: '2026-07-05T09:00:00+08:00', updatedAt: '2026-07-05T09:00:00+08:00'}),
		];

		const legacyRows = buildLegacyIssueLedger(issues, {}, null);
		const newRows = buildIssueLedger(issues, {}, null).rows;

		expect(legacyRows.map((row) => [row.serial, row.issueKey]))
			.toEqual(newRows.map((row) => [row.serial, row.issueKey]));
		// 序号按创建时间（07-01 → 07-03 → 07-05），与新版一致。
		expect(legacyRows.map((row) => row.serial)).toEqual([1, 2, 3]);
		expect(legacyRows.map((row) => row.issueKey)).toEqual([
			'CPF-KMP-CMP/repo-a#5',
			'CPF-KMP-CMP/repo-a#3',
			'CPF-KMP-CMP/repo-a#9',
		]);
	});

	it('carries 问题 / 链接文本 / issue URL / 状态 from the note', () => {
		const [row] = buildLegacyIssueLedger([makeIssue({iid: 58, title: '崩溃问题'})], {}, null);

		expect(row.title).toBe('崩溃问题');
		expect(row.linkLabel).toBe('repo-a #58');
		expect(row.url).toBe('https://gitcode.com/CPF-KMP-CMP/repo-a/issues/1');
		expect(row.state).toBe('open');
	});

	it('leaves the historical hand-maintained columns blank', () => {
		const [row] = buildLegacyIssueLedger([makeIssue({requestKind: 'bug'})], {}, null);

		expect(row.responder).toBe('');
		expect(row.department).toBe('');
		expect(row.secondResponse).toBe('');
		expect(row.manualState).toBe('');
		expect(row.progress).toBe('');
	});
});

describe('buildLegacyIssueLedger 分类旧词表', () => {
	it('writes 缺陷 for bug and 需求 for requirement, unlike the 24-column ledger', () => {
		const legacyRows = buildLegacyIssueLedger([
			makeIssue({iid: 1, requestKind: 'bug', createdAt: '2026-07-01T09:00:00+08:00'}),
			makeIssue({iid: 2, requestKind: 'requirement', createdAt: '2026-07-02T09:00:00+08:00'}),
			makeIssue({iid: 3, requestKind: 'unknown', createdAt: '2026-07-03T09:00:00+08:00'}),
		], {}, null);
		const newRows = buildIssueLedger([
			makeIssue({iid: 1, requestKind: 'bug', createdAt: '2026-07-01T09:00:00+08:00'}),
			makeIssue({iid: 2, requestKind: 'requirement', createdAt: '2026-07-02T09:00:00+08:00'}),
			makeIssue({iid: 3, requestKind: 'unknown', createdAt: '2026-07-03T09:00:00+08:00'}),
		], {}, null).rows;

		expect(legacyRows.map((row) => row.category)).toEqual(['缺陷', '需求', '']);
		// 新版是 bug / 需求 / 咨询（外部未识别判咨询）——两套词表并存，互不影响。
		expect(newRows.map((row) => row.category)).toEqual(['bug', '需求', '咨询']);
	});
});

describe('buildLegacyIssueLedger 姓名旧口径', () => {
	const settings = {
		internalMemberDirectory: {dev_a: '开发甲', partner_b: '伙伴乙'},
		internalUserWhitelist: ['dev_a'],
		partnerMemberDirectory: {partner_b: '卓易'},
	};

	it('prefers the member directory name for internal authors and falls back to the GitCode display name', () => {
		const rows = buildLegacyIssueLedger([
			makeIssue({iid: 1, authorUsername: 'dev_a', authorName: 'GitCode Dev', createdAt: '2026-07-01T09:00:00+08:00'}),
			makeIssue({
				iid: 2,
				authorUsername: 'internal_no_dir',
				authorName: '内部无目录',
				isInternalAuthor: true,
				internalMatchedBy: 'whitelist',
				createdAt: '2026-07-02T09:00:00+08:00',
			}),
		], settings, null);

		expect(rows[0].name).toBe('开发甲');
		expect(rows[0].sourceParty).toBe('内部');
		expect(rows[1].name).toBe('内部无目录');
		expect(rows[1].sourceParty).toBe('内部');
	});

	it('uses a directory name for partners when there is one, and stays blank otherwise (old 口径)', () => {
		const rows = buildLegacyIssueLedger([
			makeIssue({iid: 1, authorUsername: 'partner_b', authorName: 'Partner B', createdAt: '2026-07-01T09:00:00+08:00'}),
			makeIssue({iid: 2, authorUsername: 'partner_a', authorName: 'Partner A', createdAt: '2026-07-02T09:00:00+08:00'}),
		], settings, null);

		expect(rows[0].name).toBe('伙伴乙');
		expect(rows[0].sourceParty).toBe('卓易');
		// 新版「创建人」列会回退成 Partner A；旧表这一列保持空白。
		expect(rows[1].name).toBe('');
		expect(rows[1].sourceParty).toBe('外部伙伴');
	});

	it('shows the configured partner label in Issue来源方 and keeps code账号 as the raw account', () => {
		const [row] = buildLegacyIssueLedger(
			[makeIssue({authorUsername: 'zhuoyi_a', authorName: '卓易同学'})],
			{partnerMemberDirectory: {zhuoyi_a: '卓易'}},
			null,
		);

		expect(row.sourceParty).toBe('卓易');
		expect(row.codeAccount).toBe('zhuoyi_a');
		expect(row.name).toBe('');
	});
});

describe('buildLegacyIssueLedger 机器人回复列', () => {
	const SCANNED = '2026-07-28T10:00:00+08:00';

	it('prints 无机器人回复 when the timeline was scanned, the issue is still open and no ack exists', () => {
		const [row] = buildLegacyIssueLedger([
			makeIssue({autoReplyCheckedAt: SCANNED}),
		], {}, null);

		expect(row.autoReplyAt).toBe('无机器人回复');
		expect(row.autoReplyDuration).toBe('');
	});

	it('stays blank when the issue is closed, even though it was scanned and never acked', () => {
		const [row] = buildLegacyIssueLedger([
			makeIssue({state: 'closed', closedAt: '2026-07-28T09:00:00+08:00', autoReplyCheckedAt: SCANNED}),
		], {}, null);

		expect(row.autoReplyAt).toBe('');
		expect(row.autoReplyDuration).toBe('');
	});

	it('stays blank when the auto-reply scan never ran', () => {
		const [row] = buildLegacyIssueLedger([makeIssue({autoReplyCheckedAt: ''})], {}, null);

		expect(row.autoReplyAt).toBe('');
		expect(row.autoReplyDuration).toBe('');
	});

	it('formats the ack timestamp in Asia/Shanghai plus the 创建 → ack duration', () => {
		const [row] = buildLegacyIssueLedger([
			makeIssue({
				createdAt: '2026-07-27T09:00:00+08:00',
				firstAutoReplyAt: '2026-07-28T10:05:00+08:00',
				autoReplyCheckedAt: SCANNED,
			}),
		], {}, null);

		expect(row.autoReplyAt).toBe('2026/7/28 10:05:00');
		expect(row.autoReplyDuration).toBe('1.05 天');
	});

	it('renders every duration in 天 with two decimals, so a 7-minute wait rounds to 0.00 天', () => {
		const [row] = buildLegacyIssueLedger([
			makeIssue({
				createdAt: '2026-07-27T09:00:00+08:00',
				firstAutoReplyAt: '2026-07-27T09:07:00+08:00',
				autoReplyCheckedAt: SCANNED,
			}),
		], {}, null);

		expect(row.autoReplyDuration).toBe('0.00 天');
	});
});

describe('buildLegacyIssueLedger 真人响应列', () => {
	it('formats the human first response timestamp and the 创建 → response duration', () => {
		const [row] = buildLegacyIssueLedger([
			makeIssue({
				createdAt: '2026-07-27T09:00:00+08:00',
				firstResponseAt: '2026-07-29T12:05:00+08:00',
				firstResponseCheckedAt: '2026-07-30T10:00:00+08:00',
			}),
		], {}, null);

		expect(row.firstResponseAt).toBe('2026/7/29 12:05:00');
		expect(row.firstResponseDuration).toBe('2.13 天');
	});

	it('leaves the 真人响应 columns empty instead of the retired 无真人响应 placeholder', () => {
		const [row] = buildLegacyIssueLedger([
			makeIssue({firstResponseAt: '', firstResponseCheckedAt: '2026-07-30T10:00:00+08:00'}),
		], {}, null);

		expect(row.firstResponseAt).toBe('');
		expect(row.firstResponseDuration).toBe('');
		expect(JSON.stringify(row)).not.toContain('无真人响应');
	});
});

describe('buildLegacyIssueLedger 超期', () => {
	const OVERDUE_SCANNED = '2026-07-26T10:00:00+08:00';
	const CREATED = '2026-07-01T09:00:00+08:00';

	function overdueRows(
		overrides: Partial<NormalizedIssueNote>,
		settings: {issueOverdueDays?: number; referenceTime?: string} = {},
	) {
		return buildLegacyIssueLedger([makeIssue({createdAt: CREATED, ...overrides})], settings, null);
	}

	it('writes 未超期 while the silence is still inside the 14-day default window', () => {
		const [row] = overdueRows({
			lastResponseAt: '2026-07-20T09:00:00+08:00',
			lastResponseCheckedAt: OVERDUE_SCANNED,
		}, {referenceTime: '2026-07-25T09:00:00+08:00'});

		expect(row.overdue).toBe('未超期');
	});

	it('writes 超期N天 with the days past the threshold', () => {
		const [row] = overdueRows({
			lastResponseAt: '2026-07-01T09:00:00+08:00',
			lastResponseCheckedAt: OVERDUE_SCANNED,
		}, {referenceTime: '2026-07-20T09:00:00+08:00'});

		expect(row.overdue).toBe('超期5天');
	});

	it('writes the bare 超期 when the silence is exactly the threshold', () => {
		const [row] = overdueRows({
			lastResponseAt: '2026-07-01T09:00:00+08:00',
			lastResponseCheckedAt: OVERDUE_SCANNED,
		}, {referenceTime: '2026-07-15T09:00:00+08:00'});

		expect(row.overdue).toBe('超期');
	});

	it('uses the configured issueOverdueDays threshold instead of the 14-day default', () => {
		const [row] = overdueRows({
			lastResponseAt: '2026-07-01T09:00:00+08:00',
			lastResponseCheckedAt: OVERDUE_SCANNED,
		}, {issueOverdueDays: 3, referenceTime: '2026-07-20T09:00:00+08:00'});

		expect(row.overdue).toBe('超期16天');
	});

	it('restarts the silence clock at the robot ack (old 口径 includes it)', () => {
		const [restarted] = overdueRows({
			lastResponseAt: '',
			firstAutoReplyAt: '2026-07-19T09:00:00+08:00',
			autoReplyCheckedAt: OVERDUE_SCANNED,
			lastResponseCheckedAt: OVERDUE_SCANNED,
		}, {referenceTime: '2026-07-25T09:00:00+08:00'});
		const [acked] = overdueRows({
			lastResponseAt: '',
			firstAutoReplyAt: '2026-07-01T12:00:00+08:00',
			autoReplyCheckedAt: OVERDUE_SCANNED,
			lastResponseCheckedAt: OVERDUE_SCANNED,
		}, {referenceTime: '2026-07-25T09:00:00+08:00'});

		expect(restarted.overdue).toBe('未超期');
		expect(acked.overdue).toBe('超期9天');
	});

	it('stays blank for a closed issue and for an unscanned last-response timeline', () => {
		const [closed] = overdueRows({
			state: 'closed',
			closedAt: '2026-07-02T09:00:00+08:00',
			lastResponseAt: '',
			lastResponseCheckedAt: OVERDUE_SCANNED,
		}, {referenceTime: '2026-07-25T09:00:00+08:00'});
		const [unscanned] = overdueRows({
			lastResponseAt: '',
			lastResponseCheckedAt: '',
		}, {referenceTime: '2026-07-25T09:00:00+08:00'});

		expect(closed.overdue).toBe('');
		expect(unscanned.overdue).toBe('');
	});
});
