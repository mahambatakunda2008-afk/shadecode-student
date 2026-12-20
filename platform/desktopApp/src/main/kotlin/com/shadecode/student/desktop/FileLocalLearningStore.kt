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
 * Records are learner-scoped, versioned, and atomically replaced where supported.
 * This is persistence, not encryption: callers must choose an appropriate private
 * per-user application-data directory and must not put credentials here.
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
            readCachedLesson(path, learnerId, lessonId)
        }

    override suspend fun listCachedLessons(learnerId: String): List<CachedLesson> =
        withContext(Dispatchers.IO) {
            require(learnerId.isNotBlank()) { "Learner id must not be blank" }
            val directory = root.resolve("lessons")
            if (!Files.isDirectory(directory)) return@withContext emptyList()
            val lessons = mutableListOf<CachedLesson>()
            Files.list(directory).use { files ->
                val iterator = files.iterator()
                while (iterator.hasNext()) {
                    val path = iterator.next()
                    if (!Files.isRegularFile(path) || !path.fileName.toString().endsWith(".bin")) continue
                    // A corrupt cache entry must not hide healthy entries or escape its learner scope.
                    runCatching { readCachedLesson(path) }.getOrNull()
                        ?.takeIf { it.learnerId == learnerId }
                        ?.let(lessons::add)
                }
            }
            lessons.sortedByDescending { it.cachedAtEpochMillis }
        }

    override suspend fun saveProgress(progress: LearningProgress) = withContext(Dispatchers.IO) {
        writeRecord(pathFor("progress", progress.learnerId, progress.lessonId)) {
            writeInt(FORMAT_VERSION)
            writeString(progress.learnerId)
            writeString(progress.lessonId)
            writeBoolean(progress.completed)
            writeBoolean(progress.lastSectionId != null)
            progress.lastSectionId?.let { writeString(it) }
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

    private fun readCachedLesson(
        path: Path,
        expectedLearnerId: String? = null,
        expectedLessonId: String? = null,
    ): CachedLesson = readRecord(path) {
        require(readInt() == FORMAT_VERSION) { "Unsupported cached lesson format" }
        val lesson = CachedLesson(
            learnerId = readString(),
            lessonId = readString(),
            title = readString(),
            content = readString(),
            contentVersion = readString(),
            cachedAtEpochMillis = readLong(),
        )
        require(expectedLearnerId == null || lesson.learnerId == expectedLearnerId) {
            "Cached lesson learner does not match the requested account"
        }
        require(expectedLessonId == null || lesson.lessonId == expectedLessonId) {
            "Cached lesson id does not match the requested lesson"
        }
        lesson
    }

    private fun pathFor(kind: String, learnerId: String, lessonId: String): Path {
        require(learnerId.isNotBlank()) { "Learner id must not be blank" }
        require(lessonId.isNotBlank()) { "Lesson id must not be blank" }
        val key = sha256("$learnerId\u0000$lessonId")
        return root.resolve(kind).resolve("$key.bin")
    }

    private fun writeRecord(target: Path, write: DataOutputStream.() -> Unit) {
        val parent = target.parent
        Files.createDirectories(parent)
        val temporary = Files.createTempFile(parent, ".shadecode-", ".tmp")
        try {
            DataOutputStream(BufferedOutputStream(Files.newOutputStream(temporary))).use { output ->
                output.write(MAGIC)
                write(output)
                output.flush()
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
        DataInputStream(BufferedInputStream(Files.newInputStream(path))).use { input ->
            val magic = ByteArray(MAGIC.size)
            input.readFully(magic)
            require(magic.contentEquals(MAGIC)) { "Invalid Shadecode local record" }
            read(input)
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
