package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeLessonSyncTest {

    @Test fun snapshotRowsRejectUnreadableOrMisroutedLessonsInsteadOfDroppingThem() {
        val readable = org.json.JSONArray().put(org.json.JSONObject().put("content", "Readable lesson"))
        fun row(blocks: org.json.JSONArray = readable, subject: String = "subject-a", topic: String = "Topic") =
            org.json.JSONObject()
                .put("id", "lesson-a").put("subject_id", subject).put("topic", topic)
                .put("title", "Lesson").put("description", "").put("difficulty", "standard")
                .put("blocks", blocks).put("progress", 0.25)
                .put("updated_at", "2026-12-19T08:00:00Z")

        val parsed = parseNativeLessonSnapshotRow(row(), "subject-a", "Topic")
        assertEquals("lesson-a", parsed.id)
        assertEquals(0.25f, parsed.progress, 0.001f)
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            parseNativeLessonSnapshotRow(row(org.json.JSONArray()), "subject-a", "Topic")
        }
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            parseNativeLessonSnapshotRow(row(subject = "subject-b"), "subject-a", "Topic")
        }
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            parseNativeLessonSnapshotRow(row(topic = "Another topic"), "subject-a", "Topic")
        }
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            parseNativeLessonSnapshotRow(row().put("updated_at", "not-a-timestamp"), "subject-a", "Topic")
        }
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            parseNativeLessonSnapshotRow(row().put("id", org.json.JSONObject.NULL), "subject-a", "Topic")
        }
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            parseNativeLessonSnapshotRow(row().put("subject_id", org.json.JSONObject.NULL), "subject-a", "Topic")
        }
    }

    @Test fun lessonTopicCatalogDeduplicatesAndSortsWithoutBlankEntries() {
        val topics = org.json.JSONArray()
            .put(org.json.JSONObject().put("topic", "Vectors"))
            .put(org.json.JSONObject().put("topic", "Algebra"))
            .put(org.json.JSONObject().put("topic", "Vectors"))
            .put(org.json.JSONObject().put("topic", " "))
            .put(org.json.JSONObject().put("topic", org.json.JSONObject.NULL))
        assertEquals(listOf("Algebra", "Vectors"), parseNativeLessonTopicCatalog(topics))
    }

    @Test fun lessonTopicFilterEncodesReservedCharactersExactlyOnce() {
        assertEquals("&topic=eq.%22Trigonometry%20%26%20Graphs%2FFunctions%22", nativeLessonTopicFilter("Trigonometry & Graphs/Functions"))
        assertFalse(nativeLessonTopicFilter("A+B").contains("%252B"))
    }

    @Test fun topicCatalogCursorEncodesTheWholeStableKeysetExpressionOnce() {
        val encoded = nativeLessonTopicCatalogCursorFilter("Graphs & Functions", "550e8400-e29b-41d4-a716-446655440000")
        val decoded = java.net.URLDecoder.decode(encoded.removePrefix("&or="), Charsets.UTF_8.name())
        assertEquals(
            "(topic.gt.\"Graphs & Functions\",and(topic.eq.\"Graphs & Functions\",id.gt.550e8400-e29b-41d4-a716-446655440000))",
            decoded,
        )
        assertFalse(encoded.contains("%2526"))
    }
    @Test fun coalescesLessonUpdatesAndRetainsDeletionTombstones() {
        val rows = org.json.JSONArray()
            .put(org.json.JSONObject()
                .put("revision", 4).put("lesson_id", "lesson-a").put("deleted", false)
                .put("lesson", org.json.JSONObject()
                    .put("id", "lesson-a").put("subject_id", "subject-a")
                    .put("title", "Older title").put("topic", "Topic")
                    .put("difficulty", "easy").put("progress", 20)
                    .put("updated_at", "2026-12-17T10:00:00Z")
                    .put("blocks", org.json.JSONArray().put(org.json.JSONObject().put("content", "Readable lesson")))))
            .put(org.json.JSONObject()
                .put("revision", 7).put("lesson_id", "lesson-a").put("deleted", false)
                .put("lesson", org.json.JSONObject()
                    .put("id", "lesson-a").put("subject_id", "subject-a")
                    .put("title", "Latest title").put("topic", "Topic")
                    .put("difficulty", "hard").put("progress", 55)
                    .put("updated_at", "2026-12-17T10:05:00Z")
                    .put("blocks", org.json.JSONArray().put(org.json.JSONObject().put("content", "Latest readable lesson")))))
            .put(org.json.JSONObject().put("revision", 9).put("lesson_id", "lesson-gone").put("deleted", true))
        val page = parseNativeLessonChanges(rows, "subject-a", 3)
        assertEquals(9L, page.nextRevision)
        assertEquals(3, page.rowCount)
        assertEquals(1, page.lessons.size)
        assertEquals("Latest title", page.lessons.single().title)
        assertEquals(0.55f, page.lessons.single().progress, 0.001f)
        assertEquals(listOf("lesson-gone"), page.deletedIds)
    }

    @Test fun rejectsChangeFeedPayloadsForAnotherLessonOrSubject() {
        val wrongLesson = org.json.JSONArray()
            .put(org.json.JSONObject()
                .put("revision", 2).put("lesson_id", "lesson-a").put("deleted", false)
                .put("lesson", org.json.JSONObject()
                    .put("id", "lesson-b").put("subject_id", "subject-a")
                    .put("blocks", org.json.JSONArray().put(org.json.JSONObject().put("content", "Readable")))))
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            parseNativeLessonChanges(wrongLesson, "subject-a", 1)
        }

        val wrongSubject = org.json.JSONArray()
            .put(org.json.JSONObject()
                .put("revision", 2).put("lesson_id", "lesson-a").put("deleted", false)
                .put("lesson", org.json.JSONObject()
                    .put("id", "lesson-a").put("subject_id", "subject-b")
                    .put("blocks", org.json.JSONArray().put(org.json.JSONObject().put("content", "Readable")))))
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            parseNativeLessonChanges(wrongSubject, "subject-a", 1)
        }
    }

    @Test fun explicitTombstonesAreDeletesButMissingOrUnreadableUpsertsBlockCursorAdvance() {
        val tombstone = org.json.JSONArray()
            .put(org.json.JSONObject().put("revision", 2).put("lesson_id", "deleted-row")
                .put("deleted", true).put("lesson", org.json.JSONObject.NULL))
        val deletedPage = parseNativeLessonChanges(tombstone, "subject-a", 1)
        assertEquals(2L, deletedPage.nextRevision)
        assertEquals(listOf("deleted-row"), deletedPage.deletedIds)

        val missingPayload = org.json.JSONArray()
            .put(org.json.JSONObject().put("revision", 2).put("lesson_id", "missing-row").put("deleted", false))
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            parseNativeLessonChanges(missingPayload, "subject-a", 1)
        }

        val unreadablePayload = org.json.JSONArray()
            .put(org.json.JSONObject()
                .put("revision", 2).put("lesson_id", "unreadable").put("deleted", false)
                .put("lesson", org.json.JSONObject().put("id", "unreadable")
                    .put("subject_id", "subject-a").put("blocks", org.json.JSONArray())))
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            parseNativeLessonChanges(unreadablePayload, "subject-a", 1)
        }

        val missingIdentity = org.json.JSONArray()
            .put(org.json.JSONObject().put("revision", 2).put("lesson_id", "lesson-a").put("deleted", false)
                .put("lesson", org.json.JSONObject().put("blocks", org.json.JSONArray().put(org.json.JSONObject().put("content", "Readable lesson")))))
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            parseNativeLessonChanges(missingIdentity, "subject-a", 1)
        }

        val missingSubject = org.json.JSONArray()
            .put(org.json.JSONObject().put("revision", 2).put("lesson_id", "lesson-a").put("deleted", false)
                .put("lesson", org.json.JSONObject().put("id", "lesson-a").put("blocks", org.json.JSONArray().put(org.json.JSONObject().put("content", "Readable lesson")))))
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            parseNativeLessonChanges(missingSubject, "subject-a", 1)
        }

        val missingTimestamp = org.json.JSONArray()
            .put(org.json.JSONObject().put("revision", 2).put("lesson_id", "lesson-a").put("deleted", false)
                .put("lesson", org.json.JSONObject().put("id", "lesson-a").put("subject_id", "subject-a")
                    .put("blocks", org.json.JSONArray().put(org.json.JSONObject().put("content", "Readable lesson")))))
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            parseNativeLessonChanges(missingTimestamp, "subject-a", 1)
        }

        val invalidTimestamp = org.json.JSONArray()
            .put(org.json.JSONObject().put("revision", 2).put("lesson_id", "lesson-a").put("deleted", false)
                .put("lesson", org.json.JSONObject().put("id", "lesson-a").put("subject_id", "subject-a")
                    .put("updated_at", "not-a-timestamp")
                    .put("blocks", org.json.JSONArray().put(org.json.JSONObject().put("content", "Readable lesson")))))
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            parseNativeLessonChanges(invalidTimestamp, "subject-a", 1)
        }
    }

    @Test fun rejectsNonMonotonicLessonChangeRevisions() {
        val rows = org.json.JSONArray()
            .put(org.json.JSONObject().put("revision", 4).put("lesson_id", "lesson-a"))
            .put(org.json.JSONObject().put("revision", 4).put("lesson_id", "lesson-b"))
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            parseNativeLessonChanges(rows, "subject-a", 3)
        }
    }

    @Test fun incrementalLessonPageSizeIsBounded() {
        assertEquals(100, NATIVE_LESSON_CHANGE_PAGE_SIZE)
    }

    @Test fun lessonPagingUsesSmallBoundedPagesWithoutATotalRowCeiling() {
        assertEquals(100, NATIVE_LESSON_CHANGE_PAGE_SIZE)
        assertTrue(nativeLessonPackCursorIsValid(50_000L, "2026-12-19T06:00:00Z", "lesson-50000"))
        assertTrue(nativeLessonPackCursorIsValid(1_001L, "2026-12-19T06:00:00Z", "lesson-1001"))
    }

    @Test fun lessonPackCursorMustAdvanceInServerKeysetOrder() {
        assertTrue(nativeLessonPackCursorAdvances(null, null, "2026-12-19T00:00:00Z", "a"))
        assertTrue(nativeLessonPackCursorAdvances("2026-12-19T00:00:00Z", "a", "2026-12-18T23:59:59Z", "z"))
        assertTrue(nativeLessonPackCursorAdvances("2026-12-19T00:00:00Z", "a", "2026-12-19T00:00:00Z", "b"))
        assertFalse(nativeLessonPackCursorAdvances("2026-12-19T00:00:00Z", "a", "2026-12-20T00:00:00Z", "z"))
        assertFalse(nativeLessonPackCursorAdvances("2026-12-19T00:00:00Z", "b", "2026-12-19T00:00:00Z", "a"))
        assertFalse(nativeLessonPackCursorAdvances("2026-12-19T00:00:00Z", "a", "invalid", "z"))
        assertFalse(nativeLessonPackCursorAdvances("2026-12-19T00:00:00Z", "a", "2026-12-18T00:00:00Z", ""))
    }

    @Test fun lessonKeysetCursorHandlesTimestampTiesWithoutOffsetPaging() {
        val filter = java.net.URLDecoder.decode(
            nativeLessonKeysetFilter("2026-12-17T10:15:30.123+00:00", "550e8400-e29b-41d4-a716-446655440000").removePrefix("&or="),
            Charsets.UTF_8.name(),
        )
        assertEquals(
            "(updated_at.lt.2026-12-17T10:15:30.123+00:00,and(updated_at.eq.2026-12-17T10:15:30.123+00:00,id.gt.550e8400-e29b-41d4-a716-446655440000))",
            filter,
        )
        assertFalse(nativeLessonKeysetFilter("2026-12-17T10:15:30.123+00:00", "lesson-id").contains("%252B"))
    }

    @Test fun parsesServerLessonTimestampsAndUsesFallbackForInvalidValues() {
        assertEquals(1_767_225_600_000L, nativeLessonUpdatedAtMillis("2026-01-01T00:00:00Z", -1L))
        assertEquals(42L, nativeLessonUpdatedAtMillis("not-a-timestamp", 42L))
    }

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

    @Test fun selectivePackScanMustMatchManifestRowCount() {
        assertTrue(nativeLessonManifestCountMatches(12L, 12L))
        assertTrue(nativeLessonManifestCountMatches(0L, 0L))
        assertTrue(nativeLessonManifestCountMatches(50_000L, 50_000L))
        assertFalse(nativeLessonManifestCountMatches(11L, 12L))
        assertFalse(nativeLessonManifestCountMatches(-1L, 0L))
        assertFalse(nativeLessonManifestCountMatches(1, -1L))
    }

    @Test fun compactTopicManifestParsesCountsAndRejectsInvalidOrOversizedCatalogues() {
        val parsed = parseNativeLessonTopicManifest(
            org.json.JSONArray(
                """[
                    {"topic":"Vectors","lesson_count":4,"estimated_bytes":8192},
                    {"topic":"Algebra","lesson_count":2,"estimated_bytes":2048}
                ]""",
            ),
        )
        assertEquals(listOf("Algebra", "Vectors"), parsed.map { it.topic })
        assertEquals(4L, parsed.last().lessonCount)
        assertEquals(8192L, parsed.last().estimatedBytes)
        assertEquals(
            listOf("Math", "math"),
            parseNativeLessonTopicManifest(
                org.json.JSONArray(
                    """[{"topic":"Math","lesson_count":1,"estimated_bytes":10},{"topic":"math","lesson_count":1,"estimated_bytes":11}]""",
                ),
            ).map { it.topic },
        )
        assertFalse(runCatching {
            parseNativeLessonTopicManifest(org.json.JSONArray("""[{"topic":"  ","lesson_count":1,"estimated_bytes":10}]"""))
        }.isSuccess)
        assertFalse(runCatching {
            parseNativeLessonTopicManifest(org.json.JSONArray("""[{"topic":"Vectors","lesson_count":0,"estimated_bytes":10}]"""))
        }.isSuccess)
        assertFalse(runCatching {
            parseNativeLessonTopicManifest(
                org.json.JSONArray((0..500).joinToString(",", "[", "]") { index ->
                    """{"topic":"Topic $index","lesson_count":1,"estimated_bytes":10}"""
                }),
            )
        }.isSuccess)
    }

    @Test fun onlyReadableRemoteLessonsCanEnterOfflineCache() {
        assertTrue(nativeLessonHasReadableContent("""[{"type":"concept","content":"Explain the core idea."}]"""))
        assertFalse(nativeLessonHasReadableContent("[]"))
        assertFalse(nativeLessonHasReadableContent("""[{"type":"concept","content":"   "}]"""))
        assertFalse(nativeLessonHasReadableContent("not-json"))
        assertFalse(nativeLessonHasReadableContent("""[{"type":"concept","title":"Heading only"}]"""))
    }

    @Test fun stagedPageDigestChainIsOrderSensitiveAndIncludesEveryPage() {
        val first = nativeLessonStagingPageChainDigest(NATIVE_EMPTY_LESSON_STAGING_DIGEST, 0, 2L, "page-one")
        val second = nativeLessonStagingPageChainDigest(first, 1, 1L, "page-two")
        val reordered = nativeLessonStagingPageChainDigest(NATIVE_EMPTY_LESSON_STAGING_DIGEST, 1, 1L, "page-two")
        assertNotEquals(first, second)
        assertNotEquals(second, reordered)
    }

    @Test fun lessonStagingDigestIsStableAndDetectsPayloadChanges() {
        val first = NativeLessonEntity(
            id = "lesson-a",
            subjectId = "subject-a",
            topic = "Vectors",
            title = "Vectors",
            description = "A complete lesson",
            difficulty = "medium",
            blocksJson = """[{"type":"concept","content":"A substantive explanation of vectors."}]""",
            progress = 0.25f,
            updatedAt = 100L,
        )
        val second = first.copy(id = "lesson-b", title = "Vector addition")
        val expected = nativeLessonStagingDigest(listOf(first, second))
        assertEquals(expected, nativeLessonStagingDigest(listOf(second, first)))
        assertNotEquals(expected, nativeLessonStagingDigest(listOf(first, second.copy(blocksJson = "[]"))))
        assertNotEquals(NATIVE_EMPTY_LESSON_STAGING_DIGEST, expected)
        assertEquals(NATIVE_EMPTY_LESSON_STAGING_DIGEST, nativeLessonStagingDigest(emptyList()))
    }

    @Test fun generatedLessonsMustRetainEightReadableBlocksAfterNormalization() {
        val eight = (1..8).joinToString(prefix = "[", postfix = "]") {
            """{"type":"concept","content":"Teaching explanation $it."}"""
        }
        val seven = (1..7).joinToString(prefix = "[", postfix = "]") {
            """{"type":"concept","content":"Teaching explanation $it."}"""
        }
        assertTrue(nativeGeneratedLessonHasMinimumContent(eight))
        assertFalse(nativeGeneratedLessonHasMinimumContent(seven))
        assertEquals(0, nativeLessonReadableBlockCount("[]"))
    }

    @Test fun convertsProgressToDatabasePercentage() {
        assertEquals(0, nativeLessonProgressToDatabasePercentage(-0.2f))
        assertEquals(42, nativeLessonProgressToDatabasePercentage(0.425f))
        assertEquals(100, nativeLessonProgressToDatabasePercentage(1.2f))
    }

    @Test fun lessonProgressTracksCompletedSectionsAndRestoresTheNextSection() {
        assertEquals(1f / 3f, nativeLessonProgressForCurrentBlock(1, 3), 0.0001f)
        assertEquals(2f / 3f, nativeLessonProgressForCurrentBlock(2, 3), 0.0001f)
        assertEquals(1f, nativeLessonProgressForCurrentBlock(3, 3), 0.0001f)
        assertEquals(1, nativeLessonResumeIndex(1f / 3f, 3))
        assertEquals(2, nativeLessonResumeIndex(2f / 3f, 3))
        assertEquals(0, nativeLessonResumeIndex(0f, 3))
        assertEquals(2, nativeLessonResumeIndex(1f, 3))
        assertEquals(0, nativeLessonResumeIndex(0.5f, 0))
    }

    @Test fun restoredLessonProgressKeepsTheFurthestLocalOrCloudCompletion() {
        assertEquals(0.75f, nativeLessonRestoredProgress(0.75f, 0.2f), 0.0001f)
        assertEquals(0.8f, nativeLessonRestoredProgress(0.4f, 0.8f), 0.0001f)
        assertEquals(0.2f, nativeLessonRestoredProgress(null, 0.2f), 0.0001f)
        assertEquals(0.5f, nativeLessonRestoredProgress(0.5f, 0.2f), 0.0001f)
        assertEquals(0f, nativeLessonRestoredProgress(-0.5f, -0.2f), 0.0001f)
        assertEquals(1f, nativeLessonRestoredProgress(1.5f, 0.2f), 0.0001f)
    }

    @Test fun reviewingEarlierSectionsNeverRegressesSavedLessonProgress() {
        assertEquals(0.6f, nativeLessonNextProgress(0.6f, 0.2f), 0.0001f)
        assertEquals(0.8f, nativeLessonNextProgress(0.6f, 0.8f), 0.0001f)
        assertEquals(1f, nativeLessonNextProgress(0.8f, 1.5f), 0.0001f)
        assertEquals(0f, nativeLessonNextProgress(-0.2f, -0.5f), 0.0001f)
    }

    @Test fun topicPackTransferRequiresLiveConnectionSupportedCountersAndBudget() {
        assertTrue(nativeLessonPackMayContinue(true, false, false, false, true, false))
        assertFalse(nativeLessonPackMayContinue(false, false, false, false, true, false))
        assertFalse(nativeLessonPackMayContinue(true, true, false, false, true, false))
        assertTrue(nativeLessonPackMayContinue(true, true, false, true, true, false))
        assertFalse(nativeLessonPackMayContinue(true, true, true, true, true, false))
        assertFalse(nativeLessonPackMayContinue(true, false, false, false, false, false))
        assertFalse(nativeLessonPackMayContinue(true, false, false, false, true, true))
    }

    @Test fun resumableTopicPackCursorRequiresACompleteStableKeyset() {
        assertTrue(nativeLessonPackCursorIsValid(0, null, null))
        assertTrue(nativeLessonPackCursorIsValid(10, "2026-12-19T06:00:00Z", "lesson-id"))
        assertFalse(nativeLessonPackCursorIsValid(10, null, "lesson-id"))
        assertFalse(nativeLessonPackCursorIsValid(10, "2026-12-19T06:00:00Z", null))
        assertFalse(nativeLessonPackCursorIsValid(0, "2026-12-19T06:00:00Z", "lesson-id"))
        assertTrue(nativeLessonPackCursorIsValid(1_001L, "2026-12-19T06:00:00Z", "lesson-id"))
        assertFalse(nativeLessonPackCursorIsValid(-1L, null, null))
    }

    @Test fun resumableTopicPackCheckpointMustMatchTheCurrentSubjectRevision() {
        assertTrue(nativeLessonPackCheckpointMatches(12L, 12L))
        assertFalse(nativeLessonPackCheckpointMatches(11L, 12L))
        assertFalse(nativeLessonPackCheckpointMatches(-1L, 12L))
    }

    @Test fun topicPackStorageKeyIsStableAndSeparatesSubjectsAndTopics() {
        val first = NativeLessonPackWorker.packStorageKey("subject-a", "Quadratic equations")
        assertEquals(first, NativeLessonPackWorker.packStorageKey("subject-a", "Quadratic equations"))
        assertNotEquals(first, NativeLessonPackWorker.packStorageKey("subject-b", "Quadratic equations"))
        assertNotEquals(first, NativeLessonPackWorker.packStorageKey("subject-a", "Linear equations"))
    }

    @Test fun fullSubjectSnapshotUsesItsOwnStableStagingNamespace() {
        val snapshot = NativeLessonPackWorker.packStorageKey("subject-a", NATIVE_FULL_SUBJECT_SNAPSHOT_TOPIC)
        assertEquals(
            snapshot,
            NativeLessonPackWorker.packStorageKey("subject-a", NATIVE_FULL_SUBJECT_SNAPSHOT_TOPIC),
        )
        assertNotEquals(
            snapshot,
            NativeLessonPackWorker.packStorageKey("subject-a", "Quadratic equations"),
        )
        assertNotEquals(
            snapshot,
            NativeLessonPackWorker.packStorageKey("subject-b", NATIVE_FULL_SUBJECT_SNAPSHOT_TOPIC),
        )
    }

    @Test fun responseByteCounterMeasuresRawBodyBytesWithoutDoubleCountingReads() {
        val payload = byteArrayOf(1, 2, 3, 4, 5, 6)
        val counted = NativeCountingInputStream(java.io.ByteArrayInputStream(payload))
        val buffer = ByteArray(3)

        assertEquals(3, counted.read(buffer, 0, buffer.size))
        assertEquals(3L, counted.bytesRead)
        assertEquals(4, counted.read())
        assertEquals(4L, counted.bytesRead)
        assertEquals(2, counted.read(buffer, 0, buffer.size))
        assertEquals(6L, counted.bytesRead)
        assertEquals(-1, counted.read())
        assertEquals(6L, counted.bytesRead)
    }

    @Test fun topicPackWorkIdentityIsStableAndIsolatedByAccountSubjectAndTopic() {
        val first = NativeLessonPackWorker.uniqueWorkName(
            "account-a",
            "550e8400-e29b-41d4-a716-446655440001",
            "Quadratic equations",
        )
        assertEquals(
            first,
            NativeLessonPackWorker.uniqueWorkName(
                "account-a",
                "550e8400-e29b-41d4-a716-446655440001",
                "Quadratic equations",
            ),
        )
        assertNotEquals(
            first,
            NativeLessonPackWorker.uniqueWorkName(
                "account-b",
                "550e8400-e29b-41d4-a716-446655440001",
                "Quadratic equations",
            ),
        )
        assertNotEquals(
            first,
            NativeLessonPackWorker.uniqueWorkName(
                "account-a",
                "550e8400-e29b-41d4-a716-446655440002",
                "Quadratic equations",
            ),
        )
        assertNotEquals(
            first,
            NativeLessonPackWorker.uniqueWorkName(
                "account-a",
                "550e8400-e29b-41d4-a716-446655440001",
                "Linear equations",
            ),
        )
    }

    @Test fun transferComparisonRequiresSameSubjectRevisionAndValidTransferKinds() {
        val topic = NativeLessonTransferMetricEntity(
            subjectId = "subject-a", topic = "Vectors", transferKind = "topic_pack",
            revision = 77L, responseBodyBytes = 2_500L, lessonCount = 4L,
        )
        val baseline = NativeLessonTransferMetricEntity(
            subjectId = "subject-a", topic = "", transferKind = "subject_snapshot",
            revision = 77L, responseBodyBytes = 10_000L, lessonCount = 40L,
        )
        val comparison = requireNotNull(compareNativeLessonTransfers(topic, baseline))
        assertEquals(7_500L, comparison.bytesSaved)
        assertEquals(75.0, comparison.percentSaved, 0.0001)
        assertEquals(77L, comparison.revision)
        assertEquals("Vectors", comparison.topic)
        assertEquals(null, compareNativeLessonTransfers(topic.copy(revision = 76L), baseline))
        assertEquals(null, compareNativeLessonTransfers(topic.copy(subjectId = "subject-b"), baseline))
        assertEquals(null, compareNativeLessonTransfers(topic.copy(transferKind = "subject_snapshot"), baseline))
        assertEquals(null, compareNativeLessonTransfers(topic.copy(responseBodyBytes = 0L), baseline))
        assertEquals(null, compareNativeLessonTransfers(topic, baseline.copy(revision = 0L)))
    }

    @Test fun transferComparisonReportsNegativeSavingsInsteadOfHidingLargerTopicPayload() {
        val topic = NativeLessonTransferMetricEntity(
            subjectId = "subject-a", topic = "Vectors", transferKind = "topic_pack",
            revision = 88L, responseBodyBytes = 12_000L, lessonCount = 4L,
        )
        val baseline = NativeLessonTransferMetricEntity(
            subjectId = "subject-a", topic = "", transferKind = "subject_snapshot",
            revision = 88L, responseBodyBytes = 10_000L, lessonCount = 40L,
        )
        val comparison = requireNotNull(compareNativeLessonTransfers(topic, baseline))
        assertEquals(-2_000L, comparison.bytesSaved)
        assertEquals(-20.0, comparison.percentSaved, 0.0001)
    }

}
