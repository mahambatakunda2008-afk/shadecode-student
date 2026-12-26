package com.shadecode.student.desktop

import com.shadecode.student.core.StudySession
import java.nio.charset.StandardCharsets
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.UUID

internal data class IcsImportResult(
    val sessions: List<StudySession>,
    val skippedRecurringEvents: Int,
)

/** Small, defensive RFC 5545 importer for one-off timed study events. */
internal object IcsStudyCalendarImporter {
    private val basicDateTime = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss")

    fun parse(
        content: String,
        learnerId: String,
        planId: String,
        defaultZone: ZoneId,
    ): IcsImportResult {
        require(content.toByteArray(StandardCharsets.UTF_8).size <= MAX_BYTES) {
            "Calendar file is larger than the 2 MB import limit."
        }
        val unfolded = content.replace("\r\n", "\n").replace("\r", "\n")
            .split("\n")
            .fold(mutableListOf<String>()) { lines, line ->
                if ((line.startsWith(" ") || line.startsWith("\t")) && lines.isNotEmpty()) {
                    lines[lines.lastIndex] = lines.last() + line.drop(1)
                } else if (line.isNotEmpty()) lines.add(line)
                lines
            }
        val events = mutableListOf<MutableList<String>>()
        var current: MutableList<String>? = null
        unfolded.forEach { line ->
            when (line.uppercase()) {
                "BEGIN:VEVENT" -> current = mutableListOf()
                "END:VEVENT" -> current?.let { events.add(it) }.also { current = null }
                else -> current?.add(line)
            }
        }

        var skippedRecurring = 0
        val sessions = events.mapNotNull { lines ->
            val properties = lines.mapNotNull(::property).groupBy({ it.first }, { it.second })
            if (properties.containsKey("RRULE")) {
                skippedRecurring++
                return@mapNotNull null
            }
            val uid = properties["UID"]?.firstOrNull()?.value?.takeIf { it.isNotBlank() }
            val start = properties["DTSTART"]?.firstOrNull()?.let { parseDate(it, defaultZone) }
                ?: return@mapNotNull null
            val end = properties["DTEND"]?.firstOrNull()?.let { parseDate(it, defaultZone) }
            val durationSeconds = end?.let { java.time.Duration.between(start, it).seconds }?.takeIf { it > 0 }
                ?: properties["DURATION"]?.firstOrNull()?.value?.let(::parseDurationSeconds)
                ?: 30L * 60L
            val minutes = ((durationSeconds + 59L) / 60L).coerceIn(1L, 1440L).toInt()
            val summary = properties["SUMMARY"]?.firstOrNull()?.value?.let(::unescapeText)
                ?.takeIf { it.isNotBlank() } ?: "Imported study event"
            val stableId = UUID.nameUUIDFromBytes(
                (uid ?: lines.joinToString("\n")).toByteArray(StandardCharsets.UTF_8),
            ).toString()
            StudySession(
                id = stableId,
                learnerId = learnerId,
                planId = planId,
                title = summary,
                subject = "Imported calendar",
                topic = properties["DESCRIPTION"]?.firstOrNull()?.value?.let(::unescapeText)
                    ?.takeIf { it.isNotBlank() }?.take(500),
                startsAtEpochMillis = start.toEpochMilli(),
                durationMinutes = minutes,
            )
        }
        return IcsImportResult(sessions.distinctBy { it.id }, skippedRecurring)
    }

    private data class Property(val name: String, val params: Map<String, String>, val value: String)

    private fun property(line: String): Pair<String, Property>? {
        val colon = line.indexOf(':')
        if (colon <= 0) return null
        val head = line.substring(0, colon).split(';')
        val name = head.first().uppercase()
        val params = head.drop(1).mapNotNull { part ->
            val equals = part.indexOf('=')
            if (equals <= 0) null else part.substring(0, equals).uppercase() to part.substring(equals + 1).trim('"')
        }.toMap()
        val value = line.substring(colon + 1)
        return name to Property(name, params, value)
    }

    private fun parseDate(property: Property, defaultZone: ZoneId): java.time.Instant? {
        val value = property.value
        return runCatching {
            when {
                value.endsWith("Z") -> java.time.LocalDateTime.parse(value.dropLast(1), basicDateTime)
                    .toInstant(ZoneOffset.UTC)
                value.length == 15 -> {
                    val zone = property.params["TZID"]?.let(ZoneId::of) ?: defaultZone
                    LocalDateTime.parse(value, basicDateTime).atZone(zone).toInstant()
                }
                else -> null // All-day values and unsupported date forms are not study sessions.
            }
        }.getOrNull()
    }

    private fun parseDurationSeconds(value: String): Long? {
        val match = Regex("^P(?:T(?:(\\d+)H)?(?:(\\d+)M)?(?:(\\d+)S)?)$").matchEntire(value) ?: return null
        val hours = match.groupValues[1].toLongOrNull() ?: 0L
        val minutes = match.groupValues[2].toLongOrNull() ?: 0L
        val seconds = match.groupValues[3].toLongOrNull() ?: 0L
        return hours * 3600L + minutes * 60L + seconds
    }

    private fun unescapeText(value: String): String {
        val output = StringBuilder()
        var index = 0
        while (index < value.length) {
            if (value[index] == '\\' && index + 1 < value.length) {
                index++
                output.append(when (value[index]) {
                    'n', 'N' -> '\n'
                    else -> value[index]
                })
            } else output.append(value[index])
            index++
        }
        return output.toString().replace("\r", "")
    }

    private const val MAX_BYTES = 2 * 1024 * 1024
}
