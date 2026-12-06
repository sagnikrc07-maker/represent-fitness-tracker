/** Authentication view: Google Sign-In, Email/Password auth, and private local profile by name. */

import { showToast } from '../components/toast.js';
import { router } from '../router.js';
import { store } from '../store.js';
import { escapeHtml } from '../utils.js';

let authMode = 'signin'; // signin | signup
let authError = '';
let authBusy = false;

export function googleLogoSvg(size = 18) {
  return `
    <svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" class="shrink-0">
      <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"/>
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"/>
      <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"/>
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"/>
    </svg>
  `;
}

function formatAuthError(err) {
  const code = err?.code || '';
  if (code === 'auth/unauthorized-domain') {
    const isIp = window.location.hostname === '127.0.0.1';
    return isIp
      ? 'Google Sign-In requires localhost (127.0.0.1 is not authorized in Firebase). Switch to localhost below.'
      : `Domain "${window.location.hostname}" is not authorized in Firebase Authentication settings.`;
  }
  if (code === 'auth/popup-closed-by-user') return 'Sign-in window closed before completing.';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Incorrect email or password.';
  }
  if (code === 'auth/email-already-in-use') return 'An account with this email already exists.';
  if (code === 'auth/weak-password') return 'Password must be at least 6 characters.';
  if (code === 'auth/operation-not-allowed') {
    return 'Enable this sign-in provider in Firebase Console → Authentication → Sign-in method.';
  }
  return err?.message || 'Sign-in failed. Please try again.';
}

export function renderAuthView() {
  const isSignup = authMode === 'signup';
  const showLocalhostHint = authError.includes('localhost');

  return `
    <main class="onboarding-shell screen-animate">
      <div class="flex flex-col gap-xl">
        <!-- Brand Header -->
        <header class="flex items-center justify-between">
          <span class="t-title-lg text-white">Represent</span>
          <span class="t-caption text-muted">Private account sync</span>
        </header>

        <!-- Hero Card -->
        <section class="hero-card" style="min-height:176px;">
          <img src="/assets/workouts/bench_hero.png" alt="Gym bench and barbell">
          <div class="hero-scrim"></div>
          <div class="relative flex flex-col gap-xs" style="z-index:2;margin-top:auto;">
            <span class="t-caption text-coral">Workouts · AI Nutrition · Habits</span>
            <h1 class="t-headline-md text-white">Train, eat, and track in your private space.</h1>
          </div>
        </section>

        <!-- Google Authentication CTA -->
        <section class="flex flex-col gap-md" aria-label="Sign in">
          <button type="button" id="google-signin-btn" class="btn-primary btn-lg" ${authBusy ? 'disabled' : ''}>
            ${googleLogoSvg(18)}
            <span>${authBusy ? 'Connecting…' : 'Continue with Google'}</span>
          </button>

          ${
            authError
              ? `
            <div class="card flex flex-col gap-sm" style="border-color:rgba(255,77,46,0.45);padding:12px 14px;">
              <span class="t-body-sm text-coral">${escapeHtml(authError)}</span>
              ${
                showLocalhostHint
                  ? `<button type="button" id="switch-localhost-btn" class="btn-secondary" style="width:fit-content;">Open on localhost</button>`
                  : ''
              }
            </div>
          `
              : ''
          }

          <div class="flex items-center gap-md" style="margin:2px 0;">
            <div style="height:1px;flex:1;background:var(--soft-border);"></div>
            <span class="t-caption text-muted">or use email</span>
            <div style="height:1px;flex:1;background:var(--soft-border);"></div>
          </div>

          <!-- Email / Password Form -->
          <div class="card flex flex-col gap-md" style="padding:16px;">
            <div class="segmented-bar" style="grid-template-columns:1fr 1fr;">
              <button type="button" data-auth-mode="signin" aria-selected="${!isSignup}" class="segmented-tab">Sign in</button>
              <button type="button" data-auth-mode="signup" aria-selected="${isSignup}" class="segmented-tab">Create account</button>
            </div>

            <form id="email-auth-form" class="flex flex-col gap-sm">
              ${
                isSignup
                  ? `
                <div class="field-group">
                  <label class="t-label-sm text-muted" for="auth-name">Display name</label>
                  <input id="auth-name" class="field-input" type="text" placeholder="e.g. Your Name" required>
                </div>
              `
                  : ''
              }
              <div class="field-group">
                <label class="t-label-sm text-muted" for="auth-email">Email</label>
                <input id="auth-email" class="field-input" type="email" placeholder="you@example.com" required>
              </div>
              <div class="field-group">
                <label class="t-label-sm text-muted" for="auth-password">Password</label>
                <input id="auth-password" class="field-input" type="password" minlength="6" placeholder="Minimum 6 characters" required>
              </div>
              <button type="submit" class="btn-secondary w-full" style="padding:12px;margin-top:4px;font-weight:600;" ${authBusy ? 'disabled' : ''}>
                ${isSignup ? 'Create Represent account' : 'Sign in with Email'}
              </button>
            </form>
          </div>
        </section>
      </div>

      <footer class="flex flex-col items-center gap-sm" style="padding-top:8px;width:100%;">
        <button type="button" id="toggle-local-profile-btn" class="t-label-md text-muted" style="padding:8px;">
          Use Private Local Profile (Device Only) ›
        </button>
        <form id="local-profile-form" class="card flex flex-col gap-sm w-full" style="display:none;max-width:360px;">
          <label class="t-label-sm text-muted" for="local-profile-name">Your profile name</label>
          <div class="flex gap-sm">
            <input id="local-profile-name" class="field-input" type="text" placeholder="e.g. Alex Carter" required>
            <button type="submit" class="btn-primary shrink-0" style="padding:0 16px;">Start</button>
          </div>
          <span class="t-caption text-muted">Creates a clean empty workspace saved strictly under your name/ID.</span>
        </form>
        <span class="t-caption text-muted">Each account stores only its own isolated data.</span>
      </footer>
    </main>
  `;
}

