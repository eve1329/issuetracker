import {
	DEFAULT_ISSUE_OVERDUE_DAYS,
	normalizeIssueOverdueDays,
	resolveIssueOverdueStatus,
} from '../../src/Issues/issue-overdue';

// 2026-11-04T09:00:00Z, i.e. 17:00 in Asia/Shanghai.
const NOW = Date.parse('2026-11-04T09:00:00.000Z');

function makeIssue(overrides: Partial<{state: string; createdAt: string; lastResponseAt: string}> = {}) {
	return {
		state: 'open',
		createdAt: '2026-10-01T09:00:00.000Z',
		lastResponseAt: '',
		...overrides,
	};
}

describe('normalizeIssueOverdueDays', () => {
	it('keeps a positive threshold and falls back to 14 days otherwise', () => {
		expect(normalizeIssueOverdueDays(7)).toBe(7);
		expect(normalizeIssueOverdueDays('21')).toBe(21);
		expect(normalizeIssueOverdueDays('')).toBe(DEFAULT_ISSUE_OVERDUE_DAYS);
		expect(normalizeIssueOverdueDays(0)).toBe(DEFAULT_ISSUE_OVERDUE_DAYS);
		expect(normalizeIssueOverdueDays(-3)).toBe(DEFAULT_ISSUE_OVERDUE_DAYS);
		expect(normalizeIssueOverdueDays('abc')).toBe(DEFAULT_ISSUE_OVERDUE_DAYS);
		expect(normalizeIssueOverdueDays(undefined)).toBe(DEFAULT_ISSUE_OVERDUE_DAYS);
	});
});

describe('resolveIssueOverdueStatus', () => {
	it('counts the silence from the last other-person reply', () => {
		const status = resolveIssueOverdueStatus(
			makeIssue({lastResponseAt: '2026-10-15T09:00:00.000Z'}),
			{now: NOW},
		);

		expect(status).toEqual({
			isOpen: true,
			isOverdue: true,
			hasResponse: true,
			silentDays: 20,
			daysOverdue: 6,
			baselineAt: '2026-10-15T09:00:00.000Z',
		});
	});

	it('is overdue from the exact day the threshold is reached', () => {
		const status = resolveIssueOverdueStatus(
			makeIssue({lastResponseAt: '2026-10-21T09:00:00.000Z'}),
			{now: NOW},
		);

		expect(status.isOverdue).toBe(true);
		expect(status.silentDays).toBe(14);
		expect(status.daysOverdue).toBe(0);
	});

	it('stays inside the window while a reply is recent', () => {
		const status = resolveIssueOverdueStatus(
			makeIssue({lastResponseAt: '2026-10-29T09:00:00.000Z'}),
			{now: NOW},
		);

		expect(status).toEqual(expect.objectContaining({
			isOverdue: false,
			hasResponse: true,
			silentDays: 6,
			daysOverdue: 0,
		}));
	});

	it('falls back to the creation time when nobody ever replied', () => {
		const status = resolveIssueOverdueStatus(makeIssue(), {now: NOW});

		expect(status).toEqual(expect.objectContaining({
			isOverdue: true,
			hasResponse: false,
			silentDays: 34,
			daysOverdue: 20,
			baselineAt: '2026-10-01T09:00:00.000Z',
		}));
	});

	it('ignores a recorded reply older than the Issue itself', () => {
		const status = resolveIssueOverdueStatus(
			makeIssue({lastResponseAt: '2026-09-01T09:00:00.000Z'}),
			{now: NOW},
		);

		expect(status.hasResponse).toBe(false);
		expect(status.baselineAt).toBe('2026-10-01T09:00:00.000Z');
	});

	it('never marks a closed Issue overdue', () => {
		for (const state of ['closed', 'CLOSED']) {
			const status = resolveIssueOverdueStatus(makeIssue({state}), {now: NOW});

			expect(status).toEqual(expect.objectContaining({isOpen: false, isOverdue: false, daysOverdue: 0}));
		}
	});

	it('treats the GitLab-style opened state as open', () => {
		expect(resolveIssueOverdueStatus(makeIssue({state: 'opened'}), {now: NOW}).isOpen).toBe(true);
	});

	it('honours a custom threshold', () => {
		const status = resolveIssueOverdueStatus(
			makeIssue({lastResponseAt: '2026-10-25T09:00:00.000Z'}),
			{now: NOW, thresholdDays: 7},
		);

		expect(status).toEqual(expect.objectContaining({isOverdue: true, silentDays: 10, daysOverdue: 3}));
	});

	it('reports no overdue verdict when neither timestamp is usable', () => {
		const status = resolveIssueOverdueStatus(
			makeIssue({createdAt: 'not-a-date', lastResponseAt: ''}),
			{now: NOW},
		);

		expect(status).toEqual({
			isOpen: true,
			isOverdue: false,
			hasResponse: false,
			silentDays: 0,
			daysOverdue: 0,
			baselineAt: '',
		});
	});
});
