package com.shadecode.student

import android.content.Context
import android.net.Uri
import androidx.core.content.FileProvider
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/**
 * Account-scoped local paper library. Files live in app-private storage and are not
 * shared between Android users or exposed as public filesystem paths.
 */
object NativeOfflinePaperStore {
    data class SavedPaper(
        val id: String,
        val title: String,
        val subject: String,
        val board: String,
        val level: String,
        val session: String,
        val year: Int,
        val paperNumber: Int,
        val variant: Int,
        val kind: String,
        val fileName: String,
        val bytes: Long,
        val savedAt: Long,
        val userId: String,
        val sha256: String = "",
        val sourceUrl: String? = null,
        val catalogFileSizeBytes: Long = 0L,
        val pageCount: Int? = null,
    )

    private fun root(context: Context) = File(context.filesDir, "offline-papers").apply { mkdirs() }
    private fun prefs(context: Context) = context.getSharedPreferences("offline_paper_index_v1", Context.MODE_PRIVATE)
    private fun indexKey(userId: String) = "papers_" + digest(userId)

    fun list(context: Context, userId: String): List<SavedPaper> {
        val directory = root(context)
        // Remove only old partial downloads. A fresh .part file may belong to an active download.
        val staleBefore = System.currentTimeMillis() - PARTIAL_FILE_MAX_AGE_MS
        directory.listFiles()?.filter {
            it.isFile && it.name.endsWith(".part") && it.lastModified() < staleBefore
        }?.forEach { it.delete() }

        val rawIndex = prefs(context).getString(indexKey(userId), "[]")
        val array = runCatching { JSONArray(rawIndex) }.getOrNull() ?: JSONArray()
        val papers = buildList {
            for (i in 0 until array.length()) {
                val row = array.optJSONObject(i) ?: continue
                val paper = runCatching {
                    SavedPaper(
                        id = row.getString("id"), title = row.getString("title"), subject = row.getString("subject"),
                        board = row.getString("board"), level = row.optString("level"), session = row.optString("session"),
                        year = row.optInt("year"), paperNumber = row.optInt("paperNumber"), variant = row.optInt("variant"),
                        kind = row.optString("kind"), fileName = row.getString("fileName"), bytes = row.optLong("bytes"),
                        savedAt = row.optLong("savedAt"), userId = row.getString("userId"),
                        sha256 = row.optString("sha256").lowercase(),
                        sourceUrl = row.optString("sourceUrl").takeIf { it.startsWith("https://") },
                        catalogFileSizeBytes = row.optLong("catalogFileSizeBytes"),
                        pageCount = row.optInt("pageCount").takeIf { !row.isNull("pageCount") },
                    )
                }.getOrNull() ?: continue
                if (paper.userId == userId && file(context, paper, verifyIntegrity = false) != null) add(paper)
            }
        }.distinctBy { it.id }.sortedByDescending { it.savedAt }

        // Repair stale index entries when a file was removed, truncated, or corrupted.
        if (papers.size != array.length() || runCatching { JSONArray(rawIndex).length() }.getOrNull() != papers.size) {
            writeIndex(context, userId, papers)
        }
        return papers
    }

    fun find(context: Context, userId: String, paperId: String): SavedPaper? =
        list(context, userId).firstOrNull { it.id == paperId }
            ?.takeIf { file(context, it, verifyIntegrity = true) != null }

