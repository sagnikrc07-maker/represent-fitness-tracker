/** Screen 5: Redesigned Trackers View (Dark Theme + Bento Architecture). */

import { bindBottomDock, renderBottomDock } from '../components/bottomNav.js';
import {
  openBodyweightModal,
  openCreateTrackerModal,
  openSleepEditModal,
} from '../components/modals.js';
import { showToast } from '../components/toast.js';
import { store } from '../store.js';
import { buildSparklinePath, escapeHtml, formatNumber, formatRestClock, icon, safeMediaUrl } from '../utils.js';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'habits', label: 'Habits' },
  { id: 'metrics', label: 'Metrics' },
  { id: 'shared', label: 'Shared' },
];

const SLEEP_LABELS = ['Drained', 'Low', 'Steady', 'Rested', 'Charged'];

function getHabitMeta(habit) {
  const t = (habit.title || '').toLowerCase();
  if (t.includes('sunlight') || t.includes('wake')) return { ic: 'sun', sub: '15 min morning' };
  if (t.includes('creatine')) return { ic: 'bolt', sub: '5 g daily' };
  if (t.includes('steps') || t.includes('run')) return { ic: 'footprints', sub: 'Daily movement' };
  if (t.includes('read') || t.includes('pages')) return { ic: 'book', sub: 'Evening focus' };
  if (habit.sourceFriend) return { ic: 'sparkles', sub: `From ${habit.sourceFriend}` };
  return { ic: 'check_circle', sub: 'Daily check-in' };
}

function buildWaveBars(filter, deepWork, habits, pagesPct, sleep, bwEntries, customs) {
  const dots = deepWork?.dots || deepWork?.heatmap || [];
  const { nutrition, workouts } = store.state;
  const now = new Date();
  const baseWeek = Array.from({ length: 7 }, (_, i) => {
    const dt = new Date(now);
    dt.setDate(now.getDate() - (6 - i));
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const day = String(dt.getDate()).padStart(2, '0');
    const iso = `${y}-${m}-${day}`;

    const dotIdx = Math.max(0, dots.length - 7 + i);
    const dwDone = dots[dotIdx] ? 1 : 0;
    const mealCount = (nutrition?.days?.[iso]?.meals || []).length;
    const hadWorkout = (workouts?.history || []).some((w) => w.date === iso) ? 1 : 0;
    const hadBw = (bwEntries || []).some((b) => b.date === iso) ? 1 : 0;
    const habitBase = habits.length > 0 ? habits.filter((h) => h.done).length / habits.length : 0;

    if (filter === 'metrics') {
      const energyPct = ((sleep?.energy || 0) / 5) * 32;
      const bwScore = hadBw ? 24 : 0;
      const pageScore = pagesPct * 0.35;
      return Math.max(8, Math.min(98, Math.round(8 + energyPct + bwScore + pageScore + hadWorkout * 14)));
    }
    if (filter === 'shared') {
      const sharedCount = habits.filter((h) => (h.tags || []).includes('shared')).length;
      if (!sharedCount && !hadWorkout) return 8;
      return Math.min(100, Math.round(10 + (dwDone ? 35 : 0) + habitBase * 45 + hadWorkout * 15));
    }
    if (filter === 'habits') {
      if (habits.length === 0) return 8;
      return Math.min(100, Math.round(10 + (dwDone ? 38 : 0) + habitBase * 50));
    }
    // Overall filter: blend real daily logs only (quiet baseline when clean/empty)
    const signal =
      8 +
      (dwDone ? 32 : 0) +
      Math.min(28, mealCount * 9) +
      hadWorkout * 22 +
      hadBw * 14 +
      (i === 6 ? Math.round(habitBase * 24) : 0);
    return Math.max(8, Math.min(100, signal));
  });

  // Smoothly interpolate 7 anchors into 37 fine vertical bars for the wave silhouette
  const bars = [];
  const totalBars = 37;
  for (let i = 0; i < totalBars; i++) {
    const pos = (i / (totalBars - 1)) * 6;
    const lo = Math.floor(pos);
    const hi = Math.min(6, lo + 1);
    const frac = pos - lo;
    const smoothFrac = frac * frac * (3 - 2 * frac);
    const val = baseWeek[lo] * (1 - smoothFrac) + baseWeek[hi] * smoothFrac;
    const pct = Math.max(8, Math.min(100, Math.round(val)));
    let tier = 'mid';
    if (pct >= 80) tier = 'peak';
    else if (pct >= 55) tier = 'high';
    else if (pct < 25) tier = 'low';
    bars.push({ pct, tier });
  }
  return bars;
}