export function bindAuthView(container) {
  container.querySelector('#switch-localhost-btn')?.addEventListener('click', () => {
    window.location.href = window.location.href.replace('127.0.0.1', 'localhost');
  });

  container.querySelectorAll('[data-auth-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      authMode = btn.getAttribute('data-auth-mode');
      authError = '';
      store.notify('state');
    });
  });

  container.querySelector('#google-signin-btn')?.addEventListener('click', async () => {
    authError = '';
    authBusy = true;
    store.notify('state');
    try {
      const user = await store.signInWithGoogle();
      authBusy = false;
      if (user) {
        showToast(`Signed in as ${user.displayName || user.email}`);
      }
    } catch (err) {
      authBusy = false;
      authError = formatAuthError(err);
      store.notify('state');
    }
  });

  container.querySelector('#email-auth-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = container.querySelector('#auth-email')?.value.trim();
    const password = container.querySelector('#auth-password')?.value || '';
    const displayName = container.querySelector('#auth-name')?.value.trim() || '';
    if (!email || !password) return;

    authError = '';
    authBusy = true;
    store.notify('state');
    try {
      if (authMode === 'signup') {
        await store.signUpWithEmail(email, password, displayName);
        showToast('Account created');
      } else {
        await store.signInWithEmail(email, password);
        showToast('Signed in');
      }
      authBusy = false;
    } catch (err) {
      authBusy = false;
      authError = formatAuthError(err);
      store.notify('state');
    }
  });

  container.querySelector('#toggle-local-profile-btn')?.addEventListener('click', () => {
    const form = container.querySelector('#local-profile-form');
    if (form) {
      const hidden = form.style.display === 'none';
      form.style.display = hidden ? 'flex' : 'none';
      if (hidden) form.querySelector('#local-profile-name')?.focus();
    }
  });

  container.querySelector('#local-profile-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const nameInput = container.querySelector('#local-profile-name')?.value?.trim();
    if (!nameInput) {
      authError = 'Please enter a profile name.';
      store.notify('state');
      return;
    }
    authError = '';
    authBusy = true;
    store.notify('state');
    try {
      await store.enterLocalProfile(nameInput, true);
      authBusy = false;
      const dest = store.state?.profile?.onboardingComplete ? '#/today' : '#/onboarding';
      router.navigate(dest);
    } catch (err) {
      authBusy = false;
      authError = err?.message || 'Unable to start local profile.';
      store.notify('state');
    }
  });
}
