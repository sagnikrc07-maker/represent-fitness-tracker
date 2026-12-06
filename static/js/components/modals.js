/** Interactive bottom-sheet modals for Represent workflows. */

import { router } from '../router.js';
import { store } from '../store.js';
import {
  buildSparklinePath,
  computeWorkoutVolume,
  escapeHtml,
  formatDurationClock,
  formatNumber,
  icon,
  isSetPR,
  renderAvatarHtml,
  resizeImageFileToDataUrl,
  safeMediaUrl,
} from '../utils.js';
import { showToast } from './toast.js';
import { googleLogoSvg } from '../views/auth.js';

function openModal(title, bodyHtml, onMount) {
  const root = document.getElementById('modal-root');
  if (!root) return () => { };

  root.innerHTML = `
    <div class="modal-backdrop" data-modal-backdrop>
      <div class="modal-sheet" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
        <div class="flex items-center justify-between gap-md">
          <h2 class="t-title-lg text-white">${escapeHtml(title)}</h2>
          <button type="button" class="btn-icon" data-modal-close aria-label="Close modal">
            ${icon('close', 20)}
          </button>
        </div>
        <div data-modal-body class="flex flex-col gap-lg">
          ${bodyHtml}
        </div>
      </div>
    </div>
  `;

  const close = () => {
    root.innerHTML = '';
    document.removeEventListener('keydown', onEsc);
  };
  const onEsc = (e) => {
    if (e.key === 'Escape') close();
  };
  document.addEventListener('keydown', onEsc);

  root.querySelector('[data-modal-close]')?.addEventListener('click', close);
  root.querySelector('[data-modal-backdrop]')?.addEventListener('click', (e) => {
    if (e.target.hasAttribute('data-modal-backdrop')) close();
  });

  if (onMount) {
    onMount(root.querySelector('[data-modal-body]'), close);
  }
  return close;
}

export function openLogMealModal() {
  const presetPhotos = [
    { label: 'None', value: '' },
    { label: 'Sourdough & eggs', value: '/assets/meals/sourdough_eggs.png' },
    { label: 'Chicken bowl', value: '/assets/meals/chicken_sweet_potato.png' },
    { label: 'Salmon poke', value: '/assets/meals/salmon_poke.png' },
  ];
  let chosenImage = '';

  openModal(
    'Log meal',
    `
      <form id="log-meal-form" class="flex flex-col gap-md">
        <div class="field-group">
          <label class="t-label-sm text-muted" for="meal-title">Meal name</label>
          <input id="meal-title" class="field-input" type="text" placeholder="e.g. Oats, berries & whey isolate" required>
        </div>
        <div class="grid-2">
          <div class="field-group">
            <label class="t-label-sm text-muted" for="meal-cat">Category</label>
            <select id="meal-cat" class="field-select">
              <option value="Breakfast">Breakfast</option>
              <option value="Lunch" selected>Lunch</option>
              <option value="Pre-workout">Pre-workout</option>
              <option value="Dinner">Dinner</option>
              <option value="Snack">Snack</option>
            </select>
          </div>
          <div class="field-group">
            <label class="t-label-sm text-muted" for="meal-kcal">Calories (kcal)</label>
            <input id="meal-kcal" class="field-input tabular-nums" type="number" min="0" value="480" required>
          </div>
        </div>
        <div class="grid-3">
          <div class="field-group">
            <label class="t-label-sm text-muted" for="meal-p">Protein (g)</label>
            <input id="meal-p" class="field-input tabular-nums" type="number" min="0" value="38" required>
          </div>
          <div class="field-group">
            <label class="t-label-sm text-muted" for="meal-c">Carbs (g)</label>
            <input id="meal-c" class="field-input tabular-nums" type="number" min="0" value="45" required>
          </div>
          <div class="field-group">
            <label class="t-label-sm text-muted" for="meal-f">Fats (g)</label>
            <input id="meal-f" class="field-input tabular-nums" type="number" min="0" value="14" required>
          </div>
        </div>
        <div class="field-group">
          <span class="t-label-sm text-muted">Photo (optional)</span>
          <div class="flex items-center gap-sm flex-wrap">
            ${presetPhotos
      .map(
        (p, idx) => `
                <button type="button" data-preset-photo="${escapeHtml(p.value)}" class="filter-pill" aria-pressed="${idx === 0 ? 'true' : 'false'}" ${idx === 0 ? 'aria-selected="true"' : ''}>
                  ${escapeHtml(p.label)}
                </button>`
      )
      .join('')}
            <label class="filter-pill inline-flex items-center gap-xs" style="cursor:pointer;">
              ${icon('add_a_photo', 14)}
              <span>Upload</span>
              <input id="meal-photo-upload" type="file" accept="image/*" style="display:none;">
            </label>
          </div>
          <div id="meal-photo-preview" class="hidden" style="margin-top:6px;">
            <img id="meal-photo-img" src="" alt="Preview" style="width:100%;height:110px;object-fit:cover;border-radius:12px;border:1px solid var(--soft-border);">
          </div>
        </div>
        <label class="flex items-center justify-between py-xs" style="cursor:pointer;">
          <span class="t-body-sm text-white">Share to friends feed</span>
          <input id="meal-share" type="checkbox" style="width:18px;height:18px;accent-color:#FFFFFF;">
        </label>
        <button type="submit" class="btn-primary btn-lg">Save meal</button>
      </form>
    `,
    (body, close) => {
      const previewWrap = body.querySelector('#meal-photo-preview');
      const previewImg = body.querySelector('#meal-photo-img');
      const presetBtns = body.querySelectorAll('[data-preset-photo]');

      presetBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          presetBtns.forEach((b) => b.removeAttribute('aria-selected'));
          btn.setAttribute('aria-selected', 'true');
          chosenImage = btn.getAttribute('data-preset-photo') || '';
          if (chosenImage) {
            previewImg.src = chosenImage;
            previewWrap.classList.remove('hidden');
          } else {
            previewWrap.classList.add('hidden');
          }
        });
      });

      body.querySelector('#meal-photo-upload')?.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          chosenImage = await resizeImageFileToDataUrl(file);
          presetBtns.forEach((b) => b.removeAttribute('aria-selected'));
          previewImg.src = chosenImage;
          previewWrap.classList.remove('hidden');
        } catch (_) {
          showToast('Could not read image');
        }
      });

      body.querySelector('#log-meal-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const title = body.querySelector('#meal-title').value.trim();
        if (!title) return;
        await store.addMeal({
          title,
          category: body.querySelector('#meal-cat').value,
          kcal: Number(body.querySelector('#meal-kcal').value || 0),
          protein: Number(body.querySelector('#meal-p').value || 0),
          carbs: Number(body.querySelector('#meal-c').value || 0),
          fats: Number(body.querySelector('#meal-f').value || 0),
          image: chosenImage || null,
          shareToFriends: body.querySelector('#meal-share').checked,
        });
        close();
        showToast('Meal logged');
      });
    }
  );
}

