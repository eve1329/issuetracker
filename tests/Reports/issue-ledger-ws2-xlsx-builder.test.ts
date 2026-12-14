import {buildIssueLedgerWs2Xlsx} from '../../src/Reports/issue-ledger-ws2-xlsx-builder';
import {IssueLedgerWs2Row} from '../../src/Reports/issue-ledger-ws2-builder';

const PULL_URL_1 = 'https://gitcode.com/CPF-KMP-CMP/repo-a/pull/12';
const PULL_URL_2 = 'https://gitcode.com/CPF-KMP-CMP/repo-a/pull/13';

const BASE_ROW: IssueLedgerWs2Row = {
	issueKey: 'CPF-KMP-CMP/repo-a#1',
	community: 'CPF-KMP-CMP',
	repository: 'repo-a',
	issueNumber: 1,
	title: 'Issue with <XML> characters',
	url: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/1?from=ledger&view=detail',
	state: 'open',
	creator: 'Partner A(partner_a)',
	personnelType: '外部伙伴',
	category: 'bug',
	severity: '一般',
	createdAt: '2026/5/25 14:58:00',
	firstResponseAt: '2026/5/25 16:00:00',
	firstResponseDuration: '0.04 天',
	cpfFirstReplyAt: '',
	partnerNextReplyAt: '',
	partnerStayDuration: '',
	hasRelatedPull: '',
	pullUrls: [],
	labels: '',
	commentCount: '0',
	closedAt: '',
	partnerLastStayDuration: '',
	partnerLastStayOver14Days: '',
	closureDuration: '',
	updatedAt: '2026/5/26 18:00:00',
};

function makeRow(overrides: Partial<IssueLedgerWs2Row> = {}): IssueLedgerWs2Row {
	return {...BASE_ROW, ...overrides} as IssueLedgerWs2Row;
}

function render(rows: IssueLedgerWs2Row[]) {
	return new TextDecoder().decode(buildIssueLedgerWs2Xlsx(rows));
}

const EXPECTED_COLUMN_WIDTHS = [
	8, 24, 10, 42, 40, 10, 20, 12, 12, 14,
	18, 20, 18, 20, 20, 14, 21, 21, 24, 12,
	40, 20, 10, 20, 18, 20, 26, 14, 20,
];

