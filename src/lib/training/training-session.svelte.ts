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
 *
 * Active practice time (AG-021) is estimated per page visit by an `ActivityTracker` and saved as
 * idempotent checkpoints: with every answer, on finish, periodically, and when the page is hidden
 * or left.
 */

import type {
	ActivityCheckpoint,
	AnswerReceipt,
	AnswerResult,
	PublicQuestion,
	SessionDto,
	SessionState
} from '#lib/contracts/api.js';
import { DEFAULT_VOLUME, isPlaybackCancelled, type AudioEngine } from '#lib/audio/types.js';
import { ActiveTimer } from './active-timer.js';
import { ActivityTracker } from './activity-tracker.js';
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
	/** Creates the ID of this page visit's activity segment. */
	createId?: () => string;
	/** Initial master volume (the user's saved preference). */
	volume?: number;
	/**
	 * Remembers assessment questions whose single play has completed, so a reload cannot grant a
	 * second listen. Defaults to `localStorage` (best effort).
	 */
	playedQuestions?: PlayedQuestions;
	/** Page visibility source; omitted in non-browser tests. */
	visibility?: {
		isVisible(): boolean;
		subscribe(listener: (visible: boolean) => void): () => void;
	};
}

export interface PlayedQuestions {
	has(questionId: string): boolean;
	add(questionId: string): void;
}

const PLAYED_KEY = 'auralgrid:assessment-played';

/** `localStorage`-backed record of played assessment questions; never throws. */
export const browserPlayedQuestions: PlayedQuestions = {
	has(questionId) {
		try {
			return (JSON.parse(localStorage.getItem(PLAYED_KEY) ?? '[]') as string[]).includes(
				questionId
			);
		} catch {
			return false;
		}
	},
	add(questionId) {
		try {
			const ids = JSON.parse(localStorage.getItem(PLAYED_KEY) ?? '[]') as string[];
			localStorage.setItem(PLAYED_KEY, JSON.stringify([...ids.slice(-199), questionId]));
		} catch {
			/* Storage unavailable: the in-memory phase still enforces one play. */
		}
	}
};

const memoryPlayedQuestions = (): PlayedQuestions => {
	// Not rendered state; read only through `has`.
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	const ids = new Set<string>();
	return { has: (id) => ids.has(id), add: (id) => void ids.add(id) };
};

export class TrainingSession {
	phase = $state<TrainingPhase>('loading');
	session = $state<SessionDto | null>(null);
	question = $state<PublicQuestion | null>(null);
	result = $state<AnswerResult | null>(null);
	/** Acknowledgment of a saved assessment answer (no correctness until the end). */
	receipt = $state<AnswerReceipt | null>(null);
	/** The option the user chose for the current question (kept if saving fails). */
	selected = $state<string | null>(null);
	/** Plays after the first one, before answering. */
	replayCount = $state(0);
	/** A recoverable problem to show to the user. */
	message = $state<string | null>(null);

	/** Assessments allow one completed play per question, no replays, and no feedback (AG-034). */
	readonly isAssessment = $derived(this.session?.mode === 'assessment');
	readonly canPlay = $derived(
		this.question !== null &&
			(this.isAssessment
				? this.phase === 'ready'
				: this.phase === 'ready' || this.phase === 'awaiting-answer' || this.phase === 'feedback')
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
	readonly #segmentId: string;
	#activity: ActivityTracker | null = null;
	/** Last active time the server confirmed for this visit. */
	#savedActiveMs = 0;
	/** False when the question was restored after a reload: its response time is unknown. */
	#timingReliable = true;
	#playback: AbortController | null = null;
	#engine: AudioEngine | null = null;
	#unsubscribe: (() => void) | null = null;

	constructor(deps: TrainingDependencies) {
		this.#deps = {
			now: () => performance.now(),
			createId: () => crypto.randomUUID(),
			volume: DEFAULT_VOLUME,
			playedQuestions: memoryPlayedQuestions(),
			...deps
		};
		this.#segmentId = this.#deps.createId();
	}

