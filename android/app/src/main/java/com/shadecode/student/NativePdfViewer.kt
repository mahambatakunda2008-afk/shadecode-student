package com.shadecode.student

import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException

/**
 * Native, offline-capable PDF reader for exam papers. It uses Android PdfRenderer
 * directly and never hands the document to a browser or another application.
 */
private class NativePdfDocument private constructor(
    private val descriptor: ParcelFileDescriptor,
    private val renderer: PdfRenderer,
) {
    val pageCount: Int get() = renderer.pageCount

    @Synchronized
    fun render(pageIndex: Int, targetWidth: Int): Bitmap {
        require(pageIndex in 0 until renderer.pageCount) { "This PDF page is no longer available." }
        val page = renderer.openPage(pageIndex)
        try {
            val width = targetWidth.coerceIn(480, 1800)
            val height = (width.toFloat() * page.height / page.width).toInt().coerceAtLeast(1)
            val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
            bitmap.eraseColor(Color.WHITE)
            page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
            return bitmap
        } finally {
            page.close()
        }
    }

    @Synchronized
    fun close() {
        runCatching { renderer.close() }
        runCatching { descriptor.close() }
    }

    companion object {
        fun open(file: File): NativePdfDocument {
            if (!file.isFile || file.length() <= 5L) {
                throw IOException("This saved paper is missing or incomplete. Download it again.")
            }
            val descriptor = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
            return try {
                NativePdfDocument(descriptor, PdfRenderer(descriptor))
            } catch (error: Exception) {
                descriptor.close()
                throw error
            }
        }
    }
}

@Composable
fun NativePdfViewerDialog(
    file: File?,
    title: String,
    onDismiss: () -> Unit,
) {
    var document by remember(file) { mutableStateOf<NativePdfDocument?>(null) }
    var loadingError by remember(file) { mutableStateOf<String?>(null) }

    LaunchedEffect(file) {
        document = null
        loadingError = null
        if (file == null) {
            loadingError = "The saved PDF could not be found. Download it again."
        } else {
            try {
                document = withContext(Dispatchers.IO) { NativePdfDocument.open(file) }
            } catch (error: Exception) {
                loadingError = error.message ?: "Could not open this PDF."
            }
        }
    }

    DisposableEffect(document) {
        onDispose { document?.close() }
    }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
    ) {
        Surface(
            modifier = Modifier.fillMaxSize(),
            color = MaterialTheme.colorScheme.background,
        ) {
            Column(Modifier.fillMaxSize()) {
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    color = ShadeSurfaceVariant,
                    tonalElevation = 2.dp,
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = 16.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text("SHADECODE READER", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)
                            Text(title, style = MaterialTheme.typography.titleMedium, maxLines = 1, fontWeight = FontWeight.SemiBold)
                            document?.let { Text("${it.pageCount} pages  ·  Offline ready", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                        }
                        IconButton(onClick = onDismiss) {
                            Icon(Icons.Default.Close, contentDescription = "Close reader")
                        }
                    }
                }
                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                when {
                    loadingError != null -> Box(Modifier.fillMaxSize().padding(24.dp), contentAlignment = Alignment.Center) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Text(loadingError!!, color = MaterialTheme.colorScheme.error)
                            OutlinedButton(onClick = onDismiss) { Text("Close") }
                        }
                    }
                    document == null -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator()
                    }
                    else -> {
                        val activeDocument = document!!
                        LazyColumn(
                            modifier = Modifier.fillMaxSize().background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.35f)),
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 14.dp),
                            verticalArrangement = Arrangement.spacedBy(14.dp),
                        ) {
                            items((0 until activeDocument.pageCount).toList(), key = { it }) { pageIndex ->
                                NativePdfPage(activeDocument, pageIndex)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun NativePdfPage(document: NativePdfDocument, pageIndex: Int) {
    val bitmap by produceState<Bitmap?>(initialValue = null, document, pageIndex) {
        value = withContext(Dispatchers.IO) {
            runCatching { document.render(pageIndex, 1400) }.getOrNull()
        }
    }
    Card(
        modifier = Modifier.fillMaxWidth(),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
    ) {
        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
            if (bitmap == null) {
                Box(Modifier.fillMaxWidth().height(220.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator()
                }
            } else {
                Image(
                    bitmap = bitmap!!.asImageBitmap(),
                    contentDescription = "Page ${pageIndex + 1}",
                    modifier = Modifier.fillMaxWidth().padding(4.dp),
                    contentScale = ContentScale.FillWidth,
                )
            }
            Text(
                "Page ${pageIndex + 1}",
                modifier = Modifier.padding(vertical = 8.dp),
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}
