package com.shadecode.student.desktop

import java.nio.file.AtomicMoveNotSupportedException
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import java.util.Properties
import java.util.UUID

/**
 * Persists affirmative licence decisions on this device.
 *
 * The UI must call recordAcceptance only from the direct handler for an explicit
 * "I accept" action after displaying the exact licence. Install-time checks then
 * require this durable record to match the compiled release and its pinned hashes.
 */
internal class DesktopNarrationVoicePackConsentLedger(
    private val ledgerRoot: Path,
) {
    @Synchronized
    fun recordAcceptance(
        release: DesktopNarrationVoicePackRelease,
        acceptedAtEpochMillis: Long,
    ): DesktopNarrationVoicePackConsent {
        require(release.releaseEligible) { "An ineligible voice release cannot receive consent." }
        require(acceptedAtEpochMillis > 0L) { "A valid acceptance timestamp is required." }
        val consent = DesktopNarrationVoicePackConsent(
            packId = release.voice.id,
            version = release.version,
            licenseId = release.licenseId,
            accepted = true,
            acceptedAtEpochMillis = acceptedAtEpochMillis,
        )
        writeRecord(release, consent)
        return consent
    }

    @Synchronized
    fun hasMatchingAcceptance(
        release: DesktopNarrationVoicePackRelease,
        consent: DesktopNarrationVoicePackConsent,
    ): Boolean {
        if (!consent.accepted || consent.acceptedAtEpochMillis <= 0L ||
            consent.packId != release.voice.id ||
            consent.version != release.version ||
            consent.licenseId != release.licenseId
        ) return false

        val record = readRecord(release) ?: return false
        return record.getProperty("accepted") == "true" &&
            record.getProperty("packId") == release.voice.id &&
            record.getProperty("version") == release.version &&
            record.getProperty("licenseId") == release.licenseId &&
            record.getProperty("licenseUrl") == release.licenseUrl &&
            record.getProperty("archiveSha256") == release.archiveSha256.lowercase() &&
            record.getProperty("licenseSha256") == release.fileSha256.getValue("LICENSE").lowercase() &&
            record.getProperty("acceptedAtEpochMillis") == consent.acceptedAtEpochMillis.toString()
    }

    @Synchronized
    fun revoke(packId: String, version: String): Boolean {
        require(packId.matches(Regex("^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$")))
        require(version.matches(Regex("^[A-Za-z0-9._-]{1,40}$")))
        val path = recordPath(packId, version)
        if (!Files.exists(path)) return false
        require(!Files.isSymbolicLink(path)) { "Consent record cannot be a symbolic link." }
        return Files.deleteIfExists(path)
    }

    private fun writeRecord(
        release: DesktopNarrationVoicePackRelease,
        consent: DesktopNarrationVoicePackConsent,
    ) {
        val root = safeRoot(create = true) ?: error("Consent storage unavailable")
        val properties = Properties().apply {
            setProperty("schemaVersion", "1")
            setProperty("accepted", "true")
            setProperty("packId", release.voice.id)
            setProperty("version", release.version)
            setProperty("licenseId", release.licenseId)
            setProperty("licenseUrl", release.licenseUrl)
            setProperty("archiveSha256", release.archiveSha256.lowercase())
            setProperty("licenseSha256", release.fileSha256.getValue("LICENSE").lowercase())
            setProperty("acceptedAtEpochMillis", consent.acceptedAtEpochMillis.toString())
        }
        val temporary = root.resolve(".consent-${UUID.randomUUID()}.tmp")
        val destination = recordPath(release.voice.id, release.version)
        try {
            Files.newOutputStream(temporary).use { properties.store(it, "ShadeCode narration licence acceptance") }
            try {
                Files.move(temporary, destination, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
            } catch (_: AtomicMoveNotSupportedException) {
                Files.move(temporary, destination, StandardCopyOption.REPLACE_EXISTING)
            }
        } finally {
            Files.deleteIfExists(temporary)
        }
    }

    private fun readRecord(release: DesktopNarrationVoicePackRelease): Properties? {
        val root = safeRoot(create = false) ?: return null
        val path = root.resolve(fileName(release.voice.id, release.version))
        if (Files.isSymbolicLink(path) || !Files.isRegularFile(path)) return null
        return runCatching { Properties().apply { Files.newInputStream(path).use(::load) } }.getOrNull()
    }

    private fun safeRoot(create: Boolean): Path? {
        require(!Files.isSymbolicLink(ledgerRoot)) { "Consent storage cannot be a symbolic link." }
        if (create) Files.createDirectories(ledgerRoot)
        if (!Files.exists(ledgerRoot)) return null
        val root = ledgerRoot.toRealPath()
        require(Files.isDirectory(root) && root.parent != null) { "Consent storage is invalid." }
        return root
    }

    private fun recordPath(packId: String, version: String): Path {
        require(packId.matches(Regex("^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$")))
        require(version.matches(Regex("^[A-Za-z0-9._-]{1,40}$")))
        return (safeRoot(create = true) ?: error("Consent storage unavailable"))
            .resolve(fileName(packId, version))
    }

    private fun fileName(packId: String, version: String) = "$packId-$version.properties"
}
