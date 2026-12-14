import {Vault, TFile, TAbstractFile, TFolder, parseYaml} from "obsidian";
import { compile } from 'handlebars';
import {ObsidianIssue} from "./GitlabLoader/issue-types";
import {GitlabIssuesSettings} from "./SettingsTab/settings-types";
import {buildIssueNoteMarkdown, NormalizedIssueNote} from "./Issues/issue-note";
import {DEFAULT_TEMPLATE, logger} from "./utils/utils";

export default class Filesystem {

	private vault: Vault;

	private settings: GitlabIssuesSettings;

	constructor(vault: Vault, settings: GitlabIssuesSettings) {
		this.vault = vault;
		this.settings = settings;
	}

	public async createOutputDirectory() {
		await this.ensureFolders([this.settings.outputDir]);
	}

	public async ensureFolders(paths: string[]) {
		const uniquePaths = Array.from(new Set(
			paths.flatMap((path) => this.expandFolderPath(path)),
		));

		for (const path of uniquePaths) {
			await this.createFolderIfMissing(path);
		}
	}

	public async upsertTextFile(path: string, content: string) {
		const existingFile = this.vault.getAbstractFileByPath(path);

		if (existingFile instanceof TFile) {
			await this.vault.modify(existingFile, content);
			return;
		}

		try {
			await this.vault.create(path, content);
		} catch (error) {
			const concurrentFile = this.vault.getAbstractFileByPath(path);
			if (concurrentFile instanceof TFile && this.isAlreadyExistsError(error)) {
				await this.vault.modify(concurrentFile, content);
				return;
			}
			throw error;
		}
	}

	public async writeBinary(path: string, data: Uint8Array) {
		const bytes = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
		await this.vault.adapter.writeBinary(path, bytes);
	}

	public async removeFileIfExists(path: string) {
		const existingFile = this.vault.getAbstractFileByPath(path);
		if (existingFile instanceof TFile) {
			await this.vault.delete(existingFile);
		}
	}

	public async writeJson(path: string, value: unknown) {
		const content = JSON.stringify(value, null, 2) ?? 'null';

		await this.upsertTextFile(path, `${content}\n`);
	}

	public async readJson<T>(path: string): Promise<T | null> {
		const existingFile = this.vault.getAbstractFileByPath(path);

		if (!(existingFile instanceof TFile)) {
			return null;
		}

		try {
			return JSON.parse(await this.vault.cachedRead(existingFile)) as T;
		} catch (error) {
			logger(error instanceof Error ? error.message : String(error));
			return null;
		}
	}

	public async writeIssueNotes(
		notes: NormalizedIssueNote[],
		onProgress?: (completed: number, total: number) => void,
	) {
		const failures: Array<{path: string; message: string}> = [];

		for (const [index, note] of notes.entries()) {
			const path = `${this.settings.issuesFolder}/${this.buildIssueNoteFileName(note)}.md`;

			try {
				await this.upsertTextFile(path, buildIssueNoteMarkdown(note));
			} catch (error) {
				failures.push({
					path,
					message: error instanceof Error ? error.message : String(error),
				});
			}

			onProgress?.(index + 1, notes.length);
		}

		return failures;
	}

	public async readIssueNotes(): Promise<NormalizedIssueNote[]> {
		const issueFolder = this.vault.getAbstractFileByPath(this.settings.issuesFolder);

		if (!(issueFolder instanceof TFolder)) {
			return [];
		}

		const noteFiles: TFile[] = [];
		Vault.recurseChildren(issueFolder, (existingFile: TAbstractFile) => {
			if (existingFile instanceof TFile && existingFile.extension === 'md') {
				noteFiles.push(existingFile);
			}
		});

		const noteResults = await Promise.all(noteFiles.map(async (file) => this.readIssueNote(file)));

		return noteResults.filter((note): note is NormalizedIssueNote => note !== null);
	}

	public async listMarkdownFileBasenames(folderPath: string): Promise<string[]> {
		const folder = this.vault.getAbstractFileByPath(folderPath);

		if (!(folder instanceof TFolder)) {
			return [];
		}

		const basenames: string[] = [];
		Vault.recurseChildren(folder, (existingFile: TAbstractFile) => {
			if (existingFile instanceof TFile && existingFile.extension === 'md') {
				basenames.push(existingFile.basename);
			}
		});

		return basenames;
	}

