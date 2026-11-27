/**
 * Client training state machine (roadmap §4.3).
 *
 *   ready ──play──▶ playing ──done──▶ awaiting-answer ──select──▶ submitting ──ok──▶ feedback
 *     ▲                ▲                │      ▲  replay              │ error             │
 *     │                └────────────────┘      └──────────────────────┘                   │
 *     └──────────── next ◀─────────────────────────────────────────────────────────────────┘
 *   ready / awaiting-answer / feedback ──finish──▶ complete;  last answer + next ──▶ complete
 *
 * Controls are derived from the phase, so duplicate submissions and overlapping playback are
 * impossible. The server is the source of truth: answers are shown only after it confirms them.
 */

import type { AnswerResult, PublicQuestion, SessionDto, SessionState } from '#lib/contracts/api.js';
import { isPlaybackCancelled, type AudioEngine } from '#lib/audio/types.js';
import { ActiveTimer } from './active-timer.js';
import { ApiError, type TrainingApi } from './api.js';

export type TrainingPhase =
	| 'loading'
	| 'ready'
	| 'playing'
	| 'awaiting-answer'
	| 'submitting'
	| 'feedback'
	| 'advancing'
	| 'finishing'
	| 'complete'
	| 'error';

export interface TrainingDependencies {
	api: TrainingApi;
	loadEngine: () => Promise<AudioEngine>;
	/** Monotonic clock in ms. */
	now?: () => number;
	/** Page visibility source; omitted in non-browser tests. */
	visibility?: {
		isVisible(): boolean;
		subscribe(listener: (visible: boolean) => void): () => void;
	};
}

export class TrainingSession {
	phase = $state<TrainingPhase>('loading');
	session = $state<SessionDto | null>(null);
	question = $state<PublicQuestion | null>(null);
	result = $state<AnswerResult | null>(null);
	/** The option the user chose for the current question (kept if saving fails). */
	selected = $state<string | null>(null);
	/** Plays after the first one, before answering. */
	replayCount = $state(0);
	/** A recoverable problem to show to the user. */
	message = $state<string | null>(null);

	readonly canPlay = $derived(
		this.question !== null &&
			(this.phase === 'ready' || this.phase === 'awaiting-answer' || this.phase === 'feedback')
	);
	readonly canAnswer = $derived(this.phase === 'awaiting-answer');
	readonly canAdvance = $derived(this.phase === 'feedback');
	readonly canFinish = $derived(
		this.phase === 'ready' ||
			this.phase === 'awaiting-answer' ||
			this.phase === 'feedback' ||
			this.phase === 'playing'
	);
	readonly isLastQuestion = $derived(
		this.session !== null &&
			this.session.questionCount !== null &&
			this.session.answeredCount >= this.session.questionCount
	);

	readonly #deps: Required<Omit<TrainingDependencies, 'visibility'>> &
		Pick<TrainingDependencies, 'visibility'>;
	readonly #timer = new ActiveTimer();
	/** False when the question was restored after a reload: its response time is unknown. */
	#timingReliable = true;
	#playback: AbortController | null = null;
	#engine: AudioEngine | null = null;
	#unsubscribe: (() => void) | null = null;

	constructor(deps: TrainingDependencies) {
		this.#deps = { now: () => performance.now(), ...deps };
	}

