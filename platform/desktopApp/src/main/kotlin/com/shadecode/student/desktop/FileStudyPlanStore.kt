package com.shadecode.student.desktop

import com.shadecode.student.core.StudyPlanProgressSnapshot
import com.shadecode.student.core.StudyPlanSnapshot
import com.shadecode.student.core.StudySession
import com.shadecode.student.core.StudySessionState
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.nio.file.AtomicMoveNotSupportedException
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING
import java.security.MessageDigest

/**
 * Learner-scoped, atomic local persistence for the native study planner.
 * It stores academic plan data only, never credentials. A plan/progress record
 * is keyed by a SHA-256 digest rather than user-supplied path fragments.
 */
class FileStudyPlanStore(private val root: Path) {
    private val lock = Any()

    suspend fun savePlan(plan: StudyPlanSnapshot) = withContext(Dispatchers.IO) {
        synchronized(lock) {
            val path = planPath(plan.learnerId)
            val previous = if (Files.isRegularFile(path)) {
                runCatching { decodePlan(Files.readString(path), plan.learnerId) }.getOrNull()
            } else null
            val merged = if (previous == null) plan else mergePlans(previous, plan)
            write(path, encodePlan(merged))
        }
    }

    suspend fun readPlan(learnerId: String): StudyPlanSnapshot? = withContext(Dispatchers.IO) {
        require(learnerId.isNotBlank()) { "Learner id must not be blank" }
        synchronized(lock) {
            val path = planPath(learnerId)
            if (!Files.isRegularFile(path)) null
            else runCatching { decodePlan(Files.readString(path), learnerId) }.getOrNull()
        }
    }

    suspend fun saveProgress(progress: StudyPlanProgressSnapshot) = withContext(Dispatchers.IO) {
        synchronized(lock) {
            val path = progressPath(progress.learnerId, progress.planId)
            val previous = if (Files.isRegularFile(path)) {
                runCatching { decodeProgress(Files.readString(path), progress.learnerId, progress.planId) }.getOrNull()
            } else null
            val merged = if (previous == null) progress else mergeProgressMonotonically(previous, progress)
            write(path, encodeProgress(merged))
        }
    }

    suspend fun readProgress(learnerId: String, planId: String): StudyPlanProgressSnapshot? =
        withContext(Dispatchers.IO) {
            require(learnerId.isNotBlank() && planId.isNotBlank()) { "Progress identity must not be blank" }
            val path = progressPath(learnerId, planId)
            if (!Files.isRegularFile(path)) return@withContext null
            runCatching { decodeProgress(Files.readString(path), learnerId, planId) }.getOrNull()
        }

    /** Remove exact-owner study plans and progress; preserve unreadable records. */
    suspend fun eraseLearner(learnerId: String): DesktopFileErasureResult = withContext(Dispatchers.IO) {
        require(learnerId.isNotBlank()) { "Learner id must not be blank" }
        var deleted = 0
        var unresolved = 0
        synchronized(lock) {
            for (directoryName in listOf("study-plans", "study-plan-progress")) {
                val directory = root.resolve(directoryName)
                if (!Files.isDirectory(directory)) continue
                Files.list(directory).use { files ->
                    val iterator = files.iterator()
                    while (iterator.hasNext()) {
                        val path = iterator.next()
                        if (!Files.isRegularFile(path) || !path.fileName.toString().endsWith(".json")) continue
                        val owner = runCatching {
                            JSONObject(Files.readString(path)).getString("learnerId")
                        }.getOrNull()
                        if (owner == null) {
                            unresolved += 1
                        } else if (owner == learnerId) {
                            if (runCatching { Files.deleteIfExists(path) }.getOrDefault(false)) deleted += 1
                            else unresolved += 1
                        }
                    }
                }
            }
        }
        DesktopFileErasureResult(deleted, unresolved)
    }

    private fun mergePlans(existing: StudyPlanSnapshot, incoming: StudyPlanSnapshot): StudyPlanSnapshot {
        require(existing.learnerId == incoming.learnerId && existing.id == incoming.id) {
            "Cannot replace a learner's study plan with a different identity"
        }
        val incomingById = incoming.sessions.associateBy { it.id }
        val mergedSessions = (existing.sessions + incoming.sessions)
            .associateBy { it.id }
            .values
            .map { candidate ->
                val old = existing.sessions.firstOrNull { it.id == candidate.id }
                val new = incomingById[candidate.id]
                if (old?.state == StudySessionState.COMPLETED && new?.state != StudySessionState.COMPLETED) old
                else candidate
            }
            .sortedBy { it.startsAtEpochMillis }
        return incoming.copy(
            sessions = mergedSessions,
            revision = maxOf(existing.revision, incoming.revision) + 1L,
            updatedAtEpochMillis = maxOf(existing.updatedAtEpochMillis, incoming.updatedAtEpochMillis),
        )
    }

    private fun mergeProgressMonotonically(
        existing: StudyPlanProgressSnapshot,
        incoming: StudyPlanProgressSnapshot,
    ): StudyPlanProgressSnapshot {
        require(existing.learnerId == incoming.learnerId && existing.planId == incoming.planId) {
            "Cannot merge progress from another learner or plan"
        }
        val merged = com.shadecode.student.core.mergeStudyPlanProgress(incoming, existing)
        return merged.copy(revision = maxOf(existing.revision, incoming.revision) + 1)
    }