export function openMealDetailModal(meal) {
  openModal(
    meal.title,
    `
      ${safeMediaUrl(meal.image) ? `<img src="${escapeHtml(safeMediaUrl(meal.image))}" alt="${escapeHtml(meal.title)}" style="width:100%;height:170px;object-fit:cover;border-radius:14px;border:1px solid var(--soft-border);">` : ''}
      <div class="flex flex-col gap-xs">
        <span class="t-caption text-muted">${escapeHtml(meal.time)} · ${escapeHtml(meal.category)}</span>
        <div class="grid-4" style="margin-top:6px;">
          <div class="card" style="padding:10px;text-align:center;">
            <div class="t-title-md text-white tabular-nums">${meal.kcal}</div>
            <div class="t-caption text-muted">kcal</div>
          </div>
          <div class="card" style="padding:10px;text-align:center;">
            <div class="t-title-md text-white tabular-nums">${meal.protein}g</div>
            <div class="t-caption text-muted">Protein</div>
          </div>
          <div class="card" style="padding:10px;text-align:center;">
            <div class="t-title-md text-white tabular-nums">${meal.carbs || 0}g</div>
            <div class="t-caption text-muted">Carbs</div>
          </div>
          <div class="card" style="padding:10px;text-align:center;">
            <div class="t-title-md text-white tabular-nums">${meal.fats || 0}g</div>
            <div class="t-caption text-muted">Fats</div>
          </div>
        </div>
      </div>
      <button type="button" id="delete-meal-btn" class="btn-secondary w-full" style="padding:12px;color:var(--vermilion-coral);">
        ${icon('trash', 16)}
        <span>Delete meal entry</span>
      </button>
    `,
    (body, close) => {
      body.querySelector('#delete-meal-btn')?.addEventListener('click', async () => {
        await store.deleteMeal(meal.id);
        close();
        showToast('Meal removed');
      });
    }
  );
}

export function openCreateTrackerModal() {
  openModal(
    'Build your own tracker',
    `
      <form id="create-tracker-form" class="flex flex-col gap-md">
        <div class="field-group">
          <label class="t-label-sm text-muted" for="tr-title">Tracker name</label>
          <input id="tr-title" class="field-input" type="text" placeholder="e.g. Mobility flow · 15 min" required>
        </div>
        <div class="grid-2">
          <div class="field-group">
            <label class="t-label-sm text-muted" for="tr-kind">Type</label>
            <select id="tr-kind" class="field-select">
              <option value="checkin">Check-in (28d grid)</option>
              <option value="counter">Counter (+ / -)</option>
              <option value="timer">Focus Timer</option>
              <option value="scale">Scale (1–5 dots)</option>
            </select>
          </div>
          <div class="field-group">
            <label class="t-label-sm text-muted" for="tr-privacy">Who sees it</label>
            <select id="tr-privacy" class="field-select">
              <option value="friends">Friends only</option>
              <option value="everyone">Everyone</option>
              <option value="just_me">Private</option>
            </select>
          </div>
        </div>
        <div id="tr-counter-fields" class="grid-2 hidden">
          <div class="field-group">
            <label class="t-label-sm text-muted" for="tr-target">Daily goal</label>
            <input id="tr-target" class="field-input tabular-nums" type="number" min="1" value="8">
          </div>
          <div class="field-group">
            <label class="t-label-sm text-muted" for="tr-unit">Unit</label>
            <input id="tr-unit" class="field-input" type="text" value="cups">
          </div>
        </div>
        <div id="tr-timer-fields" class="field-group hidden">
          <label class="t-label-sm text-muted" for="tr-mins">Timer duration (minutes)</label>
          <input id="tr-mins" class="field-input tabular-nums" type="number" min="1" value="20">
        </div>
        <button type="submit" class="btn-primary btn-lg">Create tracker</button>
      </form>
    `,
    (body, close) => {
      const kindEl = body.querySelector('#tr-kind');
      const counterFields = body.querySelector('#tr-counter-fields');
      const timerFields = body.querySelector('#tr-timer-fields');

      kindEl.addEventListener('change', () => {
        counterFields.classList.toggle('hidden', kindEl.value !== 'counter');
        timerFields.classList.toggle('hidden', kindEl.value !== 'timer');
      });

      body.querySelector('#create-tracker-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const title = body.querySelector('#tr-title').value.trim();
        if (!title) return;
        const kind = kindEl.value;
        await store.createTracker({
          title,
          kind,
          privacy: body.querySelector('#tr-privacy').value,
          target: Number(body.querySelector('#tr-target').value || 10),
          unit: body.querySelector('#tr-unit').value.trim() || 'times',
          timerSeconds: Number(body.querySelector('#tr-mins').value || 20) * 60,
        });
        close();
        showToast('Tracker created');
      });
    }
  );
}

export function openBodyweightModal() {
  const bw = store.state.trackers.bodyweight;
  const lastEntry = bw.entries[bw.entries.length - 1];
  const rawLatest = lastEntry ? (lastEntry.kg ?? lastEntry.weightKg ?? null) : null;
  const hasLatest = rawLatest !== null && !Number.isNaN(Number(rawLatest));
  const latestNum = hasLatest ? Number(rawLatest) : null;
  openModal(
    'Log bodyweight',
    `
      <form id="bw-form" class="flex flex-col gap-md">
        <div class="card flex items-center justify-between">
          <div>
            <div class="t-caption text-muted">Latest</div>
            <div class="t-headline-md text-white tabular-nums">${hasLatest ? `${latestNum.toFixed(1)} kg` : '-- kg'}</div>
          </div>
          <svg width="120" height="36" viewBox="0 0 120 36" fill="none">
            <path d="${buildSparklinePath(bw.entries)}" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </div>
        <div class="grid-2">
          <div class="field-group">
            <label class="t-label-sm text-muted" for="bw-val">Today's weight (kg)</label>
            <input id="bw-val" class="field-input tabular-nums" type="number" step="0.1" min="25" max="250" placeholder="e.g. 72.5" value="${hasLatest ? latestNum.toFixed(1) : ''}" required>
          </div>
          <div class="field-group">
            <label class="t-label-sm text-muted" for="bw-privacy">Visibility</label>
            <select id="bw-privacy" class="field-select">
              <option value="just_me" ${bw.privacy === 'just_me' ? 'selected' : ''}>Private</option>
              <option value="friends" ${bw.privacy === 'friends' ? 'selected' : ''}>Friends only</option>
            </select>
          </div>
        </div>
        <button type="submit" class="btn-primary btn-lg">Save weigh-in</button>
      </form>
    `,
    (body, close) => {
      body.querySelector('#bw-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const kg = parseFloat(body.querySelector('#bw-val').value);
        const privacy = body.querySelector('#bw-privacy').value;
        if (Number.isNaN(kg)) return;
        await store.updateTracker('bodyweight', { kg, weightKg: kg, privacy });
        close();
        showToast(`Logged ${kg.toFixed(1)} kg`);
      });
    }
  );
}

