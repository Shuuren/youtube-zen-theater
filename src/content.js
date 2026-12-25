/**
 * @typedef {Object} Settings
 * @property {'page'|'card'|'hidden'|null} playlistLocation
 * @property {'zen'|'theater'} startupMode
 * @property {'t'|'shift-t'} zenShortcut
 * @property {boolean} autoZen
 * @property {boolean} theaterOnLoad
 * @property {boolean} animations
 * @property {boolean} animatePanels
 * @property {boolean} animateTopBar
 * @property {boolean} animateReturns
 * @property {boolean} animateModes
 * @property {'video'|'inline'|'both'} timeReturn
 * @property {boolean} timeReturnEnabled
 * @property {boolean} videoReturnEnabled
 * @property {boolean} hideLiveChat
 * @property {boolean} hideHeader
 * @property {boolean} hideRecommendations
 * @property {boolean} revealHeaderOnHover
 * @property {boolean} revealPlaylistOnHover Older saves only. Seeds playlistLocation.
 * @property {'custom'|'native'} drawerImplementation Older saves only. Seeds playlistLocation.
 */

/** @type {Settings} */
const DEFAULT_SETTINGS = {
  playlistLocation: null,
  startupMode: 'zen',
  zenShortcut: 't',
  autoZen: true,
  theaterOnLoad: true,
  animations: true,
  animatePanels: true,
  animateTopBar: true,
  animateReturns: true,
  animateModes: true,
  timeReturn: 'video',
  timeReturnEnabled: true,
  videoReturnEnabled: true,
  hideLiveChat: true,
  hideHeader: true,
  hideRecommendations: true,
  revealHeaderOnHover: true,
  revealPlaylistOnHover: true,
  drawerImplementation: 'custom'
};

const CHAT_CLOSE_SELECTORS = [
  '#show-hide-button button',
  '#show-hide-button #button',
  '#show-hide-button tp-yt-paper-button',
  '#close-button button',
  '#close-button #button'
];

const CHAT_TEXT_SELECTORS = ['button', '[role="button"]', '#button', 'tp-yt-paper-button', 'yt-button-shape'];

const LIVE_CHAT_ATTRIBUTE_FILTER = [
  'aria-label',
  'aria-disabled',
  'class',
  'collapsed',
  'disabled',
  'hidden',
  'style',
  'title'
];

const WATCH_HOST = 'ytd-watch-flexy:not([hidden])';

const WATCH_URL_PATTERN = /^\/watch\b|^\/live\//;

const PLAYLIST_PANEL = 'ytd-playlist-panel-renderer#playlist:not([hidden])';

const EXPANDED_PANEL = 'ytd-engagement-panel-section-list-renderer[visibility="ENGAGEMENT_PANEL_VISIBILITY_EXPANDED"]:not([hidden])';

const HEADER_CONTROLS = 'ytd-masthead, #masthead-container, .gstl_50, .ytSearchboxSuggestionsContainer, .ytSearchboxComponentSuggestionsContainer, yt-searchbox-suggestions, #guide, tp-yt-app-drawer #contentContainer';

// YouTube also mounts a hidden image upload input ahead of the text field.
const HEADER_SEARCH = 'ytd-masthead input[name="search_query"], #masthead-container input[name="search_query"], yt-searchbox input[name="search_query"]';

const HEADER_EXCLUSIONS = '.ytp-overlay-top-right, .ytp-playlist-menu-button, .ytp-fullscreen-metadata, ytd-playlist-panel-renderer, ytd-engagement-panel-section-list-renderer, ytd-live-chat-frame, button, a, [role="button"], [role="dialog"], [role="menu"]';

const HEADER_DWELL_MS = 130;

const HEADER_DEPTH = 56;

// A pause in the top few pixels opens the bar anywhere along the window, so
// its corners are a straight move away. The title's text and the playlist
// icon start below this; only the empty top of their boxes is inside it.
const HEADER_STRIP = 12;

const HEADER_APPROACH = 160;

const GUIDE_TOP = 64;

// The guide sits below YouTube's toolbar so a click still lands on Search
// after the native buttons replace the player controls.
const GUIDE_DEPTH = 100;

/** @type {Settings} */
let settings = { ...DEFAULT_SETTINGS };

let currentUrl = location.href;

/** @type {Map<string, number>} */
const applyTimers = new Map();

let chatClickCount = 0;

let chatLookupAttemptCount = 0;

let liveChatLookupRestartCount = 0;

let liveChatCloseResolved = false;

let liveChatOpenObserved = false;

/** @type {MutationObserver|null} */
let liveChatObserver = null;

/** @type {Element|null} */
let liveChatObserverRoot = null;

/** @type {Element|null} */
let liveChatFrame = null;

/** @type {MutationObserver|null} */
let liveChatFrameDocumentObserver = null;

/** @type {MutationObserver|null} */
let liveChatControlObserver = null;

/** @type {Element|null} */
let liveChatControlObserverRoot = null;

/** @type {Document|null} */
let liveChatFrameDocumentRoot = null;

/** @type {HTMLIFrameElement|null} */
let liveChatFrameIframe = null;

let liveChatLookupTimer = 0;

let liveChatLifecycleToken = 0;

let zenEnabled = DEFAULT_SETTINGS.autoZen;

let nativeTheaterRequested = false;

// Where Yūgen mode was entered from, so leaving it retraces the path: back to
// theater, or straight to the default view. YouTube may open a video in
// theater on its own; Yūgen mode's own theater request means default.
/** @type {'default'|'theater'} */
let zenOrigin = 'theater';

// Advanced → Show what Zen hides. Per tab, never saved.

/** @type {MutationObserver|null} */
let nativeControlsObserver = null;

/** @type {Element|null} */
let nativeControlsRoot = null;

/** @type {MutationObserver|null} */
let nativeMountObserver = null;

/** @type {MutationObserver|null} */
let nativePanelsObserver = null;

/** @type {Element|null} */
let nativePanelsRoot = null;

let nativeResizeFrame = 0;

let nativeResizeTimer = 0;

let nativeResizeGeneration = 0;

let lastShortcutAt = 0;

let shortcutKeyActive = false;

const headerHover = { timer: 0, idle: 0, startX: 0, x: 0, y: 0 };

/** @type {HTMLButtonElement|null} */
let headerGuide = null;

/** @type {ReturnType<typeof headerArea>|null} */
let headerBounds = null;

const headerMotion = window.createHeaderMotion(HEADER_DEPTH);

const panelMotion = window.createPanelMotion(scheduleNativeResize);

const theaterCookie = window.createTheaterCookie();

const modeMotion = window.createModeMotion(() => settings.animations && settings.animateModes, () => zenEnabled);

/** @type {HTMLElement|null} */
let searchOrigin = null;

let playlistDocked = false;

/** @type {{list: Element, panel: Element|null, chat: boolean, until: number}|null} */
let pendingPlaylist = null;

let chatHandled = false;

let chatStartupTimer = 0;

let theaterFrame = 0;

let theaterRetryTimer = 0;

let theaterAttempts = 0;

// YouTube answered the last theater click with its own transition, so theater
// is on its way. Clicking again would toggle it back off.
let theaterClickAnswered = false;

let theaterWaits = 0;

let liveChatHideClickPending = false;

/** @type {WeakSet<Event>} */
const handledShortcutEvents = new WeakSet();

const MAX_LIVE_CHAT_LOOKUPS = 8;

const MAX_LIVE_CHAT_CLICKS = 12;

const MAX_LIVE_CHAT_LOOKUP_RESTARTS = 4;

const watchReturns = window.createWatchReturns({
  get root() { return nativePanelsRoot; },
  get active() { return zenEnabled && isWatchPage(); },
  get timeReturn() { return settings.timeReturnEnabled ? settings.timeReturn : 'off'; },
  get videoReturn() { return settings.videoReturnEnabled; },
  get animations() { return settings.animations && settings.animateReturns; },
  headerControls: HEADER_CONTROLS,
  headerHeight: HEADER_DEPTH,
  target: watchNavigationTarget,
  hasOverlay: hasNativeOverlay,
  editable: isEditableTarget,
  visible: isVisible
});

init();

async function init() {
  // Begin the storage read at document_start. A direct watch URL can paint
  // body > #player before ytd-app, its page manager, or a theater button exists.
  // The saved cookie value is read alongside, so a direct link never waits for it.
  const cookieLoad = theaterCookie.load();
  await loadSettings();
  void cookieLoad.then(() => {
    syncTheaterCookie();
    const own = theaterCookie.own();

    if (zenEnabled && own) zenOrigin = own;
  });

  if (!document.documentElement) {
    await new Promise((resolve) => {
      const observer = new MutationObserver(() => {
        if (!document.documentElement) return;
        observer.disconnect();
        resolve(undefined);
      });

      observer.observe(document, { childList: true });
    });
  }

  currentUrl = location.href;
  applyStartupPreference();
  bindEvents();
  applyZen();
  scheduleApply(800);
}

async function loadSettings() {
  if (!globalThis.chrome?.storage?.sync) {
    settings = { ...DEFAULT_SETTINGS };

    return;
  }

  try {
    const stored = await chrome.storage.sync.get(DEFAULT_SETTINGS);
    settings = normalizeSettings(stored);
  } catch (error) {
    console.error('[Yūgen] Could not load settings; using defaults.', error);
    settings = { ...DEFAULT_SETTINGS };
  }
}

/**
 * @param {Partial<Settings>} values
 * @returns {Settings}
 */
function normalizeSettings(values) {
  const next = { ...DEFAULT_SETTINGS, ...values };
  next.playlistLocation = ['page', 'card', 'hidden'].includes(next.playlistLocation) ? next.playlistLocation : null;
  next.startupMode = next.startupMode === 'theater' ? 'theater' : 'zen';
  next.zenShortcut = next.zenShortcut === 'shift-t' ? 'shift-t' : 't';
  next.autoZen = next.autoZen === true;
  next.theaterOnLoad = next.theaterOnLoad !== false;
  next.animations = next.animations !== false;
  next.animatePanels = next.animatePanels !== false;
  next.animateTopBar = next.animateTopBar !== false;
  next.animateReturns = next.animateReturns !== false;
  next.animateModes = next.animateModes !== false;
  next.timeReturn = next.timeReturn === 'inline' || next.timeReturn === 'both' ? next.timeReturn : 'video';
  next.timeReturnEnabled = next.timeReturnEnabled !== false;
  next.videoReturnEnabled = next.videoReturnEnabled !== false;
  next.hideLiveChat = next.hideLiveChat === true;
  next.hideHeader = next.hideHeader === true;
  next.hideRecommendations = next.hideRecommendations === true;
  next.revealHeaderOnHover = next.revealHeaderOnHover === true;
  next.revealPlaylistOnHover = next.revealPlaylistOnHover === true;
  next.drawerImplementation = next.drawerImplementation === 'native' ? 'native' : 'custom';

  return next;
}

