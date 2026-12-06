/** Shared utilities, SVG icons, date/number formatting, and audio chime. */

export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeMediaUrl(src) {
  const clean = String(src || '').trim();
  if (!clean) return '';
  if (clean.startsWith('/assets/') || clean.startsWith('blob:')) {
    return clean;
  }
  if (/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(clean)) {
    return clean;
  }
  try {
    const parsed = new URL(clean, window.location.origin);
    if (parsed.protocol === 'https:') {
      return parsed.href;
    }
    if (parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')) {
      return parsed.href;
    }
  } catch (_) {
    return '';
  }
  return '';
}

export function getInitials(name) {
  const parts = String(name || 'Athlete')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return 'A';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function renderAvatarHtml(src, name, className = 'header-avatar', extraStyle = '') {
  const cleanSrc = safeMediaUrl(src);
  const label = escapeHtml(name || 'Athlete');
  if (cleanSrc) {
    return `<img src="${escapeHtml(cleanSrc)}" alt="${label}" class="${className}"${extraStyle ? ` style="${extraStyle}"` : ''}>`;
  }
  const initials = escapeHtml(getInitials(name));
  const fallbackStyle = `display:inline-flex;align-items:center;justify-content:center;background:linear-gradient(135deg,#252529,#17171A);color:#FFFFFF;font-weight:700;font-size:13px;letter-spacing:0.03em;border:1px solid #323236;user-select:none;${extraStyle}`;
  return `<div class="${className}" aria-label="${label}" style="${fallbackStyle}">${initials}</div>`;
}

export function getDayKeys() {
  const now = new Date();
  const fmtIso = (d) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  const tom = new Date(now);
  tom.setDate(now.getDate() + 1);
  return {
    yesterday: fmtIso(yest),
    today: fmtIso(now),
    tomorrow: fmtIso(tom),
  };
}

export function formatHeaderDate(dateObj = new Date()) {
  return dateObj.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
}

export function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning!';
  if (h < 17) return 'Good afternoon!';
  return 'Good evening!';
}

export function getWeekDays(anchorOffset = 0) {
  const letters = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const now = new Date();
  const todayIso = getDayKeys().today;
  const anchor = new Date(now);
  anchor.setDate(now.getDate() + anchorOffset);
  const sunday = new Date(anchor);
  sunday.setDate(anchor.getDate() - anchor.getDay());

  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(sunday);
    d.setDate(sunday.getDate() + i);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const iso = `${y}-${m}-${day}`;
    return {
      letter: letters[i],
      dayNum: day,
      iso,
      isToday: iso === todayIso,
    };
  });
}

export function recomputeMealFromIngredients(meal) {
  const ings = meal.ingredients || [];
  if (ings.length === 0) {
    return meal;
  }
  const totalGrams = Math.max(1, Math.round(ings.reduce((s, i) => s + Number(i.grams || 0), 0)));
  let totalKcal = 0;
  let totalP = 0;
  let totalC = 0;
  let totalF = 0;
  for (const ing of ings) {
    ing.percent = Math.max(1, Math.round((Number(ing.grams || 0) / totalGrams) * 100));
    totalKcal += Number(ing.calories || 0);
    totalP += Number(ing.protein || 0);
    totalC += Number(ing.carbs || 0);
    totalF += Number(ing.fats || 0);
  }
  const pctSum = ings.reduce((s, i) => s + i.percent, 0);
  if (pctSum !== 100 && ings.length > 0) {
    ings[0].percent = Math.max(1, ings[0].percent + (100 - pctSum));
  }
  meal.totalWeightG = totalGrams;
  meal.calories = Math.round(totalKcal);
  meal.kcal = Math.round(totalKcal);
  meal.protein = Math.round(totalP);
  meal.carbs = Math.round(totalC);
  meal.fats = Math.round(totalF);
  return meal;
}

