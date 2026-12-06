/**
 * Firebase Web SDK v13.4.0 client for Represent Auth & Cloud Firestore.
 * Loads project configuration dynamically from `/api/firebase-config` (backed
 * by `.env` / Vercel Environment Variables) with zero hardcoded credentials in client source.
 */

import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAnalytics } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-analytics.js';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getAuth,
  getRedirectResult,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  query,
  setDoc,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

export let app = null;
export let auth = null;
export let db = null;
export let analytics = null;

let firebaseConfigured = false;
let initPromise = null;
let googleProvider = null;

export function isFirebaseConfigured() {
  return firebaseConfigured;
}

export async function ensureFirebaseReady() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    try {
      const res = await fetch('/api/firebase-config', { cache: 'no-store' });
      if (!res.ok) return false;
      const data = await res.json();
      if (!data?.configured || !data?.config?.apiKey) {
        firebaseConfigured = false;
        return false;
      }

      app = initializeApp(data.config);
      auth = getAuth(app);
      db = getFirestore(app);
      googleProvider = new GoogleAuthProvider();
      googleProvider.setCustomParameters({ prompt: 'select_account' });
      try {
        if (typeof window !== 'undefined' && window.location.protocol.startsWith('http') && data.config.measurementId) {
          analytics = getAnalytics(app);
        }
      } catch (_) {
        analytics = null;
      }
      firebaseConfigured = true;
      return true;
    } catch (err) {
      console.warn('[Represent Auth] Firebase config unavailable:', err?.message || err);
      firebaseConfigured = false;
      return false;
    }
  })();
  return initPromise;
}

export async function getFirebaseIdToken() {
  try {
    await ensureFirebaseReady();
    if (!auth?.currentUser) return '';
    return await auth.currentUser.getIdToken();
  } catch (_) {
    return '';
  }
}

export async function consumeAuthRedirect() {
  const ready = await ensureFirebaseReady();
  if (!ready || !auth) return null;
  try {
    const res = await getRedirectResult(auth);
    return res?.user || null;
  } catch (err) {
    console.warn('[Represent Auth] Redirect result warning:', err?.code || err?.message);
    return null;
  }
}

export function subscribeAuth(callback) {
  let unsub = null;
  let cancelled = false;
  ensureFirebaseReady().then((ready) => {
    if (cancelled) return;
    if (!ready || !auth) {
      callback(null);
      return;
    }
    unsub = onAuthStateChanged(auth, callback);
  });
  return () => {
    cancelled = true;
    if (typeof unsub === 'function') unsub();
  };
}

export async function loginWithGoogle() {
  const ready = await ensureFirebaseReady();
  if (!ready || !auth || !googleProvider) {
    throw new Error('Firebase is not configured on this server. Set FIREBASE_* variables in .env or Vercel.');
  }
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    return cred.user;
  } catch (err) {
    if (err?.code === 'auth/popup-blocked' || err?.code === 'auth/operation-not-supported-in-this-environment') {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw err;
  }
}

export async function loginWithEmail(email, password) {
  const ready = await ensureFirebaseReady();
  if (!ready || !auth) {
    throw new Error('Firebase is not configured on this server.');
  }
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function registerWithEmail(name, email, password) {
  const ready = await ensureFirebaseReady();
  if (!ready || !auth) {
    throw new Error('Firebase is not configured on this server.');
  }
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  if (name && cred.user) {
    await updateProfile(cred.user, { displayName: name.trim() });
  }
  return cred.user;
}

export async function logoutFirebase() {
  if (!auth) return;
  await signOut(auth);
}

function sanitizeUserStateForCloud(state, uid, userMeta = {}) {
  if (!state || typeof state !== 'object') return null;
  const copy = JSON.parse(JSON.stringify(state));
  delete copy.general;
  delete copy.discoverPeople;
  copy.uid = uid;
  if (copy.nutrition) {
    delete copy.nutrition.quickAdds;
  }
  if (copy.workouts && Array.isArray(copy.workouts.templates)) {
    copy.workouts.templates = copy.workouts.templates.filter((t) => !t?.isGeneral);
  }
  if (copy.profile) {
    copy.profile.uid = uid;
    if (!copy.profile.email && userMeta.email) copy.profile.email = userMeta.email;
  }
  return copy;
}

export async function loadUserFirestoreDoc(uid) {
  await ensureFirebaseReady();
  if (!uid || !db) return null;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      uid,
      name: data.name || data.displayName || '',
      email: data.email || '',
      updatedAtMs: Number(data.updatedAtMs || 0),
      state: data.state || null,
    };
  } catch (err) {
    console.warn('[Represent Firestore] Load failed (offline/rules fallback):', err?.code || err?.message);
    return null;
  }
}

export async function saveUserFirestoreDoc(uid, state, userMeta = {}) {
  await ensureFirebaseReady();
  if (!uid || !state || !db) return false;
  try {
    const cleanState = sanitizeUserStateForCloud(state, uid, userMeta);
    const profile = cleanState?.profile || {};
    const name = profile.name || userMeta.displayName || '';
    const email = profile.email || userMeta.email || '';

    const ref = doc(db, 'users', uid);
    await setDoc(
      ref,
      {
        uid,
        name,
        email,
        displayName: name,
        photoURL: profile.avatar || userMeta.photoURL || '',
        updatedAtMs: Date.now(),
        state: cleanState,
      },
      { merge: true }
    );

    const dirRef = doc(db, 'directory', uid);
    if (profile.privacy !== 'just_me' && name && name !== 'Athlete') {
      await setDoc(
        dirRef,
        {
          uid,
          name,
          handle: profile.handle || '@athlete',
          avatar: profile.avatar || userMeta.photoURL || '',
          privacy: profile.privacy || 'friends',
          workoutsTotal: Number(profile.stats?.workoutsTotal || 0),
          streakDays: Number(profile.stats?.streakDays || 0),
          updatedAtMs: Date.now(),
        },
        { merge: true }
      );
    } else {
      await deleteDoc(dirRef).catch(() => {});
    }
    return true;
  } catch (err) {
    console.warn('[Represent Firestore] Save skipped:', err?.code || err?.message);
    return false;
  }
}

export async function loadDirectoryFirestoreDocs(currentUid) {
  await ensureFirebaseReady();
  if (!currentUid || !db) return [];
  try {
    const q = query(collection(db, 'directory'), limit(25));
    const snap = await getDocs(q);
    const list = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      if (d?.uid && d.uid !== currentUid && d.privacy !== 'just_me') {
        list.push(d);
      }
    });
    return list;
  } catch (_) {
    return [];
  }
}
