package com.shadecode.student

/**
 * Android compatibility facade for the shared canonical subject matcher.
 *
 * Keep this API stable for existing Android features while ensuring Windows
 * and Android use exactly the same subject alias and exact-match rules.
 */
object NativeSubjectMatcher {
    fun key(value: String): String = NativeSubjectMatcherShared.key(value)

    fun matchesAny(subject: String, allowedSubjects: Collection<String>): Boolean =
        NativeSubjectMatcherShared.matchesAny(subject, allowedSubjects)
}
