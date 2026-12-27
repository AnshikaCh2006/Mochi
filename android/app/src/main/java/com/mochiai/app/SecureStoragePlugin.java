package com.mochiai.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Stores the user's Gemini API key encrypted with an AES-256-GCM key held in
 * the Android Keystore. The plaintext key is never logged or persisted.
 */
@CapacitorPlugin(name = "MochiSecureStorage")
public class SecureStoragePlugin extends Plugin {
    private static final String ANDROID_KEYSTORE = "AndroidKeyStore";
    private static final String KEY_ALIAS = "mochi_gemini_api_key_aes";
    private static final String PREFS_NAME = "mochi_secure_store";
    private static final String PREF_KEY_API = "gemini_api_key_enc";
    private static final String TRANSFORMATION = "AES/GCM/NoPadding";
    private static final int GCM_TAG_BITS = 128;

    private SecretKey getOrCreateSecretKey() throws Exception {
        KeyStore keyStore = KeyStore.getInstance(ANDROID_KEYSTORE);
        keyStore.load(null);

        KeyStore.Entry entry = keyStore.getEntry(KEY_ALIAS, null);
        if (entry instanceof KeyStore.SecretKeyEntry) {
            return ((KeyStore.SecretKeyEntry) entry).getSecretKey();
        }

        KeyGenerator keyGenerator = KeyGenerator.getInstance(
            KeyProperties.KEY_ALGORITHM_AES,
            ANDROID_KEYSTORE
        );
        KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build();

        keyGenerator.init(spec);
        return keyGenerator.generateKey();
    }

    private SharedPreferences getPrefs() {
        return getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    @PluginMethod
    public void setApiKey(PluginCall call) {
        String apiKey = call.getString("key", "");
        if (apiKey == null) {
            apiKey = "";
        }
        apiKey = apiKey.trim();

        if (apiKey.isEmpty()) {
            getPrefs().edit().remove(PREF_KEY_API).apply();
            call.resolve();
            return;
        }

        try {
            SecretKey secretKey = getOrCreateSecretKey();
            Cipher cipher = Cipher.getInstance(TRANSFORMATION);
            cipher.init(Cipher.ENCRYPT_MODE, secretKey);

            byte[] iv = cipher.getIV();
            byte[] encrypted = cipher.doFinal(apiKey.getBytes(StandardCharsets.UTF_8));

            String encoded = Base64.encodeToString(iv, Base64.NO_WRAP)
                + ":"
                + Base64.encodeToString(encrypted, Base64.NO_WRAP);

            boolean saved = getPrefs().edit().putString(PREF_KEY_API, encoded).commit();
            if (!saved) {
                call.reject("Could not persist encrypted API key.");
                return;
            }
            call.resolve();
        } catch (Exception e) {
            call.reject("Failed to encrypt API key with Android Keystore.");
        }
    }

    @PluginMethod
    public void getApiKey(PluginCall call) {
        JSObject result = new JSObject();
        String encoded = getPrefs().getString(PREF_KEY_API, null);
        if (encoded == null || encoded.isEmpty()) {
            result.put("key", JSObject.NULL);
            call.resolve(result);
            return;
        }

        try {
            String[] parts = encoded.split(":", 2);
            if (parts.length != 2) {
                result.put("key", JSObject.NULL);
                call.resolve(result);
                return;
            }

            byte[] iv = Base64.decode(parts[0], Base64.NO_WRAP);
            byte[] encrypted = Base64.decode(parts[1], Base64.NO_WRAP);

            KeyStore keyStore = KeyStore.getInstance(ANDROID_KEYSTORE);
            keyStore.load(null);
            KeyStore.Entry entry = keyStore.getEntry(KEY_ALIAS, null);
            if (!(entry instanceof KeyStore.SecretKeyEntry)) {
                result.put("key", JSObject.NULL);
                call.resolve(result);
                return;
            }

            SecretKey secretKey = ((KeyStore.SecretKeyEntry) entry).getSecretKey();
            Cipher cipher = Cipher.getInstance(TRANSFORMATION);
            cipher.init(Cipher.DECRYPT_MODE, secretKey, new GCMParameterSpec(GCM_TAG_BITS, iv));

            byte[] decrypted = cipher.doFinal(encrypted);
            result.put("key", new String(decrypted, StandardCharsets.UTF_8));
            call.resolve(result);
        } catch (Exception e) {
            // Key invalidated or backup restored onto another device: fail closed without crashing.
            result.put("key", JSObject.NULL);
            call.resolve(result);
        }
    }

    @PluginMethod
    public void removeApiKey(PluginCall call) {
        getPrefs().edit().remove(PREF_KEY_API).apply();
        call.resolve();
    }
}
