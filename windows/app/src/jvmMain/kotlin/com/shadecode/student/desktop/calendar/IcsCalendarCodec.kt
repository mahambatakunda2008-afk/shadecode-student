package com.shadecode.student.desktop.calendar

import com.shadecode.student.desktop.storage.DesktopCalendarEvent
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.UUID

/**
 * Small RFC 5545 interchange codec for ordinary VEVENT records.
 * It preserves all-day dates and IANA time zones. Recurrence rules and custom
 * VTIMEZONE definitions are retained only as out-of-scope metadata, not expanded.
 */
object IcsCalendarCodec {
    private val date = DateTimeFormatter.ofPattern("yyyyMMdd")
    private val dateTime = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss")
    private val dateTimeMinute = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmm")

    fun parse(text: String, defaultZone: ZoneId = ZoneId.systemDefault()): List<DesktopCalendarEvent> {
        val lines = unfold(text)
        val events = mutableListOf<DesktopCalendarEvent>()
        var current: MutableMap<String, Property>? = null
        for (line in lines) {
            when (line.uppercase()) {
                "BEGIN:VEVENT" -> current = linkedMapOf()
                "END:VEVENT" -> {
                    current?.let { events += toEvent(it, defaultZone) }
                    current = null
                }
                else -> if (current != null) {
                    val property = parseProperty(line) ?: continue
                    current.putIfAbsent(property.name, property)
                }
            }
        }
        require(events.isNotEmpty()) { "The selected file contains no supported calendar events." }
        return events
    }

    fun export(events: List<DesktopCalendarEvent>): String {
        val output = StringBuilder()
        output.append("BEGIN:VCALENDAR\r\n")
        output.append("VERSION:2.0\r\n")
        output.append("PRODID:-//Shadecode//Student Calendar//EN\r\n")
        output.append("CALSCALE:GREGORIAN\r\n")
        for (event in events) {
            val zone = ZoneId.of(event.timeZoneId)
            output.append("BEGIN:VEVENT\r\n")
            output.append("UID:").append(escape(event.externalId ?: event.id)).append("\r\n")
            output.append("DTSTAMP:").append(DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'").withZone(ZoneOffset.UTC).format(Instant.ofEpochMilli(event.updatedAt))).append("\r\n")
            if (event.allDay) {
                output.append("DTSTART;VALUE=DATE:").append(date.format(Instant.ofEpochMilli(event.startAt).atZone(zone).toLocalDate())).append("\r\n")
                output.append("DTEND;VALUE=DATE:").append(date.format(Instant.ofEpochMilli(event.endAt).atZone(zone).toLocalDate())).append("\r\n")
            } else {
                output.append("DTSTART;TZID=").append(zone.id).append(":")
                    .append(dateTime.format(Instant.ofEpochMilli(event.startAt).atZone(zone).toLocalDateTime())).append("\r\n")
                output.append("DTEND;TZID=").append(zone.id).append(":")
                    .append(dateTime.format(Instant.ofEpochMilli(event.endAt).atZone(zone).toLocalDateTime())).append("\r\n")
            }
            output.append("SUMMARY:").append(escape(event.title)).append("\r\n")
            if (event.description.isNotBlank()) output.append("DESCRIPTION:").append(escape(event.description)).append("\r\n")
            if (event.location.isNotBlank()) output.append("LOCATION:").append(escape(event.location)).append("\r\n")
            output.append("END:VEVENT\r\n")
        }
        output.append("END:VCALENDAR\r\n")
        return output.toString()
    }

    private data class Property(val name: String, val parameters: Map<String, String>, val value: String)

    private fun unfold(text: String): List<String> {
        val result = mutableListOf<String>()
        for (line in text.replace("\r\n", "\n").replace('\r', '\n').split('\n')) {
            if ((line.startsWith(" ") || line.startsWith("\t")) && result.isNotEmpty()) {
                result[result.lastIndex] = result.last() + line.drop(1)
            } else if (line.isNotEmpty()) result += line
        }
        return result
    }

    private fun parseProperty(line: String): Property? {
        val colon = line.indexOf(':')
        if (colon <= 0) return null
        val head = line.substring(0, colon).split(';')
        val params = linkedMapOf<String, String>()
        head.drop(1).forEach { part ->
            val equals = part.indexOf('=')
            if (equals > 0) params[part.substring(0, equals).uppercase()] = part.substring(equals + 1).trim('"')
        }
        return Property(head.first().uppercase(), params, line.substring(colon + 1))
    }

    private fun toEvent(properties: Map<String, Property>, defaultZone: ZoneId): DesktopCalendarEvent {
        val startProperty = properties["DTSTART"] ?: error("An event is missing DTSTART.")
        val startValue = parseDate(startProperty, defaultZone)
        val endProperty = properties["DTEND"]
        val endValue = endProperty?.let { parseDate(it, defaultZone) }
            ?: if (startValue.allDay) startValue.dateTimeInstant.plusMillis(86_400_000L)
            else startValue.dateTimeInstant.plusMillis(3_600_000L)
        require(endValue.dateTimeInstant > startValue.dateTimeInstant) { "An imported event must have a positive duration." }
        val uid = properties["UID"]?.value?.let(::unescape)?.takeIf { it.isNotBlank() }
        val zoneId = startValue.zone.id
        return DesktopCalendarEvent(
            id = UUID.randomUUID().toString(),
            source = "ics",
            externalId = uid,
            title = properties["SUMMARY"]?.value?.let(::unescape)?.ifBlank { "Untitled event" } ?: "Untitled event",
            description = properties["DESCRIPTION"]?.value?.let(::unescape) ?: "",
            location = properties["LOCATION"]?.value?.let(::unescape) ?: "",
            startAt = startValue.dateTimeInstant.toEpochMilli(),
            endAt = endValue.dateTimeInstant.toEpochMilli(),
            allDay = startValue.allDay,
            timeZoneId = zoneId,
            updatedAt = System.currentTimeMillis(),
        )
    }

    private data class ParsedDate(val dateTimeInstant: Instant, val allDay: Boolean, val zone: ZoneId)

    private fun parseDate(property: Property, defaultZone: ZoneId): ParsedDate {
        val value = property.value
        if (property.parameters["VALUE"]?.uppercase() == "DATE" || (value.length == 8 && !value.contains('T'))) {
            val day = LocalDate.parse(value, date)
            return ParsedDate(day.atStartOfDay(defaultZone).toInstant(), true, defaultZone)
        }
        if (value.endsWith("Z")) {
            val raw = value.dropLast(1)
            val local = parseLocalDateTime(raw)
            return ParsedDate(local.toInstant(ZoneOffset.UTC), false, ZoneOffset.UTC)
        }
        val zone = property.parameters["TZID"]?.let(ZoneId::of) ?: defaultZone
        return ParsedDate(parseLocalDateTime(value).atZone(zone).toInstant(), false, zone)
    }

    private fun parseLocalDateTime(value: String): LocalDateTime =
        runCatching { LocalDateTime.parse(value, dateTime) }.getOrElse {
            LocalDateTime.parse(value, dateTimeMinute)
        }

    private fun escape(value: String): String = value
        .replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,")
        .replace("\r\n", "\\n").replace("\n", "\\n").replace("\r", "\\n")

    private fun unescape(value: String): String {
        val result = StringBuilder()
        var index = 0
        while (index < value.length) {
            if (value[index] == '\\' && index + 1 < value.length) {
                index++
                result.append(when (value[index]) { 'n', 'N' -> '\n'; else -> value[index] })
            } else result.append(value[index])
            index++
        }
        return result.toString()
    }
}
