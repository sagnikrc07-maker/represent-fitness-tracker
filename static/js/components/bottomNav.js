/** Shared 5-tab bottom navigation bar and minimized live workout indicator. */

import { router } from '../router.js';
import { store } from '../store.js';
import { escapeHtml, formatDurationClock, icon } from '../utils.js';

const TABS = [
  { id: 'today', label: 'Today', icon: 'home', route: '#/today' },
  { id: 'gym', label: 'Gym', icon: 'fitness_center', route: '#/gym' },
  { id: 'nutrition', label: 'Nutrition', icon: 'restaurant', route: '#/nutrition' },
  { id: 'trackers', label: 'Trackers', icon: 'check_circle', route: '#/trackers' },
  { id: 'friends', label: 'Friends', icon: 'group', route: '#/friends' },
];

export function renderBottomDock(activeTab) {
  const activeWorkout = store.state?.workouts?.activeWorkout;
  const miniBar = activeWorkout
    ? `
      <button type="button" data-action="resume-workout" class="mini-workout-bar card-interactive">
        <div class="flex items-center gap-sm min-w-0">
          <span class="dot-indicator" style="background-color: var(--vermilion-coral);"></span>
          <div class="flex flex-col min-w-0">
            <span class="t-label-sm text-white truncate">${escapeHtml(activeWorkout.title)}</span>
            <span class="t-caption text-muted tabular-nums" data-live-mini-timer>${formatDurationClock(activeWorkout.elapsedSeconds)}</span>
          </div>
        </div>
        <span class="t-label-sm text-coral shrink-0">Resume ›</span>
      </button>
    `
    : '';

  return `
    <div class="bottom-dock">
      ${miniBar}
      <nav aria-label="Main navigation" class="bottom-nav">
        <div class="grid-5 items-center">
          ${TABS.map((t) => {
            const current = t.id === activeTab;
            return `
              <a href="${t.route}" class="nav-item" ${current ? 'aria-current="page"' : ''}>
                ${icon(t.icon, 22, '', current)}
                <span class="t-caption ${current ? 'text-white' : 'text-muted'}">${t.label}</span>
              </a>
            `;
          }).join('')}
        </div>
      </nav>
    </div>
  `;
}

export function bindBottomDock(container) {
  const resumeBtn = container.querySelector('[data-action="resume-workout"]');
  if (resumeBtn) {
    resumeBtn.addEventListener('click', () => {
      router.navigate('#/gym/active');
    });
  }
}
