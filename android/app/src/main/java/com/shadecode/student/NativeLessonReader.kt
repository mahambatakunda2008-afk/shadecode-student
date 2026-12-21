package com.shadecode.student

import android.content.Context
import android.os.SystemClock
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import com.shadecode.student.core.LearningProgress
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

internal fun nativeLearnerMemoryEventId(
    accountId: String,
    lessonId: String,
    eventType: String,
    sectionIndex: Int? = null,
): String {
    val identity = listOf(accountId, lessonId, eventType, sectionIndex?.toString().orEmpty()).joinToString("|")
    val digest = UUID.nameUUIDFromBytes(identity.toByteArray(Charsets.UTF_8)).toString().replace("-", "")
    return "le_$digest"
}

internal fun nativeActiveReadingDurationSeconds(
    accumulatedSeconds: Long,
    startedAtElapsedMs: Long?,
    nowElapsedMs: Long,
): Int {
    val activeSeconds = startedAtElapsedMs?.let { ((nowElapsedMs - it).coerceAtLeast(0L) / 1000L) } ?: 0L
    return (accumulatedSeconds.coerceAtLeast(0L) + activeSeconds).coerceIn(0L, 300L).toInt()
}

internal data class NativeLessonBlock(
    val type: String,
    val title: String,
    val content: String,
    val formula: String? = null,
    val exampleQuestion: String? = null,
    val exampleAnswer: String? = null,
    val steps: List<String> = emptyList(),
    val options: List<String> = emptyList(),
    val answer: String? = null,
)

private fun firstText(item: JSONObject, vararg keys: String): String =
    keys.asSequence().map { item.optString(it) }.firstOrNull { it.isNotBlank() }.orEmpty()

private fun parseStringArray(value: Any?): List<String> = when (value) {
    is JSONArray -> buildList { for (i in 0 until value.length()) value.optString(i).takeIf { it.isNotBlank() }?.let(::add) }
    is String -> value.lines().map { it.trim() }.filter { it.isNotBlank() }
    else -> emptyList()
}

internal fun parseNativeLessonBlocks(json: String): List<NativeLessonBlock> = runCatching {
    val array = JSONArray(json)
    buildList {
        for (i in 0 until array.length()) {
            val item = array.optJSONObject(i) ?: continue
            val example = item.optJSONObject("example")
            val steps = parseStringArray(item.opt("steps"))
                .ifEmpty { parseStringArray(item.opt("step")) }
            add(
                NativeLessonBlock(
                    type = firstText(item, "type", "kind").ifBlank { "concept" },
                    title = firstText(item, "title", "heading"),
                    content = firstText(item, "content", "text", "body", "explanation", "description"),
                    formula = firstText(item, "formula", "equation").takeIf { it.isNotBlank() },
                    exampleQuestion = example?.let { firstText(it, "question", "prompt") }
                        ?.takeIf { it.isNotBlank() },
                    exampleAnswer = example?.let { firstText(it, "answer", "solution", "reasoning") }
                        ?.takeIf { it.isNotBlank() },
                    steps = steps,
                    options = parseStringArray(item.opt("options")),
                    answer = firstText(item, "answer", "correctAnswer").takeIf { it.isNotBlank() },
                ),
            )
        }
    }
}.getOrDefault(emptyList())

internal fun nativeLessonProgressForCurrentBlock(currentIndex: Int, blockCount: Int): Float =
    if (blockCount <= 0) 0f else currentIndex.coerceIn(0, blockCount).toFloat() / blockCount

internal fun nativeLessonResumeIndex(
    progress: Float,
    blockCount: Int,
    lastSectionId: String? = null,
): Int {
    if (blockCount <= 0) return 0
    // Prefer the exact section the learner last opened. The percentage is a
    // completion measure and can be ahead of the last visited section because
    // progress is intentionally monotonic when learners navigate backwards.
    val savedSectionIndex = lastSectionId
        ?.takeIf { it.startsWith("block:") }
        ?.removePrefix("block:")
        ?.toIntOrNull()
        ?.takeIf { it in 0 until blockCount }
    return savedSectionIndex
        ?: (progress.coerceIn(0f, 1f) * blockCount).toInt().coerceIn(0, blockCount - 1)
}

