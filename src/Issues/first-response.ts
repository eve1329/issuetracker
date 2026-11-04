export interface FirstResponseComment {
	authorUsername: string;
	createdAt: string;
	isSystem: boolean;
}

export interface OtherPersonResponseTimestamps {
	firstResponseAt: string;
	lastResponseAt: string;
}

/**
 * Both reply timestamps come from one comment scan: the earliest and the latest ordinary
 * comment from someone other than the Issue author. Callers use the first value for the
 * responsiveness metric and the last one as the ledger's 超期 (overdue) clock, so they must
 * share a single definition of "a real reply".
 */
export function findOtherPersonResponseTimestamps(
	issueAuthorUsername: string,
	comments: FirstResponseComment[],
): OtherPersonResponseTimestamps {
	const authorUsername = normalizeUsername(issueAuthorUsername);
	const responses = comments
		.filter((comment) => {
			const commenterUsername = normalizeUsername(comment.authorUsername);
			return !comment.isSystem
				&& Boolean(commenterUsername)
				&& commenterUsername !== authorUsername
				&& Number.isFinite(Date.parse(comment.createdAt));
		})
		.sort(compareComments);

	return {
		firstResponseAt: responses[0]?.createdAt ?? '',
		lastResponseAt: responses[responses.length - 1]?.createdAt ?? '',
	};
}

export function findFirstOtherPersonResponseAt(
	issueAuthorUsername: string,
	comments: FirstResponseComment[],
) {
	return findOtherPersonResponseTimestamps(issueAuthorUsername, comments).firstResponseAt;
}

export function findLastOtherPersonResponseAt(
	issueAuthorUsername: string,
	comments: FirstResponseComment[],
) {
	return findOtherPersonResponseTimestamps(issueAuthorUsername, comments).lastResponseAt;
}

function normalizeUsername(username: string) {
	return username.trim().toLowerCase();
}

function compareComments(left: FirstResponseComment, right: FirstResponseComment) {
	const leftTime = Date.parse(left.createdAt);
	const rightTime = Date.parse(right.createdAt);
	return leftTime - rightTime || left.createdAt.localeCompare(right.createdAt);
}
