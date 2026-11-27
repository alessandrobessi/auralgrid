/**
 * Measures active foreground time (roadmap §4.3 "Response time"): starts when the first playback
 * completes, keeps running through replays, and excludes time while the document is hidden.
 * Uses an injected monotonic clock (`performance.now` in the browser).
 */
export class ActiveTimer {
	#accumulated = 0;
	#runningSince: number | null = null;
	#started = false;

	get started(): boolean {
		return this.#started;
	}

	/** Starts timing. If the page is hidden, timing begins paused. */
	start(now: number, visible = true): void {
		this.#accumulated = 0;
		this.#started = true;
		this.#runningSince = visible ? now : null;
	}

	pause(now: number): void {
		if (this.#runningSince === null) return;
		this.#accumulated += Math.max(0, now - this.#runningSince);
		this.#runningSince = null;
	}

	resume(now: number): void {
		if (!this.#started || this.#runningSince !== null) return;
		this.#runningSince = now;
	}

	/** Elapsed active milliseconds (rounded), or null if timing never started. */
	elapsed(now: number): number | null {
		if (!this.#started) return null;
		const running = this.#runningSince === null ? 0 : Math.max(0, now - this.#runningSince);
		return Math.round(this.#accumulated + running);
	}

	reset(): void {
		this.#accumulated = 0;
		this.#runningSince = null;
		this.#started = false;
	}
}
