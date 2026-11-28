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

const SEGMENT = '00000000-0000-4000-8000-000000000099';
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
		assessmentProtocolId: null,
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
		rootMidi: 60,
		selection: null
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
		createAssessment: vi.fn(),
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
		activity: vi.fn(() => Promise.resolve({ activeDurationMs: 0 })),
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
		createId: () => SEGMENT,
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
			replayCount: 1,
			// Active practice time also excludes the hidden period.
			activity: { segmentId: SEGMENT, activeMs: 1800 }
		});
		// Hiding the page saved a checkpoint that survives unloading.
		expect(api.activity).toHaveBeenCalledWith(
			's1',
			{ segmentId: SEGMENT, activeMs: 1500 },
			{ keepalive: true }
		);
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
					current: { question: q, result: resultFor(q, 'M3'), receipt: null }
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
			current: { question: q, result: resultFor(q, 'm3'), receipt: null }
		});
		expect(answered.training.phase).toBe('feedback');

		const { training, audio, api } = setup();
		await training.start({
			session: sessionDto(),
			current: { question: q, result: null, receipt: null }
		});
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

	it('finishes early with the final activity checkpoint and stops audio', async () => {
		const { training, audio, api, advanceClock } = setup();
		await training.start(emptyState());
		advanceClock(42_000);
		void training.play();
		await tick();
		await training.finish();
		expect(api.finish).toHaveBeenCalledWith('s1', {
			activity: { segmentId: SEGMENT, activeMs: 42_000 }
		});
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

	it('never invents a response time for an interrupted question (AG-021)', async () => {
		// The first playback is interrupted (Stop), so timing never starts and answers stay locked.
		const { training, audio, api, advanceClock } = setup();
		await training.start(emptyState());
		void training.play();
		await tick();
		training.stopAudio();
		await audio.finishPlayback();
		expect(training.phase).toBe('ready');
		expect(training.canAnswer).toBe(false);

		// After a reload the same question is restored with unknown timing, even after a full play.
		const q = question(1);
		const restored = setup(api);
		await restored.training.start({
			session: sessionDto(),
			current: { question: q, result: null, receipt: null }
		});
		void restored.training.play();
		await restored.audio.finishPlayback();
		advanceClock(5_000);
		restored.advanceClock(5_000);
		await restored.training.answer('m3');
		const submission = vi.mocked(api.answer).mock.calls.at(-1)![1];
		expect(submission.responseTimeMs).toBeNull();
		expect(submission.replayCount).toBe(0);
	});

	it('shows the saved state when Next finds the session finished in another window', async () => {
		const api = fakeApi();
		const { training, audio } = setup(api);
		await training.start(emptyState());
		void training.play();
		await audio.finishPlayback();
		await training.answer('m3');
		api.next = vi.fn(() => Promise.reject(new ApiError(409, 'conflict', 'This session has ended')));
		api.getSession = vi.fn(() =>
			Promise.resolve({
				session: sessionDto({ status: 'incomplete', answeredCount: 1, endedAt: 5 }),
				current: null
			})
		);
		await training.next();
		expect(training.phase).toBe('complete');
		expect(training.session?.status).toBe('incomplete');
		expect(training.message).toMatch(/finished in another window/);
	});

	it('includes the server error reference in messages about unexpected failures', async () => {
		const api = fakeApi({
			answer: vi.fn(() =>
				Promise.reject(
					new ApiError(500, 'internal', 'An unexpected error occurred', undefined, 'abcd1234')
				)
			)
		});
		const { training, audio } = setup(api);
		await training.start(emptyState());
		void training.play();
		await audio.finishPlayback();
		await training.answer('m3');
		expect(training.phase).toBe('awaiting-answer');
		expect(training.selected).toBe('m3');
		expect(training.message).toMatch(/not saved.*Reference abcd1234/);
	});

	it('saves activity checkpoints only when they grow, and ignores failures', async () => {
		const api = fakeApi({
			activity: vi
				.fn()
				.mockRejectedValueOnce(new ApiError(0, 'network', 'offline'))
				.mockResolvedValue({ activeDurationMs: 1 })
		});
		const { training, advanceClock } = setup(api);
		await training.saveActivity();
		expect(api.activity).not.toHaveBeenCalled();

		await training.start(emptyState());
		advanceClock(1_000);
		await training.saveActivity();
		await training.saveActivity();
		expect(api.activity).toHaveBeenCalledTimes(2);
		await training.saveActivity();
		expect(api.activity).toHaveBeenCalledTimes(2);
		advanceClock(1_000);
		await training.saveActivity();
		expect(vi.mocked(api.activity).mock.calls.at(-1)?.[1]).toEqual({
			segmentId: SEGMENT,
			activeMs: 2_000
		});
	});

	it('does not send checkpoints for an ended session', async () => {
		const { training, api, advanceClock } = setup();
		await training.start({ session: sessionDto({ status: 'completed' }), current: null });
		advanceClock(1_000);
		await training.saveActivity();
		training.destroy();
		expect(api.activity).not.toHaveBeenCalled();
	});

	it('applies the saved volume when the audio engine loads', async () => {
		const audio = manualEngine();
		const setVolume = vi.spyOn(audio.engine, 'setVolume');
		const training = new TrainingSession({
			api: fakeApi(),
			loadEngine: () => Promise.resolve(audio.engine),
			now: () => 0,
			createId: () => SEGMENT,
			volume: 0.25
		});
		await training.start(emptyState());
		void training.play();
		await audio.finishPlayback();
		expect(setVolume).toHaveBeenCalledWith(0.25);
	});
});

