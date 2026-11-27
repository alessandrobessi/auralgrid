/**
 * Static checks of module boundaries (roadmap §2.2, ADR 0003, ADR 0004).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..', '..');

function sourceFiles(dir: string): string[] {
	return readdirSync(join(root, dir), { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile() && /\.(ts|js|svelte)$/.test(entry.name))
		.map((entry) => relative(root, join(entry.parentPath, entry.name)));
}

function importsOf(file: string): string[] {
	const source = readFileSync(join(root, file), 'utf8');
	const specifiers = [
		...source.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g),
		...source.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g),
		...source.matchAll(/^\s*import\s+['"]([^'"]+)['"]/gm)
	];
	return specifiers.map((match) => match[1]);
}

describe('pure core modules (src/lib/core)', () => {
	const files = sourceFiles('src/lib/core');

	it('exist', () => {
		expect(files.length).toBeGreaterThan(0);
	});

	it('import only other core modules', () => {
		const violations = files.flatMap((file) =>
			importsOf(file)
				.filter((specifier) => {
					if (specifier.startsWith('#lib/core/')) return false;
					if (!specifier.startsWith('.')) return true;
					const target = relative(root, resolve(root, dirname(file), specifier));
					return !target.startsWith(join('src', 'lib', 'core') + sep);
				})
				.map((specifier) => `${file} imports ${specifier}`)
		);
		expect(violations).toEqual([]);
	});

	it('do not use browser globals', () => {
		for (const file of files) {
			const source = readFileSync(join(root, file), 'utf8');
			expect(source, file).not.toMatch(/\b(window|document|navigator|AudioContext|localStorage)\b/);
		}
	});
});

describe('audio isolation', () => {
	const all = sourceFiles('src');

	it('only the Tone backend imports Tone.js', () => {
		const importers = all.filter((file) => importsOf(file).includes('tone'));
		expect(importers).toEqual(['src/lib/audio/tone-backend.ts']);
	});

	it('the Tone backend is only loaded through a dynamic import in the browser entry point', () => {
		const importers = all.filter((file) =>
			importsOf(file).some((specifier) => specifier.includes('tone-backend'))
		);
		expect(importers).toEqual(['src/lib/audio/browser.ts']);
		const source = readFileSync(join(root, 'src/lib/audio/browser.ts'), 'utf8');
		expect(source).toMatch(/import\(\s*['"]\.\/tone-backend\.js['"]\s*\)/);
		expect(source).not.toMatch(/from\s+['"]\.\/tone-backend/);
	});

	it('server-only code never imports audio modules', () => {
		const violations = all
			.filter((file) => file.includes('/server/') || /\.server\.(ts|js)$/.test(file))
			.flatMap((file) =>
				importsOf(file)
					.filter((specifier) => /audio|^tone$/.test(specifier))
					.map((specifier) => `${file} imports ${specifier}`)
			);
		expect(violations).toEqual([]);
	});
});