function getPlaylistLocation() {
  return settings.playlistLocation || (!settings.revealPlaylistOnHover ? 'hidden' : settings.drawerImplementation === 'native' ? 'page' : 'card');
}

function bindEvents() {
  // Use committed URLs only. A canceled navigation must never resize Home.
  window.navigation?.addEventListener('currententrychange', handleNavigation);
  window.addEventListener('popstate', handleNavigation);
  window.addEventListener('pageshow', handleNavigation);
  // A size button click rewrites the cookie. Set it again before the next page is built.
  window.addEventListener('yt-navigate-start', syncTheaterCookie);

  for (const type of ['yt-page-type-changed', 'yt-page-data-fetched', 'yt-page-data-updated',
    'yt-navigate-cache-restored', 'yt-navigate-finish', 'ytd-player-updated']) {
    window.addEventListener(type, handleNavigation);
  }

  document.addEventListener('click', handlePlayerClick, true);
  document.addEventListener('ytzt-mode-request', () => {
    if (theaterAttempts > 0) theaterClickAnswered = true;
  });
  document.addEventListener('fullscreenchange', handleFullscreenChange);
  panelMotion.bind();

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      modeMotion.finish();
      pendingPlaylist = null;
      cancelHeaderHover();
      headerMotion.reset();
      panelMotion.reset();
    } else {
      scheduleApply(150);
    }
  });

  window.addEventListener('keydown', revealForSearch, true);
  window.addEventListener('keydown', handleShortcut, true);
  document.addEventListener('keydown', handleShortcut, true);
  window.addEventListener('keypress', handleShortcut, true);
  document.addEventListener('keypress', handleShortcut, true);
  window.addEventListener('keyup', handleShortcut, true);
  document.addEventListener('keyup', handleShortcut, true);

  document.addEventListener('mousemove', handleHeaderPointer, true);
  document.addEventListener('mouseleave', leaveHeader);
  document.addEventListener('pointerdown', (event) => {
    if (onHeaderGuide(event.target)) stopHeaderTimers();
    else cancelHeaderHover();
  }, true);
  document.addEventListener('pointercancel', cancelHeaderHover, true);
  window.addEventListener('blur', () => {
    cancelHeaderHover();
    releasePlaylistButton();
  });
  window.addEventListener('resize', (event) => {
    // Player layout notifications also dispatch resize without moving the edge.
    if (event.isTrusted) {
      cancelHeaderHover();
      panelMotion.finish();
    }
  });
  window.addEventListener('scroll', () => {
    if (!zenEnabled || document.fullscreenElement || !isWatchPage()) return;

    const scrollY = Math.max(0, window.scrollY);
    const closeHover = scrollY > 0 && canLeaveHeader(scrollY);
    // Read the player's bounds before the header changes invalidate layout.
    watchReturns.scroll();
    cancelHeaderHover();

    if (closeHover) document.documentElement.classList.remove('ytzt-reveal-header');
    syncReadingHeader(true, scrollY);
  }, { passive: true });
  document.addEventListener('focusin', (event) => {
    if (!zenEnabled || !hidesHeader() || !isWatchPage() || document.fullscreenElement ||
      !(event.target instanceof Element) || !event.target.matches(HEADER_SEARCH)) return;
    // A focused field stays open even when scrolling back to the video.
    const scrollY = Math.max(0, window.scrollY);
    cancelHeaderHover();
    setHeaderOpen(true, scrollY);
    const from = event.relatedTarget;
    searchOrigin = from instanceof HTMLElement && from.closest('#below') && !isEditableTarget(from) ? from : null;
  });
  document.addEventListener('focusout', (event) => {
    // A press on the guide moves focus off the player before click fires.
    // Only leaving the actual masthead can dismiss it through focus.
    if (!(event.target instanceof Element) || !event.target.closest(HEADER_CONTROLS) ||
      event.relatedTarget instanceof Element && event.relatedTarget.closest(HEADER_CONTROLS)) return;

    if (document.documentElement.classList.contains('ytzt-reveal-header')) queueMicrotask(leaveHeader);
  });
  watchReturns.bind();
  document.addEventListener('keydown', handlePanelEscape, true);
  globalThis.chrome?.runtime?.onMessage?.addListener((message, _sender, reply) => {
    if (message === 'yugen:report') reply(pageReport());
  });

  globalThis.chrome?.storage?.onChanged?.addListener((changes, area) => {
    if (area !== 'sync') {
      return;
    }

    const previousSettings = { ...settings };

    const changedSettings = Object.fromEntries(
      Object.keys(DEFAULT_SETTINGS)
        .filter((key) => changes[key])
        .map((key) => [key, changes[key].newValue])
    );

    settings = normalizeSettings({ ...settings, ...changedSettings });

    if (changes.animations || changes.animatePanels) panelMotion.finish();

    if (changes.animations || changes.animateModes) modeMotion.finish();

    if (changes.animations || changes.animateTopBar) headerMotion.reset();

    if (changes.timeReturn || changes.timeReturnEnabled || changes.videoReturnEnabled) watchReturns.preferenceChanged();

    if (changes.autoZen || changes.theaterOnLoad) syncTheaterCookie();

    if (changes.hideHeader || changes.revealHeaderOnHover) clearHeaderReveal();

    // The popup's switches can turn Yūgen mode on or off on this page.
    if ((changes.autoZen || changes.startupMode) && startupZen() !== zenEnabled) {
      modeMotion.run(() => {
        applyStartupPreference();
        applyZen();
      });
    } else if (changes.autoZen || changes.startupMode) {
      applyStartupPreference();
    }

    if (changes.hideLiveChat) {
      resetStartupChat();
      chatClickCount = 0;
      chatLookupAttemptCount = 0;
      liveChatLookupRestartCount = 0;
      liveChatCloseResolved = false;
      liveChatOpenObserved = false;
      detachLiveChatObserver();
    }

    if (previousSettings.playlistLocation !== settings.playlistLocation) {
      pendingPlaylist = null;
      playlistDocked = false;
    }

    scheduleApply(0);
  });
}

function hidesHeader() {
  return settings.hideHeader;
}

// Layout state for the popup's diagnostics. No address, title, channel or
// account details: only Zen's own classes and YouTube's layout attributes.
function pageReport() {
  const flexy = document.querySelector(WATCH_HOST);

  return {
    watchPage: isWatchPage(),
    zen: zenEnabled,
    nativeTheater: usesNativeTheater(),
    fullscreen: Boolean(document.fullscreenElement),
    classes: Array.from(document.documentElement.classList).filter((name) => name.startsWith('ytzt-')).sort(),
    player: flexy ? ['theater', 'fullscreen', 'playlist', 'live-chat-present-and-expanded', 'is-two-columns_'].filter((name) => flexy.hasAttribute(name)) : [],
    viewport: [window.innerWidth, window.innerHeight, window.devicePixelRatio],
    scrolled: Math.round(window.scrollY),
    checks: pageChecks(flexy)
  };
}

// The YouTube parts Zen relies on. A missing required part usually means
// YouTube changed its page. Optional parts only exist on some videos.
/** @param {Element|null} flexy */
function pageChecks(flexy) {
  const find = (/** @type {string} */ selector) => Boolean(document.querySelector(selector));

  return [
    { id: 'page', label: 'Watch page', found: Boolean(flexy), required: true },
    { id: 'player', label: 'Video player', found: find('#movie_player'), required: true },
    { id: 'theater', label: 'Theater mode button', found: find('.ytp-size-button'), required: true },
    { id: 'header', label: 'Top bar', found: find('ytd-masthead'), required: true },
    { id: 'actions', label: 'Player title and actions', found: find('.ytp-fullscreen-quick-actions'), required: false },
    { id: 'recommendations', label: 'Recommendations', found: find('#related'), required: false },
    { id: 'playlist', label: 'Queue or playlist', found: find(PLAYLIST_PANEL), required: false },
    { id: 'chat', label: 'Live chat', found: find('ytd-live-chat-frame'), required: false },
    // Extras that are on, and whether their parts are on this page (src/extras.js).
    ...(globalThis.yugenExtrasReport?.() || []).map((check) => ({ id: 'extra', ...check }))
  ];
}

function nativeActionsReady() {
  const buttons = Array.from(nativeControlsRoot?.querySelectorAll('button') || []);

  return buttons.length > 1 && buttons.every((button) => {
    const path = button.querySelector('svg path[d]');
    const icon = path?.getAttribute('d')?.trim() || button.querySelector('svg use[href], svg use[*|href]');

    return Boolean(button.getAttribute('aria-label')?.trim() && (icon || button.textContent?.trim()));
  });
}

/** @param {MutationRecord} record */
function changesPlayerHost(record) {
  const selector = 'ytd-watch-flexy, #movie_player, .ytp-fullscreen-quick-actions, .ytp-fullscreen-metadata, .ytp-size-button, ytd-playlist-panel-renderer';

  if (record.target instanceof Element && record.target.closest('ytd-comments, ytd-engagement-panel-section-list-renderer, #related, #playlist #items')) return false;

  for (const nodes of [record.addedNodes, record.removedNodes]) {
    for (const node of Array.from(nodes)) {
      if (node instanceof Element && (node.matches(selector) || node.querySelector(selector))) return true;
    }
  }

  return false;
}

