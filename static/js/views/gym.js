/** Screen 3: Active Workout Tracker + Gym Hub when idle. */

import { bindBottomDock, renderBottomDock } from '../components/bottomNav.js';
import {
  openAddExerciseModal,
  openCreateTemplateModal,
  openExerciseHistoryModal,
  openFinishWorkoutModal,
} from '../components/modals.js';
import { showToast } from '../components/toast.js';
import { router } from '../router.js';
import { store } from '../store.js';
import {
  computeWorkoutVolume,
  escapeHtml,
  formatDurationClock,
  formatNumber,
  formatRestClock,
  icon,
  isSetPR,
  safeMediaUrl,
} from '../utils.js';

function renderActiveWorkoutView() {
  const active = store.state.workouts.activeWorkout;
  if (!active) return renderGymHubView();

  const exercises = active.exercises || [];
  const activeIdx = Math.min(Math.max(0, active.activeExerciseIndex || 0), Math.max(0, exercises.length - 1));
  const currentEx = exercises[activeIdx];
  const totalVol = computeWorkoutVolume(active);

  const isExPR = (ex) => (ex.sets || []).some((s) => isSetPR(s, ex));

  // Determine first incomplete set index for active row highlighting
  const firstIncompleteIdx = currentEx ? currentEx.sets.findIndex((s) => !s.done) : -1;
  const restRem = Math.max(0, active.restRemaining || 0);
  const restTotal = Math.max(15, active.restTotal || 120);
  const restPct = Math.min(100, Math.round((restRem / restTotal) * 100));

  return `
    <div style="padding:var(--space-lg) var(--space-xl) var(--space-xl);min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;justify-content:space-between;gap:var(--space-lg);">
      <!-- Live Workout Header -->
      <header class="page-sticky-header flex flex-col gap-md">
        <div class="flex items-center justify-between gap-md">
          <div class="flex items-center gap-sm min-w-0">
            <button type="button" data-action="minimize-workout" aria-label="Minimize workout" class="btn-icon" style="margin-left:-8px;">
              ${icon('keyboard_arrow_down', 24)}
            </button>
            <div class="flex flex-col min-w-0">
              <h1 class="t-headline-md text-white truncate">${escapeHtml(active.title)}</h1>
              <span data-live-workout-timer class="t-body-sm text-muted tabular-nums">${formatDurationClock(active.elapsedSeconds)}</span>
            </div>
          </div>

          <button type="button" data-action="finish-workout" class="btn-primary shrink-0">Finish</button>
        </div>

        <div class="flex items-center justify-between gap-sm">
          <span class="t-caption text-muted tabular-nums">
            Exercise ${activeIdx + 1} of ${exercises.length} · ${formatNumber(totalVol)} kg volume
          </span>

          <button type="button" data-action="toggle-share" aria-pressed="${active.shareToFriends}" class="share-pill">
            <span class="dot-indicator" style="background-color:${active.shareToFriends ? 'var(--vermilion-coral)' : 'var(--neutral-gray)'};"></span>
            <span class="t-caption ${active.shareToFriends ? 'text-white' : 'text-muted'}">Share to friends</span>
          </button>
        </div>
      </header>

      <div class="flex flex-col gap-lg flex-1">
        <!-- Active Exercise Card -->
        ${
          currentEx
            ? `
          <section aria-label="Active exercise">
            <article class="card flex flex-col gap-md">
              <div class="flex flex-col gap-xs">
                <div class="flex items-center justify-between gap-sm">
                  <h2 class="t-title-lg text-white">${escapeHtml(currentEx.name)}</h2>
                  <div class="flex items-center gap-sm shrink-0">
                    ${isExPR(currentEx) ? `<span class="t-label-sm text-coral">New PR</span>` : ''}
                    <button type="button" data-action="inspect-history" data-ex-name="${escapeHtml(currentEx.name)}" aria-label="Inspect exercise history" class="btn-icon" style="width:28px;height:28px;color:var(--neutral-gray);">
                      ${icon('bar_chart', 18)}
                    </button>
                  </div>
                </div>
                ${
                  currentEx.previousBest
                    ? `<p class="t-body-sm text-muted tabular-nums" style="margin:0;">Previous best: ${escapeHtml(currentEx.previousBest)}</p>`
                    : ''
                }
              </div>

              <!-- Set Table -->
              <div class="flex flex-col gap-sm">
                <div class="set-grid">
                  <span class="t-caption text-muted" style="text-align:center;">Set</span>
                  <span class="t-caption text-muted" style="text-align:center;">kg</span>
                  <span class="t-caption text-muted" style="text-align:center;">Reps</span>
                  <span class="t-caption text-muted" style="text-align:center;">Done</span>
                </div>

                ${currentEx.sets
                  .map((s, sIdx) => {
                    const isActive = !s.done && sIdx === firstIncompleteIdx;
                    const isSetPr = isSetPR(s, currentEx);
                    return `
                      <div class="set-grid ${isActive ? 'active-set' : ''}" data-set-idx="${sIdx}">
                        <span class="t-label-md ${isActive ? 'text-white' : 'text-muted'} tabular-nums" style="text-align:center;">${sIdx + 1}</span>
                        <div class="flex items-center justify-center gap-xs">
                          ${isSetPr ? `<span class="dot-indicator" style="background-color:var(--vermilion-coral);" title="Personal record"></span>` : ''}
                          <input type="number" step="0.5" min="0" inputmode="decimal" data-set-weight="${sIdx}" value="${s.weight}" aria-label="Set ${sIdx + 1} weight in kilograms" class="set-input tabular-nums" style="${!isActive && s.done ? 'border-color:transparent;background:transparent;color:' + (isSetPr ? '#FFFFFF' : '#8E8E93') : ''}">
                        </div>
                        <input type="number" min="1" inputmode="numeric" data-set-reps="${sIdx}" value="${s.reps}" aria-label="Set ${sIdx + 1} repetitions" class="set-input tabular-nums" style="${!isActive && s.done ? 'border-color:transparent;background:transparent;color:' + (isSetPr ? '#FFFFFF' : '#8E8E93') : ''}">
                        <div class="flex justify-center">
                          <button type="button" data-set-check="${sIdx}" aria-pressed="${s.done}" aria-label="Mark set ${sIdx + 1} complete" class="set-check-btn ${s.done ? 'done' : ''}">
                            ${s.done ? icon('check', 14) : ''}
                          </button>
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>

              <button type="button" data-action="add-set" class="t-label-md text-muted" style="padding:6px 0;text-align:center;">
                + Add set
              </button>
            </article>
          </section>
        `
            : ''
        }

        <!-- Other Exercises in Routine -->
        <section class="flex flex-col gap-sm" aria-label="Other exercises">
          ${exercises
            .map((ex, idx) => {
              if (idx === activeIdx) return '';
              const doneCnt = (ex.sets || []).filter((s) => s.done).length;
              const totalCnt = (ex.sets || []).length;
              const sampleWeight = ex.sets?.[0]?.weight ?? 0;
              const sub =
                doneCnt === totalCnt && totalCnt > 0
                  ? `${doneCnt} of ${totalCnt} sets complete`
                  : ex.note
                    ? `${totalCnt} sets · ${ex.note}`
                    : `${totalCnt} sets · ${sampleWeight} kg`;
              return `
                <button type="button" data-select-ex="${idx}" class="card card-interactive flex items-center justify-between" style="padding:12px 16px;border-radius:16px;">
                  <div class="flex flex-col gap-xs min-w-0">
                    <div class="flex items-center gap-sm">
                      <span class="t-title-md ${doneCnt === totalCnt && totalCnt > 0 ? 'text-muted' : 'text-white'} truncate">${escapeHtml(ex.name)}</span>
                      ${doneCnt === totalCnt && totalCnt > 0 ? `<span class="text-green inline-flex">${icon('check_circle', 15, '', true)}</span>` : ''}
                    </div>
                    <span class="t-body-sm text-muted tabular-nums">${escapeHtml(sub)}</span>
                  </div>
                  <span class="text-muted inline-flex shrink-0">${icon('chevron_right', 20)}</span>
                </button>
              `;
            })
            .join('')}

          <button type="button" data-action="add-exercise" class="dashed-create-card" style="padding:12px;">
            <span class="t-label-md text-white">+ Add exercise</span>
          </button>
        </section>
      </div>

      <!-- Floating Rest Timer Bar -->
      <aside aria-label="Rest timer" style="position:sticky;bottom:16px;z-index:20;">
        <div class="rest-bar">
          <div data-live-rest-bar class="rest-progress" style="width:${restPct}%;"></div>

          <div class="flex items-baseline gap-sm">
            <span class="t-label-sm text-muted">Rest</span>
            <span data-live-rest-timer class="t-title-lg text-white tabular-nums">${formatRestClock(restRem)}</span>
          </div>

          <div class="flex items-center gap-xs">
            <button type="button" data-action="rest-minus" class="btn-secondary tabular-nums" style="padding:5px 10px;font-size:12px;">-15s</button>
            <button type="button" data-action="rest-plus" class="btn-secondary tabular-nums" style="padding:5px 10px;font-size:12px;">+15s</button>
            <button type="button" data-action="rest-skip" class="t-label-md text-white" style="padding:5px 8px;">${restRem > 0 ? 'Skip' : 'Reset'}</button>
          </div>
        </div>
      </aside>
    </div>
  `;
}

function renderGymHubView() {
  const { workouts } = store.state;
  const templates = workouts.templates || [];
  const primary = templates.find((t) => t.id === workouts.scheduledTemplateId) || templates[0];
  const history = workouts.history || [];

  return `
    <main class="screen-main compact-gap">
      <header class="page-sticky-header flex items-center justify-between gap-md">
        <h1 class="t-headline-lg text-white">Gym</h1>
        <button type="button" data-action="new-template" class="btn-primary shrink-0">+ New split</button>
      </header>

      <!-- Featured / Scheduled Split -->
      <section aria-label="Today's split">
        <article class="hero-card">
          <img src="${escapeHtml(safeMediaUrl(primary?.image) || '/assets/workouts/bench_hero.png')}" alt="${escapeHtml(primary?.title || 'Workout')}">
          <div class="hero-scrim" aria-hidden="true"></div>
          <div class="relative flex items-center justify-between" style="z-index:2;">
            <span class="pill-overlay t-label-sm">Scheduled today · ${primary?.estimatedMinutes || 55} min</span>
          </div>
          <div class="relative flex items-end justify-between gap-md" style="z-index:2;">
            <div class="flex flex-col gap-xs min-w-0">
              <h2 class="t-headline-md text-white">${escapeHtml(primary?.title || 'Upper Body Push')}</h2>
              <p class="t-body-sm text-muted truncate">${escapeHtml(primary?.subtitle || '')}</p>
            </div>
            <button type="button" data-start-tpl="${escapeHtml(primary?.id)}" class="btn-primary shrink-0">
              ${icon('play_arrow', 18, '', true)}
              <span>Start</span>
            </button>
          </div>
        </article>
      </section>

      <!-- Saved Splits -->
      <section class="flex flex-col gap-sm" aria-label="Saved splits">
        <h2 class="t-title-md text-white">Your splits</h2>
        <div class="flex flex-col gap-sm">
          ${templates
            .map(
              (tpl) => {
                const isSched = tpl.id === primary?.id;
                return `
              <div class="card flex items-center justify-between gap-md" style="padding:14px 16px;">
                <div class="flex flex-col gap-xs min-w-0">
                  <div class="flex items-center gap-xs">
                    <span class="t-title-md text-white truncate">${escapeHtml(tpl.title)}</span>
                    ${isSched ? `<span class="t-caption text-coral shrink-0">Up next</span>` : ''}
                  </div>
                  <span class="t-caption text-muted truncate">${tpl.exercises.length} exercises · ~${tpl.estimatedMinutes} min</span>
                </div>
                <div class="flex items-center gap-xs shrink-0">
                  ${!isSched ? `<button type="button" data-schedule-tpl="${escapeHtml(tpl.id)}" class="t-caption text-muted" style="padding:6px 8px;">Set next</button>` : ''}
                  ${!tpl.isGeneral ? `<button type="button" data-delete-tpl="${escapeHtml(tpl.id)}" aria-label="Delete custom split" class="btn-icon text-muted" style="width:28px;height:28px;">${icon('trash', 14)}</button>` : ''}
                  <button type="button" data-start-tpl="${escapeHtml(tpl.id)}" class="btn-secondary shrink-0">Start</button>
                </div>
              </div>
            `;
              }
            )
            .join('')}
        </div>
      </section>

      <!-- Recent History -->
      <section class="flex flex-col gap-sm" aria-label="Recent workouts">
        <h2 class="t-title-md text-white">Recent sessions</h2>
        <div class="flex flex-col gap-sm">
          ${
            history.length === 0
              ? `<article class="card flex flex-col gap-xs" style="padding:14px 16px;"><span class="t-title-md text-white">No sessions logged yet</span><span class="t-caption text-muted">Start a split above and mark sets complete to build your training log and PRs.</span></article>`
              : history
                  .map(
                    (h) => `
              <article class="card flex flex-col gap-sm" style="padding:14px 16px;">
                <div class="flex items-center justify-between gap-sm">
                  <div class="flex flex-col">
                    <span class="t-title-md text-white">${escapeHtml(h.title)}</span>
                    <span class="t-caption text-muted tabular-nums">${escapeHtml(h.date)} · ${Math.round((h.durationSeconds || 0) / 60)} min</span>
                  </div>
                  <div class="flex items-center gap-sm">
                    ${h.prs > 0 ? `<span class="t-label-sm text-coral">${h.prs} PR</span>` : ''}
                    <span class="t-label-sm text-white tabular-nums">${formatNumber(h.volumeKg)} kg</span>
                  </div>
                </div>
                <div class="flex flex-col gap-xs">
                  ${(h.exercises || [])
                    .slice(0, 3)
                    .map(
                      (ex) => `
                      <span class="t-caption text-muted tabular-nums">
                        ${escapeHtml(ex.name)} · ${ex.sets.map((s) => `${s.weight}×${s.reps}`).join(', ')}
                      </span>
                    `
                    )
                    .join('')}
                </div>
              </article>
            `
                  )
                  .join('')
          }
        </div>
      </section>
    </main>
    ${renderBottomDock('gym')}
  `;
}

export function renderGymView(isActiveRoute = false) {
  if (isActiveRoute || store.state.workouts.activeWorkout) {
    return renderActiveWorkoutView();
  }
  return renderGymHubView();
}

export function bindGymView(container, isActiveRoute = false) {
  const active = store.state.workouts.activeWorkout;
  if (!isActiveRoute && !active) {
    bindBottomDock(container);
    container.querySelector('[data-action="new-template"]')?.addEventListener('click', () => {
      openCreateTemplateModal();
    });
    container.querySelectorAll('[data-schedule-tpl]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await store.scheduleTemplate(btn.getAttribute('data-schedule-tpl'));
        showToast('Scheduled split updated');
      });
    });
    container.querySelectorAll('[data-delete-tpl]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await store.deleteTemplate(btn.getAttribute('data-delete-tpl'));
        showToast('Custom split deleted');
      });
    });
    container.querySelectorAll('[data-start-tpl]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const tplId = btn.getAttribute('data-start-tpl');
        await store.startWorkout(tplId, false);
        router.navigate('#/gym/active');
      });
    });
    return;
  }

  if (!active) return;
  const exercises = active.exercises || [];
  const activeIdx = Math.min(Math.max(0, active.activeExerciseIndex || 0), Math.max(0, exercises.length - 1));
  const currentEx = exercises[activeIdx];

  container.querySelector('[data-action="minimize-workout"]')?.addEventListener('click', () => {
    store.scheduleActiveWorkoutSync();
    router.navigate('#/today');
  });

  container.querySelector('[data-action="finish-workout"]')?.addEventListener('click', () => {
    openFinishWorkoutModal();
  });

  container.querySelector('[data-action="toggle-share"]')?.addEventListener('click', () => {
    active.shareToFriends = !active.shareToFriends;
    store.scheduleActiveWorkoutSync();
    store.notify('state');
  });

  container.querySelector('[data-action="inspect-history"]')?.addEventListener('click', (e) => {
    const name = e.currentTarget.getAttribute('data-ex-name');
    if (name) openExerciseHistoryModal(name);
  });

  if (currentEx) {
    container.querySelectorAll('[data-set-weight]').forEach((input) => {
      input.addEventListener('input', () => {
        const idx = Number(input.getAttribute('data-set-weight'));
        currentEx.sets[idx].weight = parseFloat(input.value || '0') || 0;
        store.scheduleActiveWorkoutSync();
      });
    });

    container.querySelectorAll('[data-set-reps]').forEach((input) => {
      input.addEventListener('input', () => {
        const idx = Number(input.getAttribute('data-set-reps'));
        currentEx.sets[idx].reps = Math.max(0, parseInt(input.value || '0', 10) || 0);
        store.scheduleActiveWorkoutSync();
      });
    });

    container.querySelectorAll('[data-set-check]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-set-check'));
        const set = currentEx.sets[idx];
        set.done = !set.done;
        if (set.done) {
          active.restTotal = 120;
          active.restRemaining = 90;
          if (isSetPR(set, currentEx)) {
            showToast(`New PR on ${currentEx.name}!`, 'coral');
          }
        }
        store.scheduleActiveWorkoutSync();
        store.notify('state');
      });
    });

    container.querySelector('[data-action="add-set"]')?.addEventListener('click', () => {
      const last = currentEx.sets[currentEx.sets.length - 1] || { weight: 20, reps: 10 };
      currentEx.sets.push({
        id: `${currentEx.id}-s${Date.now()}`,
        weight: last.weight,
        reps: last.reps,
        done: false,
      });
      store.scheduleActiveWorkoutSync();
      store.notify('state');
    });
  }

  container.querySelectorAll('[data-select-ex]').forEach((btn) => {
    btn.addEventListener('click', () => {
      active.activeExerciseIndex = Number(btn.getAttribute('data-select-ex'));
      store.scheduleActiveWorkoutSync();
      store.notify('state');
    });
  });

  container.querySelector('[data-action="add-exercise"]')?.addEventListener('click', () => {
    openAddExerciseModal(({ name, setsCount, weight, reps }) => {
      const sets = Array.from({ length: setsCount }, (_, i) => ({
        id: `ex-${Date.now()}-s${i + 1}`,
        weight,
        reps,
        done: false,
      }));
      active.exercises.push({
        id: `ex-${Date.now()}`,
        name,
        previousBest: '',
        bestVolumeScore: 0,
        sets,
      });
      active.activeExerciseIndex = active.exercises.length - 1;
      store.scheduleActiveWorkoutSync();
      store.notify('state');
      showToast(`Added ${name}`);
    });
  });

  container.querySelector('[data-action="rest-minus"]')?.addEventListener('click', () => {
    active.restRemaining = Math.max(0, (active.restRemaining || 0) - 15);
    store.scheduleActiveWorkoutSync();
    store.notify('tick');
  });

  container.querySelector('[data-action="rest-plus"]')?.addEventListener('click', () => {
    const next = Math.min(300, (active.restRemaining || 0) + 15);
    active.restRemaining = next;
    active.restTotal = Math.max(active.restTotal || 120, next);
    store.scheduleActiveWorkoutSync();
    store.notify('tick');
  });

  container.querySelector('[data-action="rest-skip"]')?.addEventListener('click', () => {
    if ((active.restRemaining || 0) > 0) {
      active.restRemaining = 0;
    } else {
      active.restTotal = 120;
      active.restRemaining = 90;
    }
    store.scheduleActiveWorkoutSync();
    store.notify('tick');
  });
}