    private fun encodePlan(plan: StudyPlanSnapshot): String {
        val sessions = JSONArray()
        plan.sessions.forEach { session ->
            sessions.put(JSONObject()
                .put("id", session.id)
                .put("learnerId", session.learnerId)
                .put("planId", session.planId)
                .put("title", session.title)
                .put("subject", session.subject)
                .put("topic", session.topic ?: JSONObject.NULL)
                .put("startsAtEpochMillis", session.startsAtEpochMillis)
                .put("durationMinutes", session.durationMinutes)
                .put("state", session.state.name)
                .put("completedAtEpochMillis", session.completedAtEpochMillis ?: JSONObject.NULL)
                .put("actualDurationMinutes", session.actualDurationMinutes ?: JSONObject.NULL))
        }
        return JSONObject()
            .put("version", FORMAT_VERSION)
            .put("id", plan.id)
            .put("learnerId", plan.learnerId)
            .put("title", plan.title)
            .put("timeZoneId", plan.timeZoneId)
            .put("revision", plan.revision)
            .put("updatedAtEpochMillis", plan.updatedAtEpochMillis)
            .put("sessions", sessions)
            .toString()
    }

    private fun decodePlan(raw: String, expectedLearnerId: String): StudyPlanSnapshot {
        val json = JSONObject(raw)
        require(json.optInt("version") == FORMAT_VERSION) { "Unsupported study plan format" }
        val learnerId = json.getString("learnerId")
        require(learnerId == expectedLearnerId) { "Study plan belongs to another learner" }
        val sessionsJson = json.getJSONArray("sessions")
        val sessions = (0 until sessionsJson.length()).map { index ->
            val item = sessionsJson.getJSONObject(index)
            StudySession(
                id = item.getString("id"),
                learnerId = item.getString("learnerId"),
                planId = item.getString("planId"),
                title = item.getString("title"),
                subject = item.getString("subject"),
                topic = item.optString("topic").takeIf { it.isNotBlank() && it != "null" },
                startsAtEpochMillis = item.getLong("startsAtEpochMillis"),
                durationMinutes = item.getInt("durationMinutes"),
                state = StudySessionState.valueOf(item.getString("state")),
                completedAtEpochMillis = item.nullableLong("completedAtEpochMillis"),
                actualDurationMinutes = item.nullableInt("actualDurationMinutes"),
            )
        }
        return StudyPlanSnapshot(
            id = json.getString("id"),
            learnerId = learnerId,
            title = json.getString("title"),
            timeZoneId = json.getString("timeZoneId"),
            revision = json.getLong("revision"),
            updatedAtEpochMillis = json.getLong("updatedAtEpochMillis"),
            sessions = sessions,
        )
    }

    private fun encodeProgress(progress: StudyPlanProgressSnapshot): String {
        val completedAt = JSONObject()
        progress.completedAtEpochMillisBySession.forEach { (id, timestamp) -> completedAt.put(id, timestamp) }
        val durations = JSONObject()
        progress.actualDurationMinutesBySession.forEach { (id, duration) -> durations.put(id, duration) }
        return JSONObject()
            .put("version", FORMAT_VERSION)
            .put("learnerId", progress.learnerId)
            .put("planId", progress.planId)
            .put("completedSessionIds", JSONArray(progress.completedSessionIds.toList()))
            .put("completedAtEpochMillisBySession", completedAt)
            .put("actualDurationMinutesBySession", durations)
            .put("revision", progress.revision)
            .put("updatedAtEpochMillis", progress.updatedAtEpochMillis)
            .toString()
    }

    private fun decodeProgress(raw: String, expectedLearnerId: String, expectedPlanId: String): StudyPlanProgressSnapshot {
        val json = JSONObject(raw)
        require(json.optInt("version") == FORMAT_VERSION) { "Unsupported study progress format" }
        val learnerId = json.getString("learnerId")
        val planId = json.getString("planId")
        require(learnerId == expectedLearnerId && planId == expectedPlanId) {
            "Study progress belongs to another learner or plan"
        }
        val completed = json.getJSONArray("completedSessionIds")
        val completedIds = (0 until completed.length()).map { completed.getString(it) }.toSet()
        val timestampsJson = json.getJSONObject("completedAtEpochMillisBySession")
        val timestamps = timestampsJson.keys().asSequence().associateWith { timestampsJson.getLong(it) }
        val durationsJson = json.getJSONObject("actualDurationMinutesBySession")
        val durations = durationsJson.keys().asSequence().associateWith { durationsJson.getInt(it) }
        return StudyPlanProgressSnapshot(
            learnerId = learnerId,
            planId = planId,
            completedSessionIds = completedIds,
            completedAtEpochMillisBySession = timestamps,
            actualDurationMinutesBySession = durations,
            revision = json.getLong("revision"),
            updatedAtEpochMillis = json.getLong("updatedAtEpochMillis"),
        )
    }

    private fun JSONObject.nullableLong(key: String): Long? =
        if (isNull(key)) null else getLong(key)

    private fun JSONObject.nullableInt(key: String): Int? =
        if (isNull(key)) null else getInt(key)

    private fun planPath(learnerId: String) = root.resolve("study-plans").resolve("${digest(learnerId)}.json")
    private fun progressPath(learnerId: String, planId: String) =
        root.resolve("study-plan-progress").resolve("${digest(learnerId)}-${digest(planId)}.json")

    private fun write(path: Path, content: String) {
        Files.createDirectories(path.parent)
        val temp = Files.createTempFile(path.parent, "study-plan-", ".tmp")
        try {
            Files.writeString(temp, content)
            try {
                Files.move(temp, path, ATOMIC_MOVE, REPLACE_EXISTING)
            } catch (_: AtomicMoveNotSupportedException) {
                Files.move(temp, path, REPLACE_EXISTING)
            }
        } finally {
            Files.deleteIfExists(temp)
        }
    }

    private fun digest(value: String): String =
        MessageDigest.getInstance("SHA-256")
            .digest(value.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }

    private companion object { const val FORMAT_VERSION = 1 }
}
