/**
 * Standardized assessment protocols (roadmap §9.3, AG-033 – AG-035; ADR 0012).
 *
 * A protocol fixes everything that affects difficulty: the answer pool and its order, playback,
 * tempo, instrument, register, and a balanced blueprint of (target, root) items. A protocol is
 * immutable once released: any change needs a new ID (`…-v2`). Each run asks every blueprint
 * item exactly once, in a new random order.
 *
 * Pure module: no Svelte, audio, database, or browser imports.
 */

import { addDays, localDateOf, type LocalDate } from '../time/zoned.js';
import { startOfWeek } from '../analytics/activity.js';
import { orderedOptions } from '../exercises/common.js';
import { getExercise } from '../exercises/registry.js';
import { CHORD_EXERCISE_ID } from '../exercises/chord.js';
import { INTERVAL_EXERCISE_ID } from '../exercises/interval.js';
import { SCALE_EXERCISE_ID } from '../exercises/scale.js';
import type { Category, ExerciseConfig, StructureId } from '../exercises/types.js';
import { DEFAULT_TEMPO_BPM } from '../music/patterns.js';
import { pick, type Rng } from '../random.js';

export interface BlueprintItem {
	target: StructureId;
	rootMidi: number;
}

export interface AssessmentProtocol {
	/** Stable, versioned ID, e.g. `interval-foundation-v1`. */
	id: string;
	version: number;
	category: Category;
	name: string;
	description: string;
	/** The fixed session configuration (mode `assessment`, question count = blueprint size). */
	config: ExerciseConfig;
	/** Every item asked in one run, each exactly once. */
	blueprint: BlueprintItem[];
}

/** Register shared by the first protocols: one octave of roots, C3–B3. */
const ROOT_MIN = 48;
const ROOT_MAX = 59;

interface ProtocolSpec {
	id: string;
	version: number;
	exerciseId: string;
	name: string;
	description: string;
	pool: StructureId[];
	perTarget: number;
	playback: ExerciseConfig['playback'];
}

const SPECS: readonly ProtocolSpec[] = [
	{
		id: 'interval-foundation-v1',
		version: 1,
		exerciseId: INTERVAL_EXERCISE_ID,
		name: 'Interval foundation',
		description: 'Minor and major thirds, perfect fourth, fifth, and octave, played upward.',
		pool: ['m3', 'M3', 'P4', 'P5', 'P8'],
		perTarget: 4,
		playback: 'ascending'
	},
	{
		id: 'scale-foundation-v1',
		version: 1,
		exerciseId: SCALE_EXERCISE_ID,
		name: 'Scale foundation',
		description: 'Major and the three minor scales, played upward.',
		pool: ['major', 'natural-minor', 'harmonic-minor', 'melodic-minor'],
		perTarget: 6,
		playback: 'ascending'
	},
	{
		id: 'chord-foundation-v1',
		version: 1,
		exerciseId: CHORD_EXERCISE_ID,
		name: 'Chord foundation',
		description: 'Four triads and four seventh chords, played together in root position.',
		pool: ['maj', 'min', 'dim', 'aug', 'maj7', 'min7', 'dom7', 'half-dim7'],
		perTarget: 4,
		playback: 'harmonic'
	}
];

/**
 * Balanced blueprint: each target appears `perTarget` times, with its roots spread evenly over
 * the register and shifted per target, so every target is heard low and high and the roots of
 * the whole run cover the register.
 */
export function buildBlueprint(
	pool: readonly StructureId[],
	perTarget: number,
	rootMin: number,
	rootMax: number
): BlueprintItem[] {
	const span = rootMax - rootMin + 1;
	const stride = span / perTarget;
	const items: BlueprintItem[] = [];
	pool.forEach((target, targetIndex) => {
		const shift = Math.floor((targetIndex * stride) / pool.length);
		for (let j = 0; j < perTarget; j++) {
			items.push({ target, rootMidi: rootMin + ((Math.floor(j * stride) + shift) % span) });
		}
	});
	return items;
}

