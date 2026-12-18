package com.shadecode.student.desktop.platform

import com.sun.jna.platform.win32.Shell32
import com.sun.jna.WString

/**
 * Assigns Shadecode's stable Windows process identity before Compose creates
 * the application window. Toast delivery still requires the matching Start
 * Menu shortcut property; this class deliberately does not claim to register it.
 */
object WindowsAppIdentity {
    const val APP_USER_MODEL_ID = "com.shadecode.student.desktop"

    fun applyToCurrentProcess(): Boolean {
        if (!System.getProperty("os.name").startsWith("Windows", ignoreCase = true)) {
            return false
        }
        val result = Shell32.INSTANCE.SetCurrentProcessExplicitAppUserModelID(WString(APP_USER_MODEL_ID))
        check(result.toInt() == 0) {
            "Windows rejected Shadecode's AppUserModelID (HRESULT 0x${result.toInt().toUInt().toString(16)})."
        }
        return true
    }
}
