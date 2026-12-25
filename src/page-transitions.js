// Runs in the page's world (manifest "world": "MAIN"). YouTube starts its own
// view transition whenever theater mode changes. A new transition cancels the
// running one, so YouTube's cut Yūgen's mode changes off mid-flight, and
// wrapping YouTube's size button froze the page until YouTube caught up.
// Instead, each YouTube transition asks the isolated script first
// (mode-motion.js, "ytzt-mode-request"):
//  - not answered: YouTube's own transition runs, as without Yūgen;
//  - answered with html.ytzt-mode-moving set: it runs as Yūgen's mode change,
//    taking over from any change still running;
//  - answered without it: YouTube's update applies in place, no transition.
// Only the newest hosted transition reports back, so a replaced one can never
// clear the names of the change that replaced it.
(() => {
  const start = Document.prototype.startViewTransition;

  if (!start) return;

  /** @type {ViewTransition|null} */
  let hosted = null;

  /** @param {string} type */
  function signal(type) {
    document.dispatchEvent(new CustomEvent(type));
  }

  document.addEventListener('ytzt-mode-skip', () => {
    const skipped = hosted;
    hosted = null;
    skipped?.skipTransition();
  });

  // A transition the browser skipped: the update still runs, nothing animates.
  /** @param {ViewTransitionUpdateCallback|undefined} update @returns {ViewTransition} */
  function inPlace(update) {
    const done = Promise.resolve().then(async () => {
      await update?.();
    });

    const ready = done.then(() => Promise.reject(new DOMException('Applied in place by Yūgen', 'AbortError')));
    ready.catch(() => {});

    return /** @type {ViewTransition} */ (/** @type {unknown} */ ({
      updateCallbackDone: done,
      ready,
      finished: done.catch(() => {}),
      skipTransition() {},
      types: new Set()
    }));
  }

  /**
   * @this {Document}
   * @param {ViewTransitionUpdateCallback|StartViewTransitionOptions} [arg]
   * @returns {ViewTransition}
   */
  function startViewTransition(arg) {
    const update = arg instanceof Function ? arg : arg?.update || undefined;

    if (this !== document || document.dispatchEvent(new CustomEvent('ytzt-mode-request', { cancelable: true }))) {
      return start.call(this, arg);
    }

    if (!document.documentElement.classList.contains('ytzt-mode-moving')) return inPlace(update);

    /** @type {ViewTransition|null} */
    let transition = null;
    const current = () => transition !== null && hosted === transition;

    /** @returns {Promise<void>} */
    const wrapped = async () => {
      await update?.();

      if (current()) signal('ytzt-mode-after');
    };

    // Starting a transition skips the one still running.
    const started = start.call(this, arg && !(arg instanceof Function) ? { ...arg, update: wrapped } : wrapped);
    transition = started;
    hosted = started;
    started.ready.then(() => {
      if (current()) signal('ytzt-mode-ready');
    }, () => {});
    started.finished.finally(() => {
      if (!current()) return;
      hosted = null;
      signal('ytzt-mode-done');
    }).catch(() => {});

    return started;
  }

  Document.prototype.startViewTransition = startViewTransition;
})();
