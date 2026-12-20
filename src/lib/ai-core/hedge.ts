/**
 * Runtime-portable coordinator for a two-provider hedged attempt.
 *
 * The primary starts immediately. If it has not settled by delayMs, the
 * secondary starts and the first non-null result wins. A null result from
 * both attempts resolves to null. The helper does not own cancellation:
 * providers must enforce their own hard timeout.
 */
export type HedgeResult<T> =
  | { kind: "primary"; value: T | null }
  | { kind: "hedged"; value: T | null };

export async function runHedgedAttempts<T>(
  primary: Promise<T | null>,
  startSecondary: (() => Promise<T | null>) | undefined,
  delayMs: number,
): Promise<HedgeResult<T>> {
  if (!Number.isFinite(delayMs) || delayMs < 0) {
    throw new RangeError("Hedge delay must be a finite, non-negative number.");
  }

  if (!startSecondary) {
    return { kind: "primary", value: await primary };
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const delay = new Promise<"delay">(resolve => {
    timer = setTimeout(() => resolve("delay"), delayMs);
  });

  let first: { kind: "primary"; value: T | null } | "delay";
  try {
    first = await Promise.race([
      primary.then(value => ({ kind: "primary" as const, value })),
      delay,
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }

  if (first !== "delay") return first;

  const secondary = startSecondary();
  const value = await new Promise<T | null>(resolve => {
    let pending = 2;
    let settled = false;
    const settle = (result: T | null) => {
      if (settled) return;
      if (result !== null) {
        settled = true;
        resolve(result);
        return;
      }
      pending -= 1;
      if (pending === 0) {
        settled = true;
        resolve(null);
      }
    };
    primary.then(settle, () => settle(null));
    secondary.then(settle, () => settle(null));
  });

  return { kind: "hedged", value };
}