export function openSleepEditModal() {
  const sleep = store.state.trackers.sleep;
  openModal(
    'Sleep duration',
    `
      <form id="sleep-form" class="flex flex-col gap-md">
        <div class="grid-2">
          <div class="field-group">
            <label class="t-label-sm text-muted" for="sleep-h">Hours</label>
            <input id="sleep-h" class="field-input tabular-nums" type="number" min="0" max="16" value="${sleep.hours}" required>
          </div>
          <div class="field-group">
            <label class="t-label-sm text-muted" for="sleep-m">Minutes</label>
            <input id="sleep-m" class="field-input tabular-nums" type="number" min="0" max="59" value="${sleep.minutes}" required>
          </div>
        </div>
        <button type="submit" class="btn-primary btn-lg">Update sleep</button>
      </form>
    `,
    (body, close) => {
      body.querySelector('#sleep-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        await store.updateTracker('sleep', {
          hours: Number(body.querySelector('#sleep-h').value || 0),
          minutes: Number(body.querySelector('#sleep-m').value || 0),
        });
        close();
        showToast('Sleep updated');
      });
    }
  );
}

export function openExerciseHistoryModal(exerciseName) {
  const entries = store.state.workouts.exerciseHistory?.[exerciseName] || [];
  openModal(
    exerciseName,
    `
      <div class="flex flex-col gap-sm">
        <span class="t-caption text-muted">Recent logged sessions</span>
        ${entries.length === 0
      ? `<div class="card"><span class="t-body-sm text-muted">No prior history logged yet for this movement.</span></div>`
      : entries
        .slice()
        .reverse()
        .map(
          (row) => `
                  <div class="card flex items-center justify-between">
                    <div class="flex flex-col gap-xs">
                      <span class="t-title-md text-white tabular-nums">${escapeHtml(row.best)}</span>
                      <span class="t-caption text-muted tabular-nums">${escapeHtml(row.date)}</span>
                    </div>
                    <span class="t-label-sm text-muted tabular-nums">${formatNumber(row.volume)} kg vol</span>
                  </div>
                `
        )
        .join('')
    }
      </div>
    `
  );
}

export function openAddExerciseModal(onAdd) {
  openModal(
    'Add exercise',
    `
      <form id="add-ex-form" class="flex flex-col gap-md">
        <div class="field-group">
          <label class="t-label-sm text-muted" for="ex-name">Exercise name</label>
          <input id="ex-name" class="field-input" type="text" placeholder="e.g. Cable Flyes" required>
        </div>
        <div class="grid-3">
          <div class="field-group">
            <label class="t-label-sm text-muted" for="ex-sets">Sets</label>
            <input id="ex-sets" class="field-input tabular-nums" type="number" min="1" max="10" value="3">
          </div>
          <div class="field-group">
            <label class="t-label-sm text-muted" for="ex-kg">Weight (kg)</label>
            <input id="ex-kg" class="field-input tabular-nums" type="number" step="0.5" min="0" value="20">
          </div>
          <div class="field-group">
            <label class="t-label-sm text-muted" for="ex-reps">Reps</label>
            <input id="ex-reps" class="field-input tabular-nums" type="number" min="1" value="12">
          </div>
        </div>
        <button type="submit" class="btn-primary btn-lg">Add to workout</button>
      </form>
    `,
    (body, close) => {
      body.querySelector('#add-ex-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const name = body.querySelector('#ex-name').value.trim();
        if (!name) return;
        const setsCount = Math.max(1, Number(body.querySelector('#ex-sets').value || 3));
        const weight = Number(body.querySelector('#ex-kg').value || 0);
        const reps = Math.max(1, Number(body.querySelector('#ex-reps').value || 10));
        onAdd({ name, setsCount, weight, reps });
        close();
      });
    }
  );
}

export function openFinishWorkoutModal() {
  const active = store.state.workouts.activeWorkout;
  if (!active) return;
  const vol = computeWorkoutVolume(active);
  const completedSets = active.exercises.reduce(
    (sum, ex) => sum + ex.sets.filter((s) => s.done).length,
    0
  );
  const prs = active.exercises.filter((ex) => ex.sets.some((s) => isSetPR(s, ex))).length;

  openModal(
    'Finish workout',
    `
      <div class="flex flex-col gap-md">
        <div class="card flex flex-col gap-md">
          <div class="flex items-center justify-between">
            <span class="t-title-md text-white">${escapeHtml(active.title)}</span>
            ${prs > 0 ? `<span class="t-label-sm text-coral">${prs} New PR</span>` : ''}
          </div>
          <div class="grid-3">
            <div>
              <div class="t-title-lg text-white tabular-nums">${formatDurationClock(active.elapsedSeconds)}</div>
              <div class="t-caption text-muted">Duration</div>
            </div>
            <div>
              <div class="t-title-lg text-white tabular-nums">${formatNumber(vol)} kg</div>
              <div class="t-caption text-muted">Volume</div>
            </div>
            <div>
              <div class="t-title-lg text-white tabular-nums">${completedSets}</div>
              <div class="t-caption text-muted">Sets done</div>
            </div>
          </div>
        </div>
        <label class="flex items-center justify-between py-xs" style="cursor:pointer;">
          <span class="t-body-sm text-white">Share summary to Friends feed</span>
          <input id="fin-share" type="checkbox" ${active.shareToFriends ? 'checked' : ''} style="width:18px;height:18px;accent-color:#FFFFFF;">
        </label>
        <button type="button" id="confirm-finish-btn" class="btn-primary btn-lg">Save workout</button>
        <button type="button" id="discard-workout-btn" class="btn-secondary w-full" style="padding:12px;color:var(--vermilion-coral);">
          Discard session
        </button>
      </div>
    `,
    (body, close) => {
      body.querySelector('#confirm-finish-btn')?.addEventListener('click', async () => {
        const share = body.querySelector('#fin-share').checked;
        await store.finishWorkout({
          durationSeconds: active.elapsedSeconds,
          shareToFriends: share,
        });
        close();
        showToast('Workout saved', prs > 0 ? 'coral' : 'default');
        router.navigate('#/today');
      });
      body.querySelector('#discard-workout-btn')?.addEventListener('click', async () => {
        await store.cancelWorkout();
        close();
        showToast('Session discarded');
        router.navigate('#/today');
      });
    }
  );
}

