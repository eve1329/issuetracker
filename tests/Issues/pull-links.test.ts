import {
	buildIssuePullUrlMap,
	hasIssueReferenceHint,
	normalizePullLinkIndex,
	parseIssueKeyFromHtmlUrl,
	PullLinkCacheEntry,
	PullLinkIndex,
	PullRequestSummary,
	rebuildRepoPullCache,
	RepoPullLinkCache,
	selectPullsToVerify,
} from '../../src/Issues/pull-links';

const KOTLIN_PULL = 'https://gitcode.com/CPF-KMP-CMP/kotlin/pull';

function entry(overrides: Partial<PullLinkCacheEntry> = {}): PullLinkCacheEntry {
	return {
		updatedAt: '2026-06-16T09:00:00+08:00',
		pullUrl: `${KOTLIN_PULL}/46`,
		issueKeys: [],
		verified: true,
		needsVerification: false,
		hintIssueKeys: [],
		...overrides,
	};
}

function pull(overrides: Partial<PullRequestSummary> = {}): PullRequestSummary {
	return {
		number: 46,
		htmlUrl: `${KOTLIN_PULL}/46`,
		title: 'fix: 登录按钮无响应',
		body: '关联 #499',
		updatedAt: '2026-06-16T09:00:00+08:00',
		...overrides,
	};
}

describe('hasIssueReferenceHint', () => {
	it('detects a bare #N reference in the title or the body', () => {
		expect(hasIssueReferenceHint('fix: 修复 #499', '')).toBe(true);
		expect(hasIssueReferenceHint('', '关联 #499 的处理')).toBe(true);
	});

	it('detects an /issues/N URL in the title or the body', () => {
		expect(hasIssueReferenceHint('', '见 https://gitcode.com/CPF-KMP-CMP/kotlin/issues/499')).toBe(true);
		expect(hasIssueReferenceHint('ref /issues/12', '')).toBe(true);
	});

	it('returns false for text without any Issue reference', () => {
		expect(hasIssueReferenceHint('docs: 更新 README', '补充安装说明')).toBe(false);
		expect(hasIssueReferenceHint('fix: 修复登录', '改动了 Login.tsx')).toBe(false);
		expect(hasIssueReferenceHint('', '')).toBe(false);
	});
});

describe('parseIssueKeyFromHtmlUrl', () => {
	it('turns an Issue URL into a repo#iid key', () => {
		expect(parseIssueKeyFromHtmlUrl('https://gitcode.com/CPF-KMP-CMP/kotlin/issues/499')).toBe('kotlin#499');
	});

	it('keeps parsing when the URL carries a query string or a hash', () => {
		expect(parseIssueKeyFromHtmlUrl('https://gitcode.com/CPF-KMP-CMP/kotlin/issues/499?from=pr')).toBe('kotlin#499');
		expect(parseIssueKeyFromHtmlUrl('https://gitcode.com/CPF-KMP-CMP/kotlin/issues/499#note_1')).toBe('kotlin#499');
		expect(parseIssueKeyFromHtmlUrl('https://gitcode.com/CPF-KMP-CMP/kotlin/issues/499/')).toBe('kotlin#499');
	});

	it('decodes a URL-encoded repository name', () => {
		expect(parseIssueKeyFromHtmlUrl('https://gitcode.com/CPF-KMP-CMP/%E4%B8%AD%E6%96%87/issues/7')).toBe('中文#7');
	});

	it('returns null for anything that is not an Issue URL', () => {
		expect(parseIssueKeyFromHtmlUrl('https://gitcode.com/CPF-KMP-CMP/kotlin/pull/46')).toBeNull();
		expect(parseIssueKeyFromHtmlUrl('https://gitlab.com/group/repo/merge_requests/615')).toBeNull();
		expect(parseIssueKeyFromHtmlUrl('not a url at all')).toBeNull();
		expect(parseIssueKeyFromHtmlUrl('/CPF-KMP-CMP/kotlin/issues/0')).toBeNull();
		expect(parseIssueKeyFromHtmlUrl('')).toBeNull();
		expect(parseIssueKeyFromHtmlUrl(null)).toBeNull();
		expect(parseIssueKeyFromHtmlUrl(undefined)).toBeNull();
	});
});