/** @param {boolean} active */
function syncNativeControlsObserver(active) {
  const previous = nativePanelsRoot;
  syncNativePanelsObserver(active);

  // Follow the player across its initial moves. Once the watch page exists,
  // observe its subtree and only direct children along its path to the root.
  if (active && (!nativeMountObserver || previous !== nativePanelsRoot)) {
    nativeMountObserver?.disconnect();
    nativeMountObserver = new MutationObserver((records) => {
      if ((nativePanelsRoot && !nativePanelsRoot.isConnected) || records.some(changesPlayerHost)) scheduleApply(0);
    });
    nativeMountObserver.observe(nativePanelsRoot || document.documentElement, { childList: true, subtree: true });

    for (let parent = nativePanelsRoot?.parentElement; parent instanceof Element; parent = parent.parentElement) {
      nativeMountObserver.observe(parent, { childList: true });
    }
  } else if (!active && nativeMountObserver) {
    nativeMountObserver.disconnect();
    nativeMountObserver = null;
  }

  const root = active ? (nativePanelsRoot || document).querySelector('.ytp-fullscreen-quick-actions') : null;

  if (root === nativeControlsRoot) return;

  nativeControlsObserver?.disconnect();
  nativeControlsObserver = null;
  nativeControlsRoot = root;

  if (!root) return;

  nativeControlsObserver = new MutationObserver(() => {
    if (document.fullscreenElement || !usesNativeTheater()) return;
    document.documentElement.classList.toggle('ytzt-native-actions-ready', nativeActionsReady());
    closeStartupChat();
  });
  nativeControlsObserver.observe(root, { childList: true, characterData: true, attributes: true, attributeFilter: ['aria-label', 'aria-pressed', 'd', 'href', 'xlink:href'], subtree: true });
}

/** @param {boolean} active */
function syncNativePanelsObserver(active) {
  const root = active ? document.querySelector(WATCH_HOST) : null;

  if (root === nativePanelsRoot) return;

  nativePanelsObserver?.disconnect();
  nativePanelsObserver = null;
  nativePanelsRoot = root;

  if (!root) return;

  nativePanelsObserver = new MutationObserver((records) => {
    if (document.fullscreenElement) return;

    if (records.some((record) => record.target === root && ['hidden', 'theater'].includes(record.attributeName))) scheduleApply(0);

    if (!zenEnabled || !records.some((record) => record.target instanceof Element &&
      record.target.matches('ytd-engagement-panel-section-list-renderer, ytd-playlist-panel-renderer, ytd-watch-flexy'))) return;

    // YouTube can leave two renderers expanded when the player is in
    // theater. A new panel wins, including Ask opened from Description.
    let opened = null;

    for (const record of records) {
      if (record.attributeName === 'visibility' && record.target instanceof Element && record.target.matches(EXPANDED_PANEL)) opened = record.target;
    }

    if (opened instanceof Element && usesNativeTheater()) {
      pendingPlaylist = null;
      closeOtherPanels(root, opened);

      // Some layouts already close chat when Description opens. Only
      // dismiss an existing chat that YouTube has actually left expanded.
      if (document.documentElement.classList.contains('ytzt-chat-open') && root.hasAttribute('live-chat-present-and-expanded')) {
        getHideChatAction()?.click();
      }
    }

    syncPlayerPanels(true);
    closeStartupChat();

    if (usesNativeTheater() && records.some((record) => record.attributeName === 'visibility')) scheduleNativeResize();
  });
  nativePanelsObserver.observe(root, { attributes: true, attributeFilter: ['visibility', 'collapsed', 'hidden', 'theater', 'playlist-panel-expanded', 'live-chat-present-and-expanded', 'show-playlist', 'playlist'], subtree: true });
}

function startupZen() {
  return settings.autoZen && isWatchPage() && settings.startupMode === 'zen';
}

function applyStartupPreference() {
  resetTheaterRequest();
  const automatic = settings.autoZen && isWatchPage();
  zenEnabled = startupZen();
  nativeTheaterRequested = automatic && settings.startupMode === 'theater';
  // A page in theater from Yūgen's cookie was entered from your own choice.
  const own = theaterCookie.own();

  if (zenEnabled && own) zenOrigin = own;
}

// Both start modes sit on YouTube's theater, so either can load in it.
function syncTheaterCookie() {
  theaterCookie.sync(settings.autoZen && settings.theaterOnLoad);
}

function usesNativeTheater() {
  return document.documentElement.classList.contains('ytzt-native-theater');
}

function isWatchPage() {
  return WATCH_URL_PATTERN.test(location.pathname);
}

/** @param {string} url */
function watchNavigationTarget(url) {
  const noHash = String(url).split('#')[0];
  const queryIndex = noHash.indexOf('?');
  const beforeQuery = queryIndex === -1 ? noHash : noHash.slice(0, queryIndex);
  const query = queryIndex === -1 ? '' : noHash.slice(queryIndex + 1);
  const path = beforeQuery.replace(/^https?:\/\/[^/]+/, '');

  if (path !== '/watch') {
    return path;
  }

  const videoPart = query.split('&').find((part) => part.startsWith('v='));

  return path + '?' + (videoPart ? videoPart.slice(2) : '');
}

function scheduleApply(delay = 120) {
  const timerKey = delay > 500 ? 'settle' : 'soon';
  window.clearTimeout(applyTimers.get(timerKey));

  const timer = window.setTimeout(() => {
    applyTimers.delete(timerKey);
    applyZen();
  }, delay);

  applyTimers.set(timerKey, timer);
}

function applyZen() {
  if (document.fullscreenElement) {
    return;
  }

  const watchPage = isWatchPage();
  const active = zenEnabled && watchPage;
  const wasActive = document.documentElement.classList.contains('ytzt-watch-page');

  if (active && document.documentElement.classList.contains('ytzt-watch-page') && isVideoContextMenuOpen()) {
    return;
  }

  const scrollY = active && hidesHeader() && settings.revealHeaderOnHover ? Math.max(0, window.scrollY) : 0;
  syncNativeControlsObserver(active || nativeTheaterRequested);
  const nativeTheater = active && Boolean(nativeControlsRoot || nativePanelsRoot?.querySelector('.ytp-fullscreen-metadata'));
  document.documentElement.classList.toggle('ytzt-native-theater', nativeTheater);
  document.documentElement.classList.toggle('ytzt-native-actions-ready', nativeTheater && nativeActionsReady());

  document.documentElement.classList.toggle('ytzt-watch-page', active);
  // Animations is the main switch. Each part can also be turned off on its own.
  document.documentElement.classList.toggle('ytzt-motion-off', active && !settings.animations);
  document.documentElement.classList.toggle('ytzt-header-motion-off', active && !(settings.animations && settings.animateTopBar));
  document.documentElement.classList.toggle('ytzt-returns-motion-off', active && !(settings.animations && settings.animateReturns));
  document.documentElement.classList.toggle('ytzt-hide-header', active && hidesHeader());
  document.documentElement.classList.toggle('ytzt-hide-recommendations', active && settings.hideRecommendations);

  syncPlayerPanels(active);
  syncReadingHeader(false, scrollY);

  if (active) watchReturns.update();
  else watchReturns.reset();

  if (wasActive !== active) {
    scheduleNativeResize();
  }

  // What opens in Yūgen mode stays there. Leaving it, YouTube would keep a
  // panel opened from the player (Comments, description, Ask) beside the
  // default or theater layout, so close it. Live chat keeps YouTube's own
  // place outside Yūgen mode.
  const host = wasActive && !active && watchPage ? document.querySelector(WATCH_HOST) : null;

  if (host) closeOtherPanels(host);

  syncLiveChatObserver(active && !nativeTheater && settings.hideLiveChat);

  if (!active) {
    window.cancelAnimationFrame(theaterFrame);
    theaterFrame = 0;
    chatClickCount = 0;
    chatLookupAttemptCount = 0;
    liveChatLookupRestartCount = 0;
    liveChatCloseResolved = false;
    liveChatOpenObserved = false;
    liveChatHideClickPending = false;
    detachLiveChatObserver();
    clearHeaderReveal();

    if (nativeTheaterRequested && watchPage) {
      theaterFrame = window.requestAnimationFrame(() => {
        theaterFrame = 0;
        forceNativeTheater();
      });
    }

    return;
  }

  window.cancelAnimationFrame(theaterFrame);
  theaterFrame = window.requestAnimationFrame(() => {
    theaterFrame = 0;

    if (!zenEnabled || !isWatchPage() || document.fullscreenElement) {
      return;
    }

    // Yūgen mode lays the player out without theater. YouTube's theater
    // re-layout blocks the main thread, so it waits for a mode change to end.
    modeMotion.settled(forceNativeTheater);

    if (nativeTheater) {
      closeStartupChat();
    } else if (settings.hideLiveChat) {
      hideLiveChatByClick();
      scheduleLiveChatLookup();
    }
  });
}

function handleFullscreenChange() {
  modeMotion.finish();
  pendingPlaylist = null;
  panelMotion.reset();
  const scrollY = Math.max(0, window.scrollY);
  cancelHeaderHover();
  document.documentElement.classList.remove('ytzt-reveal-header');
  headerMotion.reset();
  syncReadingHeader(false, scrollY);
  watchReturns.fullscreenChange();
  window.cancelAnimationFrame(nativeResizeFrame);
  window.clearTimeout(nativeResizeTimer);
  nativeResizeGeneration += 1;

  if (!document.fullscreenElement) {
    applyZen();
    scheduleNativeResize();
  }
}

function scheduleNativeResize() {
  // Panel changes move Info and Playlist even without a window resize.
  // Drop their old clearance before the next pointer sample.
  cancelHeaderHover();
  window.cancelAnimationFrame(nativeResizeFrame);
  window.clearTimeout(nativeResizeTimer);
  const generation = ++nativeResizeGeneration;

  const notify = () => {
    if (generation === nativeResizeGeneration && isWatchPage() && !document.fullscreenElement) {
      window.dispatchEvent(new Event('resize'));
    }
  };

  nativeResizeFrame = window.requestAnimationFrame(() => {
    nativeResizeFrame = 0;
    notify();
    nativeResizeTimer = window.setTimeout(() => {
      nativeResizeTimer = 0;
      notify();
    }, 700);
  });
}

function resetTheaterRequest() {
  window.cancelAnimationFrame(theaterFrame);
  window.clearTimeout(theaterRetryTimer);
  theaterFrame = 0;
  theaterRetryTimer = 0;
  theaterAttempts = 0;
  theaterClickAnswered = false;
  theaterWaits = 0;
}

function yieldToNativeTheater() {
  nativeTheaterRequested = false;
  resetTheaterRequest();

  if (zenEnabled) {
    zenEnabled = false;
    resetWatchSurfaceState();
    applyZen();
  }
}

