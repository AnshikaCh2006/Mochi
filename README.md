# Mochi AI — Android source

This package contains the current Mochi AI website embedded as local Android app assets, not a link to the hosted website. It uses Capacitor 7 with the package ID `com.mochiai.app`. No Supabase, paid server, public website, or bundled API key is required.

## Build a personal APK on Windows

Use Node.js 20 or newer (npm 10/11 recommended for this assets tool) and Android Studio Ladybug 2024.2.1 or newer, with Android SDK Platform 35 installed. Android Studio's bundled JDK 21 is suitable. The first build requires internet to download npm and Gradle dependencies.

1. Extract this ZIP to a short local path, such as `E:\Mochi-Android`.
2. Open PowerShell or the terminal in that extracted folder (where package.json is).
3. Run:
   ```powershell
   npm install
   npm run android:setup
   npm run android:open
   ```
   The setup builds the native JS bridge, creates the Android project, syncs the plugins and generates mascot launcher assets. If the Android platform already exists, setup syncs it rather than creating it again.
4. In Android Studio, wait for Gradle sync to finish. If prompted, install Android SDK 35 and set Gradle JDK to embedded JDK 21.
5. From **Build**, choose **Generate App Bundles or APKs > Generate APKs** (wording may vary by Android Studio version). The debug APK will normally be at `android/app/build/outputs/apk/debug/app-debug.apk`.
6. Transfer the APK to your Android phone and tap it to install. Android may ask you to allow installation from the app used to open your own APK. A debug APK is intended for personal testing.
7. Launch Mochi. In Settings, enter your own Gemini API key and connect to a model. The key is kept in memory only and must be re-entered after closing/restarting the app. Gemini quotas and possible charges depend on your Google project; use a free-tier eligible model if available.

For updates after editing the bundled website, run `npm run android:sync` before building another APK. For release builds, create your own signing key in Android Studio using Generate Signed App Bundle or APK; keep it private.

## Important differences from the hosted site

- Chats, memory, templates, bookmarks and attachments remain device-local. Website history does not automatically transfer into the APK. Create a Mochi backup on the website and restore the JSON in the app.
- The APK includes the pink/white mascot UI, dark mode, chat archive, attachments, streaming, backup/restore and prompt library.
- The Android system share chooser is used for transcript, attachment and backup exports. Choose an installed file-saving app or destination. Cache copies are temporary; the app does not send files anywhere automatically.
- External links open in a system browser tab.
- Android WebView speech synthesis and dictation support varies; use your keyboard's voice typing if the microphone isn't supported. No native voice plugin has been included.
- The source was adapted and checked for syntax and package structure, but the Android SDK and Gradle were not available in the preparation environment; native compilation and physical-device testing are still required.

References:
https://capacitorjs.com/docs/v7
https://capacitorjs.com/docs/android
