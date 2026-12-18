package com.shadecode.student.desktop

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.shadecode.student.desktop.auth.DesktopAppConfig
import com.shadecode.student.desktop.auth.DesktopAuthSession
import com.shadecode.student.desktop.storage.DesktopDatabase
import java.awt.Desktop
import java.nio.file.Files
import java.nio.file.Path
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private data class DesktopExamSyllabus(val id: String, val subject: String, val board: String, val levels: List<String>)
private data class DesktopExamPaper(val id: String, val level: String, val session: String, val year: Int, val paperNumber: Int, val variant: Int, val kind: String, val filePath: String)

private class DesktopExamClient(
    private val config: DesktopAppConfig,
    private val session: DesktopAuthSession,
    private val root: Path,
) {
    private val client = java.net.http.HttpClient.newBuilder().connectTimeout(java.time.Duration.ofSeconds(12)).build()

    fun syllabi(subjectNames: List<String>): List<DesktopExamSyllabus> {
        if (subjectNames.isEmpty()) return emptyList()
        val rows = org.json.JSONArray(request("GET", "/rest/v1/syllabi?select=id,subject,board,levels&order=subject.asc"))
        val allowed = subjectNames.map(::subjectKey).toSet()
        return buildList {
            for (i in 0 until rows.length()) {
                val row = rows.getJSONObject(i)
                val subject = row.optString("subject").trim()
                if (subjectKey(subject) !in allowed) continue
                val levels = row.optJSONArray("levels")?.let { a -> (0 until a.length()).map { a.optString(it) }.filter(String::isNotBlank) }.orEmpty()
                add(DesktopExamSyllabus(row.getString("id"), subject, row.optString("board"), levels))
            }
        }
    }

    fun facets(syllabusId: String, level: String? = null): Triple<List<String>, List<String>, List<Int>> {
        val path = "/rest/v1/past_papers?select=level,session,year&syllabus_id=eq.${enc(syllabusId)}" +
            (level?.takeIf(String::isNotBlank)?.let { "&level=eq.${enc(it)}" } ?: "") + "&limit=1000"
        val rows = org.json.JSONArray(request("GET", path))
        val levels = linkedSetOf<String>(); val sessions = linkedSetOf<String>(); val years = linkedSetOf<Int>()
        for (i in 0 until rows.length()) {
            val row = rows.getJSONObject(i)
            row.optString("level").takeIf(String::isNotBlank)?.let(levels::add)
            row.optString("session").takeIf(String::isNotBlank)?.let(sessions::add)
            if (!row.isNull("year")) years += row.optInt("year")
        }
        return Triple(levels.sorted(), sessions.sorted(), years.sortedDescending())
    }

    fun papers(syllabusId: String, level: String, examSession: String, year: Int): List<DesktopExamPaper> {
        val path = "/rest/v1/past_papers?select=id,level,session,year,paper_number,variant,kind,file_path" +
            "&syllabus_id=eq.${enc(syllabusId)}&level=eq.${enc(level)}&session=eq.${enc(examSession)}" +
            "&year=eq.$year&order=paper_number.asc,variant.asc,kind.asc&limit=100"
        val rows = org.json.JSONArray(request("GET", path))
        return buildList {
            for (i in 0 until rows.length()) {
                val row = rows.getJSONObject(i)
                add(DesktopExamPaper(row.getString("id"), row.optString("level"), row.optString("session"), row.optInt("year"),
                    row.optInt("paper_number"), row.optInt("variant"), row.optString("kind"), row.optString("file_path")))
            }
        }
    }

    fun localPapers(): List<Path> {
        val folder = root.resolve("exam-papers").resolve(session.userId)
        if (!Files.isDirectory(folder)) return emptyList()
        return Files.list(folder).use { stream -> stream.filter { Files.isRegularFile(it) && it.fileName.toString().endsWith(".pdf", true) }.sorted().toList() }
    }

    fun download(paper: DesktopExamPaper): Path {
        require(paper.id.matches(Regex("[0-9a-fA-F-]{36}"))) { "Invalid paper identifier." }
        val folder = root.resolve("exam-papers").resolve(session.userId)
        Files.createDirectories(folder)
        val target = folder.resolve("${paper.id}.pdf")
        if (Files.isRegularFile(target) && Files.size(target) > 0L) return target
        val signed = org.json.JSONObject(request("GET", "/functions/v1/native-exam-paper?paperId=${enc(paper.id)}")).optString("signedUrl")
        require(signed.isNotBlank()) { "The paper download link was not returned." }
        val uri = if (signed.startsWith("https://")) java.net.URI.create(signed) else java.net.URI.create(config.supabaseUrl.trimEnd('/') + "/" + signed.trimStart('/'))
        require(uri.scheme == "https") { "Refusing an insecure paper download." }
        val response = client.send(java.net.http.HttpRequest.newBuilder(uri).timeout(java.time.Duration.ofSeconds(90)).GET().build(), java.net.http.HttpResponse.BodyHandlers.ofByteArray())
        require(response.statusCode() in 200..299) { "Paper download failed (${response.statusCode()})." }
        require(response.body().size in 1..50_000_000) { "The paper file is empty or exceeds the 50 MB safety limit." }
        require(response.body().take(5).toByteArray().toString(Charsets.US_ASCII) == "%PDF-") { "The downloaded file is not a valid PDF." }
        val temporary = folder.resolve("${paper.id}.part")
        Files.write(temporary, response.body())
        try { Files.move(temporary, target, java.nio.file.StandardCopyOption.REPLACE_EXISTING, java.nio.file.StandardCopyOption.ATOMIC_MOVE) }
        catch (_: Exception) { Files.move(temporary, target, java.nio.file.StandardCopyOption.REPLACE_EXISTING) }
        return target
    }

    fun open(path: Path) {
        require(Files.isRegularFile(path)) { "Saved paper is no longer available." }
        check(Desktop.isDesktopSupported() && Desktop.getDesktop().isSupported(Desktop.Action.OPEN)) { "This PC has no registered PDF viewer." }
        Desktop.getDesktop().open(path.toFile())
    }

    private fun request(method: String, path: String): String {
        val req = java.net.http.HttpRequest.newBuilder(java.net.URI.create(config.supabaseUrl.trimEnd('/') + path))
            .timeout(java.time.Duration.ofSeconds(25)).header("apikey", config.supabaseAnonKey)
            .header("Authorization", "Bearer ${session.accessToken}").header("Accept", "application/json")
            .method(method, java.net.http.HttpRequest.BodyPublishers.noBody()).build()
        val response = client.send(req, java.net.http.HttpResponse.BodyHandlers.ofString())
        if (response.statusCode() !in 200..299) {
            val detail = runCatching { org.json.JSONObject(response.body()).optString("message") }.getOrNull()
            throw IllegalStateException(detail?.takeIf(String::isNotBlank) ?: "Exam Hub request failed (${response.statusCode()}).")
        }
        return response.body()
    }

    private fun enc(value: String) = java.net.URLEncoder.encode(value, Charsets.UTF_8)
    private fun subjectKey(value: String): String {
        val normalized = value.trim().lowercase()
            .replace(Regex("[^a-z0-9]+"), "-")
            .trim('-')
        return when (normalized) {
            "math", "maths", "numeracy" -> "mathematics"
            "additional-maths", "additional-math" -> "additional-mathematics"
            "further-maths", "further-math" -> "further-mathematics"
            "computer-science-cs", "computer-science", "coding" -> "computer-science"
            "information-and-communication-technology", "information-technology" -> "ict"
            "english-language" -> "english-language"
            "english-lit" -> "english-literature"
            "art-and-design", "art-design" -> "art"
            "business-studies" -> "business-studies"
            "religious-education", "religious-studies" -> "religious-studies"
            else -> normalized
        }
    }
}