export function openCommentsModal(postId) {
  const renderContent = (body, close) => {
    const post = store.state.feed.find((p) => p.id === postId);
    if (!post) {
      close();
      return;
    }
    body.innerHTML = `
      <div class="flex flex-col gap-sm" style="max-height:42vh;overflow-y:auto;">
        ${(post.comments || []).length === 0
        ? `<div class="card"><span class="t-body-sm text-muted">No comments yet. Drop the first note.</span></div>`
        : post.comments
          .map(
            (c) => `
                  <div class="card" style="padding:12px;">
                    <div class="flex items-center justify-between gap-sm">
                      <span class="t-label-sm text-white">${escapeHtml(c.author)}</span>
                      <span class="t-caption text-muted">${escapeHtml(c.timeAgo)}</span>
                    </div>
                    <p class="t-body-sm text-muted" style="margin-top:4px;">${escapeHtml(c.text)}</p>
                  </div>
                `
          )
          .join('')
      }
      </div>
      <form id="comment-form" class="flex items-center gap-sm">
        <input id="comment-input" class="field-input flex-1" type="text" placeholder="Write a comment..." required>
        <button type="submit" class="btn-primary">Post</button>
      </form>
    `;
    body.querySelector('#comment-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = body.querySelector('#comment-input');
      const text = input.value.trim();
      if (!text) return;
      await store.addComment(postId, text);
      renderContent(body, close);
    });
  };

  openModal('Comments', '<div></div>', (body, close) => renderContent(body, close));
}

export function openAddFriendModal() {
  const renderBody = (body) => {
    const discover = store.state.discoverPeople || [];
    const friends = store.state.friends || [];
    body.innerHTML = `
      <div class="flex flex-col gap-md">
        <span class="t-label-sm text-muted">People on Represent</span>
        ${discover.length === 0
        ? `<div class="card"><span class="t-body-sm text-muted">No other public Represent users found yet. Signed-in users with Friends or Everyone privacy appear here.</span></div>`
        : discover
          .map(
            (p) => `
                  <div class="card flex items-center justify-between gap-md">
                    <div class="flex items-center gap-md min-w-0">
                      ${renderAvatarHtml(p.avatar, p.name, 'header-avatar')}
                      <div class="flex flex-col min-w-0">
                        <span class="t-title-md text-white truncate">${escapeHtml(p.name)}</span>
                        <span class="t-caption text-muted truncate">${escapeHtml(p.handle)} · ${escapeHtml(p.stats.streak)} streak</span>
                      </div>
                    </div>
                    <button type="button" data-add-person="${escapeHtml(p.id)}" class="btn-primary">Add</button>
                  </div>
                `
          )
          .join('')
      }
        <span class="t-label-sm text-muted" style="margin-top:4px;">Your friends (${friends.filter((f) => f.isFriend).length})</span>
        ${friends
        .map(
          (f) => `
            <div class="card flex items-center justify-between gap-md" style="padding:12px;">
              <div class="flex items-center gap-md min-w-0">
                ${renderAvatarHtml(f.avatar, f.name, 'header-avatar')}
                <div class="flex flex-col min-w-0">
                  <span class="t-label-md text-white truncate">${escapeHtml(f.name)}</span>
                  <span class="t-caption text-muted truncate">${escapeHtml(f.handle)}</span>
                </div>
              </div>
              <button type="button" data-toggle-friend="${escapeHtml(f.id)}" class="btn-secondary">
                ${f.isFriend ? 'Friends ✓' : 'Add'}
              </button>
            </div>
          `
        )
        .join('')}
      </div>
    `;
    body.querySelectorAll('[data-add-person], [data-toggle-friend]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-add-person') || btn.getAttribute('data-toggle-friend');
        await store.toggleFollowFriend(id);
        renderBody(body);
        showToast('Updated friends list');
      });
    });
  };
  openModal('Add friends', '<div></div>', (body) => {
    renderBody(body);
    store.refreshFriendsDirectory().then(() => {
      if (body.isConnected) renderBody(body);
    });
  });
}

export function openShareUpdateModal() {
  openModal(
    'Share daily update',
    `
      <form id="share-post-form" class="flex flex-col gap-md">
        <div class="field-group">
          <label class="t-label-sm text-muted" for="post-cat">Update type</label>
          <select id="post-cat" class="field-select">
            <option value="routines">Daily routine</option>
            <option value="workouts">Workout highlight</option>
            <option value="nutrition">Nutrition update</option>
          </select>
        </div>
        <div class="field-group">
          <label class="t-label-sm text-muted" for="post-title">Headline</label>
          <input id="post-title" class="field-input" type="text" placeholder="e.g. Afternoon Push + 160g protein hit" required>
        </div>
        <div class="field-group">
          <label class="t-label-sm text-muted" for="post-caption">Note</label>
          <textarea id="post-caption" class="field-textarea" placeholder="Keep it honest and simple..."></textarea>
        </div>
        <button type="submit" class="btn-primary btn-lg">Post to Friends</button>
      </form>
    `,
    (body, close) => {
      body.querySelector('#share-post-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const cat = body.querySelector('#post-cat').value;
        const title = body.querySelector('#post-title').value.trim();
        const caption = body.querySelector('#post-caption').value.trim();
        if (!title) return;
        const payload = { category: cat, title, caption };
        if (cat === 'workouts') {
          const latestWk = store.state.workouts?.history?.[0];
          payload.image = '/assets/workouts/bench_hero.png';
          if (latestWk) {
            payload.stats = [
              { value: `${formatNumber(latestWk.volumeKg || 0)} kg`, label: 'Volume' },
              { value: `${Math.max(1, Math.round((latestWk.durationSeconds || 0) / 60))} min`, label: 'Duration' },
              { value: `${(latestWk.exercises || []).length}`, label: 'Exercises' },
            ];
          }
        } else if (cat === 'nutrition') {
          const dayKey = store.getSelectedDateKey();
          const meals = store.state.nutrition?.days?.[dayKey]?.meals || [];
          const kcalSum = meals.reduce((s, m) => s + Number(m.kcal || 0), 0);
          const protSum = meals.reduce((s, m) => s + Number(m.protein || 0), 0);
          payload.image = meals[meals.length - 1]?.image || '/assets/meals/chicken_sweet_potato.png';
          payload.photoPill = `${formatNumber(kcalSum)} kcal · ${protSum}g protein`;
        } else {
          const habits = (store.state.trackers?.habits || []).slice(0, 5);
          const doneCount = habits.filter((h) => h.done).length;
          payload.routineTitle = habits.length ? `${title} · ${doneCount} of ${habits.length} complete` : title;
          payload.routineItems = habits.map((h) => ({ time: 'Today', text: h.title, done: h.done }));
        }
        await store.createPost(payload);
        close();
        showToast('Shared to friends');
      });
    }
  );
}

