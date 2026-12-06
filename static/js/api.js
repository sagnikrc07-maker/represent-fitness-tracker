/** HTTP API client + per-user local mirror backed by Python SQLite + per-UID headers. */

let authMeta = {
  uid: '',
  email: '',
  displayName: '',
  photoURL: '',
  idToken: '',
  localSecret: '',
};

const GENERAL_CACHE_KEY = 'represent_general_catalog_v2';

export function purgeLegacyLocalStorage() {
  try {
    localStorage.removeItem('pace_app_state_v1');
    localStorage.removeItem('pace_app_state_v2_guest');
    localStorage.removeItem('pace_general_catalog_v2');
    sessionStorage.removeItem('pace_guest_mode');
  } catch (_) {}
}

export function getMirrorKey() {
  if (!authMeta.uid) return '';
  const nextKey = `represent_app_state_v2_${authMeta.uid}`;
  try {
    const legacyKey = `pace_app_state_v2_${authMeta.uid}`;
    if (!localStorage.getItem(nextKey) && localStorage.getItem(legacyKey)) {
      localStorage.setItem(nextKey, localStorage.getItem(legacyKey));
      localStorage.removeItem(legacyKey);
    }
  } catch (_) {}
  return nextKey;
}

export function clearUserMirror(uid = authMeta.uid) {
  if (!uid) return;
  try {
    localStorage.removeItem(`represent_app_state_v2_${uid}`);
    localStorage.removeItem(`pace_app_state_v2_${uid}`);
  } catch (_) {}
}

async function request(method, url, body, signal) {
  const headers = { 'Content-Type': 'application/json' };
  if (authMeta.uid) {
    headers['X-Represent-Uid'] = authMeta.uid;
    if (authMeta.email) headers['X-Represent-Email'] = authMeta.email;
    if (authMeta.displayName) headers['X-Represent-Name'] = authMeta.displayName;
    if (authMeta.photoURL) headers['X-Represent-Photo'] = authMeta.photoURL;
    if (authMeta.idToken) headers['X-Firebase-Token'] = authMeta.idToken;
    if (authMeta.localSecret) headers['X-Represent-Secret'] = authMeta.localSecret;
  }

  const opts = { method, headers, signal };
  if (body !== undefined) {
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(url, opts);
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const err = new Error(data?.error || `HTTP ${res.status}`);
    err.status = res.status;
    err.payload = data;
    throw err;
  }
  if (url === '/api/general' && data?.general) {
    try {
      localStorage.setItem(GENERAL_CACHE_KEY, JSON.stringify(data.general));
    } catch (_) {}
  } else if (data && data.profile && authMeta.uid) {
    try {
      const mKey = getMirrorKey();
      if (mKey) localStorage.setItem(mKey, JSON.stringify(data));
    } catch (_) {}
  }
  return data;
}

export const api = {
  setAuthUser: (user) => {
    authMeta = {
      uid: user?.uid || '',
      email: user?.email || '',
      displayName: user?.displayName || '',
      photoURL: user?.photoURL || '',
      idToken: user?.idToken || '',
      localSecret: user?.localSecret || '',
    };
  },
  getAuthUid: () => authMeta.uid || '',
  getGeneralCatalog: () => request('GET', '/api/general'),
  syncAuthState: (payload) => request('POST', '/api/auth/sync', payload),

  getState: () => request('GET', '/api/state'),
  saveFullState: (state) => request('PUT', '/api/state', state),
  resetState: () => request('POST', '/api/reset', {}),
  deleteAccount: () => request('DELETE', '/api/account'),
  updateProfile: (patch) => request('PATCH', '/api/profile', patch),

  getNutritionStatus: () => request('GET', '/api/nutrition/status'),
  analyzeNutrition: (payload, signal) => request('POST', '/api/nutrition/analyze', payload, signal),
  getNutritionCoach: (payload) => request('POST', '/api/nutrition/coach', payload),
  addMeal: (payload) => request('POST', '/api/nutrition/meals', payload),
  editMeal: (mealId, patch) => request('PATCH', `/api/nutrition/meals/${encodeURIComponent(mealId)}`, patch),
  deleteMeal: (mealId) => request('DELETE', `/api/nutrition/meals/${encodeURIComponent(mealId)}`),
  reactMeal: (mealId) => request('POST', `/api/nutrition/meals/${encodeURIComponent(mealId)}/react`, {}),
  toggleSavedMeal: (payload) => request('POST', '/api/nutrition/saved', payload),
  deleteSavedMeal: (savedId) => request('DELETE', `/api/nutrition/saved/${encodeURIComponent(savedId)}`),
  updateWater: (payload) => request('POST', '/api/nutrition/water', payload),

  startWorkout: (payload) => request('POST', '/api/workouts/start', payload),
  updateActiveWorkout: (patch) => request('PATCH', '/api/workouts/active', patch),
  finishWorkout: (payload) => request('POST', '/api/workouts/finish', payload),
  cancelWorkout: () => request('POST', '/api/workouts/cancel', {}),
  createTemplate: (payload) => request('POST', '/api/workouts/templates', payload),
  deleteTemplate: (id) => request('DELETE', `/api/workouts/templates/${encodeURIComponent(id)}`),

  toggleHabit: (payload) => request('POST', '/api/trackers/toggle-habit', payload),
  updateTracker: (id, patch) => request('PATCH', `/api/trackers/${encodeURIComponent(id)}`, patch),
  createTracker: (payload) => request('POST', '/api/trackers', payload),
  deleteTracker: (id) => request('DELETE', `/api/trackers/${encodeURIComponent(id)}`),

  createPost: (payload) => request('POST', '/api/feed', payload),
  reactPost: (id, kind) => request('POST', `/api/feed/${encodeURIComponent(id)}/react`, { kind }),
  bookmarkPost: (id) => request('POST', `/api/feed/${encodeURIComponent(id)}/bookmark`, {}),
  addComment: (id, text) => request('POST', `/api/feed/${encodeURIComponent(id)}/comments`, { text }),

  getFriendsDirectory: () => request('GET', '/api/friends/directory'),
  nudgeFriend: (id) => request('POST', `/api/friends/${encodeURIComponent(id)}/nudge`, {}),
  cheerFriend: (id) => request('POST', `/api/friends/${encodeURIComponent(id)}/cheer`, {}),
  toggleFollowFriend: (id) => request('POST', `/api/friends/${encodeURIComponent(id)}/toggle-follow`, {}),
  copyFriendRoutine: (id) => request('POST', `/api/friends/${encodeURIComponent(id)}/copy-routine`, {}),
};
