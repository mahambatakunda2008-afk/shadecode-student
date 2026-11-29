package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeLessonSyncTest {
    @Test fun onlyCanonicalCloudIdsCanBeQueued() {
        assertTrue(isCloudBackedNativeLessonId("550e8400-e29b-41d4-a716-446655440000"))
        assertFalse(isCloudBackedNativeLessonId("local:gguf:550e8400-e29b-41d4-a716-446655440000"))
        assertFalse(isCloudBackedNativeLessonId("550e8400-e29b-41d4-a716-44665544000"))
        assertFalse(isCloudBackedNativeLessonId(""))
    }

    @Test fun normalizesNativeDifficultyToDatabaseConstraint() {
        assertEquals("easy", normalizeNativeLessonDifficulty(" easy "))
        assertEquals("medium", normalizeNativeLessonDifficulty("adaptive"))
        assertEquals("hard", normalizeNativeLessonDifficulty("HARD"))
    }

    @Test fun createsStableLessonSyncPayloadWithoutProgress() {
        val lesson = NativeLessonEntity(
            id = "550e8400-e29b-41d4-a716-446655440000",
            subjectId = "550e8400-e29b-41d4-a716-446655440001",
            topic = "Quadratic inequalities",
            title = "Quadratic inequalities",
            description = "A complete lesson",
            difficulty = "adaptive",
            blocksJson = """[{"type":"concept","content":"A substantive explanation of the concept."}]""",
            progress = 0.63f,
        )
        val payload = buildNativeLessonSyncPayload(lesson)
        assertEquals(lesson.id, payload.id)
        assertEquals(lesson.subjectId, payload.subjectId)
        assertEquals("medium", payload.difficulty)
        assertTrue(payload.blocksJson.contains("substantive explanation"))
    }

    @Test fun refusesLocalIdsAndEmptyLessonContent() {
        val local = NativeLessonEntity(
            id = "local:gguf:lesson",
            subjectId = "550e8400-e29b-41d4-a716-446655440001",
            topic = "Topic",
            title = "Topic",
            description = "",
            difficulty = "medium",
            blocksJson = """[{"type":"concept","content":"A substantive explanation."}]""",
            progress = 0f,
        )
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            buildNativeLessonSyncPayload(local)
        }
        val empty = local.copy(
            id = "550e8400-e29b-41d4-a716-446655440000",
            blocksJson = "[]",
        )
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            buildNativeLessonSyncPayload(empty)
        }
    }

    @Test fun convertsProgressToDatabasePercentage() {
        assertEquals(0, nativeLessonProgressToDatabasePercentage(-0.2f))
        assertEquals(43, nativeLessonProgressToDatabasePercentage(0.425f))
        assertEquals(100, nativeLessonProgressToDatabasePercentage(1.2f))
    }
}
