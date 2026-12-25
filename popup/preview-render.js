/** @typedef {import('./popup.js').PopupSettings} PopupSettings */
/** @typedef {'playlist'} PreviewPanel */

// The preview is built once from preview-markup.js. Settings only flip data
// attributes, so every change moves with the extension's own motion instead of
// redrawing. The page is laid out at 960 px and scaled to the popup width.
const PREVIEW_WIDTH = 960;

/** @param {PopupSettings} settings @param {PreviewPanel|null} open */
function previewState(settings, open) {
  const docked = open === 'playlist' && settings.playlistLocation === 'card';

  return {
    header: settings.hideHeader ? 'hidden' : 'shown',
    search: settings.hideHeader && settings.revealHeaderOnHover && !open ? 'on' : 'off',
    list: settings.playlistLocation === 'card' || settings.playlistLocation === 'page' ? settings.playlistLocation : 'hidden',
    open: docked ? 'playlist' : 'none',
    recs: settings.hideRecommendations ? 'hidden' : 'shown',
    chat: settings.hideLiveChat || docked ? 'hidden' : 'shown'
  };
}

/** @param {HTMLElement} scene */
function fitPreview(scene) {
  const width = scene.clientWidth;

  if (width) scene.style?.setProperty('--k', String(width / PREVIEW_WIDTH));
}

/** @param {PopupSettings} settings @param {PreviewPanel|null} open */
function renderPreviewScene(settings, open) {
  const scene = document.getElementById('preview-scene');

  if (!scene) return;

  if (!scene.dataset.built) {
    scene.innerHTML = window.YT_PREVIEW || '';
    scene.dataset.built = 'true';

    if (globalThis.ResizeObserver) new ResizeObserver(() => fitPreview(scene)).observe(scene);
  }

  fitPreview(scene);
  const next = previewState(settings, open);

  for (const [key, value] of Object.entries(next)) {
    if (scene.dataset[key] === value) continue;
    scene.dataset[key] = value;

  }

  const button = scene.querySelector?.('.sample-list-button');
  button?.setAttribute('aria-expanded', String(next.open === 'playlist'));
  button?.setAttribute('aria-label', (next.open === 'playlist' ? 'Close' : 'Open') + ' playlist preview');
}


window.renderPreviewScene = renderPreviewScene;

// "Start in" pictures: the same page, at card size. Zen fills the card with
// the video; YouTube theater keeps the top bar and the details below.
for (const card of document.querySelectorAll('.yt-mini')) {
  if (!(card instanceof HTMLElement) || !window.YT_PREVIEW) continue;
  card.innerHTML = window.YT_PREVIEW;

  const fit = () => {
    if (card.clientWidth) card.style.setProperty('--k', String(card.clientWidth / PREVIEW_WIDTH));
  };

  fit();

  if (globalThis.ResizeObserver) new ResizeObserver(fit).observe(card);
}
