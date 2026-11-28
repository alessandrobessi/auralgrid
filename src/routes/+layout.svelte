<script lang="ts">
	import '../app.css';
	import favicon from '#lib/assets/favicon.svg';
	import LogoMark from '#lib/components/ui/LogoMark.svelte';
	import SiteHeader from '#lib/components/ui/SiteHeader.svelte';
	import { page } from '$app/state';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();

	// Keep <html data-theme> in sync after the settings change without a full reload.
	$effect(() => {
		document.documentElement.dataset.theme = data.settings.theme;
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<a
	href="#main-content"
	class="sr-only rounded-md bg-surface px-3 py-2 text-fg focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50"
>
	Skip to content
</a>

<div class="flex min-h-screen flex-col">
	<SiteHeader pathname={page.url.pathname} />

	<main id="main-content" tabindex="-1" class="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
		{@render children()}
	</main>

	<footer class="border-t border-border">
		<div
			class="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-5 text-sm text-muted"
		>
			<p class="flex items-center gap-2">
				<LogoMark class="size-5" />
				AuralGrid — private, single-user instance.
			</p>
			<p>Training data stays on this server.</p>
		</div>
	</footer>
</div>