describe('assessment mode (AG-034)', () => {
	const assessmentDto = (overrides: Partial<SessionDto> = {}) =>
		sessionDto({
			mode: 'assessment',
			assessmentProtocolId: 'interval-foundation-v1',
			correctCount: null,
			questionCount: 20,
			...overrides
		});

	function assessmentApi() {
		return fakeApi({
			next: vi.fn(() =>
				Promise.resolve({
					status: 'question' as const,
					question: question(1),
					session: assessmentDto()
				})
			),
			answer: vi.fn((_id: string, submission: AnswerSubmission) =>
				Promise.resolve({
					receipt: {
						attemptId: 'a1',
						questionId: submission.questionId,
						selectedAnswer: submission.selectedAnswer
					},
					session: assessmentDto({ answeredCount: 1 })
				})
			)
		});
	}

	function setupWith(api: TrainingApi, played = new Set<string>()) {
		const audio = manualEngine();
		const training = new TrainingSession({
			api,
			loadEngine: () => Promise.resolve(audio.engine),
			now: () => 0,
			createId: () => SEGMENT,
			playedQuestions: { has: (id) => played.has(id), add: (id) => void played.add(id) }
		});
		return { training, audio, played };
	}

	it('allows exactly one completed play and no replay, even after answering', async () => {
		const { training, audio, played } = setupWith(assessmentApi());
		await training.start({ session: assessmentDto(), current: null });
		expect(training.isAssessment).toBe(true);
		expect(training.canPlay).toBe(true);
		void training.play();
		await audio.finishPlayback();
		expect(training.phase).toBe('awaiting-answer');
		expect(training.canPlay).toBe(false);
		expect(played.has('q1')).toBe(true);
		await training.play();
		expect(training.replayCount).toBe(0);

		await training.answer('M3');
		expect(training.phase).toBe('feedback');
		expect(training.result).toBeNull();
		expect(training.receipt?.selectedAnswer).toBe('M3');
		expect(training.canPlay).toBe(false);
		expect(training.canAdvance).toBe(true);
	});

	it('lets an interrupted first play be repeated, because it never completed', async () => {
		const { training, audio, played } = setupWith(assessmentApi());
		await training.start({ session: assessmentDto(), current: null });
		void training.play();
		await audio.failPlayback(new PlaybackCancelledError());
		expect(training.phase).toBe('ready');
		expect(training.canPlay).toBe(true);
		expect(played.size).toBe(0);
	});

	it('does not grant a second listen after a reload, and restores receipts', async () => {
		const q = question(1);
		const reloaded = setupWith(assessmentApi(), new Set(['q1']));
		await reloaded.training.start({
			session: assessmentDto(),
			current: { question: q, result: null, receipt: null }
		});
		expect(reloaded.training.phase).toBe('awaiting-answer');
		expect(reloaded.training.canPlay).toBe(false);

		const answered = setupWith(assessmentApi());
		await answered.training.start({
			session: assessmentDto({ answeredCount: 1 }),
			current: {
				question: q,
				result: null,
				receipt: { attemptId: 'a1', questionId: 'q1', selectedAnswer: 'm3' }
			}
		});
		expect(answered.training.phase).toBe('feedback');
		expect(answered.training.selected).toBe('m3');
	});

	it('leaves practice sessions unchanged: replays stay available', async () => {
		const { training, audio } = setup();
		await training.start({ session: sessionDto(), current: null });
		void training.play();
		await audio.finishPlayback();
		expect(training.isAssessment).toBe(false);
		expect(training.canPlay).toBe(true);
	});
});
