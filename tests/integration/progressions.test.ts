/**
 * Chord progressions through the whole stack (ADR 0017): practice and adaptive sessions,
 * dashboard activity, statistics (its own confusion matrix), and export.
 */

import { afterEach, describe, expect, it } from 'vitest';
import { configFromPreset, getPreset } from '#lib/core/exercises/presets.js';
import { createActivityService } from '#lib/server/services/activity.js';
import { createExportService } from '#lib/server/services/export.js';
import { createStatisticsService } from '#lib/server/services/statistics.js';
import { createScenario, uuid, type TestDatabase } from './helpers.js';

let handle: TestDatabase;
afterEach(() => handle?.cleanup());

const NOW = Date.parse('2026-11-29T12:00:00Z');
const timezone = 'Europe/Rome';

describe('chord progressions (ADR 0017)', () => {
	it('flow through practice, adaptive sessions, activity, statistics, and export', () => {
		const scenario = createScenario();
		handle = scenario.handle;
		const { practise, training, userId } = scenario;
		// The pop loop I–V–vi–IV is always answered as its rotation vi–IV–I–V.
		practise(
			'pop-progressions',
			'2026-11-28T09:00:00Z',
			Array.from({ length: 16 }, (_, i) => ({
				at: `2026-11-28T09:${String(i + 1).padStart(2, '0')}:00Z`,
				answer: (target: string) => (target === 'I-V-vi-IV' ? 'vi-IV-I-V' : target)
			}))
		);

		const activity = createActivityService({ db: handle.db, now: () => NOW });
		const day = activity.getActivity(userId, { timezone, period: '4w' }).days['2026-11-28'];
		expect(day.byCategory.progression).toEqual({ attempts: 16, correct: 12 });
		expect(day.byCategory.chord).toEqual({ attempts: 0, correct: 0 });

		const statistics = createStatisticsService({ db: handle.db, now: () => NOW });
		const result = statistics.getStatistics(userId, {
			timezone,
			filters: { range: '7d', category: 'progression' }
		});
		expect(result.summary).toMatchObject({ attempts: 16, correct: 12 });
		const matrix = result.confusion!;
		expect(matrix.category).toBe('progression');
		expect(matrix.labels).toEqual(['I-V-vi-IV', 'I-vi-IV-V', 'I-IV-I-V', 'vi-IV-I-V']);
		const pop = matrix.rows.find((r) => r.target === 'I-V-vi-IV')!;
		expect(pop.cells.find((c) => c.selected === 'vi-IV-I-V')!.count).toBe(pop.total);

		// Adaptive practice works for progressions through the same API.
		const { session } = training.createSession(userId, {
			requestId: uuid(800),
			config: { ...configFromPreset(getPreset('pop-progressions')!, 20), mode: 'adaptive' }
		});
		const next = training.nextQuestion(userId, session.id);
		if (next.status !== 'question') throw new Error('expected a question');
		expect(next.question.category).toBe('progression');
		expect(next.question.options.map((o) => o.label)).toEqual([
			'I–V–vi–IV',
			'I–vi–IV–V',
			'I–IV–I–V',
			'vi–IV–I–V'
		]);

		const csv = createExportService({ db: handle.db }).attemptsCsv(userId, timezone, {
			category: 'progression'
		});
		expect(csv.trim().split('\r\n')).toHaveLength(17);
		expect(csv).toContain(',progression,progression-recognition,');
	});
});
