/**
 * Runtime-portable provider policy primitives.
 *
 * Keep this module free of Node, Next.js, Supabase, environment, and Student
 * application imports so the same policy can be used by Node and Deno runtimes.
 */

/** Parse Retry-After delta-seconds or HTTP-date into a positive millisecond delay. */
export function parseRetryAfterMs(value: string | null, now = Date.now()): number | undefined {
  if (!value?.trim()) return undefined;
  const header = value.trim();
  if (/^\d+(?:\.\d+)?$/.test(header)) {
    const milliseconds = Number(header) * 1000;
    return Number.isFinite(milliseconds) && milliseconds > 0 ? Math.ceil(milliseconds) : undefined;
  }
  const timestamp = Date.parse(header);
  if (!Number.isFinite(timestamp)) return undefined;
  const milliseconds = timestamp - now;
  return milliseconds > 0 ? milliseconds : undefined;
}

/** Build the deterministic Groq model fallback list from an optional server config value. */
export function buildGroqModelChain(override?: string): string[] {
  const defaults = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"];
  const first = override?.trim();
  return first ? [first, ...defaults.filter((model) => model !== first)] : defaults;
}
