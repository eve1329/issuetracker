import {
	buildIssueLedgerWs2,
	buildIssueLedgerWs2RowValues,
	ISSUE_LEDGER_WS2_HEADERS,
	IssueLedgerWs2Row,
} from '../../src/Reports/issue-ledger-ws2-builder';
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

function valuesOf(row: IssueLedgerWs2Row): string[] {
	return buildIssueLedgerWs2RowValues(row);
}

/** One row, as 29 cell values in header order. */
function valuesFor(issue: NormalizedIssueNote, settings = {}): string[] {
	return valuesOf(buildIssueLedgerWs2([issue], settings)[0]);
}

describe('ISSUE_LEDGER_WS2_HEADERS', () => {
	it('mirrors 线上「工作表 2」的 29 列表头逐字不差', () => {
		expect(ISSUE_LEDGER_WS2_HEADERS).toEqual([
			'社区', '仓库', 'issue 编号', '标题', '链接', '状态', '创建人', '内外部', '内外部',
			'分类（咨询/需求/bug）', '严重级别（致命/严重/一般/提示）', '创建时间', '创建时间-数据化',
			'创建时间-月-数据化', '首次响应时间', '首次响应时长', 'CPF 首次回复时间', '伙伴再次回复时间',
			'伙伴停留时间（按照现状保留）', '是否关联 pr', 'pr 链接', '标签', '评论数', '关闭时间',
			'关闭时间-数据化', '伙伴最后停留时长', '伙伴最后停留时长是否大于 14 天', '闭环时间', '最后更新时间',
		]);
		expect(ISSUE_LEDGER_WS2_HEADERS).toHaveLength(29);
	});

	it('keeps the two 内外部 columns, the three -数据化 columns and the 14 天 verdict column', () => {
		expect(ISSUE_LEDGER_WS2_HEADERS.filter((header) => header === '内外部')).toHaveLength(2);
		expect(ISSUE_LEDGER_WS2_HEADERS.filter((header) => header.endsWith('-数据化')))
			.toEqual(['创建时间-数据化', '创建时间-月-数据化', '关闭时间-数据化']);
		expect(ISSUE_LEDGER_WS2_HEADERS[25]).toBe('伙伴最后停留时长');
		expect(ISSUE_LEDGER_WS2_HEADERS[26]).toBe('伙伴最后停留时长是否大于 14 天');
		expect(ISSUE_LEDGER_WS2_HEADERS[28]).toBe('最后更新时间');
	});
});

describe('buildIssueLedgerWs2 行范围与顺序', () => {
	it('reuses the 24-column ledger row order and issue keys one for one', () => {
		const issues = [
			makeIssue({iid: 3, createdAt: '2026-07-03T09:00:00+08:00', updatedAt: '2026-07-03T09:00:00+08:00'}),
			makeIssue({
				iid: 5,
				createdAt: '2026-07-01T09:00:00+08:00',
				updatedAt: '2026-07-01T09:00:00+08:00',
				referencesFull: 'CPF-KMP-CMP/repo-a#5',
			}),
			makeIssue({iid: 9, state: 'closed', closedAt: '2026-07-10T09:00:00+08:00'}),
		];

		const ledgerRows = buildIssueLedger(issues, {}).rows;
		const ws2Rows = buildIssueLedgerWs2(issues, {});

		expect(ws2Rows.map((row) => row.issueKey)).toEqual(ledgerRows.map((row) => row.issueKey));
		expect(ws2Rows[0].issueNumber).toBe(5);
		expect(ws2Rows[1].issueNumber).toBe(3);
		expect(ws2Rows[2].issueNumber).toBe(9);
	});

	it('writes exactly 29 values per row, in header order', () => {
		const row = buildIssueLedgerWs2([makeIssue()], {})[0];

		expect(valuesOf(row)).toHaveLength(ISSUE_LEDGER_WS2_HEADERS.length);
		expect(valuesOf(row)[0]).toBe('CPF-KMP-CMP');
		expect(valuesOf(row)[1]).toBe('repo-a');
		expect(valuesOf(row)[2]).toBe('1');
		expect(valuesOf(row)[3]).toBe('普通外部问题');
		expect(valuesOf(row)[4]).toBe('https://gitcode.com/CPF-KMP-CMP/repo-a/issues/1');
		expect(valuesOf(row)[5]).toBe('open');
	});
});

