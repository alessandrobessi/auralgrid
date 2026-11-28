/**
 * CSV writing (RFC 4180) with spreadsheet formula-injection protection (roadmap §9.5, AG-036).
 *
 * - Fields containing a comma, quote, CR, or LF are quoted; quotes are doubled.
 * - Text that a spreadsheet could run as a formula (starting with `=`, `+`, `-`, `@`, tab, or CR)
 *   is prefixed with an apostrophe. Numbers and booleans are written as values and never
 *   prefixed, so negative numbers stay numbers.
 * - Rows end with CRLF. Unicode is kept as is; the caller adds a UTF-8 byte-order mark so
 *   spreadsheet applications detect the encoding.
 *
 * Pure module: no Svelte, audio, database, or browser imports.
 */

export type CsvValue = string | number | boolean | null;

const FORMULA_START = /^[=+\-@\t\r]/;

export function csvField(value: CsvValue): string {
	if (value === null) return '';
	if (typeof value === 'boolean') return value ? 'true' : 'false';
	if (typeof value === 'number') {
		if (!Number.isFinite(value)) throw new RangeError(`Cannot write ${value} to CSV`);
		return String(value);
	}
	const text = FORMULA_START.test(value) ? `'${value}` : value;
	return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(header: readonly string[], rows: readonly (readonly CsvValue[])[]): string {
	for (const row of rows) {
		if (row.length !== header.length) {
			throw new RangeError(`CSV row has ${row.length} fields, expected ${header.length}`);
		}
	}
	return [header, ...rows].map((row) => row.map(csvField).join(',')).join('\r\n') + '\r\n';
}

/** UTF-8 byte-order mark, prepended to downloads so spreadsheets read Unicode correctly. */
export const UTF8_BOM = '﻿';
