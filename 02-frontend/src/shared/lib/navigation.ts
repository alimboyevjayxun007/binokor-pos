/** Full-page navigation to an external address (Payme checkout). Separate so tests can replace it. */
export function redirectTo(url: string): void {
  window.location.assign(url);
}
