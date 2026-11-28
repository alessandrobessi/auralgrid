/**
 * Adaptive sessions (AG-040), compatible evidence (AG-037), and recommendations (AG-039) against
 * a temporary database.
 */

import { afterEach, describe, expect, it } from 'vitest';
import { contextOf } from '#lib/core/adaptive/skills.js';
import { configFromPreset, getPreset } from '#lib/core/exercises/presets.js';
import { contextEvidence } from '#lib/server/services/skill-evidence.js';
import { createRecommendationService } from '#lib/server/services/recommendations.js';
import { ServiceError } from '#lib/server/services/errors.js';
import { createScenario, uuid, type TestDatabase } from './helpers.js';

let handle: TestDatabase;
afterEach(() => handle?.cleanup());

const NOW = Date.parse('2026-11-28T12:00:00Z');
const at = (day: number, minute: number) =>
	new Date(Date.parse('2026-11-20T09:00:00Z') + day * 86_400_000 + minute * 60_000).toISOString();

/** Seventh-chord practice where minor 7 is systematically answered as dominant 7. */
function confusedHistory() {
	const scenario = createScenario();
	handle = scenario.handle;
	const confuse = (target: string) => (target === 'min7' ? 'dom7' : target);
	for (let day = 0; day < 4; day++) {
		scenario.practise(
			'seventh-chords',
			at(day, 0),
			Array.from({ length: 30 }, (_, i) => ({ at: at(day, i + 1), answer: confuse }))
		);
	}
	return scenario;
}

describe('compatible evidence (AG-037)', () => {
	it('separates pools and leaves out assessments', () => {
		const scenario = confusedHistory();
		// Same category, different pool: triads.
		scenario.practise('triads', at(5, 0), [
			[at(5, 1), false],
			[at(5, 2), false]
		]);
		const seventh = contextOf(configFromPreset(getPreset('seventh-chords')!));
		const evidence = contextEvidence(handle.db, scenario.userId, seventh, NOW);
		expect(evidence.attempts).toBe(120);
		const minor = evidence.estimates.find((e) => e.target === 'min7')!;
		expect(minor.correct).toBe(0);
		// Balanced blocks over the 6-answer pool: 120 answers, 20 per target.
		expect(minor.attempts).toBe(20);
		expect(minor.mean).toBeCloseTo(1 / (minor.attempts + 2), 12);
		expect(evidence.confusions[0]).toMatchObject({ target: 'min7', selected: 'dom7' });

		// A running and a completed chord assessment add nothing to practice evidence.
		const run = scenario.training.createAssessment(scenario.userId, {
			requestId: uuid(500),
			protocolId: 'chord-foundation-v1'
		}).session.id;
		const next = scenario.training.nextQuestion(scenario.userId, run);
		if (next.status !== 'question') throw new Error('expected a question');
		scenario.training.submitAnswer(scenario.userId, run, {
			questionId: next.question.id,
			selectedAnswer: next.question.options[0].id,
			responseTimeMs: 1,
			replayCount: 0
		});
		expect(contextEvidence(handle.db, scenario.userId, seventh, NOW).attempts).toBe(120);
		// Outside the 90-day window nothing counts.
		expect(
			contextEvidence(handle.db, scenario.userId, seventh, NOW + 120 * 86_400_000).attempts
		).toBe(0);
	});
});

