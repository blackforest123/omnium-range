/**
 * Omnium Range 2.1 — Optional Firebase Auth & Firestore Cloud Sync
 * Runs 100% on Firebase Spark Plan (free, EU Firestore, 1 doc per user).
 * App remains fully functional offline / without login.
 */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js';
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithPopup,
  GoogleAuthProvider,
  updateProfile,
  signOut as fbSignOut,
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js';
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyCnzgRLpm0lh6ocAGB3R0uoeWA0Gc_CgG0',
  authDomain: 'omnium-range.firebaseapp.com',
  projectId: 'omnium-range',
  storageBucket: 'omnium-range.firebasestorage.app',
  messagingSenderId: '868813404759',
  appId: '1:868813404759:web:f8d33e33ca63df7a330112',
};

function translateError(err) {
  const code = err?.code || '';
  const map = {
    'auth/invalid-credential': 'E-Mail oder Passwort stimmt nicht.',
    'auth/wrong-password': 'Das Passwort stimmt nicht.',
    'auth/user-not-found': 'Kein Konto mit dieser E-Mail gefunden.',
    'auth/email-already-in-use': 'Diese E-Mail-Adresse ist bereits registriert.',
    'auth/invalid-email': 'Bitte eine gültige E-Mail-Adresse eingeben.',
    'auth/weak-password': 'Das Passwort muss mindestens 6 Zeichen lang sein.',
    'auth/too-many-requests': 'Zu viele Versuche — bitte kurz warten.',
    'auth/network-request-failed': 'Keine Internetverbindung — lokal gespeichert.',
    'auth/popup-closed-by-user': 'Anmeldung abgebrochen.',
    'auth/popup-blocked': 'Pop-up blockiert — bitte Pop-ups für diese Seite erlauben.',
    'auth/operation-not-allowed': 'Diese Anmeldeart ist in Firebase noch nicht aktiviert.',
    'auth/unauthorized-domain': 'Domain noch nicht in Firebase autorisiert (Authentication → Einstellungen → Autorisierte Domains).',
    'permission-denied': 'Firestore-Zugriff verweigert — bitte die Sicherheitsregeln in Firebase prüfen.',
    'unavailable': 'Cloud gerade nicht erreichbar — Daten bleiben lokal sicher.',
  };
  return map[code] || err?.message || 'Unbekannter Cloud-Fehler.';
}

let app = null;
let auth = null;
let db = null;
let currentUser = null;
let ready = false;
let initError = null;
let saveTimer = null;

function emit(name, detail) {
  window.dispatchEvent(new CustomEvent(name, { detail }));
}

try {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
  ready = true;

  onAuthStateChanged(auth, (user) => {
    currentUser = user
      ? {
          uid: user.uid,
          email: user.email || '',
          displayName: user.displayName || '',
        }
      : null;
    emit('omnium:cloud-auth', { user: currentUser });
  });
} catch (err) {
  initError = translateError(err);
  ready = false;
}

const cloudApi = {
  isReady: () => ready,
  getInitError: () => initError,
  getUser: () => currentUser,

  async signInEmail(email, password) {
    if (!ready) throw new Error(initError || 'Firebase nicht bereit.');
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      return cred.user;
    } catch (err) {
      throw new Error(translateError(err));
    }
  },

  async signUpEmail(email, password, displayName = '') {
    if (!ready) throw new Error(initError || 'Firebase nicht bereit.');
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      if (displayName && displayName.trim()) {
        await updateProfile(cred.user, { displayName: displayName.trim().slice(0, 32) }).catch(() => {});
      }
      return cred.user;
    } catch (err) {
      throw new Error(translateError(err));
    }
  },

  async signInGoogle() {
    if (!ready) throw new Error(initError || 'Firebase nicht bereit.');
    try {
      const provider = new GoogleAuthProvider();
      const cred = await signInWithPopup(auth, provider);
      return cred.user;
    } catch (err) {
      throw new Error(translateError(err));
    }
  },

  async resetPassword(email) {
    if (!ready) throw new Error(initError || 'Firebase nicht bereit.');
    if (!email || !email.trim()) throw new Error('Bitte zuerst deine E-Mail-Adresse eingeben.');
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err) {
      throw new Error(translateError(err));
    }
  },

  async signOut() {
    if (!ready) return;
    clearTimeout(saveTimer);
    await fbSignOut(auth);
  },

  async loadUserData() {
    if (!ready || !currentUser) return null;
    try {
      const ref = doc(db, 'users', currentUser.uid);
      const snap = await getDoc(ref);
      return snap.exists() ? snap.data() : null;
    } catch (err) {
      throw new Error(translateError(err));
    }
  },

  async saveUserDataNow(payload) {
    if (!ready || !currentUser) return false;
    try {
      const ref = doc(db, 'users', currentUser.uid);
      await setDoc(
        ref,
        {
          ...payload,
          updatedAtMs: Date.now(),
          updatedAt: serverTimestamp(),
          schemaVersion: 21,
        },
        { merge: true }
      );
      emit('omnium:cloud-synced', { time: Date.now() });
      return true;
    } catch (err) {
      emit('omnium:cloud-error', { message: translateError(err) });
      return false;
    }
  },

  scheduleSave(payloadProvider, delayMs = 1400) {
    if (!ready || !currentUser) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (!currentUser) return;
      const payload = typeof payloadProvider === 'function' ? payloadProvider() : payloadProvider;
      cloudApi.saveUserDataNow(payload);
    }, delayMs);
  },
};

window.OmniumCloud = cloudApi;
emit('omnium:cloud-ready', { ready, user: currentUser });