export function formatDurationClock(totalSeconds) {
  const secs = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(secs / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  const rem = secs % 60;
  const mm = String(mins).padStart(hrs > 0 ? 2 : 1, '0');
  const ss = String(rem).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatRestClock(totalSeconds) {
  const secs = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

export function formatNumber(n) {
  return Number(n || 0).toLocaleString('en-US');
}

export function computeNutritionTotals(dayData) {
  const meals = (dayData && dayData.meals) || [];
  return meals.reduce(
    (acc, m) => {
      acc.kcal += Number(m.kcal || 0);
      acc.protein += Number(m.protein || 0);
      acc.carbs += Number(m.carbs || 0);
      acc.fats += Number(m.fats || 0);
      return acc;
    },
    { kcal: 0, protein: 0, carbs: 0, fats: 0 }
  );
}

export function computeWorkoutVolume(workout) {
  if (!workout || !workout.exercises) return 0;
  let total = 0;
  for (const ex of workout.exercises) {
    for (const s of ex.sets || []) {
      if (s.done) {
        total += Number(s.weight || 0) * Number(s.reps || 0);
      }
    }
  }
  return Math.round(total);
}

export function getBestWeightFromPrev(ex) {
  const m = String(ex?.previousBest || '').match(/(\d+(?:\.\d+)?)\s*kg/i);
  return m ? parseFloat(m[1]) : null;
}

export function isSetPR(set, ex) {
  if (!set || !set.done) return false;
  const w = Number(set.weight || 0);
  const r = Number(set.reps || 0);
  const prevW = getBestWeightFromPrev(ex);
  const volPr = Number(ex?.bestVolumeScore || 0) > 0 && w * r > Number(ex.bestVolumeScore);
  const wtPr = prevW !== null && w > prevW;
  return volPr || wtPr;
}

export function buildSparklinePath(entries) {
  if (!entries || entries.length === 0) return 'M2 18 L118 18';
  if (entries.length === 1) return 'M2 18 L118 18';
  const vals = entries.map((e) => Number(e.kg ?? e.weightKg ?? 0));
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const range = Math.max(0.4, max - min);
  const pts = vals.map((v, i) => {
    const x = 4 + (i / (vals.length - 1)) * 112;
    const y = 30 - ((v - min) / range) * 22;
    return [Number(x.toFixed(1)), Number(y.toFixed(1))];
  });
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const cx = Number(((x0 + x1) / 2).toFixed(1));
    d += ` C ${cx} ${y0}, ${cx} ${y1}, ${x1} ${y1}`;
  }
  return d;
}

export function resizeImageFileToDataUrl(file, maxDim = 720) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export function playRestChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [523.25, 659.25].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, now + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.08, now + i * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 0.26);
    });
  } catch (_) {
    // Audio playback optional
  }
}

