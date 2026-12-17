package com.shadecode.student

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class NativeSubjectMatcherTest {
    @Test
    fun aliasesResolveToCanonicalSubjects() {
        assertEquals("mathematics", NativeSubjectMatcherShared.key(" Maths "))
        assertEquals("computer-science", NativeSubjectMatcherShared.key("Coding"))
        assertEquals("ict", NativeSubjectMatcherShared.key("Information Technology"))
    }

    @Test
    fun matchingIsExactRatherThanSubstringBased() {
        assertTrue(NativeSubjectMatcherShared.matchesAny("Mathematics", listOf("Maths")))
        assertFalse(NativeSubjectMatcherShared.matchesAny("Mathematics", listOf("Additional Mathematics")))
        assertFalse(NativeSubjectMatcherShared.matchesAny("", listOf("Mathematics")))
    }
}
