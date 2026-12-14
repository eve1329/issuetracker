/**
 * 严重级别 extraction for the ledger's 严重级别（致命/严重/一般/提示）column.
 *
 * GitCode exposes no severity field on the Issue API — `priority` is 0 on every Issue sampled
 * (400 across two repos, 2026-12-11) and `issue_state` is always 待办的 — so the only source is
 * the 「### 严重程度」 section the repo's Issue template writes into the body. Issues filed
 * without that template simply have no severity, and the cell stays blank rather than guessing.
 */

export const ISSUE_SEVERITY_VALUES = ['致命', '严重', '一般', '提示'] as const;

const SECTION_PATTERN = /^[ \t]*#{1,6}[ \t]*严重程度[ \t]*:?[ \t]*$/m;
const INLINE_PATTERN = /严重程度[ \t]*[:：][ \t]*([^\n\r]+)/;

export function parseIssueSeverity(body: string | null | undefined): string {
	const text = body ?? '';
	if (!text) {
		return '';
	}

	const sectionMatch = text.match(SECTION_PATTERN);
	if (sectionMatch?.index !== undefined) {
		const afterSection = text.slice(sectionMatch.index + sectionMatch[0].length);
		for (const rawLine of afterSection.split(/\r?\n/)) {
			const line = rawLine.trim();
			if (!line) {
				continue;
			}
			// A new heading means the section was empty.
			if (line.startsWith('#')) {
				return '';
			}
			return normalizeSeverity(line);
		}
		return '';
	}

	const inlineMatch = text.match(INLINE_PATTERN);
	return inlineMatch ? normalizeSeverity(inlineMatch[1]) : '';
}

function normalizeSeverity(value: string) {
	// Trailing punctuation and the whitespace around it are dropped together, so a template that
	// writes 「一般 ；」 still resolves; anything else stays unrecognised rather than guessed.
	const candidate = value.trim().replace(/[。.；;\s]+$/, '');
	return (ISSUE_SEVERITY_VALUES as readonly string[]).includes(candidate) ? candidate : '';
}
