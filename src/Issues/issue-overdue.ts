export const DEFAULT_ISSUE_OVERDUE_DAYS = 14;

const DAY_IN_MS = 24 * 60 * 60 * 1000;

export interface IssueOverdueInput {
	state: string;
	createdAt: string;
	/**
	 * Latest reply that restarts the silence clock. Callers decide what counts: since 2026-11-06
	 * the ledger merges robot acknowledgements in (user-defined 超期口径), so this may already be
	 * a bot timestamp; the function itself only compares times.
	 */
	lastResponseAt: string;
}

export interface IssueOverdueStatus {
	/** Overdue is a live status: a closed Issue never counts, whatever its silence. */
	isOpen: boolean;
	isOverdue: boolean;
	/** False when nobody other than the author ever replied, so the clock starts at creation. */
	hasResponse: boolean;
	/** Whole days since the last real reply (or since creation when there is none). */
	silentDays: number;
	/** Whole days past the threshold; 0 while the Issue is still inside its window. */
	daysOverdue: number;
	baselineAt: string;
}

export interface IssueOverdueOptions {
	thresholdDays?: number;
	/** Reference time in ms; defaults to now. Sync passes its own syncTime for reproducibility. */
	now?: number;
}

export function normalizeIssueOverdueDays(value: unknown): number {
	const rawValue = typeof value === 'string' ? value.trim() : value;
	if (rawValue === '' || (typeof rawValue !== 'number' && typeof rawValue !== 'string')) {
		return DEFAULT_ISSUE_OVERDUE_DAYS;
	}

	const days = Number(rawValue);
	return Number.isFinite(days) && days >= 1
		? days
		: DEFAULT_ISSUE_OVERDUE_DAYS;
}

/**
 * An Issue is 超期 when no counted reply landed within the threshold. The clock runs from the
 * latest reply the caller counts (for the ledger since 2026-11-06: any reply by someone other
 * than the author, robot acknowledgements included); when no such reply exists it runs from the
 * creation time, so a never-answered Issue becomes overdue threshold days after it was opened.
 */
export function resolveIssueOverdueStatus(
	issue: IssueOverdueInput,
	options: IssueOverdueOptions = {},
): IssueOverdueStatus {
	const thresholdDays = normalizeIssueOverdueDays(options.thresholdDays);
	const now = Number.isFinite(options.now) ? (options.now as number) : Date.now();
	const isOpen = isOpenIssueState(issue.state);
	const createdTime = Date.parse(issue.createdAt?.trim() ?? '');
	const responseTime = Date.parse(issue.lastResponseAt?.trim() ?? '');
	const hasResponse = Number.isFinite(responseTime)
		&& (!Number.isFinite(createdTime) || responseTime >= createdTime);
	const baseline = hasResponse ? responseTime : createdTime;

	if (!Number.isFinite(baseline) || !Number.isFinite(now)) {
		return {isOpen, isOverdue: false, hasResponse, silentDays: 0, daysOverdue: 0, baselineAt: ''};
	}

	const silentDays = Math.max(0, Math.floor((now - baseline) / DAY_IN_MS));
	const isOverdue = isOpen && silentDays >= thresholdDays;

	return {
		isOpen,
		isOverdue,
		hasResponse,
		silentDays,
		daysOverdue: isOverdue ? silentDays - thresholdDays : 0,
		baselineAt: hasResponse ? issue.lastResponseAt.trim() : issue.createdAt.trim(),
	};
}

function isOpenIssueState(state: string | undefined) {
	const normalizedState = (state ?? '').trim().toLowerCase();
	return normalizedState === 'open' || normalizedState === 'opened';
}
