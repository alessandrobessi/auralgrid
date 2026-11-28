/**
 * Mastery and grades (roadmap §10.3, AG-041 – AG-043; ADR 0014).
 *
 * States are computed per comparable skill context from the same evidence the adaptive scheduler
 * uses (practice and adaptive attempts in the skill model's window). Grade requirements read those
 * states and the latest weekly assessment results.
 */

import type { ContextMastery, ProgressOverview } from '#lib/contracts/progress.js';
import {
	evaluateGrades,
	GRADE_RULES,
	presetContext,
	UNAVAILABLE_GRADES
} from '#lib/core/adaptive/grades.js';
import { MASTERY_RULES, masteryOf, type MasteryState } from '#lib/core/adaptive/mastery.js';
import { contextKey, SKILL_MODEL, type SkillContext } from '#lib/core/adaptive/skills.js';
import { getProtocol } from '#lib/core/assessments/protocols.js';
import { configFromPreset, getPreset, PRESETS } from '#lib/core/exercises/presets.js';
import { structureOrder } from '#lib/core/exercises/describe.js';
import { listExercises } from '#lib/core/exercises/registry.js';
import type { ExerciseConfig } from '#lib/core/exercises/types.js';
import type { AppDatabase } from '../db/connection.js';
import type { AssessmentService } from './assessments.js';
import { contextGroups } from './skill-evidence.js';

function adaptive(config: ExerciseConfig): ExerciseConfig {
	const copy = { ...config, mode: 'adaptive', questionCount: 20 } as ExerciseConfig & {
		adaptive?: unknown;
	};
	delete copy.presetId;
	delete copy.adaptive;
	return copy;
}

function playbackLabel(id: string): string {
	return (
		listExercises()
			.flatMap((exercise) => exercise.playbackModes)
			.find((mode) => mode.id === id)?.label ?? id
	);
}

export function createProgressService({
	db,
	assessments,
	now = Date.now
}: {
	db: AppDatabase;
	assessments: AssessmentService;
	now?: () => number;
}) {
	/** Preset contexts by key, to name contexts and to list the skills grades refer to. */
	const presetContexts = new Map(
		PRESETS.map((preset) => [contextKey(presetContext(preset.id)), preset] as const)
	);

	function label(context: SkillContext): string {
		const preset = presetContexts.get(contextKey(context));
		return preset
			? preset.name
			: `Custom: ${context.pool.length} answers, ${playbackLabel(context.playback).toLowerCase()}`;
	}

	function overview(userId: string, timezone: string): ProgressOverview {
		const groups = db.transaction((tx) => contextGroups(tx, userId, now()));
		const contexts: ContextMastery[] = [];
		const states = new Map<string, Map<string, MasteryState>>();

		const add = (context: SkillContext, config: ExerciseConfig) => {
			const key = contextKey(context);
			const group = groups.get(key);
			const order = structureOrder(context.category);
			const pool = [...context.pool].sort((a, b) => order.indexOf(a) - order.indexOf(b));
			const skills = pool.map((target) =>
				masteryOf(
					target,
					(group?.observations ?? []).filter((o) => o.target === target).map((o) => o.isCorrect)
				)
			);
			states.set(key, new Map(skills.map((s) => [s.estimate.target, s.state])));
			contexts.push({
				key,
				context,
				label: label(context),
				practiceConfig: adaptive(config),
				attempts: group?.observations.length ?? 0,
				skills
			});
		};
		// Contexts practised recently, most practised first…
		for (const group of [...groups.values()].sort(
			(a, b) => b.observations.length - a.observations.length
		)) {
			add(group.context, group.config);
		}
		// …then the preset contexts that grades refer to, even if not practised yet.
		for (const grade of GRADE_RULES.grades) {
			for (const requirement of grade.requirements) {
				if (requirement.kind !== 'skills') continue;
				const context = presetContext(requirement.presetId);
				if (states.has(contextKey(context))) continue;
				add(context, configFromPreset(getPreset(requirement.presetId)!));
			}
		}

		const latest = new Map<string, number>();
		for (const protocol of assessments.overview(userId, timezone).protocols) {
			const last = protocol.weekly.at(-1);
			if (last) latest.set(protocol.id, last.accuracy);
		}

		return {
			rulesVersion: MASTERY_RULES.version,
			modelVersion: SKILL_MODEL.version,
			gradesVersion: GRADE_RULES.version,
			windowDays: SKILL_MODEL.windowDays,
			contexts,
			grades: evaluateGrades(
				{ states, assessments: latest },
				(id) => getPreset(id)?.name ?? id,
				(id) => getProtocol(id)?.name ?? id
			),
			unavailableGrades: UNAVAILABLE_GRADES
		};
	}

	return { overview };
}

export type ProgressService = ReturnType<typeof createProgressService>;
