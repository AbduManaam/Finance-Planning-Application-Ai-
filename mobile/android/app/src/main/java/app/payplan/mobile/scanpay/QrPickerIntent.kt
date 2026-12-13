package app.payplan.mobile.scanpay

import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.ext.SdkExtensions
import android.provider.MediaStore

/** Builds an image-picker intent that requires no storage or media permission. */
internal object QrPickerIntent {
    fun create(context: Context): Intent {
        if (isPhotoPickerAvailable()) {
            val photoPicker =
                Intent(MediaStore.ACTION_PICK_IMAGES).apply {
                    type = "image/*"
                }
            if (context.packageManager.resolveActivity(photoPicker, 0) != null) {
                return photoPicker
            }
        }
        return Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "image/*"
        }
    }

    private fun isPhotoPickerAvailable(): Boolean =
        when {
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU -> true
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.R ->
                SdkExtensions.getExtensionVersion(Build.VERSION_CODES.R) >= 2
            else -> false
        }
}
