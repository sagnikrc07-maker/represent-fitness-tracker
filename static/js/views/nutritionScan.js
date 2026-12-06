/** Screen 2: AI Food Scanner & Natural-Language Meal Logger (nutri scanner.png). */

import { api } from '../api.js';
import { openSavedMealsModal } from '../components/modals.js';
import { showToast } from '../components/toast.js';
import { router } from '../router.js';
import { store } from '../store.js';
import { escapeHtml, icon, resizeImageFileToDataUrl, safeMediaUrl } from '../utils.js';

const SCAN_MODES = [
  { id: 'scan_food', label: 'Scan Food', ic: 'scan_food' },
  { id: 'barcode', label: 'QR / Barcode', ic: 'qr_code' },
  { id: 'food_label', label: 'Food Label', ic: 'label_scan' },
  { id: 'type_meal', label: 'Type Meal', ic: 'type_meal' },
];

const SAMPLE_PRESETS = [
  {
    label: 'Salad Plate',
    image: '/assets/meals/salmon_poke.png',
    hint: 'salad',
  },
  {
    label: 'Sourdough & Eggs',
    image: '/assets/meals/sourdough_eggs.png',
    hint: 'sourdough eggs',
  },
  {
    label: 'Chicken Bowl',
    image: '/assets/meals/chicken_sweet_potato.png',
    hint: 'chicken sweet potato',
  },
];

const TEXT_EXAMPLES = [
  '2 rotis, 1 bowl dal, 150g grilled chicken',
  '2 egg omelette, 2 slices sourdough toast, black coffee',
  '160g salmon poke bowl with avocado & rice',
];

let mediaStream = null;
let torchOn = false;
let torchSupported = false;
let activeAbortController = null;

export function stopScannerCamera() {
  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }
  if (mediaStream) {
    mediaStream.getTracks().forEach((t) => t.stop());
    mediaStream = null;
  }
  torchOn = false;
  torchSupported = false;
}

const scanRuntime = {
  isScanning: false,
  previewImage: null,
  sampleHint: '',
  note: '',
  typedText: '',
  barcodeText: '',
  cameraReady: false,
  cameraError: '',
};

