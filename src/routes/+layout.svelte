<script lang="ts">
	import '../app.css';
	import favicon from '#lib/assets/favicon.svg';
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
		<p class="mx-auto max-w-5xl px-4 py-4 text-sm text-muted">
			AuralGrid — private, single-user instance. Training data stays on this server.
		</p>
	</footer>
</div>