/** Crisp inline SVG icons matching Material Symbols Outlined proportions. */
export function icon(name, size = 20, cls = '', filled = false) {
  const s = `width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" class="shrink-0 ${cls}"`;
  const stroke = `fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"`;
  switch (name) {
    case 'chevron_left':
      return `<svg ${s} ${stroke}><path d="M15 18l-6-6 6-6"/></svg>`;
    case 'chevron_right':
      return `<svg ${s} ${stroke}><path d="M9 18l6-6-6-6"/></svg>`;
    case 'keyboard_arrow_down':
      return `<svg ${s} ${stroke}><path d="M6 9l6 6 6-6"/></svg>`;
    case 'check':
      return `<svg ${s} fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7"/></svg>`;
    case 'photo_camera':
      return `<svg ${s} fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8a2 2 0 0 1 2-2h2l1.5-2h5L16 6h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8z"/><circle cx="12" cy="12.5" r="3"/></svg>`;
    case 'play_arrow':
      return `<svg ${s} fill="currentColor"><path d="M7 5.5v13l11-6.5-11-6.5z"/></svg>`;
    case 'pause':
      return `<svg ${s} fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>`;
    case 'local_fire_department':
      return `<svg ${s} fill="currentColor"><path d="M13.5 2.3s.7 2.6-1.1 4.4c-1.1 1.1-2.4 1.6-2.4 3.5 0 1.1.8 2 1.8 2 .9 0 1.6-.7 1.6-1.6 0-.7-.3-1.4-.3-1.4s2.8 1.2 2.8 4.4c0 2.9-2.3 5.4-5.4 5.4S5 16.6 5 13.4c0-3.2 2.2-5.9 4.5-8 1.4-1.3 2.8-2.4 4-3.1z"/></svg>`;
    case 'home':
      return filled
        ? `<svg ${s} fill="currentColor"><path d="M4 10.5L12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1v-9.5z"/></svg>`
        : `<svg ${s} ${stroke}><path d="M4 10.5L12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1v-9.5z"/></svg>`;
    case 'fitness_center':
      return `<svg ${s} ${stroke}><path d="M6.5 7v10M17.5 7v10M4 9.5v5M20 9.5v5M6.5 12h11"/></svg>`;
    case 'restaurant':
      return `<svg ${s} ${stroke}><path d="M7 3v7a2 2 0 0 0 2 2h0a2 2 0 0 0 2-2V3M9 12v9M16 3v18M16 3c2 2 2.5 5 2.5 7.5H16"/></svg>`;
    case 'check_circle':
      return filled
        ? `<svg ${s} fill="currentColor"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm-1.2 14.2L7 12.4l1.4-1.4 2.4 2.4 4.8-4.8 1.4 1.4-6.2 6.2z"/></svg>`
        : `<svg ${s} ${stroke}><circle cx="12" cy="12" r="9"/><path d="M8.5 12.2l2.3 2.3 4.7-4.7"/></svg>`;
    case 'radio_button_unchecked':
      return `<svg ${s} ${stroke}><circle cx="12" cy="12" r="8.5"/></svg>`;
    case 'group':
      return filled
        ? `<svg ${s} fill="currentColor"><circle cx="9" cy="8" r="3.2"/><path d="M3 18.5c0-2.8 2.7-4.5 6-4.5s6 1.7 6 4.5V20H3v-1.5z"/><circle cx="16.5" cy="9" r="2.5"/><path d="M16 14.3c2.5.4 5 1.8 5 4.2V20h-4.2v-1.5c0-1.6-.4-3-0.8-4.2z"/></svg>`
        : `<svg ${s} ${stroke}><circle cx="9" cy="8" r="3"/><path d="M3.5 19c0-2.5 2.5-4.5 5.5-4.5s5.5 2 5.5 4.5"/><circle cx="16.5" cy="9" r="2.3"/><path d="M16.5 14.5c2.2.3 4 1.8 4 4"/></svg>`;
    case 'bar_chart':
      return `<svg ${s} ${stroke}><path d="M6 19v-7M12 19V5M18 19v-10"/></svg>`;
    case 'remove':
      return `<svg ${s} ${stroke}><path d="M5 12h14"/></svg>`;
    case 'add':
      return `<svg ${s} ${stroke}><path d="M12 5v14M5 12h14"/></svg>`;
    case 'lock':
      return `<svg ${s} ${stroke}><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>`;
    case 'person_add':
      return `<svg ${s} ${stroke}><circle cx="9.5" cy="8" r="3.2"/><path d="M3.5 19c0-2.8 2.7-4.5 6-4.5s6 1.7 6 4.5"/><path d="M18 8v5M15.5 10.5h5"/></svg>`;
    case 'thumb_up':
      return `<svg ${s} ${filled ? 'fill="currentColor"' : stroke}><path d="M7 10v10H4a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1h3zm0 0l4-6.5a1.5 1.5 0 0 1 2.7 1L13 9h5.3a1.7 1.7 0 0 1 1.7 2l-1.2 7a2 2 0 0 1-2 1.7H7"/></svg>`;
    case 'chat_bubble':
      return `<svg ${s} ${stroke}><path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v8a2.5 2.5 0 0 1-2.5 2.5H9l-5 3.5V6.5z"/></svg>`;
    case 'bookmark':
      return `<svg ${s} ${filled ? 'fill="currentColor"' : stroke}><path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-3.8L6 21V4.5z"/></svg>`;
    case 'ios_share':
      return `<svg ${s} ${stroke}><path d="M12 3v11M8 7l4-4 4 4M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>`;
    case 'more_horiz':
      return `<svg ${s} fill="currentColor"><circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/></svg>`;
    case 'close':
      return `<svg ${s} ${stroke}><path d="M6 6l12 12M18 6L6 18"/></svg>`;
    case 'timer':
      return `<svg ${s} ${stroke}><circle cx="12" cy="13" r="7.5"/><path d="M12 9.5V13l2.5 1.5M9.5 3h5"/></svg>`;
    case 'trash':
      return `<svg ${s} ${stroke}><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>`;
    case 'settings':
      return `<svg ${s} ${stroke}><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.09A1.65 1.65 0 0 0 10 3.09V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.09a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`;
    case 'add_a_photo':
      return `<svg ${s} ${stroke}><path d="M4 8a2 2 0 0 1 2-2h2.5l1.5-2h4l1.5 2H18a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8z"/><circle cx="12" cy="13" r="3.2"/></svg>`;
    case 'bell':
      return `<svg ${s} ${stroke}><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>`;
    case 'sparkles':
      return `<svg ${s} ${stroke}><path d="M12 3l1.7 4.3L18 9l-4.3 1.7L12 15l-1.7-4.3L6 9l4.3-1.7L12 3z"/><path d="M19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2z"/></svg>`;
    case 'refresh':
      return `<svg ${s} ${stroke}><path d="M20 11a8 8 0 0 0-14.5-4.6L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.5 4.6L20 16"/><path d="M20 20v-4h-4"/></svg>`;
    case 'qr_code':
      return `<svg ${s} ${stroke}><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h2v2h-2zM18 14h2v3h-2zM14 18h6v2h-6z"/></svg>`;
    case 'label_scan':
      return `<svg ${s} ${stroke}><path d="M5 7a2 2 0 0 1 2-2h7l5 5v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7z"/><path d="M9 11h6M9 15h4"/></svg>`;
    case 'type_meal':
      return `<svg ${s} ${stroke}><path d="M4 7V5h16v2M12 5v14M8 19h8"/></svg>`;
    case 'gallery':
      return `<svg ${s} ${stroke}><rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="8.5" cy="10" r="1.5"/><path d="M21 16l-5-4.5-6 5.5-3-2.5L3 18"/></svg>`;
    case 'bolt':
      return `<svg ${s} ${filled ? 'fill="currentColor"' : stroke}><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/></svg>`;
    case 'drumstick':
      return `<svg ${s} ${stroke}><path d="M15.4 15.6c-2.6 2.6-6.2 3.1-8.2 1.1s-1.5-5.6 1.1-8.2c2.6-2.6 6.2-3.1 8.2-1.1s1.5 5.6-1.1 8.2z"/><path d="M7.5 16.5L4.5 19.5a1.5 1.5 0 1 0 2 2l3-3"/></svg>`;
    case 'wheat':
      return `<svg ${s} ${stroke}><path d="M4 20L20 4"/><path d="M9 15c-2.5 0-4-1.5-4-4 2.5 0 4 1.5 4 4zM13 11c-2.5 0-4-1.5-4-4 2.5 0 4 1.5 4 4zM15 9c0 2.5 1.5 4 4 4 0-2.5-1.5-4-4-4zM11 13c0 2.5 1.5 4 4 4 0-2.5-1.5-4-4-4z"/></svg>`;
    case 'apple':
      return `<svg ${s} ${stroke}><path d="M12 7c-2.5-1-5.5.5-6 4-.5 4 2 9 4.5 9 .9 0 1.5-.4 1.5-.4s.6.4 1.5.4c2.5 0 5-5 4.5-9-.5-3.5-3.5-5-6-4z"/><path d="M12 7c0-2 1.2-3.5 3-4"/></svg>`;
    case 'scan_food':
      return `<svg ${s} ${stroke}><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><path d="M12 16s-4-2.4-4-5.2A2.3 2.3 0 0 1 12 9.2a2.3 2.3 0 0 1 4 1.6C16 13.6 12 16 12 16z"/></svg>`;
    case 'book':
      return `<svg ${s} ${stroke}><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`;
    case 'moon':
      return `<svg ${s} ${stroke}><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>`;
    case 'sun':
      return `<svg ${s} ${stroke}><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`;
    case 'footprints':
      return `<svg ${s} ${stroke}><path d="M7 15a2.5 2.5 0 0 1-2.5-2.5c0-2.5 1.3-5.5 2.8-5.5s2.2 2.5 2.2 5.2A2.5 2.5 0 0 1 7 15z"/><circle cx="7" cy="18.5" r="1.5"/><path d="M17 11a2.5 2.5 0 0 1-2.5-2.5C14.5 6 15.8 3 17.3 3s2.2 2.5 2.2 5.2A2.5 2.5 0 0 1 17 11z"/><circle cx="17" cy="14.5" r="1.5"/></svg>`;
    case 'scale':
      return `<svg ${s} ${stroke}><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.5 11.5a4 4 0 0 1 7 0"/><path d="M12 11.5l1.8-2.2"/></svg>`;
    default:
      return `<svg ${s} ${stroke}><circle cx="12" cy="12" r="8"/></svg>`;
  }
}
