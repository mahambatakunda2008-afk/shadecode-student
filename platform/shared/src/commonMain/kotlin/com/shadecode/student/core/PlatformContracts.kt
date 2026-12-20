package com.shadecode.student.core

/** Cross-platform learner identity. Keep this free of Android, Compose and backend types. */
data class LearnerIdentity(val id: String, val displayName: String) {
    init {
        require(id.isNotBlank()) { "Learner id must not be blank" }
        require(displayName.isNotBlank()) { "Display name must not be blank" }
    }
}

/** Internet reachability is not the same as service availability. */
enum class ConnectivityState { ONLINE, OFFLINE, UNKNOWN }

/** A local-first operation awaiting remote acknowledgement. */
data class PendingOperation(
    val id: String,
    val learnerId: String,
    val type: String,
    val createdAtEpochMillis: Long,
) {
    init {
        require(id.isNotBlank()) { "Operation id must not be blank" }
        require(learnerId.isNotBlank()) { "Learner id must not be blank" }
        require(type.isNotBlank()) { "Operation type must not be blank" }
        require(createdAtEpochMillis >= 0) { "Creation time cannot be negative" }
    }
}
