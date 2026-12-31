package com.shadecode.student

import org.json.JSONArray
import org.json.JSONObject
import android.util.Base64
import java.net.HttpURLConnection
import java.net.URL

class NativeApi {
    /** Resolve a learner-owned subject name for memory events emitted by an offline-capable lesson reader. */
    fun loadSubjectName(session: NativeSession, subjectId: String): String? {
        val rows = JSONArray(request(
            "GET",
            "/rest/v1/subjects?select=name&id=eq.$subjectId&user_id=eq.${session.userId}&limit=1",
            accessToken = session.accessToken,
            connectTimeoutMs = 8_000,
            readTimeoutMs = 10_000,
        ))
        return rows.optJSONObject(0)?.optString("name")?.trim()?.takeIf { it.isNotBlank() }
    }

    /** Load private cross-device learner context through the authenticated native Edge Function. */
    fun loadLearnerMemoryContext(session: NativeSession, subject: String, topic: String): String {
        val query = "subject=" + java.net.URLEncoder.encode(subject.take(120), Charsets.UTF_8.name()) +
            "&topic=" + java.net.URLEncoder.encode(topic.take(240), Charsets.UTF_8.name())
        val response = JSONObject(request(
            "GET",
            "/functions/v1/native-learn-memory?$query",
            accessToken = session.accessToken,
            connectTimeoutMs = 8_000,
            readTimeoutMs = 12_000,
        ))
        return response.optString("context").take(1800)
    }

    /** Record an allow-listed lesson activity event; non-open events require a stable event ID. */
    fun recordLearnerMemoryEvent(
        session: NativeSession,
        eventType: String,
        subject: String,
        topic: String,
        eventId: String? = null,
        metadata: JSONObject = JSONObject(),
    ): Boolean {
        require(eventType in setOf("lesson_opened", "lesson_checkin", "lesson_section_viewed", "lesson_reading_time")) {
            "Unsupported learner memory event."
        }
        if (eventType != "lesson_opened") require(!eventId.isNullOrBlank() && Regex("^le_[a-f0-9]{32}$").matches(eventId)) {
            "A canonical event identity is required."
        }
        val body = JSONObject()
            .put("eventType", eventType)
            .put("subject", subject.take(120))
            .put("topic", topic.take(240))
            .put("metadata", metadata)
        if (!eventId.isNullOrBlank()) body.put("eventId", eventId)
        val response = JSONObject(request(
            "POST",
            "/functions/v1/native-learn-memory",
            body.toString(),
            accessToken = session.accessToken,
            connectTimeoutMs = 8_000,
            readTimeoutMs = 12_000,
        ))
        return response.optBoolean("accepted", false)
    }


    /** Send a conversation to the canonical Cortex Edge Function only when the caller has explicit cloud consent. */
    fun generateCortexChat(session: NativeSession, chatRequest: NativeCortexChatRequest): JSONObject {
        chatRequest.validate()
        return JSONObject(this.request(
            "POST",
            "/functions/v1/cortex-chat",
            chatRequest.toJson().toString(),
            accessToken = session.accessToken,
            connectTimeoutMs = 8_000,
            readTimeoutMs = 35_000,
        ))
    }

    private val baseUrl = BuildConfig.SUPABASE_URL.trimEnd('/')
    private val anonKey = BuildConfig.SUPABASE_ANON_KEY

    /**
     * Upload a WAV-wrapped PCM recording only after the caller has explicit
     * per-recording consent. The server does not persist the audio.
     */
    fun transcribeSpeechOnline(session: NativeSession, pcm16Mono: ByteArray, audioConsent: Boolean): JSONObject {
        require(audioConsent) { "Explicit audio-upload consent is required." }
        val wav = shadecodePcm16ToWav(pcm16Mono)
        val body = JSONObject()
            .put("audioBase64", Base64.encodeToString(wav, Base64.NO_WRAP))
            .put("audioConsent", true)
        return JSONObject(
            request(
                "POST",
                "/functions/v1/native-speech-transcribe",
                body.toString(),
                accessToken = session.accessToken,
                connectTimeoutMs = 15_000,
                readTimeoutMs = 45_000,
            )
        )
    }

    /**
     * Request neural speech only after the learner explicitly agrees to send
     * this text to the online provider. Audio is returned transiently.
     */
    fun synthesizeSpeechOnline(
        session: NativeSession,
        text: String,
        textConsent: Boolean,
        voice: String = "Kore",
        style: String = "Clear, natural educational narration. Speak the supplied text exactly.",
    ): ByteArray {
        require(textConsent) { "Explicit text-processing consent is required." }
        require(text.isNotBlank() && text.length <= 3000) { "Speech text must contain 1 to 3000 characters." }
        val body = JSONObject()
            .put("text", text)
            .put("textConsent", true)
            .put("language", "en-ZW")
            .put("voice", voice)
            .put("style", style)
        val response = JSONObject(
            request(
                "POST",
                "/functions/v1/native-speech-synthesize",
                body.toString(),
                accessToken = session.accessToken,
                connectTimeoutMs = 15_000,
                readTimeoutMs = 60_000,
            ),
        )
        val encoded = response.optString("audioBase64")
        require(encoded.length <= 12_000_000) { "Generated speech exceeded the response size limit." }
        require(encoded.isNotBlank()) { response.optString("error", "Online speech returned no audio.") }
        return Base64.decode(encoded, Base64.DEFAULT)
    }


    /** Submit or revise a text-only pronunciation suggestion through the authenticated review API. */
    internal fun submitSpeechPronunciation(
        session: NativeSession,
        submission: NativeSpeechPronunciationSubmission,
        existingContributionId: String? = null,
    ): JSONObject {
        val body = NativeSpeechPronunciationApiPayload.submission(
            submission,
            existingContributionId,
        )
        return JSONObject(
            request(
                "POST",
                "/functions/v1/native-speech-pronunciation",
                body.toString(),
                accessToken = session.accessToken,
                connectTimeoutMs = 10_000,
                readTimeoutMs = 20_000,
            ),
        )
    }

    /** Lists only the signed-in learner's own pronunciation contributions. */
    fun loadMySpeechPronunciationContributions(session: NativeSession): JSONArray {
        val body = JSONObject().put("action", "list_mine")
        val response = JSONObject(
            request(
                "POST",
                "/functions/v1/native-speech-pronunciation",
                body.toString(),
                accessToken = session.accessToken,
                connectTimeoutMs = 10_000,
                readTimeoutMs = 15_000,
            ),
        )
        return response.optJSONArray("contributions") ?: JSONArray()
    }

    /** Returns the authenticated reviewer's pending queue; non-reviewers receive 403. */
    fun loadSpeechPronunciationReviewerQueue(session: NativeSession): JSONObject {
        val body = JSONObject().put("action", "reviewer_queue")
        return JSONObject(
            request(
                "POST",
                "/functions/v1/native-speech-pronunciation",
                body.toString(),
                accessToken = session.accessToken,
                connectTimeoutMs = 10_000,
                readTimeoutMs = 15_000,
            ),
        )
    }

