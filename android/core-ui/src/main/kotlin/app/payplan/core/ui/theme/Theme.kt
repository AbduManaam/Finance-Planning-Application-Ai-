package app.payplan.core.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.TextUnit

/** One text style from design/tokens.json. */
internal data class TypeToken(
    val size: TextUnit,
    val lineHeight: TextUnit,
    val weight: Int,
) {
    fun toTextStyle() = TextStyle(fontSize = size, lineHeight = lineHeight, fontWeight = FontWeight(weight))
}

/** Status colours Material 3 has no slot for (near-limit warning, on-track success). */
@Immutable
data class StatusColors(
    val success: Color,
    val onSuccess: Color,
    val warning: Color,
    val onWarning: Color,
)

internal fun payPlanColorScheme(dark: Boolean): ColorScheme =
    if (dark) {
        with(DarkTokens) {
            darkColorScheme(
                primary = primary,
                onPrimary = onPrimary,
                primaryContainer = primaryContainer,
                onPrimaryContainer = onPrimaryContainer,
                secondary = secondary,
                onSecondary = onSecondary,
                background = background,
                onBackground = onBackground,
                surface = surface,
                onSurface = onSurface,
                surfaceVariant = surfaceVariant,
                onSurfaceVariant = onSurfaceVariant,
                outline = outline,
                error = error,
                onError = onError,
            )
        }
    } else {
        with(LightTokens) {
            lightColorScheme(
                primary = primary,
                onPrimary = onPrimary,
                primaryContainer = primaryContainer,
                onPrimaryContainer = onPrimaryContainer,
                secondary = secondary,
                onSecondary = onSecondary,
                background = background,
                onBackground = onBackground,
                surface = surface,
                onSurface = onSurface,
                surfaceVariant = surfaceVariant,
                onSurfaceVariant = onSurfaceVariant,
                outline = outline,
                error = error,
                onError = onError,
            )
        }
    }

internal fun payPlanStatusColors(dark: Boolean): StatusColors =
    if (dark) {
        with(DarkTokens) { StatusColors(success, onSuccess, warning, onWarning) }
    } else {
        with(LightTokens) { StatusColors(success, onSuccess, warning, onWarning) }
    }

internal val PayPlanTypography =
    with(TypeTokens) {
        Typography(
            displaySmall = displaySmall.toTextStyle(),
            headlineMedium = headlineMedium.toTextStyle(),
            titleLarge = titleLarge.toTextStyle(),
            titleMedium = titleMedium.toTextStyle(),
            bodyLarge = bodyLarge.toTextStyle(),
            bodyMedium = bodyMedium.toTextStyle(),
            labelLarge = labelLarge.toTextStyle(),
            labelMedium = labelMedium.toTextStyle(),
        )
    }

val LocalStatusColors = staticCompositionLocalOf { payPlanStatusColors(dark = false) }

/**
 * PayPlan's Material 3 theme. Every value comes from design tokens, so a
 * redesign changes design/tokens.json, not screens.
 */
@Composable
fun PayPlanTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit,
) {
    CompositionLocalProvider(
        LocalStatusColors provides payPlanStatusColors(darkTheme),
    ) {
        MaterialTheme(
            colorScheme = payPlanColorScheme(darkTheme),
            typography = PayPlanTypography,
            content = content,
        )
    }
}