    /**
     * Imports the build-time pack manifest. The APK can contain only papers with documented
     * redistribution rights; every entry must include a SHA-256 checksum and provenance.
     */
    fun importBundled(context: Context, userId: String): List<SavedPaper> {
        if (userId.isBlank()) return emptyList()
        val manifestText = runCatching {
            context.assets.open("offline-papers/index.json").bufferedReader().use { it.readText() }
        }.getOrNull() ?: return list(context, userId)
        val entries = runCatching { JSONArray(manifestText) }.getOrNull() ?: return list(context, userId)
        val saved = list(context, userId).toMutableList()
        for (i in 0 until entries.length()) {
            val entry = entries.optJSONObject(i) ?: continue
            val id = entry.optString("id")
            val assetPath = entry.optString("assetPath")
            val expectedHash = entry.optString("sha256").lowercase()
            val licence = entry.optString("licence").trim()
            val source = entry.optString("source").trim()
            val attribution = entry.optString("attribution").trim()
            if (id.isBlank() || licence.isBlank() || source.isBlank() || attribution.isBlank()) continue
            if (!assetPath.matches(Regex("offline-papers/[A-Za-z0-9._/-]+\\.pdf")) || assetPath.contains("..")) continue
            if (!expectedHash.matches(Regex("[a-f0-9]{64}"))) continue
            if (saved.any { it.id == id }) continue
            val fileName = digest("$userId:$id") + ".pdf"
            val target = File(root(context), fileName)
            val temp = File(root(context), fileName + ".part")
            try {
                context.assets.open(assetPath).use { input ->
                    FileOutputStream(temp).use { output ->
                        input.copyTo(output)
                        output.fd.sync()
                    }
                }
                if (!temp.isFile || temp.length() <= 5 || temp.length() > MAX_PAPER_BYTES) {
                    temp.delete()
                    continue
                }
                if (readPdfHeader(temp) != "%PDF-" || hashFile(temp) != expectedHash) {
                    temp.delete()
                    continue
                }
                if (!temp.renameTo(target)) {
                    temp.copyTo(target, overwrite = true)
                    temp.delete()
                }
                val paper = SavedPaper(
                    id = id,
                    title = entry.optString("title").ifBlank { "Paper ${entry.optInt("paperNumber")} / ${entry.optInt("variant")}" },
                    subject = entry.optString("subject"), board = entry.optString("board"), level = entry.optString("level"),
                    session = entry.optString("session"), year = entry.optInt("year"),
                    paperNumber = entry.optInt("paperNumber"), variant = entry.optInt("variant"), kind = entry.optString("kind"),
                    fileName = fileName, bytes = target.length(), savedAt = System.currentTimeMillis(), userId = userId,
                    sha256 = expectedHash, sourceUrl = entry.optString("source").takeIf { it.startsWith("https://") },
                    catalogFileSizeBytes = entry.optLong("fileSizeBytes"), pageCount = entry.optInt("pageCount").takeIf { !entry.isNull("pageCount") },
                )
                saved += paper
            } catch (_: Exception) {
                temp.delete()
            }
        }
        writeIndex(context, userId, saved)
        return list(context, userId)
    }

    fun file(context: Context, paper: SavedPaper, verifyIntegrity: Boolean = true): File? {
        if (!paper.fileName.matches(Regex("[a-f0-9]{64}\\.pdf"))) return null
        val candidate = File(root(context), paper.fileName)
        if (!candidate.isFile || candidate.length() <= 5 || candidate.length() > MAX_PAPER_BYTES) return null
        // A stored length mismatch catches many truncated or replaced files before showing them as saved.
        if (paper.bytes > 0L && candidate.length() != paper.bytes) return null
        if (readPdfHeader(candidate) != "%PDF-") return null
        if (verifyIntegrity && paper.sha256.matches(Regex("[a-f0-9]{64}")) && hashFile(candidate) != paper.sha256) return null
        return candidate
    }

    fun openUri(context: Context, paper: SavedPaper): Uri {
        val pdf = file(context, paper) ?: throw IllegalStateException("This saved paper is missing. Download it again.")
        return FileProvider.getUriForFile(context, context.packageName + ".files", pdf)
    }

    fun delete(context: Context, userId: String, paperId: String) {
        val current = list(context, userId)
        current.firstOrNull { it.id == paperId }?.let { file(context, it)?.delete() }
        writeIndex(context, userId, current.filterNot { it.id == paperId })
    }

