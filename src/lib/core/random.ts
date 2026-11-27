/**
 * Injectable random sources. Generation code takes an `Rng` so tests can use a fixed seed.
 *
 * Pure module: no Svelte, audio, database, or browser imports.
 */

/** Returns a float in [0, 1). */
export type Rng = () => number;

/** Small, fast, seedable PRNG (mulberry32). Deterministic for a given 32-bit seed. */
export function seededRng(seed: number): Rng {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** Uniform integer in [min, max] (inclusive). */
export function randomInt(rng: Rng, min: number, max: number): number {
	if (!Number.isInteger(min) || !Number.isInteger(max) || min > max) {
		throw new RangeError(`Invalid integer range [${min}, ${max}]`);
	}
	return min + Math.floor(rng() * (max - min + 1));
}

/** Uniformly chosen element of a non-empty array. */
export function pick<T>(rng: Rng, items: readonly T[]): T {
	if (items.length === 0) throw new RangeError('Cannot pick from an empty list');
	return items[randomInt(rng, 0, items.length - 1)];
}
