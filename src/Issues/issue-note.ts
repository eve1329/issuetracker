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
		renderLabels(issue.labels),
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

function renderLabels(labels: string[]) {
	if (labels.length === 0) {
		return 'labels: []';
	}

	return `labels:\n${labels.map((label) => `  - ${quoteYamlString(label)}`).join('\n')}`;
}
