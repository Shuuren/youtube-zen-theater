/**
 * @typedef {Object} PopupSettings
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
 * @property {boolean} shortcutEnabled
 */

// Each Extra is one more switch, off by default (src/extras-catalog.js).
/** @type {Record<string, boolean>} */
const EXTRA_DEFAULTS = Object.fromEntries((globalThis.YUGEN_EXTRAS?.items || []).map((item) => [item.key, false]));

/** @type {PopupSettings} */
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
  drawerImplementation: 'custom',
  shortcutEnabled: true,
  ...EXTRA_DEFAULTS
};

/** @typedef {HTMLInputElement|HTMLSelectElement} SettingControl */

/** @type {Record<string, SettingControl>} */
const controls = Object.fromEntries(
  Object.keys(DEFAULT_SETTINGS)
    .map((key) => [key, document.getElementById(key)])
    .filter((entry) => Boolean(entry[1]))
);

const statusElement = document.getElementById('status');

// Mode timing (test) radios are temporary and stay out of settings.
const choices = document.querySelectorAll('input[type="radio"][name]');

/** @type {Map<string, number>} */
const writeVersions = new Map();

/** @type {Set<string>} */
const failedKeys = new Set();

let pendingWrites = 0;

/** @type {PopupSettings} */
let currentSettings = { ...DEFAULT_SETTINGS };

void init();

async function init() {
  setControlsEnabled(false);

  let loadedSettings = normalizeSettings(DEFAULT_SETTINGS);
  let loadFailed = false;

  try {
    loadedSettings = normalizeSettings(await chrome.storage.sync.get(DEFAULT_SETTINGS));
  } catch (error) {
    loadFailed = true;
    console.error('[Yūgen] Could not load settings.', error);
  }

  currentSettings = loadedSettings;
  hydrateControls(loadedSettings);
  bindControlEvents();
  setControlsEnabled(true);
  updateConditionalControls();
  // Saved values appear in place. Switches only animate when you change them.
  const nextFrame = globalThis.requestAnimationFrame;

  if (nextFrame) nextFrame(() => nextFrame(() => document.body?.classList.remove('booting')));
  setStatus(loadFailed ? 'Could not load settings. Defaults shown.' : 'Settings loaded.', loadFailed);
}

/** @param {boolean} enabled */
function setControlsEnabled(enabled) {
  for (const control of Object.values(controls)) {
    control.disabled = !enabled;
  }

  for (const choice of choices) {
    if (choice instanceof HTMLInputElement) choice.disabled = !enabled;
  }
}

/**
 * @param {Partial<PopupSettings>} values
 * @returns {PopupSettings}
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
  next.shortcutEnabled = next.shortcutEnabled === true;

  /** @type {Record<string, boolean|string|null>} */
  const extras = next;

  for (const key of Object.keys(EXTRA_DEFAULTS)) extras[key] = extras[key] === true;

  next.playlistLocation ||= !next.revealPlaylistOnHover ? 'hidden' : next.drawerImplementation === 'native' ? 'page' : 'card';

  return next;
}

/** @param {PopupSettings} settings */
function hydrateControls(settings) {
  /** @type {Record<string, boolean|number|string>} */
  const settingValues = settings;

  for (const choice of choices) {
    if (choice instanceof HTMLInputElement) choice.checked = settingValues[choice.name] === choice.value;
  }

  for (const [key, control] of Object.entries(controls)) {
    const value = settingValues[key];

    if (control.type === 'checkbox') {
      control.checked = value === true;
    } else {
      control.value = String(value);
    }
  }
}

function bindControlEvents() {
  for (const choice of choices) {
    if (!(choice instanceof HTMLInputElement)) continue;
    choice.addEventListener('change', () => {
      if (!choice.checked) return;
      currentSettings = { ...currentSettings, [choice.name]: choice.value };
      updateConditionalControls();
      persistSetting(choice.name, choice.value);
    });
  }

  for (const [key, control] of Object.entries(controls)) {
    control.addEventListener('change', () => {
      currentSettings = { ...currentSettings, [key]: getControlValue(control) };
      updateConditionalControls();
      persistSetting(key, getControlValue(control));
    });
  }
}

/**
 * @param {string} key
 * @param {boolean|number|string} value
 */
function persistSetting(key, value) {
  const requestId = (writeVersions.get(key) || 0) + 1;
  writeVersions.set(key, requestId);
  failedKeys.delete(key);
  pendingWrites += 1;
  publishWriteStatus();

  const write = chrome.storage.sync.set({ [key]: value });

  void write.then(
    () => {
      pendingWrites -= 1;

      if (writeVersions.get(key) === requestId) {
        failedKeys.delete(key);
      }

      publishWriteStatus();
    },
    (error) => {
      pendingWrites -= 1;
      console.error(`[Yūgen] Could not save ${key}.`, error);

      if (writeVersions.get(key) === requestId) {
        failedKeys.add(key);
      }

      publishWriteStatus();
    }
  );
}

function publishWriteStatus() {
  if (pendingWrites > 0) {
    setStatus('Saving settings.');

    return;
  }

  if (failedKeys.size > 0) {
    setStatus('Could not save settings.', true);

    return;
  }

  setStatus('Settings saved.');
}

/**
 * @param {SettingControl} control
 * @returns {boolean|number|string}
 */
function getControlValue(control) {
  if (control.type === 'checkbox') {
    return control.checked;
  }

  return control.value;
}

/**
 * @param {string} message
 * @param {boolean} [isError=false]
 */
function setStatus(message, isError = false) {
  if (!statusElement) {
    return;
  }

  statusElement.textContent = message;
  statusElement.dataset.state = isError ? 'error' : 'ok';
}

// Advanced → Import, Reset and Undo replace several settings in one write.
window.getPopupSettings = () => ({ ...currentSettings });

/** @param {Record<string, boolean|string>} values */
window.replaceSettings = async (values) => {
  await chrome.storage.sync.set(values);
  currentSettings = normalizeSettings({ ...currentSettings, ...values });
  hydrateControls(currentSettings);
  updateConditionalControls();
};

/** @param {string} id @param {boolean} disabled */
function setGroupDisabled(id, disabled) {
  const group = document.getElementById(id);

  if (group instanceof HTMLFieldSetElement) group.disabled = disabled;
}

function updateConditionalControls() {
  // A locked group keeps its saved choice visible.
  setGroupDisabled('startup-mode', !currentSettings.autoZen);
  setGroupDisabled('time-return-place', !currentSettings.timeReturnEnabled);
  setGroupDisabled('motion-parts', !currentSettings.animations);
  controls.revealHeaderOnHover.disabled = !currentSettings.hideHeader;

  window.updateSettingsSummary?.(currentSettings);
  window.updateZenPreview?.(currentSettings);
  window.updateMotionPreview?.(currentSettings);
  window.updateExtrasPreview?.(currentSettings);
}
