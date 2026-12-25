// Root list and detail pages (X settings layout; DiaTweaks folder pattern:
// the switch toggles, the rest of the row opens the page).
const root = /** @type {HTMLElement} */ (document.getElementById('view-root'));

const detail = /** @type {HTMLElement} */ (document.getElementById('view-detail'));

const detailTitle = document.getElementById('detail-title');

const detailBack = document.getElementById('detail-back');

const detailPreview = detail.querySelector('.layout-preview');

const detailScroll = detail.querySelector('.settings');

const pages = /** @type {HTMLElement[]} */ (Array.from(detail.querySelectorAll('.page')));

/** @type {HTMLElement|null} */
let pageOpener = null;

// A page inside a folder (an Extra inside Extras) remembers the folder, its
// opener and its scroll, so Back returns there instead of to the root.
/** @type {{ page: HTMLElement, opener: HTMLElement|null, scroll: number }[]} */
const trail = [];

/** @param {string} id @param {HTMLElement|null} opener */
function openPage(id, opener) {
  const page = pages.find((candidate) => candidate.dataset.page === id);

  if (!page) return;
  const current = document.body.classList.contains('in-detail') ? pages.find((candidate) => !candidate.hidden) : null;

  if (current && page.dataset.parent === current.dataset.page) trail.push({ page: current, opener: pageOpener, scroll: detailScroll?.scrollTop || 0 });
  else trail.length = 0;
  showPage(page, opener, 0);
}

/** @param {HTMLElement} page @param {HTMLElement|null} opener @param {number} scroll */
function showPage(page, opener, scroll) {
  const id = page.dataset.page || '';
  pageOpener = opener;

  for (const candidate of pages) candidate.hidden = candidate !== page;

  if (detailTitle) detailTitle.textContent = page.dataset.title || '';
  const parent = trail.at(-1)?.page.dataset.title;
  detailBack?.setAttribute('aria-label', parent ? `Back to ${parent}` : 'Back to settings');
  const preview = page.dataset.preview;

  if (detailPreview instanceof HTMLElement) detailPreview.hidden = !preview;
  window.showMotionPreview?.(preview === 'motion');
  window.showExtrasPreview?.(preview === 'extra' ? page.dataset.extra || null : null);

  window.setPreviewPage?.(id);

  // Animations plays every animated part in the layout preview. Back to video plays its own on arrival.
  if ((id === 'motion' || id === 'back-video') && window.getPopupSettings) {
    window.startAnimationDemo?.(window.getPopupSettings(), id === 'back-video' ? 'returns' : '');
  } else {
    window.stopAnimationDemo?.();

    if (preview === 'motion') window.introMotionPreview?.(id);
    else if (preview === 'layout') window.introZenPreview?.(id);
  }

  if (detailScroll) detailScroll.scrollTop = scroll;
  root.inert = true;
  detail.inert = false;
  document.body.classList.add('in-detail');
  detailBack?.focus({ preventScroll: true });
}

function closePage() {
  if (!document.body.classList.contains('in-detail')) return;
  const back = trail.pop();

  if (back) {
    const from = pageOpener;
    showPage(back.page, back.opener, back.scroll);
    from?.focus({ preventScroll: true });

    return;
  }

  window.stopAnimationDemo?.();
  window.setPreviewPage?.('');
  window.showMotionPreview?.(false);
  window.showExtrasPreview?.(null);
  detail.inert = true;
  root.inert = false;
  document.body.classList.remove('in-detail');
  pageOpener?.focus({ preventScroll: true });
}

for (const trigger of document.querySelectorAll('[data-open]')) {
  if (!(trigger instanceof HTMLElement)) continue;
  trigger.addEventListener('click', () => openPage(trigger.dataset.open || '', trigger));
}

detailBack?.addEventListener('click', closePage);

// A detail page can repeat a root switch. The root switch stays the saved control.
for (const mirror of document.querySelectorAll('input[data-mirror]')) {
  if (!(mirror instanceof HTMLInputElement)) continue;
  mirror.addEventListener('change', () => {
    const source = document.getElementById(mirror.dataset.mirror || '');

    if (!(source instanceof HTMLInputElement) || source.disabled) return;
    source.checked = mirror.checked;
    source.dispatchEvent(new Event('change'));
  });
}

// Import opens Advanced in a tab (?tab&page=advanced): a file picker closes the popup.
const pageRequest = new URLSearchParams(location.search);

if (pageRequest.has('tab')) document.body.classList.add('as-tab');

