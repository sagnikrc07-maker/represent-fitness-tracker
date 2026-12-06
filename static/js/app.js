/** Main application entry point: mounts views, connects Firebase auth, store & router. */

import { router } from './router.js';
import { store } from './store.js';
import { escapeHtml, formatDurationClock, formatRestClock } from './utils.js';
import { bindAuthView, renderAuthView } from './views/auth.js';
import { bindFriendProfileView, renderFriendProfileView } from './views/friendProfile.js';
import { bindFriendsView, renderFriendsView } from './views/friends.js';
import { bindGymView, renderGymView } from './views/gym.js';
import { bindNutritionView, renderNutritionView } from './views/nutrition.js';
import { bindNutritionMealView, renderNutritionMealView } from './views/nutritionMeal.js';
import { bindNutritionScanView, renderNutritionScanView, stopScannerCamera } from './views/nutritionScan.js';
import { bindOnboardingView, renderOnboardingView } from './views/onboarding.js';
import { bindTodayView, renderTodayView } from './views/today.js';
import { bindTrackersView, renderTrackersView } from './views/trackers.js';

const shellEl = document.querySelector('.app-shell');

function updateTimersInPlace() {
  const active = store.state?.workouts?.activeWorkout;
  if (active) {
    document.querySelectorAll('[data-live-workout-timer], [data-live-mini-timer]').forEach((el) => {
      el.textContent = formatDurationClock(active.elapsedSeconds);
    });
    const restRem = Math.max(0, active.restRemaining || 0);
    const restTotal = Math.max(15, active.restTotal || 120);
    const pct = Math.min(100, Math.round((restRem / restTotal) * 100));
    document.querySelectorAll('[data-live-rest-timer]').forEach((el) => {
      el.textContent = formatRestClock(restRem);
    });
    document.querySelectorAll('[data-live-rest-bar]').forEach((el) => {
      el.style.width = `${pct}%`;
    });
  }

  for (const c of store.state?.trackers?.custom || []) {
    if (c.kind === 'timer') {
      document.querySelectorAll(`[data-live-custom-timer="${c.id}"]`).forEach((el) => {
        el.textContent = formatRestClock(c.timerSeconds || 0);
      });
    }
  }
}

function renderApp(reason = 'state') {
  if (!shellEl) return;

  if (reason === 'tick') {
    updateTimersInPlace();
    return;
  }

  if (!store.authReady) return;

  const route = router.getRoute();
  let viewName = route.name;

  // Unauthenticated gate -> show Sign In / Continue with Google
  if (!store.authUser || !store.state) {
    stopScannerCamera();
    shellEl.innerHTML = renderAuthView();
    bindAuthView(shellEl);
    return;
  }

  if (reason === 'auth' && (viewName === 'login' || viewName === 'auto')) {
    const dest = store.state.profile?.onboardingComplete ? '#/today' : '#/onboarding';
    if (window.location.hash !== dest) {
      window.location.replace(dest);
      return;
    }
  }

  if (viewName === 'login') {
    viewName = store.state.profile?.onboardingComplete ? 'today' : 'onboarding';
  }
  if (viewName === 'auto') {
    viewName = store.state.profile?.onboardingComplete ? 'today' : 'onboarding';
  }
  if (viewName !== 'nutrition-scan') {
    stopScannerCamera();
  }

  let html = '';
  let bind = null;

  switch (viewName) {
    case 'onboarding':
      html = renderOnboardingView();
      bind = () => bindOnboardingView(shellEl);
      break;
    case 'today':
      html = renderTodayView();
      bind = () => bindTodayView(shellEl);
      break;
    case 'gym':
      html = renderGymView(false);
      bind = () => bindGymView(shellEl, false);
      break;
    case 'gym-active':
      html = renderGymView(true);
      bind = () => bindGymView(shellEl, true);
      break;
    case 'nutrition':
      html = renderNutritionView();
      bind = () => bindNutritionView(shellEl);
      break;
    case 'nutrition-scan':
      if (route.query?.mode) {
        store.ui.scannerMode = route.query.mode;
      }
      html = renderNutritionScanView();
      bind = () => bindNutritionScanView(shellEl);
      break;
    case 'nutrition-meal':
      html = renderNutritionMealView();
      bind = () => bindNutritionMealView(shellEl);
      break;
    case 'trackers':
      html = renderTrackersView();
      bind = () => bindTrackersView(shellEl);
      break;
    case 'friends':
      html = renderFriendsView();
      bind = () => bindFriendsView(shellEl);
      break;
    case 'friend':
      html = renderFriendProfileView(route.params.id);
      bind = () => bindFriendProfileView(shellEl, route.params.id);
      break;
    default:
      html = renderTodayView();
      bind = () => bindTodayView(shellEl);
      break;
  }

  const scrollTop = window.scrollY;
  const shouldAnimate = reason === 'route' || reason === 'auth';
  shellEl.classList.toggle('route-enter', shouldAnimate);
  shellEl.innerHTML = html;
  if (bind) bind();
  if (shouldAnimate) {
    window.scrollTo({ top: 0 });
  } else {
    window.scrollTo({ top: scrollTop });
  }
}

async function bootstrap() {
  store.subscribe((_, reason) => renderApp(reason));
  router.onChange(() => renderApp('route'));

  try {
    await store.init();
    if (!store.authUser) {
      if (window.location.hash !== '#/login') {
        window.location.replace('#/login');
      } else {
        renderApp('auth');
      }
    } else if (!window.location.hash || window.location.hash === '#/login') {
      const dest = store.state.profile?.onboardingComplete ? '#/today' : '#/onboarding';
      window.location.replace(dest);
    } else {
      renderApp('route');
    }
  } catch (err) {
    if (shellEl) {
      shellEl.innerHTML = `
        <main class="screen-main" style="justify-content:center;text-align:center;">
          <h1 class="t-headline-md text-white">Could not connect to Represent server</h1>
          <p class="t-body-sm text-muted">${escapeHtml(String(err?.message || err))}</p>
          <button type="button" id="retry-boot-btn" class="btn-primary" style="align-self:center;">Retry</button>
        </main>
      `;
      shellEl.querySelector('#retry-boot-btn')?.addEventListener('click', () => location.reload());
    }
  }
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

bootstrap();
