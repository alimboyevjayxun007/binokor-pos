/**
 * Tells the auth layer that the API answered 403. Kept apart from `api.ts` so
 * the HTTP client does not import the auth store (which imports the client).
 */
type Listener = () => void;

let listener: Listener | null = null;

export function onForbidden(next: Listener): void {
  listener = next;
}

export function emitForbidden(): void {
  listener?.();
}