@Composable
fun NativeExamHubScreen(
    config: DesktopAppConfig,
    session: DesktopAuthSession,
    database: DesktopDatabase,
    onRefreshContent: () -> Unit,
) {
    val client = remember(session.userId) { DesktopExamClient(config, session, DesktopDatabase.defaultDataDirectory()) }
    var syllabi by remember(session.userId) { mutableStateOf<List<DesktopExamSyllabus>>(emptyList()) }
    var selected by remember { mutableStateOf<DesktopExamSyllabus?>(null) }
    var levels by remember { mutableStateOf<List<String>>(emptyList()) }
    var sessions by remember { mutableStateOf<List<String>>(emptyList()) }
    var years by remember { mutableStateOf<List<Int>>(emptyList()) }
    var level by remember { mutableStateOf("") }
    var examSession by remember { mutableStateOf("") }
    var year by remember { mutableStateOf("") }
    var papers by remember { mutableStateOf<List<DesktopExamPaper>>(emptyList()) }
    var saved by remember { mutableStateOf<List<Path>>(emptyList()) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var status by remember { mutableStateOf("Choose a subject to browse its available papers.") }
    var query by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()

    fun background(work: suspend () -> Unit) {
        scope.launch {
            busy = true
            error = null
            try { work() }
            catch (e: Exception) { error = e.message ?: "Exam Hub could not complete that action." }
            finally { busy = false }
        }
    }

    LaunchedEffect(session.userId, database) {
        background {
            val result = withContext(Dispatchers.IO) { client.syllabi(database.subjects().map { it.name }) }
            val local = withContext(Dispatchers.IO) { client.localPapers() }
            syllabi = result
            saved = local
            status = "${result.size} subject syllabi available · ${saved.size} papers saved on this PC."
        }
    }

    Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Column {
                Text("Exam Hub", style = MaterialTheme.typography.headlineSmall)
                Text("Authenticated paper catalogue with local PDF storage.", color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            OutlinedButton(onClick = { background { saved = withContext(Dispatchers.IO) { client.localPapers() } } }, enabled = !busy) { Text("Refresh saved") }
        }
        if (busy) Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) { CircularProgressIndicator(); Text("Working…") }
        error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        Text(status, color = MaterialTheme.colorScheme.onSurfaceVariant)
        OutlinedTextField(query, { query = it }, Modifier.fillMaxWidth(), label = { Text("Find a subject") }, singleLine = true)
        LazyColumn(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item {
                Text("SUBJECTS", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    syllabi.filter { query.isBlank() || it.subject.contains(query, true) || it.board.contains(query, true) }.forEach { item ->
                        OutlinedButton(onClick = {
                            selected = item; papers = emptyList(); level = ""; examSession = ""; year = ""
                            background {
                                val f = withContext(Dispatchers.IO) { client.facets(item.id) }
                                levels = (f.first + item.levels).distinct().sorted()
                                sessions = f.second; years = f.third
                                level = levels.firstOrNull().orEmpty()
                                status = "${item.subject} · ${item.board} · choose level, session and year."
                            }
                        }, modifier = Modifier.fillMaxWidth(), enabled = !busy) { Text("${item.subject} · ${item.board}") }
                    }
                }
            }
            selected?.let { chosen ->
                item {
                    Spacer(Modifier.height(8.dp))
                    Text("FILTER PAPERS · ${chosen.subject}", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        levels.forEach { value -> OutlinedButton(onClick = { level = value; background { val f=withContext(Dispatchers.IO) { client.facets(chosen.id,value) }; sessions=f.second; years=f.third; examSession=sessions.firstOrNull().orEmpty(); year=years.firstOrNull()?.toString().orEmpty() } }) { Text(value) } }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        sessions.forEach { value -> OutlinedButton(onClick = { examSession=value }) { Text(value) } }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        years.take(8).forEach { value -> OutlinedButton(onClick = { year=value.toString() }) { Text(value.toString()) } }
                    }
                    Button(onClick = {
                        val selectedLevel=level; val selectedSession=examSession; val selectedYear=year.toIntOrNull()
                        if (selectedLevel.isBlank() || selectedSession.isBlank() || selectedYear==null) error="Choose a level, session and year first."
                        else background { val result=withContext(Dispatchers.IO) { client.papers(chosen.id,selectedLevel,selectedSession,selectedYear) }; papers=result; status="${result.size} catalogue entries found." }
                    }, enabled = !busy) { Text("Load papers") }
                }
                items(papers, key = { it.id }) { paper ->
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                        Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text("${paper.kind.uppercase()} · Paper ${paper.paperNumber} · Variant ${paper.variant}", style = MaterialTheme.typography.titleMedium)
                            Text("${paper.level} · ${paper.session} ${paper.year}", color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(onClick = { background { val path=withContext(Dispatchers.IO) { client.download(paper) }; saved=withContext(Dispatchers.IO) { client.localPapers() }; status="Saved offline: ${path.fileName}" } }, enabled = !busy) { Text("Download for offline") }
                                OutlinedButton(onClick = { background { val path=withContext(Dispatchers.IO) { client.download(paper) }; withContext(Dispatchers.IO) { client.open(path) }; saved=withContext(Dispatchers.IO) { client.localPapers() }; status="Opened ${path.fileName}" } }, enabled = !busy) { Text("Open PDF") }
                            }
                        }
                    }
                }
            }
            item {
                Spacer(Modifier.height(12.dp))
                Text("SAVED ON THIS PC", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
            }
            items(saved, key = { it.fileName.toString() }) { file ->
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Row(Modifier.fillMaxWidth().padding(12.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(file.fileName.toString(), modifier = Modifier.weight(1f))
                        OutlinedButton(onClick = { runCatching { client.open(file) }.onFailure { error=it.message } }) { Text("Open") }
                    }
                }
            }
        }
    }
}
