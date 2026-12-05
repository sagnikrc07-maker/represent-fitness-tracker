/** Screen 1: Onboarding & Profile Setup (matching pace_profile_setup). */

import { openAvatarPickerModal, openLoginModal } from '../components/modals.js';
import { showToast } from '../components/toast.js';
import { router } from '../router.js';
import { store } from '../store.js';
import { escapeHtml, icon, renderAvatarHtml } from '../utils.js';

const FOCUS_OPTIONS = [
  { id: 'gym', label: 'Gym & Lifting', img: '/assets/workouts/focus_gym.png' },
  { id: 'nutrition', label: 'Daily Nutrition', img: '/assets/workouts/focus_nutrition.png' },
  { id: 'habits', label: 'Personal Habits', img: '/assets/workouts/focus_habits.png' },
  { id: 'running', label: 'Running & Cardio', img: '/assets/workouts/focus_running.png' },
];

const PRIVACY_TABS = [
  { id: 'friends', label: 'Friends only' },
  { id: 'everyone', label: 'Everyone' },
  { id: 'just_me', label: 'Just me' },
];

const STATUS_CYCLE = ['Available', 'Training', 'Resting'];

export function renderOnboardingView() {
  const profile = store.state.profile;
  const step = profile.onboardingStep || 2;
  const focuses = new Set(profile.focuses || []);

  if (step === 1) {
    return `
      <main class="onboarding-shell screen-animate">
        <div class="flex flex-col gap-xl">
          <header class="flex items-center justify-between">
            <span class="t-title-md text-white">Pace</span>
            <div class="progress-segments" role="progressbar" aria-valuenow="1" aria-valuemin="1" aria-valuemax="3" aria-label="Onboarding step 1 of 3">
              <span class="progress-segment active"></span>
              <span class="progress-segment"></span>
              <span class="progress-segment"></span>
            </div>
            <button type="button" data-action="skip-onboarding" class="t-label-md text-muted" style="padding:4px;">Skip</button>
          </header>

          <section class="flex flex-col gap-sm" style="margin-top:12px;">
            <h1 class="t-display-lg text-white">Train with quiet discipline.</h1>
            <p class="t-body-md text-muted">Log lifts, keep nutrition honest, stack daily habits, and stay accountable with close friends.</p>
          </section>

          <div class="hero-card" style="min-height:220px;">
            <img src="/assets/workouts/bench_hero.png" alt="Gym bench and barbell">
            <div class="hero-scrim"></div>
            <div class="relative flex flex-col gap-xs" style="z-index:2;margin-top:auto;">
              <span class="t-caption text-coral">Zero noise · Built for consistency</span>
              <h2 class="t-title-lg text-white">Workouts, macros, and habits in one place.</h2>
            </div>
          </div>
        </div>

        <footer class="flex flex-col items-center gap-md">
          <button type="button" data-action="goto-step-2" class="btn-primary btn-lg">Set up profile</button>
          <p class="t-body-sm text-muted">Already have an account? <button type="button" data-action="open-login" class="text-coral" style="font-weight:500;">Log in</button></p>
        </footer>
      </main>
    `;
  }

  if (step === 3) {
    const t = profile.targets;
    return `
      <main class="onboarding-shell screen-animate">
        <div class="flex flex-col gap-xl">
          <header class="flex items-center justify-between">
            <button type="button" data-action="step-back" aria-label="Go back" class="btn-icon" style="margin-left:-8px;">
              ${icon('chevron_left', 22)}
            </button>
            <div class="progress-segments" role="progressbar" aria-valuenow="3" aria-valuemin="1" aria-valuemax="3" aria-label="Onboarding step 3 of 3">
              <span class="progress-segment"></span>
              <span class="progress-segment"></span>
              <span class="progress-segment active"></span>
            </div>
            <button type="button" data-action="skip-onboarding" class="t-label-md text-muted" style="padding:4px;">Skip</button>
          </header>

          <section class="flex flex-col gap-sm">
            <h1 class="t-headline-lg text-white">Set daily targets</h1>
            <p class="t-body-md text-muted">Start with sensible defaults — you can adjust these anytime from your profile.</p>
          </section>

          <form id="step3-form" class="flex flex-col gap-md">
            <div class="card flex flex-col gap-md">
              <div class="grid-2">
                <div class="field-group">
                  <label class="t-label-sm text-muted" for="ob-kcal">Daily calories</label>
                  <input id="ob-kcal" class="field-input tabular-nums" type="number" min="1000" value="${t.kcal}">
                </div>
                <div class="field-group">
                  <label class="t-label-sm text-muted" for="ob-protein">Protein (g)</label>
                  <input id="ob-protein" class="field-input tabular-nums" type="number" min="30" value="${t.protein}">
                </div>
              </div>
              <div class="grid-2">
                <div class="field-group">
                  <label class="t-label-sm text-muted" for="ob-water">Water (L)</label>
                  <input id="ob-water" class="field-input tabular-nums" type="number" step="0.5" min="1" value="${t.waterLiters}">
                </div>
                <div class="field-group">
                  <label class="t-label-sm text-muted" for="ob-pages">Daily pages</label>
                  <input id="ob-pages" class="field-input tabular-nums" type="number" min="1" value="${t.pagesGoal}">
                </div>
              </div>
            </div>
          </form>
        </div>

        <footer class="flex flex-col items-center gap-md">
          <button type="button" data-action="finish-onboarding" class="btn-primary btn-lg">Start tracking</button>
        </footer>
      </main>
    `;
  }

  // Step 2 (canonical Stitch pace_profile_setup screen)
  return `
    <main class="onboarding-shell screen-animate">
      <div class="flex flex-col gap-xl">
        <header class="flex items-center justify-between">
          <button type="button" data-action="step-back" aria-label="Go back" class="btn-icon" style="margin-left:-8px;">
            ${icon('chevron_left', 22)}
          </button>

          <div class="progress-segments" role="progressbar" aria-valuenow="2" aria-valuemin="1" aria-valuemax="3" aria-label="Onboarding step 2 of 3">
            <span class="progress-segment"></span>
            <span class="progress-segment active"></span>
            <span class="progress-segment"></span>
          </div>

          <button type="button" data-action="skip-onboarding" class="t-label-md text-muted" style="padding:4px;">Skip</button>
        </header>

        <section class="flex flex-col gap-sm">
          <h1 class="t-headline-lg text-white">Set up your profile</h1>
          <p class="t-body-md text-muted">Pick what you're tracking and who gets to see your daily updates.</p>
        </section>

        <section aria-label="Profile preview">
          <article class="card flex items-center gap-lg">
            <div class="avatar-wrap">
              ${renderAvatarHtml(profile.avatar, profile.name, 'avatar-preview')}
              <button type="button" id="ob-avatar-btn" aria-label="Change profile photo" class="avatar-cam-btn">
                ${icon('photo_camera', 14, '', true)}
              </button>
            </div>

            <div class="flex flex-col gap-xs min-w-0 flex-1">
              <input id="profile-name" type="text" value="${escapeHtml(profile.name)}" aria-label="Display name" class="profile-input t-title-lg text-white">
              <input id="profile-handle" type="text" value="${escapeHtml(profile.handle)}" aria-label="Username handle" class="profile-input t-body-sm text-muted">
              <button type="button" id="ob-status-btn" class="flex items-center gap-sm" style="padding-top:4px;width:fit-content;">
                <span class="dot-indicator" style="width:8px;height:8px;background-color:${profile.status === 'Training' ? 'var(--vermilion-coral)' : 'var(--available-green)'};"></span>
                <span class="t-label-sm text-muted">${escapeHtml(profile.status || 'Available')}</span>
              </button>
            </div>
          </article>
        </section>

        <section class="flex flex-col gap-md" aria-labelledby="tracking-heading">
          <h2 id="tracking-heading" class="t-title-md text-white">What are you tracking?</h2>
          <div class="grid-2" id="focus-grid">
            ${FOCUS_OPTIONS.map((opt) => {
              const selected = focuses.has(opt.id);
              return `
                <button type="button" data-focus-card="${opt.id}" aria-pressed="${selected}" class="focus-card">
                  <img src="${opt.img}" alt="" aria-hidden="true">
                  <div class="focus-card-scrim" aria-hidden="true"></div>
                  <div class="relative flex justify-end w-full" style="z-index:2;">
                    <span class="check-badge ${selected ? 'checked' : ''}">
                      ${selected ? icon('check', 15) : ''}
                    </span>
                  </div>
                  <span class="relative t-title-md ${selected ? 'text-white' : 'text-muted'}" style="z-index:2;line-height:1.25;">
                    ${escapeHtml(opt.label)}
                  </span>
                </button>
              `;
            }).join('')}
          </div>
        </section>

        <section class="flex flex-col gap-md" aria-labelledby="privacy-heading">
          <h2 id="privacy-heading" class="t-title-md text-white">Who can see your daily updates?</h2>
          <div role="tablist" aria-label="Daily updates visibility" class="segmented-bar">
            ${PRIVACY_TABS.map((tab) => {
              const active = (profile.privacy || 'friends') === tab.id;
              return `
                <button role="tab" type="button" data-privacy-tab="${tab.id}" aria-selected="${active}" class="segmented-tab">
                  ${escapeHtml(tab.label)}
                </button>
              `;
            }).join('')}
          </div>
        </section>
      </div>

      <footer class="flex flex-col items-center gap-md" style="padding-top:8px;">
        <button type="button" data-action="continue-step-2" class="btn-primary btn-lg">Continue</button>
        ${
          store.authUser && !store.authUser.isGuest
            ? `<p class="t-body-sm text-muted" style="text-align:center;">
                Signed in as ${escapeHtml(store.authUser.email || profile.name)} · <button type="button" data-action="switch-account" class="text-coral" style="font-weight:500;">Switch account</button>
               </p>`
            : `<p class="t-body-sm text-muted" style="text-align:center;">
                Already have an account? <button type="button" data-action="open-login" class="text-coral" style="font-weight:500;">Log in</button>
               </p>`
        }
      </footer>
    </main>
  `;
}

