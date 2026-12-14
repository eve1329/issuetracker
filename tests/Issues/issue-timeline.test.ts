import {findIssueResponseTimestamps} from '../../src/Issues/first-response';
import {
	buildIssueTimeline,
	CommentParty,
	IssueTimeline,
	TimelineComment,
} from '../../src/Issues/issue-timeline';

const MINUTE = 60 * 1000;
/** 内部成员账号；其余账号一律视为伙伴侧。 */
const MEMBER_USERNAMES = ['chen_v', 'internal_a'];

function at(time: string) {
	return `2026-06-17T${time}:00+08:00`;
}

function classifyParty(username: string): CommentParty {
	return MEMBER_USERNAMES.includes(username.trim().toLowerCase()) ? 'member' : 'partner';
}

function comment(
	authorUsername: string,
	time: string,
	extra: Partial<TimelineComment> = {},
): TimelineComment {
	return {authorUsername, createdAt: at(time), isSystem: false, ...extra};
}

function buildTimeline(issueAuthor: string, comments: TimelineComment[]): IssueTimeline {
	return buildIssueTimeline(issueAuthor, comments, classifyParty);
}

describe('buildIssueTimeline', () => {
	it('derives every ledger column from a single comment scan', () => {
		const timeline = buildTimeline('partner_a', [
			comment('partner_a', '09:00'),
			{authorUsername: 'chen_v', authorName: '陈伟', createdAt: at('09:30'), isSystem: false},
			comment('partner_a', '10:00'),
		]);

		// lastResponseAt is the last reply by *someone other than the asker*, so the asker's own
		// 10:00 comment does not move it.
		expect(timeline).toEqual({
			firstResponseAt: at('09:30'),
			lastResponseAt: at('09:30'),
			firstAutoReplyAt: '',
			firstResponderUsername: 'chen_v',
			firstResponderName: '陈伟',
			cpfFirstReplyAt: at('09:30'),
			partnerNextReplyAt: at('10:00'),
			lastPartnerReplyAt: at('10:00'),
			lastMemberReplyAt: at('09:30'),
			partnerStayMs: 30 * MINUTE,
			readableCommentCount: 3,
		});
	});

	it('compares the author username case- and whitespace-insensitively', () => {
		const timeline = buildTimeline(' Partner_A ', [
			comment('partner_a', '09:00'),
			comment('chen_v', '09:30'),
		]);

		expect(timeline.firstResponseAt).toBe(at('09:30'));
		expect(timeline.firstResponderUsername).toBe('chen_v');
		expect(timeline.cpfFirstReplyAt).toBe(at('09:30'));
	});

	it('reports empty metrics for an Issue without comments', () => {
		expect(buildTimeline('partner_a', [])).toEqual({
			firstResponseAt: '',
			lastResponseAt: '',
			firstAutoReplyAt: '',
			firstResponderUsername: '',
			firstResponderName: '',
			cpfFirstReplyAt: '',
			partnerNextReplyAt: '',
			lastPartnerReplyAt: '',
			lastMemberReplyAt: '',
			partnerStayMs: 0,
			readableCommentCount: 0,
		});
	});

	describe('lastMemberReplyAt', () => {
		it('takes the latest member reply, ignoring partner comments after it', () => {
			const timeline = buildTimeline('partner_a', [
				comment('partner_a', '09:00'),
				comment('chen_v', '09:30'),
				comment('partner_a', '10:00'),
				comment('chen_v', '10:30'),
				comment('partner_a', '11:00'),
			]);

			expect(timeline.lastMemberReplyAt).toBe(at('10:30'));
			expect(timeline.lastPartnerReplyAt).toBe(at('11:00'));
		});

		it('never counts the asker even when the asker is an internal member', () => {
			const timeline = buildTimeline('internal_a', [
				comment('internal_a', '09:00'),
				comment('ext_b', '09:30'),
				comment('chen_v', '10:00'),
				comment('ext_b', '10:30'),
				comment('internal_a', '11:00'),
			]);

			expect(timeline.lastMemberReplyAt).toBe(at('10:00'));
		});

		it('never counts the robot acknowledgement, and stays empty when the bot is the only member voice', () => {
			const withHumanReply = buildTimeline('partner_a', [
				comment('partner_a', '09:00'),
				comment('chen_v', '09:30'),
				comment('chen_v', '10:00', {isAutoReply: true}),
			]);
			const ackOnly = buildTimeline('partner_a', [
				comment('partner_a', '09:00'),
				comment('chen_v', '09:30', {isAutoReply: true}),
			]);

			expect(withHumanReply.lastMemberReplyAt).toBe(at('09:30'));
			expect(ackOnly.lastMemberReplyAt).toBe('');
		});

		it('stays empty when only the partner side replied', () => {
			const timeline = buildTimeline('partner_a', [
				comment('partner_a', '09:00'),
				comment('ext_b', '09:30'),
			]);

			expect(timeline.lastMemberReplyAt).toBe('');
			expect(timeline.lastPartnerReplyAt).toBe(at('09:30'));
		});
	});

	describe('the robot acknowledgement', () => {
		it('is never the first responder nor the member first reply, but keeps its own timestamp', () => {
			const timeline = buildTimeline('partner_a', [
				comment('partner_a', '09:00'),
				comment('chen_v', '09:10', {isAutoReply: true}),
				comment('chen_v', '09:30'),
				comment('partner_a', '10:00'),
			]);

			expect(timeline.firstAutoReplyAt).toBe(at('09:10'));
			expect(timeline.firstResponseAt).toBe(at('09:30'));
			expect(timeline.firstResponderUsername).toBe('chen_v');
			expect(timeline.cpfFirstReplyAt).toBe(at('09:30'));
			expect(timeline.readableCommentCount).toBe(4);
		});

		it('takes the earliest acknowledgement even when the comments arrive unsorted', () => {
			const timeline = buildTimeline('partner_a', [
				comment('ack_bot', '09:20', {isAutoReply: true}),
				comment('chen_v', '09:30'),
				comment('ack_bot', '09:10', {isAutoReply: true}),
			]);

			expect(timeline.firstAutoReplyAt).toBe(at('09:10'));
			expect(timeline.firstResponseAt).toBe(at('09:30'));
		});

		it('does not close a member→partner round trip, so the waiting window is not shortened', () => {
			// If the ack counted as a partner reply the window would close at 09:45 (15 min total).
			const timeline = buildTimeline('partner_a', [
				comment('partner_a', '09:00'),
				comment('chen_v', '09:30'),
				comment('ack_bot', '09:45', {isAutoReply: true}),
				comment('partner_a', '10:00'),
			]);

			expect(timeline.partnerStayMs).toBe(30 * MINUTE);
			expect(timeline.partnerNextReplyAt).toBe(at('10:00'));
		});
	});

	it('never counts the asker as first responder or member first reply, yet scans their comments', () => {
		const timeline = buildTimeline('internal_a', [
			comment('internal_a', '09:00'),
			comment('ext_b', '09:30'),
			comment('internal_a', '10:00'),
			comment('ext_b', '10:20'),
			comment('chen_v', '10:30'),
			comment('ext_b', '10:45'),
		]);

		expect(timeline.firstResponseAt).toBe(at('09:30'));
		expect(timeline.firstResponderUsername).toBe('ext_b');
		// Only the second member account may open CPF 首次回复时间.
		expect(timeline.cpfFirstReplyAt).toBe(at('10:30'));
		expect(timeline.partnerNextReplyAt).toBe(at('10:45'));
		expect(timeline.lastPartnerReplyAt).toBe(at('10:45'));
		// The asker's own two comments still open round trips: 30 + 20 + 15 minutes.
		expect(timeline.partnerStayMs).toBe((30 + 20 + 15) * MINUTE);
	});

	it('leaves partnerNextReplyAt empty while CPF has not replied yet', () => {
		const timeline = buildTimeline('partner_a', [
			comment('partner_a', '08:00'),
			comment('ext_b', '08:30'),
			comment('partner_a', '08:45'),
		]);

		expect(timeline.cpfFirstReplyAt).toBe('');
		expect(timeline.partnerNextReplyAt).toBe('');
		expect(timeline.lastPartnerReplyAt).toBe(at('08:45'));
		expect(timeline.partnerStayMs).toBe(0);
		expect(timeline.firstResponseAt).toBe(at('08:30'));
	});

	it('charges each member→partner round trip once, not once per partner comment', () => {
		const timeline = buildTimeline('partner_a', [
			comment('partner_a', '08:00'),
			comment('chen_v', '09:00'),
			comment('partner_a', '09:30'),
			comment('partner_a', '09:45'),
			comment('partner_a', '10:15'),
		]);

		expect(timeline.partnerStayMs).toBe(30 * MINUTE);
		expect(timeline.partnerNextReplyAt).toBe(at('09:30'));
		expect(timeline.lastPartnerReplyAt).toBe(at('10:15'));
	});

	it('ignores partner comments that arrive before any member reply', () => {
		const timeline = buildTimeline('partner_a', [
			comment('partner_a', '08:00'),
			comment('ext_b', '08:30'),
			comment('chen_v', '09:00'),
		]);

		expect(timeline.partnerStayMs).toBe(0);
		expect(timeline.lastPartnerReplyAt).toBe(at('08:30'));
		expect(timeline.cpfFirstReplyAt).toBe(at('09:00'));
		expect(timeline.partnerNextReplyAt).toBe('');
	});

	it('accumulates every round trip across the comment history', () => {
		const timeline = buildTimeline('partner_a', [
			comment('partner_a', '08:00'),
			comment('chen_v', '09:00'),
			comment('partner_a', '09:30'),
			comment('chen_v', '10:00'),
			comment('partner_a', '10:10'),
			comment('chen_v', '11:00'),
			comment('partner_a', '12:00'),
		]);

		expect(timeline.partnerStayMs).toBe((30 + 10 + 60) * MINUTE);
		expect(timeline.partnerNextReplyAt).toBe(at('09:30'));
		expect(timeline.lastPartnerReplyAt).toBe(at('12:00'));
	});

	it('adds no window when both sides answer at the same instant', () => {
		const timeline = buildTimeline('partner_a', [
			comment('chen_v', '09:00'),
			comment('partner_a', '09:00'),
		]);

		expect(timeline.partnerStayMs).toBe(0);
	});

	it('sorts unsorted comments without reordering the caller array', () => {
		const comments = [
			comment('partner_a', '10:00'),
			comment('chen_v', '09:30'),
			comment('partner_a', '09:00'),
		];

		const timeline = buildTimeline('partner_a', comments);

		expect(timeline.firstResponseAt).toBe(at('09:30'));
		expect(timeline.cpfFirstReplyAt).toBe(at('09:30'));
		expect(timeline.partnerNextReplyAt).toBe(at('10:00'));
		expect(timeline.partnerStayMs).toBe(30 * MINUTE);
		expect(comments.map((entry) => entry.createdAt)).toEqual([
			at('10:00'),
			at('09:30'),
			at('09:00'),
		]);
	});

	it('counts only the comments it could read', () => {
		const timeline = buildTimeline('partner_a', [
			comment('partner_a', '09:00'),
			comment('chen_v', '09:30'),
			{authorUsername: 'system', createdAt: at('09:35'), isSystem: true},
			{authorUsername: 'chen_v', createdAt: 'not-a-date', isSystem: false},
		]);

		expect(timeline.readableCommentCount).toBe(2);
	});

	it('ignores comments without an author', () => {
		const timeline = buildTimeline('partner_a', [
			comment('   ', '09:00'),
			comment('chen_v', '09:30'),
		]);

		expect(timeline.firstResponderUsername).toBe('chen_v');
		expect(timeline.firstResponseAt).toBe(at('09:30'));
		expect(timeline.cpfFirstReplyAt).toBe(at('09:30'));
	});

	it('reports the same reply window as the standalone first-response scan', () => {
		const comments: TimelineComment[] = [
			comment('partner_a', '09:00'),
			comment('chen_v', '09:10', {isAutoReply: true}),
			comment('chen_v', '09:30'),
			comment('ext_b', '11:15'),
			comment('partner_a', '10:00'),
			{authorUsername: 'system', createdAt: at('10:30'), isSystem: true},
		];

		const timeline = buildTimeline('partner_a', comments);
		const expected = findIssueResponseTimestamps('partner_a', comments);

		expect(expected).toEqual({
			firstResponseAt: at('09:30'),
			lastResponseAt: at('11:15'),
			firstAutoReplyAt: at('09:10'),
		});
		expect(timeline.firstResponseAt).toBe(expected.firstResponseAt);
		expect(timeline.lastResponseAt).toBe(expected.lastResponseAt);
		expect(timeline.firstAutoReplyAt).toBe(expected.firstAutoReplyAt);
	});
});
