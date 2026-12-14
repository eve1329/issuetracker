import {
	buildIssueLedger,
	ISSUE_LEDGER_HEADERS,
} from '../../src/Reports/issue-ledger-builder';
import {NormalizedIssueNote} from '../../src/Issues/issue-note';

const BASE_ISSUE: NormalizedIssueNote = {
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
	closedAt: '',
	commentCount: 0,
	severity: '',
	firstResponderUsername: '',
	firstResponderName: '',
	cpfFirstReplyAt: '',
	partnerNextReplyAt: '',
	lastPartnerReplyAt: '',
	lastMemberReplyAt: '',
	partnerStayMs: 0,
	timelineCheckedAt: '',
	relatedPulls: [],
	pullLinksCheckedAt: '',
	labels: [],
	issueTypeRaw: 'issue',
	requestKind: 'unknown',
	requestKindMatchedBy: 'none',
	referencesFull: 'CPF-KMP-CMP/repo-a#1',
};

const SCANNED_AT = '2026-11-04T16:00:00.000Z';
const HOUR_MS = 60 * 60_000;

/** Spreading a Partial over the base widens every key with `undefined`; the cast restores the note. */
function makeIssue(overrides: Partial<NormalizedIssueNote> = {}): NormalizedIssueNote {
	return {...BASE_ISSUE, ...overrides} as NormalizedIssueNote;
}

/** Closed Issues only reach the ledger once tracked, so closed-issue tests need a prior state. */
function previouslyTracked(issueKey: string, state = 'open') {
	return {
		nextSerial: 2,
		serialByIssueKey: {[issueKey]: 1},
		issueStateByIssueKey: {[issueKey]: state},
		scope: 'full' as const,
	};
}

const REPO_KEY = 'CPF-KMP-CMP/repo-a';

describe('ISSUE_LEDGER_HEADERS', () => {
	it('mirrors 腾讯文档「工作表 2」column for column, A 列是社区', () => {
		expect(ISSUE_LEDGER_HEADERS).toEqual([
			'社区',
			'仓库',
			'issue 编号',
			'标题',
			'链接',
			'状态',
			'创建人',
			'内外部',
			'分类（咨询/需求/bug）',
			'严重级别（致命/严重/一般/提示）',
			'创建时间',
			'首次响应人',
			'首次响应时间',
			'CPF 首次回复时间',
			'伙伴再次回复时间',
			'伙伴停留时间（停留时间计算“伙伴回复时间-成员上次回复时间，最后一次：关闭时间-上一次伙伴回复时间，多次累计）',
			'是否关联 pr',
			'pr 链接',
			'标签',
			'评论数',
			'关闭时间',
			'伙伴最后停留时长',
			'闭环时间',
			'最后更新时间',
		]);
		expect(ISSUE_LEDGER_HEADERS).toHaveLength(24);
	});

	it('drops every column the old 17-column sheet carried', () => {
		for (const dropped of ['序号', '响应人/责任人', '分类', 'Issue来源方', 'code账号', '姓名', '公司部门', '超期', '最后回复时间', '机器人回复时间']) {
			expect(ISSUE_LEDGER_HEADERS).not.toContain(dropped);
		}
	});
});

describe('buildIssueLedger 社区 column', () => {
	it('fills 社区 with the organization part of the project path', () => {
		const result = buildIssueLedger([makeIssue()], {}, null);

		expect(result.rows[0].community).toBe('CPF-KMP-CMP');
		expect(result.rows[0].repository).toBe('repo-a');
	});

	it('keeps a nested organization path intact and leaves 社区 blank when only a repo name is known', () => {
		const nested = buildIssueLedger([makeIssue({projectPath: 'group/sub/repo-a', sourceRepo: 'repo-a'})], {}, null);
		const bare = buildIssueLedger([makeIssue({projectPath: 'repo-a', sourceRepo: 'repo-a'})], {}, null);

		expect(nested.rows[0].community).toBe('group/sub');
		expect(bare.rows[0].community).toBe('');
	});
});

