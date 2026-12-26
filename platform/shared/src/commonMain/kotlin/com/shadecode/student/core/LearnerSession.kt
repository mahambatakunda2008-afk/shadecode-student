package com.shadecode.student.core

/**
 * Authentication state exposed to platform UI without exposing access or refresh tokens.
 * A signed-in state carries only the learner identity needed to scope local data.
 */
sealed interface LearnerSessionState {
    data object Restoring : LearnerSessionState
    data object SignedOut : LearnerSessionState
    data class SignedIn(val learner: LearnerIdentity) : LearnerSessionState
    data class Unavailable(val reason: SessionUnavailableReason) : LearnerSessionState
}

enum class SessionUnavailableReason {
    NETWORK,
    CONFIGURATION,
    EXPIRED,
    INVALID_CREDENTIALS,
    UNKNOWN,
}

/**
 * Platform-specific implementations own the authentication protocol and credential storage.
 *
 * Implementations must:
 * - never persist passwords;
 * - keep refresh credentials in an OS-protected credential store, not LocalLearningStore;
 * - never expose or log access/refresh tokens;
 * - verify the authenticated learner identity before returning SignedIn;
 * - clear locally held credentials on signOut.
 *
 * The shared domain deliberately does not prescribe a credential-storage mechanism:
 * Android and Windows must use their respective secure platform facilities.
 */
interface LearnerSessionProvider {
    suspend fun currentState(): LearnerSessionState
    suspend fun signIn(email: String, password: String): LearnerSessionState
    suspend fun signOut()
}
