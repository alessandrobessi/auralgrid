import { describe, expect, it, vi } from 'vitest';
import { ActiveTimer } from '#lib/training/active-timer.js';
import { ApiError, type TrainingApi } from '#lib/training/api.js';
import { TrainingSession } from '#lib/training/training-session.svelte.js';
import { PlaybackCancelledError, type AudioEngine } from '#lib/audio/types.js';
import type {
	AnswerResult,
	AnswerSubmission,
	PublicQuestion,
	SessionDto,
	SessionState
} from '#lib/contracts/api.js';
import { intervalPattern } from '#lib/core/music/patterns.js';

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function sessionDto(overrides: Partial<SessionDto> = {}): SessionDto {
	return {
		id: 's1',
		exerciseId: 'interval-recognition',
		exerciseName: 'Interval recognition',
		category: 'interval',
		mode: 'practice',
		status: 'active',
		config: {} as SessionDto['config'],
		startedAt: 0,
		endedAt: null,
		questionCount: 2,
		answeredCount: 0,
		correctCount: 0,
		activeDurationMs: null,
		...overrides
	};
}

function question(sequence = 1): PublicQuestion {
	return {
		id: `q${sequence}`,
		sessionId: 's1',
		sequence,
		prompt: 'Which interval do you hear?',
		category: 'interval',
		audio: intervalPattern(60, 3, 'ascending'),
		options: [
			{ id: 'm3', label: 'Minor third' },
			{ id: 'M3', label: 'Major third' }
		]
	};
}

function resultFor(q: PublicQuestion, selected: string): AnswerResult {
	return {
		attemptId: `a-${q.id}`,
		questionId: q.id,
		isCorrect: selected === 'm3',
		selectedAnswer: selected,
		correctAnswer: 'm3',
		correctLabel: 'Minor third',
		explanation: 'Minor third: 3 semitones.',
		rootMidi: 60
	};
}

/** Engine whose playbacks the test completes explicitly. */
function manualEngine() {
	const pending: { resolve: () => void; reject: (e: unknown) => void }[] = [];
	let stops = 0;
	const engine: AudioEngine = {
		unlock: () => Promise.resolve(),
		play: (_pattern, signal) =>
			new Promise<void>((resolve, reject) => {
				pending.push({ resolve, reject });
				signal?.addEventListener('abort', () => reject(new PlaybackCancelledError()));
			}),
		stop: () => {
			stops++;
		},
		setVolume: () => {},
		dispose: () => {}
	};
	return {
		engine,
		finishPlayback: async () => {
			await tick();
			pending.shift()?.resolve();
			await tick();
		},
		failPlayback: async (error: unknown) => {
			await tick();
			pending.shift()?.reject(error);
			await tick();
		},
		get stops() {
			return stops;
		}
	};
}

function fakeApi(overrides: Partial<TrainingApi> = {}) {
	let answered = 0;
	const api: TrainingApi = {
		createSession: vi.fn(),
		getSession: vi.fn(),
		next: vi.fn(() =>
			Promise.resolve({
				status: 'question' as const,
				question: question(answered + 1),
				session: sessionDto({ answeredCount: answered })
			})
		),
		answer: vi.fn((_id: string, submission: AnswerSubmission) => {
			answered++;
			const q = question(answered);
			return Promise.resolve({
				result: resultFor(q, submission.selectedAnswer),
				session: sessionDto({
					answeredCount: answered,
					status: answered >= 2 ? 'completed' : 'active'
				})
			});
		}),
		finish: vi.fn(() => Promise.resolve(sessionDto({ status: 'incomplete', endedAt: 1 }))),
		...overrides
	};
	return api;
}

function setup(api = fakeApi()) {
	const audio = manualEngine();
	let clock = 0;
	let visible = true;
	let listener: ((v: boolean) => void) | null = null;
	const training = new TrainingSession({
		api,
		loadEngine: () => Promise.resolve(audio.engine),
		now: () => clock,
		visibility: {
			isVisible: () => visible,
			subscribe: (l) => {
				listener = l;
				return () => (listener = null);
			}
		}
	});
	return {
		training,
		api,
		audio,
		advanceClock: (ms: number) => (clock += ms),
		setVisible: (v: boolean) => {
			visible = v;
			listener?.(v);
		}
	};
}

const emptyState = (): SessionState => ({ session: sessionDto(), current: null });

describe('ActiveTimer', () => {
	it('excludes paused (hidden) time and reports null before starting', () => {
		const timer = new ActiveTimer();
		expect(timer.elapsed(100)).toBeNull();
		timer.start(1000);
		timer.pause(1500);
		timer.resume(4000);
		expect(timer.elapsed(4200)).toBe(700);
	});

	it('starts paused when the page is hidden', () => {
		const timer = new ActiveTimer();
		timer.start(0, false);
		expect(timer.elapsed(5000)).toBe(0);
		timer.resume(5000);
		expect(timer.elapsed(5300)).toBe(300);
	});
});

