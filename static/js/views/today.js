/** Screen 2: Today Home Dashboard. */

import { bindBottomDock, renderBottomDock } from '../components/bottomNav.js';
import { openProfileSettingsModal } from '../components/modals.js';
import { showToast } from '../components/toast.js';
import { router } from '../router.js';
import { store } from '../store.js';
import {
  computeNutritionTotals,
  computeWorkoutVolume,
  escapeHtml,
  formatDurationClock,
  formatHeaderDate,
  formatNumber,
  getDayKeys,
  icon,
  renderAvatarHtml,
  safeMediaUrl,
} from '../utils.js';

export function renderTodayView() {
  const { profile, nutrition, workouts, trackers, friends } = store.state;
  const todayKey = getDayKeys().today;
  const todayData = nutrition.days[todayKey] || { waterLiters: 0, meals: [] };
  const macros = computeNutritionTotals(todayData);
  const targetKcal = Number(profile.targets.kcal || 2200);
  const pctKcal = Math.min(1, macros.kcal / Math.max(1, targetKcal));
  const ringCircumference = 125.66;
  const dashOffset = (ringCircumference * (1 - pctKcal)).toFixed(1);

  const waterLiters = Number(todayData.waterLiters || 0);
  const waterTarget = Number(profile.targets.waterLiters || 3.0);
  const waterPct = Math.min(100, Math.round((waterLiters / Math.max(0.1, waterTarget)) * 100));

  const activeWorkout = workouts.activeWorkout;
  const scheduledTpl =
    workouts.templates.find((t) => t.id === workouts.scheduledTemplateId) ||
    workouts.templates[0] || {
      id: 'tpl-push',
      title: 'Upper Body Push',
      subtitle: 'Bench Press, Incline DB, Triceps & Shoulders',
      estimatedMinutes: 50,
      image: '/assets/workouts/bench_hero.png',
    };
  const activeVol = activeWorkout ? computeWorkoutVolume(activeWorkout) : 0;

  const habits = trackers.habits || [];
  const doneHabitsCount = habits.filter((h) => h.done).length;
  const visibleFriends = (friends || []).filter((f) => f.isFriend).slice(0, 4);

  return `
    <main class="screen-main">
      <!-- Top Bar -->
      <header class="page-sticky-header flex items-center justify-between gap-md">
        <div class="flex flex-col">
          <span class="t-label-sm text-muted">${escapeHtml(formatHeaderDate())}</span>
          <h1 class="t-headline-lg text-white">Today</h1>
        </div>

        <div class="flex items-center gap-sm">
          <button type="button" data-action="open-trackers-streak" class="streak-pill" title="Current streak">
            <span class="text-coral inline-flex">${icon('local_fire_department', 15, '', true)}</span>
            <span class="t-label-md text-white tabular-nums">${profile.stats?.streakDays ?? 0}d</span>
          </button>
          <button type="button" data-action="open-profile-settings" aria-label="Edit profile and targets" style="border-radius:9999px;">
            ${renderAvatarHtml(profile.avatar, profile.name, 'header-avatar')}
          </button>
        </div>
      </header>

      <!-- Friends Today Strip -->
      <section aria-label="Friends today">
        ${
          visibleFriends.length === 0
            ? `<a href="#/friends" class="card flex items-center justify-between gap-sm" style="padding:12px 16px;">
                <div class="flex flex-col">
                  <span class="t-label-md text-white">No friends connected yet</span>
                  <span class="t-caption text-muted">Connect with training partners on Represent</span>
                </div>
                <span class="t-label-sm text-coral shrink-0">Friends ›</span>
              </a>`
            : `<div class="grid-4">
                ${visibleFriends
                  .map(
                    (f) => `
                  <button type="button" data-open-friend="${escapeHtml(f.id)}" class="friend-strip-btn">
                    ${renderAvatarHtml(f.avatar, f.name, `friend-ring ${f.ringColor === 'coral' ? 'coral' : ''}`)}
                    <div class="flex flex-col items-center">
                      <span class="t-label-sm text-white" style="line-height:1.25;">${escapeHtml(f.firstName)}</span>
                      <span class="t-caption text-muted" style="line-height:1.25;">${escapeHtml(f.shortStatus)}</span>
                    </div>
                  </button>
                `
                  )
                  .join('')}
              </div>`
        }
      </section>

      <!-- Hero Workout Card -->
      <section aria-label="Scheduled workout">
        <article class="hero-card">
          <img src="${escapeHtml(safeMediaUrl(scheduledTpl?.image) || '/assets/workouts/bench_hero.png')}" alt="Gym bench and barbell">
          <div class="hero-scrim" aria-hidden="true"></div>

          <div class="relative flex items-center justify-between" style="z-index:2;">
            ${
              activeWorkout
                ? `<span class="pill-overlay t-label-sm">
                    <span class="dot-indicator" style="background-color:var(--vermilion-coral);"></span>
                    <span>In progress · <span class="tabular-nums" data-live-workout-timer>${formatDurationClock(activeWorkout.elapsedSeconds)}</span></span>
                   </span>`
                : `<span class="pill-overlay t-label-sm">Up next · ${scheduledTpl.estimatedMinutes} min</span>`
            }
          </div>

          <div class="relative flex items-end justify-between gap-md" style="z-index:2;">
            <div class="flex flex-col gap-xs min-w-0">
              <h2 class="t-headline-md text-white" style="line-height:1.2;">
                ${escapeHtml(activeWorkout ? activeWorkout.title : scheduledTpl.title)}
              </h2>
              <p class="t-body-sm text-muted truncate">
                ${
                  activeWorkout
                    ? `${formatNumber(activeVol)} kg volume logged`
                    : escapeHtml(scheduledTpl.subtitle)
                }
              </p>
            </div>

            <button type="button" data-action="hero-workout-btn" class="btn-primary shrink-0">
              ${icon('play_arrow', 18, '', true)}
              <span>${activeWorkout ? 'Resume' : 'Start'}</span>
            </button>
          </div>
        </article>
      </section>

      <!-- 2-Column Bento Row: Nutrition & Water -->
      <section aria-label="Daily nutrition and hydration" class="grid-2">
        <button type="button" data-action="goto-nutrition" class="bento-tile card-interactive">
          <div class="flex items-center justify-between w-full">
            <h2 class="t-title-md text-white">Nutrition</h2>
          </div>

          <div class="flex items-center gap-md w-full">
            <svg width="48" height="48" viewBox="0 0 48 48" class="shrink-0" style="transform:rotate(-90deg);" role="img" aria-label="${macros.kcal} of ${targetKcal} kilocalories consumed">
              <circle cx="24" cy="24" r="20" fill="none" stroke="#2A2A2A" stroke-width="4"></circle>
              <circle cx="24" cy="24" r="20" fill="none" stroke="${macros.kcal > targetKcal ? '#FF4D2E' : '#FFFFFF'}" stroke-width="4" stroke-linecap="round" stroke-dasharray="${ringCircumference}" stroke-dashoffset="${dashOffset}"></circle>
            </svg>
            <div class="flex flex-col min-w-0">
              <span class="t-title-lg text-white tabular-nums" style="line-height:1.2;">${formatNumber(macros.kcal)}</span>
              <span class="t-caption text-muted tabular-nums">/ ${formatNumber(targetKcal)} kcal</span>
            </div>
          </div>

          <p class="t-caption text-muted tabular-nums" style="margin:0;">
            P ${macros.protein}g · C ${macros.carbs}g · F ${macros.fats}g
          </p>
        </button>

        <article class="bento-tile">
          <div class="water-fill" style="height:${waterPct}%;" aria-hidden="true"></div>
          <div class="relative flex items-center justify-between" style="z-index:2;">
            <h2 class="t-title-md text-white">Water</h2>
            ${
              waterLiters > 0
                ? `<button type="button" data-action="sub-water" aria-label="Decrease water by 250 ml" class="t-caption text-muted" style="width:22px;height:22px;border-radius:9999px;background:var(--charcoal-thumb);border:1px solid var(--soft-border);display:inline-flex;align-items:center;justify-content:center;">−</button>`
                : ''
            }
          </div>

          <div class="relative flex items-baseline gap-xs" style="z-index:2;">
            <span class="t-title-lg text-white tabular-nums">${waterLiters.toFixed(2)} L</span>
            <span class="t-caption text-muted tabular-nums">/ ${waterTarget.toFixed(1)} L</span>
          </div>

          <button type="button" data-action="add-water" class="btn-secondary relative w-full" style="z-index:2;padding:8px 12px;">
            <span class="t-label-sm text-white tabular-nums">+ 250 ml</span>
          </button>
        </article>
      </section>

      <!-- Daily Habits Checklist -->
      <section class="flex flex-col gap-sm" aria-labelledby="habits-heading">
        <div class="flex items-center justify-between">
          <h2 id="habits-heading" class="t-title-md text-white">
            Daily habits · <span class="text-muted tabular-nums">${doneHabitsCount} of ${habits.length}</span>
          </h2>
          <a href="#/trackers" class="t-caption text-muted">View all ›</a>
        </div>

        <div class="habit-list-card">
          ${
            habits.length === 0
              ? `<div style="padding:14px 16px;" class="flex items-center justify-between gap-sm">
                  <span class="t-body-sm text-muted">No daily habits yet</span>
                  <a href="#/trackers" class="t-label-sm text-coral">+ Add habit</a>
                </div>`
              : habits
                  .map(
                    (h) => `
              <button type="button" data-toggle-habit="${escapeHtml(h.id)}" aria-pressed="${h.done}" class="habit-row">
                <span class="habit-circle ${h.done ? 'done' : ''}">
                  ${h.done ? icon('check', 13) : ''}
                </span>
                <span class="t-body-md ${h.done ? 'text-muted' : 'text-white'}">${escapeHtml(h.title)}</span>
              </button>
            `
                  )
                  .join('')
          }
        </div>
      </section>
    </main>
    ${renderBottomDock('today')}
  `;
}

