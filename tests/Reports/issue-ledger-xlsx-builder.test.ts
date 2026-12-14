import {buildIssueLedgerXlsx} from '../../src/Reports/issue-ledger-xlsx-builder';
import {IssueLedgerRow} from '../../src/Reports/issue-ledger-builder';

const PULL_URL_1 = 'https://gitcode.com/CPF-KMP-CMP/repo-a/pull/12';
const PULL_URL_2 = 'https://gitcode.com/CPF-KMP-CMP/repo-a/pull/13';

const BASE_ROW: IssueLedgerRow = {
	serial: 1,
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
	firstResponder: '',
	firstResponseDuration: '',
	cpfFirstReplyAt: '',
	partnerNextReplyAt: '',
	partnerStayDuration: '',
	hasRelatedPull: '',
	pullUrls: [],
	labels: '',
	commentCount: '0',
	closedAt: '',
	partnerLastStayDuration: '',
	closureDuration: '',
	updatedAt: '2026/5/26 18:00:00',
	newlyClosed: false,
	evidence: '外部账号',
};

function makeRow(overrides: Partial<IssueLedgerRow> = {}): IssueLedgerRow {
	return {...BASE_ROW, ...overrides} as IssueLedgerRow;
}

function render(rows: IssueLedgerRow[]) {
	return new TextDecoder().decode(buildIssueLedgerXlsx(rows));
}

const EXPECTED_COLUMN_WIDTHS = [16, 24, 10, 42, 40, 10, 20, 12, 12, 12, 21, 20, 16, 21, 21, 24, 12, 40, 20, 10, 21, 22, 18, 21];