/** @param {MouseEvent} event */
function handlePlayerClick(event) {
  if (document.fullscreenElement || !isWatchPage() || !(event.target instanceof Element)) return;

  const sizeButton = event.isTrusted ? event.target.closest('.ytp-size-button') : null;

  if (sizeButton) {
    // YouTube's own transition runs as the mode change (page-transitions.js).
    // Leaving Yūgen mode waits to happen inside it.
    if (!zenEnabled || !modeMotion.withYoutube(yieldToNativeTheater)) yieldToNativeTheater();

    return;
  }

  if (!zenEnabled) return;

  // A user opening chat wins even on a localized player. The live toggle
  // is a direct child of the action group, unlike Like and Dislike.
  const toggle = event.target.closest('.ytp-fullscreen-quick-actions toggle-button-view-model');

  if (event.target.closest('.ytp-fullscreen-quick-actions button[aria-label="Live chat"], ytd-live-chat-frame #show-hide-button') ||
    (event.isTrusted && toggle?.parentElement?.tagName === 'YT-PLAYER-QUICK-ACTION-BUTTONS' && nativePanelsRoot?.querySelector('ytd-live-chat-frame#chat'))) {
    finishStartupChat();
  }

  if (event.target.closest('.ytp-playlist-menu-button')) {
    const flexy = event.target.closest('ytd-watch-flexy');

    if (flexy) togglePlayerPlaylist(event, flexy);
  }
}

function forceNativeTheater() {
  if ((!zenEnabled && !nativeTheaterRequested) || !isWatchPage() || document.fullscreenElement) return;

  const watchFlexy = document.querySelector(WATCH_HOST);

  if (!watchFlexy) return;

  if (watchFlexy.hasAttribute('theater')) {
    nativeTheaterRequested = false;
    resetTheaterRequest();

    return;
  }

  if (theaterRetryTimer) return;

  if (theaterClickAnswered) {
    // A slow page can take seconds to apply it; give up after about nine.
    if (theaterWaits >= 20) return;
    theaterWaits += 1;
    theaterRetryTimer = window.setTimeout(() => {
      theaterRetryTimer = 0;
      forceNativeTheater();
    }, 450);

    return;
  }

  if (theaterAttempts >= 3) return;

  const button = watchFlexy.querySelector('.ytp-size-button');

  if (!(button instanceof HTMLElement) || !isVisible(button) || !isTheaterEnterControl(button)) return;

  // YouTube may render an enabled-looking button before its handler is bound.
  // Wait for the actual theater attribute and never toggle an exiting player.
  theaterAttempts += 1;
  theaterRetryTimer = window.setTimeout(() => {
    theaterRetryTimer = 0;
    forceNativeTheater();
  }, 450);

  if (zenEnabled && theaterAttempts === 1) zenOrigin = 'default';
  button.click();
}

/** @param {HTMLElement} button */
function isTheaterEnterControl(button) {
  if (button.hasAttribute('disabled') || button.getAttribute('aria-disabled') === 'true') return false;

  // YouTube localizes both labels. The watch host's theater attribute is
  // authoritative. On English builds the tooltip can precede that attribute.
  const label = button.getAttribute('data-title-no-tooltip') || button.getAttribute('aria-label') || button.title;

  return !label?.toLowerCase().includes('default view');
}

function toggleZenMode() {
  modeMotion.run(() => {
    const nextEnabled = !zenEnabled;
    resetTheaterRequest();
    nativeTheaterRequested = false;

    if (nextEnabled) {
      zenOrigin = document.querySelector(WATCH_HOST)?.hasAttribute('theater') ? 'theater' : 'default';
    } else {
      resetWatchSurfaceState();
    }

    zenEnabled = nextEnabled;
    applyZen();
    scheduleApply(600);
  });
}

// Leave Yūgen mode the way it was entered (zenOrigin). Back to the default
// view, YouTube's size button leaves theater and Yūgen mode leaves inside
// YouTube's own transition, so it is one change.
function leaveZenMode() {
  const button = document.querySelector(WATCH_HOST)?.querySelector('.ytp-size-button') ||
    document.querySelector('#movie_player .ytp-size-button');

  if (zenOrigin === 'theater' || !(button instanceof HTMLElement) || !isVisible(button) ||
    !document.querySelector(WATCH_HOST)?.hasAttribute('theater')) {
    toggleZenMode();

    return;
  }

  if (!modeMotion.withYoutube(yieldToNativeTheater)) yieldToNativeTheater();
  button.click();
}

/** @param {HTMLButtonElement} button */
function appendPanelControl(button) {
  const parent = document.body || document.documentElement;

  parent.prepend(button);
}

function hasNativeOverlay() {
  // YouTube caches menus without [hidden]. Only an open overlay owns Escape.
  const overlays = document.querySelectorAll('tp-yt-app-drawer#guide[opened], ytd-menu-popup-renderer, tp-yt-paper-dialog, tp-yt-iron-dropdown, [role="dialog"], [role="menu"], .ytp-settings-shown, .ytp-contextmenu');

  return Array.from(overlays).some(isVisible);
}

/** @param {KeyboardEvent} event */
function handlePanelEscape(event) {
  if (event.key !== 'Escape' || event.repeat || document.fullscreenElement || event.defaultPrevented ||
    !isWatchPage()) return;

  if (!zenEnabled) {
    leaveTheaterOnEscape(event);

    return;
  }

  const search = document.activeElement?.closest(HEADER_SEARCH);
  const headerOpen = document.documentElement.classList.contains('ytzt-reveal-header') || (hidesHeader() && search);

  if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
    (shortcutPathHasEditable(event) && !(headerOpen && search)) || hasNativeOverlay()) return;

  const guideVisible = Boolean(headerGuide);
  cancelHeaderHover();

  if (guideVisible && !headerOpen) {
    event.preventDefault();
    event.stopPropagation();

    return;
  }

  if (headerOpen) {
    if (search?.getAttribute('aria-expanded') === 'true') return;

    event.preventDefault();
    event.stopPropagation();
    const scrollY = Math.max(0, window.scrollY);
    const back = document.querySelector('ytd-masthead[show-input] #back-button button');

    if (back instanceof HTMLElement && isVisible(back)) back.click();
    setHeaderOpen(false, scrollY);
    const previous = searchOrigin;
    searchOrigin = null;

    if (watchReturns.away()) {
      // Keep the next arrow or Space on the page. The player is off screen.
      const rect = previous?.getBoundingClientRect();

      if (previous?.isConnected && rect && rect.bottom > HEADER_DEPTH && rect.top < window.innerHeight && isVisible(previous)) {
        previous.focus({ preventScroll: true });
      } else if (document.activeElement instanceof HTMLElement && document.activeElement.closest(HEADER_CONTROLS)) {
        document.activeElement.blur();
      }

      return;
    }

    const player = nativePanelsRoot?.querySelector('#movie_player');

    if (player instanceof HTMLElement) player.focus({ preventScroll: true });

    return;
  }

  if (watchReturns.away()) {
    event.preventDefault();
    event.stopPropagation();
    watchReturns.up();

    return;
  }

  pendingPlaylist = null;

  if (playlistDocked) {
    event.preventDefault();
    event.stopPropagation();
    panelMotion.escape();
    playlistDocked = false;
    syncPlayerPanels(true);
    const button = nativePanelsRoot?.querySelector('.ytp-playlist-menu-button');

    if (button instanceof HTMLElement) button.focus({ preventScroll: true });

    return;
  }

  if (usesNativeTheater() && nativePanelsRoot) {
    const panel = nativePanelsRoot.querySelector(EXPANDED_PANEL);
    const chat = document.documentElement.classList.contains('ytzt-chat-open');
    const close = chat ? getHideChatAction() : panel && getPanelCloseButton(panel);

    if (!close) {
      if (!chat && !panel) stepDownOnEscape(event);

      return;
    }

    const id = panel?.getAttribute('target-id');

    const trigger = chat || id === 'engagement-panel-comments-section'
      ? nativeControlsRoot?.querySelector('yt-player-quick-action-buttons > toggle-button-view-model button[aria-pressed="true"]')
      : id === 'engagement-panel-macro-markers-description-chapters' && nativePanelsRoot.querySelector('.ytp-chapter-title');

    const restore = trigger || nativePanelsRoot.querySelector('#movie_player');
    event.preventDefault();
    event.stopPropagation();
    panelMotion.escape(close);

    if (restore instanceof HTMLElement) restore.focus({ preventScroll: true });

    return;
  }

  if (!openPanel()) stepDownOnEscape(event);
}

// Esc steps down one level once nothing else wants it: Yūgen mode → theater
// → YouTube's default view. Each step is a mode change (animated when on).
function openPanel() {
  const host = document.querySelector(WATCH_HOST);

  return Boolean(host?.querySelector(EXPANDED_PANEL) || host?.hasAttribute('live-chat-present-and-expanded') ||
    document.documentElement.classList.contains('ytzt-chat-open'));
}

/** @param {KeyboardEvent} event */
function stepDownOnEscape(event) {
  event.preventDefault();
  event.stopPropagation();
  leaveZenMode();
}

// Theater → default goes through YouTube's size button, as a click would.
/** @param {KeyboardEvent} event */
function leaveTheaterOnEscape(event) {
  if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
    shortcutPathHasEditable(event) || hasNativeOverlay() || openPanel()) return;

  const host = document.querySelector(WATCH_HOST);
  const button = host?.querySelector('.ytp-size-button');

  if (!host?.hasAttribute('theater') || !(button instanceof HTMLElement) || !isVisible(button)) return;
  event.preventDefault();
  event.stopPropagation();
  yieldToNativeTheater();
  button.click();
}

/**
 * @param {Element|null} child
 * @param {Element|null} parent
 * @returns {boolean}
 */
function isDescendantOrSelf(child, parent) {
  let current = child;

  while (current) {
    if (current === parent) {
      return true;
    }

    current = current.parentElement;
  }

  return false;
}

function resetWatchSurfaceState() {
  headerMotion.reset();
  panelMotion.reset();
  searchOrigin = null;
  watchReturns.reset();
  pendingPlaylist = null;
  playlistDocked = false;
  resetStartupChat();
  liveChatOpenObserved = false;
  chatClickCount = 0;
  chatLookupAttemptCount = 0;
  liveChatLookupRestartCount = 0;
  liveChatCloseResolved = false;
  liveChatHideClickPending = false;
  resetTheaterRequest();
  clearHeaderReveal();
}

