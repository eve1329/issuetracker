import {InternalMatchSource} from "../Members/member-types";
import {GitlabIssuesLevel, RequestKind} from "../SettingsTab/settings-types";

export interface NormalizedIssueNote {
	id: number;
	iid: number;
	title: string;
	state: string;
	createdAt: string;
	updatedAt: string;
	webUrl: string;
	projectId: number;
	projectPath: string;
	sourceScope: GitlabIssuesLevel;
	sourceRepo: string;
	authorUsername: string;
	authorName: string;
	isInternalAuthor: boolean;
	internalMatchedBy: InternalMatchSource;
	firstResponseAt: string;
	firstResponseCheckedAt: string;
	lastResponseAt: string;
	lastResponseCheckedAt: string;
	/** Earliest robot acknowledgement ("已收到…"), kept apart from the human first response. */
	firstAutoReplyAt: string;
	autoReplyCheckedAt: string;
	/**
	 * The fields below were added with the 23-column ledger (2026-12-11). They are optional so
	 * notes written before that release — and the many test fixtures that model them — keep
	 * type-checking; every producer (sync, note reader) fills them, and every consumer reads
	 * them with a `?? ''` / `?? 0` / `?? []` default.
	 */
	/** GitCode's close timestamp (finished_at); empty while the Issue is open. */
	closedAt?: string;
	/** Comment count reported by the Issue API. */
	commentCount?: number;
	/** 致命 / 严重 / 一般 / 提示 parsed from the Issue body's 严重程度 section; '' when absent. */
	severity?: string;
	/**
	 * 致命 / 严重 / 一般 / 提示 judged by AI for Issues filed without the 严重程度 template
	 * section (用户 2026-12-14: 直接补进原列); '' when no AI value exists. Kept apart from
	 * `severity` because every sync overwrites `severity` with the freshly parsed body value,
	 * so an AI value stored there would be erased on the next scan.
	 */
	aiSeverity?: string;
	/**
	 * 咨询 / 需求 / bug judged by AI for the 分类 column (用户 2026-12-14: 这一行也要用 AI 分类);
	 * '' when no AI value exists. Kept apart from `requestKind` because the rule classifier
	 * re-derives that field on every sync and would erase an AI judgement stored there.
	 */
	aiCategory?: string;
	/** First human responder (never the asker, never the bot). */
	firstResponderUsername?: string;
	firstResponderName?: string;
	/** First reply by an internal member who is not the asker. */
	cpfFirstReplyAt?: string;
	/** First partner-side reply after cpfFirstReplyAt. */
	partnerNextReplyAt?: string;
	/** Latest partner-side reply; the ledger adds 关闭时间 − this for a closed Issue. */
	lastPartnerReplyAt?: string;
	/**
	 * Latest reply by an internal member who is not the asker (用户 2026-12-14 口径). The ledger's
	 * 伙伴最后停留时长 counts 关闭时间 − this, and only when the partner never wrote again after it.
	 */
	lastMemberReplyAt?: string;
	/** Accumulated member→partner round trips in milliseconds. */
	partnerStayMs?: number;
	/** When the comment timeline behind the fields above was last scanned. */
	timelineCheckedAt?: string;
	/** Pull request URLs linked to this Issue; empty when none are linked. */
	relatedPulls?: string[];
	/** When the repository's pull-request linkage was last scanned; '' means "not checked yet". */
	pullLinksCheckedAt?: string;
	labels: string[];
	issueTypeRaw: string;
	requestKind: RequestKind;
	requestKindMatchedBy: 'title-prefix' | 'title-keyword' | 'label' | 'none';
	referencesFull: string;
}