    /** Record one independent reviewer decision for the current contribution revision. */
    internal fun reviewSpeechPronunciationContribution(
        session: NativeSession,
        contributionId: String,
        decision: ShadecodeSpeechReviewDecision,
        rightsDecision: ShadecodeSpeechRightsReview,
        noteCode: String,
    ): JSONObject {
        val body = NativeSpeechPronunciationApiPayload.review(
            contributionId,
            decision,
            rightsDecision,
            noteCode,
        )
        return JSONObject(
            request(
                "POST",
                "/functions/v1/native-speech-pronunciation",
                body.toString(),
                accessToken = session.accessToken,
                connectTimeoutMs = 10_000,
                readTimeoutMs = 20_000,
            ),
        )
    }

    fun signIn(email: String, password: String): NativeSession {
        require(baseUrl.isNotBlank() && anonKey.isNotBlank()) { "Native Supabase configuration is missing." }
        val response = request("POST", "/auth/v1/token?grant_type=password", JSONObject().put("email", email).put("password", password).toString())
        return sessionFromAuthResponse(response, email)
    }

    fun refreshSession(session: NativeSession): NativeSession {
        require(session.refreshToken.isNotBlank()) { "Refresh token is missing." }
        val response = request("POST", "/auth/v1/token?grant_type=refresh_token", JSONObject().put("refresh_token", session.refreshToken).toString())
        return sessionFromAuthResponse(response, session.email)
    }

    fun loadProfile(session: NativeSession): NativeProfile {
        val rows = request("GET", "/rest/v1/profiles?select=id,display_name,study_level,subjects,onboarding_completed&id=eq.${session.userId}&limit=1", accessToken = session.accessToken)
        val array = JSONArray(rows)
        if (array.length() == 0) return NativeProfile(session.userId, session.email, "Student", "upper-secondary", emptyList(), false)
        val row = array.getJSONObject(0)
        val subjects = mutableListOf<String>()
        row.optJSONArray("subjects")?.let { values -> for (i in 0 until values.length()) subjects += values.optString(i) }
        return NativeProfile(row.getString("id"), session.email, row.optString("display_name").ifBlank { "Student" }, row.optString("study_level").ifBlank { "upper-secondary" }, subjects, row.optBoolean("onboarding_completed", false))
    }

    fun loadSubjects(session: NativeSession, profile: NativeProfile): List<NativeSubjectEntity> {
        if (profile.subjects.isEmpty()) return emptyList()
        val rows = request("GET", "/rest/v1/subjects?select=id,name&user_id=eq.${session.userId}&order=name.asc", accessToken = session.accessToken)
        val array = JSONArray(rows)
        val allowed = profile.subjects.flatMap { code ->
            val label = NativeSubjectCatalog.labelFor(code)
            val mappedLabel = when {
                code.equals("maths", true) || code.equals("mathematics", true) -> "Mathematics"
                code.equals("computer-science", true) || code.equals("computer_science", true) || code.equals("coding", true) -> "Computer Science"
                code.equals("english", true) && profile.studyLevel.equals("a-level", true) -> "English Language"
                code.equals("business", true) && profile.studyLevel.equals("lower-secondary", true) -> "Business Studies"
                else -> label
            }
            listOf(code, label, mappedLabel)
        }.map { NativeSubjectMatcher.key(it) }.toSet()
        val result = mutableListOf<NativeSubjectEntity>()
        for (i in 0 until array.length()) {
            val row = array.getJSONObject(i)
            val name = row.optString("name").trim()
            if (name.isBlank() || name.equals("general", ignoreCase = true) || NativeSubjectMatcher.key(name) !in allowed) continue
            result += NativeSubjectEntity(row.getString("id"), name, NativeSubjectMatcher.key(name))
        }
        return result
    }

    /** Update only learner-editable profile fields; the database trigger synchronizes the subject catalog. */
    fun saveLearnerProfile(session: NativeSession, profile: NativeProfile) {
        val body = JSONObject()
            .put("display_name", profile.displayName.trim().ifBlank { "Student" })
            .put("study_level", profile.studyLevel.trim().ifBlank { "upper-secondary" })
            .put("subjects", JSONArray(profile.subjects.map { NativeSubjectCatalog.codeFor(it) }.distinct()))
            .put("onboarding_completed", true)
        val response = request(
            "PATCH",
            "/rest/v1/profiles?id=eq.${session.userId}",
            body.toString(),
            accessToken = session.accessToken,
            prefer = "return=representation",
        )
        if (JSONArray(response).length() == 0) {
            throw IllegalStateException("Profile was not updated. Please sign in again and retry.")
        }
    }

    fun loadLessons(session: NativeSession, subjectId: String): List<NativeLessonEntity> {
        val rows = request("GET", "/rest/v1/learn_lessons?select=id,subject_id,topic,title,description,difficulty,blocks,progress,updated_at&user_id=eq.${session.userId}&subject_id=eq.$subjectId&order=updated_at.desc&limit=100", accessToken = session.accessToken)
        val array = JSONArray(rows)
        val result = mutableListOf<NativeLessonEntity>()
        for (i in 0 until array.length()) {
            val row = array.getJSONObject(i)
            val rawProgress = row.optDouble("progress", 0.0)
            val normalizedProgress = if (rawProgress > 1.0) rawProgress / 100.0 else rawProgress
            val blocksJson = row.opt("blocks")?.toString() ?: "[]"
            // A remote row is not an offline lesson unless at least one teaching
            // block survives parsing. Keep older, shorter but readable lessons.
            if (!nativeLessonHasReadableContent(blocksJson)) continue
            result += NativeLessonEntity(
                id = row.getString("id"), subjectId = row.getString("subject_id"), topic = row.optString("topic"),
                title = row.optString("title").ifBlank { row.optString("topic") }, description = row.optString("description"),
                difficulty = row.optString("difficulty").ifBlank { "standard" }, blocksJson = blocksJson,
                progress = normalizedProgress.toFloat().coerceIn(0f, 1f), updatedAt = System.currentTimeMillis(),
            )
        }
        return result
    }

    /** Atomically replace the authenticated learner's timetable using the existing RLS-protected RPC. */
    fun saveTimetable(session: NativeSession, slots: List<NativeTimetableSlot>) {
        require(slots.isNotEmpty() && slots.size <= 100) { "Generate between 1 and 100 timetable slots." }
        val payload = JSONArray()
        slots.forEach { slot ->
            payload.put(
                JSONObject()
                    .put("subject", slot.subject.trim().take(120))
                    .put("start_time", slot.startTime.take(5))
                    .put("end_time", slot.endTime.take(5))
                    .put("is_break", slot.isBreak)
            )
        }
        request(
            "POST",
            "/rest/v1/rpc/replace_own_timetable",
            JSONObject().put("p_slots", payload).toString(),
            accessToken = session.accessToken,
            prefer = "return=minimal",
        )
    }

