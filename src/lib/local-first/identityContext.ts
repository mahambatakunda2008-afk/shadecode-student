import { getRememberedUserId } from "./identity";
import { localFirstStore } from "./store";
import { getActiveWorkspaceId } from "./workspaceIdentity";

const LEARNER_PROFILE_KEY = "shadecode:active-learner-profile-id";

export interface LocalIdentityContext {
  /** Stable installation identity used for local operation ordering. */
  deviceId: string | null;
  /** Local data ownership boundary. Never proves remote account ownership. */
  workspaceId: string | null;
  /** Optional learner/persona identity, distinct from device and account. */
  learnerProfileId: string | null;
  /** Remembered account hint only. Remote authorization must use a verified server session. */
  accountId: string | null;
}

export interface LocalIdentityResolvers {
  getDeviceId: () => Promise<string>;
  getWorkspaceId: () => string | null;
  getLearnerProfileId: () => string | null;
  getAccountId: () => string | null;
}

function readLearnerProfileId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const value = window.localStorage.getItem(LEARNER_PROFILE_KEY);
    return value?.trim() || null;
  } catch {
    return null;
  }
}

/** Stores a local profile reference. It is not an authentication credential. */
export function rememberActiveLearnerProfile(profileId: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (profileId?.trim()) window.localStorage.setItem(LEARNER_PROFILE_KEY, profileId.trim());
    else window.localStorage.removeItem(LEARNER_PROFILE_KEY);
  } catch {
    // Local identity remains usable even when profile metadata cannot be persisted.
  }
}

export function getRememberedLearnerProfileId(): string | null {
  return readLearnerProfileId();
}

/**
 * Resolves the four identity dimensions without conflating them.
 * A missing device database yields null rather than inventing an identity.
 */
export async function resolveLocalIdentity(
  overrides: Partial<LocalIdentityResolvers> = {},
): Promise<LocalIdentityContext> {
  const getDeviceId = overrides.getDeviceId ?? (() => localFirstStore.deviceId());
  const getWorkspaceId = overrides.getWorkspaceId ?? getActiveWorkspaceId;
  const getLearnerProfileId = overrides.getLearnerProfileId ?? readLearnerProfileId;
  const getAccountId = overrides.getAccountId ?? getRememberedUserId;

  let deviceId: string | null = null;
  try {
    const value = await getDeviceId();
    deviceId = value?.trim() || null;
  } catch {
    // Storage capability is reported as unavailable, not silently replaced.
  }

  return {
    deviceId,
    workspaceId: getWorkspaceId(),
    learnerProfileId: getLearnerProfileId(),
    accountId: getAccountId(),
  };
}
