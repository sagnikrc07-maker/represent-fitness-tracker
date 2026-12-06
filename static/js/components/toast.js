/** Minimalist floating toast notification for Represent. */

import { escapeHtml, icon } from '../utils.js';

export function showToast(message, variant = 'default') {
  const root = document.getElementById('toast-root');
  if (!root) return;

  const pill = document.createElement('div');
  pill.className = 'toast-pill';
  const ic = variant === 'coral'
    ? `<span class="text-coral inline-flex">${icon('local_fire_department', 15, '', true)}</span>`
    : `<span class="inline-flex">${icon('check', 15)}</span>`;
  pill.innerHTML = `${ic}<span>${escapeHtml(message)}</span>`;
  root.appendChild(pill);

  setTimeout(() => {
    pill.style.opacity = '0';
    pill.style.transform = 'translateY(-4px)';
    pill.style.transition = 'opacity 150ms ease, transform 150ms ease';
    setTimeout(() => pill.remove(), 160);
  }, 2200);
}
