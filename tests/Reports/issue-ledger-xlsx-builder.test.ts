import {buildIssueLedgerXlsx} from '../../src/Reports/issue-ledger-xlsx-builder';
import {IssueLedgerRow} from '../../src/Reports/issue-ledger-builder';

function makeRow(overrides: Partial<IssueLedgerRow> = {}): IssueLedgerRow {
	return {
		serial: 1,
		issueKey: 'CPF-KMP-CMP/repo-a#1',
		title: 'Issue with <XML> characters',
		url: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/1?from=ledger&view=detail',
		responsible: '',
		category: '缺陷',
		state: 'open',
		createdAt: '2026/5/25 14:58:00',
		username: 'partner_a',
		name: 'Partner A',
		personnelType: '外部伙伴',
		department: '',
		firstResponseAt: '',
		firstResponseDuration: '',
		lastResponseAt: '',
		overdue: '未超期',
		isOverdue: false,
		newlyClosed: false,
		evidence: '未命中白名单或内部编号',
		...overrides,
	};
}

describe('buildIssueLedgerXlsx', () => {
	it('creates a native hyperlink relationship instead of a spreadsheet formula', () => {
		const text = new TextDecoder().decode(buildIssueLedgerXlsx([makeRow()]));

		expect(text).toContain('Issue Ledger');
		expect(text).toContain('repo-a #1');
		expect(text).not.toContain('打开 Issue');
		expect(text).toContain('<hyperlink ref="C2" r:id="rId1"/>');
		expect(text).toContain('Target="https://gitcode.com/CPF-KMP-CMP/repo-a/issues/1?from=ledger&amp;view=detail"');
		expect(text).toContain('Issue with &lt;XML&gt; characters');
		expect(text).not.toContain('HYPERLINK(');
	});

	it('omits a hyperlink relationship for blank issue URLs', () => {
		const text = new TextDecoder().decode(buildIssueLedgerXlsx([makeRow({url: ''})]));

		expect(text).not.toContain('<hyperlink ref="C2"');
		expect(text).toContain('<t></t>');
	});

	it('uses a dark high-contrast row style for an Issue that newly closed this sync', () => {
		const text = new TextDecoder().decode(buildIssueLedgerXlsx([makeRow({newlyClosed: true})]));

		expect(text).toContain('fgColor rgb="FF7F1D1D"');
		expect(text).toContain('<c r="A2" s="4"');
		expect(text).toContain('<c r="C2" s="5"');
		expect(text).toContain('<color rgb="FFFFFFFF"/>');
	});

	it('appends the last-reply and overdue columns and widens the autofilter', () => {
		const text = new TextDecoder().decode(buildIssueLedgerXlsx([
			makeRow({lastResponseAt: '2026/9/10 09:00:00', overdue: '超期41天', isOverdue: true}),
		]));

		expect(text).toContain('最后回复时间');
		expect(text).toContain('超期');
		expect(text).toContain('2026/9/10 09:00:00');
		expect(text).toContain('超期41天');
		expect(text).toContain('<autoFilter ref="A1:O2"/>');
	});

	it('highlights an overdue cell with the alert style', () => {
		const text = new TextDecoder().decode(buildIssueLedgerXlsx([
			makeRow({overdue: '超期41天', isOverdue: true}),
		]));

		expect(text).toContain('fgColor rgb="FFFFC7CE"');
		expect(text).toContain('<color rgb="FF9C0006"/>');
		expect(text).toContain('<c r="O2" s="6"');
		// The neighbouring last-reply cell keeps the ordinary row style.
		expect(text).toContain('<c r="N2" s="3"');
	});

	it('keeps the ordinary style when the Issue is not overdue', () => {
		const text = new TextDecoder().decode(buildIssueLedgerXlsx([makeRow({overdue: '未超期'})]));

		expect(text).toContain('<c r="O2" s="3"');
		expect(text).toContain('未超期');
	});
});