export function renderNutritionScanView() {
  const mode = store.ui.scannerMode || 'scan_food';
  const isTypeMode = mode === 'type_meal';
  const title = isTypeMode ? 'Log Meal' : 'Scanner';

  return `
    <main class="scanner-shell">
      <!-- Top Bar -->
      <header class="page-sticky-header flex items-center justify-between gap-md">
        <button type="button" data-action="scan-back" aria-label="Go back" class="btn-icon outlined" style="width:40px;height:40px;">
          ${icon('chevron_left', 20)}
        </button>

        <h1 class="t-title-lg text-white">${title}</h1>

        <button type="button" data-action="open-saved" aria-label="Saved meals" class="btn-icon outlined" style="width:40px;height:40px;">
          ${icon('bookmark', 18, '', (store.state.nutrition.savedMeals || []).length > 0)}
        </button>
      </header>

      <div class="flex flex-col gap-lg flex-1">
        <!-- Viewfinder OR Natural-Language Input -->
        ${
          isTypeMode
            ? `
          <section class="flex flex-col gap-md" aria-label="Natural language meal input">
            <div class="card flex flex-col gap-md" style="padding:18px;border-radius:24px;min-height:310px;justify-content:space-between;">
              <div class="flex flex-col gap-sm">
                <div class="flex items-center justify-between">
                  <span class="coach-badge">
                    <span class="text-green inline-flex">${icon('sparkles', 12)}</span>
                    <span>AI Meal Parser</span>
                  </span>
                  <span class="t-caption text-muted">Natural language</span>
                </div>
                <label class="t-title-md text-white" for="nl-meal-input">What did you eat?</label>
                <textarea id="nl-meal-input" class="field-textarea" style="min-height:110px;font-size:15px;" placeholder="e.g., 2 rotis, 1 bowl dal, 150g grilled chicken">${escapeHtml(scanRuntime.typedText)}</textarea>
              </div>

              <div class="flex flex-col gap-xs">
                <span class="t-caption text-muted">Try an example</span>
                <div class="flex items-center gap-xs flex-wrap">
                  ${TEXT_EXAMPLES.map(
                    (ex) => `
                    <button type="button" data-nl-example="${escapeHtml(ex)}" class="filter-pill" style="font-size:11px;padding:4px 9px;">
                      ${escapeHtml(ex.length > 32 ? `${ex.slice(0, 32)}…` : ex)}
                    </button>
                  `
                  ).join('')}
                </div>
              </div>

              <button type="button" data-action="analyze-text-meal" class="btn-primary btn-lg" ${scanRuntime.isScanning ? 'disabled' : ''}>
                ${scanRuntime.isScanning ? 'Analyzing meal…' : 'Analyze Meal'}
              </button>
            </div>
          </section>
        `
            : `
          <section class="flex flex-col gap-sm" aria-label="Food scanner viewfinder">
            <div class="scanner-frame" id="scanner-drop-zone">
              <video id="scanner-video" class="scanner-video" autoplay playsinline muted style="display:${scanRuntime.cameraReady && !scanRuntime.previewImage ? 'block' : 'none'};"></video>

              ${
                safeMediaUrl(scanRuntime.previewImage)
                  ? `
                <img src="${escapeHtml(safeMediaUrl(scanRuntime.previewImage))}" alt="Captured food preview" class="scan-img-sharp">
                ${
                  scanRuntime.isScanning
                    ? `<img src="${escapeHtml(safeMediaUrl(scanRuntime.previewImage))}" alt="" aria-hidden="true" class="scan-img-blur">
                       <div class="scan-beam-line" aria-hidden="true"></div>`
                    : ''
                }
              `
                  : !scanRuntime.cameraReady
                    ? `
                <div class="flex flex-col items-center justify-center gap-md" style="padding:28px;text-align:center;z-index:2;">
                  <div class="ingredient-avatar" style="width:56px;height:56px;">
                    ${icon(mode === 'barcode' ? 'qr_code' : mode === 'food_label' ? 'label_scan' : 'scan_food', 26)}
                  </div>
                  <div class="flex flex-col gap-xs">
                    <span class="t-title-md text-white">
                      ${mode === 'barcode' ? 'Scan QR or Barcode' : mode === 'food_label' ? 'Scan Nutrition Label' : 'Point camera or upload food photo'}
                    </span>
                    <span class="t-caption text-muted">
                      ${escapeHtml(scanRuntime.cameraError || 'Drop an image here, tap gallery below, or test with a sample meal.')}
                    </span>
                  </div>
                  <div class="flex items-center justify-center gap-xs flex-wrap">
                    ${SAMPLE_PRESETS.map(
                      (sp, i) => `
                      <button type="button" data-sample-scan="${i}" class="btn-secondary" style="font-size:11px;padding:5px 10px;">
                        ${escapeHtml(sp.label)}
                      </button>
                    `
                    ).join('')}
                  </div>
                </div>
              `
                    : ''
              }

              <div class="scanner-brackets" aria-hidden="true">
                <div class="bracket-corner bracket-tl"></div>
                <div class="bracket-corner bracket-tr"></div>
                <div class="bracket-corner bracket-bl"></div>
                <div class="bracket-corner bracket-br"></div>
              </div>
            </div>

            ${
              mode === 'barcode'
                ? `<input id="barcode-manual-input" type="text" class="field-input tabular-nums" placeholder="Or enter barcode / product code (e.g., 8901234567890)" value="${escapeHtml(scanRuntime.barcodeText)}">`
                : ''
            }

            <input id="scan-note-input" type="text" class="field-input" style="font-size:12px;padding:8px 12px;" placeholder="Add a quick note, e.g., 'ate half' or 'cooked in butter'" value="${escapeHtml(scanRuntime.note)}">
            ${
              scanRuntime.isScanning
                ? `<div class="t-caption text-green" style="text-align:center;">Analyzing ingredients &amp; macro breakdown…</div>`
                : ''
            }
          </section>
        `
        }

        <!-- 4 Mode Selector Cards -->
        <section aria-label="Scanner modes">
          <div class="scan-mode-grid">
            ${SCAN_MODES.map((m) => {
              const active = m.id === mode;
              return `
                <button type="button" data-scan-mode="${m.id}" aria-pressed="${active}" class="scan-mode-card ${active ? 'active' : ''}">
                  ${icon(m.ic, 20)}
                  <span class="t-caption ${active ? 'text-white' : 'text-muted'}" style="font-size:11px;white-space:nowrap;">${escapeHtml(m.label)}</span>
                </button>
              `;
            }).join('')}
          </div>
        </section>
      </div>

      <!-- Bottom Camera Controls -->
      ${
        !isTypeMode
          ? `
        <footer class="scan-controls-bar">
          <label class="scan-side-btn" title="Upload photo from gallery" style="cursor:pointer;">
            ${icon('gallery', 20)}
            <input id="scan-gallery-file" type="file" accept="image/*" style="display:none;">
          </label>

          <div class="scan-shutter-ring">
            <button type="button" data-action="shutter" aria-label="${scanRuntime.isScanning ? 'Cancel scan' : 'Capture and analyze'}" class="scan-shutter-btn">
              ${scanRuntime.isScanning ? icon('close', 24) : icon('scan_food', 26)}
            </button>
          </div>

          <button type="button" data-action="toggle-torch" aria-label="Toggle flash" class="scan-side-btn" ${torchSupported ? '' : 'disabled title="Flash unavailable on this device"'}>
            ${icon('bolt', 20, '', torchOn)}
          </button>
        </footer>
      `
          : `<div></div>`
      }
    </main>
  `;
}