describe('buildIssueLedgerWs2Xlsx', () => {
	it('names the sheet 工作表2 and writes all 29 headers in 线上 order', () => {
		const text = render([makeRow()]);
		const headerCells = text.match(/<c r="[A-Z]+1" s="1" t="inlineStr">/g) ?? [];

		expect(text).toContain('<sheet name="工作表2" sheetId="1" r:id="rId1"/>');
		expect(headerCells).toHaveLength(29);
		expect(text).toContain('<c r="A1" s="1" t="inlineStr"><is><t>社区</t></is></c>');
		expect(text).toContain('<c r="H1" s="1" t="inlineStr"><is><t>内外部</t></is></c>');
		expect(text).toContain('<c r="I1" s="1" t="inlineStr"><is><t>内外部</t></is></c>');
		expect(text).toContain('<c r="J1" s="1" t="inlineStr"><is><t>分类（咨询/需求/bug）</t></is></c>');
		expect(text).toContain('<c r="M1" s="1" t="inlineStr"><is><t>创建时间-数据化</t></is></c>');
		expect(text).toContain('<c r="O1" s="1" t="inlineStr"><is><t>首次响应时间</t></is></c>');
		expect(text).toContain('<c r="P1" s="1" t="inlineStr"><is><t>首次响应时长</t></is></c>');
		expect(text).toContain('<c r="U1" s="1" t="inlineStr"><is><t>pr 链接</t></is></c>');
		expect(text).toContain('<c r="AA1" s="1" t="inlineStr"><is><t>伙伴最后停留时长是否大于 14 天</t></is></c>');
		expect(text).toContain('<c r="AC1" s="1" t="inlineStr"><is><t>最后更新时间</t></is></c>');
		// H / I 两列表头同名，线上原文如此。
		expect(text).toContain(
			'<c r="H1" s="1" t="inlineStr"><is><t>内外部</t></is></c><c r="I1" s="1" t="inlineStr"><is><t>内外部</t></is></c>',
		);
		// 24 列版本的独有表头不该再出现在这张表里。
		expect(text).not.toContain('首次响应人');
	});

	it('writes the row values in header order, 内外部 twice and the -数据化 columns blank', () => {
		const text = render([makeRow()]);

		expect(text).toContain('<c r="A2" s="3" t="inlineStr"><is><t>CPF-KMP-CMP</t></is></c>');
		expect(text).toContain('<c r="C2" s="3" t="inlineStr"><is><t>1</t></is></c>');
		expect(text).toContain('<c r="D2" s="3" t="inlineStr"><is><t>Issue with &lt;XML&gt; characters</t></is></c>');
		expect(text).toContain('<c r="G2" s="3" t="inlineStr"><is><t>Partner A(partner_a)</t></is></c>');
		expect(text).toContain('<c r="H2" s="3" t="inlineStr"><is><t>外部伙伴</t></is></c>');
		expect(text).toContain('<c r="I2" s="3" t="inlineStr"><is><t>外部伙伴</t></is></c>');
		expect(text).toContain('<c r="M2" s="3" t="inlineStr"><is><t></t></is></c>');
		expect(text).toContain('<c r="N2" s="3" t="inlineStr"><is><t></t></is></c>');
		expect(text).toContain('<c r="Y2" s="3" t="inlineStr"><is><t></t></is></c>');
		expect(text).toContain('<c r="O2" s="3" t="inlineStr"><is><t>2026/5/25 16:00:00</t></is></c>');
		expect(text).toContain('<c r="AC2" s="3" t="inlineStr"><is><t>2026/5/26 18:00:00</t></is></c>');
	});

	it('applies the 29 column widths in header order', () => {
		const text = render([makeRow()]);
		const expected = EXPECTED_COLUMN_WIDTHS
			.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`)
			.join('');

		expect(EXPECTED_COLUMN_WIDTHS).toHaveLength(29);
		expect(text).toContain(`<cols>${expected}</cols>`);
	});

	it('hangs a native hyperlink on the 链接 cell (E) instead of a spreadsheet formula', () => {
		const text = render([makeRow()]);

		expect(text).toContain('<c r="E2" s="2" t="inlineStr"><is><t>https://gitcode.com/CPF-KMP-CMP/repo-a/issues/1?from=ledger&amp;view=detail</t></is></c>');
		expect(text).toContain('<hyperlink ref="E2" r:id="rId1"/>');
		expect(text).toContain('Target="https://gitcode.com/CPF-KMP-CMP/repo-a/issues/1?from=ledger&amp;view=detail"');
		expect(text).not.toContain('HYPERLINK(');
	});

	it('links only the first pull URL on the U cell and keeps the rest as text', () => {
		const text = render([makeRow({hasRelatedPull: '是', pullUrls: [PULL_URL_1, PULL_URL_2]})]);

		expect(text).toContain(`<c r="U2" s="2" t="inlineStr"><is><t xml:space="preserve">${PULL_URL_1}\n${PULL_URL_2}</t></is></c>`);
		expect(text).toContain('<hyperlink ref="U2" r:id="rId2"/>');
		expect(text).toContain(`Target="${PULL_URL_1}"`);
		expect(text).not.toContain(`Target="${PULL_URL_2}"`);
		expect(text).not.toContain('<hyperlink ref="V2"');
	});

	it('omits a hyperlink relationship when there is no URL to link', () => {
		const text = render([makeRow({url: '', hasRelatedPull: '否'})]);

		expect(text).not.toContain('<hyperlink ref="E2"');
		expect(text).not.toContain('<hyperlink ref="U2"');
		expect(text).toContain('<c r="E2" s="3" t="inlineStr"><is><t></t></is></c>');
		expect(text).toContain('<c r="T2" s="3" t="inlineStr"><is><t>否</t></is></c>');
	});

	it('freezes the header row and filters across all 29 columns (A1:AC{n})', () => {
		const text = render([makeRow()]);

		expect(text).toContain('<autoFilter ref="A1:AC2"/>');
		expect(text).toContain('<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>');
		expect(render([])).toContain('<autoFilter ref="A1:AC1"/>');
		expect(render([makeRow(), makeRow({issueKey: 'CPF-KMP-CMP/repo-a#2'})])).toContain('<autoFilter ref="A1:AC3"/>');
	});

	it('keeps the dark-blue header fill and thin body borders', () => {
		const text = render([makeRow()]);

		expect(text).toContain('<fonts count="3">');
		expect(text).toContain('<fills count="3">');
		expect(text).toContain('<cellXfs count="4">');
		expect(text).toContain('fgColor rgb="FF1F4E78"');
		expect(text).toContain('<color rgb="FFFFFFFF"/>');
		expect(text).toContain('<left style="thin"><color rgb="FFD9E2F3"/></left>');
		expect(text).toContain('<color rgb="FF0563C1"/>');
	});
});