function toProtocol(spec: ProtocolSpec): AssessmentProtocol {
	const exercise = getExercise(spec.exerciseId);
	if (!exercise) throw new RangeError(`Protocol ${spec.id} refers to an unknown exercise`);
	const blueprint = buildBlueprint(spec.pool, spec.perTarget, ROOT_MIN, ROOT_MAX);
	return {
		id: spec.id,
		version: spec.version,
		category: exercise.category,
		name: spec.name,
		description: spec.description,
		config: {
			exerciseId: spec.exerciseId,
			category: exercise.category,
			playback: spec.playback,
			// Catalog order: fixed and identical in every run of the protocol.
			answerPool: orderedOptions(exercise, spec.pool).map((o) => o.id),
			rootMinMidi: ROOT_MIN,
			rootMaxMidi: ROOT_MAX,
			rootMode: 'random',
			instrument: 'synth',
			tempoBpm: DEFAULT_TEMPO_BPM,
			questionCount: blueprint.length,
			mode: 'assessment'
		} as ExerciseConfig,
		blueprint
	};
}

export const ASSESSMENT_PROTOCOLS: readonly AssessmentProtocol[] = SPECS.map(toProtocol);

export function getProtocol(id: string): AssessmentProtocol | undefined {
	return ASSESSMENT_PROTOCOLS.find((protocol) => protocol.id === id);
}

/** Configuration for one blueprint item: the protocol configuration with the item's root. */
export function itemConfig(protocol: AssessmentProtocol, item: BlueprintItem): ExerciseConfig {
	return { ...protocol.config, rootMode: 'fixed', fixedRootMidi: item.rootMidi };
}

/**
 * The blueprint items not asked yet in a run (multiset difference), and a random pick among
 * them. Asked items are identified by target and root, as stored with each question.
 */
export function remainingItems(
	blueprint: readonly BlueprintItem[],
	asked: readonly BlueprintItem[]
): BlueprintItem[] {
	const counts = new Map<string, number>();
	const key = (item: BlueprintItem) => `${item.target}@${item.rootMidi}`;
	for (const item of asked) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
	return blueprint.filter((item) => {
		const left = counts.get(key(item)) ?? 0;
		if (left === 0) return true;
		counts.set(key(item), left - 1);
		return false;
	});
}

export function nextItem(
	blueprint: readonly BlueprintItem[],
	asked: readonly BlueprintItem[],
	rng: Rng
): BlueprintItem | null {
	const remaining = remainingItems(blueprint, asked);
	return remaining.length === 0 ? null : pick(rng, remaining);
}

/** Probability of a correct answer by guessing with a constant answer pool. */
export function chanceLevel(protocol: Pick<AssessmentProtocol, 'config'>): number {
	return 1 / protocol.config.answerPool.length;
}

// ---------------------------------------------------------------------------------------------
// Trend: completed runs and the weekly result
// ---------------------------------------------------------------------------------------------

export interface AssessmentRun {
	sessionId: string;
	protocolId: string;
	endedAt: number;
	attempts: number;
	correct: number;
	medianResponseMs: number | null;
	responseSamples: number;
}

export interface WeeklyResult {
	/** Monday of the local week. */
	week: LocalDate;
	/** The first completed run of the week: the comparable weekly measurement. */
	run: AssessmentRun;
	accuracy: number;
	/** Further completed runs in the same week (shown, never silently preferred). */
	otherRuns: AssessmentRun[];
}

/**
 * Weekly results for one protocol (roadmap §9.3): the first completed run of each local
 * Monday-first week, plus the week's other runs. Callers pass completed runs only; incomplete
 * runs never enter the trend. Throws when runs of several protocols (or versions) are mixed.
 */
export function weeklyResults(runs: readonly AssessmentRun[], timezone: string): WeeklyResult[] {
	const protocols = new Set(runs.map((run) => run.protocolId));
	if (protocols.size > 1) {
		throw new RangeError('Assessment trends never mix protocols or protocol versions');
	}
	const byWeek = new Map<LocalDate, AssessmentRun[]>();
	for (const run of [...runs].sort(
		(a, b) => a.endedAt - b.endedAt || a.sessionId.localeCompare(b.sessionId)
	)) {
		const week = startOfWeek(localDateOf(run.endedAt, timezone));
		let list = byWeek.get(week);
		if (!list) byWeek.set(week, (list = []));
		list.push(run);
	}
	return [...byWeek]
		.sort(([a], [b]) => (a < b ? -1 : 1))
		.map(([week, [first, ...others]]) => ({
			week,
			run: first,
			accuracy: first.correct / first.attempts,
			otherRuns: others
		}));
}

/** Monday of the current local week, and whether a run already counts for it. */
export function currentWeek(now: number, timezone: string): { start: LocalDate; end: LocalDate } {
	const start = startOfWeek(localDateOf(now, timezone));
	return { start, end: addDays(start, 6) };
}
