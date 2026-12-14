import {buildIssueNoteMarkdown, NormalizedIssueNote} from '../../src/Issues/issue-note';

describe('buildIssueNoteMarkdown', () => {
	it('renders the normalized frontmatter fields required by Dataview', () => {
		const markdown = buildIssueNoteMarkdown({
			id: 123456,
			iid: 78,
			title: '[BUG] 登录按钮点击无响应',
			state: 'closed',
			createdAt: '2026-06-17T09:12:00+08:00',
			updatedAt: '2026-06-18T08:00:00+08:00',
			closedAt: '2026-06-18T08:00:00+08:00',
			webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/78',
			projectId: 1001,
			projectPath: 'CPF-KMP-CMP/repo-a',
			sourceScope: 'project',
			sourceRepo: 'repo-a',
			authorUsername: 'partner_a',
			authorName: '张三',
			isInternalAuthor: false,
			internalMatchedBy: 'none',
			firstResponseAt: '2026-06-17T09:30:00+08:00',
			firstResponseCheckedAt: '2026-06-17T10:00:00+08:00',
			lastResponseAt: '2026-06-17T10:00:00+08:00',
			lastResponseCheckedAt: '2026-06-17T10:00:00+08:00',
			firstAutoReplyAt: '2026-06-17T09:20:00+08:00',
			autoReplyCheckedAt: '2026-06-17T10:00:00+08:00',
			commentCount: 4,
			severity: '严重',
			firstResponderUsername: 'chen_v',
			firstResponderName: '陈伟',
			cpfFirstReplyAt: '2026-06-17T09:30:00+08:00',
			partnerNextReplyAt: '2026-06-17T10:00:00+08:00',
			lastPartnerReplyAt: '2026-06-17T10:00:00+08:00',
			lastMemberReplyAt: '2026-06-17T09:45:00+08:00',
			partnerStayMs: 1800000,
			timelineCheckedAt: '2026-06-17T11:00:00+08:00',
			relatedPulls: [
				'https://gitcode.com/CPF-KMP-CMP/repo-a/pull/46',
				'https://gitcode.com/CPF-KMP-CMP/repo-a/pull/9',
			],
			pullLinksCheckedAt: '2026-06-17T11:05:00+08:00',
			labels: ['P1', 'login'],
			issueTypeRaw: 'issue',
			requestKind: 'bug',
			requestKindMatchedBy: 'title-prefix',
			referencesFull: 'CPF-KMP-CMP/repo-a#78',
		} as NormalizedIssueNote);

		expect(markdown).toContain('id: 123456');
		expect(markdown).toContain('iid: 78');
		expect(markdown).toContain('title: "[BUG] 登录按钮点击无响应"');
		expect(markdown).toContain('state: closed');
		expect(markdown).toContain('createdAt: 2026-06-17T09:12:00+08:00');
		expect(markdown).toContain('updatedAt: 2026-06-18T08:00:00+08:00');
		expect(markdown).toContain('webUrl: "https://gitcode.com/CPF-KMP-CMP/repo-a/issues/78"');
		expect(markdown).toContain('projectId: 1001');
		expect(markdown).toContain('projectPath: "CPF-KMP-CMP/repo-a"');
		expect(markdown).toContain('sourceScope: "project"');
		expect(markdown).toContain('sourceRepo: "repo-a"');
		expect(markdown).toContain('authorUsername: "partner_a"');
		expect(markdown).toContain('authorName: "张三"');
		expect(markdown).toContain('isInternalAuthor: false');
		expect(markdown).toContain('internalMatchedBy: "none"');
		expect(markdown).toContain('firstResponseAt: "2026-06-17T09:30:00+08:00"');
		expect(markdown).toContain('firstResponseCheckedAt: "2026-06-17T10:00:00+08:00"');
		expect(markdown).toContain('lastResponseAt: "2026-06-17T10:00:00+08:00"');
		expect(markdown).toContain('lastResponseCheckedAt: "2026-06-17T10:00:00+08:00"');
		expect(markdown).toContain('firstAutoReplyAt: "2026-06-17T09:20:00+08:00"');
		expect(markdown).toContain('autoReplyCheckedAt: "2026-06-17T10:00:00+08:00"');
		expect(markdown).toContain('labels:\n  - "P1"\n  - "login"');
		expect(markdown).toContain('issueTypeRaw: "issue"');
		expect(markdown).toContain('requestKind: bug');
		expect(markdown).toContain('requestKindMatchedBy: "title-prefix"');
		expect(markdown).toContain('referencesFull: "CPF-KMP-CMP/repo-a#78"');
		expect(markdown).toContain('\n# [BUG] 登录按钮点击无响应\n');
	});

	it('renders the worksheet-2 timeline and pull-link columns', () => {
		const markdown = buildIssueNoteMarkdown({
			id: 123456,
			iid: 78,
			title: '登录按钮点击无响应',
			state: 'closed',
			createdAt: '2026-06-17T09:12:00+08:00',
			updatedAt: '2026-06-18T08:00:00+08:00',
			closedAt: '2026-06-18T08:00:00+08:00',
			webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/78',
			projectId: 1001,
			projectPath: 'CPF-KMP-CMP/repo-a',
			sourceScope: 'project',
			sourceRepo: 'repo-a',
			authorUsername: 'partner_a',
			authorName: '张三',
			isInternalAuthor: false,
			internalMatchedBy: 'none',
			firstResponseAt: '2026-06-17T09:30:00+08:00',
			firstResponseCheckedAt: '2026-06-17T10:00:00+08:00',
			lastResponseAt: '2026-06-17T10:00:00+08:00',
			lastResponseCheckedAt: '2026-06-17T10:00:00+08:00',
			firstAutoReplyAt: '2026-06-17T09:20:00+08:00',
			autoReplyCheckedAt: '2026-06-17T10:00:00+08:00',
			commentCount: 4,
			severity: '严重',
			firstResponderUsername: 'chen_v',
			firstResponderName: '陈伟',
			cpfFirstReplyAt: '2026-06-17T09:30:00+08:00',
			partnerNextReplyAt: '2026-06-17T10:00:00+08:00',
			lastPartnerReplyAt: '2026-06-17T10:00:00+08:00',
			lastMemberReplyAt: '2026-06-17T09:45:00+08:00',
			partnerStayMs: 1800000,
			timelineCheckedAt: '2026-06-17T11:00:00+08:00',
			relatedPulls: [
				'https://gitcode.com/CPF-KMP-CMP/repo-a/pull/46',
				'https://gitcode.com/CPF-KMP-CMP/repo-a/pull/9',
			],
			pullLinksCheckedAt: '2026-06-17T11:05:00+08:00',
			labels: ['P1'],
			issueTypeRaw: 'issue',
			requestKind: 'bug',
			requestKindMatchedBy: 'title-prefix',
			referencesFull: 'CPF-KMP-CMP/repo-a#78',
		} as NormalizedIssueNote);

		expect(markdown).toContain('closedAt: "2026-06-18T08:00:00+08:00"');
		expect(markdown).toContain('commentCount: 4');
		expect(markdown).toContain('severity: "严重"');
		expect(markdown).toContain('firstResponderUsername: "chen_v"');
		expect(markdown).toContain('firstResponderName: "陈伟"');
		expect(markdown).toContain('cpfFirstReplyAt: "2026-06-17T09:30:00+08:00"');
		expect(markdown).toContain('partnerNextReplyAt: "2026-06-17T10:00:00+08:00"');
		expect(markdown).toContain('lastPartnerReplyAt: "2026-06-17T10:00:00+08:00"');
		expect(markdown).toContain('lastMemberReplyAt: "2026-06-17T09:45:00+08:00"');
		expect(markdown).toContain('partnerStayMs: 1800000');
		expect(markdown).toContain('timelineCheckedAt: "2026-06-17T11:00:00+08:00"');
		expect(markdown).toContain('pullLinksCheckedAt: "2026-06-17T11:05:00+08:00"');
		expect(markdown).toContain(
			'relatedPulls:\n'
			+ '  - "https://gitcode.com/CPF-KMP-CMP/repo-a/pull/46"\n'
			+ '  - "https://gitcode.com/CPF-KMP-CMP/repo-a/pull/9"',
		);
	});

	it('renders zero and empty defaults for an Issue whose new columns were never computed', () => {
		const markdown = buildIssueNoteMarkdown({
			id: 123457,
			iid: 79,
			title: '导出功能不可用',
			state: 'opened',
			createdAt: '2026-06-18T09:00:00+08:00',
			updatedAt: '2026-06-18T09:10:00+08:00',
			webUrl: 'https://gitcode.com/CPF-KMP-CMP/repo-a/issues/79',
			projectId: 1001,
			projectPath: 'CPF-KMP-CMP/repo-a',
			sourceScope: 'project',
			sourceRepo: 'repo-a',
			authorUsername: 'partner_b',
			authorName: '李四',
			isInternalAuthor: false,
			internalMatchedBy: 'none',
			firstResponseAt: '',
			firstResponseCheckedAt: '2026-06-18T09:20:00+08:00',
			lastResponseAt: '',
			lastResponseCheckedAt: '2026-06-18T09:20:00+08:00',
			firstAutoReplyAt: '',
			autoReplyCheckedAt: '2026-06-18T09:20:00+08:00',
			labels: [],
			issueTypeRaw: 'issue',
			requestKind: 'bug',
			requestKindMatchedBy: 'none',
			referencesFull: 'CPF-KMP-CMP/repo-a#79',
		} as unknown as NormalizedIssueNote);

		expect(markdown).toContain('closedAt: ""');
		expect(markdown).toContain('commentCount: null');
		expect(markdown).toContain('severity: ""');
		expect(markdown).toContain('firstResponderUsername: ""');
		expect(markdown).toContain('firstResponderName: ""');
		expect(markdown).toContain('cpfFirstReplyAt: ""');
		expect(markdown).toContain('partnerNextReplyAt: ""');
		expect(markdown).toContain('lastPartnerReplyAt: ""');
		expect(markdown).toContain('lastMemberReplyAt: ""');
		expect(markdown).toContain('partnerStayMs: 0');
		expect(markdown).toContain('timelineCheckedAt: ""');
		expect(markdown).toContain('pullLinksCheckedAt: ""');
		expect(markdown).toContain('relatedPulls: []');
		expect(markdown).toContain('labels: []');
	});

	it('falls back to unknown/0 when the numeric columns are not numbers', () => {
		const markdown = buildIssueNoteMarkdown({
			commentCount: Number.NaN,
			partnerStayMs: Number.NaN,
			labels: [],
		} as unknown as NormalizedIssueNote);

		expect(markdown).toContain('commentCount: null');
		expect(markdown).toContain('partnerStayMs: 0');
	});

	it('renders the AI severity channel next to severity, even when the template value is empty', () => {
		const markdown = buildIssueNoteMarkdown({
			severity: '',
			aiSeverity: '一般',
			labels: [],
		} as unknown as NormalizedIssueNote);

		// The AI value rides its own key: the next sync overwrites `severity` from the body, so
		// storing it there would erase it before the ledger ever read it.
		expect(markdown).toContain('severity: ""');
		expect(markdown).toContain('aiSeverity: "一般"');
		expect(markdown).toContain('severity: ""\naiSeverity: "一般"');
	});

	it('renders an empty aiSeverity for notes written before the field existed', () => {
		const markdown = buildIssueNoteMarkdown({
			severity: '严重',
			labels: [],
		} as unknown as NormalizedIssueNote);

		expect(markdown).toContain('aiSeverity: ""');
	});

	it('renders the AI 分类 channel next to aiSeverity, so the rules keep their own field', () => {
		const markdown = buildIssueNoteMarkdown({
			requestKind: 'requirement',
			aiCategory: 'bug',
			labels: [],
		} as unknown as NormalizedIssueNote);

		// The AI 分类 rides its own key: every sync re-derives `requestKind` from the rules, so a
		// judgement stored there would be erased before the ledger ever read it.
		expect(markdown).toContain('requestKind: requirement');
		expect(markdown).toContain('aiCategory: "bug"');
	});

	it('renders an empty aiCategory for notes written before the field existed', () => {
		const markdown = buildIssueNoteMarkdown({
			requestKind: 'bug',
			labels: [],
		} as unknown as NormalizedIssueNote);

		expect(markdown).toContain('aiCategory: ""');
	});
});
