/** Central reactive application store backed by Firebase Auth + Firestore + per-user SQLite. */

import { api, clearUserMirror, getMirrorKey, purgeLegacyLocalStorage } from './api.js';
import {
  consumeAuthRedirect,
  ensureFirebaseReady,
  loadUserFirestoreDoc,
  loginWithEmail,
  loginWithGoogle,
  logoutFirebase,
  registerWithEmail,
  saveUserFirestoreDoc,
  subscribeAuth,
} from './firebase.js';
import { getDayKeys, playRestChime } from './utils.js';

const LOCAL_PROFILE_KEY = 'represent_local_profile_v2';
try {
  if (!localStorage.getItem(LOCAL_PROFILE_KEY) && localStorage.getItem('pace_local_profile_v2')) {
    localStorage.setItem(LOCAL_PROFILE_KEY, localStorage.getItem('pace_local_profile_v2'));
    localStorage.removeItem('pace_local_profile_v2');
  }
} catch (_) {}

class RepresentStore {
  constructor() {
    this.state = null;
    this.authUser = null; // { uid, email, displayName, photoURL, isGuest } | null
    this.authReady = false;
    this.cloudSyncStatus = 'local'; // synced | syncing | local | error
    this.cloudSyncNote = '';
    this.listeners = new Set();
    this._cloudSaveTimer = null;
    this.ui = {
      selectedDateIso: getDayKeys().today,
      weekAnchorOffset: 0,
      scannerMode: 'scan_food',
      pendingMealDraft: null,
      coachData: null,
      coachCollapsed: false,
      showAllMeals: false,
      trackersFilter: 'all',
      trackersCalView: 'month',
      friendsFilter: 'all',
      expandedPostIds: {},
      friendProfileTab: 'routine',
      customTimerRunning: {},
      workoutTimerHandle: null,
      activeWorkoutSaveTimer: null,
    };
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify(reason = 'state') {
    for (const fn of this.listeners) {
      fn(this.state, reason);
    }
  }

  async init(onAuthResolved) {
    purgeLegacyLocalStorage();
    await ensureFirebaseReady().catch(() => { });
    // Non-blocking redirect check; onAuthStateChanged fires automatically on redirect return
    consumeAuthRedirect().catch(() => { });

    return new Promise((resolve) => {
      let settled = false;
      const fallbackTimer = setTimeout(async () => {
        if (settled) return;
        settled = true;
        this.authReady = true;
        if (!this.authUser) {
          await this._handleSignedOut();
        }
        if (onAuthResolved) onAuthResolved(this.authUser);
        resolve();
      }, 1500);

      subscribeAuth(async (fbUser) => {
        if (fbUser) {
          try {
            sessionStorage.removeItem(LOCAL_PROFILE_KEY);
          } catch (_) { }
          await this._hydrateFirebaseUser(fbUser);
        } else {
          await this._handleSignedOut();
        }
        this.authReady = true;
        if (onAuthResolved) onAuthResolved(this.authUser);
        if (!settled) {
          settled = true;
          clearTimeout(fallbackTimer);
          resolve();
        } else {
          this.notify('auth');
        }
      });
    });
  }

  async _hydrateFirebaseUser(fbUser) {
    let idToken = '';
    try {
      idToken = await fbUser.getIdToken();
    } catch (_) { }
    const userMeta = {
      uid: fbUser.uid,
      email: fbUser.email || '',
      displayName: fbUser.displayName || '',
      photoURL: fbUser.photoURL || '',
      idToken,
      isGuest: false,
    };
    this.authUser = userMeta;
    api.setAuthUser(userMeta);

    let remoteDoc = null;
    try {
      remoteDoc = await loadUserFirestoreDoc(fbUser.uid);
    } catch (err) {
      this.cloudSyncStatus = 'error';
      this.cloudSyncNote = err?.code === 'permission-denied'
        ? 'Publish firestore.rules in Firebase Console for cloud sync'
        : (err?.message || 'Firestore offline');
    }

    const res = await api.syncAuthState({
      uid: fbUser.uid,
      email: userMeta.email,
      displayName: userMeta.displayName,
      photoURL: userMeta.photoURL,
      idToken,
      remoteState: remoteDoc?.state || null,
      remoteUpdatedAtMs: remoteDoc?.updatedAtMs || 0,
    });

    this.state = res.state;
    this.ui.selectedDateIso = getDayKeys().today;
    this.ui.coachData = null;
    this._ensureClock();

    if ((res.syncedFrom || res.source) !== 'firestore') {
      await this.syncToCloudNow();
    } else {
      this.cloudSyncStatus = 'synced';
      this.cloudSyncNote = 'Synced with Cloud Firestore';
    }
    this.notify('auth');
  }

  async _handleSignedOut() {
    let savedLocal = null;
    try {
      const raw = sessionStorage.getItem(LOCAL_PROFILE_KEY);
      savedLocal = raw ? JSON.parse(raw) : null;
    } catch (_) {
      savedLocal = null;
    }

    if (savedLocal?.uid && savedLocal?.displayName) {
      await this.enterLocalProfile(savedLocal.displayName, false, savedLocal.uid, savedLocal.localSecret || '');
      return;
    }

    this.authUser = null;
    this.state = null;
    this.cloudSyncStatus = 'local';
    this.cloudSyncNote = '';
    api.setAuthUser(null);
    this._ensureClock();
    this.notify('auth');
  }

  _getDeviceTag() {
    const tagKey = 'represent_device_tag';
    try {
      let tag = localStorage.getItem(tagKey);
      if (!tag) {
        const bytes = new Uint8Array(4);
        crypto.getRandomValues(bytes);
        tag = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
        localStorage.setItem(tagKey, tag);
      }
      return tag;
    } catch (_) {
      return '';
    }
  }

  _getOrCreateLocalSecret(uid) {
    const storageKey = `represent_local_secret_${uid}`;
    try {
      const existing = localStorage.getItem(storageKey);
      if (existing) return existing;
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      const sec = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem(storageKey, sec);
      return sec;
    } catch (_) {
      return '';
    }
  }

  async enterLocalProfile(rawName, persistFlag = true, forcedUid = '', forcedSecret = '') {
    const cleanName = String(rawName || '').trim();
    const slug = cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32);
    const deviceTag = this._getDeviceTag();
    const uid = forcedUid || (slug ? `local_${slug}${deviceTag ? '_' + deviceTag : ''}` : '');
    if (!uid) {
      throw new Error('Please enter a valid profile name (letters or numbers).');
    }

    const localSecret = forcedSecret || this._getOrCreateLocalSecret(uid);
    this.authUser = {
      uid,
      email: '',
      displayName: cleanName || 'Athlete',
      photoURL: '',
      isGuest: true,
      localSecret,
    };
    if (persistFlag) {
      try {
        sessionStorage.setItem(LOCAL_PROFILE_KEY, JSON.stringify({ uid, displayName: this.authUser.displayName, localSecret }));
      } catch (_) { }
    }

    api.setAuthUser(this.authUser);
    this.cloudSyncStatus = 'local';
    this.cloudSyncNote = `Private local profile (${this.authUser.displayName})`;
    let mirrorState = null;
    try {
      const mKey = getMirrorKey();
      const rawMirror = mKey ? localStorage.getItem(mKey) : null;
      mirrorState = rawMirror ? JSON.parse(rawMirror) : null;
    } catch (_) { }
    const res = await api.syncAuthState({
      uid,
      email: '',
      displayName: this.authUser.displayName,
      photoURL: '',
      localSecret,
      remoteState: mirrorState && mirrorState.uid === uid ? mirrorState : null,
      remoteUpdatedAtMs: mirrorState ? Date.now() : 0,
    });
    this.state = res.state;
    this.ui.selectedDateIso = getDayKeys().today;
    this.ui.coachData = null;
    this._ensureClock();
    this.notify('auth');
  }