describe('buildIssueLedger row selection and serials', () => {
	it('carries historical closed issues as well (full scope)', () => {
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
				internalMemberDirectory: {dev_a: '开发甲'},
				internalUserWhitelist: [],
				internalReferencePrefixes: ['IR', 'SR'],
			},
			null,
		);

		expect(result.rows).toEqual([
			expect.objectContaining({
				serial: 1,
				issueKey: `${REPO_KEY}#7`,
				state: 'closed',
				personnelType: '内部',
				evidence: '成员目录',
			}),
			expect.objectContaining({
				serial: 2,
				issueKey: `${REPO_KEY}#8`,
				category: '需求',
				creator: 'Internal Reporter(not-listed)',
				personnelType: '内部',
				evidence: 'IR001',
			}),
			expect.objectContaining({
				serial: 3,
				issueKey: `${REPO_KEY}#9`,
				personnelType: '外部伙伴',
				evidence: '外部账号',
			}),
		]);
		expect(result.serialState).toEqual({
			nextSerial: 4,
			serialByIssueKey: {
				[`${REPO_KEY}#7`]: 1,
				[`${REPO_KEY}#8`]: 2,
				[`${REPO_KEY}#9`]: 3,
			},
			issueStateByIssueKey: {
				[`${REPO_KEY}#7`]: 'closed',
				[`${REPO_KEY}#8`]: 'open',
				[`${REPO_KEY}#9`]: 'open',
			},
			scope: 'full',
		});
	});

	it('uses a historical closed Issue as identity evidence and displays it too', () => {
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
			expect.objectContaining({serial: 1, issueKey: 'CPF-KMP-CMP/docs#16', state: 'closed'}),
			expect.objectContaining({
				serial: 2,
				issueKey: 'CPF-KMP-CMP/docs#44',
				personnelType: '内部',
				creator: 'Kyoma(zhangjuncheng8)',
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
					[`${REPO_KEY}#1`]: 13,
					[`${REPO_KEY}#2`]: 14,
				},
				startMonth: '2026-04',
			},
		);

		expect(result.rows).toEqual([
			expect.objectContaining({serial: 1, issueKey: `${REPO_KEY}#2`}),
		]);
		expect(result.serialState).toEqual({
			nextSerial: 2,
			serialByIssueKey: {[`${REPO_KEY}#2`]: 1},
			issueStateByIssueKey: {[`${REPO_KEY}#2`]: 'open'},
			startMonth: '2026-05',
			scope: 'full',
		});
	});

	it('marks only a previously open tracked issue when it later closes', () => {
		const result = buildIssueLedger(
			[makeIssue({iid: 7, state: 'closed'})],
			{internalMemberDirectory: {}, internalUserWhitelist: []},
			previouslyTracked(`${REPO_KEY}#7`, 'opened'),
		);

		expect(result.rows).toEqual([
			expect.objectContaining({serial: 1, state: 'closed', newlyClosed: true}),
		]);
		expect(result.serialState).toEqual({
			nextSerial: 2,
			serialByIssueKey: {[`${REPO_KEY}#7`]: 1},
			issueStateByIssueKey: {[`${REPO_KEY}#7`]: 'closed'},
			scope: 'full',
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
			previouslyTracked(`${REPO_KEY}#7`, 'closed'),
		);

		expect(firstSeen.rows).toHaveLength(1);
		expect(firstSeen.rows[0].newlyClosed).toBe(false);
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

	it('keeps the serial ordering stable across a second build', () => {
		const first = buildIssueLedger(
			[makeIssue({iid: 2, createdAt: '2026-07-01T09:00:00+08:00'}), makeIssue({iid: 1, createdAt: '2026-07-02T09:00:00+08:00'})],
			{},
			null,
		);
		const second = buildIssueLedger(
			[
				makeIssue({iid: 1, createdAt: '2026-07-02T09:00:00+08:00'}),
				makeIssue({iid: 2, createdAt: '2026-07-01T09:00:00+08:00'}),
			],
			{},
			first.serialState,
		);

		expect(first.rows.map((row) => [row.serial, row.issueNumber])).toEqual([[1, 2], [2, 1]]);
		expect(second.rows.map((row) => [row.serial, row.issueNumber])).toEqual([[1, 2], [2, 1]]);
	});
});

describe('buildIssueLedger identity and 内外部', () => {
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
			personnelType: '内部',
			evidence: '协作者目录:repo',
		}));
	});

	it('does not classify an embedded prefix as internal', () => {
		const result = buildIssueLedger(
			[makeIssue({
				iid: 2,
				title: 'BIR123 is not an internal reference, "quoted"',
				authorUsername: 'external',
			})],
			{internalMemberDirectory: {}, internalUserWhitelist: []},
			null,
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({
			personnelType: '外部伙伴',
			evidence: '外部账号',
		}));
	});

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
			personnelType: '卓易',
			evidence: '伙伴目录',
			creator: '李攀(damonli)',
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
});

