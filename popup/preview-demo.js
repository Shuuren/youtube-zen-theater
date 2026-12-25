// Animations page: the preview plays each part Zen animates, one after the
// other, and repeats. A part that is switched off plays instantly, so the
// difference between on and off is visible right there.
(() => {
  const scene = document.getElementById('preview-scene');

  // Zen's own numbers: Side + overlap for switching panels (panel-motion.js),
  // the Back to video entrance and fold (returns.css, mirrored in preview.css).
  const SWAP = { exit: 220, enter: 300, delay: 60, move: 12, curve: 'cubic-bezier(.4,0,.2,1)' };

  /** @type {import('./popup.js').PopupSettings|null} */
  let settings = null;
  let timer = 0;

  if (!scene) return;

  /** @param {string} text */
  function caption(text) {
    let label = scene.querySelector('.demo-caption');

    if (!label) {
      label = document.createElement('span');
      label.className = 'demo-caption';
      scene.append(label);
    }

    label.textContent = text;
  }

  /** @param {'animateModes'|'animatePanels'|'animateTopBar'|'animateReturns'} part */
  function moving(part) {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

    return Boolean(settings?.animations && settings[part] !== false && !reduced);
  }

  /** @param {boolean} animate @param {() => void} change @param {boolean} [mode=false] */
  function apply(animate, change, mode = false) {
    scene.classList.toggle('instant', !animate);
    scene.classList.toggle('mode-change', mode);
    change();
    void scene.offsetWidth;
  }

  /** @param {string} from @param {string} to */
  function swap(from, to) {
    const out = scene.querySelector(from);
    const into = scene.querySelector(to);

    if (!moving('animatePanels') || !out || !into) return;
    out.animate([{ opacity: 1, transform: 'translateX(0)', visibility: 'visible' }, { opacity: 0, transform: `translateX(-${SWAP.move}px)`, visibility: 'visible' }],
      { duration: SWAP.exit, easing: SWAP.curve });
    into.animate([{ opacity: 0, transform: `translateX(${SWAP.move}px)` }, { opacity: 1, transform: 'translateX(0)' }],
      { duration: SWAP.enter, delay: SWAP.delay, easing: SWAP.curve, fill: 'backwards' });
  }

  function pillParts() {
    const back = scene.querySelector('.yt-back');
    const arrow = back?.querySelector('svg');

    return back instanceof HTMLElement && arrow ? { back, arrow } : null;
  }

  // The pill folds the way returns.css draws it on YouTube: the face clips in
  // from both sides toward the arrow, the arrow slides to the centre and the
  // words fade ahead of the fold. Nothing changes layout, so nothing snaps.
  /** @param {boolean} show @param {boolean} compact */
  function pill(show, compact) {
    const parts = pillParts();

    if (!parts) return;
    const { back, arrow } = parts;
    const animate = moving('animateReturns');
    const arriving = show && back.style.opacity !== '1';
    const box = back.getBoundingClientRect();
    const mark = arrow.getBoundingClientRect();
    const scale = box.width / back.offsetWidth || 1;

    back.style.setProperty('--to-center', `${(box.left + box.width / 2 - (mark.left + mark.width / 2)) / scale}px`);
    back.style.opacity = show ? '1' : '0';
    back.style.transform = 'translate(-50%, 0)';
    back.classList.toggle('settle', !animate);
    back.classList.toggle('compact', compact);
    void back.offsetWidth;
    back.classList.remove('settle');

    if (animate && arriving) back.animate([{ opacity: 0, transform: 'translate(-50%, -10px)' }, { opacity: 1, transform: 'translate(-50%, 0)' }], { duration: 240, easing: 'cubic-bezier(.215,.61,.355,1)' });
  }

  /** @param {number} top */
  function scrollPage(top) {
    scene.querySelector('.yt-page')?.scrollTo({ top, behavior: moving('animateReturns') ? 'smooth' : 'instant' });
  }

  // A press on the arrow, so the return reads as the viewer's choice.
  function pillPress() {
    const back = pillParts()?.back;

    if (!moving('animateReturns')) return;
    back?.animate([{ transform: 'translate(-50%, 0) scale(1)' }, { transform: 'translate(-50%, 0) scale(.88)' }, { transform: 'translate(-50%, 0) scale(1)' }],
      { duration: 260, easing: 'cubic-bezier(.4,0,.2,1)' });
  }

  // Choosing the arrow: the page scrolls back to the video while the arrow
  // fades where it is; it unfolds again out of sight.
  function pillLeave() {
    const parts = pillParts();

    scrollPage(0);

    if (!parts) return;
    const { back } = parts;

    if (!moving('animateReturns') || back.style.opacity !== '1') {
      pill(false, false);

      return;
    }

    back.style.opacity = '0';
    back.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: 'ease-out' });
    window.setTimeout(() => {
      if (back.style.opacity !== '0') return;
      back.classList.add('settle');
      back.classList.remove('compact');
      void back.offsetWidth;
      back.classList.remove('settle');
    }, 240);
  }

  // Mode changes: theater brings the top bar back and the player settles
  // below it, on the calm 720 ms curve (src/mode-motion.css).
  /** @param {'theater'|'zen'} mode */
  function changeMode(mode) {
    apply(moving('animateModes'), () => {
      scene.dataset.mode = mode;
      scene.dataset.header = mode === 'theater' ? 'shown' : 'hidden';
    }, true);
  }

  /** @type {Array<[string, number, () => void, string]>} */
  const STEPS = [
    ['Mode changes: theater', 1300, () => changeMode('theater'), 'modes'],
    ['Mode changes: Yūgen mode', 1200, () => changeMode('zen'), 'modes'],
    ['Side panels: open', 1100, () => apply(moving('animatePanels'), () => { scene.dataset.chat = 'hidden'; scene.dataset.dock = 'none'; scene.dataset.open = 'playlist'; }), 'panels'],
    ['Side panels: switch', 1300, () => apply(false, () => { swap('.yt-dock-list', '.yt-dock-comments'); scene.dataset.open = 'none'; scene.dataset.dock = 'comments'; }), 'panels'],
    ['Side panels: close', 1100, () => apply(moving('animatePanels'), () => { scene.dataset.dock = 'none'; }), 'panels'],
    ['Top bar: show', 1100, () => apply(moving('animateTopBar'), () => { scene.dataset.header = 'shown'; }), 'topbar'],
    ['Top bar: hide', 1000, () => apply(moving('animateTopBar'), () => { scene.dataset.header = 'hidden'; }), 'topbar'],
    ['Back to video: read on', 650, () => scrollPage(420), 'returns'],
    ['Back to video: appears', 1100, () => pill(true, false), 'returns'],
    ['Back to video: folds', 1100, () => { scrollPage(560); pill(true, true); }, 'returns'],
    ['Back to video: press', 360, pillPress, 'returns'],
    ['Back to video', 1300, pillLeave, 'returns']
  ];

  /** @type {typeof STEPS} */
  const NO_RETURN = [['Back to video is off', 1300, () => scrollPage(420), 'returns']];

  // On the Animations page nothing plays on its own. Hovering a row plays that part once and holds
  // on the result; toggling a part's switch replays it, so on and off can be
  // compared (the X extension's per-row previews). The main row plays all.
  // Once a switch is used, hovering stops replaying: only switches play.
  let part = '';
  let switched = false;

  function atRest() {
    const page = scene.querySelector('.yt-page');

    return scene.dataset.mode !== 'theater' && scene.dataset.header === 'hidden' && scene.dataset.open === 'none' && scene.dataset.dock === 'none' &&
      pillParts()?.back.style.opacity !== '1' && !page?.scrollTop;
  }

  // Back to the starting frame. Between rows this eases out like the scene's
  // own transitions instead of cutting, and reports how long to wait.
  /** @param {boolean} [smooth=false] @returns {number} */
  function resetScene(smooth = false) {
    if (smooth && atRest()) return 0;
    const ease = smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches;

    apply(ease, () => {
      scene.dataset.mode = 'zen';
      scene.dataset.header = 'hidden';
      scene.dataset.open = 'none';
      scene.dataset.dock = 'none';
    });

    if (ease) {
      pillLeave();

      return 360;
    }

    pill(false, false);
    scene.querySelector('.yt-page')?.scrollTo({ top: 0, behavior: 'instant' });

    return 0;
  }

  /** @param {string} next @param {boolean} [again=false] */
  function play(next, again = false) {
    if (!scene.classList.contains('demoing') || (next === part && !again)) return;
    part = next;
    window.clearTimeout(timer);
    const settle = resetScene(true);
    const steps = next === 'returns' && settings?.videoReturnEnabled === false ? NO_RETURN : STEPS.filter((entry) => next === 'all' || entry[3] === next);
    let index = 0;

    const run = () => {
      const entry = steps[index];

      if (!entry) {
        caption(switched ? 'Toggle a switch to replay' : 'Hover or toggle to replay');
        part = '';

        return;
      }

      caption(entry[0]);
      entry[2]();
      index += 1;
      timer = window.setTimeout(run, entry[1]);
    };

    timer = window.setTimeout(run, settle + 80);
  }

  /** @param {import('./popup.js').PopupSettings} next @param {string} [first] The part to play right away. */
  window.startAnimationDemo = (next, first = '') => {
    window.clearTimeout(timer);
    settings = next;
    part = '';
    switched = false;
    scene.classList.add('demoing');
    window.renderPreviewScene({ ...next, hideHeader: true, playlistLocation: 'card', hideLiveChat: true, hideRecommendations: true }, null);
    resetScene();
    caption('Hover a row to preview');

    if (first) play(first);
  };

  /** @param {import('./popup.js').PopupSettings} next */
  window.updateAnimationDemo = (next) => {
    settings = next;
  };

  for (const row of document.querySelectorAll('[data-demo-part]')) {
    if (!(row instanceof HTMLElement)) continue;
    const name = row.dataset.demoPart || 'all';
    row.addEventListener('pointerenter', () => {
      if (!switched) play(name);
    });
    row.addEventListener('focusin', () => {
      if (!switched) play(name);
    });
    row.addEventListener('change', () => {
      switched = true;
      play(name, true);
    });
  }

  window.stopAnimationDemo = () => {
    window.clearTimeout(timer);
    scene.classList.remove('demoing', 'instant', 'mode-change');
    delete scene.dataset.mode;
    scene.querySelector('.demo-caption')?.remove();
    scene.dataset.dock = 'none';
    pill(false, false);
    scene.querySelector('.yt-page')?.scrollTo({ top: 0, behavior: 'instant' });
  };
})();
