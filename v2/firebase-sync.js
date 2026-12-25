/**
 * Omnium Range 2.1 — Strictly Lazy-Loaded Firebase Auth & Firestore Cloud Sync
 * DSGVO-friendly: ZERO connections to Google / gstatic.com until the user actively
 * signs in or has an active cloud session on this device.
 */
const OPTIN_KEY = 'omnium_range_v2_cloud_optin';
const FB_BASE = 'https://www.gstatic.com/firebasejs/11.6.0';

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

let sdk = null;
let initPromise = null;
let currentUser = null;
let saveTimer = null;

function emit(name, detail) {
  window.dispatchEvent(new CustomEvent(name, { detail }));
}

function setOptIn(val) {
  try {
    if (val) localStorage.setItem(OPTIN_KEY, '1');
    else localStorage.removeItem(OPTIN_KEY);
  } catch {}
}

function hasOptIn() {
  try {
    return localStorage.getItem(OPTIN_KEY) === '1';
  } catch {
    return false;
  }
}

async function ensureInitialized() {
  if (sdk) return sdk;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      const [appMod, authMod, fsMod] = await Promise.all([
        import(`${FB_BASE}/firebase-app.js`),
        import(`${FB_BASE}/firebase-auth.js`),
        import(`${FB_BASE}/firebase-firestore.js`),
      ]);

      const app = appMod.initializeApp(firebaseConfig);
      const auth = authMod.getAuth(app);
      const db = fsMod.getFirestore(app);

      sdk = { app, auth, db, authMod, fsMod };

      authMod.onAuthStateChanged(auth, (user) => {
        currentUser = user
          ? {
              uid: user.uid,
              email: user.email || '',
              displayName: user.displayName || '',
            }
          : null;
        if (currentUser) setOptIn(true);
        emit('omnium:cloud-auth', { user: currentUser });
      });

      return sdk;
    } catch (err) {
      initPromise = null;
      throw new Error(translateError(err));
    }
  })();

  return initPromise;
}

const cloudApi = {
  isReady: () => true,
  isLoaded: () => Boolean(sdk),
  getUser: () => currentUser,

  async signInEmail(email, password) {
    const s = await ensureInitialized();
    try {
      const cred = await s.authMod.signInWithEmailAndPassword(s.auth, email.trim(), password);
      setOptIn(true);
      return cred.user;
    } catch (err) {
      throw new Error(translateError(err));
    }
  },

  async signUpEmail(email, password, displayName = '') {
    const s = await ensureInitialized();
    try {
      const cred = await s.authMod.createUserWithEmailAndPassword(s.auth, email.trim(), password);
      setOptIn(true);
      if (displayName && displayName.trim()) {
        await s.authMod.updateProfile(cred.user, { displayName: displayName.trim().slice(0, 32) }).catch(() => {});
      }
      return cred.user;
    } catch (err) {
      throw new Error(translateError(err));
    }
  },

  async signInGoogle() {
    const s = await ensureInitialized();
    try {
      const provider = new s.authMod.GoogleAuthProvider();
      const cred = await s.authMod.signInWithPopup(s.auth, provider);
      setOptIn(true);
      return cred.user;
    } catch (err) {
      throw new Error(translateError(err));
    }
  },

  async resetPassword(email) {
    if (!email || !email.trim()) throw new Error('Bitte zuerst deine E-Mail-Adresse eingeben.');
    const s = await ensureInitialized();
    try {
      await s.authMod.sendPasswordResetEmail(s.auth, email.trim());
    } catch (err) {
      throw new Error(translateError(err));
    }
  },

  async signOut() {
    clearTimeout(saveTimer);
    setOptIn(false);
    if (!sdk) {
      currentUser = null;
      emit('omnium:cloud-auth', { user: null });
      return;
    }
    await sdk.authMod.signOut(sdk.auth);
  },

  async loadUserData() {
    if (!currentUser) return null;
    const s = await ensureInitialized();
    try {
      const ref = s.fsMod.doc(s.db, 'users', currentUser.uid);
      const snap = await s.fsMod.getDoc(ref);
      return snap.exists() ? snap.data() : null;
    } catch (err) {
      throw new Error(translateError(err));
    }
  },

  async saveUserDataNow(payload) {
    if (!currentUser) return false;
    try {
      const s = await ensureInitialized();
      const ref = s.fsMod.doc(s.db, 'users', currentUser.uid);
      await s.fsMod.setDoc(
        ref,
        {
          ...payload,
          updatedAtMs: Date.now(),
          updatedAt: s.fsMod.serverTimestamp(),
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
    if (!currentUser) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (!currentUser) return;
      const payload = typeof payloadProvider === 'function' ? payloadProvider() : payloadProvider;
      cloudApi.saveUserDataNow(payload);
    }, delayMs);
  },
};

window.OmniumCloud = cloudApi;
emit('omnium:cloud-ready', { ready: true, user: currentUser });

// Only auto-connect Firebase on page load if this user previously opted into Cloud Sync
if (hasOptIn()) {
  ensureInitialized().catch(() => {});
}