    fun loadTimetable(session: NativeSession): List<NativeTimetableSlot> {
        val rows = request(
            "GET",
            "/rest/v1/timetable?select=id,subject,start_time,end_time,is_break&user_id=eq.${session.userId}&order=start_time.asc&limit=200",
            accessToken = session.accessToken,
        )
        val array = JSONArray(rows)
        return buildList {
            for (i in 0 until array.length()) {
                val row = array.getJSONObject(i)
                add(
                    NativeTimetableSlot(
                        id = row.optString("id", "$i"),
                        subject = row.optString("subject").ifBlank { if (row.optBoolean("is_break")) "Break" else "Study session" },
                        startTime = row.optString("start_time"),
                        endTime = row.optString("end_time"),
                        isBreak = row.optBoolean("is_break", false),
                    )
                )
            }
        }
    }

    fun loadTasks(session: NativeSession): List<NativeTask> {
        val rows = request(
            "GET",
            "/rest/v1/tasks?select=id,subject_id,title,description,due_date,completed,completed_at,updated_at&user_id=eq.${session.userId}&order=due_date.asc.nullslast&limit=100",
            accessToken = session.accessToken,
        )
        val array = JSONArray(rows)
        return buildList {
            for (i in 0 until array.length()) {
                val row = array.getJSONObject(i)
                add(
                    NativeTask(
                        id = row.getString("id"),
                        subjectId = row.optString("subject_id"),
                        title = row.optString("title"),
                        description = row.optString("description"),
                        dueDate = row.optString("due_date").takeIf { it.isNotBlank() && it != "null" },
                        completed = row.optBoolean("completed", false),
                    )
                )
            }
        }
    }

    /** Rank genuinely assessed topics using the same conservative retention-risk heuristic as web. */
    fun loadRetentionRiskTopics(session: NativeSession): List<NativeRetentionRiskTopic> {
        val rows = JSONArray(
            request(
                "GET",
                "/rest/v1/topic_mastery?select=subject,topic,mastery_score,last_attempted,trend&user_id=eq.${session.userId}&order=last_attempted.asc&limit=100",
                accessToken = session.accessToken,
            )
        )
        val today = java.time.Instant.now()
        return buildList {
            for (i in 0 until rows.length()) {
                val row = rows.optJSONObject(i) ?: continue
                val subject = row.optString("subject").trim()
                val topic = row.optString("topic").trim()
                val attempted = runCatching { java.time.Instant.parse(row.optString("last_attempted")) }.getOrNull() ?: continue
                if (subject.isBlank() || topic.isBlank()) continue
                val mastery = row.optDouble("mastery_score", Double.NaN)
                val trend = row.optDouble("trend", 0.0)
                if (!mastery.isFinite() || mastery !in 0.0..100.0 || !trend.isFinite()) continue
                val days = java.time.Duration.between(attempted, today).toDays().coerceAtLeast(0).toInt()
                val decayRate = maxOf(0.5, 1.0 - mastery / 100.0)
                val baseRisk = minOf(100.0, days * decayRate * 3.0)
                val trendPenalty = if (trend < 0) minOf(20.0, kotlin.math.abs(trend)) else 0.0
                val risk = minOf(100.0, baseRisk + trendPenalty).toInt()
                if (risk >= 60) {
                    add(
                        NativeRetentionRiskTopic(
                            subject = subject,
                            topic = topic,
                            masteryScore = mastery.toInt(),
                            daysSinceReview = days,
                            riskScore = risk,
                            trend = trend,
                        )
                    )
                }
            }
        }.sortedByDescending { it.riskScore }.take(3)
    }

    /** Read the canonical Cortex streak record. Updates remain owned by the learning event pipeline. */
    /** Read the same weekly focused-study-time metric used by the web dashboard. */
    fun loadWeeklyGoal(session: NativeSession): NativeWeeklyGoalSummary {
        val weekStart = java.time.LocalDate.now(java.time.ZoneOffset.UTC).let { today ->
            today.minusDays((today.dayOfWeek.value - 1).toLong())
        }
        val weekStartInstant = weekStart.atStartOfDay(java.time.ZoneOffset.UTC).toInstant().toString()
        val profileRows = JSONArray(
            request(
                "GET",
                "/rest/v1/profiles?select=weekly_goal_minutes&id=eq.${session.userId}&limit=1",
                accessToken = session.accessToken,
            )
        )
        val configuredGoal = profileRows.optJSONObject(0)?.let { row ->
            if (row.isNull("weekly_goal_minutes")) null else row.optInt("weekly_goal_minutes").takeIf { it > 0 }
        }
        val currentRows = JSONArray(
            request(
                "GET",
                "/rest/v1/focus_sessions?select=duration_minutes&user_id=eq.${session.userId}&created_at=gte.${weekStartInstant}",
                accessToken = session.accessToken,
            )
        )
        var minutesThisWeek = 0
        for (i in 0 until currentRows.length()) {
            minutesThisWeek += currentRows.optJSONObject(i)?.optInt("duration_minutes", 0)?.coerceAtLeast(0) ?: 0
        }
        val suggested = if (configuredGoal == null) {
            val historyStart = weekStart.minusWeeks(4).atStartOfDay(java.time.ZoneOffset.UTC).toInstant().toString()
            val historyRows = JSONArray(
                request(
                    "GET",
                    "/rest/v1/focus_sessions?select=created_at,duration_minutes&user_id=eq.${session.userId}&created_at=gte.${historyStart}&created_at=lt.${weekStartInstant}",
                    accessToken = session.accessToken,
                )
            )
            val totals = IntArray(4)
            for (i in 0 until historyRows.length()) {
                val row = historyRows.optJSONObject(i) ?: continue
                val timestamp = runCatching { java.time.Instant.parse(row.optString("created_at")) }.getOrNull() ?: continue
                val date = timestamp.atZone(java.time.ZoneOffset.UTC).toLocalDate()
                val daysBack = java.time.temporal.ChronoUnit.DAYS.between(date, weekStart)
                val bucket = ((daysBack - 1) / 7).toInt()
                if (bucket in totals.indices) totals[bucket] += row.optInt("duration_minutes", 0).coerceAtLeast(0)
            }
            val active = totals.filter { it > 0 }
            if (active.size < 2) null else {
                val average = active.average()
                (kotlin.math.round(average / 15.0).toInt() * 15).coerceIn(30, 4200)
            }
        } else null
        val target = configuredGoal ?: suggested
        val percent = target?.let { ((minutesThisWeek.toDouble() / it) * 100.0).toInt().coerceIn(0, 100) }
        return NativeWeeklyGoalSummary(target, minutesThisWeek, percent, target != null && minutesThisWeek >= target, configuredGoal != null, suggested != null)
    }

