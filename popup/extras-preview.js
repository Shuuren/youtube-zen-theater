// One Extra's page shows what it changes, in three beats like the X
// extension's two-state preview: YouTube as it was, the affected part lights
// up, then the change happens. Opening a page with the Extra off plays the
// change and undoes it. Clicking the preview compares before and after.
// Nothing here is saved.
(() => {
  const stage = document.getElementById('extras-scene');
  const pictures = window.YT_EXTRAS_PREVIEW;

  if (!stage || !pictures) return;

  /** @type {Record<string, { scene: 'home'|'watch'|'player', y?: number, guide?: number, at?: number, time?: string }>} */
  const VIEWS = {
    hideHomeFeed: { scene: 'home' },
    homeToSubscriptions: { scene: 'home' },
    hideShorts: { scene: 'home', y: 200 },
    hideExplore: { scene: 'home', guide: 60 },
    hideMoreFromYouTube: { scene: 'home', guide: 150 },
    hideNotifications: { scene: 'home' },
    hideComments: { scene: 'watch', y: 560 },
    hideDescription: { scene: 'watch', y: 420 },
    hideMixes: { scene: 'watch' },
    hideMerch: { scene: 'watch', y: 430 },
    hideEndScreen: { scene: 'player', at: 98, time: '12:36 / 12:48' },
    hideInfoCards: { scene: 'player', at: 33, time: '4:12 / 12:48' },
    disableAutoplay: { scene: 'player', at: 100, time: '12:48 / 12:48' }
  };

  const WIDTH = { home: 960, watch: 1080, player: 960 };

  // Beats, from the X extension: hold the page, light the part, change it,
  // let the light fade; a demo then plays the way back.
  const HOLD = 320;
  const SPOT = 480;
  const LEAVE = 700;
  const FADE = 520;
  const AGAIN = 900;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  /** @type {Record<string, HTMLElement>} */
  const scenes = {};

  let key = '';

  let shown = false;

  let saved = false;

  /** @type {number[]} */
  let timers = [];

  /** @param {'home'|'watch'|'player'} name */
  function scene(name) {
    if (!scenes[name]) {
      stage.insertAdjacentHTML('beforeend', pictures[name]);
      scenes[name] = /** @type {HTMLElement} */ (stage.lastElementChild);
    }

    return scenes[name];
  }

  function fit() {
    const view = VIEWS[key];

    if (view && stage.clientWidth) stage.style.setProperty('--k', String(stage.clientWidth / WIDTH[view.scene]));
  }

  if (globalThis.ResizeObserver) new ResizeObserver(fit).observe(stage);

  function clear() {
    for (const id of timers) window.clearTimeout(id);
    timers = [];
  }

  /** @param {() => void} step @param {number} ms */
  function later(step, ms) {
    timers.push(window.setTimeout(step, ms));
  }

  function targets() {
    return Array.from(stage.querySelectorAll(`[data-x~="${key}"]`));
  }

  /** @param {boolean} on */
  function apply(on) {
    shown = on;

    for (const part of targets()) part.classList.toggle('applied', on);
  }

  /** @param {boolean} on */
  function light(on) {
    for (const part of targets()) part.classList.toggle('lit', on);
  }

  // Setting up the "before" picture is a cut; only the change itself moves.
  /** @param {boolean} on */
  function cut(on) {
    stage.classList.add('instant');
    apply(on);
    light(false);
    void stage.offsetWidth;
    stage.classList.remove('instant');
  }

  /** @param {boolean} to */
  function play(to) {
    clear();

    if (reduced.matches) {
      cut(to);

      return;
    }

    cut(!to);

    if (to) {
      later(() => light(true), HOLD);
      later(() => apply(true), HOLD + SPOT);
      later(() => light(false), HOLD + SPOT + LEAVE);
    } else {
      later(() => {
        apply(false);
        light(true);
      }, HOLD);
      later(() => light(false), HOLD + SPOT + FADE);
    }
  }

  /** @param {string|null} next */
  window.showExtrasPreview = (next) => {
    clear();
    const view = next ? VIEWS[next] : null;
    const layout = document.getElementById('preview-scene');
    stage.hidden = !view;

    if (layout && view) layout.hidden = true;

    if (!next || !view) {
      key = '';

      return;
    }

    for (const part of stage.querySelectorAll('.applied, .lit')) part.classList.remove('applied', 'lit');
    key = next;
    const picture = scene(view.scene);

    for (const [name, element] of Object.entries(scenes)) element.hidden = name !== view.scene;

    for (const part of picture.querySelectorAll('[data-for]')) {
      if (part instanceof HTMLElement) part.hidden = part.dataset.for !== key;
    }

    picture.style.setProperty('--y', `${view.y || 0}px`);
    picture.style.setProperty('--guide', `${view.guide || 0}px`);
    picture.style.setProperty('--at', `${view.at ?? 33}%`);
    const time = picture.querySelector('.x-time');

    if (time) time.textContent = view.time || '';
    stage.setAttribute('aria-label', `Preview of ${stage.closest('.detail')?.querySelector('h2')?.textContent || 'this Extra'}. Press to compare before and after.`);
    fit();
    saved = /** @type {Record<string, unknown>} */ (window.getPopupSettings?.() || {})[key] === true;

    // With the Extra on, end on it; with it off, show it and then undo it.
    if (reduced.matches) cut(saved);
    else if (saved) play(true);
    else {
      play(true);
      later(() => play(false), HOLD + SPOT + LEAVE + AGAIN);
    }
  };

  /** @param {import('./popup.js').PopupSettings} settings */
  window.updateExtrasPreview = (settings) => {
    if (!key) return;
    const next = /** @type {Record<string, unknown>} */ (settings)[key] === true;

    if (next === saved) return;
    saved = next;
    play(next);
  };

  function compare() {
    if (!key) return;
    clear();
    const to = !shown;
    apply(to);
    light(!to);

    if (!to) later(() => light(false), 550);
  }

  stage.addEventListener('click', compare);
  stage.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    compare();
  });
})();