describe('buildIssueLedgerWs2 列取值', () => {
	it('leaves the three -数据化 columns empty even when every date is present', () => {
		const values = valuesFor(makeIssue({
			state: 'closed',
			closedAt: '2026-09-01T09:00:00+08:00',
			updatedAt: '2026-09-01T09:00:00+08:00',
			firstResponseAt: '2026-07-27T10:00:00+08:00',
			timelineCheckedAt: '2026-09-02T09:00:00+08:00',
			lastMemberReplyAt: '2026-08-01T09:00:00+08:00',
		}));

		// M / N / Y —— 用户 2026-12-14 明确要求留空，不写 data 化后的日期值。
		expect(values[12]).toBe('');
		expect(values[13]).toBe('');
		expect(values[24]).toBe('');
		// 同一行的真实时间列仍然有值，证明留空是「按规则留空」而不是整行没数据。
		expect(values[11]).toBe('2026/7/27 09:00:00');
		expect(values[23]).toBe('2026/9/1 09:00:00');
	});

	it('fills both 内外部 columns with the same value', () => {
		const internal = valuesFor(makeIssue(), {internalMemberDirectory: {partner_a: '伙伴甲'}});
		const external = valuesFor(makeIssue({authorUsername: 'stranger_b'}));

		expect(internal[7]).toBe('内部');
		expect(internal[8]).toBe('内部');
		expect(external[7]).toBe('外部伙伴');
		expect(external[8]).toBe('外部伙伴');
		expect(internal[7]).toBe(internal[8]);
	});

	it('keeps 首次响应时间 and 首次响应时长 in their own columns', () => {
		const values = valuesFor(makeIssue({
			timelineCheckedAt: '2026-07-27T11:00:00+08:00',
			firstResponseAt: '2026-07-27T10:00:00+08:00',
		}));

		expect(values[14]).toBe('2026/7/27 10:00:00');
		expect(values[15]).toBe('0.04 天');
	});

	it('leaves 首次响应时间 empty when the note never recorded a human reply', () => {
		const values = valuesFor(makeIssue());

		expect(values[14]).toBe('');
		expect(values[15]).toBe('');
	});

	it('formats 首次响应时间 like every other timestamp and drops an unparsable value', () => {
		const values = valuesFor(makeIssue({firstResponseAt: '2026-12-31T23:30:00Z'}));
		const broken = valuesFor(makeIssue({firstResponseAt: 'not-a-date'}));

		expect(values[14]).toBe('2027/1/1 07:30:00');
		expect(broken[14]).toBe('');
	});

	it('answers 伙伴最后停留时长是否大于 14 天 with 是 / 否 and leaves it empty without a duration', () => {
		const over14 = valuesFor(makeIssue({
			state: 'closed',
			closedAt: '2026-09-01T09:00:00+08:00',
			timelineCheckedAt: '2026-09-02T09:00:00+08:00',
			lastMemberReplyAt: '2026-08-01T09:00:00+08:00',
		}));
		const under14 = valuesFor(makeIssue({
			state: 'closed',
			closedAt: '2026-09-01T09:00:00+08:00',
			timelineCheckedAt: '2026-09-02T09:00:00+08:00',
			lastMemberReplyAt: '2026-08-22T09:00:00+08:00',
		}));
		const open = valuesFor(makeIssue());

		expect(over14[25]).toBe('31.00 天');
		expect(over14[26]).toBe('是');
		expect(under14[25]).toBe('10.00 天');
		expect(under14[26]).toBe('否');
		expect(open[25]).toBe('');
		expect(open[26]).toBe('');
	});

	it('takes 严重级别 from the template value and falls back to the AI verdict', () => {
		const template = valuesFor(makeIssue({severity: '严重', aiSeverity: '致命'}));
		const ai = valuesFor(makeIssue({severity: '', aiSeverity: '致命'}));
		const none = valuesFor(makeIssue());

		expect(template[10]).toBe('严重');
		expect(ai[10]).toBe('致命');
		expect(none[10]).toBe('');
	});

	it('takes 分类 from the AI verdict first and the rule value as fallback', () => {
		const ai = valuesFor(makeIssue({aiCategory: '需求', requestKind: 'bug'}));
		const rule = valuesFor(makeIssue({requestKind: 'bug'}));

		expect(ai[9]).toBe('需求');
		expect(rule[9]).toBe('bug');
	});

	it('carries 创建人、伙伴列、pr 列、标签、评论数与最后更新时间 through', () => {
		const values = valuesFor(makeIssue({
			state: 'closed',
			closedAt: '2026-09-01T09:00:00+08:00',
			updatedAt: '2026-09-02T09:00:00+08:00',
			timelineCheckedAt: '2026-09-02T09:00:00+08:00',
			cpfFirstReplyAt: '2026-07-27T10:00:00+08:00',
			partnerNextReplyAt: '2026-07-28T10:00:00+08:00',
			partnerStayMs: 86_400_000,
			lastMemberReplyAt: '2026-08-01T09:00:00+08:00',
			relatedPulls: ['https://gitcode.com/CPF-KMP-CMP/repo-a/pull/12'],
			pullLinksCheckedAt: '2026-09-02T09:00:00+08:00',
			labels: ['P1', 'bug'],
			commentCount: 3,
		}));

		expect(values[6]).toBe('Partner A(partner_a)');
		expect(values[16]).toBe('2026/7/27 10:00:00');
		expect(values[17]).toBe('2026/7/28 10:00:00');
		expect(values[18]).toBe('1.00 天');
		expect(values[19]).toBe('是');
		expect(values[20]).toBe('https://gitcode.com/CPF-KMP-CMP/repo-a/pull/12');
		expect(values[21]).toBe('P1、bug');
		expect(values[22]).toBe('3');
		expect(values[27]).toBe('36.00 天');
		expect(values[28]).toBe('2026/9/2 09:00:00');
	});
});
