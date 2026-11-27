/**
 * Primary application navigation.
 *
 * Pure module: no Svelte, browser, or server imports, so it can be unit-tested and shared
 * between the layout and any future navigation surfaces. The `PageRouteId` import is type-only
 * and erased at build time; it makes a link to a non-existent route a type error.
 */

import type { PageRouteId } from '$app/types';

/** Page routes without parameters (e.g. `/train`, not `/sessions/[id]`). */
export type StaticPageRoute = Exclude<PageRouteId, `${string}[${string}`>;

export interface NavItem {
	/** Route without parameters, without a trailing slash (except the root). */
	readonly href: StaticPageRoute;
	readonly label: string;
}

export const primaryNavigation: readonly NavItem[] = [
	{ href: '/', label: 'Overview' },
	{ href: '/train', label: 'Train' },
	{ href: '/statistics', label: 'Statistics' },
	{ href: '/history', label: 'History' },
	{ href: '/library', label: 'Library' },
	{ href: '/settings', label: 'Settings' }
];

/**
 * Whether a navigation entry should be marked as the current section.
 *
 * The root entry matches only the root path; other entries also match nested routes
 * (e.g. `/train/intervals` activates `/train`) but not sibling prefixes (`/trainer`).
 */
export function isActiveRoute(href: string, pathname: string): boolean {
	const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
	if (href === '/') return normalized === '/';
	return normalized === href || normalized.startsWith(`${href}/`);
}
