/**
 * Fast authored-curriculum recovery is available whenever a cloud account
 * session cannot be used. Authentication enables account sync; it does not
 * gate access to local learning.
 */
export function shouldUseFastVerifiedCurriculumRecovery(input: {
  online: boolean;
  hasSessionToken: boolean;
}): boolean {
  return !input.online || !input.hasSessionToken;
}