	/** Starts from server state (initial page load or a reload). Browser only. */
	async start(state: SessionState): Promise<void> {
		this.#activity ??= new ActivityTracker(
			this.#deps.now(),
			this.#deps.visibility?.isVisible() ?? true
		);
		this.#unsubscribe ??=
			this.#deps.visibility?.subscribe((visible) => {
				const now = this.#deps.now();
				this.#activity?.setVisible(visible, now);
				if (visible) this.#timer.resume(now);
				else {
					this.#timer.pause(now);
					void this.saveActivity({ keepalive: true });
				}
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
		} else if (state.current.receipt) {
			this.receipt = state.current.receipt;
			this.selected = state.current.receipt.selectedAnswer;
			this.phase = 'feedback';
		} else if (this.isAssessment && this.#deps.playedQuestions.has(state.current.question.id)) {
			// Its one play already happened before the reload: answering is all that is left.
			this.phase = 'awaiting-answer';
		}
	}

	/** Plays the question (first play or replay), or the answered question for review. */
	async play(): Promise<void> {
		if (!this.canPlay || !this.question) return;
		const returnPhase = this.phase === 'feedback' ? 'feedback' : 'awaiting-answer';
		const isFirstPlay = this.phase === 'ready';
		if (this.phase === 'awaiting-answer') this.replayCount++;
		this.message = null;
		this.noteInteraction();

		this.#playback?.abort();
		const controller = new AbortController();
		this.#playback = controller;
		this.phase = 'playing';
		try {
			const engine = await this.#loadEngine();
			if (controller.signal.aborted) return;
			await engine.play(this.question.audio, controller.signal);
			if (this.isAssessment) this.#deps.playedQuestions.add(this.question.id);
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
		this.noteInteraction();
		this.selected = optionId;
		this.message = null;
		this.phase = 'submitting';
		const responseTimeMs = this.#timingReliable ? this.#timer.elapsed(this.#deps.now()) : null;
		const activity = this.checkpoint();
		try {
			const response = await this.#deps.api.answer(session.id, {
				questionId: question.id,
				selectedAnswer: optionId,
				responseTimeMs,
				replayCount: this.replayCount,
				...(activity ? { activity } : {})
			});
			if (activity) this.#savedActiveMs = Math.max(this.#savedActiveMs, activity.activeMs);
			this.result = response.result ?? null;
			this.receipt = response.receipt ?? null;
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
			this.message = withReference(
				error instanceof ApiError && error.status === 0
					? 'Your answer was not saved: the server could not be reached. Select an answer to try again.'
					: 'Your answer was not saved. Select an answer to try again.',
				error
			);
		}
	}

	/** Moves to the next question, or to completion after the last one. */
	async next(): Promise<void> {
		if (!this.canAdvance) return;
		this.#stopAudio();
		await this.#advance();
	}

	/** Ends the session (early finish or after the last answer). */
	async finish(): Promise<void> {
		const session = this.session;
		if (!session || (!this.canFinish && this.phase !== 'complete')) return;
		if (this.phase === 'complete' && session.status !== 'active') return;
		this.#stopAudio();
		const previous = this.phase;
		this.phase = 'finishing';
		this.message = null;
		const activity = this.checkpoint();
		try {
			this.session = await this.#deps.api.finish(session.id, activity ? { activity } : {});
			this.phase = 'complete';
		} catch (error) {
			this.phase = previous === 'playing' ? 'awaiting-answer' : previous;
			this.message = withReference('The session could not be finished. Try again.', error);
		}
	}

	/** Records user activity (pointer or keyboard input on the training page). */
	noteInteraction(): void {
		this.#activity?.interaction(this.#deps.now());
	}

	/** The current active-time checkpoint of this visit, or null before `start`. */
	checkpoint(): ActivityCheckpoint | null {
		if (!this.#activity) return null;
		return { segmentId: this.#segmentId, activeMs: this.#activity.total(this.#deps.now()) };
	}

	/**
	 * Saves the active time of this visit if it grew since the last save. Failures are ignored:
	 * the next checkpoint (or answer) carries the cumulative value again.
	 */
	async saveActivity(options: { keepalive?: boolean } = {}): Promise<void> {
		const session = this.session;
		const checkpoint = this.checkpoint();
		if (!session || session.status !== 'active' || !checkpoint) return;
		if (checkpoint.activeMs <= this.#savedActiveMs) return;
		try {
			await this.#deps.api.activity(session.id, checkpoint, options);
			this.#savedActiveMs = Math.max(this.#savedActiveMs, checkpoint.activeMs);
		} catch {
			/* Best effort; see above. */
		}
	}

	stopAudio(): void {
		this.#stopAudio();
	}

	setVolume(value: number): void {
		this.#deps.volume = value;
		this.#engine?.setVolume(value);
	}

	/** Releases listeners, stops audio, and saves the active time (call when leaving the page). */
	destroy(): void {
		void this.saveActivity({ keepalive: true });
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
		} catch (error) {
			if (error instanceof ApiError && error.status === 409) {
				// The session was finished elsewhere (another tab): show its saved state.
				await this.#reload('This session was finished in another window.');
				return;
			}
			this.phase = previous === 'loading' ? 'error' : previous;
			this.message = withReference('The next question could not be loaded. Try again.', error);
		}
	}

	async #reload(message: string): Promise<void> {
		const session = this.session;
		if (!session) return;
		try {
			const state = await this.#deps.api.getSession(session.id);
			this.result = null;
			this.receipt = null;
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
		this.receipt = null;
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
		if (!this.#engine) {
			const engine = await this.#deps.loadEngine();
			if (!this.#engine) {
				this.#engine = engine;
				engine.setVolume(this.#deps.volume);
			}
		}
		return this.#engine;
	}

	#stopAudio(): void {
		this.#playback?.abort();
		this.#playback = null;
		this.#engine?.stop();
		if (this.phase === 'playing') {
			this.phase =
				this.result || this.receipt
					? 'feedback'
					: this.#timer.started
						? 'awaiting-answer'
						: 'ready';
		}
	}
}

/** Appends the server's error reference, if any, so a problem can be matched to the log. */
function withReference(message: string, error: unknown): string {
	return error instanceof ApiError && error.reference
		? `${message} (Reference ${error.reference})`
		: message;
}