async function initCamera(container) {
  const mode = store.ui.scannerMode || 'scan_food';
  if (mode === 'type_meal' || scanRuntime.previewImage) return;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    scanRuntime.cameraReady = false;
    scanRuntime.cameraError = 'Camera unavailable — upload a photo or pick a sample plate.';
    return;
  }
  if (mediaStream) {
    const videoEl = container.querySelector('#scanner-video');
    if (videoEl) videoEl.srcObject = mediaStream;
    scanRuntime.cameraReady = true;
    return;
  }
  try {
    mediaStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false,
    });
    const track = mediaStream.getVideoTracks()[0];
    if (track && typeof track.getCapabilities === 'function') {
      const caps = track.getCapabilities();
      torchSupported = Boolean(caps && caps.torch);
    }
    scanRuntime.cameraReady = true;
    scanRuntime.cameraError = '';
    const videoEl = container.querySelector('#scanner-video');
    if (videoEl) {
      videoEl.srcObject = mediaStream;
      videoEl.style.display = 'block';
    }
  } catch (_) {
    scanRuntime.cameraReady = false;
    scanRuntime.cameraError = 'No camera detected — upload a photo or test with a sample plate.';
    // Re-render quietly to show error hint if still on scan view
    const hint = container.querySelector('#scanner-drop-zone .t-caption.text-muted');
    if (hint) hint.textContent = scanRuntime.cameraError;
  }
}

async function runAnalyze({ mode, imageBase64 = null, text = '', barcode = '', sampleHint = '' }) {
  if (scanRuntime.isScanning) return;
  scanRuntime.isScanning = true;
  if (imageBase64) scanRuntime.previewImage = imageBase64;
  activeAbortController = new AbortController();
  store.notify('state');

  try {
    const res = await api.analyzeNutrition(
      {
        mode,
        imageBase64,
        text,
        barcode,
        sampleHint,
        note: scanRuntime.note,
        date: store.getSelectedDateKey(),
      },
      activeAbortController.signal
    );
    scanRuntime.isScanning = false;
    activeAbortController = null;
    const displayImg = imageBase64 || (mode === 'type_meal' ? null : '/assets/meals/salmon_poke.png');
    store.ui.pendingMealDraft = {
      ...res,
      image: displayImg,
      multiplier: 1,
      saved: false,
      emoji: res.ingredients?.[0]?.emoji || '🥗',
    };
    scanRuntime.previewImage = null;
    stopScannerCamera();
    router.navigate('#/nutrition/meal');
  } catch (err) {
    scanRuntime.isScanning = false;
    activeAbortController = null;
    if (err.name === 'AbortError') {
      scanRuntime.previewImage = null;
      showToast('Scan cancelled');
    } else {
      showToast(err.message || 'Analysis failed');
    }
    store.notify('state');
  }
}

