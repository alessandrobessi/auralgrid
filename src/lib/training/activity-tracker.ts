/**
 * Estimates active practice time for one visit to a session page (roadmap §6.3, AG-021).
 *
 * Definition (documented in ADR 0009): time counts while the page is visible, up to
 * `idleLimitMs` after the most recent interaction (pointer, key, play, answer, or the page
 * becoming visible). Hidden time and idle time beyond the limit are excluded. This is an
 * estimate of practice time, independent of answer latency.
 *
 * Uses an injected monotonic clock (`performance.now` in the browser).
 */

export const DEFAULT_IDLE_LIMIT_MS = 120_000;

export class ActivityTracker {
	readonly idleLimitMs: number;
	#accumulated = 0;
	#cursor: number;
	#visible: boolean;
	#lastInteraction: number;

	constructor(now: number, visible: boolean, idleLimitMs = DEFAULT_IDLE_LIMIT_MS) {
		this.idleLimitMs = idleLimitMs;
		this.#cursor = now;
		this.#visible = visible;
		this.#lastInteraction = now;
	}

	/** Records user activity at `now`. */
	interaction(now: number): void {
		this.#advance(now);
		this.#lastInteraction = Math.max(this.#lastInteraction, now);
	}

	/** Records a visibility change. Returning to the page counts as an interaction. */
	setVisible(visible: boolean, now: number): void {
		this.#advance(now);
		this.#visible = visible;
		if (visible) this.#lastInteraction = Math.max(this.#lastInteraction, now);
	}

	/** Active milliseconds so far (rounded). */
	total(now: number): number {
		this.#advance(now);
		return Math.round(this.#accumulated);
	}

	#advance(now: number): void {
		if (now <= this.#cursor) return;
		if (this.#visible) {
			const countedUntil = Math.min(now, this.#lastInteraction + this.idleLimitMs);
			if (countedUntil > this.#cursor) this.#accumulated += countedUntil - this.#cursor;
		}
		this.#cursor = now;
	}
}