export function openProfileSettingsModal() {
  const p = store.state.profile;
  const authUser = store.authUser;
  const isGuest = !authUser || authUser.isGuest;
  const syncLabel =
    store.cloudSyncStatus === 'synced'
      ? 'Cloud synced · Firestore'
      : store.cloudSyncStatus === 'error'
        ? store.cloudSyncNote || 'Cloud sync paused'
        : 'Local SQLite workspace';

  openModal(
    'Profile & targets',
    `
      <div class="card flex flex-col gap-sm" style="background:var(--charcoal-elevated);">
        <div class="flex items-center justify-between gap-sm">
          <div class="flex items-center gap-sm min-w-0">
            ${renderAvatarHtml(p.avatar, p.name, 'header-avatar', 'width:34px;height:34px;')}
            <div class="flex flex-col min-w-0">
              <span class="t-label-md text-white truncate">${isGuest ? `${escapeHtml(p.name)} (Local Profile)` : escapeHtml(authUser.email || p.name)}</span>
              <span class="t-caption ${store.cloudSyncStatus === 'synced' ? 'text-green' : store.cloudSyncStatus === 'error' ? 'text-coral' : 'text-muted'} truncate">${escapeHtml(syncLabel)}</span>
            </div>
          </div>
          <div class="flex items-center gap-xs shrink-0">
            ${isGuest
      ? `<button type="button" id="modal-google-login" class="btn-primary shrink-0" style="padding:6px 10px;font-size:12px;">${googleLogoSvg(14)}<span>Sign in</span></button>`
      : ''
    }
            <button type="button" id="modal-signout-btn" class="btn-secondary shrink-0" style="padding:6px 10px;font-size:12px;">Sign out</button>
          </div>
        </div>
        ${!isGuest
      ? `<div class="flex items-center justify-between gap-sm">
                <span class="t-caption text-muted truncate">UID: ${escapeHtml(authUser.uid)}</span>
                <button type="button" id="modal-sync-now" class="t-caption text-white" style="font-weight:600;">Sync now</button>
               </div>`
      : ''
    }
      </div>

      <form id="settings-form" class="flex flex-col gap-md">
        <div class="grid-2">
          <div class="field-group">
            <label class="t-label-sm text-muted" for="set-name">Display name</label>
            <input id="set-name" class="field-input" type="text" value="${escapeHtml(p.name)}" required>
          </div>
          <div class="field-group">
            <label class="t-label-sm text-muted" for="set-handle">Handle</label>
            <input id="set-handle" class="field-input" type="text" value="${escapeHtml(p.handle)}" required>
          </div>
        </div>
        <div class="grid-2">
          <div class="field-group">
            <label class="t-label-sm text-muted" for="set-status">Availability</label>
            <select id="set-status" class="field-select">
              <option value="Available" ${p.status === 'Available' ? 'selected' : ''}>Available</option>
              <option value="Training" ${p.status === 'Training' ? 'selected' : ''}>Training</option>
              <option value="Resting" ${p.status === 'Resting' ? 'selected' : ''}>Resting</option>
            </select>
          </div>
          <div class="field-group">
            <label class="t-label-sm text-muted" for="set-privacy">Default visibility</label>
            <select id="set-privacy" class="field-select">
              <option value="friends" ${p.privacy === 'friends' ? 'selected' : ''}>Friends only</option>
              <option value="everyone" ${p.privacy === 'everyone' ? 'selected' : ''}>Everyone</option>
              <option value="just_me" ${p.privacy === 'just_me' ? 'selected' : ''}>Just me</option>
            </select>
          </div>
        </div>
        <div class="grid-2">
          <div class="field-group">
            <label class="t-label-sm text-muted" for="set-kcal">Daily kcal goal</label>
            <input id="set-kcal" class="field-input tabular-nums" type="number" min="800" value="${p.targets.kcal}">
          </div>
          <div class="field-group">
            <label class="t-label-sm text-muted" for="set-protein">Protein goal (g)</label>
            <input id="set-protein" class="field-input tabular-nums" type="number" min="20" value="${p.targets.protein}">
          </div>
        </div>
        <div class="grid-2">
          <div class="field-group">
            <label class="t-label-sm text-muted" for="set-carbs">Carbs goal (g)</label>
            <input id="set-carbs" class="field-input tabular-nums" type="number" min="20" value="${p.targets.carbs}">
          </div>
          <div class="field-group">
            <label class="t-label-sm text-muted" for="set-fats">Fats goal (g)</label>
            <input id="set-fats" class="field-input tabular-nums" type="number" min="10" value="${p.targets.fats}">
          </div>
        </div>
        <div class="grid-2">
          <div class="field-group">
            <label class="t-label-sm text-muted" for="set-water">Water goal (L)</label>
            <input id="set-water" class="field-input tabular-nums" type="number" step="0.5" min="1" value="${p.targets.waterLiters}">
          </div>
          <div class="field-group">
            <label class="t-label-sm text-muted" for="set-pages">Pages goal</label>
            <input id="set-pages" class="field-input tabular-nums" type="number" min="1" value="${p.targets.pagesGoal}">
          </div>
        </div>
        <button type="submit" class="btn-primary btn-lg">Save changes</button>
      </form>
      <div class="flex flex-col gap-sm" style="border-top:1px solid var(--soft-border);padding-top:12px;">
        <button type="button" id="reopen-onboarding-btn" class="btn-secondary w-full" style="padding:10px;">
          Open profile setup flow
        </button>
        <button type="button" id="reset-demo-btn" class="btn-secondary w-full" style="padding:10px;color:var(--vermilion-coral);">
          Clear my logged data
        </button>
      </div>
    `,
    (body, close) => {
      body.querySelector('#modal-google-login')?.addEventListener('click', () => {
        close();
        openLoginModal();
      });

      body.querySelector('#modal-sync-now')?.addEventListener('click', async () => {
        await store.syncToCloudNow();
        close();
        showToast(store.cloudSyncStatus === 'synced' ? 'Synced to Firestore' : (store.cloudSyncNote || 'Sync attempted'));
      });

      body.querySelector('#modal-signout-btn')?.addEventListener('click', async () => {
        await store.signOutUser();
        close();
        showToast('Signed out');
        router.navigate('#/login');
      });

      body.querySelector('#settings-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        await store.updateProfile({
          name: body.querySelector('#set-name').value.trim() || p.name,
          handle: body.querySelector('#set-handle').value.trim() || p.handle,
          status: body.querySelector('#set-status').value,
          privacy: body.querySelector('#set-privacy').value,
          targets: {
            kcal: Number(body.querySelector('#set-kcal').value || 2350),
            protein: Number(body.querySelector('#set-protein').value || 160),
            carbs: Number(body.querySelector('#set-carbs').value || 240),
            fats: Number(body.querySelector('#set-fats').value || 65),
            waterLiters: Number(body.querySelector('#set-water').value || 3.0),
            pagesGoal: Number(body.querySelector('#set-pages').value || 30),
          },
        });
        close();
        showToast('Settings saved');
      });

      body.querySelector('#reopen-onboarding-btn')?.addEventListener('click', () => {
        close();
        router.navigate('#/onboarding');
      });

      body.querySelector('#reset-demo-btn')?.addEventListener('click', async () => {
        await store.resetMyData();
        close();
        showToast('Your logs have been cleared');
      });
    }
  );
}

