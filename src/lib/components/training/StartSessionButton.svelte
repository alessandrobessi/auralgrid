<!--
	Starts a session with a given configuration through the ordinary sessions API and opens it.
	One idempotency key per button instance, so a double click opens one session.
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/ui/Icon.svelte';
	import type { ExerciseConfig } from '#lib/core/exercises/types.js';
	import { createTrainingApi } from '#lib/training/api.js';

	interface Props {
		config: ExerciseConfig;
		label: string;
		/** Accessible name when the visible label is not specific enough. */
		ariaLabel?: string;
		variant?: 'primary' | 'secondary';
	}

	let { config, label, ariaLabel, variant = 'primary' }: Props = $props();

	const requestId = crypto.randomUUID();
	let starting = $state(false);
	let message = $state<string | null>(null);

	async function start() {
		starting = true;
		message = null;
		try {
			const session = await createTrainingApi().createSession(requestId, config);
			await goto(resolve('/sessions/[id]', { id: session.id }));
		} catch {
			message = 'The session could not be started. Try again.';
		} finally {
			starting = false;
		}
	}
</script>

<button
	type="button"
	class={['btn', variant === 'primary' ? 'btn-primary' : 'btn-secondary']}
	disabled={starting}
	aria-label={ariaLabel}
	onclick={start}
>
	<Icon name="play" />
	{starting ? 'Starting…' : label}
</button>
{#if message}<p role="alert" class="mt-2 text-sm text-danger">{message}</p>{/if}
