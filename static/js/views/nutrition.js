/** Screen 1: Recreated Nutrition Dashboard (based on food acti+cal measure+ prog.png). */

import { bindBottomDock, renderBottomDock } from '../components/bottomNav.js';
import {
  openCoachAskModal,
  openEditNutritionGoalsModal,
  openSavedMealsModal,
} from '../components/modals.js';
import { showToast } from '../components/toast.js';
import { router } from '../router.js';
import { store } from '../store.js';
import {
  computeNutritionTotals,
  escapeHtml,
  formatNumber,
  getGreeting,
  getWeekDays,
  icon,
  renderAvatarHtml,
  safeMediaUrl,
} from '../utils.js';

function buildImmediateCoachNotes(totals, targets, objective, streakDays) {
  const goalKcal = Number(targets.kcal || 2200);
  const goalP = Number(targets.protein || 160);
  const goalC = Number(targets.carbs || 210);
  const goalF = Number(targets.fats || 65);

  const remKcal = goalKcal - totals.kcal;
  const remP = goalP - totals.protein;
  const remC = goalC - totals.carbs;
  const remF = goalF - totals.fats;
  const pctKcal = Math.round((totals.kcal / Math.max(1, goalKcal)) * 100);

  const notes = [];
  if (totals.kcal === 0) {
    notes.push(`Fresh day for your ${objective} goal — aim for 30g+ protein in your first meal.`);
  } else if (remP > 20) {
    notes.push(
      `You've hit ${pctKcal}% of calories with ${remP}g protein still left — aim for a high-protein meal like chicken, paneer, or eggs.`
    );
  } else if (remKcal >= 0) {
    notes.push(
      `Strong protein pacing (${totals.protein}/${goalP}g). You have ${formatNumber(remKcal)} kcal left today.`
    );
  } else {
    notes.push(
      `You're ${formatNumber(Math.abs(remKcal))} kcal over today's target — keep later snacks light.`
    );
  }

  if (remF < 0) {
    notes.push(`Fats are ${Math.abs(remF)}g over target today; keep your next meal low-oil and protein-focused.`);
  } else if (remC < 0) {
    notes.push(`Carbs are ${Math.abs(remC)}g over target; favor lean protein and fibrous greens next.`);
  } else if (streakDays > 0) {
    notes.push(`${streakDays}-day logging streak active. Steady macro consistency beats perfection.`);
  } else {
    notes.push('Log meals across the week to build your nutrition streak.');
  }
  return notes;
}

function renderMacroCard({ label, consumed, target, colorVar, iconName, overWord }) {
  const diff = target - consumed;
  const isOver = diff < 0;
  const displayAmt = Math.abs(diff);
  const subText = isOver ? `${overWord} over` : `${overWord} left`;
  const pct = Math.min(1, consumed / Math.max(1, target));
  const circ = 125.66;
  const offset = (circ * (1 - pct)).toFixed(1);

  return `
    <article class="macro-card">
      <div class="flex flex-col items-center">
        <span class="t-title-md text-white tabular-nums" style="font-size:17px;">${displayAmt}g</span>
        <span class="t-caption ${isOver ? 'text-coral' : 'text-muted'}" style="margin-top:2px;">${escapeHtml(subText)}</span>
      </div>

      <div class="macro-ring-wrap">
        <svg width="52" height="52" viewBox="0 0 48 48" style="transform:rotate(-90deg);" role="img" aria-label="${escapeHtml(label)} ${consumed} of ${target} grams">
          <circle cx="24" cy="24" r="20" fill="none" stroke="#2A2A2A" stroke-width="4"></circle>
          <circle cx="24" cy="24" r="20" fill="none" stroke="${isOver ? 'var(--vermilion-coral)' : colorVar}" stroke-width="4" stroke-linecap="round" stroke-dasharray="${circ}" stroke-dashoffset="${offset}"></circle>
        </svg>
        <div class="macro-ring-icon" style="color:${colorVar};">
          ${icon(iconName, 17)}
        </div>
      </div>
    </article>
  `;
}

