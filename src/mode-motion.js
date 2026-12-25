// Mode changes: YouTube's default view, theater and Yūgen mode. Each change
// runs inside a view transition. The player glides from its old box to its new
// one while the top bar and the rest of the page leave in order (zen.css,
// "Mode changes"). The live player is the only picture shown for the player,
// so the video never freezes on a snapshot.
//
// Yūgen mode's own changes start their transition here. Theater changes are
// YouTube's: its size button starts YouTube's own transition, which
// page-transitions.js hands over to run as a mode change (hosted below).

// A direct watch link can keep the player under body > #player, outside
// ytd-watch-flexy, so find it by id alone.
// How long a change waits for YouTube's transition before it applies alone.
const MODE_YOUTUBE_WAIT = 700;

// YouTube also starts transitions that are not theater changes, such as one
// after a watch page loads. Only one this soon after a theater request (its
// size button, clicked by anyone, or its T key) or during one of Yūgen's own
// changes runs as a mode change; any other runs as YouTube's own, untouched.
const MODE_REQUEST_WINDOW = 1500;

const MODE_PARTS = [
  ['#movie_player:not(.ytp-player-minimized)', 'player'],
  ['ytd-masthead', 'masthead']
];

/** @param {() => boolean} enabled @param {() => boolean} inYugen */
window.createModeMotion = function createModeMotion(enabled, inYugen) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const picture = window.createModePicture();

  /** @type {ViewTransition|null} */
  let running = null;

  // YouTube's own transition, running as a mode change (page-transitions.js).
  let hosted = false;

  /** @type {(() => void)|null} */
  let deferred = null;
  let deferTimer = 0;

  function runDeferred() {
    const change = deferred;
    deferred = null;
    window.clearTimeout(deferTimer);
    change?.();
  }

  /** @type {Element[]} */
  let marked = [];

  let requestedAt = -Infinity;

  /** @param {Event} event */
  function noteRequest(event) {
    const press = /** @type {KeyboardEvent} */ (event);
    const key = event.type === 'keydown' && press.code === 'KeyT' && !press.ctrlKey && !press.metaKey && !press.altKey;
    const size = event.type === 'click' && event.target instanceof Element && event.target.closest('.ytp-size-button');

    if (key || size) requestedAt = performance.now();
  }

  document.addEventListener('click', noteRequest, true);
  document.addEventListener('keydown', noteRequest, true);

  function unmark() {
    for (const node of marked) node.removeAttribute('data-ytzt-mode');
    marked = [];
  }

  // Name only the parts on screen. A top bar that Yūgen mode hides keeps
  // its box, and naming it would fade it in place instead of sliding it.
  function mark() {
    unmark();

    for (const [selector, part] of MODE_PARTS) {
      const node = document.querySelector(selector);

      if (!node || getComputedStyle(node).visibility === 'hidden') continue;
      node.setAttribute('data-ytzt-mode', part);
      marked.push(node);
    }
  }

  function available() {
    return Boolean(enabled() && !reduced.matches && !document.hidden && !document.fullscreenElement &&
      document.startViewTransition);
  }

  // A second change skips the running one first. Its update still runs, so
  // the page always ends in the latest state with no snapshot left behind.
  function finish() {
    runDeferred();
    running?.skipTransition();

    if (!hosted) return;
    hosted = false;
    clean();
    document.dispatchEvent(new CustomEvent('ytzt-mode-skip'));
  }

  function clean() {
    unmark();
    picture.clear();
    document.documentElement.classList.remove('ytzt-mode-moving');
  }

  /** @param {() => void|Promise<void>} change */
  function run(change) {
    finish();

    if (!available()) {
      void change();

      return;
    }

    mark();
    picture.before();

    const transition = document.startViewTransition(async () => {
      await change();

      // A skipped change still runs later. Only the current one names parts.
      if (running !== transition) return;

      // YouTube sizes the default view's player in its resize handler. Ask
      // now: no frame or ResizeObserver runs until the new snapshot is taken.
      window.dispatchEvent(new Event('resize'));
      mark();
      picture.after();
    });

    running = transition;
    document.documentElement.classList.add('ytzt-mode-moving');

    const settle = () => {
      if (running !== transition) return;
      running = null;
      clean();
    };

    transition.ready.then(() => {
      if (running === transition) picture.play();
    }, () => {});
    transition.finished.then(settle, settle);
  }

  // A new change takes over from the one still running, as a second key
  // press does. The page holds the running change's end state.
  function giveWay() {
    const replaced = running;
    running = null;
    hosted = false;
    replaced?.skipTransition();
    clean();
  }

  // YouTube asks before each of its transitions (page-transitions.js). Under
  // Yūgen mode, where theater is laid out of sight, its update applies in
  // place. Otherwise, animated, it runs as a mode change and replaces any
  // change still running; YouTube's own start skips a hosted one.
  document.addEventListener('ytzt-mode-request', (event) => {
    if (inYugen() && !deferred) {
      event.preventDefault();
      runDeferred();

      return;
    }

    if (!available() || (!deferred && !running && performance.now() - requestedAt > MODE_REQUEST_WINDOW)) {
      runDeferred();

      return;
    }

    event.preventDefault();
    giveWay();
    mark();
    picture.before();
    hosted = true;
    document.documentElement.classList.add('ytzt-mode-moving');
  });

  // YouTube's update ran; the new picture is taken next.
  document.addEventListener('ytzt-mode-after', () => {
    if (!hosted) return;
    runDeferred();
    window.dispatchEvent(new Event('resize'));
    mark();
    picture.after();
  });

  document.addEventListener('ytzt-mode-ready', () => {
    if (hosted) picture.play();
  });

  document.addEventListener('ytzt-mode-done', () => {
    if (!hosted) return;
    hosted = false;
    clean();
  });

  // A change that belongs inside YouTube's next transition, such as leaving
  // Yūgen mode from YouTube's size button. Without one soon, it applies alone.
  /** @param {() => void} change @returns {boolean} */
  function withYoutube(change) {
    if (!available()) return false;
    runDeferred();
    deferred = change;
    deferTimer = window.setTimeout(runDeferred, MODE_YOUTUBE_WAIT);

    return true;
  }

  // Run once the current mode change has finished, or now.
  /** @param {() => void} next */
  function settled(next) {
    if (running) running.finished.then(next, next);
    else next();
  }

  return { run, withYoutube, finish, available, settled };
};