function stopHeaderTimers() {
  if (headerHover.idle) window.clearTimeout(headerHover.idle);

  if (headerHover.timer) window.clearTimeout(headerHover.timer);
  headerHover.idle = 0;
  headerHover.timer = 0;
}

function dismissHeaderGuide() {
  if (!headerGuide && !headerHover.timer && !headerHover.idle) return;
  stopHeaderTimers();
  headerGuide?.remove();
  headerGuide = null;
}

function cancelHeaderHover() {
  headerBounds = null;
  dismissHeaderGuide();
}

/** @param {EventTarget|null} target */
function onHeaderGuide(target) {
  return Boolean(headerGuide && target instanceof Element && target.closest('.ytzt-top-guide') === headerGuide);
}

function hasHeaderFocus() {
  const active = document.activeElement;

  return Boolean(active?.closest(HEADER_SEARCH) || (active?.matches(':focus-visible') && active.closest(HEADER_CONTROLS)));
}

// Only the top of the watch page is a hover target. Scrolling inside a
// docked panel leaves the page in place, and / still works from the thread.
function atWatchTop() {
  return window.scrollY === 0;
}

/** @param {number} scrollY */
function canLeaveHeader(scrollY) {
  if (!document.documentElement.classList.contains('ytzt-reveal-header') || hasHeaderFocus()) return false;

  // Hiding the bar also hides YouTube's navigation drawer. Other menus,
  // such as player settings, shouldn't pin it over the comments.
  return scrollY === 0 ? !hasNativeOverlay() : !document.querySelector('tp-yt-app-drawer#guide[opened]');
}

function leaveHeader() {
  const scrollY = Math.max(0, window.scrollY);
  const shouldClose = canLeaveHeader(scrollY);
  cancelHeaderHover();

  if (shouldClose) setHeaderOpen(false, scrollY);
}

/** @param {KeyboardEvent} event */
function revealForSearch(event) {
  if (event.key !== '/' || event.defaultPrevented || event.repeat || event.isComposing ||
    event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || !hidesHeader() ||
    !zenEnabled || !isWatchPage() || document.fullscreenElement || shortcutPathHasEditable(event) ||
    hasNativeOverlay()) return;

  // Reveal the real input before YouTube handles its own shortcut and focus.
  openHeaderSearch();
}

/** @param {number} [scrollY] */
function openHeaderSearch(scrollY) {
  const currentScrollY = scrollY ?? Math.max(0, window.scrollY);
  cancelHeaderHover();
  setHeaderOpen(true, currentScrollY);
  const compact = document.querySelector('ytd-masthead #search-button-narrow button');

  if (compact instanceof HTMLElement && isVisible(compact)) compact.click();
}

/** @param {boolean} open @param {number} scrollY */
function setHeaderOpen(open, scrollY) {
  document.documentElement.classList.toggle('ytzt-reveal-header', open);
  syncReadingHeader(false, scrollY);
}

// Only the window's scroll position controls the reading header. A
// scroll inside a docked playlist or comment thread leaves it alone.
/** @param {boolean} scrolling @param {number} scrollY */
function syncReadingHeader(scrolling, scrollY) {
  const classes = document.documentElement.classList;

  if (!classes.contains('ytzt-hide-header') || document.fullscreenElement || document.hidden) {
    headerMotion.reset();

    return;
  }

  headerMotion.update(settings.revealHeaderOnHover ? scrollY : 0, classes.contains('ytzt-reveal-header'), scrolling, settings.animations && settings.animateTopBar);
}

// The bar is window-wide. Its approach follows the player, which a docked
// panel narrows, and avoids the player's controls.
function headerArea() {
  const width = window.innerWidth;
  const player = nativePanelsRoot?.querySelector('#movie_player');
  const root = player || nativePanelsRoot;
  const title = root?.querySelector('.ytp-fullscreen-metadata')?.getBoundingClientRect();
  const bounds = player?.getBoundingClientRect();
  const titleEnd = title?.width && title.bottom > 0 && title.top < GUIDE_DEPTH ? title.right + 12 : 0;
  const framed = Boolean(bounds?.width && bounds.bottom > 0);
  const start = framed ? Math.max(0, bounds?.left ?? 0) : 0;
  const span = (framed ? Math.min(width, bounds?.right ?? width) : width) - start;
  const middle = start + span / 2;
  let limit = Math.min(framed ? start + span - 12 : width, start + span * 0.8);

  // A docked panel can move Info and Playlist into the middle of the window.
  for (const button of root?.querySelectorAll('.ytp-cards-button, .ytp-playlist-menu-button') ?? []) {
    const rect = button.getBoundingClientRect();

    if (rect.width && rect.left > 0 && rect.bottom > 0 && rect.top < GUIDE_DEPTH) {
      limit = Math.min(limit, rect.left - 12);
    }
  }

  const left = start + span * 0.3;
  const titleLimit = Math.max(left, titleEnd);
  const right = Math.min(limit, Math.max(start + span - span * 0.3, titleLimit + 160));
  // Most titles end at 64px. Keep the button centered below them, even if
  // the unobstructed part of the top row is off to the side.
  const guideLeft = title && title.bottom > GUIDE_TOP ? titleLimit : left;
  const radius = Math.min(70, (right - guideLeft) / 2);
  const center = Math.max(guideLeft + radius, Math.min(middle, right - radius));

  return { start, span, middle, left, right, limit, radius, center, titleLimit, titleTop: title?.top ?? 0 };
}

/** @param {ReturnType<typeof headerArea>} area @param {number} x @param {number} y @param {number} [slop] */
function inHeaderArea(area, x, y, slop = 0) {
  // Retain the original route over a long title if there is a gap above it.
  const aboveTitle = y < Math.min(8, area.titleTop) && Math.abs(x - area.middle) <= area.span / 8;
  const towardGuide = area.radius >= 24 && Math.abs(x - area.center) <= 96;
  const depth = towardGuide ? GUIDE_DEPTH : HEADER_DEPTH;

  const belowTitle = y >= GUIDE_TOP && towardGuide && x >= area.left;

  return y < depth + slop && x <= area.right && (x >= area.titleLimit || aboveTitle || belowTitle);
}

/** @param {number} y @param {number} [slop] */
function inHeaderStrip(y, slop = 0) {
  return y >= 0 && y < HEADER_STRIP + slop;
}

/** @param {ReturnType<typeof headerArea>} area */
function showHeaderGuide(area) {
  if (headerGuide || area.radius < 24) return;
  headerGuide = document.createElement('button');
  headerGuide.type = 'button';
  headerGuide.className = 'ytzt-top-guide';
  headerGuide.tabIndex = -1;
  const label = document.createElement('span');
  label.textContent = document.querySelector(HEADER_SEARCH)?.getAttribute('placeholder') || 'Search';
  const key = document.createElement('kbd');
  key.setAttribute('aria-hidden', 'true');
  key.textContent = '/';
  headerGuide.setAttribute('aria-label', label.textContent);
  headerGuide.classList.toggle('ytzt-guide-small', area.radius < 60);
  headerGuide.style.top = GUIDE_TOP + 'px';
  headerGuide.style.left = area.center + 'px';
  headerGuide.style.maxWidth = area.radius * 2 + 'px';
  headerGuide.append(label, key);
  headerGuide.addEventListener('click', (event) => {
    // Otherwise YouTube treats this same click as an outside dismissal of
    // the compact search field we just expanded.
    event.stopPropagation();

    if (event.currentTarget !== headerGuide) return;

    if (!atWatchTop() || document.fullscreenElement || hasNativeOverlay()) return cancelHeaderHover();
    openHeaderSearch(0);
    const input = document.querySelector(HEADER_SEARCH);

    if (input instanceof HTMLElement) input.focus({ preventScroll: true });
  });
  appendPanelControl(headerGuide);
}

function finishHeaderHover() {
  const { x, y } = headerHover;
  stopHeaderTimers();

  if (!zenEnabled || !hidesHeader() || !settings.revealHeaderOnHover || !isWatchPage() ||
    document.hidden || document.fullscreenElement || !atWatchTop()) return cancelHeaderHover();

  // Check the point underneath the hint without mutating guide styles first,
  // avoiding a forced layout flush before revealing the native header.
  const guide = headerGuide;
  const hit = document.elementsFromPoint(x, y).find((node) => !guide || !guide.contains(node)) || null;
  const area = headerArea();

  const allowed = inHeaderStrip(y, 4) || (!hit?.closest(HEADER_EXCLUSIONS) && inHeaderArea(area, x, y, 8));

  if (!hit || !allowed || hasNativeOverlay()) return cancelHeaderHover();

  if (guide && y >= HEADER_DEPTH && area.center === headerBounds?.center) {
    headerBounds = area;
  } else {
    cancelHeaderHover();
  }

  setHeaderOpen(true, 0);
}

/** @param {MouseEvent} event @param {Element|null} target */
function updateHeaderHover(event, target) {
  if (!hidesHeader()) return;

  const classes = document.documentElement.classList;
  const { clientX: x, clientY: y } = event;
  const onGuide = onHeaderGuide(target);

  if (classes.contains('ytzt-reveal-header')) {
    const onControls = Boolean(target?.closest(HEADER_CONTROLS));

    // While the bar is sliding in, the pointer can still hit the video.
    if (!onControls && y < HEADER_DEPTH && headerMotion.moving() && atWatchTop()) return;

    // A shifted guide can lead diagonally across the bottom of a long title.
    // Only apply the title exclusion when opening, not while reaching the bar.
    if (onGuide || (!onControls && headerGuide && headerBounds && y >= HEADER_DEPTH && y < GUIDE_DEPTH + 8 &&
      x >= headerBounds.start + headerBounds.span * 0.2 && x <= headerBounds.limit)) return;

    if (onControls) cancelHeaderHover();
    else leaveHeader();

    return;
  }

  if (event.buttons && onGuide) return;

  if (!settings.revealHeaderOnHover || event.buttons || y < 0 || y >= HEADER_APPROACH) {
    if (headerBounds || headerGuide || headerHover.timer || headerHover.idle) cancelHeaderHover();

    return;
  }

  // The strip runs the whole width. Below it the band is the middle of the
  // player, which never reaches the window's last fifth, so leave there
  // before measuring anything.
  const strip = inHeaderStrip(y, headerHover.timer ? 4 : 0);

  if (!atWatchTop() || (!strip && (x > window.innerWidth * 0.8 || (target?.closest(HEADER_EXCLUSIONS) && !onGuide)))) {
    cancelHeaderHover();

    return;
  }

  const fresh = !headerBounds;
  const area = headerBounds ??= headerArea();

  const inBand = x <= area.limit && Math.abs(x - area.middle) <= area.span * 0.3;

  if (!strip && !inBand) {
    dismissHeaderGuide();

    return;
  }

  if ((fresh || (!headerGuide && !headerHover.timer)) && hasNativeOverlay()) {
    cancelHeaderHover();

    return;
  }

  const near = strip || inHeaderArea(area, x, y, headerHover.timer ? 8 : 0);

  if (inBand) showHeaderGuide(area);

  if (headerGuide && headerGuide.classList.contains('ytzt-near-search') !== near) {
    headerGuide.classList.toggle('ytzt-near-search', near);
  }

  if (!near) {
    stopHeaderTimers();

    if (headerGuide) headerHover.idle = window.setTimeout(cancelHeaderHover, 1800);

    return;
  }

  // Accept a little drift, but restart the pause on a pass toward a corner.
  headerHover.x = x;
  headerHover.y = y;

  if (headerHover.timer && Math.abs(x - headerHover.startX) <= 24) return;

  stopHeaderTimers();
  headerHover.startX = x;
  headerHover.timer = window.setTimeout(finishHeaderHover, HEADER_DWELL_MS);
}

