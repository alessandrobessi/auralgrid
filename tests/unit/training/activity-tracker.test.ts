import { describe, expect, it } from 'vitest';
import { ActivityTracker, DEFAULT_IDLE_LIMIT_MS } from '#lib/training/activity-tracker.js';

describe('ActivityTracker (active practice time)', () => {
	it('counts visible time after an interaction', () => {
		const tracker = new ActivityTracker(0, true);
		expect(tracker.total(0)).toBe(0);
		tracker.interaction(10_000);
		expect(tracker.total(25_000)).toBe(25_000);
	});

	it('excludes hidden time and counts returning to the page as activity', () => {
		const tracker = new ActivityTracker(0, true);
		tracker.setVisible(false, 5_000);
		expect(tracker.total(500_000)).toBe(5_000);
		tracker.setVisible(true, 500_000);
		expect(tracker.total(503_000)).toBe(8_000);
	});

	it('starts paused when the page opens hidden', () => {
		const tracker = new ActivityTracker(0, false);
		expect(tracker.total(60_000)).toBe(0);
		tracker.setVisible(true, 60_000);
		expect(tracker.total(61_000)).toBe(1_000);
	});

	it('caps idle time at the limit after the last interaction', () => {
		const tracker = new ActivityTracker(0, true);
		expect(tracker.total(10 * 60_000)).toBe(DEFAULT_IDLE_LIMIT_MS);
		tracker.interaction(10 * 60_000);
		expect(tracker.total(10 * 60_000 + 30_000)).toBe(DEFAULT_IDLE_LIMIT_MS + 30_000);
	});

	it('gives the same total however often it is sampled', () => {
		const sampled = new ActivityTracker(0, true, 1_000);
		const once = new ActivityTracker(0, true, 1_000);
		for (let t = 0; t <= 5_000; t += 100) sampled.total(t);
		sampled.interaction(5_000);
		once.interaction(5_000);
		expect(sampled.total(5_500)).toBe(once.total(5_500));
	});

	it('ignores clocks that go backwards', () => {
		const tracker = new ActivityTracker(1_000, true);
		expect(tracker.total(2_000)).toBe(1_000);
		expect(tracker.total(1_500)).toBe(1_000);
	});
});
