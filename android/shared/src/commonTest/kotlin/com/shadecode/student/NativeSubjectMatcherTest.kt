package com.shadecode.student

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class NativeSubjectMatcherTest {
    @Test
    fun aliasesResolveToCanonicalSubjects() {
        assertEquals("mathematics", NativeSubjectMatcher.key(" Maths "))
        assertEquals("computer-science", NativeSubjectMatcher.key("Coding"))
        assertEquals("ict", NativeSubjectMatcher.key("Information Technology"))
    }

    @Test
    fun matchingIsExactRatherThanSubstringBased() {
        assertTrue(NativeSubjectMatcher.matchesAny("Mathematics", listOf("Maths")))
        assertFalse(NativeSubjectMatcher.matchesAny("Mathematics", listOf("Additional Mathematics")))
        assertFalse(NativeSubjectMatcher.matchesAny("", listOf("Mathematics")))
    }
}