// A clicked playlist button keeps focus, and YouTube shows a button's tooltip
// whenever it is focused. Coming back to the window focuses it again, so hand
// focus to the player on the way out. Keyboard focus stays where it is.
function releasePlaylistButton() {
  const button = document.activeElement;

  if (!zenEnabled || !isWatchPage() || !button?.matches('.ytp-playlist-menu-button') || button.matches(':focus-visible')) return;
  const movie = button.closest('#movie_player');

  if (movie instanceof HTMLElement) movie.focus({ preventScroll: true });
}

/** @param {MouseEvent} event */
function handleHeaderPointer(event) {
  if (!zenEnabled || !isWatchPage() || document.fullscreenElement) return;

  updateHeaderHover(event, event.target instanceof Element ? event.target : null);
}

function clearHeaderReveal() {
  cancelHeaderHover();
  document.documentElement.classList.remove('ytzt-reveal-header');
}

/** @param {boolean} active */
function syncPlayerPanels(active) {
  const classes = document.documentElement.classList;

  // Before the list is measured: this rule hides it, and a list hidden by
  // Yūgen must not look like one that is missing.
  classes.toggle('ytzt-playlist-hidden', active && getPlaylistLocation() === 'hidden');
  const flexy = active ? document.querySelector(WATCH_HOST) : null;
  const playlist = flexy?.querySelector(PLAYLIST_PANEL);
  // Another extension can remove the list (Unhook's "Hide playlists"). Then
  // there is nothing to dock, so reserve no room for it.
  const shown = Boolean(playlist && window.getComputedStyle(playlist).display !== 'none');
  const present = Boolean(shown && playlist && (flexy?.hasAttribute('playlist') || playlist.querySelector('ytd-playlist-panel-video-renderer')));
  const inPlayer = present && getPlaylistLocation() === 'card';
  const expanded = flexy?.querySelector(EXPANDED_PANEL);
  const chat = flexy?.hasAttribute('live-chat-present-and-expanded');

  // Expanding a collapsed native list can take another task. Keep the
  // current panel until the list is ready. A close or switch in the
  // meantime wins, even if both changes arrive in one observer callback.
  if (pendingPlaylist) {
    if (!inPlayer || playlist !== pendingPlaylist.list || expanded !== pendingPlaylist.panel ||
      chat !== pendingPlaylist.chat || performance.now() >= pendingPlaylist.until) {
      pendingPlaylist = null;
    } else if (flexy && !playlist.hasAttribute('collapsed')) {
      dockPlaylist(flexy);

      return;
    }
  }

  const wasDocked = classes.contains('ytzt-playlist-open');
  const hadChat = classes.contains('ytzt-chat-open');

  if (!inPlayer || expanded || chat || playlist?.hasAttribute('collapsed')) playlistDocked = false;

  classes.toggle('ytzt-native-playlist', present && getPlaylistLocation() !== 'hidden');
  classes.toggle('ytzt-playlist-in-player', inPlayer);
  classes.toggle('ytzt-playlist-open', playlistDocked);

  // YouTube gives this button no on-state of its own. Mark it while its list is docked.
  const listButton = flexy?.querySelector('.ytp-playlist-menu-button');

  if (listButton) {
    if (inPlayer) listButton.setAttribute('aria-pressed', String(playlistDocked));
    else listButton.removeAttribute('aria-pressed');
  }

  if (!active || !settings.hideLiveChat || !chat) {
    if (chatStartupTimer) finishStartupChat();
  } else if (!chatHandled && !chatStartupTimer) {
    // Don't narrow the video for a chat about to close. Fail open if the
    // player does not supply a functioning hide action on this layout.
    chatStartupTimer = window.setTimeout(() => {
      closeStartupChat();
      finishStartupChat();

      if (!document.fullscreenElement) syncPlayerPanels(zenEnabled && isWatchPage());
    }, 900);
  }

  const chatOpen = Boolean(chat && !chatStartupTimer);
  classes.toggle('ytzt-chat-open', chatOpen);

  if (chatOpen && !hadChat && flexy && expanded) closeOtherPanels(flexy);

  const panel = chatOpen ? flexy?.querySelector('ytd-live-chat-frame#chat') :
    playlistDocked ? playlist : usesNativeTheater() ? expanded : null;

  panelMotion.sync(flexy, panel || null, settings.animations && settings.animatePanels);

  if (wasDocked !== playlistDocked || hadChat !== chatOpen) scheduleNativeResize();
}

/** @param {Element} panel */
function getPanelCloseButton(panel) {
  const id = panel.getAttribute('target-id');

  const close = panel.querySelector('ytd-engagement-panel-title-header-renderer #visibility-button button, ytd-engagement-panel-title-header-renderer button[aria-label="Close"]') ||
    (id === 'engagement-panel-structured-description' && panel.querySelector('yt-video-title-header-view-model .ytVideoTitleHeaderViewModelHeaderButton button')) ||
    // Ad details can remain expanded beneath Comments. Only the unpressed
    // header chevron collapses them. The adjacent button opens My Ad Center.
    (id === 'engagement-panel-ads' && panel.querySelector('#header panel-ad-header-image-lockup-view-model toggle-button-view-model button[aria-pressed="false"]'));

  return close instanceof HTMLElement ? close : null;
}

/** @param {Element} flexy @param {Element} [keep] */
function closeOtherPanels(flexy, keep) {
  for (const panel of Array.from(flexy.querySelectorAll(EXPANDED_PANEL))) {
    if (panel !== keep) getPanelCloseButton(panel)?.click();
  }
}

// The native page list can start expanded below the video. The first press
// should bring that same renderer alongside the player, not collapse it.
/** @param {MouseEvent} event @param {Element} flexy */
function togglePlayerPlaylist(event, flexy) {
  const panel = flexy.querySelector(PLAYLIST_PANEL);

  if (!panel || getPlaylistLocation() !== 'card') return;

  if (playlistDocked) {
    playlistDocked = false;
    syncPlayerPanels(true);

    return;
  }

  if (panel.hasAttribute('collapsed')) {
    pendingPlaylist = {
      list: panel,
      panel: flexy.querySelector(EXPANDED_PANEL),
      chat: flexy.hasAttribute('live-chat-present-and-expanded'),
      until: performance.now() + 1200
    };

    return;
  }

  event.preventDefault();
  event.stopImmediatePropagation();
  dockPlaylist(flexy);
}

/** @param {Element} flexy */
function dockPlaylist(flexy) {
  pendingPlaylist = null;
  closeOtherPanels(flexy);

  if (flexy.hasAttribute('live-chat-present-and-expanded')) getHideChatAction()?.click();

  playlistDocked = true;
  queueMicrotask(() => syncPlayerPanels(zenEnabled && isWatchPage()));
}

function getHideChatAction() {
  const toggle = nativeControlsRoot?.querySelector('button[aria-label="Hide chat"][aria-pressed="true"]');

  if (toggle instanceof HTMLElement && !toggle.hasAttribute('disabled') && toggle.getAttribute('aria-disabled') !== 'true') return toggle;

  // The actual chat header has an unambiguous close button in any locale.
  // The outer frame's hidden toggle can still say "Show chat" while open.
  const close = getLiveChatFrameDocument()?.querySelector('yt-live-chat-header-renderer #close-button button');

  return close && isClickableElement(close) && !close.hasAttribute('disabled') && close.getAttribute('aria-disabled') !== 'true' ? close : null;
}

function finishStartupChat() {
  chatHandled = true;
  window.clearTimeout(chatStartupTimer);
  chatStartupTimer = 0;
}

function resetStartupChat() {
  finishStartupChat();
  chatHandled = false;
}

function closeStartupChat() {
  if (!settings.hideLiveChat || chatHandled || !chatStartupTimer || !zenEnabled || document.fullscreenElement) return;

  const hide = getHideChatAction();

  if (hide) {
    chatHandled = true;
    hide.click();
  }
}

