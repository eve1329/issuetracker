/**
 * Comment-timeline metrics for the 23-column ledger (腾讯文档「工作表 2」口径).
 *
 * One comment scan has to answer every reply question the ledger asks:
 *   - who answered first, and when (首次响应人)
 *   - when CPF (内部成员) first replied (CPF 首次回复时间)
 *   - when the partner side replied again after that (伙伴再次回复时间)
 *   - how long the Issue stayed with the partner (伙伴停留时间)
 *
 * Splitting these into separate scans would multiply the comment requests, which is exactly
 * the budget GitCode's 50-requests/min limit and this plugin's pacing are built around, so the
 * whole timeline is derived from the single list of comments the loader already fetches.
 *
 * 口径 (user-confirmed 2026-12-11):
 *   - 机器人 ack（marker 或模板文本）永远不算任何一方的回复，也不进入往返计算；
 *   - 首次响应人 = 首个「非机器人、非提问人本人」的回复者；
 *   - CPF 首次回复时间 = 首个内部成员（且不是提问人本人）的回复时间；
 *   - 伙伴再次回复时间 = CPF 首次回复之后，伙伴侧（外部/卓易/提问人本人）的第一条回复；
 *   - 伙伴停留时间 = 每轮「成员回复 → 伙伴下一次回复」的耗时累计；连续多条伙伴回复只算
 *     一次往返（否则同一段等待会被重复计入）。未关闭 Issue 的末段不计（用户拍板），
 *     关闭后的末段「关闭时间 − 上一次伙伴回复时间」由台账构建时补上，因为关闭时间来自
 *     Issue 接口而不是评论扫描；
 *   - 成员最后一次回复时间（lastMemberReplyAt）= 时间线上最后一条「成员且不是提问人本人」的
 *     回复，供台账 V 列「伙伴最后停留时长」用：伙伴在那之后没有再响应，到关单隔了多久
 *     （用户 2026-12-14 改口径，两段时钟由台账拼起来——尾部时间来自 Issue 接口）。
 */

import {findIssueResponseTimestamps} from './first-response';

export type CommentParty = 'member' | 'partner';

export interface TimelineComment {
	authorUsername: string;
	authorName?: string;
	createdAt: string;
	isSystem: boolean;
	/** True when the body matches the plugin's acknowledgement (marker or template text). */
	isAutoReply?: boolean;
}

export interface IssueTimeline {
	/** Earliest reply by a real person other than the Issue author; '' when there is none. */
	firstResponseAt: string;
	/** Latest such reply. */
	lastResponseAt: string;
	/** Earliest robot acknowledgement; '' when the bot never acknowledged. */
	firstAutoReplyAt: string;
	firstResponderUsername: string;
	firstResponderName: string;
	/** First reply by an internal member who is not the Issue author. */
	cpfFirstReplyAt: string;
	/** First partner-side reply after cpfFirstReplyAt. */
	partnerNextReplyAt: string;
	/** Latest partner-side reply, used for the closing segment of 伙伴停留时间. */
	lastPartnerReplyAt: string;
	/**
	 * Latest reply by an internal member who is not the Issue author; '' when no member ever
	 * replied (or only the asker, who may be a member too, did).
	 */
	lastMemberReplyAt: string;
	/** Accumulated member→partner round trips in milliseconds (closing segment excluded). */
	partnerStayMs: number;
	/**
	 * How many usable comments the scan actually saw. A scan that saw nothing is treated as
	 * "no evidence" by the caller so a partial read cannot erase recorded history.
	 */
	readableCommentCount: number;
}

export function buildIssueTimeline(
	issueAuthorUsername: string,
	comments: TimelineComment[],
	classifyParty: (username: string) => CommentParty,
): IssueTimeline {
	const authorUsername = normalizeUsername(issueAuthorUsername);
	const readableComments = comments
		.filter((comment) => !comment.isSystem && Number.isFinite(Date.parse(comment.createdAt)))
		.sort(compareComments);
	// The three legacy timestamps keep their original definition (first-response.ts) so the
	// auto-reply safety net and the ledger can never drift apart.
	const responseTimestamps = findIssueResponseTimestamps(issueAuthorUsername, readableComments);
	const humanComments = readableComments.filter((comment) => {
		return comment.isAutoReply !== true && Boolean(normalizeUsername(comment.authorUsername));
	});
	const replies = humanComments.filter((comment) => normalizeUsername(comment.authorUsername) !== authorUsername);
	const firstResponder = replies[0];

	let cpfFirstReplyAt = '';
	let partnerNextReplyAt = '';
	let lastPartnerReplyAt = '';
	let partnerStayMs = 0;
	// The member reply that opened the current round; cleared once a partner reply closes it so
	// consecutive partner comments cannot charge the same waiting window twice.
	let pendingMemberAt = '';
	let lastMemberReplyAt = '';

	for (const comment of humanComments) {
		const username = normalizeUsername(comment.authorUsername);
		const commentTime = Date.parse(comment.createdAt);

		if (classifyParty(username) === 'member') {
			// The asker's own comments still open round trips but never count as a member reply:
			// the ledger asks when *we* answered the partner, and the partner writing again is
			// not an answer from us.
			if (username !== authorUsername) {
				if (!cpfFirstReplyAt) {
					cpfFirstReplyAt = comment.createdAt;
				}
				lastMemberReplyAt = comment.createdAt;
			}
			pendingMemberAt = comment.createdAt;
			continue;
		}

		lastPartnerReplyAt = comment.createdAt;
		if (cpfFirstReplyAt && !partnerNextReplyAt) {
			partnerNextReplyAt = comment.createdAt;
		}

		if (pendingMemberAt) {
			const memberTime = Date.parse(pendingMemberAt);
			if (Number.isFinite(memberTime) && commentTime > memberTime) {
				partnerStayMs += commentTime - memberTime;
			}
			pendingMemberAt = '';
		}
	}

	return {
		firstResponseAt: responseTimestamps.firstResponseAt,
		lastResponseAt: responseTimestamps.lastResponseAt,
		firstAutoReplyAt: responseTimestamps.firstAutoReplyAt,
		firstResponderUsername: firstResponder?.authorUsername ?? '',
		firstResponderName: firstResponder?.authorName ?? '',
		cpfFirstReplyAt,
		partnerNextReplyAt,
		lastPartnerReplyAt,
		lastMemberReplyAt,
		partnerStayMs,
		readableCommentCount: readableComments.length,
	};
}

function normalizeUsername(username: string) {
	return username.trim().toLowerCase();
}

function compareComments(left: TimelineComment, right: TimelineComment) {
	const leftTime = Date.parse(left.createdAt);
	const rightTime = Date.parse(right.createdAt);
	return leftTime - rightTime || left.createdAt.localeCompare(right.createdAt);
}
