/** Screen 6: Friends Editorial Social Feed. */

import { bindBottomDock, renderBottomDock } from '../components/bottomNav.js';
import {
  openAddFriendModal,
  openCommentsModal,
  openShareUpdateModal,
} from '../components/modals.js';
import { showToast } from '../components/toast.js';
import { router } from '../router.js';
import { store } from '../store.js';
import { escapeHtml, icon, renderAvatarHtml, safeMediaUrl } from '../utils.js';

const FEED_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'workouts', label: 'Workouts' },
  { id: 'nutrition', label: 'Nutrition' },
  { id: 'routines', label: 'Routines' },
];

export function renderFriendsView() {
  const { feed } = store.state;
  const filter = store.ui.friendsFilter || 'all';
  const posts = (feed || []).filter((p) => filter === 'all' || p.category === filter);

  return `
    <main class="screen-main compact-gap">
      <header class="page-sticky-header flex items-center justify-between gap-md">
        <h1 class="t-headline-lg text-white">Friends</h1>
        <div class="flex items-center gap-sm">
          <button type="button" data-action="add-friend" aria-label="Add friend" class="btn-icon outlined">
            ${icon('person_add', 19)}
          </button>
          <button type="button" data-action="share-update" class="btn-primary shrink-0">+ Share</button>
        </div>
      </header>

      <div class="filter-pills" role="tablist" aria-label="Filter friend updates">
        ${FEED_FILTERS.map(
          (f) => `
          <button type="button" role="tab" aria-selected="${filter === f.id}" data-feed-filter="${f.id}" class="filter-pill">
            ${escapeHtml(f.label)}
          </button>
        `
        ).join('')}
      </div>

      <section class="flex flex-col gap-lg" aria-label="Friends activity feed">
        ${
          posts.length === 0
            ? `<div class="card flex flex-col gap-xs"><span class="t-title-md text-white">Your feed is clean</span><span class="t-body-sm text-muted">Complete a workout, log a meal, or tap Add Friend above to connect with other Represent users.</span></div>`
            : posts.map((post) => renderFeedCard(post)).join('')
        }
      </section>
    </main>
    ${renderBottomDock('friends')}
  `;
}

