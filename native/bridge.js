import { Capacitor, registerPlugin } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { Clipboard } from '@capacitor/clipboard';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  onAuthStateChanged as webOnAuthStateChanged,
  signInWithEmailAndPassword as webSignInWithEmailAndPassword,
  createUserWithEmailAndPassword as webCreateUserWithEmailAndPassword,
  updateProfile as webUpdateProfile,
  sendEmailVerification as webSendEmailVerification,
  sendPasswordResetEmail as webSendPasswordResetEmail,
  signInWithPopup as webSignInWithPopup,
  GoogleAuthProvider as WebGoogleAuthProvider,
  signOut as webSignOut,
  reload as webReload
} from 'firebase/auth';

const firebaseConfig = {
  apiKey: 'AIzaSyAVxudsl1xgAVHLGGQNVdzDUJrgsFFdCuY',
  authDomain: 'mochi-2f764.firebaseapp.com',
  projectId: 'mochi-2f764',
  storageBucket: 'mochi-2f764.firebasestorage.app',
  messagingSenderId: '378152041900',
  appId: '1:378152041900:web:2b3bd83b2d5bef5edf0e09'
};

const native = Capacitor.isNativePlatform();
const isAndroid = native && Capacitor.getPlatform() === 'android';

// Web fallback uses Firebase JS SDK directly; Android uses native Firebase SDK via Capacitor.
const webApp = !isAndroid ? initializeApp(firebaseConfig) : null;
const webAuth = !isAndroid ? getAuth(webApp) : null;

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

function normalizeUser(user) {
  if (!user || !user.uid) return null;
  const providerData = Array.isArray(user.providerData) ? user.providerData : [];
  const providerId = user.providerId || providerData[0]?.providerId || '';
  const isGoogle = providerId === 'google.com' || providerData.some(p => p?.providerId === 'google.com');
  return {
    uid: String(user.uid),
    email: typeof user.email === 'string' ? user.email : '',
    displayName: typeof user.displayName === 'string' ? user.displayName : '',
    photoUrl: typeof user.photoUrl === 'string' ? user.photoUrl : (typeof user.photoURL === 'string' ? user.photoURL : ''),
    emailVerified: user.emailVerified === true || isGoogle,
    provider: isGoogle ? 'google.com' : 'password'
  };
}

const MochiAuth = {
  isNative: isAndroid,
  async getCurrentUser() {
    if (isAndroid) {
      const res = await FirebaseAuthentication.getCurrentUser();
      return normalizeUser(res?.user);
    }
    return normalizeUser(webAuth.currentUser);
  },
  async getIdToken(forceRefresh = false) {
    if (isAndroid) {
      const res = await FirebaseAuthentication.getIdToken({ forceRefresh: !!forceRefresh });
      return typeof res?.token === 'string' && res.token ? res.token : null;
    }
    if (!webAuth.currentUser) return null;
    return webAuth.currentUser.getIdToken(!!forceRefresh);
  },
  async signInWithEmail(email, password) {
    if (isAndroid) {
      const res = await FirebaseAuthentication.signInWithEmailAndPassword({
        email: String(email || '').trim(),
        password: String(password || '')
      });
      return normalizeUser(res?.user);
    }
    const res = await webSignInWithEmailAndPassword(webAuth, String(email || '').trim(), String(password || ''));
    return normalizeUser(res.user);
  },
  async signUpWithEmail(name, email, password) {
    const cleanName = String(name || '').trim().slice(0, 60);
    const cleanEmail = String(email || '').trim();
    const cleanPassword = String(password || '');
    if (isAndroid) {
      const res = await FirebaseAuthentication.createUserWithEmailAndPassword({
        email: cleanEmail,
        password: cleanPassword
      });
      if (cleanName) {
        await FirebaseAuthentication.updateProfile({ displayName: cleanName }).catch(() => {});
      }
      await FirebaseAuthentication.sendEmailVerification().catch(() => {});
      const refreshed = await FirebaseAuthentication.getCurrentUser();
      return normalizeUser(refreshed?.user || res?.user);
    }
    const res = await webCreateUserWithEmailAndPassword(webAuth, cleanEmail, cleanPassword);
    if (cleanName) {
      await webUpdateProfile(res.user, { displayName: cleanName }).catch(() => {});
    }
    await webSendEmailVerification(res.user).catch(() => {});
    return normalizeUser(res.user);
  },
  async signInWithGoogle() {
    if (isAndroid) {
      // Native Google Sign-In via Credential Manager / Play Services (no WebView popup).
      const res = await FirebaseAuthentication.signInWithGoogle({
        useCredentialManager: true
      });
      return normalizeUser(res?.user);
    }
    const provider = new WebGoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const res = await webSignInWithPopup(webAuth, provider);
    return normalizeUser(res.user);
  },
  async sendEmailVerification() {
    if (isAndroid) {
      await FirebaseAuthentication.sendEmailVerification();
      return;
    }
    if (!webAuth.currentUser) throw new Error('No signed-in user.');
    await webSendEmailVerification(webAuth.currentUser);
  },
  async sendPasswordResetEmail(email) {
    const cleanEmail = String(email || '').trim();
    if (isAndroid) {
      await FirebaseAuthentication.sendPasswordResetEmail({ email: cleanEmail });
      return;
    }
    await webSendPasswordResetEmail(webAuth, cleanEmail);
  },
  async reloadUser() {
    if (isAndroid) {
      await FirebaseAuthentication.reload();
      const res = await FirebaseAuthentication.getCurrentUser();
      return normalizeUser(res?.user);
    }
    if (!webAuth.currentUser) return null;
    await webReload(webAuth.currentUser);
    return normalizeUser(webAuth.currentUser);
  },
  async signOut() {
    if (isAndroid) {
      await FirebaseAuthentication.signOut();
      return;
    }
    await webSignOut(webAuth);
  },
  onAuthStateChange(callback) {
    if (isAndroid) {
      let handle = null;
      FirebaseAuthentication.addListener('authStateChange', event => {
        callback(normalizeUser(event?.user));
      }).then(h => { handle = h; }).catch(() => {});
      FirebaseAuthentication.getCurrentUser()
        .then(res => callback(normalizeUser(res?.user)))
        .catch(() => callback(null));
      return () => { handle?.remove?.(); };
    }
    return webOnAuthStateChanged(webAuth, user => {
      callback(normalizeUser(user));
    });
  }
};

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

async function setSystemBars(options = {}) {
  if (!isAndroid) return;
  try {
    await MochiSystemUi.setSystemBars({
      dark: !!options.dark,
      splash: !!options.splash
    });
  } catch { /* Ignore on unsupported environments. */ }
}

// Keep legacy secure storage helpers exported for compatibility if needed.
async function saveApiKey(v) { return isAndroid ? MochiSecureStorage.setApiKey({ key: String(v || '') }) : undefined; }
async function getApiKey() { if (!isAndroid) return null; const r = await MochiSecureStorage.getApiKey(); return r?.key || null; }
async function removeApiKey() { return isAndroid ? MochiSecureStorage.removeApiKey() : undefined; }

window.MochiAuth = MochiAuth;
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
