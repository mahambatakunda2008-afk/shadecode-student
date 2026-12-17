package com.shadecode.student

import android.graphics.Bitmap
import android.graphics.Matrix
import android.media.ExifInterface

internal data class NativeExifTransform(
    val rotationDegrees: Int,
    val flipHorizontal: Boolean,
)

internal fun nativeExifTransform(orientation: Int): NativeExifTransform = when (orientation) {
    ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> NativeExifTransform(0, true)
    ExifInterface.ORIENTATION_ROTATE_180 -> NativeExifTransform(180, false)
    ExifInterface.ORIENTATION_FLIP_VERTICAL -> NativeExifTransform(180, true)
    ExifInterface.ORIENTATION_TRANSPOSE -> NativeExifTransform(90, true)
    ExifInterface.ORIENTATION_ROTATE_90 -> NativeExifTransform(90, false)
    ExifInterface.ORIENTATION_TRANSVERSE -> NativeExifTransform(270, true)
    ExifInterface.ORIENTATION_ROTATE_270 -> NativeExifTransform(270, false)
    else -> NativeExifTransform(0, false)
}

internal fun orientNativeBitmap(bitmap: Bitmap, orientation: Int): Bitmap {
    val transform = nativeExifTransform(orientation)
    if (transform.rotationDegrees == 0 && !transform.flipHorizontal) return bitmap
    val matrix = Matrix().apply {
        postRotate(transform.rotationDegrees.toFloat())
        if (transform.flipHorizontal) postScale(-1f, 1f)
    }
    return Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true)
}
