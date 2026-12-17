package com.shadecode.student

import android.graphics.Paint
import android.provider.Settings
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import kotlin.math.atan2
import kotlin.math.min

@Composable
internal fun NativeVectorSceneView(
    scene: NativeVectorScene,
    modifier: Modifier = Modifier,
    reducedMotion: Boolean? = null,
    playing: Boolean = true,
    replayKey: Int = 0,
) {
    val context = LocalContext.current
    val systemAnimationsEnabled = remember(context) {
        runCatching {
            Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) > 0f
        }.getOrDefault(true)
    }
    val skipAnimation = reducedMotion ?: !systemAnimationsEnabled
    // A changed replay key creates a fresh clock. Pausing cancels the effect without
    // resetting Animatable, so resuming continues from the exact visible frame.
    val progress = remember(scene, replayKey) {
        Animatable(if (skipAnimation || scene.durationMillis == 0L) 1f else 0f)
    }
    LaunchedEffect(scene, progress, playing, skipAnimation) {
        if (skipAnimation || scene.durationMillis == 0L) {
            progress.snapTo(1f)
        } else if (playing && progress.value < 1f) {
            val remaining = nativeVectorRemainingDurationMillis(scene.durationMillis, progress.value)
            if (remaining > 0L) {
                progress.animateTo(1f, tween(remaining.toInt().coerceIn(1, 60_000)))
            }
        }
    }
    Canvas(
        modifier.fillMaxWidth().aspectRatio(scene.width / scene.height).heightIn(max = 360.dp)
            .semantics {
                contentDescription = nativeVectorAccessibilityDescription(scene)
            },
    ) {
        val scaleX = size.width / scene.width
        val scaleY = size.height / scene.height
        val scale = min(scaleX, scaleY)
        val offsetX = (size.width - scene.width * scale) / 2f
        val offsetY = (size.height - scene.height * scale) / 2f
        fun x(value: Float) = offsetX + value * scale
        fun y(value: Float) = offsetY + value * scale
        fun color(palette: String): Color = when (palette) {
            "secondary" -> Color(0xFF64748B)
            "accent" -> Color(0xFFB45309)
            "muted" -> Color(0xFF94A3B8)
            else -> Color(0xFF0F766E)
        }
        val total = scene.elements.size.coerceAtLeast(1)
        scene.elements.forEachIndexed { index, element ->
            val local = (progress.value * total - index).coerceIn(0f, 1f)
            if (local <= 0f) return@forEachIndexed
            val paint = color(element.palette)
            val strokeWidth = (2.4f * scale).coerceAtLeast(1f)
            val points = element.points
            when (element.type) {
                "line", "arrow" -> {
                    val a = points.first(); val b = points.last()
                    val endX = a.x + (b.x - a.x) * local
                    val endY = a.y + (b.y - a.y) * local
                    drawLine(paint, androidx.compose.ui.geometry.Offset(x(a.x), y(a.y)),
                        androidx.compose.ui.geometry.Offset(x(endX), y(endY)), strokeWidth, cap = StrokeCap.Round)
                    if (element.type == "arrow" && local >= 1f) {
                        val angle = atan2(b.y - a.y, b.x - a.x)
                        val head = 5f
                        val p1 = androidx.compose.ui.geometry.Offset(x(b.x) - kotlin.math.cos(angle - .55f) * head * scale,
                            y(b.y) - kotlin.math.sin(angle - .55f) * head * scale)
                        val p2 = androidx.compose.ui.geometry.Offset(x(b.x) - kotlin.math.cos(angle + .55f) * head * scale,
                            y(b.y) - kotlin.math.sin(angle + .55f) * head * scale)
                        drawLine(paint, androidx.compose.ui.geometry.Offset(x(b.x), y(b.y)), p1, strokeWidth)
                        drawLine(paint, androidx.compose.ui.geometry.Offset(x(b.x), y(b.y)), p2, strokeWidth)
                    }
                }
                "polyline" -> {
                    val path = Path()
                    path.moveTo(x(points.first().x), y(points.first().y))
                    val segmentCount = points.size - 1
                    val visible = local * segmentCount
                    for (segment in 0 until segmentCount) {
                        val a = points[segment]; val b = points[segment + 1]
                        if (visible >= segment + 1f) path.lineTo(x(b.x), y(b.y))
                        else if (visible > segment) {
                            val t = visible - segment
                            path.lineTo(x(a.x + (b.x - a.x) * t), y(a.y + (b.y - a.y) * t))
                            break
                        } else break
                    }
                    drawPath(path, paint, style = Stroke(strokeWidth, cap = StrokeCap.Round))
                }
                "circle" -> {
                    val center = points.first()
                    drawArc(paint, -90f, 360f * local, false,
                        androidx.compose.ui.geometry.Offset(x(center.x - element.radius), y(center.y - element.radius)),
                        androidx.compose.ui.geometry.Size(element.radius * 2 * scale, element.radius * 2 * scale),
                        style = Stroke(strokeWidth))
                }
                "rect" -> {
                    val a = points.first(); val b = points.last()
                    val left = min(a.x, b.x); val top = min(a.y, b.y)
                    drawRect(paint.copy(alpha = local), androidx.compose.ui.geometry.Offset(x(left), y(top)),
                        androidx.compose.ui.geometry.Size(kotlin.math.abs(b.x - a.x) * scale, kotlin.math.abs(b.y - a.y) * scale),
                        style = Stroke(strokeWidth))
                }
                "text" -> if (local >= 1f && element.label.isNotBlank()) {
                    drawIntoCanvas { canvas ->
                        val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                            color = paint.toArgb()
                            textSize = (12f * scale).coerceIn(10f, 24f)
                        }
                        canvas.nativeCanvas.drawText(element.label, x(points.first().x), y(points.first().y), textPaint)
                    }
                }
            }
            // Labels are part of the visible diagram, not merely its accessibility
            // summary. Reveal them with their primitive so relationships stay clear.
            if (local >= 1f && element.type != "text") {
                nativeVectorLabelAnchor(element)?.let { anchor ->
                    drawIntoCanvas { canvas ->
                        val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                            color = paint.toArgb()
                            textSize = (12f * scale).coerceIn(10f, 24f)
                        }
                        val labelX = (x(anchor.x) + 5f * scale)
                            .coerceIn(0f, (size.width - textPaint.measureText(element.label)).coerceAtLeast(0f))
                        val labelY = (y(anchor.y) - 5f * scale)
                            .coerceIn(textPaint.textSize, size.height)
                        canvas.nativeCanvas.drawText(element.label, labelX, labelY, textPaint)
                    }
                }
            }
        }
    }
}
