package com.shadecode.student

import android.content.Context
import android.graphics.Bitmap
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.pdmodel.graphics.image.PDImageXObject
import com.tom_roush.pdfbox.pdmodel.graphics.form.PDFormXObject
import com.tom_roush.pdfbox.pdfparser.PDFStreamParser
import com.tom_roush.pdfbox.contentstream.operator.Operator
import com.tom_roush.pdfbox.text.PDFTextStripper
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.ByteArrayInputStream
import android.os.ParcelFileDescriptor
import java.security.MessageDigest
import java.util.Base64
import java.util.Locale
import java.util.concurrent.TimeUnit
import kotlin.math.min

/**
 * Native Android implementation of the shared paper-ingestion contract.
 * PDFBox extracts embedded text; Android PdfRenderer renders original pages;
 * ML Kit OCR supplements pages with no embedded text. No WebView or server canvas.
 */
object NativePaperProcessor {
    private const val MAX_FILE_BYTES = 12L * 1024L * 1024L
    private const val MAX_PAGES = 40
    private const val MAX_VISION_BYTES = 14 * 1024 * 1024
    private const val MAX_RENDER_EDGE = 1500

    fun extract(
        context: Context,
        uri: Uri,
        displayName: String,
        visualPageNumbers: Set<Int> = emptySet(),
    ): JSONObject {
        val resolver = context.contentResolver
        val pdfBytes = resolver.openInputStream(uri).use { input ->
            requireNotNull(input) { "The selected PDF could not be opened." }
            val output = ByteArrayOutputStream()
            val buffer = ByteArray(16 * 1024)
            var total = 0
            while (true) {
                val read = input.read(buffer)
                if (read < 0) break
                total += read
                require(total <= MAX_FILE_BYTES) { "PDF must be smaller than 12 MB." }
                output.write(buffer, 0, read)
            }
            output.toByteArray()
        }
        val size = pdfBytes.size.toLong()
        require(size in 1..MAX_FILE_BYTES) { "The selected PDF is empty." }
        PDFBoxResourceLoader.init(context.applicationContext)

        val pageRows = JSONArray()
        val warnings = JSONArray()
        val textByPage = mutableListOf<String>()
        val imageCounts = mutableListOf<Int>()
        val vectorGraphicCounts = mutableListOf<Int>()
        val vectorScanIncomplete = mutableListOf<Boolean>()
        PDDocument.load(ByteArrayInputStream(pdfBytes)).use { document ->
                val count = document.numberOfPages
                require(count in 1..MAX_PAGES) { "This paper has $count pages. Process up to $MAX_PAGES pages at a time." }
                for (index in 0 until count) {
                    val stripper = PDFTextStripper().apply {
                        startPage = index + 1
                        endPage = index + 1
                        sortByPosition = true
                    }
                    val embedded = stripper.getText(document).trim()
                    textByPage += embedded
                    val resources = document.getPage(index).resources
                    val xObjects = resources?.let { pageResources ->
                        pageResources.xObjectNames.mapNotNull { name ->
                            runCatching { pageResources.getXObject(name) }.getOrNull()
                        }
                    } ?: emptyList()
                    val xObjectImageCount = xObjects.count { it is PDImageXObject }
                    val formCount = xObjects.count { it is PDFormXObject }
                    val vectorScan = runCatching {
                        val parser = PDFStreamParser(document.getPage(index))
                        parser.parse()
                        parser.getTokens().filterIsInstance<Operator>().map { it.name }
                    }
                    val parsedOperators = vectorScan.getOrNull().orEmpty()
                    val inlineImageCount = parsedOperators.count { it == "BI" }
                    imageCounts += xObjectImageCount + inlineImageCount
                    val vectorCount = vectorScan.getOrNull()?.let(::countVectorGraphicOperators) ?: 0
                    vectorGraphicCounts += maxOf(vectorCount, formCount)
                    vectorScanIncomplete += vectorScan.isFailure
                    if (vectorScan.isFailure) {
                        warnings.put("Page ${index + 1}: vector graphics could not be classified; the original page image will be required for inspection.")
                    }
                }
            }

        val renderedVision = JSONArray()
        var visionBytes = 0
        val renderFile = File.createTempFile("shadecode-paper-", ".pdf", context.cacheDir)
        try {
            FileOutputStream(renderFile).use { it.write(pdfBytes) }
            val descriptor = ParcelFileDescriptor.open(renderFile, ParcelFileDescriptor.MODE_READ_ONLY)
            PdfRenderer(descriptor).use { renderer ->
                require(renderer.pageCount in 1..MAX_PAGES) { "This paper exceeds the $MAX_PAGES page limit." }
                require(renderer.pageCount == textByPage.size) { "The PDF text and rendered page counts do not match. Try a different copy." }
                val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
                try {
                    for (index in 0 until renderer.pageCount) {
                        val pageNumber = index + 1
                        renderer.openPage(index).use { page ->
                            val rawText = textByPage[index]
                            var text = rawText
                            val hasNoEmbeddedText = rawText.isBlank()
                            var bitmapForOcr: Bitmap? = null
                            if (hasNoEmbeddedText || pageNumber in visualPageNumbers) {
                                val scale = min(1.0, MAX_RENDER_EDGE.toDouble() / maxOf(page.width, page.height).toDouble())
                                val width = (page.width * scale).toInt().coerceAtLeast(1)
                                val height = (page.height * scale).toInt().coerceAtLeast(1)
                                bitmapForOcr = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
                                page.render(bitmapForOcr, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                                if (hasNoEmbeddedText) {
                                    val ocr = Tasks.await(
                                        recognizer.process(InputImage.fromBitmap(bitmapForOcr, 0)),
                                        30,
                                        TimeUnit.SECONDS,
                                    )
                                    text = ocr.text.trim()
                                    if (text.isBlank()) warnings.put("Page $pageNumber contains no extractable text; visual inspection is required.")
                                }
                                if (pageNumber in visualPageNumbers) {
                                    val output = ByteArrayOutputStream()
                                    bitmapForOcr.compress(Bitmap.CompressFormat.JPEG, 76, output)
                                    val bytes = output.toByteArray()
                                    visionBytes += bytes.size
                                    require(visionBytes <= MAX_VISION_BYTES) {
                                        "Rendered pages exceed the visual-inspection size limit. Select fewer pages."
                                    }
                                    renderedVision.put(
                                        JSONObject()
                                            .put("page", pageNumber)
                                            .put("mimeType", "image/jpeg")
                                            .put("data", Base64.getEncoder().encodeToString(bytes))
                                            .put("label", "PDF page $pageNumber"),
                                    )
                                }
                                bitmapForOcr?.recycle()
                            }

                            val normalized = text.trim()
                            val visualReference = Regex(
                                "\\b(fig(?:ure)?\\.?\\s*\\d|diagram|graph|circuit|schematic|apparatus|table\\s+\\d|chart|sketch|plot|illustrat(?:ed|ion)|shown\\s+(?:below|above)|vector\\s+diagram)\\b",
                                RegexOption.IGNORE_CASE,
                            ).containsMatchIn(normalized)
                            val imageCount = imageCounts.getOrElse(index) { 0 }
                            val vectorGraphicCount = vectorGraphicCounts.getOrElse(index) { 0 }
                            val pageHasVisual = imageCount > 0 || vectorGraphicCount > 0 ||
                                vectorScanIncomplete.getOrElse(index) { true } ||
                                hasNoEmbeddedText || visualReference || pageNumber in visualPageNumbers
                            pageRows.put(
                                JSONObject()
                                    .put("pageNumber", pageNumber)
                                    .put("text", normalized.take(80_000))
                                    .put("textHash", sha256(normalized.take(80_000)))
                                    .put(
                                        "visual",
                                        JSONObject()
                                            .put("width", page.width)
                                            .put("height", page.height)
                                            .put("imageCount", imageCount)
                                            .put("vectorGraphicCount", vectorGraphicCount)
                                            .put("hasVisualContent", pageHasVisual),
                                    ),
                            )
                        }
                    }
                } finally {
                    recognizer.close()
                }
            }
        } finally {
            renderFile.delete()
        }

        return JSONObject()
            .put("schemaVersion", 1)
            .put(
                "source",
                JSONObject()
                    .put("name", displayName.take(255))
                    .put("mimeType", "application/pdf")
                    .put("sizeBytes", size)
                    .put("pageCount", pageRows.length()),
            )
            .put("pages", pageRows)
            .put("visionPages", renderedVision)
            .put(
                "extraction",
                JSONObject()
                    .put("engine", "pdfbox-android")
                    .put("warnings", warnings),
            )
    }

    /** Mirrors the web quality/visual selector so both clients send the same source evidence. */
    fun pagesRequiringVisualInspection(ingestion: JSONObject): Set<Int> {
        val pages = ingestion.optJSONArray("pages") ?: return emptySet()
        val result = linkedSetOf<Int>()
        for (index in 0 until pages.length()) {
            val page = pages.optJSONObject(index) ?: continue
            val pageNumber = page.optInt("pageNumber")
            val text = page.optString("text")
            val visual = page.optJSONObject("visual")
            if (requiresVisualInspection(pageNumber, text, visual?.optBoolean("hasVisualContent") == true)) {
                result += pageNumber
            }
        }
        return result
    }

    internal fun requiresVisualInspection(pageNumber: Int, text: String, hasVisualContent: Boolean): Boolean {
        if (pageNumber < 1) return false
        val mathFormatting = Regex(
            """\b(?:cm|mm|km|m|s|kg|N|Pa|J|W|V|A)\s*[-+]?\d{1,2}\b|\b\d+(?:\.\d+)?\s*[×x]\s*10\s*\^?\s*[-+]?\d+""",
            RegexOption.IGNORE_CASE,
        )
        val visualReference = Regex(
            """\b(?:fig(?:ure)?\.?\s*\d|diagram|graph|circuit|schematic|apparatus|table\s+\d|chart|sketch|plot|illustrat(?:ed|ion)|shown\s+(?:below|above)|vector\s+diagram|nuclear\s+chart)\b""",
            RegexOption.IGNORE_CASE,
        )
        val privateGlyph = text.codePoints().toArray().any { code ->
            code in 0xE000..0xF8FF || code in 0xF0000..0xFFFFD || code in 0x100000..0x10FFFD
        }
        var repeated = false
        var previous: Char? = null
        var run = 0
        for (glyph in text) {
            if (glyph.isWhitespace()) { previous = null; run = 0; continue }
            run = if (glyph == previous) run + 1 else 1
            previous = glyph
            if (run >= 8) { repeated = true; break }
        }
        val qualityWarning = text.contains('\uFFFD') || privateGlyph ||
            Regex("[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F]").containsMatchIn(text) ||
            mathFormatting.containsMatchIn(text) || repeated
        return text.isBlank() || hasVisualContent || visualReference.containsMatchIn(text) || qualityWarning
    }

    internal fun countVectorGraphicOperators(operatorNames: Iterable<String>): Int {
        val paintOperators = setOf("S", "s", "f", "F", "f*", "B", "B*", "b", "b*", "sh")
        return operatorNames.count { it in paintOperators }.coerceAtMost(10_000)
    }

    private fun sha256(value: String): String =
        MessageDigest.getInstance("SHA-256")
            .digest(value.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(Locale.ROOT, it) }
}
