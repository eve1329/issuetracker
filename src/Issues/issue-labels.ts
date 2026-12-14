import {IssueLabel} from '../GitlabLoader/issue-types';

/**
 * GitCode returns labels as objects (`{id, name, color}`), not strings. Stringifying them
 * directly is what wrote `["[object Object]"]` into 1465 Issue notes, so every consumer reads
 * names through this helper.
 */
export function extractLabelNames(
	labels: string[] | Record<string, string> | IssueLabel[] | undefined | null,
): string[] {
	if (Array.isArray(labels)) {
		return labels
			.map((label) => {
				if (typeof label === 'string') {
					return label;
				}
				return label?.name ?? label?.title ?? '';
			})
			.map((name) => String(name).trim())
			.filter(Boolean);
	}

	return Object.keys(labels ?? {})
		.map((name) => String(name).trim())
		.filter(Boolean);
}
