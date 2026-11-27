import { describe, expect, it } from 'vitest';
import { isActiveRoute, primaryNavigation } from '#lib/navigation.js';

describe('primaryNavigation', () => {
	it('lists the sections defined in the product specification, in order', () => {
		expect(primaryNavigation.map((item) => item.label)).toEqual([
			'Overview',
			'Train',
			'Statistics',
			'History',
			'Library',
			'Settings'
		]);
	});

	it('uses unique, absolute paths', () => {
		const hrefs = primaryNavigation.map((item) => item.href);
		expect(new Set(hrefs).size).toBe(hrefs.length);
		for (const href of hrefs) {
			expect(href.startsWith('/')).toBe(true);
			if (href !== '/') expect(href.endsWith('/')).toBe(false);
		}
	});
});

describe('isActiveRoute', () => {
	it('matches the root entry only on the root path', () => {
		expect(isActiveRoute('/', '/')).toBe(true);
		expect(isActiveRoute('/', '/train')).toBe(false);
	});

	it('matches a section and its nested routes', () => {
		expect(isActiveRoute('/train', '/train')).toBe(true);
		expect(isActiveRoute('/train', '/train/')).toBe(true);
		expect(isActiveRoute('/train', '/train/intervals')).toBe(true);
	});

	it('does not match sibling paths that share a prefix', () => {
		expect(isActiveRoute('/train', '/trainer')).toBe(false);
		expect(isActiveRoute('/history', '/statistics')).toBe(false);
	});

	it('marks exactly one primary entry as active for every primary route', () => {
		for (const { href } of primaryNavigation) {
			const active = primaryNavigation.filter((item) => isActiveRoute(item.href, href));
			expect(active).toEqual([expect.objectContaining({ href })]);
		}
	});
});