export function openLoginModal() {
  openModal(
    'Sign in to Represent',
    `
      <div class="flex flex-col gap-md">
        <button type="button" id="modal-google-btn" class="btn-primary btn-lg">
          ${googleLogoSvg(18)}
          <span>Continue with Google</span>
        </button>

        <div id="modal-auth-err" class="t-body-sm text-coral hidden"></div>

        <form id="login-form" class="flex flex-col gap-sm">
          <div class="field-group">
            <label class="t-label-sm text-muted" for="login-email">Email</label>
            <input id="login-email" class="field-input" type="email" placeholder="you@example.com" required>
          </div>
          <div class="field-group">
            <label class="t-label-sm text-muted" for="login-pass">Password</label>
            <input id="login-pass" class="field-input" type="password" minlength="6" placeholder="Password" required>
          </div>
          <button type="submit" class="btn-secondary w-full" style="padding:12px;font-weight:600;">Sign in with Email</button>
        </form>
      </div>
    `,
    (body, close) => {
      const errEl = body.querySelector('#modal-auth-err');
      body.querySelector('#modal-google-btn')?.addEventListener('click', async () => {
        errEl.classList.add('hidden');
        try {
          const user = await store.signInWithGoogle();
          if (user) {
            close();
            showToast(`Signed in as ${user.displayName || user.email}`);
          }
        } catch (err) {
          errEl.textContent = err?.code === 'auth/unauthorized-domain' && window.location.hostname === '127.0.0.1'
            ? 'Open Represent on http://localhost:8080 for Google Sign-In.'
            : (err?.message || 'Google sign-in failed.');
          errEl.classList.remove('hidden');
        }
      });

      body.querySelector('#login-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        errEl.classList.add('hidden');
        try {
          await store.signInWithEmail(
            body.querySelector('#login-email').value.trim(),
            body.querySelector('#login-pass').value
          );
          close();
          showToast('Signed in');
        } catch (err) {
          errEl.textContent = err?.message || 'Sign-in failed.';
          errEl.classList.remove('hidden');
        }
      });
    }
  );
}

export function openCreateTemplateModal() {
  openModal(
    'New gym split',
    `
      <form id="tpl-form" class="flex flex-col gap-md">
        <div class="field-group">
          <label class="t-label-sm text-muted" for="tpl-title">Split title</label>
          <input id="tpl-title" class="field-input" type="text" placeholder="e.g. Full Body Power" required>
        </div>
        <div class="grid-2">
          <div class="field-group">
            <label class="t-label-sm text-muted" for="tpl-mins">Est. minutes</label>
            <input id="tpl-mins" class="field-input tabular-nums" type="number" min="10" value="45">
          </div>
          <div class="field-group">
            <label class="t-label-sm text-muted" for="tpl-ex1">Primary exercise</label>
            <input id="tpl-ex1" class="field-input" type="text" placeholder="e.g. Trap Bar Deadlift" required>
          </div>
        </div>
        <div class="field-group">
          <label class="t-label-sm text-muted" for="tpl-ex2">Second exercise (optional)</label>
          <input id="tpl-ex2" class="field-input" type="text" placeholder="e.g. Dumbbell Shoulder Press">
        </div>
        <button type="submit" class="btn-primary btn-lg">Save split</button>
      </form>
    `,
    (body, close) => {
      body.querySelector('#tpl-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const title = body.querySelector('#tpl-title').value.trim();
        const ex1 = body.querySelector('#tpl-ex1').value.trim();
        const ex2 = body.querySelector('#tpl-ex2').value.trim();
        if (!title || !ex1) return;
        const exHist = store.state.workouts?.exerciseHistory || {};
        const prev1 = exHist[ex1]?.[exHist[ex1].length - 1];
        const exercises = [
          {
            id: `ex-${Date.now()}-1`,
            name: ex1,
            previousBest: prev1?.best || 'No logs yet',
            bestVolumeScore: Number(prev1?.bestScore || 0),
            defaultSets: [
              { weight: 40, reps: 8 },
              { weight: 40, reps: 8 },
              { weight: 40, reps: 8 },
            ],
          },
        ];
        if (ex2) {
          const prev2 = exHist[ex2]?.[exHist[ex2].length - 1];
          exercises.push({
            id: `ex-${Date.now()}-2`,
            name: ex2,
            previousBest: prev2?.best || 'No logs yet',
            bestVolumeScore: Number(prev2?.bestScore || 0),
            defaultSets: [
              { weight: 20, reps: 10 },
              { weight: 20, reps: 10 },
              { weight: 20, reps: 10 },
            ],
          });
        }
        await store.createTemplate({
          title,
          subtitle: ex2 ? `${ex1}, ${ex2}` : ex1,
          estimatedMinutes: Number(body.querySelector('#tpl-mins').value || 45),
          exercises,
        });
        close();
        showToast('Split saved');
      });
    }
  );
}