	public async purgeIssueNotes(
		repoNames?: string[],
		onProgress?: (completed: number, total: number) => void,
	) {
		const issueFolder = this.vault.getAbstractFileByPath(this.settings.issuesFolder);

		if (!(issueFolder instanceof TFolder)) {
			return;
		}

		const repoNameSet = repoNames ? new Set(repoNames) : null;
		const filesToDelete: TFile[] = [];
		Vault.recurseChildren(issueFolder, (existingFile: TAbstractFile) => {
			if (existingFile instanceof TFile && existingFile.extension === 'md') {
				filesToDelete.push(existingFile);
			}
		});

		for (const [index, file] of filesToDelete.entries()) {
			if (!repoNameSet) {
				await this.vault.delete(file);
				onProgress?.(index + 1, filesToDelete.length);
				continue;
			}

			const note = await this.readIssueNote(file);
			if (note && repoNameSet.has(note.sourceRepo)) {
				await this.vault.delete(file);
			}
			onProgress?.(index + 1, filesToDelete.length);
		}
	}

	public purgeExistingIssues() {
		const outputDir: TAbstractFile|null = this.vault.getAbstractFileByPath(this.settings.outputDir);

		if (outputDir instanceof TFolder) {
			Vault.recurseChildren(outputDir, (existingFile: TAbstractFile) => {
				if (existingFile instanceof TFile) {
					this.vault.delete(existingFile)
						.catch(error => logger(error.message));
				}
			});
		}
	}

	public processIssues(issues: Array<ObsidianIssue>)
	{
		this.vault.adapter.read(this.settings.templateFile)
			.then((rawTemplate: string) => {
				issues.map(
					(issue: ObsidianIssue) => this.writeFile(issue, compile(rawTemplate))
				);
			})
			.catch((error) => {
				issues.map(
					(issue: ObsidianIssue) => this.writeFile(issue, compile(DEFAULT_TEMPLATE.toString()))
				);
			})
		;
	}

	private writeFile(issue: ObsidianIssue, template: HandlebarsTemplateDelegate)
	{
		this.vault.create(this.buildFileName(issue), template(issue))
			.catch((error) => logger(error.message))
		;
	}

	private buildFileName(issue: ObsidianIssue): string
	{
		return this.settings.outputDir + '/' + issue.filename + '.md';
	}

	private async createFolderIfMissing(path: string) {
		try {
			await this.vault.adapter.mkdir(path);
		} catch (error) {
			if (error.message !== 'Folder already exists.') {
				throw error;
			}
		}
	}

	private isAlreadyExistsError(error: unknown) {
		const message = error instanceof Error ? error.message : String(error);
		return /(?:file|folder) already exists|eexist/i.test(message);
	}

	private expandFolderPath(path: string) {
		const normalizedPath = path.replace(/\/+$/, '');
		const prefix = normalizedPath.startsWith('/') ? '/' : '';
		const pathSegments = normalizedPath.split('/').filter(Boolean);

		return pathSegments.map((_, index) => `${prefix}${pathSegments.slice(0, index + 1).join('/')}`);
	}

	private buildIssueNoteFileName(note: NormalizedIssueNote) {
		const pathSegments = note.projectPath.split('/').filter(Boolean);
		const repoName = pathSegments[pathSegments.length - 1] || note.sourceRepo;
		const orgName = pathSegments.slice(0, -1).join('/');

		return [
			this.encodePathSegment(orgName),
			this.encodePathSegment(repoName),
			String(note.iid),
		].join('__');
	}

	private encodePathSegment(value: string) {
		return value
			.split('/')
			.filter(Boolean)
			.map((segment) => encodeURIComponent(segment))
			.join('%2F');
	}