describe('normalizePullLinkIndex', () => {
	it('returns an empty index for garbage input', () => {
		expect(normalizePullLinkIndex(null)).toEqual({repos: {}});
		expect(normalizePullLinkIndex(undefined)).toEqual({repos: {}});
		expect(normalizePullLinkIndex('garbage')).toEqual({repos: {}});
		expect(normalizePullLinkIndex([1, 2, 3])).toEqual({repos: {}});
		expect(normalizePullLinkIndex(42)).toEqual({repos: {}});
		expect(normalizePullLinkIndex({})).toEqual({repos: {}});
	});

	it('fills in the defaults of a partially written cache file', () => {
		expect(normalizePullLinkIndex({repos: {kotlin: {pulls: {'46': {}}}}})).toEqual({
			repos: {
				kotlin: {
					scannedAt: '',
					pulls: {
						'46': {
							updatedAt: '',
							pullUrl: '',
							issueKeys: [],
							verified: false,
							needsVerification: false,
						},
					},
				},
			},
		});
	});

	it('keeps the stored values and coerces their types', () => {
		const index = normalizePullLinkIndex({
			repos: {
				kotlin: {
					scannedAt: 20260616,
					pulls: {
						'46': {
							updatedAt: '2026-06-16T09:00:00+08:00',
							pullUrl: `${KOTLIN_PULL}/46`,
							issueKeys: ['kotlin#499', 501, ''],
							verified: 1,
							needsVerification: 'yes',
						},
					},
				},
			},
		});

		expect(index.repos.kotlin.scannedAt).toBe('20260616');
		expect(index.repos.kotlin.pulls['46']).toEqual({
			updatedAt: '2026-06-16T09:00:00+08:00',
			pullUrl: `${KOTLIN_PULL}/46`,
			issueKeys: ['kotlin#499', '501'],
			verified: true,
			needsVerification: true,
		});
	});

	it('drops repository and pull entries that are not objects', () => {
		expect(normalizePullLinkIndex({repos: {broken: 'nope', kotlin: {pulls: {'46': 7}}}})).toEqual({
			repos: {kotlin: {scannedAt: '', pulls: {}}},
		});
	});
});

describe('buildIssuePullUrlMap', () => {
	it('keeps only verified pull requests and lists the newest pull request first', () => {
		const index: PullLinkIndex = {
			repos: {
				kotlin: {
					scannedAt: '2026-06-17T12:00:00+08:00',
					pulls: {
						'9': entry({pullUrl: `${KOTLIN_PULL}/9`, issueKeys: ['kotlin#499']}),
						'46': entry({pullUrl: `${KOTLIN_PULL}/46`, issueKeys: ['kotlin#499']}),
						'500': entry({pullUrl: `${KOTLIN_PULL}/500`, issueKeys: ['kotlin#499']}),
						'7': entry({pullUrl: `${KOTLIN_PULL}/7`, issueKeys: ['kotlin#499'], verified: false}),
						'8': entry({pullUrl: '', issueKeys: ['kotlin#499']}),
					},
				},
			},
		};

		const map = buildIssuePullUrlMap(index);

		// Numeric PR order, not lexicographic: 500 > 46 > 9.
		expect(map.get('kotlin#499')).toEqual([
			`${KOTLIN_PULL}/500`,
			`${KOTLIN_PULL}/46`,
			`${KOTLIN_PULL}/9`,
		]);
		expect(map.has('kotlin#7')).toBe(false);
		expect(map.has('kotlin#8')).toBe(false);
	});

	it('links one pull request to every Issue it references and never repeats a URL', () => {
		const index: PullLinkIndex = {
			repos: {
				kotlin: {
					scannedAt: '2026-06-17T12:00:00+08:00',
					pulls: {
						'46': entry({issueKeys: ['kotlin#499', 'kotlin#500']}),
						'47': entry({pullUrl: `${KOTLIN_PULL}/46`, issueKeys: ['kotlin#499']}),
					},
				},
				common: {
					scannedAt: '2026-06-17T12:00:00+08:00',
					pulls: {
						'615': entry({
							pullUrl: 'https://gitcode.com/CPF-KMP-CMP/common/pull/615',
							issueKeys: ['common#7'],
						}),
					},
				},
			},
		};

		const map = buildIssuePullUrlMap(index);

		expect(map.get('kotlin#499')).toEqual([`${KOTLIN_PULL}/46`]);
		expect(map.get('kotlin#500')).toEqual([`${KOTLIN_PULL}/46`]);
		expect(map.get('common#7')).toEqual(['https://gitcode.com/CPF-KMP-CMP/common/pull/615']);
	});

	it('returns an empty map for an empty index', () => {
		expect(buildIssuePullUrlMap({repos: {}}).size).toBe(0);
	});
});