  async signInWithGoogle() {
    const user = await loginWithGoogle();
    return user;
  }

  async signInWithEmail(email, password) {
    return await loginWithEmail(email, password);
  }

  async signUpWithEmail(email, password, displayName) {
    return await registerWithEmail(email, password, displayName);
  }

  async signOutUser() {
    const prevUid = this.authUser?.uid || '';
    try {
      sessionStorage.removeItem(LOCAL_PROFILE_KEY);
      purgeLegacyLocalStorage();
      if (prevUid) clearUserMirror(prevUid);
    } catch (_) { }
    const wasFirebase = this.authUser && !this.authUser.isGuest;
    this.authUser = null;
    this.state = null;
    this.ui.coachData = null;
    this.ui.pendingMealDraft = null;
    api.setAuthUser(null);
    this._ensureClock();
    if (wasFirebase) {
      await logoutFirebase();
    }
    this.notify('auth');
  }

  async deleteAccount() {
    await api.deleteAccount();
    await this.signOutUser();
  }

  async syncToCloudNow() {
    if (!this.authUser || this.authUser.isGuest || !this.state) return;
    this.cloudSyncStatus = 'syncing';
    try {
      await saveUserFirestoreDoc(this.authUser.uid, this.state, this.authUser);
      this.cloudSyncStatus = 'synced';
      this.cloudSyncNote = 'Synced with Cloud Firestore';
    } catch (err) {
      this.cloudSyncStatus = 'error';
      this.cloudSyncNote = err?.code === 'permission-denied'
        ? 'Publish firestore.rules in Firebase Console for cloud sync'
        : (err?.message || 'Cloud sync paused');
    }
  }