function buildMonthCalendarCells(deepWork, friends, showSharedAvatars) {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const firstDay = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const prevMonthDays = new Date(year, month, 0).getDate();
  // Monday-first index (0=Mon .. 6=Sun)
  const leading = (firstDay.getDay() + 6) % 7;

  const todayDate = new Date(year, month, now.getDate());
  const dots = deepWork?.dots || deepWork?.heatmap || [];
  const cells = [];

  for (let i = leading - 1; i >= 0; i--) {
    cells.push({ day: prevMonthDays - i, inMonth: false, dotIdx: null, done: false, isToday: false, avatar: null });
  }

  const friendAvatars = (friends || []).filter((f) => f.isFriend).map((f) => f.avatar);

  for (let d = 1; d <= daysInMonth; d++) {
    const cellDate = new Date(year, month, d);
    const diffDays = Math.round((todayDate - cellDate) / 86400000);
    const dotIdx = diffDays >= 0 && diffDays < dots.length ? dots.length - 1 - diffDays : null;
    const isToday = diffDays === 0;
    const done = dotIdx !== null ? Boolean(dots[dotIdx]) : false;

    let avatar = null;
    if (showSharedAvatars && friendAvatars.length > 0 && diffDays >= 0 && diffDays <= 14) {
      if (diffDays === 1) avatar = friendAvatars[0];
      else if (diffDays === 3) avatar = friendAvatars[1 % friendAvatars.length];
      else if (diffDays === 7) avatar = friendAvatars[2 % friendAvatars.length];
      else if (diffDays === 11) avatar = friendAvatars[3 % friendAvatars.length];
    }

    cells.push({ day: d, inMonth: true, dotIdx, done, isToday, avatar });
  }

  const trailing = (7 - (cells.length % 7)) % 7;
  for (let t = 1; t <= trailing; t++) {
    cells.push({ day: t, inMonth: false, dotIdx: null, done: false, isToday: false, avatar: null });
  }

  return {
    monthTitle: now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
    cells,
  };
}

