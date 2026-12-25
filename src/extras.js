// Extras: optional clean-ups for all of YouTube, independent of Zen mode.
// The catalog (extras-catalog.js) lists each Extra, its popup label and the
// parts it hides. CSS-only Extras become one style element. Two need script:
// the Home redirect and turning autoplay off. Both run only while switched on.
(() => {
  const catalog = globalThis.YUGEN_EXTRAS;

  if (!catalog) return;

  /** @type {Record<string, boolean>} */
  const defaults = Object.fromEntries(catalog.items.map((item) => [item.key, false]));

  /** @type {Record<string, boolean>} */
  let extras = { ...defaults };

  const style = document.createElement('style');
  style.id = 'yugen-extras';

  /** @param {string} key */
  const on = (key) => extras[key] === true;

  function css() {
    const hidden = catalog.items.filter((item) => on(item.key)).flatMap((item) => item.hide || []);

    return hidden.length ? `${hidden.join(',\n')} {\n  display: none !important;\n}` : '';
  }

  function paint() {
    const text = css();

    if (style.textContent !== text) style.textContent = text;

    if (!style.isConnected) (document.head || document.documentElement).append(style);
  }

  // Home → Subscriptions. YouTube navigates in place, so check after each
  // navigation as well as on load.
  function redirectHome() {
    if (on('homeToSubscriptions') && location.pathname === '/') location.replace('/feed/subscriptions');
  }

  // Autoplay off: flip YouTube's own toggle once per video, so a viewer who
  // turns it back on for this video keeps their choice.
  let autoplayVideo = '';

  function turnOffAutoplay() {
    if (!on('disableAutoplay') || location.pathname !== '/watch') return;
    const video = new URLSearchParams(location.search).get('v') || '';
    const toggle = document.querySelector(catalog.autoplayToggle);

    if (!toggle || video === autoplayVideo) return;
    autoplayVideo = video;

    if (toggle.getAttribute('aria-checked') === 'true' && toggle instanceof HTMLElement) toggle.click();
  }

  function afterNavigation() {
    redirectHome();
    // The player draws its toggle a moment after navigation ends.
    window.setTimeout(turnOffAutoplay, 600);
  }

  /** @param {Record<string, unknown>} values */
  function receive(values) {
    /** @type {Record<string, boolean>} */
    const next = { ...defaults };

    for (const key of Object.keys(defaults)) {
      if (values[key] === true || values[key] === false) next[key] = values[key] === true;
    }

    extras = next;
    paint();
    redirectHome();
    turnOffAutoplay();
  }

  paint();
  redirectHome();
  document.addEventListener('yt-navigate-finish', afterNavigation);

  globalThis.chrome?.storage?.sync?.get(defaults).then(receive, (error) => {
    console.error('[Yūgen] Could not load Extras; none applied.', error);
  });

  globalThis.chrome?.storage?.onChanged?.addListener((changes, area) => {
    if (area !== 'sync' || !Object.keys(changes).some((key) => key in defaults)) return;

    /** @type {Record<string, unknown>} */
    const values = { ...extras };

    for (const [key, change] of Object.entries(changes)) if (key in defaults) values[key] = change.newValue;
    receive(values);
  });

  // Diagnostics: which Extras are on and whether their parts were found.
  globalThis.yugenExtrasReport = () => catalog.items.filter((item) => on(item.key)).map((item) => ({
    label: item.title,
    found: item.probe ? document.querySelectorAll(item.probe).length > 0 : true,
    required: false
  }));
})();
