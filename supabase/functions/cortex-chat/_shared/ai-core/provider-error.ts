/**
 * Runtime-portable provider transport error.
 * Adapters may attach a retry delay when the upstream supplies Retry-After.
 */
export class ProviderRequestError extends Error {
  readonly retryAfterMs?: number;

  constructor(message: string, retryAfterMs?: number) {
    super(message);
    this.name = "ProviderRequestError";
    this.retryAfterMs = Number.isFinite(retryAfterMs) && (retryAfterMs ?? 0) > 0
      ? Math.ceil(retryAfterMs as number)
      : undefined;
  }
}
