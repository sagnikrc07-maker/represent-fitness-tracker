/** Screen 7: Friend Profile & Live Timeline. */

import { showToast } from '../components/toast.js';
import { router } from '../router.js';
import { store } from '../store.js';
import { escapeHtml, formatNumber, icon, renderAvatarHtml, safeMediaUrl } from '../utils.js';

const PROFILE_TABS = [
  { id: 'routine', label: "Today's routine" },
  { id: 'nutrition', label: 'Nutrition' },
  { id: 'splits', label: 'Gym splits' },
  { id: 'trackers', label: 'Trackers' },
];

export function renderFriendProfileView(friendId) {
  const friend =
    (store.state.friends || []).find((f) => f.id === friendId) || store.state.friends[0];
  if (!friend) {
    return `<main class="screen-main"><p class="t-body-md text-muted">Friend not found.</p></main>`;
  }

  const activeTab = store.ui.friendProfileTab || 'routine';
  const dayName = new Date().toLocaleDateString('en-US', { weekday: 'long' });
  const rp = friend.routineProgress || { completed: 0, total: 0 };
  const pct = Math.min(100, Math.round((rp.completed / Math.max(1, rp.total)) * 100));

  return `
    <div style="padding:var(--space-lg) var(--space-xl) var(--space-xl);min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;justify-content:space-between;gap:var(--space-lg);">
      <!-- Top Navigation -->
      <header class="page-sticky-header flex items-center justify-between gap-sm">
        <button type="button" data-action="back" aria-label="Go back" class="btn-icon shrink-0" style="margin-left:-8px;">
          ${icon('chevron_left', 22)}
        </button>

        <h1 class="t-title-md text-white truncate">${escapeHtml(friend.name)}</h1>

        <div class="flex items-center gap-xs shrink-0">
          <button type="button" data-action="share-profile" aria-label="Share profile" class="btn-icon text-muted">
            ${icon('ios_share', 20)}
          </button>
          <button type="button" data-action="more-profile" aria-label="More options" class="btn-icon text-muted" style="margin-right:-8px;">
            ${icon('more_horiz', 20)}
          </button>
        </div>
      </header>

      <!-- Profile Header & Tabs -->
      <main class="flex-1 flex flex-col gap-xl">
        <section class="flex flex-col items-center gap-md" style="text-align:center;" aria-label="${escapeHtml(friend.name)} profile">
          <div style="position:relative;">
            ${renderAvatarHtml(friend.avatar, friend.name, '', 'width:80px;height:80px;border-radius:9999px;object-fit:cover;border:1px solid var(--soft-border);')}
            ${friend.activeNow
      ? `<span aria-label="Active now" style="position:absolute;bottom:2px;right:2px;width:14px;height:14px;border-radius:9999px;background:var(--available-green);border:2px solid var(--obsidian-black);"></span>`
      : ''
    }
          </div>

          <div class="flex flex-col gap-xs">
            <h1 class="t-headline-md text-white">${escapeHtml(friend.name)}</h1>
            <span class="t-body-sm text-muted">${escapeHtml(friend.handle)}</span>
          </div>

          <p class="t-body-sm text-muted" style="max-width:300px;margin:0;">
            ${escapeHtml(friend.bio)}
          </p>

          <!-- Action Row -->
          <div class="flex items-center justify-center gap-sm" style="padding-top:4px;">
            <button type="button" data-action="toggle-friend" data-friend-id="${escapeHtml(friend.id)}" class="btn-secondary" style="padding:8px 16px;background:var(--charcoal-elevated);">
              <span>${friend.isFriend ? 'Friends' : 'Add friend'}</span>
              ${friend.isFriend ? icon('check', 15) : ''}
            </button>

            <button type="button" data-action="nudge-friend" data-friend-id="${escapeHtml(friend.id)}" aria-pressed="${Boolean(friend.nudged)}" class="btn-primary" style="padding:8px 20px;">
              ${friend.nudged ? 'Nudged' : 'Nudge'}
            </button>
          </div>

          <!-- 3-Stat Strip -->
          <div class="profile-stat-strip">
            <div class="profile-stat-cell">
              <span class="t-title-lg text-white tabular-nums">${escapeHtml(friend.stats?.streak || '0d')}</span>
              <span class="t-caption text-muted">Streak</span>
            </div>
            <div class="profile-stat-cell">
              <span class="t-title-lg text-white tabular-nums">${escapeHtml(friend.stats?.workouts ?? 0)}</span>
              <span class="t-caption text-muted">Workouts</span>
            </div>
            <div class="profile-stat-cell">
              <span class="t-title-lg text-white tabular-nums">${escapeHtml(friend.stats?.macroHit || '0%')}</span>
              <span class="t-caption text-muted">Macro hit</span>
            </div>
          </div>
        </section>

        <!-- Underlined Native iOS Text Tabs -->
        <section class="flex flex-col gap-lg">
          <div role="tablist" aria-label="${escapeHtml(friend.firstName)} profile sections" class="underline-tabs">
            ${PROFILE_TABS.map(
      (t) => `
              <button type="button" role="tab" aria-selected="${activeTab === t.id}" data-profile-tab="${t.id}" class="underline-tab">
                ${escapeHtml(t.label)}
              </button>
            `
    ).join('')}
          </div>

          ${renderTabBody(friend, activeTab, dayName, rp, pct)}
        </section>
      </main>

      <footer style="padding-top:12px;">
        ${(friend.routineTimeline || []).length > 0
      ? `<button type="button" data-action="copy-routine" data-friend-id="${escapeHtml(friend.id)}" class="btn-primary btn-lg">Copy routine to my trackers</button>`
      : `<button type="button" data-action="back" class="btn-secondary btn-lg">Back to Friends</button>`
    }
      </footer>
    </div>
  `;
}