export function bindNutritionScanView(container) {
  initCamera(container);

  container.querySelector('[data-action="scan-back"]')?.addEventListener('click', () => {
    scanRuntime.isScanning = false;
    scanRuntime.previewImage = null;
    stopScannerCamera();
    router.navigate('#/nutrition');
  });

  container.querySelector('[data-action="open-saved"]')?.addEventListener('click', () => {
    openSavedMealsModal();
  });

  container.querySelectorAll('[data-scan-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (scanRuntime.isScanning) return;
      store.ui.scannerMode = btn.getAttribute('data-scan-mode');
      scanRuntime.previewImage = null;
      store.notify('state');
    });
  });

  const noteInput = container.querySelector('#scan-note-input');
  noteInput?.addEventListener('input', () => {
    scanRuntime.note = noteInput.value;
  });

  const barcodeInput = container.querySelector('#barcode-manual-input');
  barcodeInput?.addEventListener('input', () => {
    scanRuntime.barcodeText = barcodeInput.value;
  });

  const nlInput = container.querySelector('#nl-meal-input');
  nlInput?.addEventListener('input', () => {
    scanRuntime.typedText = nlInput.value;
  });

  container.querySelectorAll('[data-nl-example]').forEach((btn) => {
    btn.addEventListener('click', () => {
      scanRuntime.typedText = btn.getAttribute('data-nl-example');
      if (nlInput) nlInput.value = scanRuntime.typedText;
    });
  });

  container.querySelector('[data-action="analyze-text-meal"]')?.addEventListener('click', () => {
    const txt = (nlInput?.value || scanRuntime.typedText || '').trim();
    if (!txt) {
      showToast('Describe what you ate first');
      return;
    }
    scanRuntime.typedText = txt;
    runAnalyze({ mode: 'type_meal', text: txt });
  });

  // Sample meal quick scan
  container.querySelectorAll('[data-sample-scan]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.getAttribute('data-sample-scan'));
      const preset = SAMPLE_PRESETS[idx];
      if (!preset) return;
      runAnalyze({
        mode: store.ui.scannerMode || 'scan_food',
        imageBase64: preset.image,
        sampleHint: preset.hint,
        barcode: scanRuntime.barcodeText,
      });
    });
  });

  // Gallery upload (client-side compressed JPEG max 1024px)
  container.querySelector('#scan-gallery-file')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeImageFileToDataUrl(file, 1024);
      runAnalyze({
        mode: store.ui.scannerMode || 'scan_food',
        imageBase64: dataUrl,
        sampleHint: file.name,
        barcode: scanRuntime.barcodeText,
      });
    } catch (_) {
      showToast('Could not process image');
    }
  });

  // Drag & drop on viewfinder
  const dropZone = container.querySelector('#scanner-drop-zone');
  if (dropZone) {
    dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
    });
    dropZone.addEventListener('drop', async (e) => {
      e.preventDefault();
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      try {
        const dataUrl = await resizeImageFileToDataUrl(file, 1024);
        runAnalyze({
          mode: store.ui.scannerMode || 'scan_food',
          imageBase64: dataUrl,
          sampleHint: file.name,
        });
      } catch (_) {}
    });
  }

  // Big Green Capture / Cancel Shutter
  container.querySelector('[data-action="shutter"]')?.addEventListener('click', () => {
    if (scanRuntime.isScanning) {
      if (activeAbortController) activeAbortController.abort();
      return;
    }

    const mode = store.ui.scannerMode || 'scan_food';
    const videoEl = container.querySelector('#scanner-video');
    if (scanRuntime.cameraReady && videoEl && videoEl.videoWidth > 0) {
      const scale = Math.min(1, 1024 / Math.max(videoEl.videoWidth, videoEl.videoHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(videoEl.videoWidth * scale);
      canvas.height = Math.round(videoEl.videoHeight * scale);
      canvas.getContext('2d').drawImage(videoEl, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      runAnalyze({ mode, imageBase64: dataUrl, barcode: scanRuntime.barcodeText });
      return;
    }

    if (mode === 'barcode' && scanRuntime.barcodeText.trim()) {
      runAnalyze({ mode: 'barcode', barcode: scanRuntime.barcodeText.trim() });
      return;
    }

    // Fallback on desktop without camera: analyze sample plate matching mode
    const fallbackPreset = SAMPLE_PRESETS[0];
    runAnalyze({
      mode,
      imageBase64: fallbackPreset.image,
      sampleHint: fallbackPreset.hint,
      barcode: scanRuntime.barcodeText,
    });
  });

  // Torch toggle
  container.querySelector('[data-action="toggle-torch"]')?.addEventListener('click', async () => {
    if (!mediaStream || !torchSupported) return;
    const track = mediaStream.getVideoTracks()[0];
    try {
      torchOn = !torchOn;
      await track.applyConstraints({ advanced: [{ torch: torchOn }] });
      store.notify('state');
    } catch (_) {
      torchOn = false;
      showToast('Torch unavailable');
    }
  });
}
