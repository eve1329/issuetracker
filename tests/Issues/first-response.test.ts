import {
	findFirstOtherPersonResponseAt,
	findLastOtherPersonResponseAt,
	findOtherPersonResponseTimestamps,
} from '../../src/Issues/first-response';

describe('findFirstOtherPersonResponseAt', () => {
	it('returns the earliest ordinary comment from someone other than the Issue author', () => {
		const result = findFirstOtherPersonResponseAt('Partner_A', [
			{authorUsername: 'partner_a', createdAt: '2026-06-17T09:15:00+08:00', isSystem: false},
			{authorUsername: 'reviewer_b', createdAt: '2026-06-17T10:20:00+08:00', isSystem: false},
			{authorUsername: 'reviewer_c', createdAt: '2026-06-17T09:45:00+08:00', isSystem: false},
			{authorUsername: 'reviewer_d', createdAt: '2026-06-17T09:30:00+08:00', isSystem: true},
		]);

		expect(result).toBe('2026-06-17T09:45:00+08:00');
	});

	it('ignores system notes, missing authors, and invalid timestamps', () => {
		const result = findFirstOtherPersonResponseAt('partner_a', [
			{authorUsername: '', createdAt: '2026-06-17T09:20:00+08:00', isSystem: false},
			{authorUsername: 'reviewer_b', createdAt: 'not-a-date', isSystem: false},
			{authorUsername: 'reviewer_c', createdAt: '2026-06-17T09:25:00+08:00', isSystem: true},
		]);

		expect(result).toBe('');
	});
});

describe('findOtherPersonResponseTimestamps', () => {
	const comments = [
		{authorUsername: 'partner_a', createdAt: '2026-06-17T09:15:00+08:00', isSystem: false},
		{authorUsername: 'reviewer_b', createdAt: '2026-06-17T09:45:00+08:00', isSystem: false},
		{authorUsername: 'system', createdAt: '2026-06-17T10:20:00+08:00', isSystem: true},
		{authorUsername: 'partner_a', createdAt: '2026-06-17T11:00:00+08:00', isSystem: false},
		{authorUsername: 'reviewer_c', createdAt: '2026-06-17T10:05:00+08:00', isSystem: false},
	];

	it('returns both ends of the reply window from one comment list', () => {
		expect(findOtherPersonResponseTimestamps('Partner_A', comments)).toEqual({
			firstResponseAt: '2026-06-17T09:45:00+08:00',
			lastResponseAt: '2026-06-17T10:05:00+08:00',
		});
	});

	it('ignores the author, system notes, blank authors, and invalid timestamps', () => {
		expect(findOtherPersonResponseTimestamps('partner_a', [
			{authorUsername: 'partner_a', createdAt: '2026-06-17T09:15:00+08:00', isSystem: false},
			{authorUsername: '', createdAt: '2026-06-17T09:20:00+08:00', isSystem: false},
			{authorUsername: 'reviewer_b', createdAt: 'not-a-date', isSystem: false},
			{authorUsername: 'reviewer_c', createdAt: '2026-06-17T09:25:00+08:00', isSystem: true},
		])).toEqual({firstResponseAt: '', lastResponseAt: ''});
	});

	it('exposes the last reply on its own for the overdue clock', () => {
		expect(findLastOtherPersonResponseAt('partner_a', comments)).toBe('2026-06-17T10:05:00+08:00');
		expect(findFirstOtherPersonResponseAt('partner_a', comments)).toBe('2026-06-17T09:45:00+08:00');
	});
});
