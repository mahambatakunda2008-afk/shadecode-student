package com.shadecode.student.desktop

import java.nio.file.AtomicMoveNotSupportedException
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import java.security.MessageDigest
import java.time.DayOfWeek
import java.time.LocalTime
import java.time.ZoneId
import java.util.Base64
import java.util.Properties

/** Durable metadata for the user's Windows weekly and study-plan reminders. */
internal object DesktopReminderRegistry {
    data class Reminder(
        val id: String,
        val title: String,
        val message: String,
        val localTime: LocalTime,
        val days: Set<DayOfWeek>,
        val zoneId: String,
    )

    @Synchronized
    fun all(): List<Reminder> {
        val file = registryFile()
        if (!Files.isRegularFile(file)) return emptyList()
        val properties = Properties()
        runCatching { Files.newInputStream(file).use(properties::load) }
            .getOrElse { return emptyList() }
        return properties.stringPropertyNames()
            .mapNotNull { key ->
                if (!key.endsWith(".id")) return@mapNotNull null
                val prefix = key.removeSuffix(".id")
                runCatching {
                    Reminder(
                        id = decode(properties.getProperty(key)),
                        title = decode(properties.getProperty("$prefix.title")),
                        message = decode(properties.getProperty("$prefix.message")),
                        localTime = LocalTime.parse(decode(properties.getProperty("$prefix.time"))),
                        days = decode(properties.getProperty("$prefix.days"))
                            .split(',').filter(String::isNotBlank)
                            .mapTo(linkedSetOf()) { DayOfWeek.valueOf(it) },
                        zoneId = decode(properties.getProperty("$prefix.zone")),
                    )
                }.getOrNull()
            }
            .sortedWith(compareBy<Reminder> { it.localTime }.thenBy { it.title.lowercase() })
    }

    @Synchronized
    fun save(reminder: Reminder) {
        require(reminder.id.isNotBlank() && reminder.title.isNotBlank() && reminder.days.isNotEmpty())
        val file = registryFile()
        Files.createDirectories(file.parent)
        val properties = loadProperties(file)
        val prefix = keyFor(reminder.id)
        properties.setProperty("$prefix.id", encode(reminder.id))
        properties.setProperty("$prefix.title", encode(reminder.title))
        properties.setProperty("$prefix.message", encode(reminder.message))
        properties.setProperty("$prefix.time", encode(reminder.localTime.toString()))
        properties.setProperty("$prefix.days", encode(reminder.days.sortedBy { it.value }.joinToString(",") { it.name }))
        properties.setProperty("$prefix.zone", encode(reminder.zoneId))
        writeAtomically(file, properties)
    }

    @Synchronized
    fun remove(id: String) {
        val file = registryFile()
        if (!Files.isRegularFile(file)) return
        val properties = loadProperties(file)
        val prefix = keyFor(id)
        listOf("id", "title", "message", "time", "days", "zone")
            .forEach { properties.remove("$prefix.$it") }
        writeAtomically(file, properties)
    }


    @Synchronized
    fun studyPlanReminderTime(): String? =
        runCatching { loadProperties(registryFile()).getProperty("studyPlanReminderTime") }.getOrNull()

    @Synchronized
    fun saveStudyPlanReminderTime(value: String?) {
        val file = registryFile()
        Files.createDirectories(file.parent)
        val properties = loadProperties(file)
        if (value.isNullOrBlank()) properties.remove("studyPlanReminderTime")
        else {
            java.time.LocalTime.parse(value)
            properties.setProperty("studyPlanReminderTime", value)
        }
        writeAtomically(file, properties)
    }

    @Synchronized
    fun studyPlanReminderIds(): Set<String> {
        val properties = loadProperties(registryFile())
        return properties.stringPropertyNames()
            .filter { it.startsWith("studyPlanId.") }
            .mapNotNull { key -> runCatching { decode(properties.getProperty(key)) }.getOrNull() }
            .toSet()
    }

    @Synchronized
    fun replaceStudyPlanReminderIds(ids: Set<String>) {
        val file = registryFile()
        Files.createDirectories(file.parent)
        val properties = loadProperties(file)
        properties.stringPropertyNames().filter { it.startsWith("studyPlanId.") }.forEach(properties::remove)
        ids.forEach { id -> properties.setProperty("studyPlanId.${keyFor(id)}", encode(id)) }
        writeAtomically(file, properties)
    }

    private fun loadProperties(file: Path): Properties = Properties().also { properties ->
        if (Files.isRegularFile(file)) Files.newInputStream(file).use(properties::load)
    }

    private fun writeAtomically(file: Path, properties: Properties) {
        val temporary = file.resolveSibling(file.fileName.toString() + ".tmp")
        Files.newOutputStream(temporary).use { properties.store(it, "Shadecode Student weekly reminders") }
        try {
            Files.move(temporary, file, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
        } catch (_: AtomicMoveNotSupportedException) {
            Files.move(temporary, file, StandardCopyOption.REPLACE_EXISTING)
        } finally {
            Files.deleteIfExists(temporary)
        }
    }

    private fun registryFile(): Path {
        val local = System.getenv("LOCALAPPDATA")?.takeIf(String::isNotBlank)
        val base = if (local != null) Path.of(local) else Path.of(System.getProperty("user.home"), "AppData", "Local")
        return base.resolve("Shadecode").resolve("Student").resolve("reminders").resolve("index.properties")
    }

    private fun keyFor(id: String): String =
        MessageDigest.getInstance("SHA-256").digest(id.toByteArray(Charsets.UTF_8))
            .take(12).joinToString("") { "%02x".format(it) }

    private fun encode(value: String): String =
        Base64.getUrlEncoder().withoutPadding().encodeToString(value.toByteArray(Charsets.UTF_8))

    private fun decode(value: String?): String =
        String(Base64.getUrlDecoder().decode(requireNotNull(value)), Charsets.UTF_8)
}
