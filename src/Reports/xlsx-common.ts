/**
 * Low-level SpreadsheetML + stored-zip helpers shared by the ledger workbooks
 * (`issue-ledger-xlsx-builder` = 24-column new ledger, `issue-ledger-legacy-xlsx-builder` = 18-column
 * legacy ledger). Extracted 2026-12-14 so a second workbook could be produced without copying the
 * zip/CRC/XML machinery; the emitted bytes of the 24-column workbook are unchanged (the worksheet,
 * styles and entry order stay in each builder).
 */

export interface ZipEntry {
	name: string;
	data: Uint8Array;
}

export interface XlsxHyperlink {
	cellRef: string;
	target: string;
}

const encoder = new TextEncoder();
const crcTable = createCrcTable();

export function encode(value: string) {
	return encoder.encode(value);
}

export function xmlDocument(content: string) {
	return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${content.trim()}`;
}

export function escapeXml(value: string) {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&apos;');
}

export function toCellReference(column: number, row: number) {
	return `${toColumnLetter(column)}${row}`;
}

export function toColumnLetter(column: number) {
	let value = column;
	let letters = '';
	while (value > 0) {
		const remainder = (value - 1) % 26;
		letters = String.fromCharCode(65 + remainder) + letters;
		value = Math.floor((value - 1) / 26);
	}
	return letters;
}

export function buildInlineStringCell(reference: string, value: string, styleIndex: number) {
	const preserveWhitespace = /^\s|\s$|\n/.test(value) ? ' xml:space="preserve"' : '';
	return `<c r="${reference}" s="${styleIndex}" t="inlineStr"><is><t${preserveWhitespace}>${escapeXml(value)}</t></is></c>`;
}

export function buildContentTypesXml() {
	return xmlDocument(`
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`);
}

export function buildRootRelationshipsXml() {
	return xmlDocument(`
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`);
}

export function buildAppPropertiesXml() {
	return xmlDocument(`
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">
  <Application>IssueTracker</Application>
</Properties>`);
}

export function buildCorePropertiesXml(title: string) {
	return xmlDocument(`
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:creator>IssueTracker</dc:creator>
  <dc:title>${escapeXml(title)}</dc:title>
  <dcterms:created xsi:type="dcterms:W3CDTF">2026-01-01T00:00:00Z</dcterms:created>
</cp:coreProperties>`);
}

export function buildWorkbookXml(sheetName: string) {
	return xmlDocument(`
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <bookViews><workbookView/></bookViews>
  <sheets><sheet name="${escapeXml(sheetName)}" sheetId="1" r:id="rId1"/></sheets>
</workbook>`);
}

export function buildWorkbookRelationshipsXml() {
	return xmlDocument(`
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`);
}

export function buildSheetRelationshipsXml(hyperlinks: XlsxHyperlink[]) {
	const relationships = hyperlinks
		.map((hyperlink, index) => `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${escapeXml(hyperlink.target)}" TargetMode="External"/>`)
		.join('');
	return xmlDocument(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relationships}</Relationships>`);
}

export function createStoredZip(entries: ZipEntry[]) {
	const localEntries: Uint8Array[] = [];
	const centralDirectory: Uint8Array[] = [];
	let localOffset = 0;

	for (const entry of entries) {
		const name = encode(entry.name);
		const checksum = crc32(entry.data);
		const localHeader = concatBytes([
			uint32(0x04034b50), uint16(20), uint16(0x0800), uint16(0), uint16(0), uint16(0),
			uint32(checksum), uint32(entry.data.length), uint32(entry.data.length), uint16(name.length), uint16(0), name,
		]);
		localEntries.push(localHeader, entry.data);
		centralDirectory.push(concatBytes([
			uint32(0x02014b50), uint16(20), uint16(20), uint16(0x0800), uint16(0), uint16(0), uint16(0),
			uint32(checksum), uint32(entry.data.length), uint32(entry.data.length), uint16(name.length), uint16(0), uint16(0),
			uint16(0), uint16(0), uint32(0), uint32(localOffset), name,
		]));
		localOffset += localHeader.length + entry.data.length;
	}

	const centralDirectoryBytes = concatBytes(centralDirectory);
	const endOfCentralDirectory = concatBytes([
		uint32(0x06054b50), uint16(0), uint16(0), uint16(entries.length), uint16(entries.length),
		uint32(centralDirectoryBytes.length), uint32(localOffset), uint16(0),
	]);
	return concatBytes([...localEntries, centralDirectoryBytes, endOfCentralDirectory]);
}

function crc32(bytes: Uint8Array) {
	let checksum = 0xffffffff;
	for (const byte of bytes) {
		checksum = crcTable[(checksum ^ byte) & 0xff] ^ (checksum >>> 8);
	}
	return (checksum ^ 0xffffffff) >>> 0;
}

function createCrcTable() {
	const table: number[] = [];
	for (let index = 0; index < 256; index += 1) {
		let value = index;
		for (let bit = 0; bit < 8; bit += 1) {
			value = (value & 1) ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1);
		}
		table.push(value >>> 0);
	}
	return table;
}

function uint16(value: number) {
	const bytes = new Uint8Array(2);
	new DataView(bytes.buffer).setUint16(0, value, true);
	return bytes;
}

function uint32(value: number) {
	const bytes = new Uint8Array(4);
	new DataView(bytes.buffer).setUint32(0, value, true);
	return bytes;
}

function concatBytes(parts: Uint8Array[]) {
	const bytes = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
	let offset = 0;
	for (const part of parts) {
		bytes.set(part, offset);
		offset += part.length;
	}
	return bytes;
}
