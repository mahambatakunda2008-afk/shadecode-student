package com.shadecode.student.desktop

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.shadecode.student.desktop.auth.DesktopAppConfig
import com.shadecode.student.desktop.auth.DesktopAuthSession
import com.shadecode.student.desktop.storage.DesktopDatabase
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import java.time.Duration
import java.util.UUID

private data class DesktopSimQuestion(
    val id: String, val prompt: String, val type: String, val marks: Int,
    val topic: String, val options: List<String>, val raw: JSONObject,
)

private class DesktopExamSimulationClient(
    private val config: DesktopAppConfig,
    private val session: DesktopAuthSession,
) {
    private val http = java.net.http.HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(12)).build()

    fun generate(subject: String, subjectId: String, count: Int, difficulty: String): JSONObject {
        val body = JSONObject().put("subject", subject).put("subjectId", subjectId)
            .put("questionCount", count).put("difficulty", difficulty)
        return request("/functions/v1/native-exam-sim/generate", body)
    }

    fun mark(subject: String, subjectId: String, paperId: String, answers: Map<String,String>, attemptId: String, seconds: Int): JSONObject {
        val answerJson = JSONObject().apply { answers.forEach { (k,v) -> put(k,v) } }
        val body = JSONObject().put("subject", subject).put("subjectId", subjectId)
            .put("paperId", paperId).put("answers", answerJson)
            .put("attemptId", attemptId).put("timeTakenSeconds", seconds.coerceIn(0,14400))
        return request("/functions/v1/native-exam-sim/mark", body)
    }

    private fun request(path: String, body: JSONObject): JSONObject {
        val uri = java.net.URI.create(config.supabaseUrl.trimEnd('/') + path)
        val req = java.net.http.HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(75))
            .header("apikey", config.supabaseAnonKey)
            .header("Authorization", "Bearer ${session.accessToken}")
            .header("Content-Type", "application/json")
            .POST(java.net.http.HttpRequest.BodyPublishers.ofString(body.toString())).build()
        val response = http.send(req, java.net.http.HttpResponse.BodyHandlers.ofString())
        val json = runCatching { JSONObject(response.body()) }.getOrElse { JSONObject() }
        if (response.statusCode() !in 200..299) {
            throw IllegalStateException(json.optString("error").ifBlank { "Exam service request failed (${response.statusCode()})." })
        }
        return json
    }
}

private fun examAttemptPath(userId: String): Path {
    val digest = MessageDigest.getInstance("SHA-256").digest(userId.toByteArray())
        .joinToString("") { "%02x".format(it) }
    val folder = DesktopDatabase.defaultDataDirectory().resolve("exam-simulation")
    Files.createDirectories(folder)
    return folder.resolve("$digest.json")
}

