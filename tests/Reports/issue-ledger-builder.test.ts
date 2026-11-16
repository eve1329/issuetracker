import {
	buildIssueLedger,
	ISSUE_LEDGER_HEADERS,
	IssueLedgerSerialState,
} from '../../src/Reports/issue-ledger-builder';
import {NormalizedIssueNote} from '../../src/Issues/issue-note';

function makeIssue(overrides: Partial<NormalizedIssueNote> = {}): NormalizedIssueNote {
	return {
		id: 1,
		iid: 1,
		title: '普通外部问题',
		state: 'open',
		createdAt: '2026-07-27T09:00:00+08:00',
		updatedAt: '2026-07-27T09:00:00+08:00',
		webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/1',
		projectId: 1,
		projectPath: 'CPF-KMP-CMP/repo-a',
		sourceScope: 'project',
		sourceRepo: 'repo-a',
		authorUsername: 'partner_a',
		authorName: 'Partner A',
		isInternalAuthor: false,
		internalMatchedBy: 'none',
		firstResponseAt: '',
		firstResponseCheckedAt: '',
		lastResponseAt: '',
		lastResponseCheckedAt: '',
		firstAutoReplyAt: '',
		autoReplyCheckedAt: '',
		labels: [],
		issueTypeRaw: 'issue',
		requestKind: 'unknown',
		requestKindMatchedBy: 'none',
		referencesFull: 'CPF-KMP-CMP/repo-a#1',
		...overrides,
	};
}