describe('buildIssueLedger 创建人 cell', () => {
	it('renders 姓名(账号) from the member directory for an internal author', () => {
		const result = buildIssueLedger(
			[makeIssue({authorUsername: 'wuyan0', authorName: '吴言'})],
			{internalMemberDirectory: {wuyan0: '吴言'}},
			null,
		);

		expect(result.rows[0].creator).toBe('吴言(wuyan0)');
	});

	it('falls back to the GitCode display name when the internal account is absent from the directory', () => {
		const result = buildIssueLedger(
			[makeIssue({title: 'IR001 内部编号问题', authorUsername: 'member_a', authorName: '成员甲'})],
			{internalMemberDirectory: {}},
			null,
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({
			personnelType: '内部',
			creator: '成员甲(member_a)',
		}));
	});

	it('prefers the directory name over the display name when both exist', () => {
		const result = buildIssueLedger(
			[makeIssue({authorUsername: 'member_a', authorName: 'gitcode-nickname'})],
			{internalMemberDirectory: {member_a: '成员甲'}},
			null,
		);

		expect(result.rows[0].creator).toBe('成员甲(member_a)');
	});

	it('keeps the display name for an external partner and prints the account alone when there is none', () => {
		const result = buildIssueLedger(
			[
				makeIssue({iid: 1, authorUsername: 'cylde', authorName: '哎呀', webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/1'}),
				makeIssue({iid: 2, authorUsername: 'jakit', authorName: '', webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/2'}),
			],
			{internalMemberDirectory: {}},
			null,
		);

		expect(result.rows.map((row) => row.creator)).toEqual(['哎呀(cylde)', 'jakit']);
	});

	it('does not print a duplicate when the display name is the account', () => {
		const result = buildIssueLedger(
			[
				makeIssue({iid: 1, authorUsername: 'kyoma', authorName: 'kyoma', webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/1'}),
				makeIssue({iid: 2, authorUsername: 'kyoma2', authorName: 'Kyoma2', webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/2'}),
			],
			{internalMemberDirectory: {}},
			null,
		);

		expect(result.rows.map((row) => row.creator)).toEqual(['kyoma', 'kyoma2']);
	});

	it('uses the directory name for a 卓易 account that the member directory lists', () => {
		const result = buildIssueLedger(
			[makeIssue({authorUsername: 'damonli', authorName: 'damonli-display'})],
			{
				internalMemberDirectory: {damonli: '李攀'},
				partnerMemberDirectory: {damonli: '卓易'},
			},
			null,
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({
			personnelType: '卓易',
			creator: '李攀(damonli)',
		}));
	});

	it('falls back to the display name for a 卓易 account missing from the member directory', () => {
		const result = buildIssueLedger(
			[makeIssue({authorUsername: 'jakit', authorName: 'Jakit Display'})],
			{internalMemberDirectory: {}, partnerMemberDirectory: {jakit: '卓易'}},
			null,
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({
			personnelType: '卓易',
			creator: 'Jakit Display(jakit)',
		}));
	});
});

describe('buildIssueLedger 分类 and 严重级别', () => {
	it('renders bug / 需求 / 咨询 for the three request kinds, 咨询 only for an external Issue', () => {
		const result = buildIssueLedger(
			[
				makeIssue({iid: 1, requestKind: 'bug', webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/1'}),
				makeIssue({iid: 2, requestKind: 'requirement', webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/2'}),
				makeIssue({iid: 3, requestKind: 'unknown', webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/3'}),
				makeIssue({
					iid: 4,
					requestKind: 'unknown',
					authorUsername: 'dev_a',
					authorName: '开发甲',
					webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/4',
				}),
			],
			{internalMemberDirectory: {dev_a: '开发甲'}, internalUserWhitelist: []},
			null,
		);

		// 外部未识别 → 咨询；内部未识别 → 留空。
		expect(result.rows.map((row) => row.category)).toEqual(['bug', '需求', '咨询', '']);
	});

	it('prefers the AI 分类 over the rule value (AI bug beats a rule-derived 需求)', () => {
		const result = buildIssueLedger(
			[
				// 用户 2026-12-14：这一列改由 AI 判定，所以 AI 值优先，规则值只在没有 AI 值时兜底。
				makeIssue({
					iid: 1,
					requestKind: 'requirement',
					aiCategory: 'bug',
					webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/1',
				}),
				makeIssue({
					iid: 2,
					requestKind: 'bug',
					aiCategory: '需求',
					webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/2',
				}),
				makeIssue({
					iid: 3,
					requestKind: 'unknown',
					aiCategory: '咨询',
					webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/3',
				}),
				// 内部未识别按规则本应留空，AI 判出来就填上——这正是这一列要 AI 的原因。
				makeIssue({
					iid: 4,
					requestKind: 'unknown',
					aiCategory: '  需求 ',
					authorUsername: 'dev_a',
					authorName: '开发甲',
					webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/4',
				}),
			],
			{internalMemberDirectory: {dev_a: '开发甲'}, internalUserWhitelist: []},
			null,
		);

		expect(result.rows.map((row) => row.category)).toEqual(['bug', '需求', '咨询', '需求']);
	});

	it('falls back to the rule value when the Issue carries no AI 分类', () => {
		const result = buildIssueLedger(
			[
				// 空串与全空白都算「没有 AI 值」。
				makeIssue({iid: 1, requestKind: 'bug', aiCategory: '', webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/1'}),
				makeIssue({iid: 2, requestKind: 'requirement', aiCategory: '   ', webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/2'}),
				makeIssue({iid: 3, requestKind: 'unknown', aiCategory: '', webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/3'}),
				makeIssue({
					iid: 4,
					requestKind: 'unknown',
					aiCategory: '   ',
					authorUsername: 'dev_a',
					authorName: '开发甲',
					webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/4',
				}),
			],
			{internalMemberDirectory: {dev_a: '开发甲'}, internalUserWhitelist: []},
			null,
		);

		// 与加 AI 通道之前完全一致：bug / 需求 / 外部未识别咨询 / 内部未识别留空。
		expect(result.rows.map((row) => row.category)).toEqual(['bug', '需求', '咨询', '']);
	});

	it('keeps the 分类 column name and position unchanged when the AI value fills it', () => {
		// The AI value fills the existing I column; no column is added, moved or renamed, so the
		// XLSX column mapping pinned by the sync prompt stays valid.
		expect(ISSUE_LEDGER_HEADERS).toHaveLength(24);
		expect(ISSUE_LEDGER_HEADERS[8]).toBe('分类（咨询/需求/bug）');
	});

	it('copies the parsed severity and leaves it blank when the Issue body had none', () => {
		const result = buildIssueLedger(
			[
				makeIssue({iid: 1, severity: '致命', webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/1'}),
				makeIssue({iid: 2, severity: '', webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/2'}),
			],
			{},
			null,
		);

		expect(result.rows.map((row) => row.severity)).toEqual(['致命', '']);
	});

	it('fills the 严重级别 column with the AI value when the template section is absent', () => {
		const result = buildIssueLedger(
			[
				// 模板值优先：AI 值只在模板为空时补齐（用户 2026-12-14：直接补进原列）。
				makeIssue({iid: 1, severity: '致命', aiSeverity: '提示', webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/1'}),
				makeIssue({iid: 2, severity: '', aiSeverity: '一般', webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/2'}),
				makeIssue({iid: 3, severity: '  ', aiSeverity: ' 严重 ', webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/3'}),
				makeIssue({iid: 4, severity: '', aiSeverity: '', webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/4'}),
			],
			{},
			null,
		);

		expect(result.rows.map((row) => row.severity)).toEqual(['致命', '一般', '严重', '']);
	});

	it('keeps the 严重级别 column name and position unchanged when the AI value fills it', () => {
		// The AI value fills the existing J column; no column is added, moved or renamed, so the
		// XLSX column mapping pinned by the sync prompt stays valid.
		expect(ISSUE_LEDGER_HEADERS).toHaveLength(24);
		expect(ISSUE_LEDGER_HEADERS[9]).toBe('严重级别（致命/严重/一般/提示）');
	});
});

describe('buildIssueLedger timestamps', () => {
	it('formats 创建时间 and 最后更新时间 in China Standard Time', () => {
		const result = buildIssueLedger(
			[makeIssue({createdAt: '2026-05-25T06:58:00Z', updatedAt: '2026-05-26T10:00:00Z'})],
			{},
			null,
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({
			createdAt: '2026/5/25 14:58:00',
			updatedAt: '2026/5/26 18:00:00',
		}));
	});

	it('formats 关闭时间 and 闭环时间 for a closed Issue', () => {
		const result = buildIssueLedger(
			[makeIssue({
				state: 'closed',
				createdAt: '2026-06-08T07:00:00+08:00',
				closedAt: '2026-06-10T09:30:00+08:00',
			})],
			{},
			previouslyTracked(`${REPO_KEY}#1`),
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({
			closedAt: '2026/6/10 09:30:00',
			closureDuration: '2.10 天',
		}));
	});

	it('leaves 关闭时间 and 闭环时间 blank while the Issue is open', () => {
		const result = buildIssueLedger([makeIssue({closedAt: ''})], {}, null);

		expect(result.rows[0]).toEqual(expect.objectContaining({closedAt: '', closureDuration: ''}));
	});

	it('renders every 耗时 column as 天数 with two decimals, unit 天 (用户 2026-12-14 口径)', () => {
		const longWait = buildIssueLedger(
			[makeIssue({
				state: 'closed',
				createdAt: '2026-06-08T07:00:00+08:00',
				closedAt: '2026-09-21T07:26:00+08:00',
			})],
			{},
			previouslyTracked(`${REPO_KEY}#1`),
		);
		const shortWait = buildIssueLedger(
			[makeIssue({
				state: 'closed',
				createdAt: '2026-06-08T07:00:00+08:00',
				closedAt: '2026-06-08T10:30:00+08:00',
			})],
			{},
			previouslyTracked(`${REPO_KEY}#1`),
		);

		// 105 天 26 分钟 → 105.02 天；3 小时 30 分钟 → 0.15 天。
		expect(longWait.rows[0].closureDuration).toBe('105.02 天');
		expect(shortWait.rows[0].closureDuration).toBe('0.15 天');
	});

	it('leaves 闭环时间 blank when the close timestamp predates the creation time', () => {
		const result = buildIssueLedger(
			[makeIssue({
				state: 'closed',
				createdAt: '2026-06-10T09:30:00+08:00',
				closedAt: '2026-06-08T07:00:00+08:00',
			})],
			{},
			previouslyTracked(`${REPO_KEY}#1`),
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({
			closedAt: '2026/6/8 07:00:00',
			closureDuration: '',
		}));
	});
});

describe('buildIssueLedger reply-timeline columns', () => {
	it('renders 首次响应人 with its directory name', () => {
		const result = buildIssueLedger(
			[makeIssue({
				firstResponderUsername: 'member_b',
				firstResponderName: 'GitCode Name B',
				timelineCheckedAt: SCANNED_AT,
			})],
			{internalMemberDirectory: {member_b: '成员乙'}},
			null,
		);

		expect(result.rows[0].firstResponder).toBe('成员乙(member_b)');
	});

	it('falls back to the scanned display name for 首次响应人', () => {
		const result = buildIssueLedger(
			[makeIssue({
				firstResponderUsername: 'outsider',
				firstResponderName: '外部同学',
				timelineCheckedAt: SCANNED_AT,
			})],
			{internalMemberDirectory: {}},
			null,
		);

		expect(result.rows[0].firstResponder).toBe('外部同学(outsider)');
	});

	it('leaves 首次响应人 blank when the timeline was never scanned or nobody replied', () => {
		const result = buildIssueLedger(
			[
				makeIssue({
					iid: 1,
					firstResponderUsername: 'member_b',
					timelineCheckedAt: '',
					webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/1',
				}),
				makeIssue({
					iid: 2,
					firstResponderUsername: '',
					timelineCheckedAt: SCANNED_AT,
					webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/2',
				}),
			],
			{internalMemberDirectory: {}},
			null,
		);

		expect(result.rows.map((row) => row.firstResponder)).toEqual(['', '']);
	});

	it('renders CPF 首次回复时间 and 伙伴再次回复时间 in China Standard Time', () => {
		const result = buildIssueLedger(
			[makeIssue({
				createdAt: '2026-10-01T09:00:00+08:00',
				cpfFirstReplyAt: '2026-10-02T08:00:00+08:00',
				partnerNextReplyAt: '2026-10-03T10:30:00+08:00',
				timelineCheckedAt: SCANNED_AT,
			})],
			{},
			null,
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({
			cpfFirstReplyAt: '2026/10/2 08:00:00',
			partnerNextReplyAt: '2026/10/3 10:30:00',
		}));
	});

	it('leaves both reply timestamps blank until the timeline has been scanned', () => {
		const result = buildIssueLedger(
			[makeIssue({
				cpfFirstReplyAt: '2026-10-02T08:00:00+08:00',
				partnerNextReplyAt: '2026-10-03T10:30:00+08:00',
				timelineCheckedAt: '',
			})],
			{},
			null,
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({
			cpfFirstReplyAt: '',
			partnerNextReplyAt: '',
		}));
	});

	it('rejects unparseable or pre-creation reply timestamps', () => {
		const result = buildIssueLedger(
			[
				makeIssue({
					iid: 1,
					createdAt: '2026-10-01T09:00:00+08:00',
					cpfFirstReplyAt: 'not-a-date',
					partnerNextReplyAt: '2026-10-03T10:30:00+08:00',
					timelineCheckedAt: SCANNED_AT,
					webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/1',
				}),
				makeIssue({
					iid: 2,
					createdAt: '2026-10-01T09:00:00+08:00',
					cpfFirstReplyAt: '2026-09-30T23:00:00+08:00',
					partnerNextReplyAt: '2026-10-03T10:30:00+08:00',
					timelineCheckedAt: SCANNED_AT,
					webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/2',
				}),
			],
			{},
			null,
		);

		expect(result.rows.map((row) => [row.cpfFirstReplyAt, row.partnerNextReplyAt])).toEqual([
			['', '2026/10/3 10:30:00'],
			['', '2026/10/3 10:30:00'],
		]);
	});

	it('fills 首次响应时间 with the creation-to-first-human-reply duration', () => {
		const result = buildIssueLedger(
			[makeIssue({
				createdAt: '2026-10-01T09:00:00+08:00',
				firstResponseAt: '2026-10-02T08:00:00+08:00',
				firstResponseCheckedAt: SCANNED_AT,
				timelineCheckedAt: SCANNED_AT,
			})],
			{},
			null,
		);

		expect(result.rows[0].firstResponseDuration).toBe('0.96 天');
	});

	it('leaves 首次响应时间 blank when the Issue was never scanned or has no human reply', () => {
		const unscanned = buildIssueLedger(
			[makeIssue({createdAt: '2026-10-01T09:00:00+08:00', firstResponseAt: '2026-10-02T08:00:00+08:00'})],
			{},
			null,
		);
		const noReply = buildIssueLedger(
			[makeIssue({createdAt: '2026-10-01T09:00:00+08:00', firstResponseAt: '', timelineCheckedAt: SCANNED_AT})],
			{},
			null,
		);

		expect(unscanned.rows[0].firstResponseDuration).toBe('');
		expect(noReply.rows[0].firstResponseDuration).toBe('');
	});
});

describe('buildIssueLedger 伙伴最后停留时长', () => {
	// 新口径（用户 2026-12-14）：关闭时间 − 成员最后一次回复时间，且伙伴在那之后没有再回复。
	it('fills it with 关闭时间 − 成员最后一次回复 for a closed Issue the partner never answered', () => {
		const result = buildIssueLedger(
			[makeIssue({
				state: 'closed',
				createdAt: '2026-10-01T09:00:00+08:00',
				closedAt: '2026-10-05T09:00:00+08:00',
				lastMemberReplyAt: '2026-10-03T09:00:00+08:00',
				lastPartnerReplyAt: '2026-10-01T10:00:00+08:00',
				timelineCheckedAt: SCANNED_AT,
			})],
			{},
			null,
		);

		expect(result.rows[0].partnerLastStayDuration).toBe('2.00 天');
	});

	it('counts a member reply that has no partner reply at all in the whole timeline', () => {
		const result = buildIssueLedger(
			[makeIssue({
				state: 'closed',
				createdAt: '2026-10-01T09:00:00+08:00',
				closedAt: '2026-10-04T13:20:00+08:00',
				lastMemberReplyAt: '2026-10-03T09:00:00+08:00',
				lastPartnerReplyAt: '',
				timelineCheckedAt: SCANNED_AT,
			})],
			{},
			null,
		);

		expect(result.rows[0].partnerLastStayDuration).toBe('1.18 天');
	});

	it('leaves it blank when the partner replied again after the member last replied', () => {
		const result = buildIssueLedger(
			[makeIssue({
				state: 'closed',
				createdAt: '2026-10-01T09:00:00+08:00',
				closedAt: '2026-10-05T09:00:00+08:00',
				lastMemberReplyAt: '2026-10-03T09:00:00+08:00',
				lastPartnerReplyAt: '2026-10-03T15:00:00+08:00',
				timelineCheckedAt: SCANNED_AT,
			})],
			{},
			null,
		);

		expect(result.rows[0].partnerLastStayDuration).toBe('');
	});

	it('leaves it blank when no member ever replied', () => {
		const result = buildIssueLedger(
			[makeIssue({
				state: 'closed',
				createdAt: '2026-10-01T09:00:00+08:00',
				closedAt: '2026-10-05T09:00:00+08:00',
				lastMemberReplyAt: '',
				lastPartnerReplyAt: '2026-10-03T09:00:00+08:00',
				timelineCheckedAt: SCANNED_AT,
			})],
			{},
			null,
		);

		expect(result.rows[0].partnerLastStayDuration).toBe('');
	});

	it('leaves it blank for an open Issue, an unscanned one, or a close that is not after the member reply', () => {
		const open = buildIssueLedger(
			[makeIssue({state: 'open', closedAt: '', lastMemberReplyAt: '2026-10-03T09:00:00+08:00', timelineCheckedAt: SCANNED_AT})],
			{},
			null,
		);
		const unscanned = buildIssueLedger(
			[makeIssue({state: 'closed', closedAt: '2026-10-05T09:00:00+08:00', lastMemberReplyAt: '2026-10-03T09:00:00+08:00'})],
			{},
			null,
		);
		const memberAfterClose = buildIssueLedger(
			[makeIssue({state: 'closed', closedAt: '2026-10-05T09:00:00+08:00', lastMemberReplyAt: '2026-10-06T09:00:00+08:00', timelineCheckedAt: SCANNED_AT})],
			{},
			null,
		);

		expect(open.rows[0].partnerLastStayDuration).toBe('');
		expect(unscanned.rows[0].partnerLastStayDuration).toBe('');
		expect(memberAfterClose.rows[0].partnerLastStayDuration).toBe('');
	});
});

describe('buildIssueLedger 伙伴停留时间', () => {
	it('accumulates the recorded round trips', () => {
		const result = buildIssueLedger(
			[makeIssue({partnerStayMs: 26 * HOUR_MS, timelineCheckedAt: SCANNED_AT})],
			{},
			null,
		);

		expect(result.rows[0].partnerStayDuration).toBe('1.08 天');
	});

	it('adds 关闭时间 − 上一次伙伴回复时间 for a closed Issue', () => {
		const result = buildIssueLedger(
			[makeIssue({
				state: 'closed',
				partnerStayMs: 26 * HOUR_MS,
				lastPartnerReplyAt: '2026-10-05T09:00:00+08:00',
				closedAt: '2026-10-05T12:00:00+08:00',
				timelineCheckedAt: SCANNED_AT,
			})],
			{},
			previouslyTracked(`${REPO_KEY}#1`),
		);

		expect(result.rows[0].partnerStayDuration).toBe('1.21 天');
	});

	it('does not add a closing segment while the Issue is still open', () => {
		const result = buildIssueLedger(
			[makeIssue({
				state: 'open',
				partnerStayMs: 26 * HOUR_MS,
				lastPartnerReplyAt: '2026-10-05T09:00:00+08:00',
				closedAt: '2026-10-05T12:00:00+08:00',
				timelineCheckedAt: SCANNED_AT,
			})],
			{},
			previouslyTracked(`${REPO_KEY}#1`),
		);

		expect(result.rows[0].partnerStayDuration).toBe('1.08 天');
	});

	it('ignores a closing segment that would go backwards', () => {
		const result = buildIssueLedger(
			[makeIssue({
				state: 'closed',
				partnerStayMs: 0,
				lastPartnerReplyAt: '2026-10-05T12:00:00+08:00',
				closedAt: '2026-10-05T09:00:00+08:00',
				timelineCheckedAt: SCANNED_AT,
			})],
			{},
			previouslyTracked(`${REPO_KEY}#1`),
		);

		expect(result.rows[0].partnerStayDuration).toBe('');
	});

	it('leaves the cell blank when the timeline was never scanned', () => {
		const result = buildIssueLedger(
			[makeIssue({partnerStayMs: 26 * HOUR_MS, timelineCheckedAt: ''})],
			{},
			null,
		);

		expect(result.rows[0].partnerStayDuration).toBe('');
	});

	it('leaves the cell blank when the accumulated stay is zero', () => {
		const result = buildIssueLedger(
			[makeIssue({partnerStayMs: 0, timelineCheckedAt: SCANNED_AT})],
			{},
			null,
		);

		expect(result.rows[0].partnerStayDuration).toBe('');
	});
});

describe('buildIssueLedger 是否关联 pr', () => {
	it('says 是 and carries the pull URLs when the linkage was scanned and found', () => {
		const pullUrls = [
			'https://gitcode.com/CPF-KMP-CMP/repo-a/pull/12',
			'https://gitcode.com/CPF-KMP-CMP/repo-a/pull/13',
		];
		const result = buildIssueLedger(
			[makeIssue({relatedPulls: pullUrls, pullLinksCheckedAt: '2026-11-04T16:00:00.000Z'})],
			{},
			null,
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({
			hasRelatedPull: '是',
			pullUrls,
		}));
	});

	it('says 否 only when the linkage has actually been scanned', () => {
		const result = buildIssueLedger(
			[makeIssue({relatedPulls: [], pullLinksCheckedAt: '2026-11-04T16:00:00.000Z'})],
			{},
			null,
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({hasRelatedPull: '否', pullUrls: []}));
	});

	it('leaves 是否关联 pr blank when the repository was never scanned', () => {
		const result = buildIssueLedger(
			[makeIssue({relatedPulls: [], pullLinksCheckedAt: ''})],
			{},
			null,
		);

		expect(result.rows[0].hasRelatedPull).toBe('');
	});

	it('leaves 是否关联 pr blank for an unscanned note even if pull URLs are recorded', () => {
		const result = buildIssueLedger(
			[makeIssue({relatedPulls: ['https://gitcode.com/CPF-KMP-CMP/repo-a/pull/12'], pullLinksCheckedAt: ''})],
			{},
			null,
		);

		expect(result.rows[0]).toEqual(expect.objectContaining({
			hasRelatedPull: '',
			pullUrls: ['https://gitcode.com/CPF-KMP-CMP/repo-a/pull/12'],
		}));
	});
});

describe('buildIssueLedger remaining columns', () => {
	it('joins labels with 、', () => {
		const result = buildIssueLedger(
			[makeIssue({labels: ['bug', '门禁测试', 'P1']})],
			{},
			null,
		);

		expect(result.rows[0].labels).toBe('bug、门禁测试、P1');
	});

	it('prints 评论数 as a string and keeps a real 0', () => {
		const result = buildIssueLedger(
			[
				makeIssue({iid: 1, commentCount: 0, webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/1'}),
				makeIssue({iid: 2, commentCount: 7, webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/2'}),
			],
			{},
			null,
		);

		expect(result.rows.map((row) => row.commentCount)).toEqual(['0', '7']);
	});

	it('leaves 评论数 blank when the note predates the field or holds garbage', () => {
		const missing = {...BASE_ISSUE} as Partial<NormalizedIssueNote>;
		delete missing.commentCount;
		const garbage = {...BASE_ISSUE, commentCount: 'many'} as unknown as NormalizedIssueNote;

		const result = buildIssueLedger(
			[
				missing as NormalizedIssueNote,
				{...garbage, iid: 2, webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/2'},
			],
			{},
			null,
		);

		expect(result.rows.map((row) => row.commentCount)).toEqual(['', '']);
	});

	it('derives 仓库 from the last projectPath segment and falls back to sourceRepo', () => {
		const result = buildIssueLedger(
			[
				makeIssue({iid: 1, projectPath: 'CPF-KMP-CMP/kotlin', sourceRepo: 'kotlin', webUrl: 'https://gitcode.com/CPF-KMP-CMP/kotlin/issues/1'}),
				makeIssue({iid: 2, projectPath: '', sourceRepo: 'docs', webUrl: 'https://gitcode.com/CPF-KMP-CMP/docs/issues/2'}),
			],
			{},
			null,
		);

		expect(result.rows.map((row) => [row.repository, row.issueNumber])).toEqual([['kotlin', 1], ['docs', 2]]);
	});

	it('keeps the issue identity, title, url, state and series columns intact', () => {
		const result = buildIssueLedger([makeIssue({iid: 42, title: '标题'})], {}, null);

		expect(result.rows[0]).toEqual(expect.objectContaining({
			serial: 1,
			issueKey: `${REPO_KEY}#42`,
			issueNumber: 42,
			title: '标题',
			url: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/1',
			state: 'open',
		}));
	});

	it('no longer produces any of the removed columns', () => {
		const result = buildIssueLedger([makeIssue()], {}, null);

		for (const dropped of ['responsible', 'username', 'name', 'department', 'overdue', 'isOverdue', 'robotResponseAt', 'firstResponseAt', 'lastResponseAt']) {
			expect(result.rows[0]).not.toHaveProperty(dropped);
		}
	});

	it('ignores the legacy overdueDays and referenceTime settings', () => {
		const result = buildIssueLedger(
			[makeIssue({createdAt: '2026-08-01T09:00:00+08:00', lastResponseAt: ''})],
			{referenceTime: '2026-11-04T17:00:00+08:00', overdueDays: 3},
			null,
		);

		expect(result.rows[0]).not.toHaveProperty('overdue');
		expect(result.rows[0].createdAt).toBe('2026/8/1 09:00:00');
	});
});

describe('buildIssueLedger legacy notes', () => {
	it('tolerates a note written before the 23-column fields existed', () => {
		const legacy = {...BASE_ISSUE} as Partial<NormalizedIssueNote>;
		for (const field of [
			'closedAt', 'commentCount', 'severity', 'firstResponderUsername', 'firstResponderName',
			'cpfFirstReplyAt', 'partnerNextReplyAt', 'lastPartnerReplyAt', 'partnerStayMs',
			'timelineCheckedAt', 'relatedPulls', 'pullLinksCheckedAt',
		] as Array<keyof NormalizedIssueNote>) {
			delete legacy[field];
		}

		const build = () => buildIssueLedger([legacy as NormalizedIssueNote], {}, null);

		expect(build).not.toThrow();
		expect(build().rows[0]).toEqual(expect.objectContaining({
			severity: '',
			firstResponder: '',
			cpfFirstReplyAt: '',
			partnerNextReplyAt: '',
			partnerStayDuration: '',
			hasRelatedPull: '',
			pullUrls: [],
			labels: '',
			commentCount: '',
			closedAt: '',
			closureDuration: '',
		}));
	});
});
