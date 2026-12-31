package com.shadecode.student.desktop

import java.nio.file.Files
import java.nio.file.LinkOption
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import java.nio.file.StandardOpenOption
import java.time.Instant
import java.util.Properties
import java.util.UUID

internal data class VoicePackLicenceReviewRecord(
    val packId: String,
    val packVersion: String,
    val modelLicenceUrl: String,
    val datasetLicenceUrl: String,
    val datasetProvenanceUrl: String,
    val modelLicenceAcknowledged: Boolean,
    val datasetLicenceAcknowledged: Boolean,
    val acknowledgedAtEpochMillis: Long,
    val status: Status,
) {
    enum class Status { ACKNOWLEDGED, WITHDRAWN }
}

/** Local record of document review only. It is not legal consent or install permission. */
internal class VoicePackLicenceReviewStore(
    private val rootDirectory: Path = DesktopAppPaths.dataDirectory().resolve("voice-licence-reviews"),
    private val clock: () -> Long = { Instant.now().toEpochMilli() },
) {
    fun read(release: DesktopNarrationVoicePackRelease): VoicePackLicenceReviewRecord? {
        val file = recordPath(release.id, release.version)
        if (!Files.exists(file, LinkOption.NOFOLLOW_LINKS)) return null
        require(!Files.isSymbolicLink(file)) { "Refusing to read a symbolic-link licence review record." }
        require(Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS) && Files.size(file) in 1..16_384) {
            "Licence review record is not a valid regular file."
        }
        val properties = Properties()
        Files.newInputStream(file).use(properties::load)
        val expected = setOf("schemaVersion", "packId", "packVersion", "modelLicenceUrl", "datasetLicenceUrl",
            "datasetProvenanceUrl", "modelLicenceAcknowledged", "datasetLicenceAcknowledged",
            "acknowledgedAtEpochMillis", "status")
        require(properties.stringPropertyNames() == expected && properties.getProperty("schemaVersion") == "1") {
            "Licence review record schema is invalid."
        }
        val record = VoicePackLicenceReviewRecord(
            properties.getProperty("packId"), properties.getProperty("packVersion"),
            properties.getProperty("modelLicenceUrl"), properties.getProperty("datasetLicenceUrl"),
            properties.getProperty("datasetProvenanceUrl"),
            properties.getProperty("modelLicenceAcknowledged").toBooleanStrict(),
            properties.getProperty("datasetLicenceAcknowledged").toBooleanStrict(),
            properties.getProperty("acknowledgedAtEpochMillis").toLong(),
            VoicePackLicenceReviewRecord.Status.valueOf(properties.getProperty("status")),
        )
        require(record.packId == release.id && record.packVersion == release.version &&
            record.modelLicenceUrl == release.licenceUrl &&
            record.datasetLicenceUrl == release.datasetLicenceUrl &&
            record.datasetProvenanceUrl == release.datasetProvenanceUrl &&
            record.acknowledgedAtEpochMillis > 0
        ) { "Licence review record does not match this release and its published documents." }
        return record
    }

    fun acknowledge(release: DesktopNarrationVoicePackRelease, modelLicenceAcknowledged: Boolean,
                    datasetLicenceAcknowledged: Boolean): VoicePackLicenceReviewRecord {
        require(modelLicenceAcknowledged && datasetLicenceAcknowledged) {
            "Both model and dataset licence reviews must be acknowledged separately."
        }
        require(release.productionBlockers().isEmpty()) {
            "Only a production-eligible catalogue release can have its review recorded."
        }
        return write(VoicePackLicenceReviewRecord(
            release.id, release.version, release.licenceUrl, release.datasetLicenceUrl,
            release.datasetProvenanceUrl, true, true, clock().also { require(it > 0) },
            VoicePackLicenceReviewRecord.Status.ACKNOWLEDGED,
        ))
    }

    fun withdraw(release: DesktopNarrationVoicePackRelease): VoicePackLicenceReviewRecord? {
        val current = read(release) ?: return null
        if (current.status == VoicePackLicenceReviewRecord.Status.WITHDRAWN) return current
        return write(current.copy(status = VoicePackLicenceReviewRecord.Status.WITHDRAWN))
    }

    private fun write(record: VoicePackLicenceReviewRecord): VoicePackLicenceReviewRecord {
        val root = rootDirectory.toAbsolutePath().normalize()
        if (Files.exists(root, LinkOption.NOFOLLOW_LINKS)) require(!Files.isSymbolicLink(root)) {
            "Refusing to write through a symbolic-link review directory."
        }
        Files.createDirectories(root)
        require(Files.isDirectory(root, LinkOption.NOFOLLOW_LINKS) && !Files.isSymbolicLink(root)) {
            "Licence review path is not a real directory."
        }
        val destination = recordPath(record.packId, record.packVersion)
        require(destination.parent == root)
        if (Files.exists(destination, LinkOption.NOFOLLOW_LINKS)) require(!Files.isSymbolicLink(destination)) {
            "Refusing to replace a symbolic-link review record."
        }
        val properties = Properties().apply {
            setProperty("schemaVersion", "1")
            setProperty("packId", record.packId)
            setProperty("packVersion", record.packVersion)
            setProperty("modelLicenceUrl", record.modelLicenceUrl)
            setProperty("datasetLicenceUrl", record.datasetLicenceUrl)
            setProperty("datasetProvenanceUrl", record.datasetProvenanceUrl)
            setProperty("modelLicenceAcknowledged", record.modelLicenceAcknowledged.toString())
            setProperty("datasetLicenceAcknowledged", record.datasetLicenceAcknowledged.toString())
            setProperty("acknowledgedAtEpochMillis", record.acknowledgedAtEpochMillis.toString())
            setProperty("status", record.status.name)
        }
        val temporary = root.resolve(".review-${UUID.randomUUID()}.tmp")
        try {
            Files.newOutputStream(temporary, StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE).use {
                properties.store(it, "Shadecode Student local voice licence review")
            }
            Files.move(temporary, destination, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
        } finally { Files.deleteIfExists(temporary) }
        return record
    }

    private fun recordPath(id: String, version: String): Path {
        require(id.matches(Regex("^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$")))
        require(version.matches(Regex("^[A-Za-z0-9][A-Za-z0-9.+_-]{0,63}$")))
        return rootDirectory.toAbsolutePath().normalize().resolve("$id-$version.properties")
    }
}
