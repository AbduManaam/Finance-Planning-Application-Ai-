package app.payplan.app

import android.os.Bundle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AppCompatActivity
import app.payplan.app.ui.PayPlanApp
import app.payplan.core.ui.theme.PayPlanTheme
import dagger.hilt.android.AndroidEntryPoint

/**
 * The only activity. AppCompat applies the per-app language on Android 8–12
 * (FR-4); Android 13+ does it natively.
 */
@AndroidEntryPoint
class MainActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            PayPlanTheme {
                PayPlanApp()
            }
        }
    }
}
