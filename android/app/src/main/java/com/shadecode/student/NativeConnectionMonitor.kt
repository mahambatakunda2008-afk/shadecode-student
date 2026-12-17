package com.shadecode.student

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities

/**
 * Reads Android's current network characteristics without sending telemetry
 * anywhere. Consumers decide locally which content/transport is appropriate.
 */
object NativeConnectionMonitor {
    fun current(context: Context): NativeConnectionProfile {
        val manager = context.applicationContext
            .getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val network = manager.activeNetwork
        val capabilities = network?.let(manager::getNetworkCapabilities)
        val connected = capabilities?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true &&
            capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
        val dataSaverRestrictsApp =
            manager.restrictBackgroundStatus == ConnectivityManager.RESTRICT_BACKGROUND_STATUS_ENABLED

        return NativeConnectionProfile(
            connected = connected,
            metered = manager.isActiveNetworkMetered,
            dataSaverEnabled = dataSaverRestrictsApp,
            downstreamKbps = capabilities?.linkDownstreamBandwidthKbps?.takeIf { it > 0 },
        )
    }
}
