import {
	buildIssueLedgerWs2RowValues,
	ISSUE_LEDGER_WS2_HEADERS,
	IssueLedgerWs2Row,
} from './issue-ledger-ws2-builder';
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

/**
 * 工作表2 的 29 列台账（A–AC，对标线上腾讯文档当前表头）。本文件只负责排版：列序、取值与
 * 留空规则全在 `issue-ledger-ws2-builder.ts`，这里逐格照写。
 */

/** 零基列索引：E 链接、U pr 链接。 */
const LINK_COLUMN_INDEX = 4;
const PULL_LINK_COLUMN_INDEX = 20;

/** 表头 / 超链接 / 正文的样式下标（对应下面 cellXfs 的顺序）。 */
const HEADER_STYLE = 1;
const HYPERLINK_STYLE = 2;
const BODY_STYLE = 3;

const SHEET_NAME = '工作表2';

/** 一列一个宽度，顺序即表头顺序；与线上表/脚本版口径一致。 */
const COLUMN_WIDTHS = [
	8, 24, 10, 42, 40, 10, 20, 12, 12, 14,
	18, 20, 18, 20, 20, 14, 21, 21, 24, 12,
	40, 20, 10, 20, 18, 20, 26, 14, 20,
];

export function buildIssueLedgerWs2Xlsx(rows: IssueLedgerWs2Row[]): Uint8Array {
	const hyperlinks = collectHyperlinks(rows);

	return createStoredZip([
		{ name: '[Content_Types].xml', data: encode(buildContentTypesXml()) },
		{ name: '_rels/.rels', data: encode(buildRootRelationshipsXml()) },
		{ name: 'docProps/app.xml', data: encode(buildAppPropertiesXml()) },
		{ name: 'docProps/core.xml', data: encode(buildCorePropertiesXml('GitCode Issue Ledger (工作表2)')) },
		{ name: 'xl/workbook.xml', data: encode(buildWorkbookXml(SHEET_NAME)) },
		{ name: 'xl/_rels/workbook.xml.rels', data: encode(buildWorkbookRelationshipsXml()) },
		{ name: 'xl/styles.xml', data: encode(buildStylesXml()) },
		{ name: 'xl/worksheets/sheet1.xml', data: encode(buildWorksheetXml(rows, hyperlinks)) },
		{ name: 'xl/worksheets/_rels/sheet1.xml.rels', data: encode(buildSheetRelationshipsXml(hyperlinks)) },
	]);
}

/** 表头深蓝底白字 + 正文细边框，与线上手工表的观感一致。 */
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
    <xf numFmtId="0" fontId="2" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`);
}

/**
 * E 列挂 Issue 链接；U 列只给第一条 pr 挂链接（一个单元格只能有一个原生超链接），多条时文本
 * 仍换行完整写出。空 URL 不留悬空 relationship。
 */
function collectHyperlinks(rows: IssueLedgerWs2Row[]): XlsxHyperlink[] {
	const hyperlinks: XlsxHyperlink[] = [];

	rows.forEach((row, index) => {
		const rowNumber = index + 2;
		const issueUrl = (row.url ?? '').trim();
		if (issueUrl) {
			hyperlinks.push({cellRef: toCellReference(LINK_COLUMN_INDEX + 1, rowNumber), target: issueUrl});
		}

		const firstPullUrl = (Array.isArray(row.pullUrls) ? row.pullUrls : [])
			.map((url) => (typeof url === 'string' ? url.trim() : ''))
			.find(Boolean);
		if (firstPullUrl) {
			hyperlinks.push({cellRef: toCellReference(PULL_LINK_COLUMN_INDEX + 1, rowNumber), target: firstPullUrl});
		}
	});

	return hyperlinks;
}

function buildWorksheetXml(rows: IssueLedgerWs2Row[], hyperlinks: XlsxHyperlink[]) {
	const columns = COLUMN_WIDTHS
		.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`)
		.join('');
	const hyperlinkCellRefs = new Set(hyperlinks.map((hyperlink) => hyperlink.cellRef));
	const headerRow = `<row r="1" ht="28" customHeight="1">${ISSUE_LEDGER_WS2_HEADERS
		.map((header, index) => buildInlineStringCell(toCellReference(index + 1, 1), header, HEADER_STYLE))
		.join('')}</row>`;
	const dataRows = rows.map((row, index) => {
		const rowNumber = index + 2;
		return `<row r="${rowNumber}" ht="30" customHeight="1">${buildIssueLedgerWs2RowValues(row)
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
  <autoFilter ref="A1:${toColumnLetter(ISSUE_LEDGER_WS2_HEADERS.length)}${Math.max(rows.length + 1, 1)}"/>
  ${hyperlinkXml}
  <pageMargins left="0.3" right="0.3" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
</worksheet>`);
}
