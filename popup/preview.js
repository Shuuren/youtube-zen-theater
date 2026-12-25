/** @typedef {'playlist'} PreviewPanel */
/** @typedef {import('./popup.js').PopupSettings} PopupSettings */
// Interaction lives inside the preview: scroll the page, press the playlist
// button, hover the Search hint. No toolbar buttons.
/** @type {PopupSettings|null} */
let previewSettings = null;

/** @type {PreviewPanel|null} */
let previewOpen = null;

const previewScene = document.getElementById('preview-scene');

let previewPage = '';

// Where each page's preview looks. The playlist page shows its choice: In
// player docks YouTube's list beside the video, On page scrolls down to it,
// Hidden scrolls down to where it was.
/** @param {PopupSettings} settings */
function previewView(settings) {
  if (previewPage === 'playlist') {
    previewOpen = settings.playlistLocation === 'card' ? 'playlist' : null;

    return settings.playlistLocation === 'card' ? 'top' : 'below';
  }

  return previewPage === 'recommendations' ? 'below' : 'top';
}

/** @param {'top'|'below'} where @param {boolean} smooth */
function scrollPreview(where, smooth) {
  const view = previewScene?.querySelector?.('.yt-page');
  const below = previewScene?.querySelector?.('.yt-below');

  if (!(view instanceof HTMLElement)) return;
  const top = where === 'below' && below instanceof HTMLElement ? below.offsetTop - 12 : 0;
  const still = previewScene?.classList?.contains('still');
  view.scrollTo({ top, behavior: smooth && !still ? 'smooth' : 'instant' });
}

/** @param {PopupSettings} next */
function updateZenPreview(next) {
  if (next.playlistLocation !== 'card') previewOpen = null;

  const previous = previewSettings;
  previewSettings = { ...next };

  // The Animations page drives the scene itself.
  if (previewScene?.classList?.contains('demoing')) {
    window.updateAnimationDemo?.(next);

    return;
  }

  if (previewPage === 'playlist' && previous && previous.playlistLocation !== next.playlistLocation) {
    switchPlaylistView(previous, next);

    return;
  }

  const where = previewPage ? previewView(next) : null;
  window.renderPreviewScene(next, previewOpen);

  if (where) scrollPreview(where, true);
}

let playlistTimer = 0;

// Changing where the list lives plays in the order it reads: In player
// scrolls up to the video first and then docks the list; On page and Hidden
// close the dock first, scroll down, then show or fold the list there.
/** @param {PopupSettings} previous @param {PopupSettings} next */
function switchPlaylistView(previous, next) {
  window.clearTimeout(playlistTimer);
  const still = previewScene?.classList?.contains('still');

  const later = (/** @type {() => void} */ step, /** @type {number} */ ms) => {
    if (still) step();
    else playlistTimer = window.setTimeout(step, ms);
  };

  if (next.playlistLocation === 'card') {
    window.renderPreviewScene(next, null);
    scrollPreview('top', true);
    later(() => {
      previewOpen = 'playlist';
      window.renderPreviewScene(next, previewOpen);
    }, 380);

    return;
  }

  previewOpen = null;
  window.renderPreviewScene(previous, null);
  later(() => {
    scrollPreview('below', true);
    later(() => window.renderPreviewScene(next, null), 420);
  }, previous.playlistLocation === 'card' ? 300 : 0);
}

/** @param {string} page */
window.setPreviewPage = (page) => {
  previewPage = page;
};

/** @param {string} message */
function previewMessage(message) {
  const output = document.getElementById('preview-feedback');

  if (output) output.textContent = message;
}

/** @param {PreviewPanel|null} panel */
function openPreviewPanel(panel) {
  previewOpen = panel;

  if (previewSettings) window.renderPreviewScene(previewSettings, panel);
  previewMessage(panel ? 'Playlist preview opened. Escape closes it.' : 'Playlist preview closed.');
}

previewScene?.addEventListener('click', (event) => {
  const target = event.target instanceof Element ? event.target.closest('button') : null;

  if (!(target instanceof HTMLButtonElement)) return;

  if (target.hasAttribute('data-preview-close')) {
    openPreviewPanel(null);
    focusPreviewControl('button[data-preview-open="playlist"]');
  } else if (target.dataset.previewOpen) {
    const close = previewOpen === 'playlist';
    openPreviewPanel(close ? null : 'playlist');
    focusPreviewControl(close ? 'button[data-preview-open="playlist"]' : 'button[data-preview-close]');
  }
});

previewScene?.closest('.layout-preview')?.addEventListener('keydown', (event) => {
  if (previewScene.hidden || !(event instanceof KeyboardEvent)) return;

  if (event.key === 'Escape' && event.target instanceof HTMLElement && event.target.matches('.sample-search')) {
    event.preventDefault();
    previewScene.focus({ preventScroll: true });
  } else if (event.key === 'Escape' && previewOpen) {
    event.preventDefault();
    openPreviewPanel(null);
    focusPreviewControl('button[data-preview-open="playlist"]');
  } else if (event.target === previewScene && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
    event.preventDefault();
    const page = previewScene.querySelector('.sample-page');

    if (page) page.scrollTop += event.key === 'ArrowDown' ? 70 : -70;
  }
});

// Opening a page shows what its setting changes: the preview starts the way
// YouTube looks without it, then moves to your setting.
// Nothing is saved.
/** @type {Record<string, Partial<PopupSettings>>} */
const PREVIEW_BEFORE = {
  topbar: { hideHeader: false },
  recommendations: { hideRecommendations: false },
  chat: { hideLiveChat: false },
  playlist: {}
};

let introTimer = 0;

/** @param {string} page */
function introZenPreview(page) {
  window.clearTimeout(introTimer);

  if (!previewSettings || !previewScene) return;
  const current = previewSettings;

  // The playlist starts one step away from your choice: In player starts
  // with the list closed, On page with it folded, Hidden with it showing.
  /** @type {Partial<PopupSettings>|undefined} */
  const before = page === 'playlist'
    ? { playlistLocation: current.playlistLocation === 'card' ? 'card' : current.playlistLocation === 'page' ? 'hidden' : 'page' }
    : PREVIEW_BEFORE[page];

  if (!before) return;
  const start = { ...current, ...before };

  /** @type {Record<string, boolean|number|string|null>} */
  const was = current;

  if (page !== 'playlist' && Object.entries(before).every(([key, value]) => was[key] === value)) {
    const where = previewView(current);
    window.renderPreviewScene(current, previewOpen);
    scrollPreview(where, false);

    return;
  }

  previewScene.classList.add('instant');
  window.renderPreviewScene(start, null);

  // The before state is seen where the change happens.
  scrollPreview(page === 'recommendations' || (page === 'playlist' && current.playlistLocation !== 'card') ? 'below' : 'top', false);
  void previewScene.offsetWidth;
  previewScene.classList.remove('instant');

  const finish = () => {
    if (!previewSettings) return;
    const where = previewView(previewSettings);
    window.renderPreviewScene(previewSettings, previewOpen);
    scrollPreview(where, true);
  };

  if (previewScene.classList.contains('still')) {
    finish();

    return;
  }

  introTimer = window.setTimeout(finish, 650);
}

window.updateZenPreview = updateZenPreview;

window.introZenPreview = introZenPreview;

/** @param {string} selector */
function focusPreviewControl(selector) {
  const target = previewScene?.querySelector(selector);

  if (target instanceof HTMLElement) target.focus();
}