export function openAvatarPickerModal() {
  const presets = [
    { label: 'Portrait 1', path: '/assets/avatars/avatar_1.png' },
    { label: 'Portrait 2', path: '/assets/avatars/avatar_2.png' },
    { label: 'Portrait 3', path: '/assets/avatars/avatar_3.png' },
    { label: 'Portrait 4', path: '/assets/avatars/avatar_4.png' },
    { label: 'Portrait 5', path: '/assets/avatars/avatar_5.png' },
  ];
  const cur = store.state.profile.avatar;
  openModal(
    'Profile portrait',
    `
      <div class="flex flex-col gap-md">
        <div class="grid-5" style="gap:10px;">
          ${presets
      .map(
        (p) => `
            <button type="button" data-pick-avatar="${p.path}" aria-label="Choose ${p.label}" style="border-radius:14px;overflow:hidden;border:${cur === p.path ? '2px solid #FFFFFF' : '1px solid var(--soft-border)'};padding:0;">
              <img src="${p.path}" alt="${p.label}" style="width:100%;aspect-ratio:1/1;object-fit:cover;">
            </button>
          `
      )
      .join('')}
        </div>
        <button type="button" data-pick-avatar="" class="btn-secondary w-full" style="padding:10px;">
          Use initials badge
        </button>
        <label class="btn-secondary w-full" style="padding:12px;cursor:pointer;">
          ${icon('add_a_photo', 16)}
          <span>Upload custom photo</span>
          <input id="avatar-upload-input" type="file" accept="image/*" style="display:none;">
        </label>
      </div>
    `,
    (body, close) => {
      body.querySelectorAll('[data-pick-avatar]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          await store.updateProfile({ avatar: btn.getAttribute('data-pick-avatar') });
          close();
          showToast('Portrait updated');
        });
      });
      body.querySelector('#avatar-upload-input')?.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          const dataUrl = await resizeImageFileToDataUrl(file, 360);
          await store.updateProfile({ avatar: dataUrl });
          close();
          showToast('Portrait updated');
        } catch (_) {
          showToast('Could not read image');
        }
      });
    }
  );
}

const GOAL_PRESETS = {
  'Fat Loss': { kcal: 2158, protein: 170, carbs: 205, fats: 65 },
  Maintain: { kcal: 2450, protein: 165, carbs: 265, fats: 75 },
  'Lean Bulk': { kcal: 2800, protein: 185, carbs: 340, fats: 78 },
};

export function openEditNutritionGoalsModal() {
  const p = store.state.profile;
  const curObj = p.goalObjective || 'Fat Loss';
  const t = p.targets;
  const objectives = ['Fat Loss', 'Maintain', 'Lean Bulk', 'Custom'];

  openModal(
    'Nutrition goals',
    `
      <form id="nutri-goals-form" class="flex flex-col gap-md">
        <div class="field-group">
          <span class="t-label-sm text-muted">Primary objective</span>
          <div class="filter-pills">
            ${objectives
      .map(
        (obj) => `
              <button type="button" data-goal-obj="${obj}" aria-selected="${curObj === obj}" class="filter-pill">
                ${obj}
              </button>
            `
      )
      .join('')}
          </div>
        </div>

        <div class="grid-2">
          <div class="field-group">
            <label class="t-label-sm text-muted" for="ng-kcal">Daily calories</label>
            <input id="ng-kcal" class="field-input tabular-nums" type="number" min="900" value="${t.kcal}" required>
          </div>
          <div class="field-group">
            <label class="t-label-sm text-muted" for="ng-p">Protein (g)</label>
            <input id="ng-p" class="field-input tabular-nums" type="number" min="20" value="${t.protein}" required>
          </div>
        </div>
        <div class="grid-2">
          <div class="field-group">
            <label class="t-label-sm text-muted" for="ng-c">Carbs (g)</label>
            <input id="ng-c" class="field-input tabular-nums" type="number" min="10" value="${t.carbs}" required>
          </div>
          <div class="field-group">
            <label class="t-label-sm text-muted" for="ng-f">Fats (g)</label>
            <input id="ng-f" class="field-input tabular-nums" type="number" min="10" value="${t.fats}" required>
          </div>
        </div>

        <button type="submit" class="btn-primary btn-lg">Save nutrition goals</button>
      </form>
    `,
    (body, close) => {
      let selectedObj = curObj;
      const objBtns = body.querySelectorAll('[data-goal-obj]');
      objBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          selectedObj = btn.getAttribute('data-goal-obj');
          objBtns.forEach((b) => b.setAttribute('aria-selected', String(b === btn)));
          const preset = GOAL_PRESETS[selectedObj];
          if (preset) {
            body.querySelector('#ng-kcal').value = preset.kcal;
            body.querySelector('#ng-p').value = preset.protein;
            body.querySelector('#ng-c').value = preset.carbs;
            body.querySelector('#ng-f').value = preset.fats;
          }
        });
      });

      body.querySelector('#nutri-goals-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        await store.updateProfile({
          goalObjective: selectedObj,
          targets: {
            kcal: Number(body.querySelector('#ng-kcal').value || t.kcal),
            protein: Number(body.querySelector('#ng-p').value || t.protein),
            carbs: Number(body.querySelector('#ng-c').value || t.carbs),
            fats: Number(body.querySelector('#ng-f').value || t.fats),
          },
        });
        close();
        showToast('Nutrition goals updated');
        store.refreshCoach().catch(() => { });
      });
    }
  );
}

