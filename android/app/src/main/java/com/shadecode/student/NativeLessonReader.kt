package com.shadecode.student

import android.content.Context
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import androidx.compose.runtime.livedata.observeAsState
import androidx.work.WorkInfo
import androidx.work.WorkManager
import org.json.JSONArray
import org.json.JSONObject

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
    val visual: NativeVectorScene? = null,
    val mediaPath: String? = null,
    val altText: String? = null,
    val caption: String? = null,
)

private fun firstText(item: JSONObject, vararg keys: String): String =
    keys.asSequence().map { item.optString(it) }.firstOrNull { it.isNotBlank() }.orEmpty()

private fun parseStringArray(value: Any?): List<String> = when (value) {
    is JSONArray -> buildList { for (i in 0 until value.length()) value.optString(i).takeIf { it.isNotBlank() }?.let(::add) }
    is String -> value.lines().map { it.trim() }.filter { it.isNotBlank() }
    else -> emptyList()
}

/**
 * Conservative bridge for distinctive legacy curriculum statements verified
 * against lesson-library content. Never infer from a broad subject name.
 */
internal fun nativeCurriculumVisualForBlock(type: String, content: String): NativeVectorScene? {
    val normalized = content.lowercase().replace(Regex("\\s+"), " ").trim()
    val preset = when {
        type == "concept" &&
            normalized.contains("in a transverse wave, oscillations are perpendicular to the direction of energy transfer") &&
            normalized.contains("in a longitudinal wave, oscillations are parallel to the direction of energy transfer") &&
            normalized.contains("producing compressions and rarefactions") &&
            normalized.contains("sound in air is longitudinal") &&
            normalized.contains("electromagnetic waves are transverse") -> "longitudinal-wave"
        type == "text" &&
            normalized.contains("a vector is a quantity with both magnitude and direction") &&
            normalized.contains("represented graphically by an arrow") -> "vector-quantity"
        type == "example" &&
            normalized.contains("a simple circuit consists of a battery") &&
            normalized.contains("light bulb") -> "simple-circuit"
        type == "text" &&
            normalized.contains("plant cells additionally possess chloroplasts") &&
            normalized.contains("large central vacuole") &&
            normalized.contains("cell wall") -> "plant-cell"
        type == "text" &&
            normalized.contains("voltaic cells") &&
            normalized.contains("two half-cells") &&
            normalized.contains("salt bridge to maintain electrical neutrality") &&
            normalized.contains("electrons flow spontaneously from the anode to the cathode") -> "voltaic-cell"
        type == "text" &&
            normalized.contains("polarization is a phenomenon exclusive to transverse waves") &&
            normalized.contains("oscillations occur in a single plane") &&
            normalized.contains("polarizing filter") &&
            normalized.contains("linearly polarized light") -> "polarization"
        type == "mechanism" &&
            normalized.contains("total internal reflection") &&
            normalized.contains("higher refractive index") &&
            normalized.contains("lower refractive index") &&
            normalized.contains("critical angle") &&
            normalized.contains("fiber optics") -> "total-internal-reflection"
        type == "structure" &&
            normalized.contains("convex (converging) lens") &&
            normalized.contains("parallel incoming rays inward to a focal point") &&
            normalized.contains("ray passing through the optical center undeflected") &&
            normalized.contains("three principal rays") -> "convex-lens"
        type == "text" &&
            normalized.contains("electrolytic cells require an external power source") &&
            normalized.contains("oxidation still occurs at the anode") &&
            normalized.contains("reduction at the cathode") &&
            normalized.contains("anode is connected to the positive terminal") &&
            normalized.contains("cathode to the negative terminal") &&
            normalized.contains("opposite to those in a voltaic cell") -> "electrolysis"
        type == "concept" &&
            normalized.contains("when waves overlap, the resultant displacement is the algebraic sum of their individual displacements") &&
            normalized.contains("constructive interference occurs when displacements reinforce") &&
            normalized.contains("destructive interference occurs when they oppose") &&
            normalized.contains("sources should be coherent") &&
            normalized.contains("same frequency and a constant phase difference") -> "superposition-interference"
        type == "exam" &&
            normalized.contains("isothermal expansion") &&
            normalized.contains("isobaric compression back to initial volume") &&
            normalized.contains("isochoric pressure increase back to the starting state") &&
            normalized.contains("closed thermodynamic system") &&
            normalized.contains("closed-loop net work") -> "thermodynamic-pv-cycle"
        type == "example" &&
            normalized.contains("heat engine absorbs") &&
            normalized.contains("2500") &&
            normalized.contains("1750") &&
            normalized.contains("750") &&
            (normalized.contains("30%") || normalized.contains("30\\\\%") || normalized.contains("30\\\\\\\\%")) &&
            normalized.contains("thermal efficiency") -> "heat-engine-energy-flow"
        type == "mechanism" &&
            normalized.contains("internal energy change") &&
            normalized.contains("heat added to the system") &&
            normalized.contains("work done by the system") &&
            (normalized.contains("delta u = q - w") ||
                normalized.contains("\\delta u = q - w") ||
                normalized.contains("\\\\delta u = q - w")) &&
            normalized.contains("energy cannot be created or destroyed") -> "first-law-energy-balance"
        type == "concept" &&
            normalized.contains("same initial and final states") &&
            normalized.contains("different paths") &&
            normalized.contains("work is a path function") &&
            !normalized.contains("work is a state function") &&
            normalized.contains("internal energy") &&
            normalized.contains("state function") -> "pv-path-comparison"
        type == "example" &&
            normalized.contains("via an isobaric expansion") &&
            normalized.contains("v_1 = 0.1") &&
            normalized.contains("v_2 = 0.3") &&
            normalized.contains("area under the constant pressure line") &&
            normalized.contains("20,000") &&
            normalized.contains("work is a path function") -> "isobaric-work"
        type == "example" &&
            normalized.contains("air (refractive index n1 = 1.00)") &&
            normalized.contains("crown glass (refractive index n2 = 1.52)") &&
            normalized.contains("angle of incidence theta_1 = 30.0 degrees") &&
            normalized.contains("theta_2 = arcsin(0.3289) = 19.2 degrees") &&
            normalized.contains("relative to the normal") -> "refraction"
        else -> return null
    }
    return nativeVectorPreset(preset)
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
                    visual = item.optJSONObject("visual")?.toString()?.let(::parseNativeVectorScene)
                        ?: nativeCurriculumVisualForBlock(
                            firstText(item, "type", "kind").ifBlank { "concept" },
                            firstText(item, "content", "text", "body", "explanation", "description"),
                        ),
                    mediaPath = item.optString("storagePath").takeUnless { it == "null" || it.isBlank() },
                    altText = firstText(item, "alt"),
                    caption = firstText(item, "caption"),
                ),
            )
        }
    }
}.getOrDefault(emptyList())