    /** Persist a learner-selected weekly target, then return fresh progress. */
    fun saveWeeklyGoal(session: NativeSession, weeklyGoalMinutes: Int): NativeWeeklyGoalSummary {
        require(weeklyGoalMinutes in 30..4200) { "Weekly goal must be between 30 and 4200 minutes." }
        request(
            "PATCH",
            "/rest/v1/profiles?id=eq.${session.userId}",
            JSONObject().put("weekly_goal_minutes", weeklyGoalMinutes).toString(),
            accessToken = session.accessToken,
            prefer = "return=minimal",
        )
        return loadWeeklyGoal(session)
    }

    fun loadStreakSummary(session: NativeSession): NativeStreakSummary {
        val rows = JSONArray(
            request(
                "GET",
                "/rest/v1/cortex_memory?select=current_streak,longest_streak,streak_freeze_week&user_id=eq.${session.userId}&limit=1",
                accessToken = session.accessToken,
            )
        )
        val memory = rows.optJSONObject(0)
        val current = memory?.optInt("current_streak", 0)?.coerceAtLeast(0) ?: 0
        val longest = memory?.optInt("longest_streak", 0)?.coerceAtLeast(current) ?: current
        val freezeWeek = memory?.optString("streak_freeze_week")?.takeIf { it.isNotBlank() && it != "null" }
        val today = java.time.LocalDate.now(java.time.ZoneOffset.UTC)
        val weekFields = java.time.temporal.WeekFields.ISO
        val currentWeek = "${today.get(weekFields.weekBasedYear())}-W${today.get(weekFields.weekOfWeekBasedYear()).toString().padStart(2, '0')}"
        return NativeStreakSummary(current, longest, freezeWeek != currentWeek)
    }

    /** Read the same canonical exam score history used by the web performance dashboard. */
    fun loadExamPerformanceSummary(session: NativeSession): NativeExamPerformanceSummary {
        val rows = JSONArray(
            request(
                "GET",
                "/rest/v1/cortex_memory?select=exam_scores&user_id=eq.${session.userId}&limit=1",
                accessToken = session.accessToken,
            )
        )
        val scores = rows.optJSONObject(0)?.optJSONArray("exam_scores") ?: JSONArray()
        return parseNativeExamPerformanceSummary(scores) ?: NativeExamPerformanceSummary(0, 0, 0)
    }

    fun loadUpcomingExams(session: NativeSession): List<NativeUpcomingExam> {
        val today = java.time.LocalDate.now(java.time.ZoneId.systemDefault()).toString()
        val rows = JSONArray(
            request(
                "GET",
                "/rest/v1/exams?select=id,subject,exam_date&user_id=eq.${session.userId}&exam_date=gte.$today&order=exam_date.asc&limit=5",
                accessToken = session.accessToken,
            )
        )
        return buildList {
            for (i in 0 until rows.length()) {
                val row = rows.getJSONObject(i)
                val examDate = row.optString("exam_date").take(10)
                val subject = row.optString("subject").trim()
                if (examDate.isNotBlank() && subject.isNotBlank()) {
                    add(NativeUpcomingExam(row.optString("id", "$i"), subject, examDate))
                }
            }
        }
    }

    fun createTask(session: NativeSession, title: String, description: String = "", linkedSubjectId: String = "", dueDate: String? = null): NativeTask {
        require(title.trim().isNotEmpty()) { "Enter a task title." }
        val body = JSONObject()
            .put("user_id", session.userId)
            .put("subject_id", linkedSubjectId.takeIf { it.isNotBlank() } ?: JSONObject.NULL)
            .put("title", title.trim().take(180))
            .put("description", description.trim().take(2000))
            .put("due_date", dueDate?.takeIf { it.isNotBlank() } ?: JSONObject.NULL)
            .put("completed", false)
            .put("updated_at", java.time.Instant.now().toString())
        val response = request(
            "POST",
            "/rest/v1/tasks",
            body.toString(),
            accessToken = session.accessToken,
            prefer = "return=representation",
        )
        val rows = JSONArray(response)
        if (rows.length() == 0) throw IllegalStateException("Task was not saved.")
        val row = rows.getJSONObject(0)
        return NativeTask(
            id = row.getString("id"),
            subjectId = row.optString("subject_id"),
            title = row.optString("title"),
            description = row.optString("description"),
            dueDate = row.optString("due_date").takeIf { it.isNotBlank() && it != "null" },
            completed = row.optBoolean("completed", false),
        )
    }

    /** Complete a task directly through Supabase; the function also records its canonical Cortex event. */
    fun completeTask(session: NativeSession, taskId: String) {
        require(taskId.matches(Regex("[0-9a-fA-F-]{36}"))) { "A valid task ID is required." }
        request(
            "PUT",
            "/functions/v1/native-task-complete?taskId=${java.net.URLEncoder.encode(taskId, "UTF-8")}",
            "{}",
            accessToken = session.accessToken,
        )
    }

    /** Persist a completed native focus session through the same server route used by the web app. */
    fun completeFocusSession(session: NativeSession, sessionId: String, durationMinutes: Int, mode: String, xpEarned: Int): JSONObject {
        require(sessionId.matches(Regex("[0-9a-fA-F-]{36}"))) { "A valid focus session ID is required." }
        require(durationMinutes in 1..120) { "Focus duration must be between 1 and 120 minutes." }
        val body = JSONObject()
            .put("sessionId", sessionId)
            .put("durationMinutes", durationMinutes)
            .put("durationSeconds", durationMinutes * 60)
            .put("mode", mode.take(40))
            .put("xpEarned", xpEarned.coerceIn(0, 200))
        val response = request(
            "POST",
            "/functions/v1/native-focus-complete",
            body.toString(),
            accessToken = session.accessToken,
        )
        return JSONObject(response)
    }

    fun updateLessonProgress(session: NativeSession, lessonId: String, progress: Float) {
        val percentage = nativeLessonProgressToDatabasePercentage(progress)
        request("PATCH", "/rest/v1/learn_lessons?id=eq.$lessonId&user_id=eq.${session.userId}", JSONObject().put("progress", percentage).toString(), session.accessToken, "return=minimal")
    }

    /**
     * Idempotently persist a generated lesson using its stable cloud UUID.
     * Progress is deliberately omitted so a retry cannot reset learner progress.
     */
    fun saveGeneratedLesson(session: NativeSession, payload: JSONObject) {
        val lessonId = payload.optString("id").trim()
        require(isCloudBackedNativeLessonId(lessonId)) {
            "A cloud lesson must have a valid stable ID before it can sync."
        }
        val subjectId = payload.optString("subjectId").trim()
        require(isCloudBackedNativeLessonId(subjectId)) {
            "A valid subject is required before the lesson can sync."
        }
        val blocks = runCatching { JSONArray(payload.optString("blocksJson", "[]")) }
            .getOrElse { throw IllegalArgumentException("The saved lesson content is invalid.") }
        require(nativeLessonHasReadableContent(blocks.toString())) {
            "The saved lesson has no readable teaching content and cannot sync."
        }
        val row = JSONObject()
            .put("id", lessonId)
            .put("user_id", session.userId)
            .put("subject_id", subjectId)
            .put("topic", payload.optString("topic").take(500))
            .put("title", payload.optString("title").take(255))
            .put("description", payload.optString("description").take(1000))
            .put("difficulty", normalizeNativeLessonDifficulty(payload.optString("difficulty")))
            .put("blocks", blocks)
            .put("updated_at", java.time.Instant.now().toString())
        request(
            "POST",
            "/rest/v1/learn_lessons?on_conflict=id",
            JSONArray().put(row).toString(),
            accessToken = session.accessToken,
            prefer = "resolution=merge-duplicates,return=minimal",
        )
    }

