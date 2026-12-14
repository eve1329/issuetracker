import {requestUrl, RequestUrlParam, RequestUrlResponse} from 'obsidian';
import {detectGitHost} from "../SettingsTab/settings";

export interface GitlabApiRateLimitConfig {
	/** Maximum number of requests started per minute across the plugin; <= 0 disables pacing. */
	requestsPerMinute: number;
	/** Extra attempts after an HTTP 429 (and, for reads only, 5xx) response. */
	maxRetries: number;
	/** First backoff delay used when the response carries no usable Retry-After header. */
	baseRetryDelayMs: number;
	/** Per-request timeout; a hung socket/proxy stall becomes a recoverable failure instead of freezing the sync. */
	requestTimeoutMs: number;
	sleep: (ms: number) => Promise<void>;
	now: () => number;
}

const DEFAULT_RATE_LIMIT_CONFIG: GitlabApiRateLimitConfig = {
	// GitCode allows 50 requests per user per minute; stay below it with margin so the
	// first-response comment backfill cannot burst into a 429 cascade that fails wholesale.
	// Raised 40 → 45 on user request 2026-12-14 (+12.5%): the limiter paces evenly (one slot every
	// 1.33s) and the 5/min headroom is deliberately left for anything else sharing the token
	// (manual probes, other tools) so a sync still cannot be the thing that tips the account over.
	requestsPerMinute: 45,
	maxRetries: 4,
	baseRetryDelayMs: 10_000,
	// Pacing leaves idle gaps between requests; through a local proxy those idle keep-alive
	// sockets can die silently and requestUrl never settles. A short timeout plus a retry
	// (fresh connection) turns that hang into a recoverable blip instead of a frozen sync.
	requestTimeoutMs: 15_000,
	sleep: (ms: number) => new Promise((resolve) => setTimeout(resolve, ms)),
	now: () => Date.now(),
};

const MAX_RETRY_DELAY_MS = 120_000;
const TIMEOUT_RETRY_BASE_DELAY_MS = 2_000;
const MAX_TIMEOUT_RETRY_DELAY_MS = 30_000;

function isRequestTimeoutError(error: unknown): boolean {
	return error instanceof Error && error.message.startsWith('Request timed out after');
}
// A slot wait longer than this means the pacing chain ran away (should never happen with
// bounded concurrency); reset it instead of sleeping for tens of minutes.
const MAX_SLOT_WAIT_MS = 30_000;

export default class GitlabApi {
	private static rateLimitConfig: GitlabApiRateLimitConfig = {...DEFAULT_RATE_LIMIT_CONFIG};
	// Pacing is bucketed per token: the host meters the limit per user account, so every
	// pooled read token keeps its own next slot instead of sharing one global chain.
	private static nextRequestSlotByToken = new Map<string, number>();
	// Deliberate cool-downs requested by a 429, kept apart from pacing so the runaway-pacing
	// reset below cannot hand a rate-limited token straight back.
	private static deferredUntilByToken = new Map<string, number>();
	// Read-only token pool; the first entry is the primary token. Empty means single-token
	// behavior identical to before pooling existed. Writes never draw from this pool.
	private static readTokenPool: string[] = [];

	static configureRateLimit(config: Partial<GitlabApiRateLimitConfig>): void {
		GitlabApi.rateLimitConfig = {...GitlabApi.rateLimitConfig, ...config};
	}

	static restoreRateLimitDefaults(): void {
		GitlabApi.rateLimitConfig = {...DEFAULT_RATE_LIMIT_CONFIG};
		GitlabApi.nextRequestSlotByToken.clear();
		GitlabApi.deferredUntilByToken.clear();
		GitlabApi.readTokenPool = [];
	}

	/**
	 * Sets the tokens read requests may be spread across. The first entry is treated as the
	 * primary token; an empty list falls back to the token passed to each call. Write requests
	 * (e.g. the "已收到" comment) always use the token they are given, never this pool.
	 *
	 * Comma/whitespace separated entries are split apart too, so a settings field saved as one
	 * comma-joined line still yields one token per pacing bucket.
	 */
	static setReadTokenPool(tokens: string[]): void {
		const normalized: string[] = [];
		for (const token of tokens ?? []) {
			for (const part of String(token ?? '').split(/[\s,]+/)) {
				const trimmed = part.trim();
				if (trimmed.length > 0) {
					normalized.push(trimmed);
				}
			}
		}
		GitlabApi.readTokenPool = Array.from(new Set(normalized));
	}

	/** Read candidates: the pool when configured, otherwise the caller's own token. */
	private static resolveReadTokens(gitlabToken: string): string[] {
		if (GitlabApi.readTokenPool.length > 0) {
			return [...GitlabApi.readTokenPool];
		}

		return [gitlabToken];
	}

