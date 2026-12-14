import {LEGACY_ISSUE_LEDGER_HEADERS, LegacyIssueLedgerRow} from './issue-ledger-legacy-builder';
import {
	buildAppPropertiesXml,
	buildContentTypesXml,
	buildCorePropertiesXml,
	buildInlineStringCell,
	buildRootRelationshipsXml,
	buildSheetRelationshipsXml,
	buildWorkbookRelationshipsXml,
	buildWorkbookXml,
	createStoredZip,
	encode,
	toCellReference,
	toColumnLetter,
	XlsxHyperlink,
	xmlDocument,
} from './xlsx-common';

/** C 列（零基索引 2）承载 `仓库 #编号` 文本 + 原生超链接。 */
const LINK_COLUMN_INDEX = 2;

/** Header / hyperlink / body style indexes inside the cellXfs table below. */
const HEADER_STYLE = 1;
const HYPERLINK_STYLE = 2;
const BODY_STYLE = 3;

/**
 * 旧版 18 列台账（对标线上腾讯文档「工作表1」）。与 24 列新版台账并行输出，行序完全一致。
 */
export function buildLegacyIssueLedgerXlsx(rows: LegacyIssueLedgerRow[]) {
	const hyperlinks = collectHyperlinks(rows);

	return createStoredZip([
		{ name: '[Content_Types].xml', data: encode(buildContentTypesXml()) },
		{ name: '_rels/.rels', data: encode(buildRootRelationshipsXml()) },
		{ name: 'docProps/app.xml', data: encode(buildAppPropertiesXml()) },
		{ name: 'docProps/core.xml', data: encode(buildCorePropertiesXml('GitCode Issue Ledger (Legacy)')) },
		{ name: 'xl/workbook.xml', data: encode(buildWorkbookXml('工作表1')) },
		{ name: 'xl/_rels/workbook.xml.rels', data: encode(buildWorkbookRelationshipsXml()) },
		{ name: 'xl/styles.xml', data: encode(buildStylesXml()) },
		{ name: 'xl/worksheets/sheet1.xml', data: encode(buildWorksheetXml(rows, hyperlinks)) },
		{ name: 'xl/worksheets/_rels/sheet1.xml.rels', data: encode(buildSheetRelationshipsXml(hyperlinks)) },
	]);
}

function buildStylesXml() {
	return xmlDocument(`
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="3">
    <font><sz val="11"/><color theme="1"/><name val="Arial"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font>
    <font><u/><sz val="11"/><color rgb="FF0563C1"/><name val="Arial"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1F4E78"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border><left style="thin"><color rgb="FFD9E2F3"/></left><right style="thin"><color rgb="FFD9E2F3"/></right><top style="thin"><color rgb="FFD9E2F3"/></top><bottom style="thin"><color rgb="FFD9E2F3"/></bottom><diagonal/></border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="4">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`);
}

/** 只有 C 列挂链接，且该行必须真的有 issue URL——空 URL 不留悬空 relationship。 */
function collectHyperlinks(rows: LegacyIssueLedgerRow[]): XlsxHyperlink[] {
	const hyperlinks: XlsxHyperlink[] = [];

	rows.forEach((row, index) => {
		const target = (row.url ?? '').trim();
		if (!target) {
			return;
		}

		hyperlinks.push({cellRef: toCellReference(LINK_COLUMN_INDEX + 1, index + 2), target});
	});

	return hyperlinks;
}

function buildWorksheetXml(rows: LegacyIssueLedgerRow[], hyperlinks: XlsxHyperlink[]) {
	// One width per legacy header, in header order (18 columns A–R, mirroring 线上「工作表1」).
	const columnWidths = [6, 42, 20, 16, 10, 10, 12, 18, 12, 16, 21, 16, 21, 16, 12, 10, 24, 12];
	const columns = columnWidths
		.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`)
		.join('');
	const hyperlinkCellRefs = new Set(hyperlinks.map((hyperlink) => hyperlink.cellRef));
	const headerRow = `<row r="1" ht="28" customHeight="1">${LEGACY_ISSUE_LEDGER_HEADERS
		.map((header, index) => buildInlineStringCell(toCellReference(index + 1, 1), header, HEADER_STYLE))
		.join('')}</row>`;
	const dataRows = rows.map((row, index) => {
		const rowNumber = index + 2;
		const values = [
			String(row.serial),
			row.title,
			row.linkLabel,
			row.responder,
			row.category,
			row.state,
			row.sourceParty,
			row.codeAccount,
			row.name,
			row.department,
			row.autoReplyAt,
			row.autoReplyDuration,
			row.firstResponseAt,
			row.firstResponseDuration,
			row.secondResponse,
			row.manualState,
			row.progress,
			row.overdue,
		];
		return `<row r="${rowNumber}" ht="30" customHeight="1">${values
			.map((value, columnIndex) => {
				const reference = toCellReference(columnIndex + 1, rowNumber);
				return buildInlineStringCell(
					reference,
					value,
					hyperlinkCellRefs.has(reference) ? HYPERLINK_STYLE : BODY_STYLE,
				);
			})
			.join('')}</row>`;
	}).join('');
	const hyperlinkXml = hyperlinks.length > 0
		? `<hyperlinks>${hyperlinks.map((hyperlink, index) => `<hyperlink ref="${hyperlink.cellRef}" r:id="rId${index + 1}"/>`).join('')}</hyperlinks>`
		: '';

	return xmlDocument(`
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>
  <sheetFormatPr defaultRowHeight="20"/>
  <cols>${columns}</cols>
  <sheetData>${headerRow}${dataRows}</sheetData>
  <autoFilter ref="A1:${toColumnLetter(LEGACY_ISSUE_LEDGER_HEADERS.length)}${Math.max(rows.length + 1, 1)}"/>
  ${hyperlinkXml}
  <pageMargins left="0.3" right="0.3" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
</worksheet>`);
}
