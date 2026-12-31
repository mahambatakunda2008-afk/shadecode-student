package com.shadecode.student.desktop

/**
 * Production-facing view of voice-pack release metadata.
 *
 * Candidates are deliberately supplied by a future signed catalogue loader.
 * This class does not download files, trust remote metadata, or imply that a
 * voice is installed. It only applies the local production policy gate.
 */
internal class DesktopNarrationVoicePackCatalogue(
    candidates: Collection<DesktopNarrationVoicePackRelease> = emptyList(),
) {
    private val uniqueCandidates = candidates.toList().also { releases ->
        require(releases.map { it.id to it.version }.distinct().size == releases.size) {
            "Voice-pack catalogue contains duplicate ID/version entries."
        }
    }

    /**
     * Returns a release record from this already-authenticated catalogue for
     * identity-scoped cleanup. Unlike installation, removal does not require
     * the release to remain production-eligible.
     */
    fun releaseForRemoval(id: String, version: String): DesktopNarrationVoicePackRelease? =
        uniqueCandidates.singleOrNull { it.id == id && it.version == version }

    /** Only fully eligible releases may be presented as production choices. */
    fun availableReleases(): List<DesktopNarrationVoicePackRelease> =
        uniqueCandidates
            .filter { it.productionBlockers().isEmpty() }
            .sortedWith(compareBy<DesktopNarrationVoicePackRelease> { it.languageTag }.thenBy { it.id }.thenBy { it.version })

    /** Keeps blocked candidates inspectable for diagnostics, never as selectable voices. */
    fun blockedReleases(): Map<String, List<String>> =
        uniqueCandidates
            .mapNotNull { release ->
                release.productionBlockers()
                    .takeIf { it.isNotEmpty() }
                    ?.let { "${release.id}@${release.version}" to it }
            }
            .toMap()
}