	/**
	 * Reserves the earliest free slot across the candidate tokens and returns the token that
	 * owns it, so requests queue per token instead of one global chain.
	 */
	private static async acquireRateLimitSlot(candidateTokens: string[]): Promise<string> {
		const {requestsPerMinute, sleep, now} = GitlabApi.rateLimitConfig;
		const tokens = candidateTokens.length > 0 ? candidateTokens : [''];
		if (requestsPerMinute <= 0) {
			return tokens[0];
		}

		const minIntervalMs = 60_000 / requestsPerMinute;
		const nowMs = now();
		let chosenToken = tokens[0];
		let chosenSlotAt = Number.POSITIVE_INFINITY;
		for (const token of tokens) {
			let slotAt = Math.max(nowMs, GitlabApi.nextRequestSlotByToken.get(token) ?? 0);
			const deferredUntil = GitlabApi.deferredUntilByToken.get(token) ?? 0;
			if (slotAt - nowMs > MAX_SLOT_WAIT_MS && slotAt > deferredUntil) {
				// Pacing chain ran away (bounded concurrency should never queue this deep);
				// reset it rather than freezing the sync for tens of minutes.
				slotAt = nowMs;
			}
			if (slotAt < chosenSlotAt) {
				chosenSlotAt = slotAt;
				chosenToken = token;
			}
		}
		GitlabApi.nextRequestSlotByToken.set(chosenToken, chosenSlotAt + minIntervalMs);
		if (chosenSlotAt > nowMs) {
			await sleep(chosenSlotAt - nowMs);
		}

		return chosenToken;
	}

	/** Delays only the token that answered 429, so the other pooled tokens keep their budget. */
	private static deferTokenSlot(token: string, delayMs: number): void {
		const nowMs = GitlabApi.rateLimitConfig.now();
		const deferredUntil = nowMs + delayMs;
		GitlabApi.deferredUntilByToken.set(token, deferredUntil);
		GitlabApi.nextRequestSlotByToken.set(
			token,
			Math.max(deferredUntil, GitlabApi.nextRequestSlotByToken.get(token) ?? 0),
		);
	}

	private static requestWithTimeout(params: RequestUrlParam): Promise<RequestUrlResponse> {
		const timeoutMs = GitlabApi.rateLimitConfig.requestTimeoutMs;
		if (timeoutMs <= 0) {
			return requestUrl(params);
		}

		return new Promise<RequestUrlResponse>((resolve, reject) => {
			const timer = setTimeout(
				() => reject(new Error(`Request timed out after ${timeoutMs}ms: ${params.url}`)),
				timeoutMs,
			);
			requestUrl(params).then(
				(response) => {
					clearTimeout(timer);
					resolve(response);
				},
				(error) => {
					clearTimeout(timer);
					reject(error);
				},
			);
		});
	}

	private static resolveRetryDelayMs(response: RequestUrlResponse, attempt: number): number {
		const headers: Record<string, string> = response.headers ?? {};
		const retryAfter = headers['retry-after'] ?? headers['Retry-After'];
		const retryAfterSeconds = Number(retryAfter);
		if (retryAfter !== undefined && retryAfter !== '' && Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0) {
			return Math.min(retryAfterSeconds * 1000, MAX_RETRY_DELAY_MS);
		}

		return Math.min(GitlabApi.rateLimitConfig.baseRetryDelayMs * 2 ** attempt, MAX_RETRY_DELAY_MS);
	}

	private static async performRequest(
		buildParams: (gitlabToken: string) => RequestUrlParam,
		candidateTokens: string[],
		retryOnServerError: boolean,
	): Promise<RequestUrlResponse> {
		const {maxRetries, sleep} = GitlabApi.rateLimitConfig;
		let attempt = 0;
		for (;;) {
			const gitlabToken = await GitlabApi.acquireRateLimitSlot(candidateTokens);
			const params = buildParams(gitlabToken);
			let response: RequestUrlResponse;
			try {
				response = await GitlabApi.requestWithTimeout(params);
			} catch (error) {
				// A timed-out request never settled (e.g. a dead keep-alive socket behind a
				// local proxy); retry on a fresh connection before giving up.
				if (!isRequestTimeoutError(error) || attempt >= maxRetries) {
					throw error;
				}
				await sleep(Math.min(TIMEOUT_RETRY_BASE_DELAY_MS * 2 ** attempt, MAX_TIMEOUT_RETRY_DELAY_MS));
				attempt += 1;
				continue;
			}
			const rateLimited = response.status === 429;
			const serverError = retryOnServerError && response.status >= 500 && response.status <= 599;
			if ((!rateLimited && !serverError) || attempt >= maxRetries) {
				return response;
			}

			const retryDelayMs = GitlabApi.resolveRetryDelayMs(response, attempt);
			if (rateLimited) {
				// A 429 is charged to the account behind this token; defer just that token's
				// slot so the retry (and the rest of the sync) can use the other ones.
				GitlabApi.deferTokenSlot(gitlabToken, retryDelayMs);
			}
			await sleep(retryDelayMs);
			attempt += 1;
		}
	}

