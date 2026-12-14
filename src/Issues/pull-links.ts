/**
 * Issue ↔ pull-request linkage for the ledger's 是否关联 pr / pr 链接 columns.
 *
 * GitCode exposes the relation in one direction only: `GET /repos/{org}/{repo}/pulls/{n}/issues`
 * lists the Issues a pull request is linked to (verified 2026-12-11). There is no Issue→PR
 * endpoint — `/issues/{iid}/pulls`, `/timeline`, `/events`, `/relations` all answer 404 — so the
 * index is built by walking pull requests.
 *
 * Walking every pull request on every sync would burn thousands of requests against a
 * 50-requests/min limit, so two filters keep it cheap:
 *   1. a pull request is only verified when its title/body mentions an Issue at all (`#123` or
 *      an `/issues/123` URL). Sampling 300 pull requests across three repos showed bare `#N`
 *      references are ambiguous — they also point at other repos' pull requests ("common-rt PR
 *      #47") and upstream JetBrains issues ("JetBrains/kotlin #7267") — which is exactly why the
 *      authoritative per-PR endpoint, not a regex, decides the link;
 *   2. a verification result is cached per pull request and reused until its `updated_at` moves.
 *
 * A pull request that mentions no Issue is recorded as verified-with-no-links, so it is not
 * re-checked on every sync. Pull requests linked through the GitCode UI without any textual
 * reference are therefore not detected; the ledger would show 否 for them.
 */

export interface PullRequestSummary {
	number: number;
	htmlUrl: string;
	title: string;
	body: string;
	updatedAt: string;
}

export interface PullLinkCacheEntry {
	updatedAt: string;
	pullUrl: string;
	/** Linked Issues as `repo#iid` keys. */
	issueKeys: string[];
	/**
	 * False while the pull request still has to be checked against GitCode's PR→Issues
	 * endpoint; a cached entry is only trusted once this is true.
	 */
	verified: boolean;
	/** Whether the pull request's text mentions an Issue at all; false entries skip the check. */
	needsVerification: boolean;
	/**
	 * Issue keys the pull request's title/body mentions (`repo#iid`), parsed without contacting
	 * GitCode. They are only a priority hint — the authoritative link still comes from the
	 * PR→Issues endpoint — but they let the sync verify the pull requests that matter to the
	 * caller first (user directive 2026-12-14: external Issues' links first).
	 * `undefined` marks a cache written before hints existed, which forces one re-list.
	 */
	hintIssueKeys?: string[];
}

export interface RepoPullLinkCache {
	scannedAt: string;
	pulls: Record<string, PullLinkCacheEntry>;
}

export interface PullLinkIndex {
	repos: Record<string, RepoPullLinkCache>;
}

const ISSUE_REFERENCE_PATTERN = /#\d+|\/issues\/\d+/;

export function hasIssueReferenceHint(title: string, body: string) {
	return ISSUE_REFERENCE_PATTERN.test(`${title ?? ''}\n${body ?? ''}`);
}

/**
 * Issue keys a pull request's text mentions. Full `/issues/<n>` URLs carry their own repository;
 * a bare `#<n>` is ambiguous (it also points at other repositories' pull requests and upstream
 * issues), so it is only read as an Issue of the pull request's own repository.
 */
