/**
 * Tells the app shell that the API answered 402 SUBSCRIPTION_REQUIRED. Kept
 * apart from `api.ts` (same reason as `forbidden.ts`): the HTTP client must not
 * import the router or the auth store.
 */
type Listener = () => void;

let listener: Listener | null = null;

export function onSubscriptionRequired(next: Listener | null): void {
  listener = next;
}

export function emitSubscriptionRequired(): void {
  listener?.();
}

/** Calls under these prefixes stay open for a restricted store, so they never trigger the redirect. */
export function isSubscriptionExempt(url: string | undefined): boolean {
  return !!url && (url.includes('/auth/') || url.includes('/subscription'));
}