	static buildHeaders(url: string, gitlabToken: string): Record<string, string> {
		if (!gitlabToken) {
			return {};
		}

		const host = detectGitHost(url, url);

		switch (host) {
			case 'github':
				return {
					Authorization: `Bearer ${gitlabToken}`,
					Accept: 'application/vnd.github+json',
					'X-GitHub-Api-Version': '2022-11-28',
				};
			case 'gitee':
				return {
					Authorization: `token ${gitlabToken}`,
				};
			case 'gitlab':
			case 'gitcode':
			case 'unknown':
			default:
				return {'PRIVATE-TOKEN': gitlabToken};
		}
	}

	static appendTokenQueryIfNeeded(url: string, gitlabToken: string): string {
		if (!gitlabToken) {
			return url;
		}

		const host = detectGitHost(url, url);
		if (host !== 'gitee') {
			return url;
		}

		const parsed = new URL(url);
		if (!parsed.searchParams.has('access_token')) {
			parsed.searchParams.set('access_token', gitlabToken);
		}

		return parsed.toString();
	}

	static load<T>(url: string, gitlabToken: string): Promise<T> {
		return GitlabApi.requestJson<T>(url, GitlabApi.resolveReadTokens(gitlabToken));
	}

	/**
	 * Reads with exactly this token, bypassing the pool rotation. Identifying an account is the one
	 * read that must be answered by a specific token: asking `/user` through the pool would land
	 * both requests on whichever account had the earliest slot and silently miss the other one.
	 */
	static loadWithToken<T>(url: string, gitlabToken: string): Promise<T> {
		return GitlabApi.requestJson<T>(url, [gitlabToken]);
	}

	private static requestJson<T>(url: string, candidateTokens: string[]): Promise<T> {
		return GitlabApi.performRequest(
			(token) => {
				const requestUrlString = GitlabApi.appendTokenQueryIfNeeded(url, token);
				return {
					url: requestUrlString,
					headers: GitlabApi.buildHeaders(requestUrlString, token),
					throw: false,
				};
			},
			candidateTokens,
			true,
		)
			.then((response: RequestUrlResponse) => {
				if (response.status !== 200) {
					throw new Error(GitlabApi.extractErrorMessage(response.text));
				}

				return response.json as Promise<T>;
			});
	}

	static create<T>(url: string, gitlabToken: string, body: unknown): Promise<T> {
		// 用户 2026-12-14：「回复也可以一起，没必要分这些」——写请求同样在池里轮流。
		// ack 的识别 2026-12-14 起是「令牌账号 + 内容」双条件（见 GitlabLoader.resolveBotAccountUsernames），
		// 池里每个账号都会被解析进机器人账号集合，所以换账号发不影响台账口径；
		// 唯一可见的变化是「已收到」可能由池里任一账号发出。
		const candidateTokens = GitlabApi.resolveReadTokens(gitlabToken);

		return GitlabApi.performRequest(
			(token) => {
				const requestUrlString = GitlabApi.appendTokenQueryIfNeeded(url, token);
				const requestBody = GitlabApi.buildCreateBody(requestUrlString, body);
				const headers = {
					...GitlabApi.buildHeaders(requestUrlString, token),
					'Content-Type': requestBody.contentType,
				};

				return {
					url: requestUrlString,
					method: 'POST',
					contentType: requestBody.contentType,
					headers,
					body: requestBody.body,
					throw: false,
				};
			},
			candidateTokens,
			false,
		)
			.then((response: RequestUrlResponse) => {
				if (response.status < 200 || response.status >= 300) {
					throw new Error(GitlabApi.extractErrorMessage(response.text));
				}

				return response.json as Promise<T>;
			});
	}

	private static buildCreateBody(url: string, body: unknown) {
		if (detectGitHost(url, url) === 'gitcode' && body && typeof body === 'object' && !Array.isArray(body)) {
			const form = new URLSearchParams();
			for (const [key, value] of Object.entries(body as Record<string, unknown>)) {
				if (value !== undefined && value !== null) {
					form.set(key, String(value));
				}
			}

			return {
				contentType: 'application/x-www-form-urlencoded',
				body: form.toString(),
			};
		}

		return {
			contentType: 'application/json',
			body: JSON.stringify(body),
		};
	}

	static async loadAllPages<T>(baseUrl: string, gitlabToken: string): Promise<T[]> {
		const result: T[] = [];
		let page = 1;
		let hasNextPage = true;

		while (hasNextPage) {
			const separator = baseUrl.includes('?') ? '&' : '?';
			const pageUrl = `${baseUrl}${separator}per_page=100&page=${page}`;
			const pageData = await GitlabApi.load<T[]>(pageUrl, gitlabToken);

			result.push(...pageData);
			hasNextPage = pageData.length === 100;
			page += 1;
		}

		return result;
	}

	private static extractErrorMessage(responseText: string) {
		try {
			const parsed = JSON.parse(responseText);

			if (typeof parsed?.error_message === 'string' && parsed.error_message.trim().length > 0) {
				return parsed.error_message;
			}

			if (typeof parsed?.message === 'string' && parsed.message.trim().length > 0) {
				return parsed.message;
			}
		} catch (error) {
			// Ignore JSON parsing errors and fall back to the raw response text below.
		}

		return responseText;
	}
}