export function renderNutritionView() {
  const { profile, nutrition } = store.state;
  const selectedIso = store.getSelectedDateKey();
  const dayLabel = store.getDayLabel(selectedIso);
  const dayData = nutrition.days[selectedIso] || { waterLiters: 0, meals: [] };
  const totals = computeNutritionTotals(dayData);
  const t = profile.targets;

  const targetKcal = Number(t.kcal || 2158);
  const pctKcal = Math.min(1, totals.kcal / Math.max(1, targetKcal));
  const heroCirc = 169.65; // r = 27
  const heroOffset = (heroCirc * (1 - pctKcal)).toFixed(1);
  const diffKcal = targetKcal - totals.kcal;
  const objective = profile.goalObjective || 'Fat Loss';

  const weekDays = getWeekDays(store.ui.weekAnchorOffset || 0);
  const meals = dayData.meals || [];
  const visibleMeals = store.ui.showAllMeals ? meals : meals.slice(0, 4);

  // Coach insights: prefer server coachData for selected date, else live deterministic math
  const serverCoach = store.ui.coachData?.dateKey === selectedIso ? store.ui.coachData : null;
  const coachInsights = serverCoach?.insights?.length
    ? serverCoach.insights
    : buildImmediateCoachNotes(totals, t, objective, profile.stats?.streakDays ?? 0);
  const coachSourceLabel = serverCoach?.source === 'gemini' ? `Gemini · ${serverCoach.model}` : 'Goal Coach';
  const hasAlert = diffKcal < 0 || totals.fats > t.fats || totals.carbs > t.carbs;

  return `
    <main class="screen-main compact-gap">
      <!-- Header -->
      <header class="page-sticky-header flex items-center justify-between gap-sm">
        <div class="flex items-center gap-md min-w-0">
          <button type="button" data-action="edit-nutrition-goals" aria-label="Edit nutrition goals" style="border-radius:9999px;">
            ${renderAvatarHtml(profile.avatar, profile.name, 'header-avatar', 'width:40px;height:40px;')}
          </button>
          <div class="flex flex-col min-w-0">
            <span class="t-caption text-muted truncate">${escapeHtml(getGreeting())} · ${escapeHtml(profile.name)}</span>
            <h1 class="t-title-lg text-white truncate">Nutrition</h1>
          </div>
        </div>

        <div class="flex items-center gap-xs shrink-0">
          <button type="button" data-action="open-saved-meals" aria-label="Saved meals" class="btn-icon outlined" title="Saved meals">
            ${icon('bookmark', 18, '', (nutrition.savedMeals || []).length > 0)}
          </button>
          <button type="button" data-action="edit-nutrition-goals" aria-label="Nutrition goal settings" class="btn-icon outlined" style="position:relative;" title="Edit goals">
            ${icon('bell', 18)}
            ${hasAlert ? `<span style="position:absolute;top:7px;right:8px;width:6px;height:6px;border-radius:50%;background:var(--vermilion-coral);"></span>` : ''}
          </button>
        </div>
      </header>

      <!-- 7-Day Weekly Date Strip (S M T W T F S) -->
      <section aria-label="Weekly date selector">
        <div class="week-strip">
          ${weekDays
            .map((wd) => {
              const isSelected = wd.iso === selectedIso;
              const hasMeals = (nutrition.days[wd.iso]?.meals || []).length > 0;
              return `
                <button type="button" data-select-date="${wd.iso}" aria-pressed="${isSelected}" class="week-day-pill ${isSelected ? 'active' : ''}">
                  <span class="t-caption ${isSelected ? 'text-white' : 'text-muted'}">${wd.letter}</span>
                  <span class="t-label-md ${isSelected ? 'text-white' : 'text-muted'} tabular-nums" style="font-weight:${isSelected ? '700' : '500'};">${wd.dayNum}</span>
                  <span class="day-dot" style="opacity:${hasMeals ? '1' : '0'};"></span>
                </button>
              `;
            })
            .join('')}
        </div>
      </section>

      <!-- Today's Calories Hero Card -->
      <section aria-label="Daily calorie summary">
        <button type="button" data-action="edit-nutrition-goals" class="cal-hero-card">
          <div class="flex flex-col gap-xs min-w-0">
            <div class="flex items-baseline gap-xs flex-wrap">
              <span class="t-headline-lg text-white tabular-nums" style="font-size:30px;line-height:34px;">${formatNumber(totals.kcal)}</span>
              <span class="t-headline-md text-muted tabular-nums">/ ${formatNumber(targetKcal)}</span>
            </div>
            <div class="flex items-center gap-sm">
              <span class="t-body-sm text-muted">${escapeHtml(dayLabel)} Calories</span>
              <span class="t-caption ${diffKcal < 0 ? 'text-coral' : 'text-green'} tabular-nums">
                ${diffKcal >= 0 ? `${formatNumber(diffKcal)} left` : `${formatNumber(Math.abs(diffKcal))} over`}
              </span>
            </div>
          </div>

          <div class="cal-ring-wrap">
            <svg width="68" height="68" viewBox="0 0 64 64" style="transform:rotate(-90deg);" role="img" aria-label="${totals.kcal} of ${targetKcal} calories">
              <circle cx="32" cy="32" r="27" fill="none" stroke="#2A2A2A" stroke-width="5"></circle>
              <circle cx="32" cy="32" r="27" fill="none" stroke="${diffKcal < 0 ? 'var(--vermilion-coral)' : '#FFFFFF'}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${heroCirc}" stroke-dashoffset="${heroOffset}"></circle>
            </svg>
            <div class="cal-ring-center">
              ${icon('local_fire_department', 15, '', true)}
            </div>
          </div>
        </button>
      </section>

      <!-- 3-Column Macro Progress Cards -->
      <section aria-label="Macro progress" class="macro-cards-grid">
        ${renderMacroCard({
          label: 'Protein',
          consumed: totals.protein,
          target: Number(t.protein || 160),
          colorVar: 'var(--macro-blue)',
          iconName: 'drumstick',
          overWord: 'Protein',
        })}
        ${renderMacroCard({
          label: 'Carbs',
          consumed: totals.carbs,
          target: Number(t.carbs || 240),
          colorVar: 'var(--macro-amber)',
          iconName: 'wheat',
          overWord: 'Carbs',
        })}
        ${renderMacroCard({
          label: 'Fats',
          consumed: totals.fats,
          target: Number(t.fats || 65),
          colorVar: 'var(--macro-green)',
          iconName: 'apple',
          overWord: 'Fat',
        })}
      </section>

      <!-- AI Goal Notes & Daily Insights Card (Progressive Disclosure) -->
      <section aria-label="Nutrition goal coach">
        <article class="coach-card">
          <div class="flex items-center justify-between gap-sm">
            <div class="flex items-center gap-sm">
              <span class="coach-badge">
                <span class="text-green inline-flex">${icon('sparkles', 12)}</span>
                <span>${escapeHtml(coachSourceLabel)}</span>
              </span>
              <span class="t-caption text-muted">${escapeHtml(objective)}</span>
            </div>

            <div class="flex items-center gap-xs">
              <button type="button" data-action="refresh-coach" aria-label="Refresh insight" class="btn-icon text-muted" style="width:28px;height:28px;" title="Refresh Insight">
                ${icon('refresh', 14)}
              </button>
              <button type="button" data-action="toggle-coach-collapse" aria-expanded="${!store.ui.coachCollapsed}" aria-label="Toggle insights" class="btn-icon text-muted" style="width:28px;height:28px;">
                ${icon('keyboard_arrow_down', 16)}
              </button>
            </div>
          </div>

          ${
            !store.ui.coachCollapsed
              ? `
            <div class="flex flex-col gap-xs">
              ${coachInsights
                .map(
                  (line) => `
                <p class="t-body-sm text-muted" style="margin:0;line-height:1.45;">
                  ${escapeHtml(line)}
                </p>
              `
                )
                .join('')}
            </div>
            <div class="flex items-center justify-between gap-sm" style="padding-top:2px;">
              <button type="button" data-action="refresh-coach" class="t-caption text-white" style="font-weight:600;">Refresh Insight</button>
              <button type="button" data-action="ask-coach" class="btn-secondary" style="padding:4px 10px;font-size:11px;">Ask Nutrition Coach</button>
            </div>
          `
              : ''
          }
        </article>
      </section>

      <!-- Quick-Add Strip -->
      <section aria-label="Quick-add favorites">
        <div class="quick-add-strip">
          ${(nutrition.quickAdds || [])
            .map(
              (qa) => `
            <button type="button" data-quick-add="${escapeHtml(qa.id)}" class="quick-add-chip">
              + ${escapeHtml(qa.label)}
            </button>
          `
            )
            .join('')}
        </div>
      </section>

      <!-- Today's Meals Activity Feed -->
      <section class="flex flex-col gap-md" aria-labelledby="meals-heading">
        <div class="flex items-center justify-between gap-sm">
          <h2 id="meals-heading" class="t-title-md text-white">${escapeHtml(dayLabel)}'s Meals</h2>
          ${
            meals.length > 0
              ? `<button type="button" data-action="toggle-see-all" class="t-label-sm text-muted">${store.ui.showAllMeals ? 'Compact' : 'See All'}</button>`
              : `<button type="button" data-action="open-saved-meals" class="t-label-sm text-muted">Saved</button>`
          }
        </div>

        ${
          visibleMeals.length === 0
            ? `
          <div class="card flex flex-col items-center gap-sm" style="padding:24px;text-align:center;">
            <span class="t-title-md text-white">No meals logged for ${escapeHtml(dayLabel.toLowerCase())}</span>
            <span class="t-body-sm text-muted">Scan a plate, snap a food label, or type what you ate below.</span>
          </div>
        `
            : visibleMeals
                .map(
                  (meal) => `
              <button type="button" data-open-meal-breakdown="${escapeHtml(meal.id)}" class="meal-activity-card">
                ${
                  safeMediaUrl(meal.image)
                    ? `<img src="${escapeHtml(safeMediaUrl(meal.image))}" alt="${escapeHtml(meal.title)}" class="meal-activity-thumb">`
                    : `<div class="meal-activity-thumb">${escapeHtml(meal.emoji || '🍽️')}</div>`
                }
                <div class="flex flex-col gap-xs min-w-0 flex-1">
                  <div class="flex items-center justify-between gap-sm w-full">
                    <span class="t-title-md text-white truncate">${escapeHtml(meal.title)}</span>
                    <span class="t-caption text-muted shrink-0 tabular-nums">${escapeHtml(meal.time)}</span>
                  </div>

                  <span class="t-label-md text-white tabular-nums" style="font-weight:600;">+ ${formatNumber(meal.kcal)} Calories</span>

                  <div class="meal-macro-pills">
                    <span class="meal-macro-item tabular-nums">
                      <span style="color:var(--macro-blue);" class="inline-flex">${icon('drumstick', 12)}</span>
                      <span>${meal.protein} g</span>
                    </span>
                    <span class="meal-macro-item tabular-nums">
                      <span style="color:var(--macro-amber);" class="inline-flex">${icon('wheat', 12)}</span>
                      <span>${meal.carbs || 0} g</span>
                    </span>
                    <span class="meal-macro-item tabular-nums">
                      <span style="color:var(--macro-green);" class="inline-flex">${icon('apple', 12)}</span>
                      <span>${meal.fats || 0} g</span>
                    </span>
                  </div>
                </div>
              </button>
            `
                )
                .join('')
        }
      </section>

      <!-- Primary AI Scanner & Type Meal Entry -->
      <section class="nutrition-cta-bar" aria-label="Log or scan meal">
        <button type="button" data-action="launch-scanner" class="btn-primary" style="padding:13px 14px;">
          ${icon('scan_food', 18)}
          <span>Scan Food</span>
        </button>
        <button type="button" data-action="launch-type-meal" class="btn-secondary" style="padding:13px 14px;font-weight:600;">
          ${icon('type_meal', 18)}
          <span>Type Meal</span>
        </button>
      </section>
    </main>
    ${renderBottomDock('nutrition')}
  `;
}