if (pageRequest.get('page')) openPage(pageRequest.get('page') || '', null);

// Preview Escape handlers run first and mark the event handled.
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;

  if (!document.body.classList.contains('in-detail')) return;
  event.preventDefault();
  closePage();
});

const SHORTCUT_LABELS = { t: 'T', 'shift-t': 'Shift+T' };

const PLAYLIST_LABELS = { card: 'In player', page: 'On page', hidden: 'Hidden' };

const RETURN_LABELS = { video: 'On video', inline: 'Inline', both: 'Both' };

/** @param {string} id @param {string} text */
function setText(id, text) {
  const element = document.getElementById(id);

  if (element && element.textContent !== text) element.textContent = text;
}

/**
 * Like setText, but a key written as [[T]] renders as a keycap.
 * @param {string} id @param {string} text
 */
function setKeyed(id, text) {
  const element = document.getElementById(id);
  const [before = '', key = '', after = ''] = text.split(/\[\[|\]\]/);

  if (!element || element.dataset.text === text) return;
  element.dataset.text = text;

  if (!key || !element.replaceChildren) {
    element.textContent = before + key + after;

    return;
  }

  const cap = document.createElement('kbd');
  cap.textContent = key;
  element.replaceChildren(before, cap, after);
}

/** @param {import('./popup.js').PopupSettings} settings */
function updateSettingsSummary(settings) {
  const key = SHORTCUT_LABELS[settings.zenShortcut] || 'T';
  setKeyed('auto-status', settings.autoZen ? 'Starts on every video' : `Press [[${key}]] on a video to start`);
  const startupHelp = document.getElementById('startup-help');

  if (startupHelp) startupHelp.hidden = settings.autoZen;
  setKeyed('topbar-summary', !settings.hideHeader ? 'Always shown' : settings.revealHeaderOnHover ? 'Shows on hover or scroll' : 'Press [[/]] for Search');
  setText('playlist-value', PLAYLIST_LABELS[settings.playlistLocation] || 'In player');
  setText('shortcut-value', key);
  const refinements = [settings.videoReturnEnabled && 'Back to video', settings.timeReturnEnabled && 'Back to timestamp'].filter(Boolean);
  setText('refinements-summary', refinements.length === 2 ? 'Back to video and Back to timestamp' : refinements.length ? 'Only ' + refinements[0] : 'All off');

  const parts = [settings.animateModes && 'mode changes', settings.animatePanels && 'panels', settings.animateTopBar && 'top bar',
    settings.animateReturns && 'return buttons'].filter(Boolean);

  const partList = parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts.at(-1) : parts[0];
  setText('motion-help', !settings.animations ? 'Off' : parts.length === 4 ? 'Mode changes, panels and more' : parts.length ? 'Only ' + partList : 'None enabled');
  const extrasOn = (globalThis.YUGEN_EXTRAS?.items || []).filter((item) => /** @type {Record<string, unknown>} */ (settings)[item.key] === true).length;
  setText('extras-value', extrasOn ? `${extrasOn} on` : 'Shorts, comments, autoplay and more');
  setText('timestamp-value', settings.timeReturnEnabled ? RETURN_LABELS[settings.timeReturn] || 'On video' : 'Off');

  for (const mirror of document.querySelectorAll('input[data-mirror]')) {
    if (!(mirror instanceof HTMLInputElement)) continue;
    const source = document.getElementById(mirror.dataset.mirror || '');

    if (!(source instanceof HTMLInputElement)) continue;
    mirror.checked = source.checked;
    mirror.disabled = source.disabled;
  }
}

window.updateSettingsSummary = updateSettingsSummary;

// The Start in cards only apply when Zen starts on its own. While auto-start
// is off they dim, and the section header offers the fix in place,
// so the cause shows where the effect is and the saved choice stays.
document.getElementById('startup-help')?.addEventListener('click', () => {
  const auto = document.getElementById('autoZen');

  if (!(auto instanceof HTMLInputElement) || auto.checked) return;
  auto.checked = true;
  auto.dispatchEvent(new Event('change', { bubbles: true }));
});

// Reduce Motion overrides these switches. Say so only while it is on, next to
// the switches it affects, and keep the saved choices.
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

function showReduceMotion() {
  setText('motion-master-help', reduceMotion.matches
    ? 'Paused by system Reduce Motion setting'
    : 'Turn off for instant transitions');
  document.getElementById('motion-parts')?.classList.toggle('overridden', reduceMotion.matches);
}

showReduceMotion();

reduceMotion.addEventListener?.('change', showReduceMotion);