function renderFeedCard(post) {
  const isExpanded = Boolean(store.ui.expandedPostIds[post.id]);
  const r = post.reactions || { fire: 0, thumbsUp: 0, userFire: false, userThumbsUp: false };
  const commentCount = (post.comments || []).length;
  const friendObj = (store.state.friends || []).find((f) => f.id === post.friendId);
  const canOpenProfile = Boolean(friendObj);

  return `
    <article class="card flex flex-col gap-md">
      <!-- Author Header -->
      <div class="flex items-center justify-between gap-sm">
        <button type="button" ${canOpenProfile ? `data-open-friend="${escapeHtml(post.friendId)}"` : ''} class="flex items-center gap-md min-w-0" style="text-align:left;${canOpenProfile ? '' : 'cursor:default;'}">
          ${renderAvatarHtml(post.authorAvatar, post.authorName, 'header-avatar', 'width:40px;height:40px;')}
          <div class="flex flex-col min-w-0">
            <span class="t-title-md text-white truncate" style="line-height:1.25;">${escapeHtml(post.authorName)}</span>
            <span class="t-caption text-muted">${escapeHtml(post.timeAgo)} · ${escapeHtml(post.categoryLabel || post.category)}</span>
          </div>
        </button>
        ${post.badge ? `<span class="t-label-sm text-coral shrink-0">${escapeHtml(post.badge)}</span>` : ''}
      </div>

      <!-- Photo Banner (Workouts & Nutrition) -->
      ${
        safeMediaUrl(post.image)
          ? `
        <div class="feed-banner">
          <img src="${escapeHtml(safeMediaUrl(post.image))}" alt="${escapeHtml(post.imageAlt || post.title || '')}">
          <div class="hero-scrim" style="background:linear-gradient(to top,#090909 0%,rgba(9,9,9,0.5) 55%,transparent 100%);" aria-hidden="true"></div>
          ${
            post.photoPill
              ? `<span class="pill-overlay relative t-caption tabular-nums" style="z-index:2;">${escapeHtml(post.photoPill)}</span>`
              : post.title
                ? `<h2 class="relative t-title-lg text-white" style="z-index:2;line-height:1.3;">${escapeHtml(post.title)}</h2>`
                : ''
          }
        </div>
      `
          : ''
      }

      <!-- 3-Column Stats (Workout) -->
      ${
        post.stats
          ? `
        <div class="grid-3" style="border-bottom:1px solid var(--soft-border);padding-bottom:12px;">
          ${post.stats
            .map(
              (st) => `
            <div class="flex flex-col">
              <span class="t-title-md text-white tabular-nums">${escapeHtml(st.value)}</span>
              <span class="t-caption text-muted">${escapeHtml(st.label)}</span>
            </div>
          `
            )
            .join('')}
        </div>
      `
          : ''
      }

      <!-- Expandable Exercises Drawer -->
      ${
        post.exercises && post.exercises.length > 0
          ? `
        <div class="flex flex-col gap-sm">
          <button type="button" data-toggle-exercises="${escapeHtml(post.id)}" aria-expanded="${isExpanded}" class="t-label-sm text-muted" style="width:fit-content;">
            ${isExpanded ? 'Hide exercises ›' : `View ${post.exercises.length} exercises ›`}
          </button>
          ${
            isExpanded
              ? `
            <div class="flex flex-col gap-xs" style="border-radius:8px;background:var(--charcoal-elevated);border:1px solid var(--soft-border);padding:12px;">
              ${post.exercises.map((line) => `<span class="t-caption text-muted tabular-nums">${escapeHtml(line)}</span>`).join('')}
            </div>
          `
              : ''
          }
        </div>
      `
          : ''
      }

      <!-- Caption -->
      ${post.caption ? `<p class="t-body-sm text-white" style="margin:0;">${escapeHtml(post.caption)}</p>` : ''}

      <!-- Routine Checklist Inset -->
      ${
        post.routineItems
          ? `
        <div class="flex flex-col gap-sm" style="border-radius:16px;background:var(--charcoal-elevated);border:1px solid var(--soft-border);padding:12px;">
          <span class="t-label-sm text-white" style="padding-bottom:6px;border-bottom:1px solid var(--soft-border);">
            ${escapeHtml(post.routineTitle || 'Daily block')}
          </span>
          <div class="flex flex-col gap-xs">
            ${post.routineItems
              .map(
                (item) => `
              <div class="flex items-center gap-sm">
                <span class="t-caption text-muted tabular-nums shrink-0" style="width:56px;white-space:nowrap;">${escapeHtml(item.time)}</span>
                <span class="inline-flex ${item.done ? 'text-white' : 'text-muted'}">${icon(item.done ? 'check_circle' : 'radio_button_unchecked', 15, '', item.done)}</span>
                <span class="t-body-sm ${item.done ? 'text-muted' : 'text-white'} tabular-nums">${escapeHtml(item.text)}</span>
              </div>
            `
              )
              .join('')}
          </div>
        </div>
      `
          : ''
      }

      <!-- Footer Reactions & Links -->
      <div class="flex items-center justify-between gap-sm" style="padding-top:2px;">
        <div class="flex items-center gap-xs">
          ${
            r.fire > 0 || r.userFire || post.category !== 'nutrition'
              ? `
            <button type="button" data-react-post="${escapeHtml(post.id)}" data-kind="fire" aria-pressed="${Boolean(r.userFire)}" class="reaction-pill tabular-nums">
              <span class="text-coral inline-flex">${icon('local_fire_department', 14, '', true)}</span>
              <span>${r.fire}</span>
            </button>
          `
              : ''
          }
          ${
            r.thumbsUp > 0 || r.userThumbsUp || post.category !== 'routines'
              ? `
            <button type="button" data-react-post="${escapeHtml(post.id)}" data-kind="thumbsUp" aria-pressed="${Boolean(r.userThumbsUp)}" class="reaction-pill tabular-nums">
              <span class="text-white inline-flex">${icon('thumb_up', 14, '', Boolean(r.userThumbsUp))}</span>
              <span>${r.thumbsUp}</span>
            </button>
          `
              : ''
          }
          ${
            post.category !== 'routines' || commentCount > 0
              ? `
            <button type="button" data-open-comments="${escapeHtml(post.id)}" aria-label="${commentCount} comments" class="reaction-pill text-muted tabular-nums">
              ${icon('chat_bubble', 14)}
              <span>${commentCount}</span>
            </button>
          `
              : ''
          }
          ${
            post.category === 'routines' && canOpenProfile
              ? `
            <button type="button" data-open-friend="${escapeHtml(post.friendId)}" class="btn-secondary" style="padding:5px 12px;font-size:12px;">
              View full routine
            </button>
          `
              : ''
          }
        </div>

        ${
          post.category === 'nutrition' && canOpenProfile
            ? `<button type="button" data-open-friend="${escapeHtml(post.friendId)}" class="t-label-sm text-white">${escapeHtml(friendObj.firstName)}'s day ›</button>`
            : post.category === 'workouts'
              ? `<button type="button" data-bookmark-post="${escapeHtml(post.id)}" aria-pressed="${Boolean(post.bookmarked)}" aria-label="Save workout" class="${post.bookmarked ? 'text-coral' : 'text-muted'}">
                  ${icon('bookmark', 20, '', Boolean(post.bookmarked))}
                 </button>`
              : ''
        }
      </div>
    </article>
  `;
}

export function bindFriendsView(container) {
  bindBottomDock(container);

  container.querySelector('[data-action="add-friend"]')?.addEventListener('click', () => {
    openAddFriendModal();
  });

  container.querySelector('[data-action="share-update"]')?.addEventListener('click', () => {
    openShareUpdateModal();
  });

  container.querySelectorAll('[data-feed-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.ui.friendsFilter = btn.getAttribute('data-feed-filter');
      store.notify('state');
    });
  });

  container.querySelectorAll('[data-toggle-exercises]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-toggle-exercises');
      store.ui.expandedPostIds[id] = !store.ui.expandedPostIds[id];
      store.notify('state');
    });
  });

  container.querySelectorAll('[data-react-post]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-react-post');
      const kind = btn.getAttribute('data-kind');
      await store.reactPost(id, kind);
    });
  });

  container.querySelectorAll('[data-bookmark-post]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-bookmark-post');
      await store.bookmarkPost(id);
      showToast('Updated saved posts');
    });
  });

  container.querySelectorAll('[data-open-comments]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openCommentsModal(btn.getAttribute('data-open-comments'));
    });
  });

  container.querySelectorAll('[data-open-friend]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const fid = btn.getAttribute('data-open-friend');
      store.ui.friendProfileTab = 'routine';
      router.navigate(`#/friend/${encodeURIComponent(fid)}`);
    });
  });
}
