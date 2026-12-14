import {buildLegacyIssueLedgerXlsx} from '../../src/Reports/issue-ledger-legacy-xlsx-builder';
import {LegacyIssueLedgerRow} from '../../src/Reports/issue-ledger-legacy-builder';

const BASE_ROW: LegacyIssueLedgerRow = {
	serial: 1,
	issueKey: 'CPF-KMP-CMP/repo-a#58',
	title: 'Issue with <XML> characters',
	linkLabel: 'kotlin #58',
	url: 'https://gitcode.com/CPF-KMP-CMP/kotlin/issues/58?from=legacy&view=detail',
	responder: '',
	category: '缺陷',
	state: 'open',
	sourceParty: '外部伙伴',
	codeAccount: 'partner_a',
	name: '',
	department: '',
	autoReplyAt: '2026/7/27 09:30:00',
	autoReplyDuration: '0.02 天',
	firstResponseAt: '',
	firstResponseDuration: '',
	secondResponse: '',
	manualState: '',
	progress: '',
	overdue: '未超期',
};

function makeRow(overrides: Partial<LegacyIssueLedgerRow> = {}): LegacyIssueLedgerRow {
	return {...BASE_ROW, ...overrides} as LegacyIssueLedgerRow;
}

function render(rows: LegacyIssueLedgerRow[]) {
	return new TextDecoder().decode(buildLegacyIssueLedgerXlsx(rows));
}

const EXPECTED_COLUMN_WIDTHS = [6, 42, 20, 16, 10, 10, 12, 18, 12, 16, 21, 16, 21, 16, 12, 10, 24, 12];

describe('buildLegacyIssueLedgerXlsx', () => {
	it('writes the 18 legacy headers with an empty A1 and 状态 twice', () => {
		const text = render([makeRow()]);
		const headerCells = text.match(/<c r="[A-Z]+1" s="1" t="inlineStr">/g) ?? [];

		expect(headerCells).toHaveLength(18);
		expect(text).toContain('<c r="A1" s="1" t="inlineStr"><is><t></t></is></c>');
		expect(text).toContain('<c r="B1" s="1" t="inlineStr"><is><t>问题</t></is></c>');
		expect(text).toContain('<c r="C1" s="1" t="inlineStr"><is><t>链接</t></is></c>');
		expect(text).toContain('<c r="F1" s="1" t="inlineStr"><is><t>状态</t></is></c>');
		expect(text).toContain('<c r="K1" s="1" t="inlineStr"><is><t>机器人回复时间</t></is></c>');
		expect(text).toContain('<c r="O1" s="1" t="inlineStr"><is><t>是否二次相应</t></is></c>');
		expect(text).toContain('<c r="P1" s="1" t="inlineStr"><is><t>状态</t></is></c>');
		expect(text).toContain('<c r="R1" s="1" t="inlineStr"><is><t>超期</t></is></c>');
		// 新版 24 列才有的列不该出现在旧表里。
		expect(text).not.toContain('内外部');
		expect(text).not.toContain('社区');
		expect(text).not.toContain('首次响应人');
	});

	it('writes 序号 in A and the row values in header order', () => {
		const text = render([makeRow()]);

		expect(text).toContain('<c r="A2" s="3" t="inlineStr"><is><t>1</t></is></c>');
		expect(text).toContain('<c r="B2" s="3" t="inlineStr"><is><t>Issue with &lt;XML&gt; characters</t></is></c>');
		expect(text).toContain('<c r="E2" s="3" t="inlineStr"><is><t>缺陷</t></is></c>');
		expect(text).toContain('<c r="F2" s="3" t="inlineStr"><is><t>open</t></is></c>');
		expect(text).toContain('<c r="G2" s="3" t="inlineStr"><is><t>外部伙伴</t></is></c>');
		expect(text).toContain('<c r="H2" s="3" t="inlineStr"><is><t>partner_a</t></is></c>');
		expect(text).toContain('<c r="K2" s="3" t="inlineStr"><is><t>2026/7/27 09:30:00</t></is></c>');
		expect(text).toContain('<c r="L2" s="3" t="inlineStr"><is><t>0.02 天</t></is></c>');
		expect(text).toContain('<c r="R2" s="3" t="inlineStr"><is><t>未超期</t></is></c>');
	});

	it('hangs a native hyperlink on the C cell while the shown text stays 仓库 #编号', () => {
		const text = render([makeRow()]);

		expect(text).toContain('<c r="C2" s="2" t="inlineStr"><is><t>kotlin #58</t></is></c>');
		expect(text).toContain('<hyperlink ref="C2" r:id="rId1"/>');
		expect(text).toContain('Target="https://gitcode.com/CPF-KMP-CMP/kotlin/issues/58?from=legacy&amp;view=detail"');
		expect(text).toContain('TargetMode="External"');
		expect(text).not.toContain('HYPERLINK(');
	});

	it('omits the hyperlink relationship when the row has no issue URL', () => {
		const text = render([makeRow({url: ''})]);

		expect(text).not.toContain('<hyperlink ref="C2"');
		expect(text).toContain('<c r="C2" s="3" t="inlineStr"><is><t>kotlin #58</t></is></c>');
	});

	it('freezes the header row and autofilters A1:R{rows + 1}', () => {
		const text = render([makeRow()]);

		expect(text).toContain('<autoFilter ref="A1:R2"/>');
		expect(text).toContain('<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>');
		expect(render([])).toContain('<autoFilter ref="A1:R1"/>');
		expect(render([makeRow(), makeRow({serial: 2})])).toContain('<autoFilter ref="A1:R3"/>');
	});

	it('applies the 18 legacy column widths and the 深蓝底白字 header style', () => {
		const text = render([makeRow()]);
		const expected = EXPECTED_COLUMN_WIDTHS
			.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`)
			.join('');

		expect(text).toContain(`<cols>${expected}</cols>`);
		expect(text).toContain('fgColor rgb="FF1F4E78"');
		expect(text).toContain('<color rgb="FFFFFFFF"/>');
		expect(text).toContain('<color rgb="FF0563C1"/>');
		expect(text).toContain('<border><left style="thin"><color rgb="FFD9E2F3"/></left>');
	});

	it('names the sheet 工作表1 so it lines up with the 腾讯文档 tab it mirrors', () => {
		const text = render([makeRow()]);

		expect(text).toContain('<sheet name="工作表1" sheetId="1" r:id="rId1"/>');
	});
});
