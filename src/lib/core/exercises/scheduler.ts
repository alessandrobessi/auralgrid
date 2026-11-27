/**
 * Balanced target scheduler for practice sessions (roadmap §4.2).
 *
 * Targets are drawn in shuffled blocks: within each block of `pool.length` questions every target
 * appears once, so finite sessions stay balanced. The state is derived from the targets already
 * issued in the session, so it survives server restarts without extra storage.
 *
 * Pure module: no Svelte, audio, database, or browser imports.
 */

import { pick, type Rng } from '../random.js';
import type { StructureId } from './types.js';

export const SCHEDULER_VERSION = 'balanced-blocks-1';

export function selectBalancedTarget(
	pool: readonly StructureId[],
	issuedTargets: readonly StructureId[],
	rng: Rng
): StructureId {
	if (pool.length === 0) throw new RangeError('Answer pool is empty');
	const blockStart = issuedTargets.length - (issuedTargets.length % pool.length);
	const usedInBlock = new Set(issuedTargets.slice(blockStart));
	let candidates = pool.filter((target) => !usedInBlock.has(target));
	// Avoid an immediate repeat across a block boundary when another candidate exists.
	const previous = issuedTargets.at(-1);
	if (candidates.length > 1 && previous !== undefined) {
		candidates = candidates.filter((target) => target !== previous);
	}
	return pick(rng, candidates);
}
