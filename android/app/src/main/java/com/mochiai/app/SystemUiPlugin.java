package com.mochiai.app;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Syncs Android system bar background and icon appearance with Mochi's theme
 * (light mode, dark mode, or splash screen).
 */
@CapacitorPlugin(name = "MochiSystemUi")
public class SystemUiPlugin extends Plugin {
    @PluginMethod
    public void setSystemBars(PluginCall call) {
        final boolean dark = Boolean.TRUE.equals(call.getBoolean("dark", false));
        final boolean splash = Boolean.TRUE.equals(call.getBoolean("splash", false));

        getActivity().runOnUiThread(() -> {
            if (getActivity() instanceof MainActivity) {
                ((MainActivity) getActivity()).applySystemBarTheme(dark, splash);
            }
            call.resolve();
        });
    }
}
