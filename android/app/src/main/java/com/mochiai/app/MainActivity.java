package com.mochiai.app;

import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.view.Window;

import androidx.activity.EdgeToEdge;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final int COLOR_SPLASH_BG = Color.parseColor("#FFEAF1");
    private static final int COLOR_LIGHT_BAR = Color.parseColor("#FFFFFF");
    private static final int COLOR_DARK_BAR = Color.parseColor("#472535");

    private View rootContainer;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        EdgeToEdge.enable(this);
        registerPlugin(SecureStoragePlugin.class);
        registerPlugin(SystemUiPlugin.class);
        super.onCreate(savedInstanceState);

        rootContainer = findViewById(android.R.id.content);
        if (rootContainer != null) {
            // Paint behind status/nav/cutout areas with Mochi's theme color.
            // Start with splash pink on cold launches to avoid any white flash.
            boolean isColdLaunch = (savedInstanceState == null);
            applySystemBarTheme(false, isColdLaunch);

            ViewCompat.setOnApplyWindowInsetsListener(rootContainer, (view, windowInsets) -> {
                Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars()
                        | WindowInsetsCompat.Type.displayCutout()
                );
                Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());

                // Use the larger of navigation bar and soft keyboard height at the bottom
                // so the composer never overlaps either and never gets double-padded.
                int bottom = Math.max(bars.bottom, ime.bottom);
                view.setPadding(bars.left, bars.top, bars.right, bottom);

                // Consume handled insets so the WebView does not apply duplicate safe-area padding.
                return WindowInsetsCompat.CONSUMED;
            });

            ViewCompat.requestApplyInsets(rootContainer);
        }
    }

    public void applySystemBarTheme(boolean dark, boolean splash) {
        Window window = getWindow();
        int barColor;
        boolean lightIcons;

        if (splash) {
            barColor = COLOR_SPLASH_BG;
            lightIcons = false;
        } else if (dark) {
            barColor = COLOR_DARK_BAR;
            lightIcons = true;
        } else {
            barColor = COLOR_LIGHT_BAR;
            lightIcons = false;
        }

        if (rootContainer != null) {
            rootContainer.setBackgroundColor(barColor);
        }
        window.getDecorView().setBackgroundColor(barColor);

        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
        if (controller != null) {
            // True = dark icons on light background; false = light icons on dark background.
            controller.setAppearanceLightStatusBars(!lightIcons);
            controller.setAppearanceLightNavigationBars(!lightIcons);
        }
    }
}
