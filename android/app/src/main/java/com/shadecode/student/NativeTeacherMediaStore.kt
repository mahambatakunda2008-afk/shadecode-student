package com.shadecode.student

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import java.io.File
import java.security.MessageDigest

/**
 * Private, account-scoped cache for explicitly requested teacher images.
 * No public URL or shared filesystem path is created.
 */
internal object NativeTeacherMediaStore {
    const val MAX_IMAGE_BYTES = 2L * 1024L * 1024L
    private const val MAX_DIMENSION = 10_000
    private const val MAX_PIXELS = 80_000_000L

    fun cachedFile(context: Context, userId: String, storagePath: String): File? {
        if (userId.isBlank() || !isSafeNativeTeacherMediaObjectPath(storagePath)) return null
        val file = cacheFile(context, userId, storagePath)
        if (!file.isFile || file.length() !in 1L..MAX_IMAGE_BYTES) return null
        return file.takeIf(::isSupportedImage)
    }

    fun download(
        context: Context,
        session: NativeSession,
        api: NativeApi,
        storagePath: String,
        explicitlyApprovedMetered: Boolean,
    ): File {
        require(isSafeNativeTeacherMediaObjectPath(storagePath)) { "Invalid teacher media path." }
        val network = NativeConnectionMonitor.current(context)
        require(network.connected) { "Connect to the internet to download this image." }
        require(!network.dataSaverEnabled) { "Data Saver is enabled. Optional media downloads are paused." }
        require(!network.metered || explicitlyApprovedMetered) { "Mobile-data approval is required for this image." }

        val before = NativeDataUsageTracker.sample(context)
        require(NativeDataBudgetPolicy.mayStartOptionalLargeTransfer(before, explicitlyApproved = true)) {
            when {
                !before.supported -> "Android data-use counters are unavailable, so optional media downloads are paused."
                before.budgetReached -> "Your daily data budget has been reached."
                else -> "This optional image download is not permitted by the current data budget."
            }
        }
        val allowance = minOf(MAX_IMAGE_BYTES, before.remainingBytes)
        require(allowance > 0L) { "No daily data allowance remains for this image." }
        val target = cacheFile(context, session.userId, storagePath)
        target.parentFile?.mkdirs()
        val temporary = File(target.parentFile, target.name + ".part")
        try {
            val bytes = api.downloadTeacherMedia(session, storagePath, allowance)
            require(bytes.size.toLong() <= allowance) { "The image exceeded the remaining data allowance." }
            temporary.writeBytes(bytes)
            require(isSupportedImage(temporary)) { "The downloaded file is not a supported, valid image." }
            if (!temporary.renameTo(target)) {
                temporary.copyTo(target, overwrite = true)
                temporary.delete()
            }
            return target
        } catch (error: Exception) {
            temporary.delete()
            throw error
        } finally {
            // Count failed transfers too. A server error or interrupted response can
            // still consume metered bytes even when no image reaches the cache.
            NativeDataUsageTracker.sample(context)
        }
    }

        return target
    }

    fun loadBitmap(file: File): Bitmap? {
        if (!file.isFile || file.length() !in 1L..MAX_IMAGE_BYTES || !isSupportedImage(file)) return null
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.absolutePath, bounds)
        var sample = 1
        while (bounds.outWidth / sample > 1600 || bounds.outHeight / sample > 1600 ||
            (bounds.outWidth.toLong() / sample) * (bounds.outHeight.toLong() / sample) > 6_000_000L) {
            sample *= 2
        }
        return BitmapFactory.decodeFile(
            file.absolutePath,
            BitmapFactory.Options().apply { inSampleSize = sample.coerceAtMost(16) },
        )
    }

    private fun isSupportedImage(file: File): Boolean {
        val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.absolutePath, options)
        return options.outWidth in 1..MAX_DIMENSION &&
            options.outHeight in 1..MAX_DIMENSION &&
            options.outWidth.toLong() * options.outHeight.toLong() <= MAX_PIXELS &&
            options.outMimeType in setOf("image/jpeg", "image/png", "image/webp")
    }

    private fun cacheFile(context: Context, userId: String, storagePath: String): File {
        val accountKey = digest(userId)
        val assetKey = digest(storagePath)
        return File(File(context.filesDir, "teacher-media/$accountKey"), "$assetKey.img")
    }

    private fun digest(value: String): String = MessageDigest.getInstance("SHA-256")
        .digest(value.toByteArray(Charsets.UTF_8))
        .joinToString("") { "%02x".format(it) }
}