    fun createSignedExamPaperUrl(session: NativeSession, paperId: String): String {
        require(paperId.matches(Regex("[0-9a-fA-F-]{36}"))) { "Invalid paper identifier." }
        val response = JSONObject(
            request(
                "GET",
                "/functions/v1/native-exam-paper?paperId=${java.net.URLEncoder.encode(paperId, "UTF-8")}",
                accessToken = session.accessToken,
            )
        )
        val signedUrl = response.optString("signedUrl")
        if (signedUrl.isBlank()) throw IllegalStateException(response.optString("error").ifBlank { "Could not open this paper." })
        return if (signedUrl.startsWith("https://") || signedUrl.startsWith("http://")) signedUrl
        else baseUrl.trimEnd('/') + "/" + signedUrl.trimStart('/')
    }

    fun loadExamSyllabi(session: NativeSession, allowedSubjects: List<String>): List<NativeExamSyllabus> {
        if (allowedSubjects.isEmpty()) return emptyList()
        val rows = JSONArray(request("GET", "/rest/v1/syllabi?select=id,subject,board,levels&order=subject.asc", accessToken = session.accessToken))
        val allowed = allowedSubjects.map { NativeSubjectMatcher.key(it) }.toSet()
        return buildList {
            for (i in 0 until rows.length()) {
                val row = rows.getJSONObject(i)
                val subject = row.optString("subject").trim()
                val key = NativeSubjectMatcher.key(subject)
                // Exact canonical matching prevents Mathematics from surfacing
                // Additional Mathematics or Further Mathematics by substring.
                if (subject.isBlank() || key !in allowed) continue
                val levels = mutableListOf<String>()
                row.optJSONArray("levels")?.let { values -> for (j in 0 until values.length()) levels += values.optString(j) }
                add(NativeExamSyllabus(row.getString("id"), subject, row.optString("board"), levels))
            }
        }
    }

    fun loadExamPaperFacets(session: NativeSession, syllabusId: String, level: String? = null): NativeExamFacets {
        val query = "/rest/v1/past_papers?select=level,session,year&syllabus_id=eq.${java.net.URLEncoder.encode(syllabusId, "UTF-8")}" +
            (if (level.isNullOrBlank()) "" else "&level=eq.${java.net.URLEncoder.encode(level, "UTF-8")}") + "&limit=1000"
        val rows = JSONArray(request("GET", query, accessToken = session.accessToken))
        val levels = linkedSetOf<String>(); val sessions = linkedSetOf<String>(); val years = linkedSetOf<Int>()
        for (i in 0 until rows.length()) {
            val row = rows.getJSONObject(i)
            row.optString("level").takeIf { it.isNotBlank() }?.let(levels::add)
            row.optString("session").takeIf { it.isNotBlank() }?.let(sessions::add)
            if (!row.isNull("year")) years += row.optInt("year")
        }
        return NativeExamFacets(levels.sorted(), sessions.sorted(), years.sortedDescending())
    }

    fun loadExamPapers(session: NativeSession, syllabusId: String, level: String, examSession: String, year: Int): List<NativeExamPaper> {
        val query = "/rest/v1/past_papers?select=id,level,session,year,paper_number,variant,kind,file_path,source_url,file_size_bytes,page_count" +
            "&syllabus_id=eq.${java.net.URLEncoder.encode(syllabusId, "UTF-8")}" +
            "&level=eq.${java.net.URLEncoder.encode(level, "UTF-8")}" +
            "&session=eq.${java.net.URLEncoder.encode(examSession, "UTF-8")}" +
            "&year=eq.$year&order=paper_number.asc,variant.asc,kind.asc&limit=100"
        val rows = JSONArray(request("GET", query, accessToken = session.accessToken))
        return buildList {
            for (i in 0 until rows.length()) {
                val row = rows.getJSONObject(i)
                add(NativeExamPaper(row.getString("id"), row.optString("level"), row.optString("session"), row.optInt("year"), row.optInt("paper_number"), row.optInt("variant"), row.optString("kind"), row.optString("file_path"), row.optString("source_url").takeIf { it.startsWith("http") }, row.optLong("file_size_bytes"), row.optInt("page_count").takeIf { !row.isNull("page_count") }))
            }
        }
    }

    fun recordPastPaperActivity(session: NativeSession, paperId: String, eventId: String, durationSeconds: Int): Boolean {
        require(paperId.isNotBlank() && eventId.isNotBlank()) { "Paper activity identifiers are missing." }
        val response = JSONObject(
            request(
                "POST",
                "/functions/v1/native-past-paper-activity",
                JSONObject()
                    .put("paperId", paperId)
                    .put("eventId", eventId)
                    .put("durationSeconds", durationSeconds.coerceIn(0, 14_400))
                    .toString(),
                accessToken = session.accessToken,
                connectTimeoutMs = 6_000,
                readTimeoutMs = 8_000,
            )
        )
        if (!response.optBoolean("persisted")) throw IllegalStateException("Practice activity was not confirmed by Cortex.")
        return response.optBoolean("duplicate")
    }

    /** Run a tiny authenticated Gemini connectivity check without exposing provider credentials. */
    fun testGeminiConnection(session: NativeSession): NativeGeminiDiagnostic {
        require(session.accessToken.isNotBlank()) { "Sign in before testing the AI connection." }
        val response = JSONObject(
            request(
                "POST",
                "/functions/v1/cortex-gemini-probe",
                JSONObject().toString(),
                accessToken = session.accessToken,
            )
        )
        return NativeGeminiDiagnostic(
            status = response.optString("status", "unknown"),
            provider = response.optString("provider", "gemini"),
            model = response.optString("model").takeIf { it.isNotBlank() },
            latencyMs = response.optLong("latencyMs").takeIf { it > 0 },
            reason = response.optString("reason").takeIf { it.isNotBlank() },
        )
    }