export function openSavedMealsModal() {
  const renderList = (body, close) => {
    const saved = store.state.nutrition.savedMeals || [];
    body.innerHTML = `
      <div class="flex flex-col gap-sm">
        ${saved.length === 0
        ? `<div class="card"><span class="t-body-sm text-muted">No saved meals yet. Tap the bookmark icon on any meal breakdown to save it for 1-tap logging.</span></div>`
        : saved
          .map(
            (m) => `
                <div class="card flex items-center justify-between gap-md" style="padding:12px;">
                  <div class="flex items-center gap-md min-w-0 flex-1">
                    ${safeMediaUrl(m.image)
                ? `<img src="${escapeHtml(safeMediaUrl(m.image))}" alt="${escapeHtml(m.title)}" style="width:48px;height:48px;border-radius:12px;object-fit:cover;flex-shrink:0;">`
                : `<div class="ingredient-avatar" style="width:48px;height:48px;border-radius:12px;">${escapeHtml(m.emoji || '🥗')}</div>`
              }
                    <div class="flex flex-col min-w-0">
                      <span class="t-title-md text-white truncate">${escapeHtml(m.title)}</span>
                      <span class="t-caption text-muted tabular-nums">${m.kcal} kcal · ${m.protein}g P · ${m.carbs}g C · ${m.fats}g F</span>
                    </div>
                  </div>
                  <div class="flex items-center gap-xs shrink-0">
                    <button type="button" data-relog-saved="${escapeHtml(m.id)}" class="btn-primary" style="padding:6px 12px;font-size:12px;">Log</button>
                    <button type="button" data-del-saved="${escapeHtml(m.id)}" aria-label="Remove saved meal" class="btn-icon text-muted" style="width:30px;height:30px;">${icon('trash', 15)}</button>
                  </div>
                </div>
              `
          )
          .join('')
      }
      </div>
    `;

    body.querySelectorAll('[data-relog-saved]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-relog-saved');
        const item = (store.state.nutrition.savedMeals || []).find((x) => x.id === id);
        if (!item) return;
        await store.addMeal({
          title: item.title,
          category: item.category || 'Meal',
          kcal: item.kcal,
          protein: item.protein,
          carbs: item.carbs,
          fats: item.fats,
          totalWeightG: item.totalWeightG || 250,
          image: item.image,
          emoji: item.emoji || '🥗',
          ingredients: item.ingredients || [],
          goalNote: item.goalNote || '',
          saved: true,
        });
        close();
        showToast(`Logged ${item.title}`);
        router.navigate('#/nutrition');
      });
    });

    body.querySelectorAll('[data-del-saved]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await store.deleteSavedMeal(btn.getAttribute('data-del-saved'));
        renderList(body, close);
      });
    });
  };

  openModal('Saved meals', '<div></div>', (body, close) => renderList(body, close));
}

export function openCoachAskModal() {
  const quickPrompts = [
    'Suggest a high-protein dinner fitting my remaining macros',
    'What snack fits my calorie budget right now?',
    'How am I pacing on fats and carbs today?',
  ];

  openModal(
    'Nutrition Goal Coach',
    `
      <div class="flex flex-col gap-md">
        <div id="coach-reply-box" class="card flex flex-col gap-sm">
          <span class="t-caption text-muted">Daily insights</span>
          <div id="coach-reply-text" class="t-body-sm text-white">Ask a question or pick a quick prompt below for tailored macro suggestions.</div>
        </div>
        <div class="flex flex-col gap-xs">
          ${quickPrompts
      .map(
        (q) => `
            <button type="button" data-coach-prompt="${escapeHtml(q)}" class="btn-secondary" style="justify-content:flex-start;text-align:left;padding:9px 12px;border-radius:12px;">
              ${escapeHtml(q)}
            </button>
          `
      )
      .join('')}
        </div>
        <form id="coach-ask-form" class="flex items-center gap-sm">
          <input id="coach-q-input" class="field-input flex-1" type="text" placeholder="Ask about meals, macros, or portions..." required>
          <button type="submit" class="btn-primary">Ask</button>
        </form>
      </div>
    `,
    (body) => {
      const replyEl = body.querySelector('#coach-reply-text');
      const runPrompt = async (q) => {
        replyEl.textContent = 'Thinking through your daily macros...';
        try {
          const data = await store.refreshCoach(q);
          replyEl.textContent = data.reply || data.insights?.[0] || 'Stay consistent with lean protein and whole foods.';
        } catch (err) {
          replyEl.textContent = `Could not reach coach: ${err.message}`;
        }
      };

      body.querySelectorAll('[data-coach-prompt]').forEach((btn) => {
        btn.addEventListener('click', () => runPrompt(btn.getAttribute('data-coach-prompt')));
      });

      body.querySelector('#coach-ask-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const input = body.querySelector('#coach-q-input');
        const q = input.value.trim();
        if (!q) return;
        input.value = '';
        runPrompt(q);
      });
    }
  );
}

export function openAddIngredientModal(onAdd) {
  openModal(
    'Add ingredient',
    `
      <form id="add-ing-form" class="flex flex-col gap-md">
        <div class="grid-2">
          <div class="field-group">
            <label class="t-label-sm text-muted" for="ing-name">Ingredient</label>
            <input id="ing-name" class="field-input" type="text" placeholder="e.g. Grilled chicken" required>
          </div>
          <div class="field-group">
            <label class="t-label-sm text-muted" for="ing-grams">Weight (g)</label>
            <input id="ing-grams" class="field-input tabular-nums" type="number" min="1" value="100" required>
          </div>
        </div>
        <div class="grid-4">
          <div class="field-group">
            <label class="t-label-sm text-muted" for="ing-kcal">kcal</label>
            <input id="ing-kcal" class="field-input tabular-nums" type="number" min="0" value="165" required>
          </div>
          <div class="field-group">
            <label class="t-label-sm text-muted" for="ing-p">Protein</label>
            <input id="ing-p" class="field-input tabular-nums" type="number" step="0.1" min="0" value="31" required>
          </div>
          <div class="field-group">
            <label class="t-label-sm text-muted" for="ing-c">Carbs</label>
            <input id="ing-c" class="field-input tabular-nums" type="number" step="0.1" min="0" value="0" required>
          </div>
          <div class="field-group">
            <label class="t-label-sm text-muted" for="ing-f">Fats</label>
            <input id="ing-f" class="field-input tabular-nums" type="number" step="0.1" min="0" value="3.6" required>
          </div>
        </div>
        <button type="submit" class="btn-primary btn-lg">Add ingredient</button>
      </form>
    `,
    (body, close) => {
      body.querySelector('#add-ing-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const name = body.querySelector('#ing-name').value.trim();
        if (!name) return;
        onAdd({
          name,
          emoji: '🍽️',
          grams: Number(body.querySelector('#ing-grams').value || 100),
          calories: Number(body.querySelector('#ing-kcal').value || 0),
          protein: Number(body.querySelector('#ing-p').value || 0),
          carbs: Number(body.querySelector('#ing-c').value || 0),
          fats: Number(body.querySelector('#ing-f').value || 0),
        });
        close();
      });
    }
  );
}
