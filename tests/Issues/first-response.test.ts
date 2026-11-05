import {
	findFirstAutoReplyAt,
	findFirstHumanResponseAt,
	findIssueResponseTimestamps,
	findLastHumanResponseAt,
} from '../../src/Issues/first-response';

describe('findFirstHumanResponseAt', () => {
	it('returns the earliest ordinary comment from someone other than the Issue author', () => {
		const result = findFirstHumanResponseAt('Partner_A', [
			{authorUsername: 'partner_a', createdAt: '2026-06-17T09:15:00+08:00', isSystem: false},
			{authorUsername: 'reviewer_b', createdAt: '2026-06-17T10:20:00+08:00', isSystem: false},
			{authorUsername: 'reviewer_c', createdAt: '2026-06-17T09:45:00+08:00', isSystem: false},
			{authorUsername: 'reviewer_d', createdAt: '2026-06-17T09:30:00+08:00', isSystem: true},
		]);

		expect(result).toBe('2026-06-17T09:45:00+08:00');
	});

	it('ignores system notes, missing authors, and invalid timestamps', () => {
		const result = findFirstHumanResponseAt('partner_a', [
			{authorUsername: '', createdAt: '2026-06-17T09:20:00+08:00', isSystem: false},
			{authorUsername: 'reviewer_b', createdAt: 'not-a-date', isSystem: false},
			{authorUsername: 'reviewer_c', createdAt: '2026-06-17T09:25:00+08:00', isSystem: true},
		]);

		expect(result).toBe('');
	});
});

describe('findIssueResponseTimestamps', () => {
	const comments = [
		{authorUsername: 'partner_a', createdAt: '2026-06-17T09:15:00+08:00', isSystem: false},
		{authorUsername: 'reviewer_b', createdAt: '2026-06-17T09:45:00+08:00', isSystem: false},
		{authorUsername: 'system', createdAt: '2026-06-17T10:20:00+08:00', isSystem: true},
		{authorUsername: 'partner_a', createdAt: '2026-06-17T11:00:00+08:00', isSystem: false},
		{authorUsername: 'reviewer_c', createdAt: '2026-06-17T10:05:00+08:00', isSystem: false},
	];

	it('returns both ends of the reply window from one comment list', () => {
		expect(findIssueResponseTimestamps('Partner_A', comments)).toEqual({
			firstResponseAt: '2026-06-17T09:45:00+08:00',
			lastResponseAt: '2026-06-17T10:05:00+08:00',
			firstAutoReplyAt: '',
		});
	});

	it('ignores the author, system notes, blank authors, and invalid timestamps', () => {
		expect(findIssueResponseTimestamps('partner_a', [
			{authorUsername: 'partner_a', createdAt: '2026-06-17T09:15:00+08:00', isSystem: false},
			{authorUsername: '', createdAt: '2026-06-17T09:20:00+08:00', isSystem: false},
			{authorUsername: 'reviewer_b', createdAt: 'not-a-date', isSystem: false},
			{authorUsername: 'reviewer_c', createdAt: '2026-06-17T09:25:00+08:00', isSystem: true},
		])).toEqual({firstResponseAt: '', lastResponseAt: '', firstAutoReplyAt: ''});
	});

	it('exposes each end on its own for the metric and the overdue clock', () => {
		expect(findLastHumanResponseAt('partner_a', comments)).toBe('2026-06-17T10:05:00+08:00');
		expect(findFirstHumanResponseAt('partner_a', comments)).toBe('2026-06-17T09:45:00+08:00');
	});
});

describe('the robot acknowledgement timestamp', () => {
	it('reports the earliest acknowledgement and keeps it out of the human window', () => {
		expect(findIssueResponseTimestamps('partner_a', [
			{authorUsername: 'vin_chen', createdAt: '2026-06-17T09:20:00+08:00', isSystem: false, isAutoReply: true},
			{authorUsername: 'reviewer_b', createdAt: '2026-06-17T09:45:00+08:00', isSystem: false},
			{authorUsername: 'vin_chen', createdAt: '2026-06-17T09:10:00+08:00', isSystem: false, isAutoReply: true},
			{authorUsername: 'reviewer_c', createdAt: '2026-06-17T10:05:00+08:00', isSystem: false},
		])).toEqual({
			firstResponseAt: '2026-06-17T09:45:00+08:00',
			lastResponseAt: '2026-06-17T10:05:00+08:00',
			firstAutoReplyAt: '2026-06-17T09:10:00+08:00',
		});
	});

	it('counts an acknowledgement the Issue author posted, because it is matched by content', () => {
		// Identity is not a usable signal here: the bot posts with the same token account the
		// 2026-10-29 scripted bulk acknowledgement used, and that account can be the author too.
		const comments = [
			{authorUsername: 'vin_chen', createdAt: '2026-06-17T09:20:00+08:00', isSystem: false, isAutoReply: true},
		];

		expect(findFirstAutoReplyAt('vin_chen', comments)).toBe('2026-06-17T09:20:00+08:00');
		expect(findFirstHumanResponseAt('vin_chen', comments)).toBe('');
	});

	it('returns an empty robot time when the Issue was never acknowledged', () => {
		expect(findFirstAutoReplyAt('partner_a', [
			{authorUsername: 'reviewer_b', createdAt: '2026-06-17T09:45:00+08:00', isSystem: false},
		])).toBe('');
	});

	it('ignores a system note or an unreadable timestamp even when tagged as an acknowledgement', () => {
		expect(findFirstAutoReplyAt('partner_a', [
			{authorUsername: 'vin_chen', createdAt: '2026-06-17T09:20:00+08:00', isSystem: true, isAutoReply: true},
			{authorUsername: 'vin_chen', createdAt: 'not-a-date', isSystem: false, isAutoReply: true},
		])).toBe('');
	});

	it('reports the robot time when the acknowledgement is the only comment', () => {
		expect(findIssueResponseTimestamps('partner_a', [
			{authorUsername: 'vin_chen', createdAt: '2026-06-17T09:20:00+08:00', isSystem: false, isAutoReply: true},
		])).toEqual({
			firstResponseAt: '',
			lastResponseAt: '',
			firstAutoReplyAt: '2026-06-17T09:20:00+08:00',
		});
	});
});
