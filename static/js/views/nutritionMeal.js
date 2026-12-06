/** Screen 3: Scanned Meal Breakdown & Interactive Ingredient Petal View (nutri scanned.png). */

import { openAddIngredientModal } from '../components/modals.js';
import { showToast } from '../components/toast.js';
import { router } from '../router.js';
import { store } from '../store.js';
import { escapeHtml, formatNumber, icon, recomputeMealFromIngredients, safeMediaUrl } from '../utils.js';

const CATEGORIES = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];
const MULTIPLIERS = [0.5, 1, 1.5, 2];

let selectedPetalIndex = -1;

function getPetalCoords(index, count) {
  // Position up to 6 petals symmetrically around (158, 158) center of 316x316 stage
  const radius = count <= 3 ? 96 : 102;
  const angleDeg = -90 + (360 / Math.max(1, count)) * index;
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: Math.round(158 + radius * Math.cos(rad)),
    y: Math.round(158 + radius * Math.sin(rad)),
  };
}

export function renderNutritionMealView() {
  if (!store.ui.pendingMealDraft) {
    const qs = window.location.hash.split('?')[1] || '';
    const savedId = new URLSearchParams(qs).get('saved');
    if (savedId) {
      const found = (store.state.nutrition.savedMeals || []).find((s) => s.id === savedId);
      if (found) {
        store.ui.pendingMealDraft = {
          ...JSON.parse(JSON.stringify(found)),
          mealName: found.title,
          calories: found.kcal,
          multiplier: 1,
        };
      }
    }
  }
  const draft = store.ui.pendingMealDraft;
  if (!draft) {
    return `
      <main class="screen-main" style="justify-content:center;text-align:center;">
        <h1 class="t-headline-md text-white">No meal selected</h1>
        <p class="t-body-sm text-muted">Scan a food photo or pick a logged meal from Nutrition.</p>
        <a href="#/nutrition" class="btn-primary" style="align-self:center;">Back to Nutrition</a>
      </main>
    `;
  }

  recomputeMealFromIngredients(draft);
  const petals = (draft.ingredients || []).slice(0, 6);
  const isSaved = Boolean(draft.saved) ||
    (store.state.nutrition.savedMeals || []).some(
      (s) => s.title.toLowerCase() === (draft.mealName || '').toLowerCase()
    );
  const isEditExisting = Boolean(draft.existingMealId);
  const curMult = draft.multiplier || 1;
  const shareChecked = Boolean(draft.shareToFriends);

  return `
    <main class="scanner-shell" style="gap:var(--space-md);">
      <!-- Top Bar -->
      <header class="page-sticky-header flex items-center justify-between gap-md">
        <button type="button" data-action="meal-back" aria-label="Go back" class="btn-icon outlined" style="width:40px;height:40px;">
          ${icon('chevron_left', 20)}
        </button>

        <div class="flex flex-col items-center min-w-0">
          <h1 class="t-title-md text-white truncate">Meal Breakdown</h1>
          <span class="t-caption text-muted truncate">${draft.source === 'gemini' ? `Analyzed · ${escapeHtml(draft.model)}` : isEditExisting ? 'Edit logged meal' : 'Estimated breakdown'}</span>
        </div>

        <button type="button" data-action="toggle-bookmark" aria-label="Save to Saved Meals" aria-pressed="${isSaved}" class="btn-icon outlined" style="width:40px;height:40px;color:${isSaved ? 'var(--bookmark-gold)' : 'var(--pure-white)'};border-color:${isSaved ? 'var(--bookmark-gold)' : 'var(--soft-border)'};">
          ${icon('bookmark', 18, '', isSaved)}
        </button>
      </header>

      <!-- Radial Ingredient Petal Visualization -->
      <section aria-label="Ingredient breakdown petal chart" class="flex flex-col items-center">
        <div class="petal-stage">
          ${petals
            .map((ing, idx) => {
              const { x, y } = getPetalCoords(idx, petals.length);
              const isSelected = idx === selectedPetalIndex;
              return `
                <button type="button" data-petal-idx="${idx}" class="petal-node ${isSelected ? 'selected' : ''}" style="left:${x}px;top:${y}px;">
                  <span class="t-title-md text-white tabular-nums" style="line-height:1.1;">${ing.percent}%</span>
                  <span class="t-caption text-muted truncate" style="max-width:78px;">${escapeHtml(ing.name)}</span>
                </button>
              `;
            })
            .join('')}

          <div class="petal-center-wrap">
            ${
              safeMediaUrl(draft.image)
                ? `<img src="${escapeHtml(safeMediaUrl(draft.image))}" alt="${escapeHtml(draft.mealName || 'Meal')}">`
                : `<span>${escapeHtml(draft.emoji || '🥗')}</span>`
            }
          </div>
        </div>
      </section>

      <!-- Meal Summary, Multipliers & Goal Note -->
      <section class="flex flex-col items-center gap-sm" aria-label="Meal summary">
        <input id="meal-name-input" type="text" value="${escapeHtml(draft.mealName || draft.title || 'Meal')}" aria-label="Meal name" class="meal-title-input">
        <span class="t-body-md text-muted tabular-nums">${formatNumber(draft.totalWeightG || 0)} g</span>

        <!-- Total Macro Summary Bar -->
        <div class="card w-full grid-4" style="padding:12px 10px;">
          <div class="flex flex-col items-center">
            <span class="t-title-md text-white tabular-nums">${formatNumber(draft.calories || 0)}</span>
            <span class="t-caption text-muted">kcal</span>
          </div>
          <div class="flex flex-col items-center">
            <span class="t-title-md tabular-nums" style="color:var(--macro-blue);">${draft.protein || 0}g</span>
            <span class="t-caption text-muted">Protein</span>
          </div>
          <div class="flex flex-col items-center">
            <span class="t-title-md tabular-nums" style="color:var(--macro-amber);">${draft.carbs || 0}g</span>
            <span class="t-caption text-muted">Carbs</span>
          </div>
          <div class="flex flex-col items-center">
            <span class="t-title-md tabular-nums" style="color:var(--macro-green);">${draft.fats || 0}g</span>
            <span class="t-caption text-muted">Fats</span>
          </div>
        </div>

        <!-- Serving Multiplier Pills -->
        <div class="flex items-center justify-center gap-xs">
          <span class="t-caption text-muted" style="margin-right:4px;">Portion</span>
          ${MULTIPLIERS.map(
            (m) => `
            <button type="button" data-multiplier="${m}" aria-selected="${curMult === m}" class="filter-pill tabular-nums" style="padding:4px 10px;">
              ${m}×
            </button>
          `
          ).join('')}
        </div>

        <!-- AI Goal Note Pill -->
        ${
          draft.goalNote
            ? `
          <div class="goal-note-pill w-full">
            <span class="text-green inline-flex shrink-0" style="margin-top:2px;">${icon('sparkles', 15)}</span>
            <p class="t-body-sm text-muted" style="margin:0;line-height:1.4;">${escapeHtml(draft.goalNote)}</p>
          </div>
        `
            : ''
        }
      </section>

      <!-- Itemized Ingredient Breakdown Sheet -->
      <section class="flex flex-col gap-sm" aria-label="Detected ingredients">
        <div class="flex items-center justify-between">
          <h2 class="t-title-md text-white">Ingredients</h2>
          <button type="button" data-action="add-ingredient" class="t-label-sm text-green">+ Add item</button>
        </div>

        <div class="ingredient-sheet">
          ${(draft.ingredients || [])
            .map(
              (ing, idx) => `
            <div id="ing-row-${idx}" class="ingredient-row ${idx === selectedPetalIndex ? 'highlighted' : ''}">
              <div class="ingredient-avatar">${escapeHtml(ing.emoji || '🍽️')}</div>
              <div class="flex flex-col gap-xs min-w-0 flex-1">
                <div class="flex items-center justify-between gap-sm">
                  <span class="t-title-md text-white truncate">${escapeHtml(ing.name)}</span>
                  <div class="flex items-center gap-xs shrink-0">
                    <input type="number" min="1" data-ing-grams="${idx}" value="${Math.round(ing.grams)}" aria-label="${escapeHtml(ing.name)} grams" class="grams-input tabular-nums">
                    <span class="t-caption text-muted">g</span>
                    ${
                      (draft.ingredients || []).length > 1
                        ? `<button type="button" data-del-ing="${idx}" aria-label="Remove ${escapeHtml(ing.name)}" class="text-muted" style="padding:2px;">${icon('close', 14)}</button>`
                        : ''
                    }
                  </div>
                </div>

                <div class="flex items-center gap-xs flex-wrap">
                  <span class="macro-chip-pill tabular-nums">
                    <span style="color:var(--macro-blue);" class="inline-flex">${icon('drumstick', 11)}</span>
                    <span>${ing.protein} g</span>
                  </span>
                  <span class="macro-chip-pill tabular-nums">
                    <span style="color:var(--macro-amber);" class="inline-flex">${icon('wheat', 11)}</span>
                    <span>${ing.carbs} g</span>
                  </span>
                  <span class="macro-chip-pill tabular-nums">
                    <span style="color:var(--macro-green);" class="inline-flex">${icon('apple', 11)}</span>
                    <span>${ing.fats} g</span>
                  </span>
                  <span class="t-caption text-muted tabular-nums" style="margin-left:auto;">${ing.calories} kcal</span>
                </div>
              </div>
            </div>
          `
            )
            .join('')}
        </div>
      </section>

      <!-- Confirm & Log Footer -->
      <footer class="flex flex-col gap-md" style="padding-top:4px;">
        <div class="flex items-center justify-between gap-sm flex-wrap">
          <div class="flex items-center gap-xs flex-wrap">
            ${CATEGORIES.map(
              (cat) => `
              <button type="button" data-meal-cat="${cat}" aria-selected="${(draft.category || 'Lunch') === cat}" class="filter-pill" style="padding:5px 11px;">
                ${cat}
              </button>
            `
            ).join('')}
          </div>

          ${
            !isEditExisting
              ? `
            <label class="flex items-center gap-xs t-caption text-muted" style="cursor:pointer;">
              <input id="meal-share-feed" type="checkbox" ${shareChecked ? 'checked' : ''} style="width:15px;height:15px;accent-color:#FFFFFF;">
              <span>Share</span>
            </label>
          `
              : ''
          }
        </div>

        <button type="button" data-action="confirm-log-meal" class="btn-primary btn-lg">
          ${isEditExisting ? 'Save Changes' : 'Log Meal'}
        </button>

        ${
          isEditExisting
            ? `
          <button type="button" data-action="delete-existing-meal" class="btn-secondary w-full" style="padding:12px;color:var(--vermilion-coral);">
            ${icon('trash', 16)}
            <span>Delete meal entry</span>
          </button>
        `
            : ''
        }
      </footer>
    </main>
  `;
}