describe('buildIssueLedger', () => {
	it('ignores historical closed issues before they have been tracked', () => {
		const result = buildIssueLedger(
			[
				makeIssue({
					iid: 7,
					title: '白名单人员问题',
					authorUsername: 'Dev_A',
					authorName: 'GitCode Dev',
					state: 'closed',
					webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/7',
				}),
				makeIssue({
					iid: 8,
					title: 'IR001 编号问题',
					authorUsername: 'not-listed',
					authorName: 'Internal Reporter',
					requestKind: 'requirement',
					webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/8',
				}),
				makeIssue({
					iid: 9,
					title: '外部伙伴提交的问题',
					authorUsername: 'partner_a',
					webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/9',
				}),
			],
			{
				internalMemberDirectory: {
					dev_a: '开发甲',
				},
				internalUserWhitelist: [],
				internalReferencePrefixes: ['IR', 'SR'],
			},
			null,
		);

		expect(result.rows).toEqual([
				expect.objectContaining({
					serial: 1,
					issueKey: 'CPF-KMP-CMP/repo-a#8',
					category: '需求',
					name: 'Internal Reporter',
					personnelType: '内部',
					evidence: 'IR001',
			}),
			expect.objectContaining({
				serial: 2,
				issueKey: 'CPF-KMP-CMP/repo-a#9',
				personnelType: '外部伙伴',
				evidence: '外部账号',
			}),
		]);
		expect(result.serialState).toEqual({
			nextSerial: 3,
			serialByIssueKey: {
				'CPF-KMP-CMP/repo-a#8': 1,
				'CPF-KMP-CMP/repo-a#9': 2,
			},
			issueStateByIssueKey: {
				'CPF-KMP-CMP/repo-a#8': 'open',
				'CPF-KMP-CMP/repo-a#9': 'open',
			},
		});
	});

	it('uses a historical closed Issue as identity evidence without displaying that Issue', () => {
		const result = buildIssueLedger(
			[
				makeIssue({
					iid: 16,
					title: 'IR002: 历史内部工作项',
					state: 'closed',
					createdAt: '2026-05-25T20:05:46+08:00',
					authorUsername: 'zhangjuncheng8',
					authorName: 'Kyoma',
					webUrl: 'https://gitcode.com/CPF-KMP-CMP/docs/issues/16',
					sourceRepo: 'docs',
					projectPath: 'CPF-KMP-CMP/docs',
				}),
				makeIssue({
					iid: 44,
					title: '补充最新使用说明',
					state: 'open',
					createdAt: '2026-06-10T09:00:00+08:00',
					authorUsername: 'zhangjuncheng8',
					authorName: 'Kyoma',
					webUrl: 'https://gitcode.com/CPF-KMP-CMP/docs/issues/44',
					sourceRepo: 'docs',
					projectPath: 'CPF-KMP-CMP/docs',
				}),
			],
			{internalMemberDirectory: {}, internalUserWhitelist: [], startMonth: '2026-05'},
			null,
		);

		expect(result.rows).toEqual([
			expect.objectContaining({
				issueKey: 'CPF-KMP-CMP/docs#44',
				personnelType: '内部',
				name: 'Kyoma',
				evidence: '历史关闭 Issue：内部编号 IR002（CPF-KMP-CMP/docs#16）',
			}),
		]);
	});

	it('starts tracking from the configured month and resets serials when the month changes', () => {
		const result = buildIssueLedger(
			[
				makeIssue({iid: 1, createdAt: '2026-04-30T23:59:59+08:00'}),
				makeIssue({iid: 2, createdAt: '2026-05-01T00:00:00+08:00'}),
			],
			{internalMemberDirectory: {}, internalUserWhitelist: [], startMonth: '2026-05'},
			{
				nextSerial: 15,
				serialByIssueKey: {
					'CPF-KMP-CMP/repo-a#1': 13,
					'CPF-KMP-CMP/repo-a#2': 14,
				},
				startMonth: '2026-04',
			},
		);

		expect(result.rows).toEqual([
			expect.objectContaining({serial: 1, issueKey: 'CPF-KMP-CMP/repo-a#2'}),
		]);
		expect(result.serialState).toEqual({
			nextSerial: 2,
			serialByIssueKey: {'CPF-KMP-CMP/repo-a#2': 1},
			issueStateByIssueKey: {'CPF-KMP-CMP/repo-a#2': 'open'},
			startMonth: '2026-05',
		});
	});

	it('formats creation time in China Standard Time', () => {
		const result = buildIssueLedger(
			[makeIssue({createdAt: '2026-05-25T06:58:00Z'})],
			{internalMemberDirectory: {}, internalUserWhitelist: []},
			null,
		);

		expect(result.rows[0].createdAt).toBe('2026/5/25 14:58:00');
	});

	it('formats the first other-person response in China Standard Time with its elapsed duration', () => {
		const result = buildIssueLedger(
			[makeIssue({
				createdAt: '2026-05-25T06:58:00Z',
				firstResponseAt: '2026-05-26T09:01:00Z',
			})],
			{internalMemberDirectory: {}, internalUserWhitelist: []},
			null,
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({
			firstResponseAt: '2026/5/26 17:01:00',
			firstResponseDuration: '1天 2小时 3分钟',
		}));
	});

	it('leaves invalid or pre-creation first responses blank', () => {
		const result = buildIssueLedger(
			[
				makeIssue({iid: 1, firstResponseAt: 'not-a-date'}),
				makeIssue({iid: 2, firstResponseAt: '2026-07-27T08:59:00+08:00'}),
			],
			{internalMemberDirectory: {}, internalUserWhitelist: []},
			null,
		);

		expect(result.rows.map((row) => [row.firstResponseAt, row.firstResponseDuration])).toEqual([
			['', ''],
			['', ''],
		]);
	});

	it('marks only a previously open tracked issue when it later closes', () => {
		const result = buildIssueLedger(
			[makeIssue({iid: 7, state: 'closed'})],
			{internalMemberDirectory: {}, internalUserWhitelist: []},
			{
				nextSerial: 2,
				serialByIssueKey: {'CPF-KMP-CMP/repo-a#7': 1},
				issueStateByIssueKey: {'CPF-KMP-CMP/repo-a#7': 'opened'},
			},
		);

		expect(result.rows).toEqual([
			expect.objectContaining({serial: 1, state: 'closed', newlyClosed: true}),
		]);
		expect(result.serialState).toEqual({
			nextSerial: 2,
			serialByIssueKey: {'CPF-KMP-CMP/repo-a#7': 1},
			issueStateByIssueKey: {'CPF-KMP-CMP/repo-a#7': 'closed'},
		});
	});

	it('does not mark a first-seen or already-closed Issue as newly closed', () => {
		const firstSeen = buildIssueLedger(
			[makeIssue({iid: 7, state: 'closed'})],
			{internalMemberDirectory: {}, internalUserWhitelist: []},
			null,
		);
		const alreadyClosed = buildIssueLedger(
			[makeIssue({iid: 7, state: 'closed'})],
			{internalMemberDirectory: {}, internalUserWhitelist: []},
			{
				nextSerial: 2,
				serialByIssueKey: {'CPF-KMP-CMP/repo-a#7': 1},
				issueStateByIssueKey: {'CPF-KMP-CMP/repo-a#7': 'closed'},
			},
		);

		expect(firstSeen.rows).toEqual([]);
		expect(alreadyClosed.rows[0].newlyClosed).toBe(false);
	});

	it('filters the GitLab opened state as visible', () => {
		const result = buildIssueLedger(
			[makeIssue({state: 'opened'})],
			{internalMemberDirectory: {}, internalUserWhitelist: []},
			null,
		);

		expect(result.rows).toHaveLength(1);
		expect(result.rows[0].state).toBe('opened');
	});

	it('uses internal workflow markers even when the author account is available', () => {
		const markers = ['【fix】', '【bug】', '【门禁测试】', '门禁测试', '【release】', '【next】', '【需求】'];
		const result = buildIssueLedger(
			markers.map((marker, index) => makeIssue({
				iid: index + 1,
				title: `${marker} 内部工作项`,
				authorUsername: `internal_candidate_${index + 1}`,
				authorName: `内部候选人 ${index + 1}`,
				webUrl: `https://gitcode.com/CPF-KMP-CMP/repo-a/issues/${index + 1}`,
			})),
			{internalMemberDirectory: {}, internalUserWhitelist: []},
			null,
		);

		expect(result.rows.map((row) => ({
			personnelType: row.personnelType,
			evidence: row.evidence,
		}))).toEqual(markers.map((marker) => ({
			personnelType: '内部',
			evidence: marker,
		})));
	});

	it('keeps an unmarked account external when there is no internal evidence', () => {
		const result = buildIssueLedger(
			[makeIssue({title: '外部伙伴提交的问题', authorUsername: 'external_partner'})],
			{internalMemberDirectory: {}, internalUserWhitelist: []},
			null,
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({
			personnelType: '外部伙伴',
			evidence: '外部账号',
		}));
	});

	it('leaves the name blank for an external account that is absent from the member directory', () => {
		const result = buildIssueLedger(
			[makeIssue({authorUsername: 'cylde', authorName: '哎呀'})],
			{internalMemberDirectory: {}, internalUserWhitelist: []},
			null,
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({
			username: 'cylde',
			name: '',
			personnelType: '外部伙伴',
			evidence: '外部账号',
		}));
	});

	it('keeps a confirmed internal author internal before evaluating title markers', () => {
		const result = buildIssueLedger(
			[makeIssue({
				title: '【fix】 内部工作项',
				authorUsername: 'member_a',
				isInternalAuthor: true,
				internalMatchedBy: 'repo',
			})],
			{internalMemberDirectory: {}, internalUserWhitelist: []},
			null,
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({
			name: 'Partner A',
			personnelType: '内部',
			evidence: '协作者目录:repo',
		}));
	});

	it('does not classify an embedded prefix as internal', () => {
		const result = buildIssueLedger(
			[
				makeIssue({
					iid: 2,
					title: 'BIR123 is not an internal reference, "quoted"',
					authorUsername: 'external',
				}),
			],
			{internalMemberDirectory: {}, internalUserWhitelist: []},
			null,
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({
			personnelType: '外部伙伴',
			evidence: '外部账号',
		}));
	});
});

