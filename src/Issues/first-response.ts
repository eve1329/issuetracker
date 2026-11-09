export interface FirstResponseComment {
	authorUsername: string;
	createdAt: string;
	isSystem: boolean;
	/**
	 * True when the comment body matches the plugin's acknowledgement on either channel — the
	 * hidden HTML marker or the configured template text. Recognising an acknowledgement is the
	 * caller's job (see isInternalIssueAutoReplyComment); this module only partitions on the
	 * result, so the robot column and the human metric stay derived from one comment scan.
	 */
	isAutoReply?: boolean;
}

export interface IssueResponseTimestamps {
	/** Earliest reply by a real person other than the Issue author; '' when there is none. */
	firstResponseAt: string;
	/** Latest such reply — the human side of the ledger's 超期 clock (the ledger merges the robot ack in). */
	lastResponseAt: string;
	/** Earliest robot acknowledgement; '' when the Issue was never acknowledged by the bot. */
	firstAutoReplyAt: string;
}

/**
 * All three timestamps come from one comment scan: the two ends of the human reply window plus
 * the robot's acknowledgement time. Callers use the first human value for the responsiveness
 * metric, the last one as the ledger's 超期 clock, and the acknowledgement next to them so the
 * ledger can say "the bot acked at X, a human replied at Y" instead of collapsing both into one
 * number — or worse, letting the bot's "已收到" masquerade as a human response. Splitting the
 * scan would double the comment requests per Issue, which is exactly the budget GitCode's
 * 50-requests/min limit and this plugin's own pacing are built around.
 *
 * Acknowledgements are partitioned by content, never by author identity: the 2026-10-29 bulk
 * acknowledgement was posted by a one-off script sharing this plugin's token account and carries
 * no marker, and an acknowledgement is still an acknowledgement when it lands on an Issue the
 * token account itself opened.
 */
export function findIssueResponseTimestamps(
	issueAuthorUsername: string,
	comments: FirstResponseComment[],
): IssueResponseTimestamps {
	const authorUsername = normalizeUsername(issueAuthorUsername);
	const readableComments = comments
		.filter((comment) => !comment.isSystem && Number.isFinite(Date.parse(comment.createdAt)))
		.sort(compareComments);
	const autoReplies = readableComments.filter((comment) => comment.isAutoReply === true);
	const humanReplies = readableComments.filter((comment) => {
		const commenterUsername = normalizeUsername(comment.authorUsername);
		return comment.isAutoReply !== true
			&& Boolean(commenterUsername)
			&& commenterUsername !== authorUsername;
	});

	return {
		firstResponseAt: humanReplies[0]?.createdAt ?? '',
		lastResponseAt: humanReplies[humanReplies.length - 1]?.createdAt ?? '',
		firstAutoReplyAt: autoReplies[0]?.createdAt ?? '',
	};
}

export function findFirstHumanResponseAt(
	issueAuthorUsername: string,
	comments: FirstResponseComment[],
) {
	return findIssueResponseTimestamps(issueAuthorUsername, comments).firstResponseAt;
}

export function findLastHumanResponseAt(
	issueAuthorUsername: string,
	comments: FirstResponseComment[],
) {
	return findIssueResponseTimestamps(issueAuthorUsername, comments).lastResponseAt;
}

export function findFirstAutoReplyAt(
	issueAuthorUsername: string,
	comments: FirstResponseComment[],
) {
	return findIssueResponseTimestamps(issueAuthorUsername, comments).firstAutoReplyAt;
}

function normalizeUsername(username: string) {
	return username.trim().toLowerCase();
}

function compareComments(left: FirstResponseComment, right: FirstResponseComment) {
	const leftTime = Date.parse(left.createdAt);
	const rightTime = Date.parse(right.createdAt);
	return leftTime - rightTime || left.createdAt.localeCompare(right.createdAt);
}