export function buildIssueNoteMarkdown(issue: NormalizedIssueNote): string {
	return [
		'---',
		`id: ${issue.id}`,
		`iid: ${issue.iid}`,
		`title: ${quoteYamlString(issue.title)}`,
		`state: ${issue.state}`,
		`createdAt: ${issue.createdAt}`,
		`updatedAt: ${issue.updatedAt}`,
		`closedAt: ${quoteYamlString(issue.closedAt ?? '')}`,
		`webUrl: ${quoteYamlString(issue.webUrl)}`,
		`projectId: ${issue.projectId}`,
		`projectPath: ${quoteYamlString(issue.projectPath)}`,
		`sourceScope: ${quoteYamlString(issue.sourceScope)}`,
		`sourceRepo: ${quoteYamlString(issue.sourceRepo)}`,
		`authorUsername: ${quoteYamlString(issue.authorUsername)}`,
		`authorName: ${quoteYamlString(issue.authorName)}`,
		`isInternalAuthor: ${issue.isInternalAuthor}`,
		`internalMatchedBy: ${quoteYamlString(issue.internalMatchedBy)}`,
		`firstResponseAt: ${quoteYamlString(issue.firstResponseAt)}`,
		`firstResponseCheckedAt: ${quoteYamlString(issue.firstResponseCheckedAt)}`,
		`lastResponseAt: ${quoteYamlString(issue.lastResponseAt)}`,
		`lastResponseCheckedAt: ${quoteYamlString(issue.lastResponseCheckedAt)}`,
		`firstAutoReplyAt: ${quoteYamlString(issue.firstAutoReplyAt)}`,
		`autoReplyCheckedAt: ${quoteYamlString(issue.autoReplyCheckedAt)}`,
		// `null` keeps "unknown" distinguishable from a real 0, so the ledger can leave the cell
		// blank instead of asserting that an Issue has no comments.
		`commentCount: ${Number.isFinite(issue.commentCount) ? issue.commentCount : 'null'}`,
		`severity: ${quoteYamlString(issue.severity ?? '')}`,
		`aiSeverity: ${quoteYamlString(issue.aiSeverity ?? '')}`,
		`aiCategory: ${quoteYamlString(issue.aiCategory ?? '')}`,
		`firstResponderUsername: ${quoteYamlString(issue.firstResponderUsername ?? '')}`,
		`firstResponderName: ${quoteYamlString(issue.firstResponderName ?? '')}`,
		`cpfFirstReplyAt: ${quoteYamlString(issue.cpfFirstReplyAt ?? '')}`,
		`partnerNextReplyAt: ${quoteYamlString(issue.partnerNextReplyAt ?? '')}`,
		`lastPartnerReplyAt: ${quoteYamlString(issue.lastPartnerReplyAt ?? '')}`,
		`lastMemberReplyAt: ${quoteYamlString(issue.lastMemberReplyAt ?? '')}`,
		`partnerStayMs: ${Number.isFinite(issue.partnerStayMs) ? issue.partnerStayMs : 0}`,
		`timelineCheckedAt: ${quoteYamlString(issue.timelineCheckedAt ?? '')}`,
		`pullLinksCheckedAt: ${quoteYamlString(issue.pullLinksCheckedAt ?? '')}`,
		renderStringList('relatedPulls', issue.relatedPulls ?? []),
		renderLabels(issue.labels ?? []),
		`issueTypeRaw: ${quoteYamlString(issue.issueTypeRaw)}`,
		`requestKind: ${issue.requestKind}`,
		`requestKindMatchedBy: ${quoteYamlString(issue.requestKindMatchedBy)}`,
		`referencesFull: ${quoteYamlString(issue.referencesFull)}`,
		'---',
		'',
		`# ${issue.title}`,
		'',
	].join('\n');
}

function quoteYamlString(value: string) {
	return JSON.stringify(value);
}

function renderStringList(key: string, values: string[]) {
	if (values.length === 0) {
		return `${key}: []`;
	}

	return `${key}:\n${values.map((value) => `  - ${quoteYamlString(value)}`).join('\n')}`;
}

function renderLabels(labels: string[]) {
	return renderStringList('labels', labels);
}
