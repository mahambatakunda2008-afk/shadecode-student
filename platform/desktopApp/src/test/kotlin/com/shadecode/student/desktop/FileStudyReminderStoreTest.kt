package com.shadecode.student.desktop

import java.nio.file.Files
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.joinAll

class FileStudyReminderStoreTest {
    @Test
    fun malformedReminderFileIsPreservedAndMutationsFailClosed() = withTempDirectory { root ->
        val learnerId = "learner-corrupt"
        val digest = java.security.MessageDigest.getInstance("SHA-256")
            .digest(learnerId.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }
        val reminderFile = root.resolve("$digest.json")
        val damagedContents = """[{"sessionId":"""
        Files.writeString(reminderFile, damagedContents)

        val store = FileStudyReminderStore(root)
        val error = assertFailsWith<IllegalStateException> {
            runBlocking {
                store.schedule(
                    DesktopStudyReminder(learnerId, "new-session", "Do not overwrite", 30_000L, 20_000L),
                )
            }
        }

        assertTrue(error.message.orEmpty().contains("saved file was left untouched"))
        assertEquals(damagedContents, Files.readString(reminderFile))
    }

    @Test
    fun reminderSurvivesStoreRecreationAndIsDeliveredOnlyOnce() = withTempDirectory { root ->
        val store = FileStudyReminderStore(root)
        val reminder = DesktopStudyReminder(
            learnerId = "learner-a",
            sessionId = "session-1",
            title = "Mathematics revision",
            startsAtEpochMillis = 20_000L,
            remindAtEpochMillis = 10_000L,
        )
        runBlocking { store.schedule(reminder) }

        val reopened = FileStudyReminderStore(root)
        runBlocking {
            assertEquals(listOf(reminder), reopened.list("learner-a"))
            assertEquals(listOf(reminder), reopened.due("learner-a", 10_000L))
            val claimed = reopened.claimDue("learner-a", 10_000L)
            assertEquals(listOf(reminder), claimed)
            reopened.markDelivered("learner-a", "session-1", 10_001L)
            assertTrue(reopened.due("learner-a", 30_000L).isEmpty())
            assertTrue(reopened.list("learner-a").isEmpty())
            assertTrue(reopened.due("learner-b", 30_000L).isEmpty())

            val rescheduled = reminder.copy(remindAtEpochMillis = 15_000L)
            reopened.schedule(rescheduled)
            assertEquals(listOf(rescheduled), reopened.list("learner-a"))
        }
    }

    @Test
    fun reschedulingReplacesAnExistingReminderAndCancelRemovesIt() = withTempDirectory { root ->
        val store = FileStudyReminderStore(root)
        val first = DesktopStudyReminder("learner-a", "session-1", "First", 20_000L, 10_000L)
        val replacement = first.copy(title = "Updated", remindAtEpochMillis = 12_000L)
        runBlocking {
            store.schedule(first)
            store.schedule(replacement)
            assertEquals(listOf(replacement), store.due("learner-a", 12_000L))
            store.cancel("learner-a", "session-1")
            assertTrue(store.list("learner-a").isEmpty())
            assertTrue(store.due("learner-a", 30_000L).isEmpty())
        }
    }

    @Test
    fun separateStoreInstancesDoNotLoseConcurrentReminderUpdates() = withTempDirectory { root ->
        val firstStore = FileStudyReminderStore(root)
        val secondStore = FileStudyReminderStore(root)
        runBlocking {
            val jobs = listOf(firstStore, secondStore).mapIndexed { index, store ->
                launch(Dispatchers.IO) {
                    store.schedule(
                        DesktopStudyReminder(
                            learnerId = "learner-a",
                            sessionId = "session-$index",
                            title = "Session $index",
                            startsAtEpochMillis = 30_000L + index,
                            remindAtEpochMillis = 20_000L + index,
                        ),
                    )
                }
            }
            jobs.joinAll()
        }
        val reminders = runBlocking { FileStudyReminderStore(root).list("learner-a") }
        assertEquals(setOf("session-0", "session-1"), reminders.map { it.sessionId }.toSet())
    }

    @Test
    fun concurrentStoreInstancesCanClaimEachDueReminderOnlyOnce() = withTempDirectory { root ->
        val firstStore = FileStudyReminderStore(root)
        val secondStore = FileStudyReminderStore(root)
        runBlocking {
            firstStore.schedule(
                DesktopStudyReminder(
                    learnerId = "learner-a",
                    sessionId = "due-session",
                    title = "Physics revision",
                    startsAtEpochMillis = 30_000L,
                    remindAtEpochMillis = 20_000L,
                ),
            )
            val claims = coroutineScope {
                listOf(firstStore, secondStore).map { store ->
                    async(Dispatchers.IO) { store.claimDue("learner-a", 20_000L) }
                }.awaitAll()
            }
            assertEquals(1, claims.sumOf { it.size })
            assertTrue(firstStore.due("learner-a", 30_000L).isEmpty())
        }
    }

    @Test
    fun abandonedClaimBecomesAvailableAfterLeaseExpires() = withTempDirectory { root ->
        val store = FileStudyReminderStore(root)
        val reminder = DesktopStudyReminder("learner-a", "session-lease", "Biology", 40_000L, 20_000L)
        runBlocking {
            store.schedule(reminder)
            assertEquals(listOf(reminder), store.claimDue("learner-a", 20_000L, leaseDurationMillis = 5_000L))
            assertTrue(store.claimDue("learner-a", 24_999L, leaseDurationMillis = 5_000L).isEmpty())
            assertEquals(listOf(reminder), store.claimDue("learner-a", 25_000L, leaseDurationMillis = 5_000L))
        }
    }

    @Test
    fun failedDeliveryCanReleaseClaimForImmediateRetry() = withTempDirectory { root ->
        val store = FileStudyReminderStore(root)
        val reminder = DesktopStudyReminder("learner-a", "session-retry", "Chemistry", 40_000L, 20_000L)
        runBlocking {
            store.schedule(reminder)
            assertEquals(listOf(reminder), store.claimDue("learner-a", 20_000L))
            store.releaseClaim("learner-a", reminder.sessionId)
            assertEquals(listOf(reminder), store.claimDue("learner-a", 20_001L))
        }
    }

    @Test
    fun oldReminderFilesWithoutClaimFieldRemainReadable() = withTempDirectory { root ->
        val learnerId = "learner-legacy"
        val digest = java.security.MessageDigest.getInstance("SHA-256")
            .digest(learnerId.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }
        val reminderFile = root.resolve("$digest.json")
        Files.writeString(
            reminderFile,
            """[{"learnerId":"$learnerId","sessionId":"old","title":"Legacy","startsAtEpochMillis":40000,"remindAtEpochMillis":20000,"deliveredAtEpochMillis":null}]""",
        )
        runBlocking {
            val store = FileStudyReminderStore(root)
            assertEquals("old", store.list(learnerId).single().sessionId)
            assertEquals(1, store.claimDue(learnerId, 20_000L).size)
        }
    }

    private inline fun withTempDirectory(block: (java.nio.file.Path) -> Unit) {
        val root = Files.createTempDirectory("shadecode-reminders-test")
        try { block(root) } finally {
            Files.walk(root).use { paths ->
                paths.sorted(Comparator.reverseOrder()).forEach(Files::deleteIfExists)
            }
        }
    }
}
