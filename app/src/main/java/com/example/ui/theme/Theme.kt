package com.example.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val PascaDarkColorScheme = darkColorScheme(
    primary = PascaAmber,
    onPrimary = PascaNavyDeep,
    primaryContainer = PascaNavySurface,
    onPrimaryContainer = PascaAmberLight,
    secondary = PascaAmberLight,
    onSecondary = PascaNavyDeep,
    secondaryContainer = PascaSlate,
    onSecondaryContainer = PascaCream,
    tertiary = PascaCoral,
    onTertiary = Color.White,
    background = PascaNavyDeep,
    onBackground = PascaCream,
    surface = PascaNavy,
    onSurface = PascaCream,
    surfaceVariant = PascaNavySurface,
    onSurfaceVariant = Color(0xFFCBD5E1),
)

@Composable
fun MyApplicationTheme(
    content: @Composable () -> Unit,
) {
    MaterialTheme(
        colorScheme = PascaDarkColorScheme,
        typography = Typography,
        content = content,
    )
}
