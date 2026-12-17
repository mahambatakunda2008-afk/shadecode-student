package com.shadecode.student

import android.media.ExifInterface
import org.junit.Assert.assertEquals
import org.junit.Test

class NativeImageOrientationTest {
    @Test
    fun normalAndUnknownOrientationsLeavePixelsUnchanged() {
        assertEquals(NativeExifTransform(0, false), nativeExifTransform(ExifInterface.ORIENTATION_NORMAL))
        assertEquals(NativeExifTransform(0, false), nativeExifTransform(0))
        assertEquals(NativeExifTransform(0, false), nativeExifTransform(99))
    }

    @Test
    fun quarterTurnOrientationsAreMappedCorrectly() {
        assertEquals(NativeExifTransform(90, false), nativeExifTransform(ExifInterface.ORIENTATION_ROTATE_90))
        assertEquals(NativeExifTransform(180, false), nativeExifTransform(ExifInterface.ORIENTATION_ROTATE_180))
        assertEquals(NativeExifTransform(270, false), nativeExifTransform(ExifInterface.ORIENTATION_ROTATE_270))
    }

    @Test
    fun mirroredOrientationsArePreserved() {
        assertEquals(NativeExifTransform(0, true), nativeExifTransform(ExifInterface.ORIENTATION_FLIP_HORIZONTAL))
        assertEquals(NativeExifTransform(180, true), nativeExifTransform(ExifInterface.ORIENTATION_FLIP_VERTICAL))
        assertEquals(NativeExifTransform(90, true), nativeExifTransform(ExifInterface.ORIENTATION_TRANSPOSE))
        assertEquals(NativeExifTransform(270, true), nativeExifTransform(ExifInterface.ORIENTATION_TRANSVERSE))
    }
}