describe('buildIssueLedgerXlsx', () => {
	it('writes all 24 headers in 工作表 2 order plus 伙伴最后停留时长, A1 being 社区', () => {
		const text = render([makeRow()]);
		const headerCells = text.match(/<c r="[A-Z]+1" s="1" t="inlineStr">/g) ?? [];

		expect(headerCells).toHaveLength(24);
		expect(text).toContain('<c r="A1" s="1" t="inlineStr"><is><t>社区</t></is></c>');
		expect(text).toContain('<c r="B1" s="1" t="inlineStr"><is><t>仓库</t></is></c>');
		expect(text).toContain('<c r="C1" s="1" t="inlineStr"><is><t>issue 编号</t></is></c>');
		expect(text).toContain('<c r="E1" s="1" t="inlineStr"><is><t>链接</t></is></c>');
		expect(text).toContain('<c r="R1" s="1" t="inlineStr"><is><t>pr 链接</t></is></c>');
		expect(text).toContain('<c r="V1" s="1" t="inlineStr"><is><t>伙伴最后停留时长</t></is></c>');
		expect(text).toContain('<c r="X1" s="1" t="inlineStr"><is><t>最后更新时间</t></is></c>');
		expect(text).not.toContain('超期');
		expect(text).not.toContain('机器人回复时间');
		expect(text).not.toContain('code账号');
	});

	it('writes 社区 in A and the row values in header order, without a serial column', () => {
		const text = render([makeRow()]);

		expect(text).toContain('<c r="A2" s="3" t="inlineStr"><is><t>CPF-KMP-CMP</t></is></c>');
		expect(text).toContain('<c r="B2" s="3" t="inlineStr"><is><t>repo-a</t></is></c>');
		expect(text).toContain('<c r="C2" s="3" t="inlineStr"><is><t>1</t></is></c>');
		expect(text).toContain('<c r="D2" s="3" t="inlineStr"><is><t>Issue with &lt;XML&gt; characters</t></is></c>');
		expect(text).toContain('<c r="G2" s="3" t="inlineStr"><is><t>Partner A(partner_a)</t></is></c>');
		expect(text).toContain('<c r="H2" s="3" t="inlineStr"><is><t>外部伙伴</t></is></c>');
		expect(text).toContain('<c r="I2" s="3" t="inlineStr"><is><t>bug</t></is></c>');
		expect(text).toContain('<c r="J2" s="3" t="inlineStr"><is><t>一般</t></is></c>');
		expect(text).toContain('<c r="K2" s="3" t="inlineStr"><is><t>2026/5/25 14:58:00</t></is></c>');
		expect(text).toContain('<c r="T2" s="3" t="inlineStr"><is><t>0</t></is></c>');
		expect(text).toContain('<c r="X2" s="3" t="inlineStr"><is><t>2026/5/26 18:00:00</t></is></c>');
	});

	it('applies the 23 column widths in header order', () => {
		const text = render([makeRow()]);
		const expected = EXPECTED_COLUMN_WIDTHS
			.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`)
			.join('');

		expect(text).toContain(`<cols>${expected}</cols>`);
	});

	it('hangs a native hyperlink on the 链接 cell instead of a spreadsheet formula', () => {
		const text = render([makeRow()]);

		expect(text).toContain('<c r="E2" s="2" t="inlineStr"><is><t>https://gitcode.com/CPF-KMP-CMP/repo-a/issues/1?from=ledger&amp;view=detail</t></is></c>');
		expect(text).toContain('<hyperlink ref="E2" r:id="rId1"/>');
		expect(text).toContain('Target="https://gitcode.com/CPF-KMP-CMP/repo-a/issues/1?from=ledger&amp;view=detail"');
		expect(text).not.toContain('HYPERLINK(');
	});

	it('omits the hyperlink relationship for a blank issue URL', () => {
		const text = render([makeRow({url: ''})]);

		expect(text).not.toContain('<hyperlink ref="E2"');
		expect(text).toContain('<c r="E2" s="3" t="inlineStr"><is><t></t></is></c>');
	});

	it('writes every pull URL into R and links only the first one', () => {
		const text = render([makeRow({hasRelatedPull: '是', pullUrls: [PULL_URL_1, PULL_URL_2]})]);

		expect(text).toContain(`<c r="R2" s="2" t="inlineStr"><is><t xml:space="preserve">${PULL_URL_1}\n${PULL_URL_2}</t></is></c>`);
		expect(text).toContain('<hyperlink ref="R2" r:id="rId2"/>');
		expect(text).toContain(`Target="${PULL_URL_1}"`);
		expect(text).not.toContain(`Target="${PULL_URL_2}"`);
		expect(text).not.toContain('<hyperlink ref="S2"');
	});

	it('leaves R unlinked when no pull request is linked', () => {
		const text = render([makeRow({hasRelatedPull: '否'})]);

		expect(text).not.toContain('<hyperlink ref="R2"');
		expect(text).toContain('<c r="Q2" s="3" t="inlineStr"><is><t>否</t></is></c>');
		expect(text).toContain('<c r="R2" s="3" t="inlineStr"><is><t></t></is></c>');
	});

	it('widens the autofilter to the 24-column range and freezes the header row', () => {
		const text = render([makeRow()]);

		expect(text).toContain('<autoFilter ref="A1:X2"/>');
		expect(text).toContain('<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>');
		expect(render([])).toContain('<autoFilter ref="A1:X1"/>');
	});

	it('keeps the header, body, hyperlink and 本轮新关闭 styles', () => {
		const text = render([makeRow()]);
		const closed = render([makeRow({newlyClosed: true, pullUrls: [PULL_URL_1], hasRelatedPull: '是'})]);

		expect(text).toContain('<fonts count="5">');
		expect(text).toContain('<fills count="4">');
		expect(text).toContain('<cellXfs count="6">');
		expect(text).toContain('fgColor rgb="FF1F4E78"');
		expect(text).toContain('fgColor rgb="FF7F1D1D"');
		expect(text).toContain('<color rgb="FF0563C1"/>');
		// 本轮新关闭 rows keep the dark row style but still show their links in the link colour.
		expect(closed).toContain('<c r="A2" s="4"');
		expect(closed).toContain('<c r="E2" s="5"');
		expect(closed).toContain('<c r="R2" s="5"');
	});

	it('no longer ships the 超期 alert style', () => {
		const text = render([makeRow()]);

		expect(text).not.toContain('FFC7CE');
		expect(text).not.toContain('FF9C0006');
	});
});
