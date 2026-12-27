import { Capacitor, registerPlugin } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { Clipboard } from '@capacitor/clipboard';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

const native = Capacitor.isNativePlatform();
const isAndroid = native && Capacitor.getPlatform() === 'android';

const MochiSecureStorage = registerPlugin('MochiSecureStorage');
const MochiSystemUi = registerPlugin('MochiSystemUi');

if (isAndroid) {
  document.documentElement.classList.add('native-android');
  if (document.body) {
    document.body.classList.add('native-android');
  } else {
    document.addEventListener('DOMContentLoaded', () => {
      document.body.classList.add('native-android');
    }, { once: true });
  }
}

const safeName = name => String(name || 'mochi-export').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 150) || 'mochi-export';
function asBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read export.'));
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.readAsDataURL(blob);
  });
}

async function saveFile(blob, name) {
  if (!native) {
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return;
  }
  // The cache copy is app-private. The system chooser only appears on the user's action.
  const path = 'mochi-exports/' + crypto.randomUUID() + '/' + safeName(name);
  const file = await Filesystem.writeFile({
    path, directory: Directory.Cache, recursive: true, data: await asBase64(blob)
  });
  await Share.share({ title: safeName(name), files: [file.uri], dialogTitle: 'Save or share your Mochi file' });
}
async function copyText(text) {
  if (native) return Clipboard.write({ string: String(text) });
  return navigator.clipboard.writeText(String(text));
}

// Secure API key storage backed by Android Keystore AES-256-GCM on native Android.
// Never falls back to unencrypted localStorage.
let memoryOnlyKey = null;
async function saveApiKey(apiKey) {
  const clean = String(apiKey || '').trim();
  if (!clean) {
    await removeApiKey();
    return;
  }
  if (isAndroid) {
    await MochiSecureStorage.setApiKey({ key: clean });
    return;
  }
  memoryOnlyKey = clean;
}
async function getApiKey() {
  if (isAndroid) {
    const res = await MochiSecureStorage.getApiKey();
    return typeof res?.key === 'string' && res.key.trim() ? res.key.trim() : null;
  }
  return memoryOnlyKey;
}
async function removeApiKey() {
  memoryOnlyKey = null;
  if (isAndroid) {
    await MochiSecureStorage.removeApiKey();
  }
}

async function setSystemBars(options = {}) {
  if (!isAndroid) return;
  try {
    await MochiSystemUi.setSystemBars({
      dark: !!options.dark,
      splash: !!options.splash
    });
  } catch { /* Ignore on unsupported environments. */ }
}

window.MochiNative = {
  native,
  isAndroid,
  saveFile,
  copyText,
  saveApiKey,
  getApiKey,
  removeApiKey,
  setSystemBars
};

if (native) {
  document.addEventListener('click', event => {
    const a = event.target.closest?.('a[href]');
    if (!a) return;
    const url = new URL(a.href, location.href);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return;
    if (url.origin === location.origin) return;
    event.preventDefault();
    Browser.open({ url: url.href }).catch(() => {
      alert('Could not open the external link. Copy the address into your browser.');
    });
  });
  // Remove old temporary export copies, not conversation or attachment data.
  (async () => {
    try {
      const entries = await Filesystem.readdir({ path: 'mochi-exports', directory: Directory.Cache });
      for (const entry of entries.files) {
        if (entry.type !== 'directory' || !/^[a-f0-9-]{36}$/i.test(entry.name)) continue;
        if (entry.mtime && Date.now() - entry.mtime > 24 * 60 * 60 * 1000) {
          await Filesystem.rmdir({ path: 'mochi-exports/' + entry.name, directory: Directory.Cache, recursive: true });
        }
      }
    } catch { /* First run has no export cache. */ }
  })();
}