export function parseIssueHintKeys(repoName: string, title: string, body: string) {
	const text = `${title ?? ''}\n${body ?? ''}`;
	const keys = new Set<string>();

	for (const match of text.matchAll(/\/([^/\s]+)\/issues\/(\d+)/g)) {
		const repo = decodeURIComponent(match[1]);
		const iid = Number(match[2]);
		if (repo && Number.isSafeInteger(iid) && iid > 0) {
			keys.add(`${repo}#${iid}`);
		}
	}

	if (repoName) {
		for (const match of text.matchAll(/#(\d+)/g)) {
			const iid = Number(match[1]);
			if (Number.isSafeInteger(iid) && iid > 0) {
				keys.add(`${repoName}#${iid}`);
			}
		}
	}

	return [...keys];
}

/** `https://gitcode.com/CPF-KMP-CMP/kotlin/issues/499` → `kotlin#499`; null when unparseable. */
export function parseIssueKeyFromHtmlUrl(url: string | null | undefined) {
	const match = (url ?? '').match(/\/([^/\s]+)\/issues\/(\d+)(?:[/?#]|$)/);
	if (!match) {
		return null;
	}

	const repo = decodeURIComponent(match[1]);
	const iid = Number(match[2]);
	return repo && Number.isSafeInteger(iid) && iid > 0 ? `${repo}#${iid}` : null;
}

export function normalizePullLinkIndex(value: unknown): PullLinkIndex {
	const repos: Record<string, RepoPullLinkCache> = {};
	const rawRepos = (value as PullLinkIndex | null | undefined)?.repos;

	if (rawRepos && typeof rawRepos === 'object') {
		for (const [repoName, rawCache] of Object.entries(rawRepos)) {
			if (!rawCache || typeof rawCache !== 'object') {
				continue;
			}

			const pulls: Record<string, PullLinkCacheEntry> = {};
			for (const [pullNumber, rawEntry] of Object.entries(rawCache.pulls ?? {})) {
				if (!rawEntry || typeof rawEntry !== 'object') {
					continue;
				}

				pulls[pullNumber] = {
					updatedAt: String(rawEntry.updatedAt ?? ''),
					pullUrl: String(rawEntry.pullUrl ?? ''),
					issueKeys: Array.isArray(rawEntry.issueKeys)
						? rawEntry.issueKeys.map((issueKey) => String(issueKey)).filter(Boolean)
						: [],
					verified: Boolean(rawEntry.verified),
					needsVerification: Boolean(rawEntry.needsVerification),
					// Absent in caches written before hints existed — that is the signal to re-list.
					...(Array.isArray(rawEntry.hintIssueKeys)
						? {hintIssueKeys: rawEntry.hintIssueKeys.map((key: unknown) => String(key)).filter(Boolean)}
						: {}),
				};
			}

			repos[repoName] = {scannedAt: String(rawCache.scannedAt ?? ''), pulls};
		}
	}

	return {repos};
}

/** Issue key (`repo#iid`) → pull request URLs, newest pull request first. */
export function buildIssuePullUrlMap(index: PullLinkIndex) {
	const map = new Map<string, string[]>();

	for (const cache of Object.values(index.repos)) {
		const entries = Object.entries(cache.pulls)
			.map(([pullNumber, entry]) => ({pullNumber: Number(pullNumber), entry}))
			.sort((left, right) => right.pullNumber - left.pullNumber);

		for (const {entry} of entries) {
			if (!entry.verified || !entry.pullUrl) {
				continue;
			}

			for (const issueKey of entry.issueKeys) {
				const urls = map.get(issueKey) ?? [];
				if (!urls.includes(entry.pullUrl)) {
					urls.push(entry.pullUrl);
				}
				map.set(issueKey, urls);
			}
		}
	}

	return map;
}

/**
 * Replaces a repository's cache with a fresh pull-request list, keeping every verification whose
 * pull request has not moved since it was checked. New or changed pull requests come back
 * unverified so the caller can re-check them against GitCode.
 */
export function rebuildRepoPullCache(
	previous: RepoPullLinkCache | undefined,
	pulls: PullRequestSummary[],
	scannedAt: string,
	repoName = '',
): RepoPullLinkCache {
	const next: RepoPullLinkCache = {scannedAt, pulls: {}};

	for (const pull of pulls) {
		const cached = previous?.pulls?.[String(pull.number)];
		if (cached && cached.updatedAt === pull.updatedAt) {
			// A cache written before hints existed is backfilled here, so one re-list is enough to
			// make the whole repository selectable by priority.
			next.pulls[String(pull.number)] = cached.hintIssueKeys === undefined
				? {...cached, hintIssueKeys: parseIssueHintKeys(repoName, pull.title, pull.body)}
				: cached;
			continue;
		}

		const needsVerification = hasIssueReferenceHint(pull.title, pull.body);
		next.pulls[String(pull.number)] = {
			updatedAt: pull.updatedAt,
			pullUrl: pull.htmlUrl,
			issueKeys: [],
			// A pull request that mentions no Issue cannot be linked to one, so it never needs a
			// request against the PR→Issues endpoint.
			verified: !needsVerification,
			needsVerification,
			hintIssueKeys: parseIssueHintKeys(repoName, pull.title, pull.body),
		};
	}

	return next;
}

/**
 * Pull request numbers that still need an authoritative check, newest first, limited to
 * `budget` so a large first-time backlog converges over several syncs instead of turning one
 * sync into an hour-long request storm.
 */
export function selectPullsToVerify(
	cache: RepoPullLinkCache | undefined,
	budget: number,
	priorityIssueKeys: ReadonlySet<string> = new Set<string>(),
) {
	if (!cache || budget <= 0) {
		return [];
	}

	return Object.entries(cache.pulls)
		.map(([pullNumber, entry]) => ({pullNumber: Number(pullNumber), entry}))
		.filter(({pullNumber, entry}) => {
			return Number.isSafeInteger(pullNumber) && !entry.verified && entry.needsVerification;
		})
		.map((candidate) => ({
			...candidate,
			// A pull request whose text mentions a priority Issue goes first; the hint never
			// decides the link itself, only the order in which the budget is spent.
			isPriority: (candidate.entry.hintIssueKeys ?? []).some((key) => priorityIssueKeys.has(key)),
		}))
		.sort((left, right) => {
			if (left.isPriority !== right.isPriority) {
				return left.isPriority ? -1 : 1;
			}
			return right.pullNumber - left.pullNumber;
		})
		.slice(0, budget)
		.map(({pullNumber}) => pullNumber);
}