function renderTabBody(friend, tab, dayName, rp, pct) {
  if (tab === 'nutrition') {
    const n = friend.nutrition || { kcal: 0, targetKcal: 2000, protein: 0, carbs: 0, fats: 0, meals: [] };
    return `
      <div class="flex flex-col gap-md">
        <div class="card flex flex-col gap-sm">
          <div class="flex items-baseline justify-between">
            <span class="t-headline-md text-white tabular-nums">${formatNumber(n.kcal)} <span class="t-body-sm text-muted">/ ${formatNumber(n.targetKcal)} kcal</span></span>
            <span class="t-label-sm text-white tabular-nums">${n.protein}g P</span>
          </div>
          <span class="t-caption text-muted tabular-nums">P ${n.protein}g · C ${n.carbs}g · F ${n.fats}g</span>
        </div>

        ${(n.meals || []).length === 0
        ? `<div class="card"><span class="t-body-sm text-muted">No meals shared today.</span></div>`
        : (n.meals || [])
          .map(
            (m) => `
          <div class="card flex items-center gap-md" style="padding:12px;">
            ${safeMediaUrl(m.image) ? `<img src="${escapeHtml(safeMediaUrl(m.image))}" alt="${escapeHtml(m.title)}" style="width:48px;height:48px;border-radius:10px;object-fit:cover;">` : ''}
            <div class="flex flex-col min-w-0 flex-1">
              <span class="t-caption text-muted tabular-nums">${escapeHtml(m.time)}</span>
              <span class="t-title-md text-white truncate">${escapeHtml(m.title)}</span>
              <span class="t-caption text-muted tabular-nums">${m.kcal} kcal · ${m.protein}g protein</span>
            </div>
          </div>
        `
          )
          .join('')
      }
      </div>
    `;
  }

  if (tab === 'splits') {
    const splits = friend.splits || [];
    return `
      <div class="flex flex-col gap-sm">
        ${splits.length === 0
        ? `<div class="card"><span class="t-body-sm text-muted">${escapeHtml(friend.firstName)} hasn't created custom splits yet.</span></div>`
        : splits
          .map(
            (sp, i) => `
          <div class="card flex items-center justify-between gap-md">
            <div class="flex flex-col gap-xs min-w-0">
              <span class="t-title-md text-white">${escapeHtml(sp.title)}</span>
              <span class="t-caption text-muted">${escapeHtml(sp.detail)}</span>
            </div>
            <button type="button" data-copy-split="${i}" class="btn-secondary shrink-0">Save split</button>
          </div>
        `
          )
          .join('')
      }
      </div>
    `;
  }

  if (tab === 'trackers') {
    const items = friend.sharedTrackers || [];
    return `
      <div class="flex flex-col gap-sm">
        ${items.length === 0
        ? `<div class="card"><span class="t-body-sm text-muted">No shared trackers yet.</span></div>`
        : items
          .map(
            (tr) => `
          <div class="card flex items-center justify-between gap-md">
            <div class="flex flex-col gap-xs">
              <span class="t-title-md text-white">${escapeHtml(tr.title)}</span>
              <span class="t-caption text-muted">${escapeHtml(tr.meta)}</span>
            </div>
            <span class="t-label-md text-white tabular-nums">${escapeHtml(tr.value)}</span>
          </div>
        `
          )
          .join('')
      }
      </div>
    `;
  }

  // Default: Today's routine timeline
  return `
    <div class="flex flex-col gap-lg">
      <div class="flex flex-col gap-sm">
        <div class="flex items-center justify-between">
          <h2 class="t-title-md text-white">${escapeHtml(friend.firstName)}'s ${escapeHtml(dayName)}</h2>
          <span class="t-label-sm text-muted tabular-nums">${rp.completed} of ${rp.total} complete</span>
        </div>
        <div class="macro-track">
          <div class="macro-fill" style="width:${pct}%;background-color:var(--pure-white);"></div>
        </div>
      </div>

      <div class="timeline-wrap">
        ${(friend.routineTimeline || []).length === 0
      ? `<div class="card"><span class="t-body-sm text-muted">No daily habits logged yet.</span></div>`
      : `<div class="timeline-rail" aria-hidden="true"></div>`
    }
        ${(friend.routineTimeline || [])
      .map((item) => {
        const dotCls = item.status === 'active' ? 'active' : item.status === 'done' ? 'done' : 'upcoming';
        if (item.status === 'active') {
          return `
                <div class="relative flex items-start gap-md">
                  <span class="t-caption text-white tabular-nums shrink-0" style="width:56px;padding-top:4px;font-weight:500;">${escapeHtml(item.time)}</span>
                  <span class="timeline-dot active" style="margin-top:8px;" aria-hidden="true"></span>
                  <div class="flex-1 min-w-0 flex items-center justify-between gap-sm" style="border-radius:16px;background:var(--charcoal-elevated);border:1px solid var(--soft-border);padding:12px;">
                    <div class="flex flex-col gap-xs min-w-0">
                      <span class="t-caption text-coral">In progress</span>
                      <span class="t-title-md text-white" style="line-height:1.3;">${escapeHtml(item.title)}</span>
                    </div>
                    <button type="button" data-action="cheer-friend" data-friend-id="${escapeHtml(friend.id)}" aria-pressed="${Boolean(friend.cheered)}" class="btn-secondary shrink-0" style="${friend.cheered ? 'border-color:#FFFFFF;' : ''}">
                      ${friend.cheered ? 'Cheered' : 'Cheer'}
                    </button>
                  </div>
                </div>
              `;
        }
        return `
              <div class="relative flex items-start gap-md">
                <span class="t-caption text-muted tabular-nums shrink-0" style="width:56px;padding-top:2px;">${escapeHtml(item.time)}</span>
                <span class="timeline-dot ${dotCls}" aria-hidden="true"></span>
                <div class="flex-1 min-w-0 flex flex-col gap-xs">
                  <span class="${item.status === 'upcoming' ? 't-body-md text-muted' : 't-label-md text-white'}">${escapeHtml(item.title)}</span>
                  ${safeMediaUrl(item.image)
            ? `
                    <div class="flex items-center gap-md" style="border-radius:12px;background:var(--charcoal-surface);border:1px solid var(--soft-border);padding:8px;">
                      <img src="${escapeHtml(safeMediaUrl(item.image))}" alt="${escapeHtml(item.title)}" style="width:40px;height:40px;border-radius:8px;object-fit:cover;">
                      <span class="t-caption text-muted tabular-nums">${escapeHtml(item.detail || '')}</span>
                    </div>
                  `
            : item.detail
              ? `
                    <div style="border-radius:12px;background:var(--charcoal-surface);border:1px solid var(--soft-border);padding:8px 12px;">
                      <span class="t-caption text-muted tabular-nums">${escapeHtml(item.detail)}</span>
                    </div>
                  `
              : ''
          }
                </div>
              </div>
            `;
      })
      .join('')}
      </div>
    </div>
  `;
}

export function bindFriendProfileView(container, friendId) {
  const friend =
    (store.state.friends || []).find((f) => f.id === friendId) || store.state.friends[0];
  if (!friend) {
    container.querySelector('[data-action="back"]')?.addEventListener('click', () => {
      router.back('#/friends');
    });
    return;
  }

  container.querySelectorAll('[data-action="back"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      router.back('#/friends');
    });
  });

  container.querySelector('[data-action="share-profile"]')?.addEventListener('click', async () => {
    const shareText = `${friend.name} (${friend.handle}) on Represent`;
    try {
      await navigator.clipboard.writeText(window.location.href);
    } catch (_) { }
    showToast(`Shared ${shareText}`);
  });

  container.querySelector('[data-action="more-profile"]')?.addEventListener('click', async () => {
    await store.nudgeFriend(friend.id);
    showToast(friend.nudged ? `Nudged ${friend.firstName}` : 'Cleared nudge');
  });

  container.querySelector('[data-action="toggle-friend"]')?.addEventListener('click', async () => {
    await store.toggleFollowFriend(friend.id);
    showToast(friend.isFriend ? `Removed ${friend.firstName}` : `Added ${friend.firstName}`);
  });

  container.querySelector('[data-action="nudge-friend"]')?.addEventListener('click', async () => {
    await store.nudgeFriend(friend.id);
    if (friend.nudged) showToast(`Nudged ${friend.firstName}!`);
  });

  container.querySelector('[data-action="cheer-friend"]')?.addEventListener('click', async () => {
    await store.cheerFriend(friend.id);
    if (friend.cheered) showToast(`Cheered ${friend.firstName}!`, 'coral');
  });

  container.querySelectorAll('[data-profile-tab]').forEach((tab) => {
    tab.addEventListener('click', () => {
      store.ui.friendProfileTab = tab.getAttribute('data-profile-tab');
      store.notify('state');
    });
  });

  container.querySelectorAll('[data-copy-split]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.getAttribute('data-copy-split'));
      const sp = friend.splits[idx];
      if (!sp) return;
      await store.createTemplate({
        title: `${sp.title} (${friend.firstName})`,
        subtitle: sp.detail,
        estimatedMinutes: 45,
        exercises: [
          {
            id: `ex-${Date.now()}`,
            name: sp.title,
            previousBest: '',
            bestVolumeScore: 0,
            defaultSets: [
              { weight: 20, reps: 10 },
              { weight: 20, reps: 10 },
              { weight: 20, reps: 10 },
            ],
          },
        ],
      });
      showToast(`Saved "${sp.title}" to Gym`);
    });
  });

  container.querySelector('[data-action="copy-routine"]')?.addEventListener('click', async () => {
    await store.copyFriendRoutine(friend.id);
    showToast(`Copied ${friend.firstName}'s routine to Trackers`);
  });
}
