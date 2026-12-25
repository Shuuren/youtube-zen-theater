// Settings file format for Advanced → Export and Import. Pure functions only.
(() => {
  const FORMAT = 'yugen/settings';

  const VERSION = 1;

  // Extras are listed once, in src/extras-catalog.js.
  const EXTRA_KEYS = (globalThis.YUGEN_EXTRAS?.items || []).map((item) => item.key);

  /** @type {Record<string, (boolean|string)[]>} */
  const CHOICES = {
    autoZen: [true, false],
    startupMode: ['zen', 'theater'],
    theaterOnLoad: [true, false],
    shortcutEnabled: [true, false],
    zenShortcut: ['t', 'shift-t'],
    hideHeader: [true, false],
    revealHeaderOnHover: [true, false],
    hideRecommendations: [true, false],
    hideLiveChat: [true, false],
    playlistLocation: ['card', 'page', 'hidden'],
    animations: [true, false],
    animatePanels: [true, false],
    animateTopBar: [true, false],
    animateReturns: [true, false],
    animateModes: [true, false],
    timeReturn: ['video', 'inline', 'both'],
    timeReturnEnabled: [true, false],
    videoReturnEnabled: [true, false],
    ...Object.fromEntries(EXTRA_KEYS.map((key) => [key, [true, false]]))
  };

  /** @type {Record<string, boolean|string>} */
  const DEFAULTS = {
    autoZen: true,
    startupMode: 'zen',
    theaterOnLoad: true,
    shortcutEnabled: true,
    zenShortcut: 't',
    hideHeader: true,
    revealHeaderOnHover: true,
    hideRecommendations: true,
    hideLiveChat: true,
    playlistLocation: 'card',
    animations: true,
    animatePanels: true,
    animateTopBar: true,
    animateReturns: true,
    animateModes: true,
    timeReturn: 'video',
    timeReturnEnabled: true,
    videoReturnEnabled: true,
    ...Object.fromEntries(EXTRA_KEYS.map((key) => [key, false]))
  };

  /** @param {string} key @param {boolean|number|string|null|undefined} value @returns {value is boolean|string} */
  function allowed(key, value) {
    return Object.hasOwn(CHOICES, key) && CHOICES[key].some((choice) => choice === value);
  }

  /** @param {Record<string, boolean|number|string|null>} current @returns {Record<string, boolean|string>} */
  function pick(current) {
    return Object.fromEntries(Object.keys(CHOICES).map((key) => [key, allowed(key, current[key]) ? current[key] : DEFAULTS[key]]));
  }

  /** @param {Record<string, boolean|number|string|null>} current */
  function exportSettings(current) {
    return JSON.stringify({ format: FORMAT, version: VERSION, settings: pick(current) }, null, 2);
  }

  /** @param {string} text @returns {Record<string, boolean|string>} */
  function importSettings(text) {
    /** @type {{format?: string, version?: number, settings?: Record<string, boolean|string>}|null} */
    const file = JSON.parse(text);
    const settings = file?.settings;

    if (file?.format !== FORMAT || file.version !== VERSION || Object.prototype.toString.call(settings) !== '[object Object]') {
      throw new Error('Choose a settings file exported by Yūgen.');
    }

    for (const [key, value] of Object.entries(settings)) {
      if (!allowed(key, value)) {
        throw new Error('This file contains unsupported settings.');
      }
    }

    return { ...DEFAULTS, ...settings };
  }

  /** @param {Record<string, boolean|number|string|null>} a @param {Record<string, boolean|number|string|null>} b */
  function settingDifferences(a, b) {
    const left = pick(a);
    const right = pick(b);

    return Object.keys(CHOICES).filter((key) => left[key] !== right[key]).length;
  }

  window.yugenTransfer = { exportSettings, importSettings, settingDifferences, defaults: () => ({ ...DEFAULTS }), pick };
})();