  _scheduleCloudSync() {
    if (!this.authUser || this.authUser.isGuest || !this.state) return;
    if (this._cloudSaveTimer) clearTimeout(this._cloudSaveTimer);
    this._cloudSaveTimer = setTimeout(() => {
      this.syncToCloudNow().catch(() => { });
    }, 300);
  }

  getSelectedDateKey() {
    return this.ui.selectedDateIso || getDayKeys().today;
  }

  getDayLabel(iso = this.getSelectedDateKey()) {
    const keys = getDayKeys();
    if (iso === keys.today) return 'Today';
    if (iso === keys.yesterday) return 'Yesterday';
    if (iso === keys.tomorrow) return 'Tomorrow';
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }

  setStateFromServer(nextState, reason = 'state') {
    this.state = nextState;
    this._ensureClock();
    this._scheduleCloudSync();
    this.notify(reason);
  }

  _ensureClock() {
    const hasActive = Boolean(this.state?.workouts?.activeWorkout);
    const hasRunningCustomTimer = Object.values(this.ui.customTimerRunning).some(Boolean);
    if ((hasActive || hasRunningCustomTimer) && !this.ui.workoutTimerHandle) {
      this.ui.workoutTimerHandle = setInterval(() => this._tick(), 1000);
    } else if (!hasActive && !hasRunningCustomTimer && this.ui.workoutTimerHandle) {
      clearInterval(this.ui.workoutTimerHandle);
      this.ui.workoutTimerHandle = null;
    }
  }

  _tick() {
    let changed = false;
    const active = this.state?.workouts?.activeWorkout;
    if (active) {
      active.elapsedSeconds = (active.elapsedSeconds || 0) + 1;
      if (active.restRemaining > 0) {
        active.restRemaining -= 1;
        if (active.restRemaining === 0) {
          playRestChime();
          this.notify('rest_done');
        }
      }
      changed = true;
    }
    const customs = this.state?.trackers?.custom || [];
    for (const c of customs) {
      if (c.kind === 'timer' && this.ui.customTimerRunning[c.id]) {
        if ((c.timerSeconds || 0) > 0) {
          c.timerSeconds -= 1;
          changed = true;
          if (c.timerSeconds === 0) {
            this.ui.customTimerRunning[c.id] = false;
            playRestChime();
            api.updateTracker(c.id, { timerSeconds: 0, done: true }).catch(() => { });
          }
        } else {
          this.ui.customTimerRunning[c.id] = false;
          changed = true;
        }
      }
    }
    if (changed) {
      this.notify('tick');
    }
  }

  scheduleActiveWorkoutSync() {
    if (this.ui.activeWorkoutSaveTimer) {
      clearTimeout(this.ui.activeWorkoutSaveTimer);
    }
    this.ui.activeWorkoutSaveTimer = setTimeout(() => {
      const active = this.state?.workouts?.activeWorkout;
      if (active) {
        api.updateActiveWorkout(active).catch(() => { });
        this._scheduleCloudSync();
      }
    }, 350);
  }

  async updateProfile(patch) {
    const next = await api.updateProfile(patch);
    this.ui.coachData = null;
    this.setStateFromServer(next);
  }

  async refreshCoach(question = '') {
    const dateKey = this.getSelectedDateKey();
    const res = await api.getNutritionCoach({ date: dateKey, question });
    this.ui.coachData = { ...res, dateKey };
    this.notify('coach');
    return this.ui.coachData;
  }

  async addMeal(payload) {
    const next = await api.addMeal({ ...payload, date: payload.date || this.getSelectedDateKey() });
    this.ui.coachData = null;
    this.setStateFromServer(next);
  }