@Composable
fun NativeExamSimulationScreen(
    config: DesktopAppConfig,
    session: DesktopAuthSession,
    database: DesktopDatabase,
) {
    val subjects = remember(database) { database.subjects() }
    val client = remember(session.userId) { DesktopExamSimulationClient(config, session) }
    val path = remember(session.userId) { examAttemptPath(session.userId) }
    val scope = rememberCoroutineScope()

    var subjectId by remember(session.userId, subjects) { mutableStateOf(subjects.firstOrNull()?.id.orEmpty()) }
    val selectedSubject = subjects.firstOrNull { it.id == subjectId }
    var count by remember { mutableIntStateOf(10) }
    var difficulty by remember { mutableStateOf("medium") }
    var paper by remember(session.userId) { mutableStateOf<JSONObject?>(null) }
    var paperId by remember(session.userId) { mutableStateOf("") }
    var questions by remember(session.userId) { mutableStateOf<List<DesktopSimQuestion>>(emptyList()) }
    var answers by remember(session.userId) { mutableStateOf<Map<String,String>>(emptyMap()) }
    var report by remember(session.userId) { mutableStateOf<JSONObject?>(null) }
    var attemptId by remember(session.userId) { mutableStateOf("") }
    var index by remember(session.userId) { mutableIntStateOf(0) }
    var deadline by remember(session.userId) { mutableLongStateOf(0L) }
    var secondsLeft by remember(session.userId) { mutableIntStateOf(0) }
    var taking by remember(session.userId) { mutableStateOf(false) }
    var pending by remember(session.userId) { mutableStateOf(false) }
    var restored by remember(session.userId) { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var status by remember { mutableStateOf<String?>(null) }

    fun decodeQuestions(array: JSONArray): List<DesktopSimQuestion> = buildList {
        for (i in 0 until array.length()) {
            val q = array.optJSONObject(i) ?: continue
            val id = q.optString("id"); val prompt = q.optString("question"); val marks = q.optInt("marks")
            if (id.isBlank() || prompt.isBlank() || marks <= 0) continue
            val options = q.optJSONArray("options")?.let { a -> (0 until a.length()).map { a.optString(it) } }.orEmpty()
            add(DesktopSimQuestion(id,prompt,q.optString("type","short_answer"),marks,q.optString("topic"),options,q))
        }
    }

    LaunchedEffect(session.userId) {
        withContext(Dispatchers.IO) {
            if (Files.isRegularFile(path)) {
                val saved = runCatching { JSONObject(Files.readString(path)) }.getOrNull()
                if (saved != null) {
                    val savedPaper = saved.optJSONObject("paper")
                    val savedQuestions = saved.optJSONArray("questions")
                    if (savedPaper != null && savedQuestions != null) {
                        paper = savedPaper
                        subjectId = saved.optString("subjectId", subjectId)
                        paperId = saved.optString("paperId")
                        questions = decodeQuestions(savedQuestions)
                        val a = saved.optJSONObject("answers") ?: JSONObject()
                        answers = buildMap { val keys=a.keys(); while(keys.hasNext()){val k=keys.next();put(k,a.optString(k))} }
                        report = saved.optJSONObject("report")
                        attemptId = saved.optString("attemptId")
                        index = saved.optInt("index").coerceAtLeast(0)
                        val savedDeadline = saved.optLong("deadline")
                        secondsLeft = if (saved.optBoolean("taking") && savedDeadline > 0L)
                            (((savedDeadline-System.currentTimeMillis()).coerceAtLeast(0L)+999L)/1000L).toInt()
                        else saved.optInt("secondsLeft").coerceAtLeast(0)
                        taking = saved.optBoolean("taking") && secondsLeft > 0 && report == null
                        deadline = if (taking) savedDeadline else 0L
                        pending = saved.optBoolean("pending")
                    }
                }
            }
        }
        restored = true
        if (paper != null) status = "Recovered your saved exam attempt from this PC."
    }

    LaunchedEffect(restored,paper, paperId, questions, answers, report, attemptId,index,deadline,secondsLeft,taking,pending) {
        if (!restored || paper == null) return@LaunchedEffect
        val snapshot = JSONObject().put("paper",paper).put("subjectId",subjectId).put("paperId",paperId)
            .put("questions",JSONArray().apply { questions.forEach { put(it.raw) } })
            .put("answers",JSONObject().apply { answers.forEach { (k,v)->put(k,v) } })
            .put("report",report).put("attemptId",attemptId).put("index",index)
            .put("deadline",deadline).put("secondsLeft",secondsLeft).put("taking",taking).put("pending",pending)
        withContext(Dispatchers.IO) {
            val temp=path.resolveSibling(path.fileName.toString()+".part")
            Files.writeString(temp,snapshot.toString())
            try { Files.move(temp,path,java.nio.file.StandardCopyOption.REPLACE_EXISTING,java.nio.file.StandardCopyOption.ATOMIC_MOVE) }
            catch (_:Exception) { Files.move(temp,path,java.nio.file.StandardCopyOption.REPLACE_EXISTING) }
        }
    }

    LaunchedEffect(taking,deadline) {
        while (taking && deadline > 0L) {
            val remaining=(((deadline-System.currentTimeMillis()).coerceAtLeast(0L)+999L)/1000L).toInt()
            secondsLeft=remaining
            if (remaining<=0) { taking=false; deadline=0L; status="Time is up. Your answers are saved. Submit when ready."; break }
            delay(1000L)
        }
    }

    fun generate() {
        val chosen=selectedSubject ?: run { error="Choose a subject first."; return }
        busy=true; error=null; status=null
        scope.launch {
            try {
                val result=withContext(Dispatchers.IO) { client.generate(chosen.name,chosen.id,count,difficulty) }
                val exam=result.optJSONObject("exam") ?: throw IllegalStateException("Cortex returned no exam paper.")
                val securedId=result.optString("paperId")
                require(securedId.isNotBlank()) { "The paper could not be secured. Nothing was started." }
                val parsed=decodeQuestions(exam.optJSONArray("questions") ?: JSONArray())
                require(parsed.isNotEmpty()) { "The generated paper contains no valid questions." }
                subjectId=chosen.id; paper=exam; paperId=securedId; questions=parsed; answers=emptyMap(); report=null
                attemptId=UUID.randomUUID().toString(); index=0; pending=false
                secondsLeft=exam.optInt("durationMinutes",30).coerceIn(1,180)*60
                deadline=System.currentTimeMillis()+secondsLeft*1000L; taking=true
                status=if(result.optString("generationMode")=="deterministic_fallback") "Cortex AI unavailable. A deterministic practice paper is ready." else "Paper ready. Your work is being saved on this PC."
            } catch(e:Exception) { error=e.message ?: "Could not generate the paper." }
            finally { busy=false }
        }
    }

    fun submit() {
        if (busy || questions.isEmpty() || report!=null) return
        busy=true; error=null; taking=false; deadline=0L; pending=true
        scope.launch {
            try {
                val chosen=selectedSubject ?: subjects.firstOrNull { it.name == paper?.optString("subject") }
                    ?: throw IllegalStateException("Your subject is no longer available in this profile.")
                val result=withContext(Dispatchers.IO) {
                    client.mark(chosen.name,chosen.id,paperId,answers,attemptId,
                        (paper?.optInt("durationMinutes",30)?.times(60) ?: 0)-secondsLeft)
                }
                val completed=result.optJSONObject("report") ?: throw IllegalStateException("No marking report was returned.")
                report=completed; pending=false
                status=if(result.optBoolean("evidenceRecorded")) "Attempt recorded. Eligible topic evidence was sent to Cortex." else "Marking report received."
            } catch(e:Exception) {
                pending=true; status="Submission not confirmed. Your answers and attempt ID are saved. Retry safely when connected."
                error=e.message ?: "Marking failed."
            } finally { busy=false }
        }
    }

    Column(Modifier.fillMaxSize().padding(24.dp), verticalArrangement=Arrangement.spacedBy(14.dp)) {
        Text("Exam Simulation", style=MaterialTheme.typography.headlineMedium)
        Text("Generate a timed paper, write your answers, and receive marking feedback. Attempts are saved locally.", color=MaterialTheme.colorScheme.onSurfaceVariant)
        if (paper == null) {
            Card(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(18.dp),verticalArrangement=Arrangement.spacedBy(12.dp)) {
                    Text("Set up your paper",style=MaterialTheme.typography.titleLarge)
                    if(subjects.isEmpty()) Text("Choose subjects in your profile before generating a paper.")
                    subjects.forEach { item ->
                        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween) {
                            Text(item.name)
                            RadioButton(selected=subjectId==item.id,onClick={subjectId=item.id})
                        }
                    }
                    Text("Question count")
                    Row(horizontalArrangement=Arrangement.spacedBy(8.dp)) { listOf(5,10,15,20).forEach { n -> FilterChip(selected=count==n,onClick={count=n},label={Text("$n")}) } }
                    Text("Difficulty")
                    Row(horizontalArrangement=Arrangement.spacedBy(8.dp)) { listOf("easy","medium","hard").forEach { d -> FilterChip(selected=difficulty==d,onClick={difficulty=d},label={Text(d.replaceFirstChar{it.uppercase()})}) } }
                    Button(onClick={::generate},enabled=!busy && selectedSubject!=null) { Text("Generate paper") }
                }
            }
        } else if (report == null) {
            val current=questions.getOrNull(index.coerceIn(0,questions.lastIndex))
            Card(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(18.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
                    Text(paper?.optString("title") ?: "Practice paper",style=MaterialTheme.typography.titleLarge)
                    Text("${questions.size} questions · ${questions.sumOf{it.marks}} marks")
                    Text("Time remaining: ${secondsLeft/60}:${(secondsLeft%60).toString().padStart(2,'0')}",color=if(secondsLeft<60) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary)
                    Text("Question ${index+1} of ${questions.size}",style=MaterialTheme.typography.labelLarge)
                    current?.let { q ->
                        Text(q.prompt,style=MaterialTheme.typography.bodyLarge)
                        if(q.topic.isNotBlank()) Text(q.topic,color=MaterialTheme.colorScheme.onSurfaceVariant)
                        if(q.type=="multiple_choice" && q.options.isNotEmpty()) q.options.forEach { option ->
                            Row { RadioButton(selected=answers[q.id]==option,onClick={answers=answers+(q.id to option)},enabled=taking); Text(option,Modifier.padding(top=12.dp)) }
                        } else OutlinedTextField(answers[q.id].orEmpty(),{answers=answers+(q.id to it)},Modifier.fillMaxWidth(),label={Text("Your answer")},minLines=3,enabled=taking)
                    }
                    Row(horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(onClick={index=(index-1).coerceAtLeast(0)},enabled=index>0) { Text("Previous") }
                        OutlinedButton(onClick={index=(index+1).coerceAtMost(questions.lastIndex)},enabled=index<questions.lastIndex) { Text("Next") }
                    }
                    Text("${answers.values.count{it.isNotBlank()}} of ${questions.size} answered")
                    Button(onClick=::submit,enabled=!busy) { Text(if(pending) "Retry safe submission" else "Submit for marking") }
                }
            }
        } else {
            val r=report!!
            Card(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(18.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
                    Text("Results",style=MaterialTheme.typography.titleLarge)
                    Text("${r.optInt("percentage")}% ",style=MaterialTheme.typography.displayMedium,color=MaterialTheme.colorScheme.primary)
                    Text("${r.optDouble("totalScore")} / ${r.optDouble("totalMaxMarks")} marks")
                    Text(r.optString("overallFeedback"))
                    Text("Review next: "+(r.optJSONArray("weakTopics")?.let{a->(0 until a.length()).joinToString(", "){a.optString(it)}} ?: "Continue practising"))
                }
            }
            val rows=r.optJSONArray("results") ?: JSONArray()
            LazyColumn(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(8.dp)) {
                itemsIndexed((0 until rows.length()).mapNotNull{rows.optJSONObject(it)}) { i,item ->
                    Card(Modifier.fillMaxWidth()) { Column(Modifier.padding(14.dp),verticalArrangement=Arrangement.spacedBy(5.dp)) {
                        Text("Question ${i+1}: ${item.optDouble("score")} / ${item.optDouble("maxMarks")}")
                        Text(item.optString("feedback"))
                    } }
                }
            }
            Button(onClick={
                paper=null;paperId="";questions=emptyList();answers=emptyMap();report=null;attemptId="";pending=false;taking=false;deadline=0L;status="Ready for another paper."
                scope.launch { withContext(Dispatchers.IO) { Files.deleteIfExists(path) } }
            }) { Text("Start another exam") }
        }
        if(busy) LinearProgressIndicator(Modifier.fillMaxWidth())
        error?.let { Text(it,color=MaterialTheme.colorScheme.error) }
        status?.let { Text(it,color=MaterialTheme.colorScheme.onSurfaceVariant) }
    }
}