    @Synchronized
    fun download(
        context: Context,
        userId: String,
        paper: NativeExamPaper,
        subject: String,
        board: String,
        signedUrl: String,
        explicitlyApproved: Boolean = false,
    ): SavedPaper {
        require(userId.isNotBlank()) { "Sign in to save papers to this device." }
        require(signedUrl.startsWith("https://")) { "The paper download must use a secure HTTPS connection." }
        // Require the caller to prove that a learner explicitly initiated or
        // confirmed this optional transfer. Keep the daily cap central so every
        // screen and bundle uses the same guard.
        val budgetAtStart = NativeDataUsageTracker.sample(context)
        check(NativeDataBudgetPolicy.mayStartOptionalLargeTransfer(budgetAtStart, explicitlyApproved)) {
            when {
                !budgetAtStart.supported -> "Android cannot measure this app data use reliably, so optional paper downloads are paused. Essential sync still works."
                budgetAtStart.budgetReached -> "Your daily data budget has been reached. Try again after the daily reset."
                else -> "This paper download is not permitted by the current data budget."
            }
        }
        val remainingBudgetBytes = budgetAtStart.remainingBytes
        val fileName = digest("$userId:${paper.id}") + ".pdf"
        val target = File(root(context), fileName)
        val temp = File(root(context), fileName + ".part")
        val metadataFile = File(root(context), fileName + ".part.json")
        var connection: HttpURLConnection? = null
        try {
            // Resume only when the previous response supplied a stable HTTP validator.
            // A fresh signed URL may change its query token while still naming the same
            // object, so the validator, not the URL string, identifies the representation.
            var resumeOffset = temp.takeIf { it.isFile }?.length() ?: 0L
            var resumeValidator = ""
            var expectedTotal = -1L
            if (resumeOffset > 0L && metadataFile.isFile) {
                val metadata = runCatching { JSONObject(metadataFile.readText()) }.getOrNull()
                resumeValidator = metadata?.optString("validator").orEmpty()
                expectedTotal = metadata?.optLong("total", -1L) ?: -1L
            }
            if (resumeOffset <= 0L || resumeValidator.isBlank() || resumeOffset > MAX_PAPER_BYTES ||
                (expectedTotal > 0L && resumeOffset >= expectedTotal)) {
                temp.delete()
                metadataFile.delete()
                resumeOffset = 0L
                resumeValidator = ""
                expectedTotal = -1L
            }

            connection = (URL(signedUrl).openConnection() as HttpURLConnection).apply {
                connectTimeout = 20_000
                readTimeout = 45_000
                instanceFollowRedirects = false
                setRequestProperty("Accept", "application/pdf,application/octet-stream;q=0.9")
                if (resumeOffset > 0L) {
                    setRequestProperty("Range", "bytes=$resumeOffset-")
                    setRequestProperty("If-Range", resumeValidator)
                }
            }
            val code = connection.responseCode
            if (code == HttpURLConnection.HTTP_REQUESTED_RANGE_NOT_SATISFIABLE && resumeOffset > 0L) {
                temp.delete()
                metadataFile.delete()
                throw IllegalStateException("The saved partial no longer matches the paper source. Retry the download.")
            }
            if (!connection.url.protocol.equals("https", ignoreCase = true)) {
                throw IllegalStateException("The paper source redirected to an insecure connection. Try again from the catalogue.")
            }
            if (code !in 200..299) throw IllegalStateException("Paper download failed ($code). Try again when connected.")

            val responseValidator = connection.getHeaderField("ETag")?.takeIf { it.isNotBlank() }
                ?: connection.getHeaderField("Last-Modified")?.takeIf { it.isNotBlank() }.orEmpty()
            val declaredLength = connection.contentLengthLong
            val isPartialResponse = code == HttpURLConnection.HTTP_PARTIAL
            if (resumeOffset == 0L && isPartialResponse) {
                throw IllegalStateException("The paper server returned an unexpected partial response. Retry the download.")
            }
            if (resumeOffset > 0L && !isPartialResponse) {
                // The server ignored Range or the representation changed. Treat this
                // as a fresh response; never append a full body to an old partial file.
                temp.delete()
                metadataFile.delete()
                resumeOffset = 0L
                expectedTotal = -1L
            }
            if (resumeOffset > 0L && isPartialResponse) {
                val range = connection.getHeaderField("Content-Range")
                if (range == null) {
                    temp.delete()
                    metadataFile.delete()
                    throw IllegalStateException("The paper server returned an invalid resume response. Retry the download.")
                }
                val match = Regex("^bytes (\\d+)-(\\d+)/(\\d+)$").matchEntire(range.trim())
                if (match == null) {
                    temp.delete()
                    metadataFile.delete()
                    throw IllegalStateException("The paper server returned an invalid resume range. Retry the download.")
                }
                val rangeStart = match.groupValues[1].toLong()
                val rangeEnd = match.groupValues[2].toLong()
                val rangeTotal = match.groupValues[3].toLong()
                if (rangeStart != resumeOffset || rangeEnd < rangeStart || rangeTotal <= rangeEnd ||
                    (expectedTotal > 0L && expectedTotal != rangeTotal) ||
                    (resumeValidator.isNotBlank() && responseValidator.isNotBlank() && resumeValidator != responseValidator)) {
                    temp.delete()
                    metadataFile.delete()
                    throw IllegalStateException("The paper changed while resuming. Retry the download from the beginning.")
                }
                expectedTotal = rangeTotal
            } else {
                if (declaredLength > MAX_PAPER_BYTES) throw IllegalStateException("This paper is larger than the 50 MB offline limit.")
                expectedTotal = declaredLength
            }
            if (expectedTotal > MAX_PAPER_BYTES) throw IllegalStateException("This paper is larger than the 50 MB offline limit.")
            if (responseValidator.isNotBlank()) {
                check(metadataFile.writeText(
                    JSONObject().put("validator", responseValidator).put("total", expectedTotal).toString()
                ).let { true }) { "Could not save download recovery information." }
            } else if (resumeOffset == 0L) {
                // Without a validator, retaining bytes is safe but resuming them is not.
                metadataFile.delete()
            }

            var receivedThisAttempt = 0L
            var total = resumeOffset
            var headerBytes = minOf(5L, resumeOffset).toInt()
            val pdfHeader = ByteArray(5)
            if (headerBytes > 0) {
                temp.inputStream().use { input ->
                    var offset = 0
                    while (offset < headerBytes) {
                        val count = input.read(pdfHeader, offset, headerBytes - offset)
                        if (count < 0) break
                        offset += count
                    }
                    headerBytes = offset
                }
            }
            connection.inputStream.use { input ->
                FileOutputStream(temp, resumeOffset > 0L).use { output ->
                    val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
                    while (true) {
                        val count = input.read(buffer)
                        if (count < 0) break
                        receivedThisAttempt += count
                        total += count
                        if (total > MAX_PAPER_BYTES) throw IllegalStateException("This paper is larger than the 50 MB offline limit.")
                        if (receivedThisAttempt > remainingBudgetBytes) {
                            throw IllegalStateException("This paper exceeds the remaining daily data budget. Increase your budget or try again after the daily reset.")
                        }
                        if (headerBytes < pdfHeader.size) {
                            val copyCount = minOf(count, pdfHeader.size - headerBytes)
                            buffer.copyInto(pdfHeader, destinationOffset = headerBytes, startIndex = 0, endIndex = copyCount)
                            headerBytes += copyCount
                        }
                        output.write(buffer, 0, count)
                    }
                    output.fd.sync()
                }
            }
            if (headerBytes < pdfHeader.size || String(pdfHeader, Charsets.US_ASCII) != "%PDF-") {
                throw IllegalStateException("The source did not return a valid PDF paper.")
            }
            if (paper.fileSizeBytes > 0L && total != paper.fileSizeBytes) {
                throw IllegalStateException("The downloaded file does not match the catalogue size. Please retry.")
            }
            if (expectedTotal > 0L && total != expectedTotal) {
                throw IllegalStateException("The paper download is incomplete ($total of $expectedTotal bytes). Your partial download has been kept for retry.")
            }
            if (total <= 5L) throw IllegalStateException("The downloaded paper is empty or incomplete. Please retry.")
            if (!temp.renameTo(target)) {
                temp.copyTo(target, overwrite = true)
                temp.delete()
            }
            metadataFile.delete()
            val downloadedHash = hashFile(target)
            val saved = SavedPaper(
                id = paper.id,
                title = "Paper ${paper.paperNumber} / ${paper.variant} · ${paper.kind.uppercase()}",
                subject = subject, board = board, level = paper.level, session = paper.session, year = paper.year,
                paperNumber = paper.paperNumber, variant = paper.variant, kind = paper.kind, fileName = fileName,
                bytes = target.length(), savedAt = System.currentTimeMillis(), userId = userId,
                sha256 = downloadedHash,
                sourceUrl = paper.sourceUrl,
                catalogFileSizeBytes = paper.fileSizeBytes,
                pageCount = paper.pageCount,
            )
            val all = list(context, userId).filterNot { it.id == paper.id } + saved
            writeIndex(context, userId, all)
            return saved
        } catch (e: Exception) {
            // Keep a partial file only when it has a validator-backed recovery record.
            // Otherwise the next attempt will safely restart instead of appending blindly.
            if (!metadataFile.isFile) temp.delete()
            throw e
        } finally {
            connection?.disconnect()
            runCatching { NativeDataUsageTracker.sample(context) }
        }
    }