describe('rebuildRepoPullCache', () => {
	it('keeps untouched verifications, resets moved ones, and settles pull requests with no reference', () => {
		const previous: RepoPullLinkCache = {
			scannedAt: '2026-06-16T09:00:00+08:00',
			pulls: {
				'46': entry({issueKeys: ['kotlin#499']}),
				'47': entry({pullUrl: `${KOTLIN_PULL}/47`, issueKeys: ['kotlin#499']}),
				'48': entry({pullUrl: `${KOTLIN_PULL}/48`, issueKeys: ['kotlin#498']}),
			},
		};

		const next = rebuildRepoPullCache(
			previous,
			[
				// unchanged updated_at → the cached verification is reused as is
				pull({number: 46}),
				// moved → must be checked again
				pull({number: 47, htmlUrl: `${KOTLIN_PULL}/47`, updatedAt: '2026-06-17T10:00:00+08:00'}),
				// brand new, mentions an Issue
				pull({number: 49, htmlUrl: `${KOTLIN_PULL}/49`, title: 'feat: 新增导出', body: '见 /issues/501'}),
				// brand new, mentions no Issue → no request needed
				pull({number: 50, htmlUrl: `${KOTLIN_PULL}/50`, title: 'docs: 更新说明', body: '补充安装步骤'}),
			],
			'2026-06-17T12:00:00+08:00',
		);

		expect(next.scannedAt).toBe('2026-06-17T12:00:00+08:00');
		expect(next.pulls['46']).toBe(previous.pulls['46']);
		expect(next.pulls['47']).toEqual({
			updatedAt: '2026-06-17T10:00:00+08:00',
			pullUrl: `${KOTLIN_PULL}/47`,
			issueKeys: [],
			verified: false,
			needsVerification: true,
			hintIssueKeys: [],
		});
		expect(next.pulls['49']).toEqual({
			updatedAt: '2026-06-16T09:00:00+08:00',
			pullUrl: `${KOTLIN_PULL}/49`,
			issueKeys: [],
			verified: false,
			needsVerification: true,
			hintIssueKeys: [],
		});
		expect(next.pulls['50']).toEqual({
			updatedAt: '2026-06-16T09:00:00+08:00',
			pullUrl: `${KOTLIN_PULL}/50`,
			issueKeys: [],
			verified: true,
			needsVerification: false,
			hintIssueKeys: [],
		});
		// pull requests that disappeared from the repository are dropped
		expect(next.pulls['48']).toBeUndefined();
	});

	it('builds a fresh cache when there is no previous one', () => {
		const next = rebuildRepoPullCache(undefined, [pull({number: 46})], '2026-06-17T12:00:00+08:00', 'kotlin');

		expect(next).toEqual({
			scannedAt: '2026-06-17T12:00:00+08:00',
			pulls: {
				'46': {
					updatedAt: '2026-06-16T09:00:00+08:00',
					pullUrl: `${KOTLIN_PULL}/46`,
					issueKeys: [],
					verified: false,
					needsVerification: true,
					// The bare `#499` in the body is read as an Issue of the pull request's own repo.
					hintIssueKeys: ['kotlin#499'],
				},
			},
		});
	});

	it('backfills priority hints onto a cache entry written before hints existed', () => {
		const cached = entry({verified: true, needsVerification: false});
		delete (cached as Partial<PullLinkCacheEntry>).hintIssueKeys;
		const previous: RepoPullLinkCache = {scannedAt: '', pulls: {'46': cached}};

		const next = rebuildRepoPullCache(
			previous,
			[pull({number: 46, title: 'fix: 修复 #499', body: '见 https://gitcode.com/CPF-KMP-CMP/other/issues/7'})],
			'2026-06-17T12:00:00+08:00',
			'kotlin',
		);

		expect(next.pulls['46']).toEqual({...cached, hintIssueKeys: ['other#7', 'kotlin#499']});
	});

	it('reuses a cached no-reference entry without re-checking it', () => {
		const cached = entry({verified: true, needsVerification: false});
		const previous: RepoPullLinkCache = {scannedAt: '', pulls: {'46': cached}};

		const next = rebuildRepoPullCache(
			previous,
			[pull({number: 46, title: 'docs: 更新说明', body: '补充安装步骤'})],
			'2026-06-17T12:00:00+08:00',
		);

		expect(next.pulls['46']).toBe(cached);
	});
});

describe('selectPullsToVerify', () => {
	const cache: RepoPullLinkCache = {
		scannedAt: '2026-06-17T12:00:00+08:00',
		pulls: {
			'9': entry({verified: false, needsVerification: true}),
			'12': entry({verified: false, needsVerification: true}),
			'46': entry({verified: false, needsVerification: true}),
			'50': entry({verified: true, needsVerification: true}),
			'51': entry({verified: false, needsVerification: false}),
		},
	};

	it('returns no pull request when there is no cache or no budget', () => {
		expect(selectPullsToVerify(undefined, 5)).toEqual([]);
		expect(selectPullsToVerify(cache, 0)).toEqual([]);
		expect(selectPullsToVerify(cache, -1)).toEqual([]);
	});

	it('returns pending pull requests newest first, within the budget', () => {
		expect(selectPullsToVerify(cache, 10)).toEqual([46, 12, 9]);
		expect(selectPullsToVerify(cache, 2)).toEqual([46, 12]);
	});

	it('spends the budget on pull requests that mention a priority Issue first', () => {
		const hinted: RepoPullLinkCache = {
			scannedAt: '2026-06-17T12:00:00+08:00',
			pulls: {
				'9': entry({verified: false, needsVerification: true, hintIssueKeys: ['kotlin#499']}),
				'12': entry({verified: false, needsVerification: true, hintIssueKeys: ['kotlin#500']}),
				'46': entry({verified: false, needsVerification: true, hintIssueKeys: ['kotlin#499']}),
			},
		};

		// 500 is not a priority Issue, so the two pull requests mentioning 499 go first even though
		// 12 is newer than 9.
		expect(selectPullsToVerify(hinted, 10, new Set(['kotlin#499']))).toEqual([46, 9, 12]);
		expect(selectPullsToVerify(hinted, 1, new Set(['kotlin#499']))).toEqual([46]);
	});
});
