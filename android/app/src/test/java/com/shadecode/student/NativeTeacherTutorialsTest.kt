package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeTeacherTutorialsTest {
    @Test fun summaryParserOnlyReturnsTheSelectedSubjectAndValidIds() {
        val summaries = parseNativeTeacherTutorialSummaries(
            """[
              {"id":"11111111-1111-4111-8111-111111111111","title":"Forces","subject":"Physics","topic":"Motion","summary":"Vectors","version":2,"published_at":"2026-12-17T10:00:00Z"},
              {"id":"22222222-2222-4222-8222-222222222222","title":"Algebra","subject":"Mathematics","version":1,"published_at":"2026-12-16T10:00:00Z"},
              {"id":"not-a-uuid","title":"Bad","subject":"Physics"}
            ]""",
            "Physics",
        )

        assertEquals(1, summaries.size)
        assertEquals("Forces", summaries.single().title)
        assertEquals("11111111-1111-4111-8111-111111111111", summaries.single().id)
        assertEquals(2, summaries.single().version)
    }

    @Test fun detailParserKeepsTextAndNativeVectorBlocksForOfflineReading() {
        val lesson = parseNativeTeacherTutorialDetail(
            """[
              {
                "id":"11111111-1111-4111-8111-111111111111",
                "author_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
                "title":"Force diagrams",
                "subject":"Physics",
                "topic":"Forces",
                "summary":"Representing forces",
                "published_at":"2026-12-17T10:00:00Z",
                "version":3,
                "blocks":[
                  {"id":"a","type":"text","title":"What is a force?","content":"A force is a push or pull.","visual":{"preset":"forces"}},
                  {"id":"b","type":"graph","title":"Force vector","content":"The arrow shows direction.","data":{"points":[]},"visual":{"width":100,"height":60,"description":"Force to the right","elements":[{"id":"force","type":"arrow","points":[{"x":10,"y":30},{"x":90,"y":30}],"label":"F"}]},"caption":"The arrow points right."},
                  {"id":"c","type":"image","title":"Photo","storagePath":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/11111111-1111-4111-8111-111111111111/photo.png","alt":"A photo","caption":"Force experiment"}
                ]
              }
            ]""",
            "Physics",
            "subject-physics",
        )

        assertNotNull(lesson)
        assertEquals("local:teacher-tutorial:11111111-1111-4111-8111-111111111111", lesson?.id)
        assertEquals("subject-physics", lesson?.subjectId)
        assertEquals(3, lesson?.teacherTutorialVersion)
        val blocks = parseNativeLessonBlocks(lesson!!.blocksJson)
        assertEquals(3, blocks.size)
        assertEquals("A force is a push or pull.", blocks[0].content)
        assertTrue(blocks[0].visual?.elements?.any { it.id == "body" } == true)
        assertNotNull(blocks[1].visual)
        assertEquals("The arrow points right.", blocks[1].caption)
        assertEquals("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/11111111-1111-4111-8111-111111111111/photo.png", blocks[2].mediaPath)
        assertEquals("A photo", blocks[2].altText)
        assertEquals("Force experiment", blocks[2].caption)
    }


    @Test fun detailParserDoesNotPretendUnsupportedMediaIsReadableContent() {
        val json = """[{"id":"11111111-1111-4111-8111-111111111111","title":"Video only","subject":"Physics","blocks":[{"type":"video","provider":"youtube","providerId":"abcdefghijk"}]}]"""
        assertEquals(null, parseNativeTeacherTutorialDetail(json, "Physics", "subject-physics"))
    }

    @Test fun detailParserRejectsAChangedOrUnauthorizedSubject() {
        val json = """[{"id":"11111111-1111-4111-8111-111111111111","title":"Algebra","subject":"Mathematics","blocks":[{"type":"text","content":"Only for maths."}]}]"""
        assertEquals(null, parseNativeTeacherTutorialDetail(json, "Physics", "subject-physics"))
    }

    @Test fun teacherTutorialIdsRemainLocalAndDoNotLookCloudBacked() {
        assertTrue(isNativeTeacherTutorialId("local:teacher-tutorial:11111111-1111-4111-8111-111111111111"))
        assertFalse(isNativeTeacherTutorialId("local:lesson:123"))
    }

    @Test fun teacherMediaPathsMustBelongToTheTutorialAndUseSupportedImageTypes() {
        val author = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
        val tutorial = "11111111-1111-4111-8111-111111111111"
        assertTrue(isSafeNativeTeacherMediaPath("$author/$tutorial/diagram.webp", author, tutorial))
        assertFalse(isSafeNativeTeacherMediaPath("$author/$tutorial/../../private.png", author, tutorial))
        assertFalse(isSafeNativeTeacherMediaPath("$author/22222222-2222-4222-8222-222222222222/diagram.png", author, tutorial))
        assertFalse(isSafeNativeTeacherMediaPath("$author/$tutorial/recording.mp4", author, tutorial))
        assertFalse(isSafeNativeTeacherMediaObjectPath("https://example.com/image.png"))
    }
}