/** @param {boolean} shouldObserve */
function syncLiveChatObserver(shouldObserve) {
  if (!shouldObserve || !zenEnabled || !isWatchPage() || document.fullscreenElement) {
    detachLiveChatObserver();

    return;
  }

  const nextFrame = getLiveChatFrameHost();

  if (nextFrame !== liveChatFrame) {
    clearLiveChatLookupTimer();
    liveChatControlObserver?.disconnect();
    liveChatControlObserver = null;
    liveChatControlObserverRoot = null;
    liveChatFrame = nextFrame;
    liveChatLifecycleToken += 1;
    chatClickCount = 0;
    chatLookupAttemptCount = 0;
    liveChatLookupRestartCount = 0;
    liveChatCloseResolved = false;
    liveChatOpenObserved = false;
    liveChatHideClickPending = false;

    if (nextFrame) {
      scheduleLiveChatLookup(true);
    }
  }

  const nextRoot = nextFrame?.parentElement?.parentElement || nextFrame?.parentElement || getLiveChatObserverRoot();

  if (nextRoot && nextRoot !== liveChatObserverRoot) {
    liveChatObserver?.disconnect();
    liveChatObserverRoot = nextRoot;
    liveChatObserver = new MutationObserver(handleLiveChatMutations);
    liveChatObserver.observe(nextRoot, {
      childList: true,
      subtree: true
    });
  }

  if (nextFrame && nextFrame !== liveChatControlObserverRoot) {
    liveChatControlObserver?.disconnect();
    liveChatControlObserverRoot = nextFrame;
    liveChatControlObserver = new MutationObserver(handleLiveChatMutations);
    liveChatControlObserver.observe(nextFrame, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: LIVE_CHAT_ATTRIBUTE_FILTER
    });
  }

  const nextFrameIframe = getLiveChatFrameIframe();

  if (nextFrameIframe !== liveChatFrameIframe) {
    liveChatFrameIframe?.removeEventListener('load', handleLiveChatFrameLoad);
    liveChatFrameIframe = nextFrameIframe;
    liveChatFrameIframe?.addEventListener('load', handleLiveChatFrameLoad);
  }

  const nextFrameDocument = getLiveChatFrameDocument();

  if (nextFrameDocument !== liveChatFrameDocumentRoot) {
    liveChatFrameDocumentObserver?.disconnect();
    liveChatFrameDocumentRoot = nextFrameDocument;
    liveChatFrameDocumentObserver = null;
    resetLiveChatRetryLifecycle();

    if (nextFrameDocument) {
      liveChatFrameDocumentObserver = new MutationObserver(handleLiveChatMutations);
      liveChatFrameDocumentObserver.observe(nextFrameDocument, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: LIVE_CHAT_ATTRIBUTE_FILTER
      });
    }

    if (nextFrame) {
      scheduleLiveChatLookup(true);
    }
  }
}

function detachLiveChatObserver() {
  clearLiveChatLookupTimer();
  liveChatLifecycleToken += 1;
  liveChatObserver?.disconnect();
  liveChatControlObserver?.disconnect();
  liveChatFrameDocumentObserver?.disconnect();
  liveChatObserver = null;
  liveChatControlObserver = null;
  liveChatControlObserverRoot = null;
  liveChatObserverRoot = null;
  liveChatFrame = null;
  liveChatFrameIframe?.removeEventListener('load', handleLiveChatFrameLoad);
  liveChatFrameIframe = null;
  liveChatFrameDocumentObserver = null;
  liveChatFrameDocumentRoot = null;
}

function clearLiveChatLookupTimer() {
  window.clearTimeout(liveChatLookupTimer);
  liveChatLookupTimer = 0;
}

function getLiveChatFrameHost() {
  const host = document.querySelector(WATCH_HOST) || document;

  return host.querySelector('ytd-live-chat-frame#chat, ytd-live-chat-frame');
}

/** @returns {HTMLIFrameElement|null} */
function getLiveChatFrameIframe() {
  const chatFrame = getLiveChatFrameHost();
  const iframe = chatFrame ? deepQuerySelector(chatFrame, 'iframe') : null;

  return isIframeElement(iframe) ? iframe : null;
}

function handleLiveChatFrameLoad() {
  syncLiveChatObserver(true);
}

function getLiveChatObserverRoot() {
  return (
    document.querySelector('ytd-watch-flexy') ||
    document.querySelector('ytd-page-manager, #page-manager, #content') ||
    document.body
  );
}

/** @param {MutationRecord[]} records */
function handleLiveChatMutations(records) {
  if (!settings.hideLiveChat || !zenEnabled || !isWatchPage() || document.fullscreenElement || usesNativeTheater()) {
    return;
  }

  syncLiveChatObserver(true);
  let foundRelevantMutation = false;

  for (const record of records) {
    if (isExtensionOwnedNode(record.target)) {
      continue;
    }

    if (isLiveChatCollapseMutation(record)) {
      resolveCollapsedLiveChat();
      continue;
    }

    if (isLiveChatReopenMutation(record)) {
      resetLiveChatRetryLifecycle();
      foundRelevantMutation = true;
      continue;
    }

    if (isRelevantLiveChatMutation(record)) {
      foundRelevantMutation = true;
      break;
    }
  }

  if (foundRelevantMutation) {
    scheduleLiveChatLookup(true);
  }
}

/** @param {MutationRecord} record @returns {boolean} */
function isLiveChatCollapseMutation(record) {
  const target = isElementLike(record.target) ? record.target : record.target.parentElement;

  return Boolean(
    record.type === 'attributes' &&
    record.attributeName === 'collapsed' &&
    target &&
    target === liveChatFrame &&
    target.hasAttribute('collapsed')
  );
}

/** @param {MutationRecord} record @returns {boolean} */
function isLiveChatReopenMutation(record) {
  const target = isElementLike(record.target) ? record.target : record.target.parentElement;

  return Boolean(
    record.type === 'attributes' &&
    record.attributeName === 'collapsed' &&
    target &&
    target === liveChatFrame &&
    !target.hasAttribute('collapsed')
  );
}

/** @param {Node|null} node */
function isExtensionOwnedNode(node) {
  const element = isElementLike(node) ? node : node?.parentElement;

  return Boolean(element?.closest('.ytzt-top-guide'));
}

/** @param {MutationRecord} record */
function isRelevantLiveChatMutation(record) {
  const target = isElementLike(record.target) ? record.target : record.target.parentElement;
  const frame = liveChatFrame;

  const inFrameDocument = Boolean(
    target && liveChatFrameDocumentRoot && target.ownerDocument === liveChatFrameDocumentRoot
  );

  if (record.type === 'attributes') {
    return Boolean(
      target &&
      ((target === frame && record.attributeName === 'collapsed' && !target.hasAttribute('collapsed')) ||
        ((isDescendantOrSelf(target, frame) || inFrameDocument) && isChatControlArea(target)))
    );
  }

  if (record.type !== 'childList') {
    return false;
  }

  const addedNodes = Array.from(record.addedNodes);

  if (addedNodes.some(isLiveChatFrameNode)) {
    return true;
  }

  if (!target || (!isDescendantOrSelf(target, frame) && !inFrameDocument)) {
    return false;
  }

  if (isChatControlArea(target)) {
    return addedNodes.length > 0;
  }

  return addedNodes.some(nodeContainsLiveChatCloseControl);
}

/** @param {Node|unknown} node @returns {boolean} */
function isLiveChatFrameNode(node) {
  return isElementLike(node) && node.tagName.toLowerCase() === 'ytd-live-chat-frame';
}

/** @param {Element} element @returns {boolean} */
function isChatControlArea(element) {
  return Boolean(
    findChatControlContainer(element) ||
    (isChatControlLike(element) && (isSemanticChatCloseControl(element) || hasChatCloseLabel(element))) ||
    element === liveChatFrame
  );
}

/** @param {Element} element @returns {boolean} */
function hasChatCloseLabel(element) {
  const label = [element.getAttribute('aria-label'), element.getAttribute('title'), element.textContent]
    .filter(Boolean)
    .join(' ')
    .trim()
    .toLowerCase();

  return label.includes('hide chat') || label.includes('close chat');
}

/** @param {Element} element */
function hasChatOpenLabel(element) {
  const label = [element.getAttribute('aria-label'), element.getAttribute('title'), element.textContent]
    .filter(Boolean)
    .join(' ')
    .trim()
    .toLowerCase();

  return label.includes('show chat') || label.includes('open chat');
}

/** @param {unknown} value @returns {value is Element} */
function isElementLike(value) {
  if (!isObjectValue(value)) {
    return false;
  }

  return 'nodeType' in value && value.nodeType === 1 && 'getAttribute' in value && 'getBoundingClientRect' in value;
}

/** @param {Node|unknown} node */
function nodeContainsLiveChatCloseControl(node) {
  if (!isQueryableNode(node)) {
    return false;
  }

  if (isElementLike(node) && isSemanticChatCloseControl(node)) {
    return true;
  }

  return Array.from(node.querySelectorAll(CHAT_TEXT_SELECTORS.join(', '))).some(isSemanticChatCloseControl);
}

/**
 * @typedef {Node & {querySelectorAll: (selectors: string) => NodeListOf<Element>}} QueryableNode
 */

/** @param {unknown} value @returns {value is QueryableNode} */
function isQueryableNode(value) {
  return isObjectValue(value) && 'querySelectorAll' in value;
}

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function isObjectValue(value) {
  return Boolean(value && Object(value) === value);
}

function resetLiveChatRetryLifecycle() {
  clearLiveChatLookupTimer();
  liveChatLifecycleToken += 1;
  chatClickCount = 0;
  chatLookupAttemptCount = 0;
  liveChatLookupRestartCount = 0;
  liveChatCloseResolved = false;
  liveChatOpenObserved = false;
  liveChatHideClickPending = false;
}

function resolveCollapsedLiveChat() {
  clearLiveChatLookupTimer();
  liveChatLifecycleToken += 1;
  chatLookupAttemptCount = 0;
  liveChatCloseResolved = true;
  liveChatOpenObserved = true;
  liveChatHideClickPending = false;
}

function scheduleLiveChatLookup(resetAttempts = false) {
  if (!settings.hideLiveChat || !zenEnabled || !isWatchPage() || document.fullscreenElement || usesNativeTheater()) {
    return;
  }

  if (resetAttempts) {
    if (chatLookupAttemptCount >= MAX_LIVE_CHAT_LOOKUPS) {
      if (liveChatLookupRestartCount >= MAX_LIVE_CHAT_LOOKUP_RESTARTS) {
        return;
      }

      liveChatLookupRestartCount += 1;
      chatLookupAttemptCount = 0;
    }

    if (!getLiveChatFrameHost()?.hasAttribute('collapsed')) {
      liveChatCloseResolved = false;
    }
  }

  if (liveChatCloseResolved) {
    return;
  }

  if (liveChatLookupTimer || !hasLiveChatRetryBudget()) {
    return;
  }

  const lifecycleToken = liveChatLifecycleToken;
  liveChatLookupTimer = window.setTimeout(() => {
    liveChatLookupTimer = 0;

    if (lifecycleToken !== liveChatLifecycleToken || !settings.hideLiveChat || !zenEnabled || !isWatchPage() || document.fullscreenElement || usesNativeTheater()) {
      return;
    }

    if (getLiveChatFrameHost()?.hasAttribute('collapsed')) {
      resolveCollapsedLiveChat();

      return;
    }

    if (!liveChatHideClickPending) {
      hideLiveChatByClick();
    }

    if (getLiveChatFrameHost()?.hasAttribute('collapsed')) {
      resolveCollapsedLiveChat();

      return;
    }

    if (liveChatHideClickPending) {
      return;
    }

    if (liveChatOpenObserved && !liveChatCloseResolved && hasLiveChatRetryBudget()) {
      scheduleLiveChatLookup();
    }
  }, 250);
}

