<script lang="ts">
	import { resolve } from '$app/paths';
	import { isActiveRoute, primaryNavigation } from '#lib/navigation.js';

	interface Props {
		/** Current URL pathname, used to mark the active section. */
		pathname: string;
	}

	let { pathname }: Props = $props();
</script>

<header class="border-b border-border bg-surface">
	<div
		class="mx-auto flex max-w-5xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
	>
		<a
			href={resolve('/')}
			class="flex items-center gap-2 font-semibold text-fg no-underline hover:text-fg"
		>
			<svg aria-hidden="true" viewBox="0 0 16 16" class="size-5" fill="currentColor">
				<rect x="1" y="1" width="6" height="6" rx="1" class="text-accent" />
				<rect x="9" y="1" width="6" height="6" rx="1" opacity="0.45" />
				<rect x="1" y="9" width="6" height="6" rx="1" opacity="0.45" />
				<rect x="9" y="9" width="6" height="6" rx="1" class="text-accent" />
			</svg>
			<span>AuralGrid</span>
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
								'block rounded-md px-3 py-2 text-center text-sm font-medium no-underline',
								active
									? 'bg-accent-soft font-semibold text-fg'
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
