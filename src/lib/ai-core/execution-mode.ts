/**
 * Shared execution-mode contract for every TypeScript intelligence adapter.
 *
 * Keep these values stable across browser, server and API boundaries:
 * - auto: the orchestrator may choose local, cloud or hybrid execution.
 * - local-only: never invoke a hosted model or remote fallback.
 * - cloud-only: never invoke an on-device/browser-local model.
 */
export const EXECUTION_MODES = ["auto", "local-only", "cloud-only"] as const;

export type ExecutionMode = (typeof EXECUTION_MODES)[number];

export function isExecutionMode(value: unknown): value is ExecutionMode {
  return typeof value === "string" &&
    (EXECUTION_MODES as readonly string[]).includes(value);
}

/** Fail closed to auto only when a preference is absent; reject malformed values. */
export function parseExecutionMode(value: unknown): ExecutionMode | null {
  if (value === undefined || value === null || value === "") return "auto";
  return isExecutionMode(value) ? value : null;
}