function hasLiveChatRetryBudget() {
  return chatClickCount < MAX_LIVE_CHAT_CLICKS && chatLookupAttemptCount < MAX_LIVE_CHAT_LOOKUPS;
}

function hideLiveChatByClick() {
  const chatFrame = getLiveChatFrameHost();

  if (!chatFrame) {
    chatLookupAttemptCount = 0;

    if (liveChatOpenObserved) {
      liveChatCloseResolved = true;
    }

    return;
  }

  const chatCollapsed = chatFrame.hasAttribute('collapsed');

  if (chatCollapsed) {
    liveChatHideClickPending = false;
    resolveCollapsedLiveChat();

    return;
  }

  liveChatOpenObserved = true;

  if (!hasLiveChatRetryBudget() || liveChatHideClickPending) {
    return;
  }

  chatLookupAttemptCount += 1;
  const chatFrameDocument = getLiveChatFrameDocument();

  const closeButton =
    findFirstValid(CHAT_CLOSE_SELECTORS, chatFrame, isUsableChatCloseControl) ||
    findFirstValid(CHAT_TEXT_SELECTORS, chatFrame, isUsableChatCloseControl) ||
    (chatFrameDocument &&
      (findFirstValid(CHAT_CLOSE_SELECTORS, chatFrameDocument, isUsableChatCloseControl) ||
        findFirstValid(CHAT_TEXT_SELECTORS, chatFrameDocument, isUsableChatCloseControl)));

  if (!isClickableElement(closeButton)) {
    return;
  }

  chatClickCount += 1;
  chatLookupAttemptCount = 0;
  liveChatHideClickPending = true;
  closeButton.click();
}

/** @param {Element|null} element @returns {element is Element & {click: () => void}} */
function isClickableElement(element) {
  return isElementLike(element) && 'click' in element && isCallable(element.click);
}

/** @param {Element} element @returns {boolean} */
function isUsableChatCloseControl(element) {
  return isSemanticChatCloseControl(element) && isClickableElement(element);
}

/** @param {unknown} value @returns {value is (...args: never[]) => unknown} */
function isCallable(value) {
  return Object.prototype.toString.call(value) === '[object Function]';
}

/** @param {Element|null} element */
function isSemanticChatCloseControl(element) {
  if (
    !isElementLike(element) ||
    !isVisible(element) ||
    !isChatControlLike(element) ||
    element.hasAttribute('disabled') ||
    element.getAttribute('aria-disabled') === 'true'
  ) {
    return false;
  }

  if (hasChatOpenLabel(element)) {
    return false;
  }

  if (findChatControlContainer(element)) {
    return true;
  }

  return hasChatCloseLabel(element);
}

/** @param {Element} element @returns {Element|null} */
function findChatControlContainer(element) {
  let current = element;

  while (current) {
    if (current.id === 'show-hide-button' || current.id === 'close-button') {
      return current;
    }

    const parent = current.parentElement;

    if (!parent) {
      break;
    }

    current = parent;
  }

  return null;
}

/** @param {Element} element @returns {boolean} */
function isChatControlLike(element) {
  const tagName = element.tagName.toLowerCase();
  const role = element.getAttribute('role')?.toLowerCase();

  return (
    tagName === 'button' ||
    role === 'button' ||
    tagName === 'tp-yt-paper-button' ||
    tagName === 'yt-button-shape' ||
    element.id === 'button' ||
    Boolean(findChatControlContainer(element))
  );
}

function getLiveChatFrameDocument() {
  const chatFrame = document.querySelector('ytd-live-chat-frame#chat, ytd-live-chat-frame');
  const iframe = chatFrame ? deepQuerySelector(chatFrame, 'iframe') : null;

  if (!isIframeElement(iframe)) {
    return null;
  }

  try {
    return iframe.contentDocument;
  } catch {
    return null;
  }
}

/** @param {unknown} value @returns {value is HTMLIFrameElement} */
function isIframeElement(value) {
  return isElementLike(value) && value.tagName.toLowerCase() === 'iframe';
}

/**
 * @param {string[]} selectors
 * @param {Document|Element|ShadowRoot} root
 * @param {(element: Element) => boolean} predicate
 * @returns {Element|null}
 */
function findFirstValid(selectors, root, predicate) {
  for (const selector of selectors) {
    const element = deepQuerySelectorAll(root, selector).find(predicate);

    if (element) {
      return element;
    }
  }

  return null;
}

/**
 * @param {Document|Element|ShadowRoot} root
 * @param {string} selector
 * @returns {Element|null}
 */
function deepQuerySelector(root, selector) {
  const direct = root.querySelector?.(selector);

  if (direct) {
    return direct;
  }

  const nodes = Array.from(root.querySelectorAll?.('*') || []);

  for (const node of nodes) {
    if (!node.shadowRoot) {
      continue;
    }

    const match = deepQuerySelector(node.shadowRoot, selector);

    if (match) {
      return match;
    }
  }

  return null;
}

/**
 * @param {Document|Element|ShadowRoot} root
 * @param {string} selector
 * @returns {Element[]}
 */
function deepQuerySelectorAll(root, selector) {
  const matches = Array.from(root.querySelectorAll?.(selector) || []);
  const descendants = Array.from(root.querySelectorAll?.('*') || []);

  for (const node of descendants) {
    if (!node.shadowRoot) {
      continue;
    }

    matches.push(...deepQuerySelectorAll(node.shadowRoot, selector));
  }

  return [...new Set(matches)];
}

/** @param {Element} element */
function isVisible(element) {
  const rect = element.getBoundingClientRect();
  const style = window.getComputedStyle(element);

  return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
}

function isVideoContextMenuOpen() {
  return [...document.querySelectorAll('.ytp-contextmenu')].some(isVisible);
}

function handleNavigation() {
  const previousTarget = watchNavigationTarget(currentUrl);
  const nextTarget = watchNavigationTarget(location.href);
  const targetChanged = previousTarget !== nextTarget;
  currentUrl = location.href;

  if (targetChanged) {
    modeMotion.finish();
    window.cancelAnimationFrame(nativeResizeFrame);
    window.clearTimeout(nativeResizeTimer);
    nativeResizeGeneration += 1;
    // A temporary queue has no list= on the watch URL. Its native links
    // still identify the destination, including next/previous navigation.
    const list = playlistDocked ? nativePanelsRoot?.querySelector(PLAYLIST_PANEL) : null;

    const keepList = list && Array.from(list.querySelectorAll('a[href]')).some((link) =>
      watchNavigationTarget(link.getAttribute('href') || '') === nextTarget);

    syncLiveChatObserver(false);
    resetWatchSurfaceState();
    applyStartupPreference();
    playlistDocked = Boolean(keepList && zenEnabled);
    applyZen();
    scheduleApply(900);

    return;
  }

  if (isWatchPage()) scheduleApply(0);
}

/** @param {KeyboardEvent} event */
function handleShortcut(event) {
  if (document.fullscreenElement) {
    shortcutKeyActive = false;

    return;
  }

  if (handledShortcutEvents.has(event)) {
    return;
  }

  const isTKey = event.code === 'KeyT' || event.key?.toLowerCase() === 't';

  if (!isTKey) {
    return;
  }

  if (event.type !== 'keydown' && !shortcutKeyActive) {
    return;
  }

  if (
    event.type === 'keydown' &&
    (event.defaultPrevented ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      !isWatchPage() ||
      shortcutPathHasEditable(event))
  ) {
    shortcutKeyActive = false;

    return;
  }

  // One key is Yūgen mode's (T by default); the other is theater mode's.
  if (event.type === 'keydown' && (event.shiftKey ? 'shift-t' : 't') !== settings.zenShortcut) {
    shortcutKeyActive = false;
    handleTheaterKey(event);

    return;
  }

  if (event.type === 'keydown') {
    const now = Date.now();

    if (shortcutKeyActive && now - lastShortcutAt > 350 && !event.repeat) {
      shortcutKeyActive = false;
    }

    if (shortcutKeyActive || event.repeat) {
      markShortcutHandled(event);

      return;
    }

    lastShortcutAt = now;
    shortcutKeyActive = true;
    markShortcutHandled(event);

    if (zenEnabled) leaveZenMode();
    else toggleZenMode();

    return;
  }

  if (!isWatchPage()) {
    shortcutKeyActive = false;

    return;
  }

  markShortcutHandled(event);

  if (event.type === 'keyup') {
    shortcutKeyActive = false;
  }
}

// The theater key. From Yūgen mode it steps back to theater, like Esc.
// Otherwise plain T stays YouTube's own shortcut and Shift+T presses its size
// button; YouTube's transition runs as the mode change either way.
/** @param {KeyboardEvent} event */
function handleTheaterKey(event) {
  if (event.repeat) {
    if (event.shiftKey) markShortcutHandled(event);

    return;
  }

  if (zenEnabled) {
    markShortcutHandled(event);
    toggleZenMode();

    return;
  }

  yieldToNativeTheater();

  if (!event.shiftKey) return;

  const button = document.querySelector(WATCH_HOST)?.querySelector('.ytp-size-button') ||
    document.querySelector('#movie_player .ytp-size-button');

  if (!(button instanceof HTMLElement) || !isVisible(button)) return;
  markShortcutHandled(event);
  button.click();
}

/** @param {KeyboardEvent} event */
function markShortcutHandled(event) {
  handledShortcutEvents.add(event);
  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();
}

/** @param {KeyboardEvent} event */
function shortcutPathHasEditable(event) {
  const path = event.composedPath?.() || [event.target];

  return path.some((node) => isEditableTarget(node));
}

/**
 * @param {EventTarget|null} target
 * @returns {boolean}
 */
function isEditableTarget(target) {
  const element = target instanceof Element ? target : null;

  if (!element) {
    return false;
  }

  return (
    (element instanceof HTMLElement && element.isContentEditable) ||
    Boolean(element.closest('input, textarea, select, [contenteditable="true"], [contenteditable="plaintext-only"]'))
  );
}
