<script lang="ts">
	import { resolve } from '$app/paths';
	import { isActiveRoute, primaryNavigation } from '#lib/navigation.js';
	import LogoMark from './LogoMark.svelte';

	interface Props {
		/** Current URL pathname, used to mark the active section. */
		pathname: string;
	}

	let { pathname }: Props = $props();
</script>

<header
	class="relative z-30 border-b border-border bg-(--ag-header) backdrop-blur-md backdrop-saturate-150 sm:sticky sm:top-0"
>
	<div
		class="mx-auto flex max-w-5xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
	>
		<a
			href={resolve('/')}
			class="flex items-center gap-2.5 text-lg font-bold tracking-tight text-fg no-underline hover:text-fg"
		>
			<LogoMark class="size-8 drop-shadow-sm" />
			<span>Aural<span class="text-accent">Grid</span></span>
		</a>

		<nav aria-label="Primary">
			<ul class="grid grid-cols-3 gap-1 sm:flex sm:flex-wrap sm:gap-1">
				{#each primaryNavigation as item (item.href)}
					{@const active = isActiveRoute(item.href, pathname)}
					<li>
						<a
							href={resolve(item.href)}
							aria-current={active ? 'page' : undefined}
							class={[
								'block rounded-full px-3.5 py-1.5 text-center text-sm font-medium no-underline transition-colors',
								active
									? 'bg-accent-soft font-semibold text-fg shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--ag-accent)_30%,transparent)]'
									: 'text-muted hover:bg-surface-muted hover:text-fg'
							]}
						>
							{item.label}
						</a>
					</li>
				{/each}
			</ul>
		</nav>
	</div>
</header>