  async editMeal(mealId, patch) {
    const next = await api.editMeal(mealId, patch);
    this.ui.coachData = null;
    this.setStateFromServer(next);
  }

  async deleteMeal(mealId) {
    const next = await api.deleteMeal(mealId);
    this.ui.coachData = null;
    this.setStateFromServer(next);
  }

  async reactMeal(mealId) {
    const next = await api.reactMeal(mealId);
    this.setStateFromServer(next);
  }

  async toggleSavedMeal(payload) {
    const next = await api.toggleSavedMeal(payload);
    this.setStateFromServer(next);
  }

  async deleteSavedMeal(savedId) {
    const next = await api.deleteSavedMeal(savedId);
    this.setStateFromServer(next);
  }

  async updateWater(delta, dateKey = getDayKeys().today) {
    const next = await api.updateWater({ delta, date: dateKey });
    this.setStateFromServer(next);
  }

  async startWorkout(templateId, demoProgress = false) {
    const next = await api.startWorkout({ templateId, demoProgress });
    this.setStateFromServer(next);
  }

  async finishWorkout(payload) {
    if (this.ui.activeWorkoutSaveTimer) {
      clearTimeout(this.ui.activeWorkoutSaveTimer);
      this.ui.activeWorkoutSaveTimer = null;
    }
    const active = this.state?.workouts?.activeWorkout;
    const enriched = {
      ...payload,
      exercises: payload?.exercises || active?.exercises,
    };
    const next = await api.finishWorkout(enriched);
    this.setStateFromServer(next);
  }

  async cancelWorkout() {
    if (this.ui.activeWorkoutSaveTimer) {
      clearTimeout(this.ui.activeWorkoutSaveTimer);
      this.ui.activeWorkoutSaveTimer = null;
    }
    const next = await api.cancelWorkout();
    this.setStateFromServer(next);
  }

  async createTemplate(payload) {
    const next = await api.createTemplate(payload);
    this.setStateFromServer(next);
  }

  async scheduleTemplate(templateId) {
    const next = await api.updateActiveWorkout({ scheduledTemplateId: templateId });
    this.setStateFromServer(next);
  }

  async deleteTemplate(id) {
    const next = await api.deleteTemplate(id);
    this.setStateFromServer(next);
  }

  async toggleHabit(id, dotIndex = null) {
    const payload = dotIndex !== null ? { id, dotIndex } : { id };
    const next = await api.toggleHabit(payload);
    this.setStateFromServer(next);
  }

  async updateTracker(id, patch) {
    const next = await api.updateTracker(id, patch);
    this.setStateFromServer(next);
  }

  async createTracker(payload) {
    const next = await api.createTracker(payload);
    this.setStateFromServer(next);
  }

  async deleteTracker(id) {
    const next = await api.deleteTracker(id);
    this.setStateFromServer(next);
  }

  async createPost(payload) {
    const next = await api.createPost(payload);
    this.setStateFromServer(next);
  }

  async reactPost(id, kind) {
    const next = await api.reactPost(id, kind);
    this.setStateFromServer(next);
  }

  async bookmarkPost(id) {
    const next = await api.bookmarkPost(id);
    this.setStateFromServer(next);
  }

  async addComment(id, text) {
    const next = await api.addComment(id, text);
    this.setStateFromServer(next);
  }

  async nudgeFriend(id) {
    const next = await api.nudgeFriend(id);
    this.setStateFromServer(next);
  }

  async refreshFriendsDirectory() {
    try {
      const res = await api.getFriendsDirectory();
      if (this.state && Array.isArray(res?.discoverPeople)) {
        this.state.discoverPeople = res.discoverPeople;
      }
      return this.state?.discoverPeople || [];
    } catch (_) {
      return this.state?.discoverPeople || [];
    }
  }

  async cheerFriend(id) {
    const next = await api.cheerFriend(id);
    this.setStateFromServer(next);
  }

  async toggleFollowFriend(id) {
    const next = await api.toggleFollowFriend(id);
    this.setStateFromServer(next);
  }

  async copyFriendRoutine(id) {
    const next = await api.copyFriendRoutine(id);
    this.setStateFromServer(next);
  }

  async resetMyData() {
    const next = await api.resetState();
    this.ui.coachData = null;
    this.ui.pendingMealDraft = null;
    this.ui.selectedDateIso = getDayKeys().today;
    this.setStateFromServer(next);
  }

  async resetDemoData() {
    return this.resetMyData();
  }
}

export const store = new RepresentStore();