    private fun writeIndex(context: Context, userId: String, papers: List<SavedPaper>) {
        val array = JSONArray()
        papers.filter { it.userId == userId }.forEach { p ->
            array.put(JSONObject()
                .put("id", p.id).put("title", p.title).put("subject", p.subject).put("board", p.board)
                .put("level", p.level).put("session", p.session).put("year", p.year)
                .put("paperNumber", p.paperNumber).put("variant", p.variant).put("kind", p.kind)
                .put("fileName", p.fileName).put("bytes", p.bytes).put("savedAt", p.savedAt).put("userId", p.userId)
                .put("sha256", p.sha256).put("sourceUrl", p.sourceUrl)
                .put("catalogFileSizeBytes", p.catalogFileSizeBytes).put("pageCount", p.pageCount))
        }
        check(prefs(context).edit().putString(indexKey(userId), array.toString()).commit()) {
            "The paper downloaded, but its offline-library entry could not be saved."
        }
    }

    private fun digest(value: String): String = MessageDigest.getInstance("SHA-256")
        .digest(value.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }

    private fun readPdfHeader(file: File): String = runCatching {
        file.inputStream().use { input ->
            val bytes = ByteArray(5)
            var offset = 0
            while (offset < bytes.size) {
                val count = input.read(bytes, offset, bytes.size - offset)
                if (count < 0) break
                offset += count
            }
            if (offset == bytes.size) String(bytes, Charsets.US_ASCII) else ""
        }
    }.getOrDefault("")

    private fun hashFile(file: File): String {
        val md = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
            while (true) {
                val count = input.read(buffer)
                if (count < 0) break
                md.update(buffer, 0, count)
            }
        }
        return md.digest().joinToString("") { "%02x".format(it) }
    }

    private const val MAX_PAPER_BYTES = 50L * 1024L * 1024L
    private const val PARTIAL_FILE_MAX_AGE_MS = 24L * 60L * 60L * 1000L
}