export function bindTodayView(container) {
  bindBottomDock(container);

  container.querySelector('[data-action="open-profile-settings"]')?.addEventListener('click', () => {
    openProfileSettingsModal();
  });

  container.querySelector('[data-action="open-trackers-streak"]')?.addEventListener('click', () => {
    router.navigate('#/trackers');
  });

  container.querySelectorAll('[data-open-friend]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const fid = btn.getAttribute('data-open-friend');
      store.ui.friendProfileTab = 'routine';
      router.navigate(`#/friend/${encodeURIComponent(fid)}`);
    });
  });

  container.querySelector('[data-action="hero-workout-btn"]')?.addEventListener('click', async () => {
    if (!store.state.workouts.activeWorkout) {
      await store.startWorkout(store.state.workouts.scheduledTemplateId, false);
    }
    router.navigate('#/gym/active');
  });

  container.querySelector('[data-action="goto-nutrition"]')?.addEventListener('click', () => {
    store.ui.selectedDateIso = getDayKeys().today;
    router.navigate('#/nutrition');
  });

  container.querySelector('[data-action="add-water"]')?.addEventListener('click', async () => {
    await store.updateWater(0.25, getDayKeys().today);
  });

  container.querySelector('[data-action="sub-water"]')?.addEventListener('click', async () => {
    await store.updateWater(-0.25, getDayKeys().today);
  });

  container.querySelectorAll('[data-toggle-habit]').forEach((row) => {
    row.addEventListener('click', async () => {
      const id = row.getAttribute('data-toggle-habit');
      await store.toggleHabit(id);
      const habit = store.state.trackers.habits.find((h) => h.id === id);
      if (habit?.done) showToast(`${habit.title} logged`);
    });
  });
}
