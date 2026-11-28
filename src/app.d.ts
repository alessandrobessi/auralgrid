// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		interface Error {
			message: string;
			/** Matches the server log entry of an unexpected error (AG-024). */
			reference?: string;
		}
		interface Locals {
			/** The local profile, resolved by the server; never chosen by the client. */
			userId: string;
		}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};
