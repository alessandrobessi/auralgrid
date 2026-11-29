/**
 * Exercise contracts (roadmap §4.1). Runtime validation of the wire format lives in
 * `#lib/contracts`; these are the domain types shared by client and server.
 *
 * Pure module: no Svelte, audio, database, or browser imports.
 */

import type { Rng } from '../random.js';
import type { AudioPattern, InstrumentId } from '../music/patterns.js';

export const CATEGORIES = ['interval', 'scale', 'chord', 'progression'] as const;
export type Category = (typeof CATEGORIES)[number];
export type TrainingMode = 'practice' | 'assessment' | 'adaptive';
export type StructureId = string;

export type IntervalPlaybackSetting = 'ascending' | 'descending' | 'harmonic' | 'mixed';
export type ScalePlaybackSetting = 'ascending' | 'descending' | 'both' | 'mixed';
export type ChordPlaybackSetting = 'harmonic' | 'arpeggio-up' | 'arpeggio-down' | 'mixed';
export type ProgressionPlaybackSetting = 'block';

export const QUESTION_COUNT_CHOICES = [10, 20, 50, null] as const;
export type QuestionCount = (typeof QUESTION_COUNT_CHOICES)[number];

export interface CommonConfig {
	exerciseId: string;
	answerPool: StructureId[];
	rootMinMidi: number;
	rootMaxMidi: number;
	rootMode: 'fixed' | 'random';
	fixedRootMidi?: number;
	instrument: InstrumentId;
	tempoBpm: number;
	/**
	 * Required scored answers; `null` = unlimited (practice only). Practice sessions use
	 * `QUESTION_COUNT_CHOICES`; an assessment uses its blueprint size.
	 */
	questionCount: number | null;
	mode: TrainingMode;
	/** Preset the configuration was derived from, if any (for history and comparisons). */
	presetId?: string;
	/**
	 * Versions of the adaptive scheduler and skill model, recorded by the server when an adaptive
	 * session starts (never accepted from a client).
	 */
	adaptive?: AdaptiveSettings;
}

export interface AdaptiveSettings {
	schedulerVersion: string;
	modelVersion: string;
	explorationRate: number;
	windowDays: number;
}

export type IntervalConfig = CommonConfig & {
	category: 'interval';
	playback: IntervalPlaybackSetting;
};
export type ScaleConfig = CommonConfig & { category: 'scale'; playback: ScalePlaybackSetting };
export type ChordConfig = CommonConfig & { category: 'chord'; playback: ChordPlaybackSetting };
export type ProgressionConfig = CommonConfig & {
	category: 'progression';
	playback: ProgressionPlaybackSetting;
};
export type ExerciseConfig = IntervalConfig | ScaleConfig | ChordConfig | ProgressionConfig;

export interface AnswerOption {
	id: StructureId;
	label: string;
}

/** What a generator produces; the server adds identifiers and persists it. */
export interface GeneratedQuestion {
	prompt: string;
	category: Category;
	audio: AudioPattern;
	options: AnswerOption[];
	target: StructureId;
	rootMidi: number;
	actualPlayback: string;
	generatorVersion: string;
	catalogVersion: string;
}

export interface GenerationContext {
	/** Target chosen by the scheduler; always a member of the answer pool. */
	target: StructureId;
	rng: Rng;
}

export interface PlaybackOption<P extends string = string> {
	id: P;
	label: string;
	description: string;
}

export interface ExerciseDefinition<C extends ExerciseConfig = ExerciseConfig> {
	id: string;
	category: C['category'];
	name: string;
	description: string;
	/** Generator version; bump when output for the same input changes. */
	version: string;
	prompt: string;
	/** The full answer universe, in display order. */
	structures: readonly AnswerOption[];
	/** Playback settings supported by this version (a subset of the category's settings). */
	playbackModes: readonly PlaybackOption<C['playback']>[];
	defaultPlayback: C['playback'];
	/** Category-specific semantic checks; returns problems (empty = valid). */
	validate(config: C): string[];
	generate(config: C, context: GenerationContext): GeneratedQuestion;
	/** Short explanation shown after an answer. */
	explain(target: StructureId): string;
}