    /** Read provider availability from the authenticated Supabase runtime without exposing secrets. */
    fun loadCortexAiHealth(session: NativeSession): NativeCortexAiHealth {
        require(session.accessToken.isNotBlank()) { "Sign in before checking Cortex AI configuration." }
        val response = JSONObject(request("GET", "/functions/v1/cortex-ai-health", accessToken = session.accessToken))
        val orderJson = response.optJSONArray("providerOrder") ?: JSONArray()
        val order = buildList {
            for (index in 0 until orderJson.length()) {
                val provider = orderJson.optString(index)
                if (provider.isNotBlank()) add(provider)
            }
        }
        val providerJson = response.optJSONObject("providers") ?: JSONObject()
        val providers = linkedMapOf<String, NativeCortexProviderStatus>()
        val keys = providerJson.keys()
        while (keys.hasNext()) {
            val name = keys.next()
            val value = providerJson.optJSONObject(name) ?: continue
            providers[name] = NativeCortexProviderStatus(
                configured = value.optBoolean("configured", false),
                multimodal = value.optBoolean("multimodal", false),
            )
        }
        val runtime = response.optJSONObject("runtime")
        return NativeCortexAiHealth(
            status = response.optString("status", "unknown"),
            providerOrder = order,
            providers = providers,
            maxChainMs = (runtime?.optLong("maxProviderChainMs") ?: runtime?.optLong("maxChainMs"))?.takeIf { it > 0 },
        )
    }

    private fun sessionFromAuthResponse(response: String, fallbackEmail: String): NativeSession {
        val json = JSONObject(response)
        val user = json.optJSONObject("user") ?: error("Supabase did not return a user.")
        return NativeSession(json.getString("access_token"), json.optString("refresh_token"), user.getString("id"), user.optString("email", fallbackEmail))
    }

    fun generateNativeExam(session: NativeSession, subject: String, subjectId: String?, count: Int, difficulty: String): JSONObject {
        val body = JSONObject().put("subject", subject).put("questionCount", count).put("difficulty", difficulty)
        if (!subjectId.isNullOrBlank()) body.put("subjectId", subjectId)
        return JSONObject(request(
            "POST", "/functions/v1/native-exam-sim/generate", body.toString(),
            accessToken = session.accessToken, readTimeoutMs = 60_000,
        ))
    }

    fun markNativeExam(session: NativeSession, subject: String, subjectId: String?, paperId: String, answers: JSONObject, attemptId: String, timeTakenSeconds: Int): JSONObject {
        require(attemptId.isNotBlank()) { "A saved exam attempt ID is required before submission." }
        require(paperId.isNotBlank()) { "The secured exam paper ID is missing. Generate the paper again." }
        val body = JSONObject().put("subject", subject).put("paperId", paperId).put("answers", answers)
            .put("attemptId", attemptId).put("timeTakenSeconds", timeTakenSeconds.coerceIn(0, 14_400))
        if (!subjectId.isNullOrBlank()) body.put("subjectId", subjectId)
        return JSONObject(request(
            "POST", "/functions/v1/native-exam-sim/mark", body.toString(),
            accessToken = session.accessToken, readTimeoutMs = 60_000,
        ))
    }

    /** Register an FCM token against this authenticated installation. */
    fun registerPushDevice(session: NativeSession, installationId: String, token: String) {
        require(installationId.length in 16..128) { "Invalid installation identifier." }
        require(token.length in 32..4096) { "Invalid push token." }
        request("POST", "/functions/v1/register-push-device",
            JSONObject().put("action", "register").put("installation_id", installationId).put("fcm_token", token).toString(),
            accessToken = session.accessToken)
    }

    /** Revoke this installation's token when the learner signs out. */
    fun unregisterPushDevice(session: NativeSession, installationId: String) {
        require(installationId.length in 16..128) { "Invalid installation identifier." }
        request("POST", "/functions/v1/register-push-device",
            JSONObject().put("action", "unregister").put("installation_id", installationId).toString(),
            accessToken = session.accessToken)
    }

    fun loadNotifications(session: NativeSession, limit: Int = 60): List<NativeNotificationItem> {
        val rows = JSONArray(request(
            "GET",
            "/rest/v1/app_notifications?select=id,type,priority,title,body,href,created_at,read_at,metadata&user_id=eq.${session.userId}&order=created_at.desc&limit=${limit.coerceIn(1, 100)}",
            accessToken = session.accessToken,
        ))
        return buildList {
            for (index in 0 until rows.length()) {
                val row = rows.optJSONObject(index) ?: continue
                val rawHref = row.optString("href").takeIf { it.isNotBlank() && it != "null" }
                add(
                    NativeNotificationItem(
                        id = row.optString("id"),
                        type = row.optString("type", "system"),
                        priority = row.optString("priority", "normal"),
                        title = row.optString("title"),
                        body = row.optString("body"),
                        href = rawHref?.takeIf(::isSafeNativeNotificationHref),
                        createdAt = row.optString("created_at"),
                        readAt = row.optString("read_at").takeIf { it.isNotBlank() && it != "null" },
                    )
                )
            }
        }
    }

    fun markNotificationRead(session: NativeSession, notificationId: String) {
        require(notificationId.matches(Regex("[0-9a-fA-F-]{36}"))) { "A valid notification ID is required." }
        request(
            "PATCH",
            "/rest/v1/app_notifications?id=eq.$notificationId&user_id=eq.${session.userId}",
            JSONObject().put("read_at", java.time.Instant.now().toString()).toString(),
            accessToken = session.accessToken,
            prefer = "return=minimal",
        )
    }

    fun markAllNotificationsRead(session: NativeSession) {
        request(
            "PATCH",
            "/rest/v1/app_notifications?user_id=eq.${session.userId}&read_at=is.null",
            JSONObject().put("read_at", java.time.Instant.now().toString()).toString(),
            accessToken = session.accessToken,
            prefer = "return=minimal",
        )
    }


    internal fun loadSchoolAnnouncements(session: NativeSession, limit: Int = 100): List<NativeSchoolAnnouncement> {
        val rows = JSONArray(request(
            "GET",
            "/rest/v1/school_announcement_recipients?select=announcement_id,delivered_at,read_at,school_announcements!inner(id,title,body,priority,published_at,group_id)&user_id=eq.${session.userId}&order=delivered_at.desc&limit=${limit.coerceIn(1, 100)}",
            accessToken = session.accessToken,
        ))
        return buildList {
            for (index in 0 until rows.length()) {
                val row = rows.optJSONObject(index) ?: continue
                val announcement = row.optJSONObject("school_announcements") ?: continue
                add(
                    NativeSchoolAnnouncement(
                        id = announcement.optString("id"),
                        title = announcement.optString("title"),
                        body = announcement.optString("body"),
                        priority = announcement.optString("priority", "normal"),
                        publishedAt = announcement.optString("published_at"),
                        deliveredAt = row.optString("delivered_at"),
                        readAt = row.optString("read_at").takeIf { it.isNotBlank() && it != "null" },
                        groupScoped = !announcement.isNull("group_id"),
                    )
                )
            }
        }
    }

