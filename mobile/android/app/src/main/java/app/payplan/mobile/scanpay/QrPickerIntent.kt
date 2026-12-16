package app.payplan.mobile.scanpay

import android.content.Context
import android.content.Intent
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia

/** Builds an image-picker intent that requires no storage or media permission. */
internal object QrPickerIntent {
    fun create(context: Context): Intent {
        // AndroidX checks extension versions and falls back to the document picker.
        val intent = PickVisualMedia().createIntent(context, PickVisualMediaRequest(PickVisualMedia.ImageOnly))
        if (intent.action != Intent.ACTION_OPEN_DOCUMENT && context.packageManager.resolveActivity(intent, 0) != null) {
            return intent
        }
        return Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "image/*"
        }
    }
}