	private async readIssueNote(file: TFile): Promise<NormalizedIssueNote | null> {
		try {
			const content = await this.vault.read(file);
			const frontmatter = this.extractFrontmatter(content);

			if (!frontmatter) {
				return null;
			}

			return {
				id: Number(frontmatter.id),
				iid: Number(frontmatter.iid),
				title: String(frontmatter.title ?? ''),
				state: String(frontmatter.state ?? ''),
				createdAt: String(frontmatter.createdAt ?? ''),
				updatedAt: String(frontmatter.updatedAt ?? ''),
				closedAt: String(frontmatter.closedAt ?? ''),
				webUrl: String(frontmatter.webUrl ?? ''),
				projectId: Number(frontmatter.projectId),
				projectPath: String(frontmatter.projectPath ?? ''),
				sourceScope: String(frontmatter.sourceScope ?? 'project') as NormalizedIssueNote['sourceScope'],
				sourceRepo: String(frontmatter.sourceRepo ?? ''),
				authorUsername: String(frontmatter.authorUsername ?? ''),
				authorName: String(frontmatter.authorName ?? ''),
				isInternalAuthor: Boolean(frontmatter.isInternalAuthor),
				internalMatchedBy: String(frontmatter.internalMatchedBy ?? 'none') as NormalizedIssueNote['internalMatchedBy'],
				firstResponseAt: String(frontmatter.firstResponseAt ?? ''),
				firstResponseCheckedAt: String(frontmatter.firstResponseCheckedAt ?? ''),
				lastResponseAt: String(frontmatter.lastResponseAt ?? ''),
				lastResponseCheckedAt: String(frontmatter.lastResponseCheckedAt ?? ''),
				// Notes written before the robot-acknowledgement column existed have neither
				// field; tolerate the gap instead of throwing, because one malformed note
				// would fail the whole ledger write and mark the sync degraded.
				firstAutoReplyAt: String(frontmatter.firstAutoReplyAt ?? ''),
				autoReplyCheckedAt: String(frontmatter.autoReplyCheckedAt ?? ''),
				commentCount: toOptionalFiniteNumber(frontmatter.commentCount),
				severity: String(frontmatter.severity ?? ''),
				// Notes written before the AI severity channel existed have no aiSeverity key at
				// all; the empty default keeps them readable instead of failing the ledger write.
				aiSeverity: String(frontmatter.aiSeverity ?? ''),
				// Same tolerance for the AI 分类 channel: a note written before it existed has no
				// aiCategory key, and the empty default keeps the ledger falling back to the rules.
				aiCategory: String(frontmatter.aiCategory ?? ''),
				firstResponderUsername: String(frontmatter.firstResponderUsername ?? ''),
				firstResponderName: String(frontmatter.firstResponderName ?? ''),
				cpfFirstReplyAt: String(frontmatter.cpfFirstReplyAt ?? ''),
				partnerNextReplyAt: String(frontmatter.partnerNextReplyAt ?? ''),
				lastPartnerReplyAt: String(frontmatter.lastPartnerReplyAt ?? ''),
				lastMemberReplyAt: String(frontmatter.lastMemberReplyAt ?? ''),
				partnerStayMs: toFiniteNumber(frontmatter.partnerStayMs),
				timelineCheckedAt: String(frontmatter.timelineCheckedAt ?? ''),
				relatedPulls: toStringArray(frontmatter.relatedPulls),
				pullLinksCheckedAt: String(frontmatter.pullLinksCheckedAt ?? ''),
				labels: toStringArray(frontmatter.labels),
				issueTypeRaw: String(frontmatter.issueTypeRaw ?? ''),
				requestKind: String(frontmatter.requestKind ?? 'unknown') as NormalizedIssueNote['requestKind'],
				requestKindMatchedBy: String(frontmatter.requestKindMatchedBy ?? 'none') as NormalizedIssueNote['requestKindMatchedBy'],
				referencesFull: String(frontmatter.referencesFull ?? ''),
			};
		} catch (error) {
			logger(error instanceof Error ? error.message : String(error));
			return null;
		}
	}

	private extractFrontmatter(content: string) {
		const match = content.match(/^---\n([\s\S]*?)\n---/);

		if (!match) {
			return null;
		}

		return parseYaml(match[1]);
	}
}

function toFiniteNumber(value: unknown) {
	const parsed = Number(value);
	return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Keeps "never recorded" (absent, null, blank) apart from a recorded 0, so a note written
 * before a numeric field existed cannot be read as a measured zero.
 */
function toOptionalFiniteNumber(value: unknown) {
	if (value === undefined || value === null || value === '') {
		return undefined;
	}

	const parsed = Number(value);
	return Number.isFinite(parsed) ? parsed : undefined;
}

function toStringArray(value: unknown) {
	return Array.isArray(value) ? value.map((entry: unknown) => String(entry)) : [];
}