    fun markSchoolAnnouncementRead(session: NativeSession, announcementId: String) {
        require(announcementId.matches(Regex("[0-9a-fA-F-]{36}"))) { "A valid announcement ID is required." }
        request(
            "PATCH",
            "/rest/v1/app_notifications?user_id=eq.${session.userId}&metadata->>announcementId=eq.$announcementId&read_at=is.null",
            JSONObject().put("read_at", java.time.Instant.now().toString()).toString(),
            accessToken = session.accessToken,
            prefer = "return=minimal",
        )
    }

    internal fun loadTeacherLearnerConversations(session: NativeSession): List<NativeTeacherConversation> {
        val rows = JSONArray(request(
            "GET",
            "/rest/v1/teacher_learner_conversations?select=id,institution_id,group_id,teacher_id,learner_id,subject,topic,status,last_message_at&order=last_message_at.desc&limit=100",
            accessToken = session.accessToken,
        ))
        return buildList {
            for (index in 0 until rows.length()) {
                val row = rows.optJSONObject(index) ?: continue
                add(NativeTeacherConversation(
                    id = row.optString("id"),
                    teacherId = row.optString("teacher_id"),
                    learnerId = row.optString("learner_id"),
                    subject = row.optString("subject"),
                    topic = row.optString("topic"),
                    status = row.optString("status", "open"),
                    lastMessageAt = row.optString("last_message_at"),
                ))
            }
        }
    }

    internal fun loadTeacherLearnerMessages(session: NativeSession, conversationId: String): List<NativeTeacherMessage> {
        require(conversationId.matches(Regex("[0-9a-fA-F-]{36}"))) { "Invalid conversation ID." }
        val rows = JSONArray(request(
            "GET",
            "/rest/v1/teacher_learner_messages?select=id,conversation_id,sender_id,message_kind,body,context_label,created_at,read_at&conversation_id=eq.$conversationId&order=created_at.asc&limit=200",
            accessToken = session.accessToken,
        ))
        return buildList {
            for (index in 0 until rows.length()) {
                val row = rows.optJSONObject(index) ?: continue
                add(NativeTeacherMessage(
                    id = row.optString("id"),
                    senderId = row.optString("sender_id"),
                    kind = row.optString("message_kind", "message"),
                    body = row.optString("body"),
                    contextLabel = row.optString("context_label").takeIf { it.isNotBlank() && it != "null" },
                    createdAt = row.optString("created_at"),
                    readAt = row.optString("read_at").takeIf { it.isNotBlank() && it != "null" },
                ))
            }
        }
    }

    internal fun replyToTeacherConversation(session: NativeSession, conversationId: String, body: String): String {
        require(body.trim().isNotEmpty() && body.length <= 8000) { "Write a message of up to 8,000 characters." }
        val response = request(
            "POST",
            "/rest/v1/rpc/reply_teacher_learner_conversation",
            JSONObject().put("p_conversation_id", conversationId).put("p_body", body.trim())
                .put("p_message_kind", "message").put("p_context_label", JSONObject.NULL).toString(),
            accessToken = session.accessToken,
        )
        return response.trim().trim('"')
    }

    internal fun markTeacherConversationRead(session: NativeSession, conversationId: String) {
        request(
            "POST",
            "/rest/v1/rpc/mark_teacher_learner_messages_read",
            JSONObject().put("p_conversation_id", conversationId).toString(),
            accessToken = session.accessToken,
        )
    }

    fun loadNotificationPreferences(session: NativeSession): NativeNotificationPreferences {
        val rows = JSONArray(request(
            "GET",
            "/rest/v1/notification_preferences?select=enabled,study_reminders,streaks,achievements,cortex_insights,lesson_ready,exam_ready,exam_results,deadlines,announcements,system,timezone,quiet_hours_start,quiet_hours_end&user_id=eq.${session.userId}&limit=1",
            accessToken = session.accessToken,
        ))
        if (rows.length() == 0) return saveNotificationPreferences(session, NativeNotificationPreferences())
        val row = rows.getJSONObject(0)
        if (row.optString("timezone", "UTC") == "UTC") {
            request(
                "PATCH",
                "/rest/v1/notification_preferences?user_id=eq.${session.userId}",
                JSONObject().put("timezone", java.time.ZoneId.systemDefault().id).toString(),
                accessToken = session.accessToken,
                prefer = "return=minimal",
            )
        }
        val preferences = row.toNativeNotificationPreferences()
        return if (preferences.timezone == "UTC") {
            preferences.copy(timezone = java.time.ZoneId.systemDefault().id)
        } else preferences
    }

    fun saveNotificationPreferences(session: NativeSession, preferences: NativeNotificationPreferences): NativeNotificationPreferences {
        val body = JSONObject()
            .put("user_id", session.userId)
            .put("enabled", preferences.enabled)
            .put("study_reminders", preferences.studyReminders)
            .put("streaks", preferences.streaks)
            .put("achievements", preferences.achievements)
            .put("cortex_insights", preferences.cortexInsights)
            .put("lesson_ready", preferences.lessonReady)
            .put("exam_ready", preferences.examReady)
            .put("exam_results", preferences.examResults)
            .put("deadlines", preferences.deadlines)
            .put("announcements", preferences.announcements)
            .put("system", preferences.system)
            .put("engagement_reminders", preferences.studyReminders)
            .put("timezone", preferences.timezone.ifBlank { java.time.ZoneId.systemDefault().id })
            .put("quiet_hours_start", preferences.quietHoursStart)
            .put("quiet_hours_end", preferences.quietHoursEnd)
            .put("updated_at", java.time.Instant.now().toString())
        val rows = JSONArray(request(
            "POST",
            "/rest/v1/notification_preferences?on_conflict=user_id",
            body.toString(),
            accessToken = session.accessToken,
            prefer = "resolution=merge-duplicates,return=representation",
        ))
        return if (rows.length() > 0) rows.getJSONObject(0).toNativeNotificationPreferences() else preferences
    }

    private fun JSONObject.toNativeNotificationPreferences() = NativeNotificationPreferences(
        enabled = optBoolean("enabled", true),
        studyReminders = optBoolean("study_reminders", true),
        streaks = optBoolean("streaks", true),
        achievements = optBoolean("achievements", true),
        cortexInsights = optBoolean("cortex_insights", true),
        lessonReady = optBoolean("lesson_ready", true),
        examReady = optBoolean("exam_ready", true),
        examResults = optBoolean("exam_results", true),
        deadlines = optBoolean("deadlines", true),
        announcements = optBoolean("announcements", true),
        system = optBoolean("system", true),
        timezone = optString("timezone", java.time.ZoneId.systemDefault().id),
        quietHoursStart = optString("quiet_hours_start", "21:00:00"),
        quietHoursEnd = optString("quiet_hours_end", "08:00:00"),
    )

