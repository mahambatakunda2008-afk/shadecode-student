package com.shadecode.student.desktop

import java.net.NetworkInterface

/**
 * Lightweight reachability hint for the desktop retry loop.
 * This checks for an active non-loopback interface, not internet access.
 * Authenticated sync remains the authority and failed attempts leave the queue intact.
 */
internal object DesktopNetworkAvailabilityMonitor {
    fun hasActiveNetworkAdapter(): Boolean = runCatching {
        NetworkInterface.getNetworkInterfaces()?.let { java.util.Collections.list(it) }?.any { network ->
            network.isUp && !network.isLoopback && !network.isVirtual
        } ?: false
    }.getOrDefault(false)
}

/** Offers one retry on first-online observation and each offline-to-online transition. */
internal class NetworkAvailabilityTransitionTracker {
    private var previousAvailability: Boolean? = null

    fun shouldRetry(available: Boolean): Boolean {
        val previous = previousAvailability
        previousAvailability = available
        return available && previous != true
    }
}
