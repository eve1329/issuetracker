import {ISSUE_SEVERITY_VALUES, parseIssueSeverity} from '../../src/Issues/issue-severity';

const TEMPLATE_BODY = [
	'### 问题描述',
	'登录按钮点击后无任何响应。',
	'',
	'### 复现步骤',
	'1. 打开登录页',
	'2. 点击登录',
	'',
	'### 严重程度',
	'严重',
	'',
	'### 期望结果',
	'正常跳转首页',
].join('\n');

describe('parseIssueSeverity', () => {
	it('exposes exactly the four ledger values', () => {
		expect(ISSUE_SEVERITY_VALUES).toEqual(['致命', '严重', '一般', '提示']);
	});

	it('reads the value the repo template writes under 严重程度', () => {
		expect(parseIssueSeverity(TEMPLATE_BODY)).toBe('严重');
	});

	it.each(ISSUE_SEVERITY_VALUES)('accepts %s as a legal value', (value) => {
		expect(parseIssueSeverity(`### 严重程度\n\n${value}\n`)).toBe(value);
	});

	it('reads the first non-empty line after the heading and skips blank lines', () => {
		expect(parseIssueSeverity('### 严重程度\n\n\n   提示   \n\n补充说明\n')).toBe('提示');
	});

	it('accepts every heading level and an indented heading', () => {
		expect(parseIssueSeverity('#### 严重程度\n致命\n')).toBe('致命');
		expect(parseIssueSeverity('## 严重程度\n一般\n')).toBe('一般');
		expect(parseIssueSeverity('   ### 严重程度\n提示\n')).toBe('提示');
		expect(parseIssueSeverity('### 严重程度:\n严重\n')).toBe('严重');
	});

	it.each([
		['严重。', '严重'],
		['严重.', '严重'],
		['严重；', '严重'],
		['严重;', '严重'],
		['严重；;', '严重'],
		['致命...', '致命'],
		// Trailing whitespace and punctuation are dropped together.
		['一般 ；', '一般'],
	])('normalizes the trailing punctuation of %s', (raw, expected) => {
		expect(parseIssueSeverity(`### 严重程度\n${raw}\n`)).toBe(expected);
	});

	it('returns an empty string for a value outside the four legal ones', () => {
		expect(parseIssueSeverity('### 严重程度\n高\n')).toBe('');
		expect(parseIssueSeverity('### 严重程度\n一般问题\n')).toBe('');
		expect(parseIssueSeverity('### 严重程度\n待确认\n')).toBe('');
	});

	it('returns an empty string when the section is followed by another heading', () => {
		expect(parseIssueSeverity('### 严重程度\n### 期望结果\n正常跳转\n')).toBe('');
	});

	it('returns an empty string when the section has no content at all', () => {
		expect(parseIssueSeverity('### 严重程度')).toBe('');
		expect(parseIssueSeverity('### 严重程度\n\n')).toBe('');
	});

	describe('inline 严重程度：X form', () => {
		it('parses both the fullwidth and the ascii colon', () => {
			expect(parseIssueSeverity('严重程度：一般')).toBe('一般');
			expect(parseIssueSeverity('严重程度: 一般')).toBe('一般');
			expect(parseIssueSeverity('严重程度:致命')).toBe('致命');
		});

		it('parses an inline value inside a longer body', () => {
			expect(parseIssueSeverity('问题描述：登录失败\n严重程度：提示\n影响范围：登录页')).toBe('提示');
		});

		it('normalizes trailing punctuation on the inline form too', () => {
			expect(parseIssueSeverity('严重程度：严重。')).toBe('严重');
		});

		it('returns an empty string rather than guessing when the line carries extra prose', () => {
			expect(parseIssueSeverity('严重程度：一般（不影响功能）')).toBe('');
			expect(parseIssueSeverity('严重程度：高')).toBe('');
		});
	});

	it('lets the 严重程度 section win over an inline mention', () => {
		// The section is scanned first and its first line decides, so the inline value below it is
		// never reached, and an illegal section value is not repaired by the inline fallback.
		expect(parseIssueSeverity('### 严重程度\n高\n\n严重程度：一般')).toBe('');
		expect(parseIssueSeverity('### 严重程度\n提示\n\n严重程度：致命')).toBe('提示');
	});

	it('returns an empty string when the body has no severity at all', () => {
		expect(parseIssueSeverity('### 问题描述\n按钮无响应。')).toBe('');
		expect(parseIssueSeverity('')).toBe('');
		expect(parseIssueSeverity('   ')).toBe('');
		expect(parseIssueSeverity(null)).toBe('');
		expect(parseIssueSeverity(undefined)).toBe('');
	});
});
