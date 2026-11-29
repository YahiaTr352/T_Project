package com.alsorayia.biometrics

import android.hardware.biometrics.BiometricManager
import android.os.Build
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class BiometricDeviceModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AlsorayiaBiometricDevice")

    AsyncFunction("getStrongBiometricInfoAsync") {
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return@AsyncFunction null
      val manager = context.getSystemService(BiometricManager::class.java)
        ?: return@AsyncFunction null
      val strength = BiometricManager.Authenticators.BIOMETRIC_STRONG
      val status = when (manager.canAuthenticate(strength)) {
        BiometricManager.BIOMETRIC_SUCCESS -> "ready"
        BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED -> "setup"
        BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE -> "unsupported"
        else -> "unavailable"
      }
      val labels = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) manager.getStrings(strength) else null
      mapOf(
        "status" to status,
        "buttonLabel" to if (status == "ready") labels?.buttonLabel?.toString() else null,
        "settingLabel" to labels?.settingName?.toString()
      )
    }
  }
}
