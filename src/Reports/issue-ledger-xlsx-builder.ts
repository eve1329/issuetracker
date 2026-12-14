import {ISSUE_LEDGER_HEADERS, IssueLedgerRow} from './issue-ledger-builder';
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

/** Zero-based column indexes inside ISSUE_LEDGER_HEADERS. */
const LINK_COLUMN_INDEX = 4;
const PULL_LINK_COLUMN_INDEX = 17;

export function buildIssueLedgerXlsx(rows: IssueLedgerRow[]) {
	const hyperlinks = collectHyperlinks(rows);

	return createStoredZip([
		{ name: '[Content_Types].xml', data: encode(buildContentTypesXml()) },
		{ name: '_rels/.rels', data: encode(buildRootRelationshipsXml()) },
		{ name: 'docProps/app.xml', data: encode(buildAppPropertiesXml()) },
		{ name: 'docProps/core.xml', data: encode(buildCorePropertiesXml('GitCode Issue Ledger')) },
		{ name: 'xl/workbook.xml', data: encode(buildWorkbookXml('Issue Ledger')) },
		{ name: 'xl/_rels/workbook.xml.rels', data: encode(buildWorkbookRelationshipsXml()) },
		{ name: 'xl/styles.xml', data: encode(buildStylesXml()) },
		{ name: 'xl/worksheets/sheet1.xml', data: encode(buildWorksheetXml(rows, hyperlinks)) },
		{ name: 'xl/worksheets/_rels/sheet1.xml.rels', data: encode(buildSheetRelationshipsXml(hyperlinks)) },
	]);
}

function buildStylesXml() {
	return xmlDocument(`
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="5">
    <font><sz val="11"/><color theme="1"/><name val="Arial"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font>
    <font><u/><sz val="11"/><color rgb="FF0563C1"/><name val="Arial"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font>
    <font><u/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1F4E78"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF7F1D1D"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border><left style="thin"><color rgb="FFD9E2F3"/></left><right style="thin"><color rgb="FFD9E2F3"/></right><top style="thin"><color rgb="FFD9E2F3"/></top><bottom style="thin"><color rgb="FFD9E2F3"/></bottom><diagonal/></border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="6">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`);
}

/**
 * 每个带链接的单元格都要有自己的 relationship：链接列（E）挂 Issue URL，pr 链接列（R）只给
 * 第一条 pr 挂链接（一个单元格只能有一个 native hyperlink），多条时文本仍用换行完整写出。
 */
function collectHyperlinks(rows: IssueLedgerRow[]) {
	const hyperlinks: XlsxHyperlink[] = [];

	rows.forEach((row, index) => {
		const rowNumber = index + 2;
		const issueUrl = row.url.trim();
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

function buildWorksheetXml(rows: IssueLedgerRow[], hyperlinks: XlsxHyperlink[]) {
	// One width per header, in header order. CONTRACT (user directive 2026-12-11): these 23
	// positions A–W mirror 腾讯文档「工作表 2」 column for column; the 本地 → 在线（工作表 1）同步
	// runs on an explicit column mapping (see 工作区 sync-prompt-*.md). Any column added, dropped or
	// moved here has to change that mapping first — it pins names and positions, so a ledger that
	// moves first would make the sync write values into the wrong columns.
	const columnWidths = [16, 24, 10, 42, 40, 10, 20, 12, 12, 12, 21, 20, 16, 21, 21, 24, 12, 40, 20, 10, 21, 22, 18, 21];
	const columns = columnWidths
		.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`)
		.join('');
	const hyperlinkCellRefs = new Set(hyperlinks.map((hyperlink) => hyperlink.cellRef));
	const headerRow = `<row r="1" ht="28" customHeight="1">${ISSUE_LEDGER_HEADERS
		.map((header, index) => buildInlineStringCell(toCellReference(index + 1, 1), header, 1))
		.join('')}</row>`;
	const dataRows = rows.map((row, index) => {
		const rowNumber = index + 2;
		const cellStyleIndex = row.newlyClosed ? 4 : 3;
		const hyperlinkStyleIndex = row.newlyClosed ? 5 : 2;
		const values = [
			row.community,
			row.repository,
			String(row.issueNumber),
			row.title,
			row.url,
			row.state,
			row.creator,
			row.personnelType,
			row.category,
			row.severity,
			row.createdAt,
			row.firstResponder,
			row.firstResponseDuration,
			row.cpfFirstReplyAt,
			row.partnerNextReplyAt,
			row.partnerStayDuration,
			row.hasRelatedPull,
			row.pullUrls.join('\n'),
			row.labels,
			row.commentCount,
			row.closedAt,
			row.partnerLastStayDuration,
			row.closureDuration,
			row.updatedAt,
		];
		return `<row r="${rowNumber}" ht="30" customHeight="1">${values
			.map((value, columnIndex) => {
				const reference = toCellReference(columnIndex + 1, rowNumber);
				return buildInlineStringCell(
					reference,
					value,
					hyperlinkCellRefs.has(reference) ? hyperlinkStyleIndex : cellStyleIndex,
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
  <autoFilter ref="A1:${toColumnLetter(ISSUE_LEDGER_HEADERS.length)}${Math.max(rows.length + 1, 1)}"/>
  ${hyperlinkXml}
  <pageMargins left="0.3" right="0.3" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
</worksheet>`);
}