describe('buildIssueLedger partner source directory', () => {
	it('labels a partner account with the configured source instead of 内部', () => {
		const result = buildIssueLedger(
			[makeIssue({authorUsername: 'damonli', authorName: 'damonli-display'})],
			{
				internalMemberDirectory: {damonli: '李攀'},
				internalUserWhitelist: ['damonli'],
				partnerMemberDirectory: {damonli: '卓易'},
			},
			null,
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({
			username: 'damonli',
			name: '李攀',
			personnelType: '卓易',
			evidence: '伙伴目录',
		}));
	});

	it('leaves the name blank for a partner account absent from the member directory', () => {
		const result = buildIssueLedger(
			[makeIssue({authorUsername: 'jakit', authorName: 'Jakit Display'})],
			{internalMemberDirectory: {}, internalUserWhitelist: [], partnerMemberDirectory: {jakit: '卓易'}},
			null,
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({
			name: '',
			personnelType: '卓易',
			evidence: '伙伴目录',
		}));
	});

	it('matches partner accounts case-insensitively and trims the configured label', () => {
		const result = buildIssueLedger(
			[makeIssue({authorUsername: 'Kyoma'})],
			{partnerMemberDirectory: {' kyoma ': '  卓易  '}},
			null,
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({
			personnelType: '卓易',
			evidence: '伙伴目录',
		}));
	});

	it('keeps the partner label ahead of internal title evidence', () => {
		const result = buildIssueLedger(
			[makeIssue({title: 'IR-123 内部编号问题', authorUsername: 'eazytec_zb'})],
			{internalMemberDirectory: {}, internalUserWhitelist: [], partnerMemberDirectory: {eazytec_zb: '卓易'}},
			null,
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({
			personnelType: '卓易',
			evidence: '伙伴目录',
		}));
	});

	it('leaves non-partner accounts on the existing internal and external labels', () => {
		const result = buildIssueLedger(
			[
				makeIssue({iid: 1, authorUsername: 'member_a', webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/1'}),
				makeIssue({iid: 2, authorUsername: 'external_partner', webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/2'}),
			],
			{
				internalMemberDirectory: {member_a: '成员甲'},
				internalUserWhitelist: [],
				partnerMemberDirectory: {damonli: '卓易'},
			},
			null,
		);

		expect(result.rows.map((row) => row.personnelType)).toEqual(['内部', '外部伙伴']);
		expect(result.rows[0].name).toBe('成员甲');
		expect(result.rows[1].name).toBe('');
	});
});

describe('buildIssueLedger overdue columns', () => {
	// 2026-11-04T09:00:00Z; the ledger renders timestamps in Asia/Shanghai.
	const referenceTime = '2026-11-04T17:00:00+08:00';
	const SCANNED_AT = '2026-11-04T16:00:00.000Z';

	it('appends the last-reply and overdue headers after the first-response columns', () => {
		expect(ISSUE_LEDGER_HEADERS.slice(-6)).toEqual([
			'机器人回复时间',
			'机器人回复时长',
			'真人响应时间',
			'真人响应时长',
			'最后回复时间',
			'超期',
		]);
		expect(ISSUE_LEDGER_HEADERS).toHaveLength(17);
	});

	it('keeps the robot pair ahead of the human pair, right after creation time (sync-contract positions)', () => {
		const creationIndex = ISSUE_LEDGER_HEADERS.indexOf('创建时间');

		expect(ISSUE_LEDGER_HEADERS[creationIndex + 1]).toBe('机器人回复时间');
		expect(ISSUE_LEDGER_HEADERS[creationIndex + 2]).toBe('机器人回复时长');
		expect(ISSUE_LEDGER_HEADERS[creationIndex + 3]).toBe('真人响应时间');
	});

	it('marks an open Issue overdue once the last reply passes the threshold', () => {
		const result = buildIssueLedger(
			[makeIssue({createdAt: '2026-09-01T09:00:00+08:00', lastResponseAt: '2026-09-10T09:00:00+08:00', lastResponseCheckedAt: SCANNED_AT})],
			{referenceTime},
			null,
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({
			lastResponseAt: '2026/9/10 09:00:00',
			overdue: '超期41天',
			isOverdue: true,
		}));
	});

	it('labels the exact threshold day as overdue without a day count', () => {
		const result = buildIssueLedger(
			[makeIssue({createdAt: '2026-10-01T09:00:00+08:00', lastResponseAt: '2026-10-21T17:00:00+08:00', lastResponseCheckedAt: SCANNED_AT})],
			{referenceTime},
			null,
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({overdue: '超期', isOverdue: true}));
	});

	it('reports 未超期 while the last reply is inside the window', () => {
		const result = buildIssueLedger(
			[makeIssue({createdAt: '2026-10-20T09:00:00+08:00', lastResponseAt: '2026-10-30T09:00:00+08:00', lastResponseCheckedAt: SCANNED_AT})],
			{referenceTime},
			null,
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({
			lastResponseAt: '2026/10/30 09:00:00',
			overdue: '未超期',
			isOverdue: false,
		}));
	});

	it('counts from the creation time and labels the cell 从未回复 when nobody ever replied', () => {
		const result = buildIssueLedger(
			[makeIssue({createdAt: '2026-10-01T09:00:00+08:00', lastResponseAt: '', lastResponseCheckedAt: SCANNED_AT})],
			{referenceTime},
			null,
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({
			lastResponseAt: '从未回复',
			overdue: '超期20天',
			isOverdue: true,
		}));
	});

	it('honours a custom threshold', () => {
		const result = buildIssueLedger(
			[makeIssue({createdAt: '2026-10-20T09:00:00+08:00', lastResponseAt: '2026-10-30T09:00:00+08:00', lastResponseCheckedAt: SCANNED_AT})],
			{referenceTime, overdueDays: 3},
			null,
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({overdue: '超期2天', isOverdue: true}));
	});

	it('restarts the overdue clock at a recent robot acknowledgement', () => {
		const result = buildIssueLedger(
			[makeIssue({
				createdAt: '2026-10-01T09:00:00+08:00',
				lastResponseAt: '',
				firstAutoReplyAt: '2026-10-30T09:00:00+08:00',
				autoReplyCheckedAt: SCANNED_AT,
				lastResponseCheckedAt: SCANNED_AT,
			})],
			{referenceTime},
			null,
		);

		// Created 34 days ago but acked 5 days ago: under the 2026-11-06 口径 the bot reply
		// counts, so the Issue is inside its window even though no human ever answered.
		expect(result.rows[0]).toEqual(expect.objectContaining({
			lastResponseAt: '从未回复',
			overdue: '未超期',
			isOverdue: false,
		}));
	});

	it('uses the later of the human reply and the robot ack as the overdue baseline', () => {
		const result = buildIssueLedger(
			[
				makeIssue({
					iid: 1,
					createdAt: '2026-08-01T09:00:00+08:00',
					lastResponseAt: '2026-09-01T09:00:00+08:00',
					firstAutoReplyAt: '2026-09-05T09:00:00+08:00',
					autoReplyCheckedAt: SCANNED_AT,
					lastResponseCheckedAt: SCANNED_AT,
					webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/1',
				}),
				makeIssue({
					iid: 2,
					createdAt: '2026-08-01T09:00:00+08:00',
					lastResponseAt: '2026-11-01T09:00:00+08:00',
					firstAutoReplyAt: '2026-09-05T09:00:00+08:00',
					autoReplyCheckedAt: SCANNED_AT,
					lastResponseCheckedAt: SCANNED_AT,
					webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/2',
				}),
			],
			{referenceTime},
			null,
		);

		// Issue 1: ack (09-05) is later than the human reply (09-01) → 60 silent days → 超期46天.
		// Issue 2: human reply (11-01) is later than the ack → 3 silent days → 未超期.
		expect(result.rows[0]).toEqual(expect.objectContaining({overdue: '超期46天', isOverdue: true}));
		expect(result.rows[1]).toEqual(expect.objectContaining({overdue: '未超期', isOverdue: false}));
	});

	it('leaves the overdue column blank for a closed Issue', () => {
		const result = buildIssueLedger(
			[makeIssue({state: 'closed', createdAt: '2026-08-01T09:00:00+08:00', lastResponseAt: '', lastResponseCheckedAt: SCANNED_AT})],
			{referenceTime},
			{
				nextSerial: 2,
				serialByIssueKey: {'CPF-KMP-CMP/repo-a#1': 1},
				issueStateByIssueKey: {'CPF-KMP-CMP/repo-a#1': 'open'},
			},
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({
			state: 'closed',
			overdue: '',
			isOverdue: false,
			newlyClosed: true,
		}));
	});

	it('keeps the last-reply cell blank for a closed Issue instead of claiming 从未回复', () => {
		const result = buildIssueLedger(
			[makeIssue({
				state: 'closed',
				createdAt: '2026-08-01T09:00:00+08:00',
				lastResponseAt: '',
				lastResponseCheckedAt: SCANNED_AT,
			})],
			{referenceTime},
			{
				nextSerial: 2,
				serialByIssueKey: {'CPF-KMP-CMP/repo-a#1': 1},
				issueStateByIssueKey: {'CPF-KMP-CMP/repo-a#1': 'open'},
			},
		);

		// Closed Issues are never scanned for the overdue clock, so an empty cell here means
		// "unknown", not "never answered".
		expect(result.rows[0]).toEqual(expect.objectContaining({
			state: 'closed',
			lastResponseAt: '',
			overdue: '',
		}));
	});

	it('leaves the verdict blank until the Issue has been scanned for replies', () => {
		const result = buildIssueLedger(
			[makeIssue({createdAt: '2026-08-01T09:00:00+08:00', lastResponseAt: '', lastResponseCheckedAt: ''})],
			{referenceTime},
			null,
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({
			lastResponseAt: '',
			overdue: '',
			isOverdue: false,
		}));
	});
});

describe('buildIssueLedger robot acknowledgement columns', () => {
	const referenceTime = '2026-11-04T17:00:00+08:00';
	const SCANNED_AT = '2026-11-04T16:00:00.000Z';

	it('renders the acknowledgement time and its elapsed time from creation', () => {
		const result = buildIssueLedger(
			[makeIssue({
				createdAt: '2026-10-01T09:00:00+08:00',
				firstAutoReplyAt: '2026-10-02T10:30:00+08:00',
				autoReplyCheckedAt: SCANNED_AT,
			})],
			{referenceTime},
			null,
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({
			robotResponseAt: '2026/10/2 10:30:00',
			robotResponseDuration: '1天 1小时 30分钟',
		}));
	});

	it('keeps the robot time out of the human first-response columns', () => {
		const result = buildIssueLedger(
			[makeIssue({
				createdAt: '2026-10-01T09:00:00+08:00',
				firstResponseAt: '',
				firstAutoReplyAt: '2026-10-02T10:30:00+08:00',
				autoReplyCheckedAt: SCANNED_AT,
				lastResponseCheckedAt: SCANNED_AT,
			})],
			{referenceTime},
			null,
		);

		// The bot acknowledging an Issue is not a human response — the human columns stay blank
		// (the 无真人响应 label was dropped on user directive 2026-11-13) — but since the
		// 2026-11-06 口径 it does restart the 超期 clock: baseline is the ack (10-02 10:30),
		// 33 silent days at referenceTime → 超期19天, not 20 from creation.
		expect(result.rows[0]).toEqual(expect.objectContaining({
			robotResponseAt: '2026/10/2 10:30:00',
			firstResponseAt: '',
			firstResponseDuration: '',
			lastResponseAt: '从未回复',
			overdue: '超期19天',
			isOverdue: true,
		}));
	});

	it('says 无机器人回复 for a scanned open Issue the bot never acknowledged', () => {
		const result = buildIssueLedger(
			[makeIssue({
				createdAt: '2026-10-01T09:00:00+08:00',
				firstAutoReplyAt: '',
				autoReplyCheckedAt: SCANNED_AT,
			})],
			{referenceTime},
			null,
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({
			robotResponseAt: '无机器人回复',
			robotResponseDuration: '',
		}));
	});

	it('leaves the robot columns blank until the Issue has been scanned for acknowledgements', () => {
		const result = buildIssueLedger(
			[makeIssue({
				createdAt: '2026-10-01T09:00:00+08:00',
				firstAutoReplyAt: '',
				autoReplyCheckedAt: '',
			})],
			{referenceTime},
			null,
		);

		// Blank beats wrong: a note written before this column existed has never been checked,
		// so "无机器人回复" would present a guess as a fact.
		expect(result.rows[0]).toEqual(expect.objectContaining({
			robotResponseAt: '',
			robotResponseDuration: '',
		}));
	});

	it('leaves the robot columns blank for a closed Issue', () => {
		const result = buildIssueLedger(
			[makeIssue({
				state: 'closed',
				createdAt: '2026-08-01T09:00:00+08:00',
				firstAutoReplyAt: '',
				autoReplyCheckedAt: SCANNED_AT,
			})],
			{referenceTime},
			{
				nextSerial: 2,
				serialByIssueKey: {'CPF-KMP-CMP/repo-a#1': 1},
				issueStateByIssueKey: {'CPF-KMP-CMP/repo-a#1': 'open'},
			},
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({
			state: 'closed',
			robotResponseAt: '',
		}));
	});

	it('tolerates a note written before the robot columns existed', () => {
		const legacyNote = makeIssue({createdAt: '2026-10-01T09:00:00+08:00'});
		delete (legacyNote as Partial<NormalizedIssueNote>).firstAutoReplyAt;
		delete (legacyNote as Partial<NormalizedIssueNote>).autoReplyCheckedAt;

		expect(() => buildIssueLedger([legacyNote], {referenceTime}, null)).not.toThrow();
		expect(buildIssueLedger([legacyNote], {referenceTime}, null).rows[0])
			.toEqual(expect.objectContaining({robotResponseAt: '', robotResponseDuration: ''}));
	});
});

describe('buildIssueLedger first-response cell', () => {
	const referenceTime = '2026-11-04T17:00:00+08:00';
	const SCANNED_AT = '2026-11-04T16:00:00.000Z';

	it('leaves the human cell blank for a scanned open Issue nobody answered (user directive 2026-11-13)', () => {
		const result = buildIssueLedger(
			[makeIssue({createdAt: '2026-10-01T09:00:00+08:00', firstResponseAt: '', lastResponseCheckedAt: SCANNED_AT})],
			{referenceTime},
			null,
		);

		// The 无真人响应 label is gone on user request: the sheet shows a timestamp or blank,
		// and the confirmed-negative fact lives in the meta state and the 超期 clock instead.
		expect(result.rows[0]).toEqual(expect.objectContaining({
			firstResponseAt: '',
			firstResponseDuration: '',
		}));
	});

	it('leaves the first-response cell blank until the Issue has been scanned', () => {
		const result = buildIssueLedger(
			[makeIssue({createdAt: '2026-10-01T09:00:00+08:00', firstResponseAt: '', lastResponseCheckedAt: ''})],
			{referenceTime},
			null,
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({firstResponseAt: ''}));
	});

	it('leaves the first-response cell blank for a closed Issue instead of claiming 无真人响应', () => {
		const result = buildIssueLedger(
			[makeIssue({
				state: 'closed',
				createdAt: '2026-08-01T09:00:00+08:00',
				firstResponseAt: '',
				lastResponseCheckedAt: SCANNED_AT,
			})],
			{referenceTime},
			{
				nextSerial: 2,
				serialByIssueKey: {'CPF-KMP-CMP/repo-a#1': 1},
				issueStateByIssueKey: {'CPF-KMP-CMP/repo-a#1': 'open'},
			},
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({
			state: 'closed',
			firstResponseAt: '',
		}));
	});

	it('keeps rendering a real human first response when there is one', () => {
		const result = buildIssueLedger(
			[makeIssue({
				createdAt: '2026-10-01T09:00:00+08:00',
				firstResponseAt: '2026-10-02T10:30:00+08:00',
				lastResponseCheckedAt: SCANNED_AT,
			})],
			{referenceTime},
			null,
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({
			firstResponseAt: '2026/10/2 10:30:00',
			firstResponseDuration: '1天 1小时 30分钟',
		}));
	});
});