internal fun nativeLessonRestoredProgress(cachedProgress: Float?, lessonProgress: Float): Float =
    maxOf(cachedProgress ?: 0f, lessonProgress).coerceIn(0f, 1f)

internal fun nativeLessonNextProgress(currentProgress: Float, requestedProgress: Float): Float =
    maxOf(currentProgress.coerceIn(0f, 1f), requestedProgress.coerceIn(0f, 1f))

@Composable
fun NativeLessonReader(
    context: Context,
    session: NativeSession,
    lesson: NativeLessonEntity,
    database: NativeDatabase,
    api: NativeApi,
    regenerating: Boolean,
    onRegenerate: () -> Unit,
    onBack: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    val progressWriteMutex = remember(session.userId, lesson.id) { Mutex() }
    val localLearningStore = remember(context, session.userId) {
        AndroidLocalLearningStore(context.applicationContext, session.userId)
    }
    val speechPlayer = remember { NativeFliteSpeechPlayer() }
    var speechJob by remember { mutableStateOf<Job?>(null) }
    var speechPlaying by remember { mutableStateOf(false) }
    var speechStatus by remember { mutableStateOf("Offline voice is built into Shadecode Student.") }
    BackHandler(onBack = onBack)
    androidx.compose.runtime.DisposableEffect(lesson.id) {
        onDispose {
            speechPlayer.stop()
            speechJob?.cancel()
        }
    }
    var current by remember { mutableStateOf(0) }
    LaunchedEffect(lesson.id, current) {
        // Changing lesson sections interrupts the previous section's audio.
        speechPlayer.stop()
        speechJob?.cancel()
        speechJob = null
        speechPlaying = false
    }
    val blocks = remember(lesson.blocksJson) { parseNativeLessonBlocks(lesson.blocksJson) }
    var progress by remember { mutableStateOf(lesson.progress.coerceIn(0f, 1f)) }
    var saved by remember { mutableStateOf(false) }
    var checkinQueued by remember(session.userId, lesson.id) { mutableStateOf(false) }
    var checkinStatus by remember(session.userId, lesson.id) { mutableStateOf<String?>(null) }

    val lifecycleOwner = androidx.lifecycle.compose.LocalLifecycleOwner.current
    var activeReadingStartedAt by remember(session.userId, lesson.id, current) { mutableStateOf<Long?>(null) }
    var activeReadingAccumulatedSeconds by remember(session.userId, lesson.id, current) { mutableStateOf(0L) }
    val memoryStore = remember(context) { NativeStore(context) }
    var memorySubjectName by remember(session.userId, lesson.subjectId) { mutableStateOf<String?>(null) }

    LaunchedEffect(session.userId, lesson.subjectId) {
        memorySubjectName = withContext(Dispatchers.IO) {
            val cached = memoryStore.readCachedLearnerSubjectName(session.userId, lesson.subjectId)
            val remote = runCatching { api.loadSubjectName(session, lesson.subjectId) }.getOrNull()
            remote?.let { memoryStore.cacheLearnerSubjectName(session.userId, lesson.subjectId, it) }
            val resolved = remote ?: cached
            if (!resolved.isNullOrBlank()) {
                val snapshot = runCatching {
                    api.loadLearnerMemoryContext(session, resolved, lesson.topic)
                }.getOrDefault("")
                if (snapshot.isNotBlank()) {
                    memoryStore.saveLearnerMemoryContext(session.userId, resolved, lesson.topic, snapshot)
                }
            }
            resolved
        }
    }

    LaunchedEffect(session.userId, lesson.id, memorySubjectName) {
        // Queue locally first. The network-constrained worker delivers this when online.
        val subjectName = memorySubjectName ?: return@LaunchedEffect
        withContext(Dispatchers.IO) {
            val eventId = "le_" + UUID.randomUUID().toString().replace("-", "")
            database.sync().enqueueIfAbsent(
                NativePendingSyncEntity(
                    operation = "learner_memory_event",
                    accountId = session.userId,
                    operationId = eventId,
                    payload = JSONObject().put("eventType", "lesson_opened")
                        .put("subject", subjectName).put("topic", lesson.topic)
                        .put("eventId", eventId).put("metadata", JSONObject()).toString(),
                ),
            )
            NativeSyncWorker.schedule(context)
        }
    }

    LaunchedEffect(session.userId, lesson.id, current, memorySubjectName) {
        val subjectName = memorySubjectName ?: return@LaunchedEffect
        if (current !in blocks.indices) return@LaunchedEffect
        val eventId = nativeLearnerMemoryEventId(session.userId, lesson.id, "lesson_section_viewed", current)
        withContext(Dispatchers.IO) {
            database.sync().enqueueIfAbsent(
                NativePendingSyncEntity(
                    operation = "learner_memory_event",
                    accountId = session.userId,
                    operationId = eventId,
                    payload = JSONObject().put("eventType", "lesson_section_viewed")
                        .put("subject", subjectName).put("topic", lesson.topic)
                        .put("eventId", eventId)
                        .put("metadata", JSONObject().put("sectionId", "block:$current")).toString(),
                ),
            )
            NativeSyncWorker.schedule(context)
        }
    }

    fun flushActiveReadingTime() {
        val subjectName = memorySubjectName
        val durationSeconds = nativeActiveReadingDurationSeconds(
            activeReadingAccumulatedSeconds,
            activeReadingStartedAt,
            SystemClock.elapsedRealtime(),
        )
        activeReadingStartedAt = null
        activeReadingAccumulatedSeconds = 0L
        if (subjectName == null || durationSeconds < 5) return
        CoroutineScope(Dispatchers.IO).launch {
            runCatching {
                val eventId = "le_" + UUID.randomUUID().toString().replace("-", "")
                database.sync().enqueueIfAbsent(
                    NativePendingSyncEntity(
                        operation = "learner_memory_event",
                        accountId = session.userId,
                        operationId = eventId,
                        payload = JSONObject().put("eventType", "lesson_reading_time")
                            .put("subject", subjectName).put("topic", lesson.topic)
                            .put("eventId", eventId)
                            .put("metadata", JSONObject().put("durationSeconds", durationSeconds)).toString(),
                    ),
                )
                NativeSyncWorker.schedule(context)
            }
        }
    }

    androidx.compose.runtime.DisposableEffect(lifecycleOwner, session.userId, lesson.id, current, memorySubjectName) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_RESUME -> {
                    if (activeReadingStartedAt == null) activeReadingStartedAt = SystemClock.elapsedRealtime()
                }
                Lifecycle.Event.ON_PAUSE, Lifecycle.Event.ON_STOP -> flushActiveReadingTime()
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        if (lifecycleOwner.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED) && activeReadingStartedAt == null) {
            activeReadingStartedAt = SystemClock.elapsedRealtime()
        }
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
            flushActiveReadingTime()
        }
    }

    LaunchedEffect(session.userId, lesson.id, lesson.blocksJson, lesson.progress) {
        // Reset the reader before loading another account's snapshot. The effect key
        // includes the account so switching learners cannot leave the previous
        // learner's in-memory progress visible when the new account has no cache.
        current = 0
        progress = lesson.progress.coerceIn(0f, 1f)
        listState.scrollToItem(0)
        val cached = withContext(Dispatchers.IO) {
            localLearningStore.getProgress(session.userId, lesson.id)
        }
        val restored = nativeLessonRestoredProgress(cached?.progress, lesson.progress)
        progress = restored
        current = nativeLessonResumeIndex(restored, blocks.size, cached?.lastSectionId)
        // A reader can be reused while the signed-in learner or lesson changes.
        // Never carry the previous reader's scroll position into the new lesson.
        listState.scrollToItem(0)
    }

    fun recordLessonCheckin(understanding: String) {
        val subjectName = memorySubjectName ?: return
        if (understanding !in setOf("explain", "apply", "review") || checkinQueued) return
        checkinQueued = true
        checkinStatus = "Saving reflection on this device…"
        scope.launch {
            val savedLocally = withContext(Dispatchers.IO) {
                runCatching {
                    val eventId = "le_" + UUID.randomUUID().toString().replace("-", "")
                    database.sync().enqueueIfAbsent(
                        NativePendingSyncEntity(
                            operation = "learner_memory_event",
                            accountId = session.userId,
                            operationId = eventId,
                            payload = JSONObject().put("eventType", "lesson_checkin")
                                .put("subject", subjectName).put("topic", lesson.topic)
                                .put("eventId", eventId)
                                .put("metadata", JSONObject().put("understanding", understanding)).toString(),
                        ),
                    )
                    NativeSyncWorker.schedule(context)
                }.isSuccess
            }
            checkinQueued = savedLocally
            checkinStatus = if (savedLocally) {
                "Reflection saved on this device. It will sync when online."
            } else {
                "Could not save this reflection. Please try again."
            }
        }
    }

    fun saveProgress(value: Float) {
        val requested = value.coerceIn(0f, 1f)
        // Reading an earlier section is revision, not lost learning. Keep the
        // furthest completed point while still allowing the learner to navigate back.
        progress = nativeLessonNextProgress(progress, requested)
        val requestedSectionId = "block:$current"
        saved = false
        scope.launch {
            progressWriteMutex.withLock {
                var durableProgress = requested
                withContext(Dispatchers.IO) {
                    val previous = localLearningStore.getProgress(session.userId, lesson.id)
                    durableProgress = nativeLessonNextProgress(previous?.progress ?: 0f, requested)
                    localLearningStore.saveProgress(
                        LearningProgress(
                            learnerId = session.userId,
                            lessonId = lesson.id,
                            completed = durableProgress >= 1f,
                            lastSectionId = requestedSectionId,
                            updatedAtEpochMillis = System.currentTimeMillis(),
                            revision = previous?.revision ?: 0L,
                            progress = durableProgress,
                        ),
                    )
                }
                progress = nativeLessonNextProgress(progress, durableProgress)
                saved = true
            }
        }
    }

    LazyColumn(
        state = listState,
        modifier = Modifier.fillMaxWidth(),
        contentPadding = PaddingValues(20.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        item {
            TextButton(onClick = onBack) { Text("← Back to Learn") }
            Text(lesson.title, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
            if (lesson.description.isNotBlank()) {
                Spacer(Modifier.height(6.dp))
                Text(lesson.description, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Spacer(Modifier.height(12.dp))
            LinearProgressIndicator(progress = { progress }, modifier = Modifier.fillMaxWidth())
            Spacer(Modifier.height(4.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text("${(progress * 100).toInt()}% complete", style = MaterialTheme.typography.labelMedium)
                if (saved) Text("Saved", style = MaterialTheme.typography.labelMedium, color = ShadeSuccess)
            }
            if (blocks.isNotEmpty()) {
                Spacer(Modifier.height(12.dp))
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Button(
                        onClick = {
                            if (speechPlaying) {
                                speechPlayer.stop()
                                speechJob?.cancel()
                                speechJob = null
                                speechPlaying = false
                                speechStatus = "Speech stopped."
                            } else {
                                val block = blocks[current.coerceIn(blocks.indices)]
                                val spokenContent = buildList {
                                    add(block.content)
                                    block.exampleQuestion?.let(::add)
                                    block.exampleAnswer?.let(::add)
                                    addAll(block.steps)
                                    addAll(block.options)
                                    block.answer?.let(::add)
                                }.filter { it.isNotBlank() }.joinToString(". ")
                                val chunks = prepareNativeSpeechText(
                                    title = listOf(lesson.title, block.title.ifBlank { "Section ${current + 1}" }).filter { it.isNotBlank() }.joinToString(". "),
                                    content = spokenContent,
                                    formula = block.formula,
                                )
                                speechPlaying = true
                                speechJob = scope.launch {
                                    speechStatus = "Preparing the embedded offline voice…"
                                    try {
                                        speechPlayer.speak(chunks)
                                        speechStatus = "Finished reading this section."
                                    } catch (cancelled: CancellationException) {
                                        speechStatus = "Speech stopped."
                                        throw cancelled
                                    } catch (error: Throwable) {
                                        speechStatus = error.message?.take(120)
                                            ?: "The embedded offline voice could not read this section."
                                    } finally {
                                        speechPlaying = false
                                        speechJob = null
                                    }
                                }
                            }
                        },
                        modifier = Modifier.weight(1f),
                    ) { Text(if (speechPlaying) "Stop reading" else "Read this section") }
                    OutlinedButton(
                        onClick = {
                            speechPlayer.stop()
                            speechJob?.cancel()
                            speechJob = null
                            speechPlaying = false
                            speechStatus = "Speech stopped."
                        },
                        enabled = speechPlaying,
                    ) { Text("Stop") }
                }
                Text(
                    speechStatus,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                val activeBlock = blocks[current.coerceIn(blocks.indices)]
                val neuralSpeechText = buildList {
                    add(lesson.title)
                    add(activeBlock.title)
                    add(activeBlock.content)
                    activeBlock.formula?.let { add("Formula: ${speakMathNotation(it)}") }
                    activeBlock.exampleQuestion?.let(::add)
                    activeBlock.exampleAnswer?.let(::add)
                    addAll(activeBlock.steps)
                    addAll(activeBlock.options)
                    activeBlock.answer?.let(::add)
                }.filter { it.isNotBlank() }.joinToString(". ")
                ShadecodeSpeechSynthesisControls(
                    text = neuralSpeechText,
                    session = session,
                    api = api,
                    modifier = Modifier.padding(top = 8.dp),
                )
            }
        }

        if (blocks.isEmpty()) {
            item {
                Card(
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    shape = MaterialTheme.shapes.large,
                ) {
                    Column(
                        Modifier.fillMaxWidth().padding(18.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Text("This lesson has no readable content saved on this device yet.")
                        Text(
                            "Cortex can rebuild the lesson inside Shadecode Student. If this device is offline, it will use the available on-device teaching engine.",
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Button(onClick = onRegenerate, enabled = !regenerating) {
                            if (regenerating) {
                                CircularProgressIndicator(Modifier.width(18.dp).height(18.dp), strokeWidth = 2.dp)
                                Spacer(Modifier.width(8.dp))
                            }
                            Text(if (regenerating) "Rebuilding lesson…" else "Rebuild with Cortex")
                        }
                    }
                }
            }
        } else {
            item {
                Text(
                    "Section ${current + 1} of ${blocks.size}",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                NativeLessonBlockCard(current + 1, blocks[current.coerceIn(blocks.indices)], true)
            }
            item {
                Card(
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    shape = MaterialTheme.shapes.large,
                ) {
                    Column(
                        Modifier.fillMaxWidth().padding(18.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Text("Quick learning check-in", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                        Text(
                            "How are you feeling about this topic? This is your own reflection, not a test score.",
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        OutlinedButton(
                            onClick = { recordLessonCheckin("explain") },
                            enabled = !checkinQueued && memorySubjectName != null,
                            modifier = Modifier.fillMaxWidth(),
                        ) { Text("I can explain it") }
                        OutlinedButton(
                            onClick = { recordLessonCheckin("apply") },
                            enabled = !checkinQueued && memorySubjectName != null,
                            modifier = Modifier.fillMaxWidth(),
                        ) { Text("I can apply it") }
                        OutlinedButton(
                            onClick = { recordLessonCheckin("review") },
                            enabled = !checkinQueued && memorySubjectName != null,
                            modifier = Modifier.fillMaxWidth(),
                        ) { Text("I need to review it") }
                        checkinStatus?.let {
                            Text(it, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        if (memorySubjectName == null) {
                            Text(
                                "Connect once to enable saved reflections for this subject.",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }
            }
            item {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    if (current > 0) {
                        Button(
                            onClick = {
                                current--
                                saveProgress(nativeLessonProgressForCurrentBlock(current, blocks.size))
                                scope.launch { listState.animateScrollToItem(0) }
                            },
                            modifier = Modifier.weight(1f),
                        ) { Text("Previous") }
                    }
                    Button(
                        onClick = {
                            if (current < blocks.lastIndex) {
                                current++
                                saveProgress(nativeLessonProgressForCurrentBlock(current, blocks.size))
                                scope.launch { listState.animateScrollToItem(0) }
                            } else {
                                saveProgress(1f)
                            }
                        },
                        modifier = Modifier.weight(1f),
                    ) {
                        Text(if (current < blocks.lastIndex) "Continue" else "Complete lesson")
                    }
                }
            }
        }
    }
}

@Composable
private fun NativeLessonBlockCard(number: Int, block: NativeLessonBlock, active: Boolean) {
    val surface = if (active) MaterialTheme.colorScheme.surfaceVariant else MaterialTheme.colorScheme.surface
    Card(colors = CardDefaults.cardColors(containerColor = surface), shape = MaterialTheme.shapes.large) {
        Column(Modifier.fillMaxWidth().padding(18.dp)) {
            Text(
                block.type.replace('_', ' ').replaceFirstChar { it.uppercase() },
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.primary,
                fontWeight = FontWeight.Bold,
            )
            if (block.title.isNotBlank()) {
                Spacer(Modifier.height(5.dp))
                Text("$number. ${block.title}", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            }
            if (block.content.isNotBlank()) {
                Spacer(Modifier.height(9.dp))
                Text(block.content, style = MaterialTheme.typography.bodyLarge)
            }
            if (block.formula != null) {
                Spacer(Modifier.height(12.dp))
                Text(
                    block.formula,
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(MaterialTheme.colorScheme.background, MaterialTheme.shapes.small)
                        .padding(14.dp),
                    fontWeight = FontWeight.SemiBold,
                )
            }
            if (block.steps.isNotEmpty()) {
                Spacer(Modifier.height(12.dp))
                Text("Steps", fontWeight = FontWeight.Bold)
                block.steps.forEachIndexed { index, step ->
                    Row(Modifier.fillMaxWidth().padding(top = 7.dp)) {
                        Text("${index + 1}.", fontWeight = FontWeight.Bold)
                        Spacer(Modifier.width(8.dp))
                        Text(step)
                    }
                }
            }
            if (block.exampleQuestion != null || block.exampleAnswer != null) {
                Spacer(Modifier.height(12.dp))
                Text("Worked example", fontWeight = FontWeight.Bold)
                block.exampleQuestion?.let { Text(it, modifier = Modifier.padding(top = 6.dp)) }
                block.exampleAnswer?.let {
                    Text(
                        "Answer / reasoning: $it",
                        modifier = Modifier.padding(top = 6.dp),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            if (block.options.isNotEmpty()) {
                Spacer(Modifier.height(12.dp))
                block.options.forEachIndexed { index, option ->
                    Text("${('A'.code + index).toChar()}. $option", modifier = Modifier.padding(top = 4.dp))
                }
                block.answer?.let { Text("Answer: $it", modifier = Modifier.padding(top = 8.dp), fontWeight = FontWeight.Bold) }
            } else if (block.answer != null && block.exampleAnswer == null) {
                Spacer(Modifier.height(8.dp))
                Text("Answer: ${block.answer}", fontWeight = FontWeight.Bold)
            }
        }
    }
}
