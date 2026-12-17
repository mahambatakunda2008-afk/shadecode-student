package com.shadecode.student

/**
 * Compatibility facade while callers are migrated incrementally.
 * Canonical matching logic lives in the shared Kotlin module.
 */
object NativeSubjectMatcher {
    fun key(value: String): String =
        com.shadecode.student.NativeSubjectMatcherShared.key(value)

    fun matchesAny(subject: String, allowedSubjects: Collection<String>): Boolean =
        com.shadecode.student.NativeSubjectMatcherShared.matchesAny(subject, allowedSubjects)
}
