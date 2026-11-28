import { describe, expect, it } from 'vitest';
import { csvField, toCsv } from '#lib/core/export/csv.js';

describe('CSV (AG-036)', () => {
	it('quotes fields with commas, quotes, and line breaks', () => {
		expect(csvField('plain')).toBe('plain');
		expect(csvField('a,b')).toBe('"a,b"');
		expect(csvField('say "hi"')).toBe('"say ""hi"""');
		expect(csvField('two\nlines')).toBe('"two\nlines"');
		expect(csvField('cr\r')).toBe('"cr\r"');
	});

	it('neutralizes text that a spreadsheet would run as a formula', () => {
		expect(csvField('=1+1')).toBe("'=1+1");
		expect(csvField('+SUM(A1)')).toBe("'+SUM(A1)");
		expect(csvField('-2')).toBe("'-2");
		expect(csvField('@cmd')).toBe("'@cmd");
		expect(csvField('\t=x')).toBe("'\t=x");
		// Quoting still applies after the prefix.
		expect(csvField('=HYPERLINK("http://x","y")')).toBe('"\'=HYPERLINK(""http://x"",""y"")"');
	});

	it('writes numbers, booleans, and nulls as values', () => {
		expect(csvField(-2)).toBe('-2');
		expect(csvField(0)).toBe('0');
		expect(csvField(1.5)).toBe('1.5');
		expect(csvField(true)).toBe('true');
		expect(csvField(false)).toBe('false');
		expect(csvField(null)).toBe('');
		expect(() => csvField(Number.NaN)).toThrow(RangeError);
	});

	it('keeps Unicode and ends rows with CRLF', () => {
		expect(
			toCsv(
				['a', 'b'],
				[
					['Si♭ — ünïcødé', 1],
					[null, '日本']
				]
			)
		).toBe('a,b\r\nSi♭ — ünïcødé,1\r\n,日本\r\n');
		expect(() => toCsv(['a', 'b'], [['only one']])).toThrow(RangeError);
	});
});