export function bindNutritionView(container) {
  bindBottomDock(container);

  container.querySelectorAll('[data-select-date]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.ui.selectedDateIso = btn.getAttribute('data-select-date');
      store.ui.coachData = null;
      store.notify('state');
    });
  });

  container.querySelectorAll('[data-action="edit-nutrition-goals"]').forEach((btn) => {
    btn.addEventListener('click', () => openEditNutritionGoalsModal());
  });

  container.querySelectorAll('[data-action="open-saved-meals"]').forEach((btn) => {
    btn.addEventListener('click', () => openSavedMealsModal());
  });

  container.querySelectorAll('[data-action="refresh-coach"]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await store.refreshCoach();
        showToast('Insight refreshed');
      } catch (err) {
        showToast(err.message);
      }
    });
  });

  container.querySelector('[data-action="toggle-coach-collapse"]')?.addEventListener('click', () => {
    store.ui.coachCollapsed = !store.ui.coachCollapsed;
    store.notify('state');
  });

  container.querySelector('[data-action="ask-coach"]')?.addEventListener('click', () => {
    openCoachAskModal();
  });

  container.querySelector('[data-action="toggle-see-all"]')?.addEventListener('click', () => {
    store.ui.showAllMeals = !store.ui.showAllMeals;
    store.notify('state');
  });

  container.querySelectorAll('[data-quick-add]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const qaId = btn.getAttribute('data-quick-add');
      const qa = store.state.nutrition.quickAdds.find((x) => x.id === qaId);
      if (!qa) return;
      await store.addMeal({
        title: (qa.label || qa.title || 'Meal').split(' · ')[0],
        category: qa.mealType || qa.category || 'Quick log',
        kcal: qa.kcal,
        protein: qa.protein,
        carbs: qa.carbs,
        fats: qa.fats,
        totalWeightG: qa.totalWeightG || 180,
        emoji: qa.emoji || (qa.id === 'qa-coffee' ? '☕' : qa.id === 'qa-eggs' ? '🥚' : '🥤'),
        habitId: qa.habitId,
      });
      showToast(`Added ${(qa.label || qa.title || 'Meal').split(' · ')[0]}`);
    });
  });

  container.querySelectorAll('[data-open-meal-breakdown]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-open-meal-breakdown');
      const dayKey = store.getSelectedDateKey();
      const meal = (store.state.nutrition.days[dayKey]?.meals || []).find((m) => m.id === id);
      if (!meal) return;
      // Clone meal into pendingMealDraft with existingMealId so Screen 3 acts as live inspector/editor
      const draft = JSON.parse(JSON.stringify(meal));
      draft.existingMealId = meal.id;
      draft.mealName = meal.title;
      draft.calories = meal.kcal;
      draft.multiplier = 1;
      if (!draft.ingredients || draft.ingredients.length === 0) {
        draft.ingredients = [
          {
            name: meal.title,
            emoji: meal.emoji || '🍽️',
            grams: meal.totalWeightG || 200,
            percent: 100,
            calories: meal.kcal,
            protein: meal.protein,
            carbs: meal.carbs || 0,
            fats: meal.fats || 0,
          },
        ];
      }
      store.ui.pendingMealDraft = draft;
      router.navigate('#/nutrition/meal');
    });
  });

  container.querySelector('[data-action="launch-scanner"]')?.addEventListener('click', () => {
    store.ui.scannerMode = 'scan_food';
    router.navigate('#/nutrition/scan');
  });

  container.querySelector('[data-action="launch-type-meal"]')?.addEventListener('click', () => {
    store.ui.scannerMode = 'type_meal';
    router.navigate('#/nutrition/scan');
  });
}
