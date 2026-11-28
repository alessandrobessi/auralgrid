/**
 * Internal grades (roadmap §10.3, AG-043; ADR 0014).
 *
 * Optional achievement indicators, not music qualifications and never a lock: every exercise can
 * be chosen at any time. Each grade is a versioned list of requirements that reference only
 * implemented presets (as skill contexts) and assessment protocols. Later grades need exercise
 * types that do not exist yet and are listed as unavailable, never as attainable.
 *
 * Pure module: no Svelte, audio, database, or browser imports.
 */

import { getProtocol } from '../assessments/protocols.js';
import { configFromPreset, getPreset } from '../exercises/presets.js';
import { MASTERY_LABELS, masteryRank, type MasteryState } from './mastery.js';
import { contextKey, contextOf, type SkillContext } from './skills.js';

export type GradeRequirement =
	| {
			kind: 'skills';
			/** Every answer of this preset's skill context must reach `minState`. */
			presetId: string;
			minState: MasteryState;
	  }
	| {
			kind: 'assessment';
			/** The latest weekly result of this protocol must reach `minAccuracy`. */
			protocolId: string;
			minAccuracy: number;
	  };

export interface Grade {
	id: string;
	name: string;
	description: string;
	requirements: GradeRequirement[];
}

export const GRADE_RULES: { version: string; grades: Grade[] } = {
	version: 'grades-1',
	grades: [
		{
			id: 'foundations',
			name: 'Foundations',
			description: 'Common intervals, major and minor, and a first assessment.',
			requirements: [
				{ kind: 'skills', presetId: 'basic-intervals', minState: 'proficient' },
				{ kind: 'skills', presetId: 'major-vs-minor-scales', minState: 'proficient' },
				{ kind: 'skills', presetId: 'major-vs-minor-chords', minState: 'proficient' },
				{ kind: 'assessment', protocolId: 'interval-foundation-v1', minAccuracy: 0.7 }
			]
		},
		{
			id: 'recognition',
			name: 'Recognition',
			description: 'Every simple interval, the minor scale family, all triads, and assessments.',
			requirements: [
				{ kind: 'skills', presetId: 'all-simple-intervals', minState: 'proficient' },
				{ kind: 'skills', presetId: 'minor-scale-family', minState: 'proficient' },
				{ kind: 'skills', presetId: 'triads', minState: 'proficient' },
				{ kind: 'assessment', protocolId: 'scale-foundation-v1', minAccuracy: 0.75 },
				{ kind: 'assessment', protocolId: 'chord-foundation-v1', minAccuracy: 0.7 }
			]
		},
		{
			id: 'fluency',
			name: 'Fluency',
			description: 'Mastered basic intervals, seventh chords, modes, pentatonic and blues scales.',
			requirements: [
				{ kind: 'skills', presetId: 'basic-intervals', minState: 'mastered' },
				{ kind: 'skills', presetId: 'seventh-chords', minState: 'proficient' },
				{ kind: 'skills', presetId: 'modes', minState: 'proficient' },
				{ kind: 'skills', presetId: 'pentatonic-and-blues', minState: 'proficient' },
				{ kind: 'assessment', protocolId: 'interval-foundation-v1', minAccuracy: 0.9 },
				{ kind: 'assessment', protocolId: 'scale-foundation-v1', minAccuracy: 0.85 },
				{ kind: 'assessment', protocolId: 'chord-foundation-v1', minAccuracy: 0.85 }
			]
		}
	]
};

/** Grades that need exercise types not implemented yet: shown as unavailable, never attainable. */
export const UNAVAILABLE_GRADES = ['Harmony', 'Advanced perception', 'Mastery'] as const;

/** The skill context a preset defines (its pool, playback, and instrument). */
export function presetContext(presetId: string): SkillContext {
	const preset = getPreset(presetId);
	if (!preset) throw new RangeError(`Unknown preset ${presetId}`);
	return contextOf(configFromPreset(preset));
}

/** Problems with the grade definitions (empty = every requirement is implemented). */
export function validateGrades(grades: readonly Grade[] = GRADE_RULES.grades): string[] {
	const problems: string[] = [];
	for (const grade of grades) {
		for (const requirement of grade.requirements) {
			if (requirement.kind === 'skills' && !getPreset(requirement.presetId)) {
				problems.push(`${grade.id}: unknown preset ${requirement.presetId}`);
			}
			if (requirement.kind === 'assessment' && !getProtocol(requirement.protocolId)) {
				problems.push(`${grade.id}: unknown protocol ${requirement.protocolId}`);
			}
		}
	}
	return problems;
}

export interface GradeInputs {
	/** Mastery state per target, by context key. Missing targets count as unassessed. */
	states: ReadonlyMap<string, ReadonlyMap<string, MasteryState>>;
	/** Latest weekly result per protocol ID (accuracy), or none. */
	assessments: ReadonlyMap<string, number>;
}

export interface RequirementProgress {
	requirement: GradeRequirement;
	met: boolean;
	/** Targets at the required state (skills) or 0/1 (assessment). */
	done: number;
	total: number;
	/** Plain-language description of the requirement and where the user stands. */
	text: string;
}

export interface GradeProgress {
	grade: Grade;
	achieved: boolean;
	met: number;
	total: number;
	requirements: RequirementProgress[];
}

const percent = (value: number) => `${Math.round(value * 100)}%`;

export function evaluateGrades(
	inputs: GradeInputs,
	presetName: (presetId: string) => string,
	protocolName: (protocolId: string) => string,
	grades: readonly Grade[] = GRADE_RULES.grades
): GradeProgress[] {
	return grades.map((grade) => {
		const requirements = grade.requirements.map((requirement): RequirementProgress => {
			if (requirement.kind === 'skills') {
				const context = presetContext(requirement.presetId);
				const states = inputs.states.get(contextKey(context));
				const done = context.pool.filter(
					(target) =>
						masteryRank(states?.get(target) ?? 'unassessed') >= masteryRank(requirement.minState)
				).length;
				return {
					requirement,
					met: done === context.pool.length,
					done,
					total: context.pool.length,
					text:
						`${presetName(requirement.presetId)}: every answer ${MASTERY_LABELS[requirement.minState]} ` +
						`or better (${done} of ${context.pool.length})`
				};
			}
			const latest = inputs.assessments.get(requirement.protocolId);
			const met = latest !== undefined && latest >= requirement.minAccuracy;
			return {
				requirement,
				met,
				done: met ? 1 : 0,
				total: 1,
				text:
					`${protocolName(requirement.protocolId)}: latest weekly result ${percent(requirement.minAccuracy)} or more ` +
					`(${latest === undefined ? 'not taken yet' : `now ${percent(latest)}`})`
			};
		});
		const met = requirements.filter((r) => r.met).length;
		return {
			grade,
			achieved: met === requirements.length,
			met,
			total: requirements.length,
			requirements
		};
	});
}