internal fun nativeLessonProgressForCurrentBlock(currentIndex: Int, blockCount: Int): Float =
    if (blockCount <= 0) 0f else currentIndex.coerceIn(0, blockCount).toFloat() / blockCount

internal fun nativeLessonResumeIndex(progress: Float, blockCount: Int): Int =
    if (blockCount <= 0) 0 else
        (progress.coerceIn(0f, 1f) * blockCount).toInt().coerceIn(0, blockCount - 1)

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
    BackHandler(onBack = onBack)
    val blocks = remember(lesson.blocksJson) { parseNativeLessonBlocks(lesson.blocksJson) }
    var current by remember { mutableStateOf(0) }
    var progress by remember { mutableStateOf(lesson.progress.coerceIn(0f, 1f)) }
    var saved by remember { mutableStateOf(false) }
    var confirmMeteredMediaPack by remember { mutableStateOf(false) }
    var mediaPackNotice by remember { mutableStateOf<String?>(null) }
    val tutorialMediaPaths = remember(lesson.blocksJson) {
        blocks.mapNotNull { it.mediaPath }
            .filter(::isSafeNativeTeacherMediaObjectPath)
            .distinct()
            .take(NativeTeacherMediaPackWorker.MAX_IMAGES)
    }
    // Each optional image is capped at 2 MiB. Show the actual pack's upper bound,
    // rather than the four-image global ceiling when this tutorial has fewer images.
    val tutorialMediaPackMaxMiB = tutorialMediaPaths.size * 2
    val mediaPackWorkName = remember(session.userId, lesson.id) {
        NativeTeacherMediaPackWorker.uniqueWorkName(session.userId, lesson.id)
    }
    val mediaPackWorkInfos by WorkManager.getInstance(context).getWorkInfosForUniqueWorkLiveData(mediaPackWorkName)
        .observeAsState(initial = emptyList())
    val activeMediaPack = mediaPackWorkInfos.firstOrNull {
        it.state == WorkInfo.State.ENQUEUED || it.state == WorkInfo.State.RUNNING || it.state == WorkInfo.State.BLOCKED
    }
    val completedMediaPack = mediaPackWorkInfos.firstOrNull { it.state == WorkInfo.State.SUCCEEDED }

    LaunchedEffect(session.userId, lesson.id, lesson.blocksJson, lesson.progress) {
        // Reset the reader before loading another account's snapshot. The effect key
        // includes the account so switching learners cannot leave the previous
        // learner's in-memory progress visible when the new account has no cache.
        current = 0
        progress = lesson.progress.coerceIn(0f, 1f)
        listState.scrollToItem(0)
        val cached = withContext(Dispatchers.IO) {
            database.progress().get(session.userId, lesson.id)
        }
        val restored = nativeLessonRestoredProgress(cached?.progress, lesson.progress)
        progress = restored
        current = nativeLessonResumeIndex(restored, blocks.size)
        // A reader can be reused while the signed-in learner or lesson changes.
        // Never carry the previous reader's scroll position into the new lesson.
        listState.scrollToItem(0)
    }

    fun saveProgress(value: Float) {
        val requested = value.coerceIn(0f, 1f)
        // Reading an earlier section is revision, not lost learning. Keep the
        // furthest completed point while still allowing the learner to navigate back.
        progress = nativeLessonNextProgress(progress, requested)
        saved = false
        scope.launch {
            progressWriteMutex.withLock {
                var durableProgress = requested
                withContext(Dispatchers.IO) {
                    val previous = database.progress().get(session.userId, lesson.id)
                    durableProgress = nativeLessonNextProgress(previous?.progress ?: 0f, requested)
                    database.progress().save(
                        NativeLessonProgressEntity(
                            accountId = session.userId,
                            lessonId = lesson.id,
                            subjectId = lesson.subjectId,
                            progress = durableProgress,
                            completed = durableProgress >= 1f,
                        ),
                    )
                    if (!isNativeTeacherTutorialId(lesson.id)) {
                        database.sync().enqueue(
                            NativePendingSyncEntity(
                                operation = "lesson_progress",
                                accountId = session.userId,
                                payload = JSONObject()
                                    .put("lessonId", lesson.id)
                                    .put("progress", durableProgress)
                                    .toString(),
                            ),
                        )
                        // The durable account-scoped queue is the single write path.
                        NativeSyncWorker.schedule(context)
                    }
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
            if (isNativeTeacherTutorialId(lesson.id) && tutorialMediaPaths.isNotEmpty()) {
                item {
                    Card(
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                        shape = MaterialTheme.shapes.large,
                    ) {
                        Column(
                            Modifier.fillMaxWidth().padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text("Tutorial images", fontWeight = FontWeight.Bold)
                            Text(
                                "Save up to ${tutorialMediaPaths.size} images in the background for offline reading. Maximum download: ${tutorialMediaPackMaxMiB} MiB.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Button(
                                enabled = activeMediaPack == null,
                                onClick = {
                                    val network = NativeConnectionMonitor.current(context)
                                    when {
                                        !network.connected -> mediaPackNotice = "Connect to the internet to save tutorial images."
                                        network.dataSaverEnabled -> mediaPackNotice = "Data Saver is enabled. Optional image downloads are paused."
                                        network.metered -> confirmMeteredMediaPack = true
                                        else -> {
                                            mediaPackNotice = "Image pack queued. You can leave this lesson."
                                            NativeTeacherMediaPackWorker.enqueue(
                                                context, session.userId, lesson.id, tutorialMediaPaths, false,
                                            )
                                        }
                                    }
                                },
                            ) {
                                Text(if (activeMediaPack != null) "Saving images…" else "Save tutorial images")
                            }
                            activeMediaPack?.let { Text("Downloading images in the background…", style = MaterialTheme.typography.labelMedium) }
                            mediaPackNotice?.let { Text(it, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                            completedMediaPack?.let { info ->
                                Text(
                                    info.outputData.getString(NativeTeacherMediaPackWorker.KEY_MESSAGE)
                                        ?: "Tutorial image pack finished.",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            if (confirmMeteredMediaPack) {
                                AlertDialog(
                                    onDismissRequest = { confirmMeteredMediaPack = false },
                                    title = { Text("Use mobile data?") },
                                    text = { Text("Save up to ${tutorialMediaPackMaxMiB} MiB of tutorial images using mobile data. Your daily data budget still applies.") },
                                    confirmButton = {
                                        TextButton(onClick = {
                                            confirmMeteredMediaPack = false
                                            mediaPackNotice = "Image pack queued using your approved mobile data."
                                            NativeTeacherMediaPackWorker.enqueue(
                                                context, session.userId, lesson.id, tutorialMediaPaths, true,
                                            )
                                        }) { Text("Download") }
                                    },
                                    dismissButton = {
                                        TextButton(onClick = { confirmMeteredMediaPack = false }) { Text("Cancel") }
                                    },
                                )
                            }
                        }
                    }
                }
            }
            item {
                Text(
                    "Section ${current + 1} of ${blocks.size}",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                NativeLessonBlockCard(context, session, api, current + 1, blocks[current.coerceIn(blocks.indices)], true)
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
private fun NativeLessonBlockCard(
    context: Context,
    session: NativeSession,
    api: NativeApi,
    number: Int,
    block: NativeLessonBlock,
    active: Boolean,
) {
    val mediaScope = rememberCoroutineScope()
    var mediaFile by remember(block.mediaPath, session.userId) { mutableStateOf<java.io.File?>(null) }
    var mediaBitmap by remember(mediaFile) { mutableStateOf<androidx.compose.ui.graphics.ImageBitmap?>(null) }
    var mediaCacheChecking by remember(block.mediaPath, session.userId) {
        mutableStateOf(!block.mediaPath.isNullOrBlank())
    }
    var mediaLoading by remember { mutableStateOf(false) }
    var mediaError by remember { mutableStateOf<String?>(null) }
    var confirmMeteredMedia by remember { mutableStateOf(false) }

    LaunchedEffect(block.mediaPath, session.userId) {
        mediaFile = null
        mediaBitmap = null
        mediaCacheChecking = !block.mediaPath.isNullOrBlank()
        val cached = block.mediaPath?.let { path ->
            withContext(Dispatchers.IO) {
                NativeTeacherMediaStore.cachedFile(context, session.userId, path)
            }
        }
        mediaFile = cached
        mediaCacheChecking = false
    }

    LaunchedEffect(mediaFile) {
        mediaBitmap = mediaFile?.let { file ->
            withContext(Dispatchers.IO) { NativeTeacherMediaStore.loadBitmap(file)?.asImageBitmap() }
        }
    }

    fun downloadMedia(allowMetered: Boolean) {
        val path = block.mediaPath ?: return
        mediaLoading = true
        mediaError = null
        mediaScope.launch {
            try {
                mediaFile = withContext(Dispatchers.IO) {
                    NativeTeacherMediaStore.download(context, session, api, path, allowMetered)
                }
            } catch (error: Exception) {
                mediaError = error.message ?: "The image could not be saved."
            } finally {
                mediaLoading = false
            }
        }
    }

    val surface = if (active) MaterialTheme.colorScheme.surfaceVariant else MaterialTheme.colorScheme.surface
    var visualPlaying by remember(block.visual) { mutableStateOf(true) }
    var visualReplayKey by remember(block.visual) { mutableStateOf(0) }
    var showAsciiDiagram by remember(block.visual) { mutableStateOf(false) }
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
            block.mediaPath?.let { path ->
                Spacer(Modifier.height(12.dp))
                if (mediaCacheChecking) {
                    Row(
                        Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        CircularProgressIndicator(Modifier.width(18.dp).height(18.dp), strokeWidth = 2.dp)
                        Spacer(Modifier.width(8.dp))
                        Text("Checking saved image…", style = MaterialTheme.typography.bodySmall)
                    }
                } else if (mediaBitmap != null) {
                    Image(
                        bitmap = mediaBitmap!!,
                        contentDescription = block.altText?.ifBlank { null } ?: "Teacher-provided lesson image",
                        modifier = Modifier.fillMaxWidth().heightIn(max = 320.dp),
                        contentScale = ContentScale.Fit,
                    )
                    Text("Saved on this device", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                } else {
                    Text(
                        block.altText?.ifBlank { null } ?: "Teacher-provided image",
                        style = MaterialTheme.typography.bodyMedium,
                    )
                    Text(
                        "This image is optional. Download it to keep it available offline. Each image is limited to 2 MiB.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    TextButton(
                        enabled = !mediaLoading,
                        onClick = {
                            val network = NativeConnectionMonitor.current(context)
                            when {
                                !network.connected -> mediaError = "Connect to the internet to download this image."
                                network.dataSaverEnabled -> mediaError = "Data Saver is enabled. Turn it off to download optional lesson media."
                                network.metered -> confirmMeteredMedia = true
                                else -> downloadMedia(false)
                            }
                        },
                    ) {
                        if (mediaLoading) CircularProgressIndicator(Modifier.width(16.dp).height(16.dp), strokeWidth = 2.dp)
                        else Text("Download image · up to 2 MiB")
                    }
                    mediaError?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
                }
                if (confirmMeteredMedia) {
                    AlertDialog(
                        onDismissRequest = { confirmMeteredMedia = false },
                        title = { Text("Use mobile data?") },
                        text = { Text("Save this image using up to 2 MiB of mobile data. Your daily data budget still applies.") },
                        confirmButton = {
                            TextButton(onClick = {
                                confirmMeteredMedia = false
                                downloadMedia(true)
                            }) { Text("Download") }
                        },
                        dismissButton = {
                            TextButton(onClick = { confirmMeteredMedia = false }) { Text("Cancel") }
                        },
                    )
                }
            }
            block.visual?.let { scene ->
                Spacer(Modifier.height(12.dp))
                if (showAsciiDiagram) {
                    Text(
                        renderNativeVectorAscii(scene, columns = 32, rows = 14),
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(MaterialTheme.colorScheme.background, MaterialTheme.shapes.small)
                            .padding(10.dp)
                            .semantics {
                                contentDescription = nativeVectorAccessibilityDescription(scene)
                            },
                        style = MaterialTheme.typography.bodySmall.copy(fontFamily = FontFamily.Monospace),
                    )
                } else {
                    NativeVectorSceneView(scene, playing = visualPlaying, replayKey = visualReplayKey)
                }
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    TextButton(onClick = { showAsciiDiagram = !showAsciiDiagram }) {
                        Text(if (showAsciiDiagram) "Show visual" else "Text diagram")
                    }
                    if (!showAsciiDiagram && scene.durationMillis > 0L) {
                        TextButton(onClick = { visualPlaying = !visualPlaying }) {
                            Text(if (visualPlaying) "Pause" else "Resume")
                        }
                        TextButton(
                            onClick = {
                                visualReplayKey++
                                visualPlaying = true
                            },
                        ) { Text("Replay") }
                    }
                }
                if (scene.description.isNotBlank()) {
                    Text(
                        scene.description,
                        modifier = Modifier.clearAndSetSemantics {},
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            // Captions belong to the content block, not only to its downloaded image.
            // This keeps teacher explanations visible for offline images and vector diagrams.
            block.caption?.takeIf { it.isNotBlank() }?.let {
                Spacer(Modifier.height(5.dp))
                Text(
                    it,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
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
