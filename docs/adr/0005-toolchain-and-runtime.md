# ADR 0005 — Toolchain, runtime, and project conventions

- Status: Accepted
- Date: 2026-11-27
- Roadmap references: §0, §2.1, §2.3, §13.4

## Context

The roadmap requires current, supported tooling, a pinned Node LTS, one package manager, and
verification of APIs against the installed versions rather than assumptions. The project was
bootstrapped on 2026-11-27.

## Decision

- **Scaffolding:** `npx sv@1.7.1 create --template minimal --types ts --add prettier eslint
vitest="usages:unit" playwright="demo:no" tailwindcss="plugins:none"
sveltekit-adapter="adapter:node" --install npm`. Generated in an empty directory and copied in,
  so the existing repository and `docs/` were not overwritten.
- **Versions installed** (see `package-lock.json` for exact resolutions): SvelteKit 3.4, Svelte 5.59,
  Vite 8.4, TypeScript 6.0, Vitest 5.1, Playwright 1.65, Tailwind CSS 4.3, ESLint 10,
  `@sveltejs/adapter-node` 6.0.
- **Node:** pinned to **24.22.3** (LTS "Krypton") in `.nvmrc`; `engines` allows `>=24.0.0 <25`, and
  `.npmrc` sets `engine-strict=true`. On the bootstrap date Node 26 was the newest (Active) LTS and
  Node 24 was in Maintenance LTS (end of life April 2028). Node 24 was chosen for its longer ecosystem
  maturity (native modules such as SQLite drivers publish prebuilt binaries for it). SvelteKit 3.4
  requires Node `>=22.17`; Vitest 5 supports `^22.12 || ^24 || >=26`. Revisit before v1.0.
- **Package manager:** npm (11.x, bundled with Node 24) with a committed `package-lock.json`.
  npm 11 blocks dependency install scripts unless approved in `package.json#allowScripts`.
  `fsevents` is explicitly denied (it ships a prebuilt binary; its implicit `node-gyp` script is
  unnecessary). Any future native dependency must be reviewed and approved there.
- **Adapter:** `@sveltejs/adapter-node` from the start, because the deployment target is a
  long-running Node server (roadmap §2.1); it also makes `npm run build && npm start` meaningful
  locally. Docker and deployment hardening remain in M12.
- **Configuration file:** SvelteKit 3 accepts its options through the `sveltekit()` Vite plugin;
  the project has no `svelte.config.js`.
- **Imports:** SvelteKit 3 removed the `$lib` alias in favour of Node subpath imports. The project
  maps `#lib/*` to `./src/lib/*` in `package.json#imports`. TypeScript does not add extensions to
  subpath imports, so imports of TypeScript modules use the `.js` extension
  (`#lib/navigation.js`); Svelte components and assets use their real extension. Wherever the
  roadmap says `$lib/...`, read `#lib/...`. The server-only guard still applies to
  `src/lib/server/`.
- **Links:** internal links use `resolve()` from `$app/paths` (enforced by
  `svelte/no-navigation-without-resolve`); navigation entries are typed with the generated
  `RouteId`, so linking to a non-existent route fails type checking.
- **Styling:** Tailwind CSS 4 with theme tokens defined as CSS custom properties in `src/app.css`
  and exposed to Tailwind with `@theme inline`. Light/dark follow the system preference, and
  `data-theme` on `<html>` can force either theme.
- **Tests:** Vitest project `unit` runs `tests/unit/**`. Playwright runs `tests/e2e/**/*.e2e.ts`
  against the production build in Chromium, Firefox, WebKit, and a mobile Chromium profile.
  Integration tests (`tests/integration`, `npm run test:integration`) and `npm run db:migrate` are
  introduced with the database in M03, not as empty placeholders.
- **CI:** GitHub Actions (`actions/checkout@v7`, `actions/setup-node@v7`,
  `actions/upload-artifact@v7`) with a checks job and a browser-test job.

## Consequences

- Contributors must use Node 24 (`fnm use` / `nvm use` reads `.nvmrc`); npm refuses to install on
  other majors.
- `docs/ROADMAP.md` is excluded from Prettier so the maintainer-authored specification is kept
  exactly as provided.