describe('adaptive sessions (AG-038, AG-040)', () => {
	it('use the same API, record versions and reasons, and favour the weak target', () => {
		const scenario = confusedHistory();
		const { training, userId } = scenario;
		const config = { ...configFromPreset(getPreset('seventh-chords')!, null), mode: 'adaptive' };
		const { session } = training.createSession(userId, { requestId: uuid(900), config });
		expect(session.mode).toBe('adaptive');
		expect(session.config.adaptive).toEqual({
			schedulerVersion: 'adaptive-1',
			modelVersion: 'beta-1-1@1',
			explorationRate: 0.25,
			windowDays: 90
		});
		// Idempotent with the same client configuration.
		expect(training.createSession(userId, { requestId: uuid(900), config }).created).toBe(false);

		const targets: string[] = [];
		for (let i = 0; i < 120; i++) {
			const next = training.nextQuestion(userId, session.id);
			if (next.status !== 'question') throw new Error('expected a question');
			const target = handle.sqlite
				.prepare('select target_id as t from questions where id = ?')
				.get(next.question.id) as { t: string };
			targets.push(target.t);
			const { result } = training.submitAnswer(userId, session.id, {
				questionId: next.question.id,
				selectedAnswer: target.t,
				responseTimeMs: 1000,
				replayCount: 0
			});
			expect(result?.selection).toMatchObject({ schedulerVersion: 'adaptive-1' });
			expect(['exploration', 'weakness', 'uncertainty']).toContain(result?.selection?.reason);
		}
		// Minor 7 (0 of 20 correct before the session) is asked more than a uniform 1/6, and more
		// than any other answer, although this session answers it correctly every time.
		const count = (t: string) => targets.filter((x) => x === t).length;
		expect(count('min7') / targets.length).toBeGreaterThan(0.25);
		for (const other of new Set(targets)) {
			if (other !== 'min7') expect(count('min7')).toBeGreaterThan(count(other));
		}
		// Never three times in a row.
		for (let i = 2; i < targets.length; i++) {
			expect(targets[i] === targets[i - 1] && targets[i] === targets[i - 2]).toBe(false);
		}
		const stored = handle.sqlite
			.prepare(
				'select count(*) as n from questions where session_id = ? and selection_json is not null'
			)
			.get(session.id);
		expect(stored).toEqual({ n: 120 });
		const summary = training.getSessionSummary(userId, session.id);
		expect(summary.attempts[0].selection?.reason).toBeDefined();
	});

	it('refuse client-supplied scheduler settings, and leave practice and assessments unchanged', () => {
		const scenario = confusedHistory();
		const { training, userId } = scenario;
		const forged = {
			...configFromPreset(getPreset('seventh-chords')!),
			mode: 'adaptive',
			adaptive: { schedulerVersion: 'x', modelVersion: 'x', explorationRate: 1, windowDays: 1 }
		};
		expect(() => training.createSession(userId, { requestId: uuid(901), config: forged })).toThrow(
			ServiceError
		);

		const practice = training.createSession(userId, {
			requestId: uuid(902),
			config: configFromPreset(getPreset('seventh-chords')!)
		}).session;
		const assessment = training.createAssessment(userId, {
			requestId: uuid(903),
			protocolId: 'chord-foundation-v1'
		}).session;
		for (const id of [practice.id, assessment.id]) {
			const next = training.nextQuestion(userId, id);
			if (next.status !== 'question') throw new Error('expected a question');
		}
		expect(
			handle.sqlite
				.prepare('select count(*) as n from questions where selection_json is not null')
				.get()
		).toEqual({ n: 0 });
	});
});

describe('recommendations (AG-039)', () => {
	it('turn a systematic min7/dom7 confusion into error-focused practice', () => {
		const scenario = confusedHistory();
		const service = createRecommendationService({ db: handle.db, now: () => NOW });
		const daily = service.daily(scenario.userId);
		expect(daily.recommendation).toMatchObject({ kind: 'confusion', confusedWith: 'dom7' });
		expect(daily.config).toMatchObject({ mode: 'adaptive', answerPool: ['min7', 'dom7'] });
		expect(daily.text.title).toBe('Minor seventh vs Dominant seventh');

		// The recommended configuration starts a valid adaptive session.
		const { session } = scenario.training.createSession(scenario.userId, {
			requestId: uuid(950),
			config: daily.config
		});
		expect(session.config.answerPool).toEqual(['min7', 'dom7']);
	});

	it('suggest balanced exploration instead of a diagnosis when evidence is thin', () => {
		const scenario = createScenario();
		handle = scenario.handle;
		const service = createRecommendationService({ db: handle.db, now: () => NOW });
		expect(service.daily(scenario.userId)).toMatchObject({
			recommendation: { kind: 'explore', reason: 'no-data' },
			config: { mode: 'adaptive', category: 'interval' }
		});
		scenario.practise('seventh-chords', at(1, 0), [
			{ at: at(1, 1), answer: (t: string) => (t === 'min7' ? 'dom7' : t) },
			{ at: at(1, 2), answer: false },
			{ at: at(1, 3), answer: false }
		]);
		expect(service.daily(scenario.userId).recommendation).toMatchObject({
			kind: 'explore',
			reason: 'insufficient',
			attempts: 3
		});
	});
});