export function renderTrackersView() {
  const { profile, trackers, friends } = store.state;
  const filter = store.ui.trackersFilter || 'all';
  const matchFilter = (tags = []) => filter === 'all' || tags.includes(filter);

  const habits = trackers.habits || [];
  const deepWork = habits.find((h) => h.id === 'habit-deepwork') || habits[0];
  const otherHabits = habits.filter((h) => h.id !== deepWork?.id);
  const filteredOtherHabits = otherHabits.filter((h) => matchFilter(h.tags));

  const pages = trackers.pagesRead;
  const pagesGoal = profile.targets?.pagesGoal || pages.target || 30;
  const pagesPct = Math.min(100, Math.round((pages.value / Math.max(1, pagesGoal)) * 100));

  const sleep = trackers.sleep;
  const sleepEnergyPct = sleep.energy ? Math.min(100, Math.round((sleep.energy / 5) * 100)) : 0;

  const bw = trackers.bodyweight;
  const bwEntries = bw.entries || [];
  const hasBw = bwEntries.length > 0;
  const latestBw = hasBw ? Number(bwEntries[bwEntries.length - 1]?.kg ?? bwEntries[bwEntries.length - 1]?.weightKg ?? 0) : null;
  const firstBw = hasBw ? Number(bwEntries[0]?.kg ?? bwEntries[0]?.weightKg ?? latestBw) : null;
  const bwDelta = hasBw ? Number((latestBw - firstBw).toFixed(1)) : 0;
  const bwDeltaPill = bwDelta === 0 ? '0.0 kg' : `${bwDelta > 0 ? '+' : ''}${bwDelta.toFixed(1)} kg`;
  const bwPct = hasBw ? Math.min(100, Math.max(30, Math.round(70 + (firstBw - latestBw) * 25))) : 0;

  const customs = trackers.custom || [];
  const filteredCustoms = customs.filter((c) => matchFilter(c.tags || ['habits']));

  // Consistency summary metrics (filter-aware)
  const dwDots = deepWork?.dots || deepWork?.heatmap || [];
  const dwDoneCount = dwDots.filter(Boolean).length;
  const dwPct = deepWork ? Math.round((dwDoneCount / Math.max(1, dwDots.length)) * 100) : 0;
  const allFilteredHabits = habits.filter((h) => matchFilter(h.tags));
  const habitsDoneToday = allFilteredHabits.filter((h) => h.done).length;
  const habitPct = allFilteredHabits.length > 0 ? Math.round((habitsDoneToday / allFilteredHabits.length) * 100) : 0;

  let kpiNumber = dwDoneCount + habits.reduce((sum, h) => sum + (h.streak || 0), 0) + pages.value;
  let overallPct = habits.length > 0 ? Math.round(dwPct * 0.5 + habitPct * 0.3 + pagesPct * 0.2) : Math.round(pagesPct * 0.5 + sleepEnergyPct * 0.5);
  let kpiSub = 'Total logged actions & streak days';
  if (filter === 'metrics') {
    kpiNumber = pages.value + bwEntries.length + (sleep.energy || 0);
    overallPct = Math.round((pagesPct + sleepEnergyPct) / 2);
    kpiSub = 'Metrics & recovery score';
  } else if (filter === 'shared') {
    const sharedHabits = habits.filter((h) => (h.tags || []).includes('shared'));
    kpiNumber = dwDoneCount + sharedHabits.reduce((sum, h) => sum + (h.streak || 0), 0);
    overallPct = sharedHabits.length > 0 ? Math.round((sharedHabits.filter((h) => h.done).length / sharedHabits.length) * 50 + dwPct * 0.5) : 0;
    kpiSub = 'Shared accountability logs';
  }

  const waveBars = buildWaveBars(filter, deepWork, habits, pagesPct, sleep, bwEntries, customs);
  const calView = store.ui.trackersCalView || 'month';
  const showSharedAvatars = filter === 'all' || filter === 'shared';
  const calData = buildMonthCalendarCells(deepWork, friends, showSharedAvatars);

  const showDeepWorkCard = Boolean(deepWork) && matchFilter(deepWork.tags);
  const showCalendarCard = filter !== 'metrics';
  const showPagesCard = matchFilter(pages.tags);
  const showSleepCard = matchFilter(sleep.tags);
  const showBwCard = matchFilter(bw.tags);
  const hasBentoItems = showPagesCard || showSleepCard || showBwCard || showDeepWorkCard || filteredCustoms.length > 0;

  return `
    <main class="screen-main compact-gap">
      <!-- 1. Static Header -->
      <header class="page-sticky-header flex items-center justify-between gap-md">
        <h1 class="t-headline-lg text-white">Trackers</h1>
        <button type="button" data-action="new-tracker" class="btn-primary shrink-0">+ New</button>
      </header>

      <!-- Filter Bar -->
      <div class="filter-pills" role="tablist" aria-label="Filter trackers">
        ${FILTERS.map(
          (f) => `
          <button type="button" role="tab" aria-selected="${filter === f.id}" data-filter="${f.id}" class="filter-pill">
            ${escapeHtml(f.label)}
          </button>
        `
        ).join('')}
      </div>

      <!-- 2. Consistency Trends Hero Card -->
      <section aria-label="Consistency trends">
        <article class="consistency-card">
          <div class="flex items-center justify-between gap-sm">
            <h2 class="t-title-md text-white">Consistency Trends</h2>
            <span class="t-label-md text-coral tabular-nums" style="font-weight:700;">${overallPct}%</span>
          </div>

          <div class="flex items-end justify-between gap-sm flex-wrap">
            <div class="flex flex-col">
              <span class="t-display-lg text-white tabular-nums" style="font-size:34px;line-height:38px;">${formatNumber(kpiNumber)}</span>
              <span class="t-caption text-muted">${escapeHtml(kpiSub)}</span>
            </div>

            <div class="consistency-legend" aria-label="Intensity legend">
              <span class="legend-item"><span class="legend-dot" style="background:var(--soft-border);"></span>Low</span>
              <span class="legend-item"><span class="legend-dot" style="background:var(--neutral-gray);"></span>Mid</span>
              <span class="legend-item"><span class="legend-dot" style="background:var(--vermilion-coral);"></span>Peak</span>
            </div>
          </div>

          <div class="wave-chart-wrap" aria-label="Weekly consistency wave chart">
            <div class="wave-bars-row">
              ${waveBars
                .map(
                  (b) => `<span class="wave-bar ${b.tier}" style="height:${b.pct}%;"></span>`
                )
                .join('')}
            </div>
            <div class="wave-axis-labels">
              <span class="t-caption text-muted">Mon</span>
              <span class="t-caption text-muted">Thu</span>
              <span class="t-caption text-muted">Sun</span>
            </div>
          </div>
        </article>
      </section>

      <!-- 3. Interactive Calendar & Streak Overview Card -->
      ${
        showCalendarCard
          ? `
        <section aria-label="Calendar and streak overview">
          <article class="cal-overview-card">
            <div class="flex items-center justify-between gap-sm">
              <h2 class="t-title-md text-white">${escapeHtml(calData.monthTitle)}</h2>
              <button type="button" data-action="toggle-cal-view" class="cal-period-btn">
                <span>${calView === 'month' ? 'This Month' : '28-Day Grid'}</span>
                ${icon('keyboard_arrow_down', 14)}
              </button>
            </div>

            ${
              calView === 'month'
                ? `
              <div class="flex flex-col gap-xs">
                <div class="cal-weekdays">
                  ${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => `<span class="t-caption text-muted">${d}</span>`).join('')}
                </div>
                <div class="cal-days-grid">
                  ${calData.cells
                    .map((c) => {
                      const canEdit = Boolean(deepWork) && c.dotIdx !== null;
                      const ringClass = c.isToday
                        ? c.done
                          ? 'today'
                          : 'today pending-ring'
                        : '';
                      const dotClass =
                        c.dotIdx === null
                          ? ''
                          : c.done
                            ? 'done'
                            : c.isToday
                              ? 'today-pending'
                              : '';
                      return `
                        <div class="cal-day-cell">
                          <button type="button" ${canEdit ? `data-heatmap-dot="${c.dotIdx}" data-habit-id="${escapeHtml(deepWork.id)}"` : 'data-cal-readonly'} class="cal-day-btn ${c.inMonth ? '' : 'other-month'} ${canEdit ? 'editable' : ''} ${ringClass} ${c.avatar ? 'has-shared-avatar' : ''}" aria-label="${c.inMonth ? `Day ${c.day}` : 'Adjacent month'}">
                            ${safeMediaUrl(c.avatar) ? `<img src="${escapeHtml(safeMediaUrl(c.avatar))}" alt="" class="cal-day-avatar">` : ''}
                            <span class="${c.avatar ? 'cal-day-avatar-num' : ''}">${c.day}</span>
                          </button>
                          <span class="cal-dot-mark ${dotClass}"></span>
                        </div>
                      `;
                    })
                    .join('')}
                </div>
              </div>
            `
                : `
              <div class="heatmap-grid" aria-label="4-week completion grid" style="margin:0 auto;">
                ${(dwDots.length ? dwDots : Array(28).fill(false))
                  .map((done, i) => {
                    const isLast = i === 27;
                    const cls = done ? 'done' : isLast ? 'today-pending' : '';
                    return `<button type="button" ${deepWork ? `data-heatmap-dot="${i}" data-habit-id="${escapeHtml(deepWork.id)}"` : 'data-cal-readonly'} aria-label="Day ${i + 1} ${done ? 'completed' : 'incomplete'}" class="heatmap-dot ${cls}"></button>`;
                  })
                  .join('')}
              </div>
            `
            }

            ${
              deepWork
                ? `<div class="cal-footer-bar">
                    <div class="flex items-center gap-sm min-w-0">
                      <span class="t-label-md text-white truncate">${escapeHtml(deepWork.title)}</span>
                      <span class="tracker-delta-pill coral tabular-nums shrink-0">${deepWork.streak || 0}d streak</span>
                    </div>
                    <button type="button" data-log-habit="${escapeHtml(deepWork.id)}" aria-pressed="${deepWork.done}" class="${deepWork.done ? 'btn-primary' : 'btn-secondary'} shrink-0" style="padding:6px 14px;font-size:12px;">
                      ${deepWork.done ? 'Logged' : 'Log today'}
                    </button>
                  </div>`
                : `<div class="cal-footer-bar">
                    <span class="t-body-sm text-muted">No daily habits tracked yet</span>
                    <button type="button" data-action="new-tracker" class="btn-secondary shrink-0" style="padding:6px 14px;font-size:12px;">+ Add habit</button>
                  </div>`
            }
          </article>
        </section>
      `
          : ''
      }

      <!-- 4. 2x2 Bento Metric & Interactive Tracker Grid -->
      ${
        hasBentoItems
          ? `
        <section aria-label="Metric and interactive trackers" class="grid-2">
          ${
            showPagesCard
              ? `
            <article class="tracker-bento-card">
              <div class="tracker-bento-top">
                <h2 class="t-label-md text-white truncate">${escapeHtml(pages.title || 'Pages read')}</h2>
                <span class="tracker-bento-icon">${icon('book', 14)}</span>
              </div>

              <div class="flex flex-col gap-xs">
                <div class="tracker-bento-val-row">
                  <span class="t-headline-md text-white tabular-nums">${pages.value}</span>
                  <span class="tracker-delta-pill tabular-nums">${pagesPct}%</span>
                </div>
                <span class="t-caption text-muted tabular-nums">/ ${pagesGoal} pages</span>
              </div>

              <div class="flex flex-col gap-sm">
                <div class="tracker-progress-row">
                  <div class="tracker-progress-track">
                    <div class="tracker-progress-fill" style="width:${pagesPct}%;"></div>
                  </div>
                </div>
                <div class="flex items-center justify-between gap-xs">
                  <button type="button" data-action="pages-minus" aria-label="Decrease pages read" class="btn-icon outlined" style="width:32px;height:32px;background:var(--charcoal-thumb);">
                    ${icon('remove', 16)}
                  </button>
                  <button type="button" data-action="pages-plus" aria-label="Increase pages read" class="btn-icon outlined" style="width:32px;height:32px;background:var(--charcoal-thumb);">
                    ${icon('add', 16)}
                  </button>
                </div>
              </div>
            </article>
          `
              : ''
          }

          ${
            showSleepCard
              ? `
            <article class="tracker-bento-card">
              <div class="tracker-bento-top">
                <h2 class="t-label-md text-white truncate">Sleep &amp; energy</h2>
                <span class="tracker-bento-icon">${icon('moon', 14)}</span>
              </div>

              <button type="button" data-action="edit-sleep" class="flex flex-col gap-xs" style="text-align:left;" title="Tap to edit sleep duration">
                <div class="tracker-bento-val-row">
                  <span class="t-headline-md text-white tabular-nums">${sleep.hours}h ${String(sleep.minutes).padStart(2, '0')}m</span>
                  <span class="tracker-delta-pill">${escapeHtml(sleep.energy ? (SLEEP_LABELS[sleep.energy - 1] || 'Logged') : 'Not logged')}</span>
                </div>
                <span class="t-caption text-muted">Tap time to edit</span>
              </button>

              <div class="flex flex-col gap-sm">
                <div class="flex items-center justify-between gap-xs" role="group" aria-label="Energy rating">
                  <div class="flex items-center gap-xs">
                    ${[1, 2, 3, 4, 5]
                      .map(
                        (n) => `
                      <button type="button" data-energy-dot="${n}" aria-label="Energy ${n} of 5" class="energy-dot ${n <= sleep.energy ? 'active' : ''}" style="width:14px;height:14px;"></button>
                    `
                      )
                      .join('')}
                  </div>
                  <span class="t-caption text-muted tabular-nums">${sleep.energy}/5</span>
                </div>
              </div>
            </article>
          `
              : ''
          }

          ${
            showBwCard
              ? `
            <button type="button" data-action="edit-bodyweight" class="tracker-bento-card interactive">
              <div class="tracker-bento-top">
                <h2 class="t-label-md text-white truncate">Bodyweight</h2>
                <span class="tracker-bento-icon" title="${bw.privacy === 'just_me' ? 'Private' : 'Friends'}">
                  ${bw.privacy === 'just_me' ? icon('lock', 13) : icon('group', 13)}
                </span>
              </div>

              <div class="flex flex-col gap-xs">
                <div class="tracker-bento-val-row">
                  <span class="t-headline-md text-white tabular-nums">${latestBw !== null ? `${latestBw.toFixed(1)} kg` : '-- kg'}</span>
                  <span class="tracker-delta-pill ${bwDelta <= 0 ? '' : 'coral'} tabular-nums">${escapeHtml(bwDeltaPill)}</span>
                </div>
                <span class="t-caption text-muted">${hasBw ? `${bw.privacy === 'just_me' ? 'Private · ' : ''}logged` : 'Tap to log weight'}</span>
              </div>

              <div class="flex flex-col gap-xs w-full">
                <svg class="w-full" height="24" viewBox="0 0 120 36" fill="none" role="img" aria-label="Bodyweight trend">
                  <path d="${buildSparklinePath(bwEntries)}" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path>
                </svg>
                <div class="tracker-progress-row">
                  <div class="tracker-progress-track">
                    <div class="tracker-progress-fill" style="width:${bwPct}%;"></div>
                  </div>
                  <span class="t-caption text-muted tabular-nums">${bwEntries.length}d</span>
                </div>
              </div>
            </button>
          `
              : ''
          }

          ${
            showDeepWorkCard
              ? `
            <article class="tracker-bento-card">
              <div class="tracker-bento-top">
                <h2 class="t-label-md text-white truncate">${escapeHtml(deepWork.title)}</h2>
                <span class="tracker-bento-icon">${icon('timer', 14)}</span>
              </div>

              <div class="flex flex-col gap-xs">
                <div class="tracker-bento-val-row">
                  <span class="t-headline-md text-white tabular-nums">${deepWork.streak || 0}d</span>
                  <span class="tracker-delta-pill coral">streak</span>
                </div>
                <span class="t-caption text-muted">${dwDoneCount}/28 days logged</span>
              </div>

              <div class="flex flex-col gap-sm">
                <div class="tracker-progress-row">
                  <div class="tracker-progress-track">
                    <div class="tracker-progress-fill ${deepWork.done ? '' : 'coral'}" style="width:${dwPct}%;"></div>
                  </div>
                  <span class="t-caption text-muted tabular-nums">${dwPct}%</span>
                </div>
                <button type="button" data-log-habit="${escapeHtml(deepWork.id)}" aria-pressed="${deepWork.done}" class="${deepWork.done ? 'btn-primary' : 'btn-secondary'} w-full" style="padding:6px 10px;font-size:12px;">
                  ${deepWork.done ? 'Logged' : 'Log today'}
                </button>
              </div>
            </article>
          `
              : ''
          }

          ${filteredCustoms.map((c) => renderCustomBentoCard(c)).join('')}
        </section>
      `
          : ''
      }

      <!-- 5. Today's Habits & Check-In Feed -->
      ${
        filteredOtherHabits.length > 0
          ? `
        <section class="flex flex-col gap-sm" aria-label="Today's habits">
          <div class="flex items-center justify-between gap-sm">
            <h2 class="t-title-md text-white">Today</h2>
            <span class="t-label-sm text-muted tabular-nums">${filteredOtherHabits.length} ${filteredOtherHabits.length === 1 ? 'Habit' : 'Habits'}</span>
          </div>

          <div class="flex flex-col gap-sm">
            ${filteredOtherHabits
              .map((h, idx) => {
                const meta = getHabitMeta(h);
                const isShared = (h.tags || []).includes('shared');
                const friendAvs = isShared ? (friends || []).filter((f) => f.isFriend).slice(idx % 2, (idx % 2) + 2) : [];
                return `
                  <div class="today-habit-card">
                    <button type="button" data-log-habit="${escapeHtml(h.id)}" aria-pressed="${h.done}" class="flex items-center gap-md min-w-0 flex-1 text-left">
                      <span class="today-habit-icon ${h.done ? 'done' : ''}">
                        ${h.done ? icon('check', 16) : icon(meta.ic, 17)}
                      </span>
                      <div class="flex flex-col gap-xs min-w-0 flex-1">
                        <span class="t-title-md ${h.done ? 'text-muted' : 'text-white'} truncate" style="font-size:15px;">${escapeHtml(h.title)}</span>
                        <div class="flex items-center gap-sm">
                          ${
                            friendAvs.filter((f) => safeMediaUrl(f.avatar)).length > 0
                              ? `<span class="mini-avatar-stack">${friendAvs.map((f) => safeMediaUrl(f.avatar) ? `<img src="${escapeHtml(safeMediaUrl(f.avatar))}" alt="${escapeHtml(f.firstName)}">` : '').join('')}</span>`
                              : ''
                          }
                          <span class="t-caption text-muted truncate">${escapeHtml(meta.sub)}${isShared ? ' · Shared' : ''}</span>
                        </div>
                      </div>
                    </button>

                    <div class="flex items-center gap-xs shrink-0">
                      <button type="button" data-log-habit="${escapeHtml(h.id)}" aria-pressed="${h.done}" class="today-habit-pill ${h.done ? 'done' : ''} tabular-nums">
                        ${h.done ? icon('check', 12) : ''}
                        <span>${h.streak}d</span>
                      </button>
                      <button type="button" data-delete-tracker="${escapeHtml(h.id)}" aria-label="Delete habit ${escapeHtml(h.title)}" class="btn-icon text-muted" style="width:28px;height:28px;opacity:0.65;">
                        ${icon('trash', 14)}
                      </button>
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        </section>
      `
          : ''
      }

      <!-- 6. Build Your Own Tracker Card -->
      <button type="button" data-action="new-tracker" class="dashed-create-card" style="border-radius:var(--radius-xl);">
        <span class="t-label-md text-white">+ Build your own tracker</span>
        <span class="t-caption text-muted">Check-in, counter, timer, or scale · choose who sees it</span>
      </button>
    </main>
    ${renderBottomDock('trackers')}
  `;
}

function renderCustomBentoCard(c) {
  const privacyTag = c.privacy === 'just_me' ? 'Private' : c.privacy === 'everyone' ? 'Everyone' : 'Friends';
  let middleHtml = '';
  let footerHtml = '';

  if (c.kind === 'checkin') {
    middleHtml = `
      <div class="flex flex-col gap-xs">
        <div class="tracker-bento-val-row">
          <span class="t-headline-md text-white tabular-nums">${c.streak || 0}d</span>
          <span class="tracker-delta-pill">${c.done ? 'Done' : 'Pending'}</span>
        </div>
        <span class="t-caption text-muted">${privacyTag}</span>
      </div>
    `;
    footerHtml = `
      <button type="button" data-custom-checkin="${escapeHtml(c.id)}" class="${c.done ? 'btn-primary' : 'btn-secondary'} w-full" style="padding:6px 10px;font-size:12px;">
        ${c.done ? 'Done today' : 'Log today'}
      </button>
    `;
  } else if (c.kind === 'counter') {
    const pct = Math.min(100, Math.round(((c.value || 0) / Math.max(1, c.target || 1)) * 100));
    middleHtml = `
      <div class="flex flex-col gap-xs">
        <div class="tracker-bento-val-row">
          <span class="t-headline-md text-white tabular-nums">${c.value || 0}</span>
          <span class="tracker-delta-pill tabular-nums">${pct}%</span>
        </div>
        <span class="t-caption text-muted tabular-nums">/ ${c.target} ${escapeHtml(c.unit || '')}</span>
      </div>
    `;
    footerHtml = `
      <div class="flex flex-col gap-sm">
        <div class="tracker-progress-row">
          <div class="tracker-progress-track">
            <div class="tracker-progress-fill" style="width:${pct}%;"></div>
          </div>
        </div>
        <div class="flex items-center justify-between gap-xs">
          <button type="button" data-custom-dec="${escapeHtml(c.id)}" class="btn-icon outlined" style="width:32px;height:32px;background:var(--charcoal-thumb);">${icon('remove', 16)}</button>
          <button type="button" data-custom-inc="${escapeHtml(c.id)}" class="btn-icon outlined" style="width:32px;height:32px;background:var(--charcoal-thumb);">${icon('add', 16)}</button>
        </div>
      </div>
    `;
  } else if (c.kind === 'timer') {
    const running = Boolean(store.ui.customTimerRunning[c.id]);
    const isFinished = (c.timerSeconds || 0) <= 0;
    middleHtml = `
      <div class="flex flex-col gap-xs">
        <span data-live-custom-timer="${escapeHtml(c.id)}" class="t-headline-md text-white tabular-nums">${formatRestClock(c.timerSeconds || 0)}</span>
        <span class="t-caption text-muted">${privacyTag} · ${isFinished ? 'Completed' : 'Timer'}</span>
      </div>
    `;
    footerHtml = isFinished
      ? `<button type="button" data-reset-timer="${escapeHtml(c.id)}" class="btn-secondary w-full" style="padding:6px 10px;font-size:12px;">Reset timer</button>`
      : `<button type="button" data-custom-timer="${escapeHtml(c.id)}" class="${running ? 'btn-secondary' : 'btn-primary'} w-full" style="padding:6px 10px;font-size:12px;">
          ${running ? 'Pause' : 'Start'}
        </button>`;
  } else {
    const rating = c.rating || 3;
    middleHtml = `
      <div class="flex flex-col gap-xs">
        <div class="tracker-bento-val-row">
          <span class="t-headline-md text-white tabular-nums">${rating}/5</span>
          <span class="tracker-delta-pill">Scale</span>
        </div>
        <span class="t-caption text-muted">${privacyTag}</span>
      </div>
    `;
    footerHtml = `
      <div class="flex items-center gap-xs">
        ${[1, 2, 3, 4, 5]
          .map(
            (n) => `
          <button type="button" data-custom-scale="${escapeHtml(c.id)}" data-val="${n}" class="energy-dot ${n <= rating ? 'active' : ''}" style="width:14px;height:14px;" aria-label="Rate ${n} of 5"></button>
        `
          )
          .join('')}
      </div>
    `;
  }

  return `
    <article class="tracker-bento-card">
      <div class="tracker-bento-top">
        <h2 class="t-label-md text-white truncate">${escapeHtml(c.title)}</h2>
        <button type="button" data-delete-tracker="${escapeHtml(c.id)}" aria-label="Delete tracker" class="text-muted shrink-0" style="padding:2px;">
          ${icon('trash', 14)}
        </button>
      </div>
      ${middleHtml}
      ${footerHtml}
    </article>
  `;
}

export function bindTrackersView(container) {
  bindBottomDock(container);

  container.querySelectorAll('[data-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.ui.trackersFilter = btn.getAttribute('data-filter');
      store.notify('state');
    });
  });

  container.querySelectorAll('[data-action="new-tracker"]').forEach((btn) => {
    btn.addEventListener('click', () => openCreateTrackerModal());
  });

  container.querySelector('[data-action="toggle-cal-view"]')?.addEventListener('click', () => {
    store.ui.trackersCalView = store.ui.trackersCalView === 'month' ? 'grid28' : 'month';
    store.notify('state');
  });

  container.querySelectorAll('[data-cal-readonly]').forEach((btn) => {
    btn.addEventListener('click', () => {
      showToast('Select a date in the last 28 days to toggle');
    });
  });

  container.querySelectorAll('[data-heatmap-dot]').forEach((dot) => {
    dot.addEventListener('click', async () => {
      const id = dot.getAttribute('data-habit-id');
      const idx = Number(dot.getAttribute('data-heatmap-dot'));
      await store.toggleHabit(id, idx);
    });
  });

  container.querySelectorAll('[data-log-habit]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-log-habit');
      await store.toggleHabit(id);
    });
  });

  container.querySelector('[data-action="pages-minus"]')?.addEventListener('click', async () => {
    await store.updateTracker('pages', { delta: -1 });
  });

  container.querySelector('[data-action="pages-plus"]')?.addEventListener('click', async () => {
    await store.updateTracker('pages', { delta: 1 });
  });

  container.querySelector('[data-action="edit-sleep"]')?.addEventListener('click', () => {
    openSleepEditModal();
  });

  container.querySelectorAll('[data-energy-dot]').forEach((dot) => {
    dot.addEventListener('click', async () => {
      const energy = Number(dot.getAttribute('data-energy-dot'));
      await store.updateTracker('sleep', { energy });
    });
  });

  container.querySelector('[data-action="edit-bodyweight"]')?.addEventListener('click', () => {
    openBodyweightModal();
  });

  // Custom trackers
  container.querySelectorAll('[data-custom-checkin]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-custom-checkin');
      const item = store.state.trackers.custom.find((x) => x.id === id);
      if (!item) return;
      const done = !item.done;
      await store.updateTracker(id, {
        done,
        streak: Math.max(0, (item.streak || 0) + (done ? 1 : -1)),
      });
    });
  });

  container.querySelectorAll('[data-custom-inc], [data-custom-dec]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const isInc = btn.hasAttribute('data-custom-inc');
      const id = btn.getAttribute(isInc ? 'data-custom-inc' : 'data-custom-dec');
      const item = store.state.trackers.custom.find((x) => x.id === id);
      if (!item) return;
      await store.updateTracker(id, {
        value: Math.max(0, (item.value || 0) + (isInc ? 1 : -1)),
      });
    });
  });

  container.querySelectorAll('[data-custom-timer]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-custom-timer');
      const wasRunning = Boolean(store.ui.customTimerRunning[id]);
      store.ui.customTimerRunning[id] = !wasRunning;
      store._ensureClock();
      if (wasRunning) {
        const item = store.state.trackers.custom.find((x) => x.id === id);
        if (item) {
          await store.updateTracker(id, { timerSeconds: item.timerSeconds || 0 });
          return;
        }
      }
      store.notify('state');
    });
  });

  container.querySelectorAll('[data-reset-timer]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-reset-timer');
      const item = store.state.trackers.custom.find((x) => x.id === id);
      if (!item) return;
      store.ui.customTimerRunning[id] = false;
      store._ensureClock();
      await store.updateTracker(id, { timerSeconds: item.initialTimerSeconds || 900, done: false });
    });
  });

  container.querySelectorAll('[data-custom-scale]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-custom-scale');
      const rating = Number(btn.getAttribute('data-val'));
      await store.updateTracker(id, { rating });
    });
  });

  container.querySelectorAll('[data-delete-tracker]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-delete-tracker');
      await store.deleteTracker(id);
      showToast('Tracker deleted');
    });
  });
}
