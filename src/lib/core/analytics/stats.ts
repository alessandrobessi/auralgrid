/**
 * Basic statistical definitions shared by every page and endpoint (roadmap §9.1).
 *
 * Pure module: no Svelte, audio, database, or browser imports.
 */

/** Correct / attempts; `null` when there are no attempts (never 0 % or 100 %). */
export function accuracy(correct: number, attempts: number): number | null {
	if (attempts === 0) return null;
	return correct / attempts;
}

/** Median of the non-null values; `null` when there are none. */
export function median(values: readonly (number | null)[]): number | null {
	const present = values.filter((v): v is number => v !== null).sort((a, b) => a - b);
	if (present.length === 0) return null;
	const middle = Math.floor(present.length / 2);
	return present.length % 2 === 1 ? present[middle] : (present[middle - 1] + present[middle]) / 2;
}

/** Display helper: `78.4%`, or an em dash when the value is null. */
export function formatPercent(value: number | null, digits = 0): string {
	return value === null ? '—' : `${(value * 100).toFixed(digits)}%`;
}