describe('TrainingSession', () => {
	it('loads the first question and requires a full playback before answering', async () => {
		const { training, audio } = setup();
		await training.start(emptyState());
		expect(training.phase).toBe('ready');
		expect(training.canAnswer).toBe(false);
		await training.answer('m3');
		expect(training.phase).toBe('ready');

		void training.play();
		await tick();
		expect(training.phase).toBe('playing');
		expect(training.canAnswer).toBe(false);
		await audio.finishPlayback();
		expect(training.phase).toBe('awaiting-answer');
		expect(training.canAnswer).toBe(true);
	});

	it('counts replays before answering and measures active time including replays', async () => {
		const { training, audio, api, advanceClock, setVisible } = setup();
		await training.start(emptyState());
		void training.play();
		await audio.finishPlayback();
		advanceClock(1000);
		void training.play();
		await tick();
		advanceClock(500);
		await audio.finishPlayback();
		setVisible(false);
		advanceClock(10_000);
		setVisible(true);
		advanceClock(300);
		await training.answer('M3');

		expect(api.answer).toHaveBeenCalledWith('s1', {
			questionId: 'q1',
			selectedAnswer: 'M3',
			responseTimeMs: 1800,
			replayCount: 1
		});
		expect(training.phase).toBe('feedback');
		expect(training.result).toMatchObject({ isCorrect: false, correctLabel: 'Minor third' });
	});

	it('does not count plays after the answer as replays', async () => {
		const { training, audio } = setup();
		await training.start(emptyState());
		void training.play();
		await audio.finishPlayback();
		await training.answer('m3');
		void training.play();
		await audio.finishPlayback();
		expect(training.phase).toBe('feedback');
		expect(training.replayCount).toBe(0);
	});

	it('ignores a second answer while the first is being submitted', async () => {
		let release: () => void = () => {};
		const api = fakeApi();
		const original = api.answer;
		api.answer = vi.fn(
			(...args: Parameters<TrainingApi['answer']>) =>
				new Promise((resolve) => (release = () => resolve(original(...args))))
		) as TrainingApi['answer'];
		const { training, audio } = setup(api);
		await training.start(emptyState());
		void training.play();
		await audio.finishPlayback();
		const first = training.answer('m3');
		await training.answer('M3');
		release();
		await first;
		expect(api.answer).toHaveBeenCalledTimes(1);
		expect(training.selected).toBe('m3');
	});

	it('keeps the selection and allows retrying with the same question after a failed save', async () => {
		const api = fakeApi();
		const original = api.answer;
		api.answer = vi
			.fn()
			.mockRejectedValueOnce(new ApiError(0, 'network', 'offline'))
			.mockImplementation(original) as TrainingApi['answer'];
		const { training, audio } = setup(api);
		await training.start(emptyState());
		void training.play();
		await audio.finishPlayback();

		await training.answer('m3');
		expect(training.phase).toBe('awaiting-answer');
		expect(training.selected).toBe('m3');
		expect(training.result).toBeNull();
		expect(training.message).toMatch(/not saved/);

		await training.answer('m3');
		expect(training.phase).toBe('feedback');
		const calls = vi.mocked(api.answer).mock.calls;
		expect(calls[0][1].questionId).toBe(calls[1][1].questionId);
	});

	it('reloads the saved result when the server reports a conflict', async () => {
		const q = question(1);
		const api = fakeApi({
			answer: vi.fn().mockRejectedValue(new ApiError(409, 'conflict', 'already answered')),
			getSession: vi.fn(() =>
				Promise.resolve({
					session: sessionDto({ answeredCount: 1 }),
					current: { question: q, result: resultFor(q, 'M3') }
				})
			)
		});
		const { training, audio } = setup(api);
		await training.start(emptyState());
		void training.play();
		await audio.finishPlayback();
		await training.answer('m3');
		expect(training.phase).toBe('feedback');
		expect(training.result?.selectedAnswer).toBe('M3');
		expect(training.message).toMatch(/already answered/);
	});

	it('restores an answered question as feedback and an unanswered one with unknown timing', async () => {
		const q = question(1);
		const answered = setup();
		await answered.training.start({
			session: sessionDto({ answeredCount: 1 }),
			current: { question: q, result: resultFor(q, 'm3') }
		});
		expect(answered.training.phase).toBe('feedback');

		const { training, audio, api } = setup();
		await training.start({ session: sessionDto(), current: { question: q, result: null } });
		expect(training.phase).toBe('ready');
		void training.play();
		await audio.finishPlayback();
		await training.answer('m3');
		expect(vi.mocked(api.answer).mock.calls[0][1].responseTimeMs).toBeNull();
	});

	it('advances through questions and completes after the last one', async () => {
		const { training, audio } = setup();
		await training.start(emptyState());
		for (let i = 0; i < 2; i++) {
			void training.play();
			await audio.finishPlayback();
			await training.answer('m3');
			expect(training.phase).toBe('feedback');
			if (i === 0) {
				await training.next();
				expect(training.question?.sequence).toBe(2);
				expect(training.phase).toBe('ready');
			}
		}
		expect(training.isLastQuestion).toBe(true);
	});

	it('finishes early and stops audio', async () => {
		const { training, audio, api } = setup();
		await training.start(emptyState());
		void training.play();
		await tick();
		await training.finish(42_000);
		expect(api.finish).toHaveBeenCalledWith('s1', { activeDurationMs: 42_000 });
		expect(training.phase).toBe('complete');
		expect(audio.stops).toBeGreaterThan(0);
	});

	it('reports audio failures without leaving the playing state stuck', async () => {
		const { training, audio } = setup();
		await training.start(emptyState());
		void training.play();
		await tick();
		await audio.failPlayback(new Error('device lost'));
		expect(training.phase).toBe('ready');
		expect(training.message).toMatch(/could not be played/);
	});

	it('shows completed sessions as complete without requesting questions', async () => {
		const { training, api } = setup();
		await training.start({ session: sessionDto({ status: 'completed' }), current: null });
		expect(training.phase).toBe('complete');
		expect(api.next).not.toHaveBeenCalled();
	});
});
