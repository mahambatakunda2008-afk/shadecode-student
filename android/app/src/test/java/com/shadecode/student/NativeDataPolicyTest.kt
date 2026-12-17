package com.shadecode.student

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeDataPolicyTest {
    @Test
    fun essentialSyncCanUseMeteredConnection() {
        assertTrue(NativeDataPolicy.maySyncEssentialChanges(
            NativeConnectionProfile(connected = true, metered = true),
        ))
    }

    @Test
    fun backgroundPrefetchNeverUsesMeteredOrDataSaverConnection() {
        assertFalse(NativeDataPolicy.mayPrefetchLearningContent(
            NativeConnectionProfile(connected = true, metered = true),
        ))
        assertFalse(NativeDataPolicy.mayPrefetchLearningContent(
            NativeConnectionProfile(connected = true, metered = false, dataSaverEnabled = true),
        ))
        assertTrue(NativeDataPolicy.mayPrefetchLearningContent(
            NativeConnectionProfile(connected = true, metered = false),
        ))
    }

    @Test
    fun largeMeteredDownloadRequiresExplicitPermission() {
        assertFalse(NativeDataPolicy.mayDownloadLargeContent(
            NativeConnectionProfile(connected = true, metered = true),
        ))
        assertTrue(NativeDataPolicy.mayDownloadLargeContent(
            NativeConnectionProfile(connected = true, metered = true, userAllowsMeteredBulkDownloads = true),
        ))
    }

    @Test
    fun mediaModeIsConservativeAndNeverAutostartsVideo() {
        assertEquals(NativeMediaMode.OFFLINE_TEXT, NativeDataPolicy.preferredMediaMode(
            NativeConnectionProfile(connected = false, metered = false),
        ))
        assertEquals(NativeMediaMode.TEXT_AND_VECTOR, NativeDataPolicy.preferredMediaMode(
            NativeConnectionProfile(connected = true, metered = true, downstreamKbps = 5000),
        ))
        assertEquals(NativeMediaMode.TEXT_AND_AUDIO, NativeDataPolicy.preferredMediaMode(
            NativeConnectionProfile(connected = true, metered = false, downstreamKbps = 256),
        ))
        assertEquals(NativeMediaMode.VIDEO_ON_EXPLICIT_REQUEST, NativeDataPolicy.preferredMediaMode(
            NativeConnectionProfile(connected = true, metered = false, downstreamKbps = 5000),
        ))
    }
}