export function bindNutritionMealView(container) {
  const draft = store.ui.pendingMealDraft;
  if (!draft) return;

  container.querySelector('[data-action="meal-back"]')?.addEventListener('click', () => {
    selectedPetalIndex = -1;
    router.back('#/nutrition');
  });

  container.querySelector('[data-action="toggle-bookmark"]')?.addEventListener('click', async () => {
    draft.saved = !draft.saved;
    await store.toggleSavedMeal({
      title: draft.mealName || draft.title,
      category: draft.category || 'Meal',
      kcal: draft.calories || draft.kcal || 0,
      protein: draft.protein || 0,
      carbs: draft.carbs || 0,
      fats: draft.fats || 0,
      totalWeightG: draft.totalWeightG || 250,
      image: draft.image,
      emoji: draft.emoji || '🥗',
      ingredients: draft.ingredients || [],
      goalNote: draft.goalNote || '',
      toggle: true,
    });
    if (draft.existingMealId) {
      await store.editMeal(draft.existingMealId, { saved: draft.saved });
    }
    showToast(draft.saved ? 'Saved to Saved Meals' : 'Removed from Saved Meals');
  });

  container.querySelectorAll('[data-petal-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedPetalIndex = Number(btn.getAttribute('data-petal-idx'));
      store.notify('state');
      const targetRow = document.getElementById(`ing-row-${selectedPetalIndex}`);
      targetRow?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  });

  const nameInput = container.querySelector('#meal-name-input');
  nameInput?.addEventListener('input', () => {
    draft.mealName = nameInput.value;
    draft.title = nameInput.value;
  });

  container.querySelectorAll('[data-multiplier]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextMult = Number(btn.getAttribute('data-multiplier'));
      const prevMult = draft.multiplier || 1;
      const ratio = nextMult / prevMult;
      for (const ing of draft.ingredients || []) {
        ing.grams = Math.max(1, Math.round(ing.grams * ratio));
        ing.calories = Math.max(0, Math.round(ing.calories * ratio));
        ing.protein = Number((ing.protein * ratio).toFixed(1));
        ing.carbs = Number((ing.carbs * ratio).toFixed(1));
        ing.fats = Number((ing.fats * ratio).toFixed(1));
      }
      draft.multiplier = nextMult;
      recomputeMealFromIngredients(draft);
      store.notify('state');
    });
  });

  container.querySelectorAll('[data-ing-grams]').forEach((input) => {
    input.addEventListener('change', () => {
      const idx = Number(input.getAttribute('data-ing-grams'));
      const ing = draft.ingredients[idx];
      const nextG = Math.max(1, Number(input.value || 1));
      if (!ing || !ing.grams) return;
      const factor = nextG / ing.grams;
      ing.grams = Math.round(nextG);
      ing.calories = Math.max(0, Math.round(ing.calories * factor));
      ing.protein = Number((ing.protein * factor).toFixed(1));
      ing.carbs = Number((ing.carbs * factor).toFixed(1));
      ing.fats = Number((ing.fats * factor).toFixed(1));
      recomputeMealFromIngredients(draft);
      store.notify('state');
    });
  });

  container.querySelectorAll('[data-del-ing]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.getAttribute('data-del-ing'));
      draft.ingredients.splice(idx, 1);
      selectedPetalIndex = -1;
      recomputeMealFromIngredients(draft);
      store.notify('state');
    });
  });

  container.querySelector('[data-action="add-ingredient"]')?.addEventListener('click', () => {
    openAddIngredientModal((ing) => {
      draft.ingredients.push(ing);
      recomputeMealFromIngredients(draft);
      store.notify('state');
    });
  });

  container.querySelectorAll('[data-meal-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      draft.category = btn.getAttribute('data-meal-cat');
      store.notify('state');
    });
  });

  container.querySelector('#meal-share-feed')?.addEventListener('change', (e) => {
    draft.shareToFriends = e.target.checked;
  });

  container.querySelector('[data-action="confirm-log-meal"]')?.addEventListener('click', async () => {
    recomputeMealFromIngredients(draft);
    const title = (nameInput?.value || draft.mealName || draft.title || 'Meal').trim();
    if (draft.existingMealId) {
      await store.editMeal(draft.existingMealId, {
        title,
        category: draft.category || 'Meal',
        kcal: draft.calories,
        protein: draft.protein,
        carbs: draft.carbs,
        fats: draft.fats,
        totalWeightG: draft.totalWeightG,
        ingredients: draft.ingredients,
        goalNote: draft.goalNote || '',
        saved: Boolean(draft.saved),
      });
      showToast('Meal updated');
    } else {
      await store.addMeal({
        title,
        category: draft.category || 'Meal',
        kcal: draft.calories,
        protein: draft.protein,
        carbs: draft.carbs,
        fats: draft.fats,
        totalWeightG: draft.totalWeightG,
        ingredients: draft.ingredients,
        goalNote: draft.goalNote || '',
        emoji: draft.emoji || draft.ingredients?.[0]?.emoji || '🥗',
        image: draft.image || null,
        saved: Boolean(draft.saved),
        shareToFriends: Boolean(draft.shareToFriends),
      });
      showToast(`Logged ${title}`);
    }
    store.ui.pendingMealDraft = null;
    selectedPetalIndex = -1;
    router.navigate('#/nutrition');
  });

  container.querySelector('[data-action="delete-existing-meal"]')?.addEventListener('click', async () => {
    if (!draft.existingMealId) return;
    await store.deleteMeal(draft.existingMealId);
    store.ui.pendingMealDraft = null;
    selectedPetalIndex = -1;
    showToast('Meal deleted');
    router.navigate('#/nutrition');
  });
}
