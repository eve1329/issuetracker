import {RequestUrlParam, RequestUrlResponse} from 'obsidian';
import * as ObsidianMock from 'obsidian';
import GitlabApi from "../../src/GitlabLoader/gitlab-api";

const mockRequestUrl = jest.spyOn(ObsidianMock, 'requestUrl');

describe('GitlabApi', () => {
	const mockUrl = 'https://gitcode.com/api/v5/issues';
	const mockToken = 'mock-token';
	const mockParams: RequestUrlParam = {
		url: mockUrl,
		headers: { 'PRIVATE-TOKEN': mockToken },
		throw: false,
	};

	afterEach(() => {
		jest.clearAllMocks();
		GitlabApi.restoreRateLimitDefaults();
	});

	beforeEach(() => {
		// Disable pacing by default so existing cases do not incur real delays; the
		// rate-limit tests below re-enable it with an injected sleep/clock.
		GitlabApi.configureRateLimit({requestsPerMinute: 0});
	});

	it('should load data successfully', async () => {
		const mockData = [{ id: 1, title: 'Test Issue' }];
		const mockResponse= {
			status: 200,
			json: Promise.resolve(mockData),
			text: 'Success',
		};

		mockRequestUrl.mockResolvedValue(mockResponse as RequestUrlResponse);

		const result = await GitlabApi.load<typeof mockData>(mockUrl, mockToken);
		expect(mockRequestUrl).toHaveBeenCalledWith(mockParams);
		expect(result).toEqual(mockData);
	});

	it('should throw an error for non-200 response', async () => {
		const mockResponse = {
			status: 404,
			json: Promise.resolve(null),
			text: 'Not Found',
		};

		mockRequestUrl.mockResolvedValue(mockResponse as RequestUrlResponse);

		await expect(GitlabApi.load(mockUrl, mockToken)).rejects.toThrow('Not Found');
		expect(mockRequestUrl).toHaveBeenCalledWith(mockParams);
	});

	it('creates a GitCode comment as a form field and accepts the provider 201 response', async () => {
		mockRequestUrl.mockResolvedValue({
			status: 201,
			json: Promise.resolve({id: 42}),
			text: 'Created',
		} as RequestUrlResponse);

		await expect(GitlabApi.create(
			'https://gitcode.com/api/v5/repos/CPF-KMP-CMP/docs/issues/16/comments',
			mockToken,
			{body: '已收到'},
		)).resolves.toEqual({id: 42});
		expect(mockRequestUrl).toHaveBeenCalledWith({
			url: 'https://gitcode.com/api/v5/repos/CPF-KMP-CMP/docs/issues/16/comments',
			method: 'POST',
			contentType: 'application/x-www-form-urlencoded',
			headers: {
				'PRIVATE-TOKEN': mockToken,
				'Content-Type': 'application/x-www-form-urlencoded',
			},
			body: 'body=%E5%B7%B2%E6%94%B6%E5%88%B0',
			throw: false,
		});
	});

	it('keeps JSON request bodies for GitHub comment APIs', async () => {
		mockRequestUrl.mockResolvedValue({
			status: 201,
			json: Promise.resolve({id: 43}),
			text: 'Created',
		} as RequestUrlResponse);

		await expect(GitlabApi.create(
			'https://api.github.com/repos/CPF-KMP-CMP/docs/issues/16/comments',
			mockToken,
			{body: '已收到'},
		)).resolves.toEqual({id: 43});
		expect(mockRequestUrl).toHaveBeenCalledWith({
			url: 'https://api.github.com/repos/CPF-KMP-CMP/docs/issues/16/comments',
			method: 'POST',
			contentType: 'application/json',
			headers: {
				Authorization: `Bearer ${mockToken}`,
				Accept: 'application/vnd.github+json',
				'X-GitHub-Api-Version': '2022-11-28',
				'Content-Type': 'application/json',
			},
			body: JSON.stringify({body: '已收到'}),
			throw: false,
		});
	});

	it('surfaces response text when the server rejects the request body with an auth message', async () => {
		const mockResponse = {
			status: 400,
			json: Promise.resolve({message: '403 Forbidden - Unauthorized access'}),
			text: '403 Forbidden - Unauthorized access',
		};

		mockRequestUrl.mockResolvedValue(mockResponse as RequestUrlResponse);

		await expect(GitlabApi.load(mockUrl, mockToken)).rejects.toThrow('403 Forbidden - Unauthorized access');
		expect(mockRequestUrl).toHaveBeenCalledWith(mockParams);
	});

	it('extracts the GitCode error_message field from a JSON error body', async () => {
		const mockResponse = {
			status: 400,
			json: Promise.resolve({
				error_code: 403,
				error_code_name: 'UN_KNOW',
				error_message: '403 Forbidden - Unauthorized access',
				trace_id: 'cb890ccc3602faa80d39d0afd3d7972d',
			}),
			text: '{"error_code":403,"error_code_name":"UN_KNOW","error_message":"403 Forbidden - Unauthorized access","trace_id":"cb890ccc3602faa80d39d0afd3d7972d"}',
		};

		mockRequestUrl.mockResolvedValue(mockResponse as RequestUrlResponse);

		await expect(GitlabApi.load(mockUrl, mockToken)).rejects.toThrow('403 Forbidden - Unauthorized access');
		expect(mockRequestUrl).toHaveBeenCalledWith(mockParams);
	});

	it('loads pages until a partial page is returned', async () => {
		const pageOne = Array.from({length: 100}, (_, index) => ({id: index + 1}));

		mockRequestUrl
			.mockResolvedValueOnce({
				status: 200,
				json: Promise.resolve(pageOne),
				text: '',
			} as RequestUrlResponse)
			.mockResolvedValueOnce({
				status: 200,
				json: Promise.resolve([{id: 101}]),
				text: '',
			} as RequestUrlResponse);

		const data = await GitlabApi.loadAllPages<{id: number}>(
			'https://gitcode.com/api/v5/repos/CPF-KMP-CMP/repo-a/issues',
			mockToken,
		);

		expect(data).toHaveLength(101);
		expect(data[0]).toEqual({id: 1});
		expect(data[100]).toEqual({id: 101});
		expect(mockRequestUrl).toHaveBeenCalledTimes(2);
		expect(mockRequestUrl).toHaveBeenNthCalledWith(1, {
			url: 'https://gitcode.com/api/v5/repos/CPF-KMP-CMP/repo-a/issues?per_page=100&page=1',
			headers: {'PRIVATE-TOKEN': mockToken},
			throw: false,
		});
		expect(mockRequestUrl).toHaveBeenNthCalledWith(2, {
			url: 'https://gitcode.com/api/v5/repos/CPF-KMP-CMP/repo-a/issues?per_page=100&page=2',
			headers: {'PRIVATE-TOKEN': mockToken},
			throw: false,
		});
	});

	it('loads pages until an empty page is returned after full pages', async () => {
		const pageOne = Array.from({length: 100}, (_, index) => ({id: index + 1}));
		const pageTwo = Array.from({length: 100}, (_, index) => ({id: index + 101}));

		mockRequestUrl
			.mockResolvedValueOnce({
				status: 200,
				json: Promise.resolve(pageOne),
				text: '',
			} as RequestUrlResponse)
			.mockResolvedValueOnce({
				status: 200,
				json: Promise.resolve(pageTwo),
				text: '',
			} as RequestUrlResponse)
			.mockResolvedValueOnce({
				status: 200,
				json: Promise.resolve([]),
				text: '',
			} as RequestUrlResponse);

		const data = await GitlabApi.loadAllPages<{id: number}>(
			'https://gitcode.com/api/v5/repos/CPF-KMP-CMP/repo-a/issues',
			mockToken,
		);

		expect(data).toHaveLength(200);
		expect(data[0]).toEqual({id: 1});
		expect(data[199]).toEqual({id: 200});
		expect(mockRequestUrl).toHaveBeenCalledTimes(3);
		expect(mockRequestUrl).toHaveBeenNthCalledWith(3, {
			url: 'https://gitcode.com/api/v5/repos/CPF-KMP-CMP/repo-a/issues?per_page=100&page=3',
			headers: {'PRIVATE-TOKEN': mockToken},
			throw: false,
		});
	});

	it('uses GitHub bearer headers for GitHub API requests', async () => {
		const mockResponse = {
			status: 200,
			json: Promise.resolve([]),
			text: 'Success',
		};

		mockRequestUrl.mockResolvedValue(mockResponse as RequestUrlResponse);

		await GitlabApi.load('https://api.github.com/repos/openai/codex/issues', mockToken);

		expect(mockRequestUrl).toHaveBeenCalledWith({
			url: 'https://api.github.com/repos/openai/codex/issues',
			headers: {
				Authorization: `Bearer ${mockToken}`,
				Accept: 'application/vnd.github+json',
				'X-GitHub-Api-Version': '2022-11-28',
			},
			throw: false,
		});
	});

	it('adds a gitee access_token query parameter for Gitee API requests', async () => {
		const mockResponse = {
			status: 200,
			json: Promise.resolve([]),
			text: 'Success',
		};

		mockRequestUrl.mockResolvedValue(mockResponse as RequestUrlResponse);

		await GitlabApi.load('https://gitee.com/api/v5/repos/openai/codex/issues', mockToken);

		expect(mockRequestUrl).toHaveBeenCalledWith({
			url: 'https://gitee.com/api/v5/repos/openai/codex/issues?access_token=mock-token',
			headers: {
				Authorization: `token ${mockToken}`,
			},
			throw: false,
		});
	});

	describe('rate limiting', () => {
		const okResponse = (json: unknown) => ({
			status: 200,
			headers: {},
			json: Promise.resolve(json),
			text: '',
		} as unknown as RequestUrlResponse);

		it('retries a 429 with backoff and resolves once the host recovers', async () => {
			const sleep = jest.fn().mockResolvedValue(undefined);
			GitlabApi.configureRateLimit({requestsPerMinute: 0, maxRetries: 3, baseRetryDelayMs: 1000, sleep});
			mockRequestUrl
				.mockResolvedValueOnce({status: 429, headers: {}, json: Promise.resolve(null), text: 'Too Many Requests'} as unknown as RequestUrlResponse)
				.mockResolvedValueOnce({status: 429, headers: {}, json: Promise.resolve(null), text: 'Too Many Requests'} as unknown as RequestUrlResponse)
				.mockResolvedValueOnce(okResponse([{id: 1}]));

			await expect(GitlabApi.load(mockUrl, mockToken)).resolves.toEqual([{id: 1}]);
			expect(mockRequestUrl).toHaveBeenCalledTimes(3);
			// Exponential backoff: 1000ms then 2000ms.
			expect(sleep).toHaveBeenNthCalledWith(1, 1000);
			expect(sleep).toHaveBeenNthCalledWith(2, 2000);
		});

		it('honors the Retry-After header when present', async () => {
			const sleep = jest.fn().mockResolvedValue(undefined);
			GitlabApi.configureRateLimit({requestsPerMinute: 0, maxRetries: 2, baseRetryDelayMs: 1000, sleep});
			mockRequestUrl
				.mockResolvedValueOnce({status: 429, headers: {'retry-after': '7'}, json: Promise.resolve(null), text: 'slow down'} as unknown as RequestUrlResponse)
				.mockResolvedValueOnce(okResponse([]));

			await expect(GitlabApi.load(mockUrl, mockToken)).resolves.toEqual([]);
			expect(sleep).toHaveBeenCalledWith(7000);
		});

		it('gives up and surfaces the error after exhausting retries', async () => {
			const sleep = jest.fn().mockResolvedValue(undefined);
			GitlabApi.configureRateLimit({requestsPerMinute: 0, maxRetries: 2, baseRetryDelayMs: 10, sleep});
			mockRequestUrl.mockResolvedValue({status: 429, headers: {}, json: Promise.resolve(null), text: 'rate limited'} as unknown as RequestUrlResponse);

			await expect(GitlabApi.load(mockUrl, mockToken)).rejects.toThrow('rate limited');
			// 1 initial + 2 retries.
			expect(mockRequestUrl).toHaveBeenCalledTimes(3);
		});

		it('retries 5xx on reads but not on comment writes', async () => {
			const sleep = jest.fn().mockResolvedValue(undefined);
			GitlabApi.configureRateLimit({requestsPerMinute: 0, maxRetries: 2, baseRetryDelayMs: 10, sleep});

			mockRequestUrl
				.mockResolvedValueOnce({status: 503, headers: {}, json: Promise.resolve(null), text: 'unavailable'} as unknown as RequestUrlResponse)
				.mockResolvedValueOnce(okResponse([{id: 9}]));
			await expect(GitlabApi.load(mockUrl, mockToken)).resolves.toEqual([{id: 9}]);
			expect(mockRequestUrl).toHaveBeenCalledTimes(2);

			mockRequestUrl.mockClear();
			mockRequestUrl.mockResolvedValue({status: 503, headers: {}, json: Promise.resolve(null), text: 'unavailable'} as unknown as RequestUrlResponse);
			await expect(GitlabApi.create(mockUrl, mockToken, {body: 'x'})).rejects.toThrow('unavailable');
			// A write must not be retried on 5xx: the comment may already have been posted.
			expect(mockRequestUrl).toHaveBeenCalledTimes(1);
		});

		it('fails a hung request instead of freezing the whole sync', async () => {
			const sleep = jest.fn().mockResolvedValue(undefined);
			GitlabApi.configureRateLimit({requestsPerMinute: 0, requestTimeoutMs: 25, sleep});
			mockRequestUrl.mockReturnValue(new Promise(() => {}) as never);

			await expect(GitlabApi.load(mockUrl, mockToken)).rejects.toThrow('timed out after 25ms');
			// 1 initial attempt + maxRetries fresh-connection retries, then surface the error.
			expect(mockRequestUrl).toHaveBeenCalledTimes(5);
		});

		it('paces requests to stay under the per-minute budget', async () => {
			let nowMs = 0;
			const slept: number[] = [];
			GitlabApi.configureRateLimit({
				requestsPerMinute: 60, // one slot per 1000ms
				sleep: async (ms: number) => { slept.push(ms); nowMs += ms; },
				now: () => nowMs,
			});
			mockRequestUrl.mockResolvedValue(okResponse([]));

			await GitlabApi.load(mockUrl, mockToken);
			await GitlabApi.load(mockUrl, mockToken);
			await GitlabApi.load(mockUrl, mockToken);

			// First request is immediate; subsequent ones wait for the next 1000ms slot.
			expect(slept).toEqual([1000, 1000]);
			expect(mockRequestUrl).toHaveBeenCalledTimes(3);
		});
	});

	describe('read token pool', () => {
		const okResponse = (json: unknown) => ({
			status: 200,
			headers: {},
			json: Promise.resolve(json),
			text: '',
		} as unknown as RequestUrlResponse);
		const commentUrl = 'https://gitcode.com/api/v5/repos/CPF-KMP-CMP/docs/issues/16/comments';
		const readParams = (token: string): RequestUrlParam => ({
			url: mockUrl,
			headers: {'PRIVATE-TOKEN': token},
			throw: false,
		});

		it('spreads reads across the pooled tokens so two reads never queue behind each other', async () => {
			let nowMs = 0;
			const slept: number[] = [];
			GitlabApi.setReadTokenPool(['token-a', 'token-b']);
			GitlabApi.configureRateLimit({
				requestsPerMinute: 60, // one slot per 1000ms, per token
				sleep: async (ms: number) => { slept.push(ms); nowMs += ms; },
				now: () => nowMs,
			});
			mockRequestUrl.mockResolvedValue(okResponse([]));

			await GitlabApi.load(mockUrl, 'token-a');
			await GitlabApi.load(mockUrl, 'token-a');

			// Both pooled tokens still had a free slot, so neither read waited.
			expect(slept).toEqual([]);
			expect(mockRequestUrl).toHaveBeenNthCalledWith(1, readParams('token-a'));
			expect(mockRequestUrl).toHaveBeenNthCalledWith(2, readParams('token-b'));

			// The third read has to wait for the next 1000ms slot of whichever token frees up first.
			await GitlabApi.load(mockUrl, 'token-a');
			expect(slept).toEqual([1000]);
			expect(mockRequestUrl).toHaveBeenCalledTimes(3);
		});

		it('keeps the passed token when the pool is empty', async () => {
			let nowMs = 0;
			const slept: number[] = [];
			GitlabApi.setReadTokenPool([]);
			GitlabApi.configureRateLimit({
				requestsPerMinute: 60,
				sleep: async (ms: number) => { slept.push(ms); nowMs += ms; },
				now: () => nowMs,
			});
			mockRequestUrl.mockResolvedValue(okResponse([]));

			await GitlabApi.load(mockUrl, mockToken);
			await GitlabApi.load(mockUrl, mockToken);
			await GitlabApi.load(mockUrl, mockToken);

			// Single bucket: exactly the pre-pool pacing behavior.
			expect(slept).toEqual([1000, 1000]);
			expect(mockRequestUrl).toHaveBeenCalledTimes(3);
			expect(mockRequestUrl).toHaveBeenCalledWith(readParams(mockToken));
		});

		it('splits a comma-joined pool entry into separate pacing buckets', async () => {
			let nowMs = 0;
			const slept: number[] = [];
			// The settings textarea can save one comma-joined line; it must not become one token.
			GitlabApi.setReadTokenPool([' token-a, token-b ', 'token-a']);
			GitlabApi.configureRateLimit({
				requestsPerMinute: 60,
				sleep: async (ms: number) => { slept.push(ms); nowMs += ms; },
				now: () => nowMs,
			});
			mockRequestUrl.mockResolvedValue(okResponse([]));

			await GitlabApi.load(mockUrl, 'token-a');
			await GitlabApi.load(mockUrl, 'token-a');

			expect(slept).toEqual([]);
			expect(mockRequestUrl).toHaveBeenNthCalledWith(1, readParams('token-a'));
			expect(mockRequestUrl).toHaveBeenNthCalledWith(2, readParams('token-b'));
		});

		it('pins loadWithToken to the given token even while reads rotate across the pool', async () => {
			GitlabApi.setReadTokenPool(['token-a', 'token-b']);
			GitlabApi.configureRateLimit({requestsPerMinute: 60, sleep: async () => undefined, now: () => 0});
			mockRequestUrl.mockResolvedValue(okResponse({login: 'vin_chen'}));
			const userUrl = 'https://gitcode.com/api/v5/user';

			// Identifying an account must ask the account behind THAT token; pooled rotation would
			// answer the second lookup with token-a again and drop token-b's account from the set.
			await expect(GitlabApi.loadWithToken(userUrl, 'token-b')).resolves.toEqual({login: 'vin_chen'});
			await expect(GitlabApi.loadWithToken(userUrl, 'token-b')).resolves.toEqual({login: 'vin_chen'});

			expect(mockRequestUrl).toHaveBeenNthCalledWith(1, {
				url: userUrl,
				headers: {'PRIVATE-TOKEN': 'token-b'},
				throw: false,
			});
			expect(mockRequestUrl).toHaveBeenNthCalledWith(2, {
				url: userUrl,
				headers: {'PRIVATE-TOKEN': 'token-b'},
				throw: false,
			});
		});

		it('writes comments through the pool as well (user directive 2026-12-14)', async () => {
			const sleep = jest.fn().mockResolvedValue(undefined);
			GitlabApi.setReadTokenPool(['token-a', 'token-b']);
			GitlabApi.configureRateLimit({requestsPerMinute: 0, sleep});
			mockRequestUrl.mockResolvedValue({
				status: 201,
				json: Promise.resolve({id: 42}),
				text: 'Created',
			} as RequestUrlResponse);

			await expect(GitlabApi.create(commentUrl, 'token-primary', {body: '已收到'})).resolves.toEqual({id: 42});
			const firstWrite = (mockRequestUrl.mock.calls[0] as unknown as RequestUrlParam[])[0];
			// 池里最早可用的令牌拿到这次写入；限速关掉时就是池的第一个。
			expect(firstWrite.headers).toEqual({
				'PRIVATE-TOKEN': 'token-a',
				'Content-Type': 'application/x-www-form-urlencoded',
			});
			expect(firstWrite.body).toBe('body=%E5%B7%B2%E6%94%B6%E5%88%B0');

			// Gitee carries the token in the URL instead of a header: the pooled token lands there too.
			mockRequestUrl.mockClear();
			await GitlabApi.create('https://gitee.com/api/v5/repos/openai/codex/issues/1/comments', 'token-primary', {body: '已收到'});
			const giteeCall = (mockRequestUrl.mock.calls[0] as unknown as RequestUrlParam[])[0];
			expect(giteeCall.url).toBe('https://gitee.com/api/v5/repos/openai/codex/issues/1/comments?access_token=token-a');
			expect(giteeCall.headers).toEqual({Authorization: 'token token-a', 'Content-Type': 'application/json'});
		});

		it('defers only the token that answered 429, leaving the other pooled tokens free', async () => {
			const slept: number[] = [];
			GitlabApi.setReadTokenPool(['token-a', 'token-b']);
			GitlabApi.configureRateLimit({
				requestsPerMinute: 60, // one slot per 1000ms, per token
				maxRetries: 2,
				baseRetryDelayMs: 1000,
				// The clock stays put on purpose: this asserts which token's slot was deferred,
				// not how wall-clock time drifts while backing off.
				sleep: async (ms: number) => { slept.push(ms); },
				now: () => 0,
			});
			mockRequestUrl
				.mockResolvedValueOnce({
					status: 429,
					headers: {'retry-after': '5'},
					json: Promise.resolve(null),
					text: 'slow down',
				} as unknown as RequestUrlResponse)
				.mockResolvedValue(okResponse([]));

			await expect(GitlabApi.load(mockUrl, 'token-a')).resolves.toEqual([]);

			// token-a answered 429: the retry already moved to token-b without waiting again.
			expect(slept).toEqual([5000]);
			expect(mockRequestUrl).toHaveBeenNthCalledWith(1, readParams('token-a'));
			expect(mockRequestUrl).toHaveBeenNthCalledWith(2, readParams('token-b'));

			// token-a stays deferred (5000ms), so the next read still uses token-b and waits
			// only token-b's normal 1000ms slot instead of inheriting token-a's backoff.
			await GitlabApi.load(mockUrl, 'token-a');
			expect(slept).toEqual([5000, 1000]);
			expect(mockRequestUrl).toHaveBeenNthCalledWith(3, readParams('token-b'));
		});
	});
});