	/** Starts from server state (initial page load or a reload). Browser only. */
	async start(state: SessionState): Promise<void> {
		this.#unsubscribe ??=
			this.#deps.visibility?.subscribe((visible) => {
				const now = this.#deps.now();
				if (visible) this.#timer.resume(now);
				else this.#timer.pause(now);
			}) ?? null;
		this.session = state.session;
		if (state.session.status !== 'active') {
			this.phase = 'complete';
			return;
		}
		if (state.current === null) {
			await this.#advance();
			return;
		}
		this.#showQuestion(state.current.question, false);
		if (state.current.result) {
			this.result = state.current.result;
			this.selected = state.current.result.selectedAnswer;
			this.phase = 'feedback';
		}
	}

	/** Plays the question (first play or replay), or the answered question for review. */
	async play(): Promise<void> {
		if (!this.canPlay || !this.question) return;
		const returnPhase = this.phase === 'feedback' ? 'feedback' : 'awaiting-answer';
		const isFirstPlay = this.phase === 'ready';
		if (this.phase === 'awaiting-answer') this.replayCount++;
		this.message = null;

		this.#playback?.abort();
		const controller = new AbortController();
		this.#playback = controller;
		this.phase = 'playing';
		try {
			const engine = await this.#loadEngine();
			if (controller.signal.aborted) return;
			await engine.play(this.question.audio, controller.signal);
			if (isFirstPlay) this.#startTiming();
			this.phase = returnPhase;
		} catch (error) {
			if (this.#playback !== controller || this.phase !== 'playing') return;
			this.phase = isFirstPlay ? 'ready' : returnPhase;
			if (!isPlaybackCancelled(error)) {
				this.message = 'Audio could not be played. Check your sound settings and try again.';
			}
		} finally {
			if (this.#playback === controller) this.#playback = null;
		}
	}

	/** Submits an answer. Safe to call again with the same question after a failed save. */
	async answer(optionId: string): Promise<void> {
		const question = this.question;
		const session = this.session;
		if (!this.canAnswer || !question || !session) return;
		if (!question.options.some((option) => option.id === optionId)) return;

		this.#stopAudio();
		this.selected = optionId;
		this.message = null;
		this.phase = 'submitting';
		const responseTimeMs = this.#timingReliable ? this.#timer.elapsed(this.#deps.now()) : null;
		try {
			const response = await this.#deps.api.answer(session.id, {
				questionId: question.id,
				selectedAnswer: optionId,
				responseTimeMs,
				replayCount: this.replayCount
			});
			this.result = response.result;
			this.session = response.session;
			this.#timer.reset();
			this.phase = 'feedback';
		} catch (error) {
			if (error instanceof ApiError && error.status === 409) {
				// Answered elsewhere (another tab) or the session ended: reload the server state.
				await this.#reload('This question was already answered. Showing the saved result.');
				return;
			}
			this.phase = 'awaiting-answer';
			this.message =
				error instanceof ApiError && error.status === 0
					? 'Your answer was not saved: the server could not be reached. Select an answer to try again.'
					: 'Your answer was not saved. Select an answer to try again.';
		}
	}

	/** Moves to the next question, or to completion after the last one. */
	async next(): Promise<void> {
		if (!this.canAdvance) return;
		this.#stopAudio();
		await this.#advance();
	}

	/** Ends the session (early finish or after the last answer). */
	async finish(activeDurationMs: number | null = null): Promise<void> {
		const session = this.session;
		if (!session || (!this.canFinish && this.phase !== 'complete')) return;
		if (this.phase === 'complete' && session.status !== 'active') return;
		this.#stopAudio();
		const previous = this.phase;
		this.phase = 'finishing';
		this.message = null;
		try {
			this.session = await this.#deps.api.finish(session.id, { activeDurationMs });
			this.phase = 'complete';
		} catch {
			this.phase = previous === 'playing' ? 'awaiting-answer' : previous;
			this.message = 'The session could not be finished. Try again.';
		}
	}

	stopAudio(): void {
		this.#stopAudio();
	}

	setVolume(value: number): void {
		this.#engine?.setVolume(value);
	}

	/** Releases listeners and stops audio (call when leaving the page). */
	destroy(): void {
		this.#stopAudio();
		this.#unsubscribe?.();
		this.#unsubscribe = null;
	}

	async #advance(): Promise<void> {
		const session = this.session;
		if (!session) return;
		const previous = this.phase;
		this.phase = 'advancing';
		this.message = null;
		try {
			const response = await this.#deps.api.next(session.id);
			this.session = response.session;
			if (response.status === 'complete') {
				this.phase = 'complete';
				return;
			}
			this.#showQuestion(response.question, true);
		} catch {
			this.phase = previous === 'loading' ? 'error' : previous;
			this.message = 'The next question could not be loaded. Try again.';
		}
	}

	async #reload(message: string): Promise<void> {
		const session = this.session;
		if (!session) return;
		try {
			const state = await this.#deps.api.getSession(session.id);
			this.result = null;
			this.selected = null;
			await this.start(state);
			this.message = message;
		} catch {
			this.phase = 'error';
			this.message = 'The session could not be reloaded. Refresh the page.';
		}
	}

	#showQuestion(question: PublicQuestion, timingReliable: boolean): void {
		this.question = question;
		this.result = null;
		this.selected = null;
		this.replayCount = 0;
		this.#timer.reset();
		this.#timingReliable = timingReliable;
		this.phase = 'ready';
	}

	#startTiming(): void {
		this.#timer.start(this.#deps.now(), this.#deps.visibility?.isVisible() ?? true);
	}

	async #loadEngine(): Promise<AudioEngine> {
		this.#engine ??= await this.#deps.loadEngine();
		return this.#engine;
	}

	#stopAudio(): void {
		this.#playback?.abort();
		this.#playback = null;
		this.#engine?.stop();
		if (this.phase === 'playing') {
			this.phase = this.result ? 'feedback' : this.#timer.started ? 'awaiting-answer' : 'ready';
		}
	}
}
