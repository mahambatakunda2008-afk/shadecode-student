package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Test

class NativeLiveCaptionsTest {
    @Test fun appendsNewCaptionWithoutRepeatingOverlappingWords() {
        assertEquals(
            "The force is equal to mass times acceleration",
            appendNativeCaption(
                "The force is equal to mass times",
                "mass times acceleration",
            ),
        )
    }

    @Test fun doesNotAppendTheSamePhraseTwice() {
        assertEquals(
            "This is Newton's second law",
            appendNativeCaption(
                "This is Newton's second law",
                "this is Newton's second law",
            ),
        )
    }

    @Test fun normalizesWhitespaceAndIgnoresBlankPhrases() {
        assertEquals(
            "A straight line has a constant gradient",
            appendNativeCaption("A straight line", "  has   a constant gradient  "),
        )
        assertEquals("Existing caption", appendNativeCaption("Existing caption", "  "))
    }

    @Test fun appendsASeparatePhraseWhenThereIsNoOverlap() {
        assertEquals(
            "The experiment is complete. Record the result.",
            appendNativeCaption("The experiment is complete.", "Record the result."),
        )
    }
}