export function bindOnboardingView(container) {
  const profile = store.state.profile;

  container.querySelector('[data-action="skip-onboarding"]')?.addEventListener('click', async () => {
    await store.updateProfile({ onboardingComplete: true, onboardingStep: 2 });
    router.navigate('#/today');
  });

  container.querySelector('[data-action="open-login"]')?.addEventListener('click', () => {
    openLoginModal();
  });

  container.querySelector('[data-action="switch-account"]')?.addEventListener('click', async () => {
    await store.signOutUser();
    router.navigate('#/login');
  });

  container.querySelector('[data-action="goto-step-2"]')?.addEventListener('click', async () => {
    await store.updateProfile({ onboardingStep: 2 });
  });

  container.querySelector('[data-action="step-back"]')?.addEventListener('click', async () => {
    const cur = profile.onboardingStep || 2;
    if (cur <= 1) {
      router.navigate('#/today');
    } else if (cur === 2 && profile.onboardingComplete) {
      router.navigate('#/today');
    } else {
      await store.updateProfile({ onboardingStep: cur - 1 });
    }
  });

  // Step 2 bindings
  const nameInput = container.querySelector('#profile-name');
  const handleInput = container.querySelector('#profile-handle');
  if (nameInput) {
    nameInput.addEventListener('change', () => {
      const val = nameInput.value.trim();
      if (val) store.updateProfile({ name: val });
    });
  }
  if (handleInput) {
    handleInput.addEventListener('change', () => {
      let val = handleInput.value.trim();
      if (val && !val.startsWith('@')) val = `@${val}`;
      if (val) store.updateProfile({ handle: val });
    });
  }

  const avatarBtn = container.querySelector('#ob-avatar-btn');
  if (avatarBtn) {
    avatarBtn.addEventListener('click', () => {
      openAvatarPickerModal();
    });
  }

  container.querySelector('#ob-status-btn')?.addEventListener('click', async () => {
    const idx = STATUS_CYCLE.indexOf(profile.status || 'Available');
    const next = STATUS_CYCLE[(idx + 1) % STATUS_CYCLE.length];
    await store.updateProfile({ status: next });
  });

  container.querySelectorAll('[data-focus-card]').forEach((card) => {
    card.addEventListener('click', async () => {
      const id = card.getAttribute('data-focus-card');
      const next = new Set(profile.focuses || []);
      if (next.has(id)) {
        if (next.size > 1) next.delete(id);
      } else {
        next.add(id);
      }
      await store.updateProfile({ focuses: Array.from(next) });
    });
  });

  container.querySelectorAll('[data-privacy-tab]').forEach((tab) => {
    tab.addEventListener('click', async () => {
      const id = tab.getAttribute('data-privacy-tab');
      await store.updateProfile({ privacy: id });
    });
  });

  container.querySelector('[data-action="continue-step-2"]')?.addEventListener('click', async () => {
    const nameVal = nameInput?.value.trim() || profile.name;
    let handleVal = handleInput?.value.trim() || profile.handle;
    if (!handleVal.startsWith('@')) handleVal = `@${handleVal}`;
    await store.updateProfile({
      name: nameVal,
      handle: handleVal,
      onboardingStep: 3,
    });
  });

  container.querySelector('[data-action="finish-onboarding"]')?.addEventListener('click', async () => {
    const kcal = Number(container.querySelector('#ob-kcal')?.value || profile.targets.kcal);
    const protein = Number(container.querySelector('#ob-protein')?.value || profile.targets.protein);
    const waterLiters = Number(container.querySelector('#ob-water')?.value || profile.targets.waterLiters);
    const pagesGoal = Number(container.querySelector('#ob-pages')?.value || profile.targets.pagesGoal);
    await store.updateProfile({
      onboardingComplete: true,
      onboardingStep: 2,
      targets: { ...profile.targets, kcal, protein, waterLiters, pagesGoal },
    });
    showToast('Profile ready');
    router.navigate('#/today');
  });
}
