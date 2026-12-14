import {IssueLabel} from '../../src/GitlabLoader/issue-types';
import {extractLabelNames} from '../../src/Issues/issue-labels';

describe('extractLabelNames', () => {
	it('keeps a string array, trimming whitespace and dropping empty entries', () => {
		expect(extractLabelNames(['P1', ' login ', ''])).toEqual(['P1', 'login']);
	});

	it('reads the name of the label objects GitCode returns', () => {
		const labels: IssueLabel[] = [
			{id: 1, name: 'P1', color: '#d73a4a'},
			{id: 2, name: '登录', color: '#0075ca'},
		];

		expect(extractLabelNames(labels)).toEqual(['P1', '登录']);
	});

	it('falls back to the title of a label object without a name', () => {
		const labels: IssueLabel[] = [{id: 1, title: '缺陷'}, {id: 2, name: 'P2'}];

		expect(extractLabelNames(labels)).toEqual(['缺陷', 'P2']);
	});

	it('drops label objects that carry neither a name nor a title', () => {
		const labels: IssueLabel[] = [{id: 1, color: '#ffffff'}, {name: '   '}, {name: 'P3'}];

		expect(extractLabelNames(labels)).toEqual(['P3']);
	});

	it('never stringifies an object label into [object Object]', () => {
		const labels: IssueLabel[] = [{id: 1, name: 'P1'}, {id: 2, title: '登录'}];

		expect(extractLabelNames(labels)).not.toContain('[object Object]');
	});

	it('returns the keys of a label map', () => {
		expect(extractLabelNames({P1: '#d73a4a', 登录: '#0075ca'})).toEqual(['P1', '登录']);
	});

	it('returns an empty list for a missing label field', () => {
		expect(extractLabelNames(undefined)).toEqual([]);
		expect(extractLabelNames(null)).toEqual([]);
		expect(extractLabelNames([])).toEqual([]);
		expect(extractLabelNames({})).toEqual([]);
	});
});