    /** Read the signed-in learner's own school fee ledgers through the same secured database RPC contract as web. */
    fun loadMySchoolFeeLedgers(session: NativeSession): JSONArray {
        val memberships = JSONArray(request(
            "POST",
            "/rest/v1/rpc/list_my_school_student_institutions",
            "{}",
            accessToken = session.accessToken,
        ))
        val result = JSONArray()
        for (index in 0 until memberships.length()) {
            val institution = memberships.getJSONObject(index)
            val institutionId = institution.getString("institution_id")
            val rows = JSONArray(request(
                "POST",
                "/rest/v1/rpc/get_school_fee_ledger",
                JSONObject()
                    .put("p_institution_id", institutionId)
                    .put("p_learner_id", session.userId)
                    .toString(),
                accessToken = session.accessToken,
            ))
            val totals = mutableMapOf<String, Triple<java.math.BigInteger, java.math.BigInteger, java.math.BigInteger>>()
            for (rowIndex in 0 until rows.length()) {
                val row = rows.getJSONObject(rowIndex)
                val currency = row.optString("currency_code")
                val amount = row.optString("amount_minor").toBigIntegerOrNull() ?: java.math.BigInteger.ZERO
                val current = totals[currency] ?: Triple(java.math.BigInteger.ZERO, java.math.BigInteger.ZERO, java.math.BigInteger.ZERO)
                totals[currency] = when {
                    row.optString("entry_type") == "charge" -> Triple(current.first + amount, current.second, current.third)
                    row.optString("entry_type") == "payment" && row.optString("payment_status") == "confirmed" -> Triple(current.first, current.second + amount, current.third)
                    row.optString("entry_type") == "payment" && row.optString("payment_status") == "reported" -> Triple(current.first, current.second, current.third + amount)
                    else -> current
                }
            }
            val balances = JSONObject()
            totals.forEach { (currency, values) ->
                balances.put(currency, JSONObject()
                    .put("currency", currency)
                    .put("chargesMinor", values.first.toString())
                    .put("confirmedPaymentsMinor", values.second.toString())
                    .put("pendingPaymentsMinor", values.third.toString())
                    .put("outstandingMinor", (values.first - values.second).toString()))
            }
            result.put(JSONObject()
                .put("institution_id", institutionId)
                .put("institution_name", institution.optString("institution_name"))
                .put("entries", rows)
                .put("balances", balances))
        }
        return result
    }

    private fun request(method: String, path: String, body: String? = null, accessToken: String? = null, prefer: String? = null, urlBase: String = baseUrl, connectTimeoutMs: Int = 10_000, readTimeoutMs: Int = 10_000): String {
        val connection = (URL(urlBase + path).openConnection() as HttpURLConnection).apply {
            requestMethod = method; connectTimeout = connectTimeoutMs; readTimeout = readTimeoutMs
            setRequestProperty("apikey", anonKey); setRequestProperty("Authorization", "Bearer ${accessToken ?: anonKey}")
            setRequestProperty("Content-Type", "application/json"); setRequestProperty("Accept", "application/json")
            if (prefer != null) setRequestProperty("Prefer", prefer)
        }
        try {
            if (body != null) { connection.doOutput = true; connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) } }
            val code = connection.responseCode
            val stream = if (code in 200..299) connection.inputStream else connection.errorStream
            val text = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            if (code !in 200..299) {
                val message = runCatching { val json = JSONObject(text); json.optString("msg").ifBlank { json.optString("message") }.ifBlank { json.optString("error_description").ifBlank { json.optString("error") } } }.getOrNull()
                throw IllegalStateException(message?.ifBlank { null } ?: "Request failed ($code)")
            }
            return text
        } finally { connection.disconnect() }
    }
}

data class NativeGeminiDiagnostic(
    val status: String,
    val provider: String,
    val model: String?,
    val latencyMs: Long?,
    val reason: String?,
)

data class NativeCortexProviderStatus(val configured: Boolean, val multimodal: Boolean)

data class NativeCortexAiHealth(
    val status: String,
    val providerOrder: List<String>,
    val providers: Map<String, NativeCortexProviderStatus>,
    val maxChainMs: Long?,
)

data class NativeTask(val id: String, val subjectId: String, val title: String, val description: String, val dueDate: String?, val completed: Boolean)
data class NativeUpcomingExam(val id: String, val subject: String, val examDate: String)
data class NativeStreakSummary(val currentStreak: Int, val longestStreak: Int, val freezeAvailable: Boolean)
data class NativeRetentionRiskTopic(
    val subject: String,
    val topic: String,
    val masteryScore: Int,
    val daysSinceReview: Int,
    val riskScore: Int,
    val trend: Double,
)
data class NativeWeeklyGoalSummary(
    val weeklyGoalMinutes: Int?,
    val minutesThisWeek: Int,
    val percentComplete: Int?,
    val goalMet: Boolean,
    val goalSourceSet: Boolean,
    val goalSourceHistory: Boolean,
)

data class NativeSession(val accessToken: String, val refreshToken: String, val userId: String, val email: String)

data class NativeProfile(val id: String, val email: String, val displayName: String, val studyLevel: String, val subjects: List<String>, val onboardingCompleted: Boolean)

data class NativeTimetableSlot(val id: String, val subject: String, val startTime: String, val endTime: String, val isBreak: Boolean)

data class NativeExamSyllabus(val id:String,val subject:String,val board:String,val levels:List<String>)
data class NativeExamFacets(val levels:List<String>,val sessions:List<String>,val years:List<Int>)
data class NativeExamPaper(val id:String,val level:String,val session:String,val year:Int,val paperNumber:Int,val variant:Int,val kind:String,val filePath:String,val sourceUrl:String?,val fileSizeBytes:Long=0L,val pageCount:Int?=null)

data class NativeNotificationItem(
    val id: String,
    val type: String,
    val priority: String,
    val title: String,
    val body: String,
    val href: String?,
    val createdAt: String,
    val readAt: String?,
)

data class NativeNotificationPreferences(
    val enabled: Boolean = true,
    val studyReminders: Boolean = true,
    val streaks: Boolean = true,
    val achievements: Boolean = true,
    val cortexInsights: Boolean = true,
    val lessonReady: Boolean = true,
    val examReady: Boolean = true,
    val examResults: Boolean = true,
    val deadlines: Boolean = true,
    val announcements: Boolean = true,
    val system: Boolean = true,
    val timezone: String = java.time.ZoneId.systemDefault().id,
    val quietHoursStart: String = "21:00:00",
    val quietHoursEnd: String = "08:00:00",
)

internal fun isSafeNativeNotificationHref(href: String): Boolean {
    if (!href.startsWith("/") || href.startsWith("//") || href.contains("://")) return false
    if (href.contains("\\") || href.split("/").any { it == ".." }) return false
    return true
}

data class NativeTeacherConversation(
    val id: String, val teacherId: String, val learnerId: String,
    val subject: String, val topic: String, val status: String, val lastMessageAt: String
)

data class NativeTeacherMessage(
    val id: String, val senderId: String, val kind: String, val body: String,
    val contextLabel: String?, val createdAt: String, val readAt: String?
)
