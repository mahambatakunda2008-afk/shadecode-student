package com.shadecode.student.desktop

import com.shadecode.student.core.CachedLesson
import com.shadecode.student.core.LearningProgress
import com.shadecode.student.core.LocalLearningStore
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.DataInputStream
import java.io.DataOutputStream
import java.nio.file.AtomicMoveNotSupportedException
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING
import java.security.MessageDigest

/**
 * Windows/JVM adapter for the shared learning-store contract.
 *
 * Data is separated by learner and lesson using SHA-256-derived filenames.
 * Writes are staged in the destination directory and atomically replaced where
 * the filesystem supports it. Corrupt records fail loudly rather than silently
 * appearing as missing learning data.
 */
class FileLocalLearningStore(private val root: Path) : LocalLearningStore {
    override suspend fun saveLesson(lesson: CachedLesson) = withContext(Dispatchers.IO) {
        writeRecord(pathFor("lessons", lesson.learnerId, lesson.lessonId)) {
            writeInt(FORMAT_VERSION)
            writeString(lesson.learnerId)
            writeString(lesson.lessonId)
            writeString(lesson.title)
            writeString(lesson.content)
            writeString(lesson.contentVersion)
            writeLong(lesson.cachedAtEpochMillis)
        }
    }

    override suspend fun getLesson(learnerId: String, lessonId: String): CachedLesson? =
        withContext(Dispatchers.IO) {
            val path = pathFor("lessons", learnerId, lessonId)
            if (!Files.exists(path)) return@withContext null
            readRecord(path) {
                require(readInt() == FORMAT_VERSION) { "Unsupported cached lesson format" }
                CachedLesson(
                    learnerId = readString(),
                    lessonId = readString(),
                    title = readString(),
                    content = readString(),
                    contentVersion = readString(),
                    cachedAtEpochMillis = readLong(),
                ).also {
                    require(it.learnerId == learnerId && it.lessonId == lessonId) {
                        "Cached lesson identity does not match its storage key"
                    }
                }
            }
        }

    override suspend fun saveProgress(progress: LearningProgress) = withContext(Dispatchers.IO) {
        writeRecord(pathFor("progress", progress.learnerId, progress.lessonId)) {
            writeInt(FORMAT_VERSION)
            writeString(progress.learnerId)
            writeString(progress.lessonId)
            writeBoolean(progress.completed)
            writeBoolean(progress.lastSectionId != null)
            progress.lastSectionId?.let(::writeString)
            writeLong(progress.updatedAtEpochMillis)
            writeLong(progress.revision)
        }
    }

    override suspend fun getProgress(learnerId: String, lessonId: String): LearningProgress? =
        withContext(Dispatchers.IO) {
            val path = pathFor("progress", learnerId, lessonId)
            if (!Files.exists(path)) return@withContext null
            readRecord(path) {
                require(readInt() == FORMAT_VERSION) { "Unsupported learning progress format" }
                val storedLearnerId = readString()
                val storedLessonId = readString()
                val completed = readBoolean()
                val lastSectionId = if (readBoolean()) readString() else null
                val updatedAt = readLong()
                val revision = readLong()
                require(storedLearnerId == learnerId && storedLessonId == lessonId) {
                    "Learning progress identity does not match its storage key"
                }
                LearningProgress(
                    storedLearnerId, storedLessonId, completed, lastSectionId, updatedAt, revision
                )
            }
        }

    private fun pathFor(kind: String, learnerId: String, lessonId: String): Path {
        require(learnerId.isNotBlank()) { "Learner id must not be blank" }
        require(lessonId.isNotBlank()) { "Lesson id must not be blank" }
        val key = sha256("$learnerId\\u0000$lessonId")
        return root.resolve(kind).resolve("$key.bin")
    }

    private fun writeRecord(target: Path, write: DataOutputStream.() -> Unit) {
        val parent = target.parent
        Files.createDirectories(parent)
        val temporary = Files.createTempFile(parent, ".shadecode-", ".tmp")
        try {
            DataOutputStream(BufferedOutputStream(Files.newOutputStream(temporary))).use {
                it.write(MAGIC)
                it.write()
                it.flush()
            }
            try {
                Files.move(temporary, target, ATOMIC_MOVE, REPLACE_EXISTING)
            } catch (_: AtomicMoveNotSupportedException) {
                Files.move(temporary, target, REPLACE_EXISTING)
            }
        } finally {
            Files.deleteIfExists(temporary)
        }
    }

    private fun <T> readRecord(path: Path, read: DataInputStream.() -> T): T =
        DataInputStream(BufferedInputStream(Files.newInputStream(path))).use {
            val magic = ByteArray(MAGIC.size)
            it.readFully(magic)
            require(magic.contentEquals(MAGIC)) { "Invalid Shadecode local record" }
            it.read()
        }

    private fun DataOutputStream.writeString(value: String) {
        val bytes = value.toByteArray(Charsets.UTF_8)
        writeInt(bytes.size)
        write(bytes)
    }

    private fun DataInputStream.readString(): String {
        val size = readInt()
        require(size in 0..MAX_STRING_BYTES) { "Invalid local string length: $size" }
        val bytes = ByteArray(size)
        readFully(bytes)
        return bytes.toString(Charsets.UTF_8)
    }

    private fun sha256(value: String): String =
        MessageDigest.getInstance("SHA-256")
            .digest(value.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }

    companion object {
        private const val FORMAT_VERSION = 1
        private const val MAX_STRING_BYTES = 64 * 1024 * 1024
        private val MAGIC = byteArrayOf(0x53, 0x43, 0x4c, 0x53) // "SCLS"
    }
}
