// Move the picture and controls from their old positions into YouTube's
// final layout. All effects share the same clock and run without frame reads.
/** @param {Element} movie @param {number} width @param {number} height @param {number} dx @param {number} dy
 * @param {(node:Element|null, start:string)=>void} animate */
function movePlayer(movie, width, height, dx, dy, animate) {
  movie.setAttribute('data-ytzt-moving', '');
  const center = `translate(${dx / 2}px, ${dy / 2}px)`;

  /** @param {number} ratio */
  function contain(ratio) {
    const scale = Math.min(width + dx, (height + dy) * ratio) / Math.min(width, height * ratio);

    return `${center} scale(${scale})`;
  }

  const video = movie.querySelector('video.html5-main-video');

  if (video instanceof HTMLVideoElement && video.videoWidth && video.videoHeight) {
    animate(video, contain(video.videoWidth / video.videoHeight));
  }

  // Ambient mode lives alongside the player. Move its clipped edge with
  // the picture so the letterbox bars don't change width one frame early.
  const ambient = movie.closest('#player-full-bleed-container')?.querySelector('#cinematics');
  animate(ambient, `${center} scale(${(width + dx) / width}, ${(height + dy) / height})`);

  if (movie.classList.contains('unstarted-mode')) {
    animate(movie.querySelector('.ytp-cued-thumbnail-overlay-image'), contain(16 / 9));
    animate(movie.querySelector('.ytp-large-play-button'), center);
  }

  const bottom = movie.querySelector('.ytp-chrome-bottom');
  const right = `translate(${dx}px, ${dy}px)`;
  animate(movie.querySelector('.ytp-overlay-bottom-right'), right);

  if (dy) {
    animate(bottom, right);
    animate(movie.querySelector('.ytzt-playback-return'), right);
  } else {
    animate(movie.querySelector('.ytp-overlay-top-right'), right);
    animate(movie.querySelector('.ytp-right-controls'), right);
    // Stretch only the timeline. Button shapes and text stay the same size.
    const track = Math.max(1, width - 24);
    animate(bottom?.querySelector('.ytp-progress-bar-container'), `translateX(${dx / 2}px) scaleX(${(track + dx) / track})`);
  }
}

// If Escape interrupts a swap, keep the two visible pieces together for
// the exit. Read each computed style once before releasing the old effects.
/** @param {Element} node */
function panelSlice(node) {
  const { transform, opacity, clipPath } = getComputedStyle(node);

  return { node, transform, opacity, clipPath };
}

// Switching panels swaps what the rail shows instead of sliding a new panel
// over the old one. The old panel moves 12 px left and fades in 220 ms; the new
// one arrives from 12 px right over 300 ms, starting 60 ms later on top
// (z-index 2000 over 1999), so the rail is never empty. These numbers
// were picked live on YouTube.
const SWAP = { exit: 220, enter: 300, delay: 60, move: 12, curve: 'cubic-bezier(.4,0,.2,1)' };

/** @param {Element} back @param {Element} node @returns {Animation[]} */
function swapEffects(back, node) {
  const id = 'ytzt-panel';

  const leave = back.animate([
    { opacity: 1, transform: 'translateX(0px)' },
    { opacity: 0, transform: 'translateX(' + -SWAP.move + 'px)' }
  ], { id, duration: SWAP.exit, easing: SWAP.curve, fill: 'both' });

  const arrive = node.animate([
    { opacity: 0, transform: 'translateX(' + SWAP.move + 'px)' },
    { opacity: 1, transform: 'translateX(0px)' }
  ], { id, duration: SWAP.enter, easing: SWAP.curve, delay: SWAP.delay, fill: 'both' });

  // The arrival ends last, so it is the clock.
  return [arrive, leave];
}

// Comments fill in after YouTube opens the panel. Keep the old panel until
// the first comment exists (at most 700 ms), so no loading skeleton shows.
const SWAP_WAIT = 700;

/** @param {Element} node */
function panelReady(node) {
  return node.getAttribute('target-id') !== 'engagement-panel-comments-section' ||
    Boolean(node.querySelector('ytd-comment-thread-renderer, ytd-comment-view-model'));
}

/** @param {() => void} resizePlayer */
window.createPanelMotion = function createPanelMotion(resizePlayer) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  /** @type {Element|null} */
  let root = null;
  /** @type {Element|null} */
  let shown = null;
  /** @type {ReturnType<typeof slide>|null} */
  let running = null;
  /** @type {Element|null} */
  let escaping = null;
  let escapeUntil = 0;
  let pointerUntil = 0;
  const chat = window.createChatExit(closeChat, resizePlayer);

  function bind() {
    // Capture before the main-world handler consumes a title or Comments click.
    window.addEventListener('pointerdown', (event) => {
      escaping = null;
      pointerUntil = event.button === 0 ? performance.now() + 1200 : 0;
    }, true);
    window.addEventListener('keydown', () => {
      pointerUntil = 0;
    }, true);
    reduced.addEventListener?.('change', finish);
  }

  // Arm only the renderer whose close was accepted. Menus, Search and
  // editing have already had first refusal. Chat must keep its live iframe.
  /** @param {Element & {click(): void}} [button] */
  function escape(button) {
    if (button && shown?.matches('ytd-live-chat-frame') && chat.defer(button)) return;
    escaping = shown;
    escapeUntil = performance.now() + 1200;
    button?.click();
  }

  function finish() {
    escaping = null;

    if (!running) return;

    const { clock, effects, node, movie, previous } = running;
    running = null;
    clock.onfinish = null;
    clock.oncancel = null;

    for (const effect of effects) effect.cancel();
    node.removeAttribute('data-ytzt-leaving');
    previous?.removeAttribute('data-ytzt-leaving');
    movie.removeAttribute('data-ytzt-moving');
    chat.commit();
  }

  function reset() {
    chat.detach();
    finish();
    root = shown = null;
    pointerUntil = 0;
  }

  /** @returns {Array<ReturnType<typeof panelSlice>>|null} */
  function interruptedSwap() {
    if (!running?.previous?.isConnected || !running.node.isConnected || !running.to) return null;

    return [panelSlice(running.node), panelSlice(running.previous)];
  }

  /** @param {Element} movie @param {Element} node @param {boolean} stacked
   * @param {{from: number, opacity?: number}} start @param {number} to @param {Element|null} [previous]
   * @param {ReturnType<typeof interruptedSwap>} [slices] */
  function slide(movie, node, stacked, { from, opacity }, to, previous = null, slices = null) {
    if (!to) node.setAttribute('data-ytzt-leaving', '');

    // A dismissed live chat is already blank. Never expose that iframe.
    const back = slices ? slices.find((piece) => piece.node !== node)?.node :
      previous?.matches('ytd-live-chat-frame') ? null : previous;

    back?.setAttribute('data-ytzt-leaving', 'swap');

    const box = movie.getBoundingClientRect();
    const panel = node.getBoundingClientRect();
    const bounds = back?.getBoundingClientRect();
    const rail = stacked ? box.height / (to ? 1 : 2) : window.innerWidth - panel.left + (window.innerWidth - panel.right);

    if (!box.width || !box.height || box.bottom <= 0 || !panel.width || !panel.height || rail <= 0) {
      node.removeAttribute('data-ytzt-leaving');
      back?.removeAttribute('data-ytzt-leaving');

      return null;
    }

    const delta = rail * (to - from);
    const dx = stacked ? 0 : delta;
    const dy = stacked ? delta : 0;
    const travel = previous ? 1 : Math.abs(to - from);
    const swap = Boolean(back && !slices && from === 1 && to === 1);
    // Smooth slide only. Quick slide was retired on 2026-12-17.
    const duration = Math.max(65, travel * (to ? 290 : 270));
    const easing = 'cubic-bezier(.28,.08,.35,1)';
    /** @type {KeyframeAnimationOptions} */
    const timing = { id: 'ytzt-panel', duration, easing, fill: 'both' };
    /** @type {Animation[]} */
    const effects = [];

    /** @param {Element|null} target @param {string} start @param {string} [end] @param {number} [alpha] @param {number} [finalAlpha] */
    function animate(target, start, end = 'none', alpha = 1, finalAlpha = 1) {
      if (!target) return;
      /** @type {Keyframe[]} */
      const frames = [{ transform: start }, { transform: end }];

      if (alpha !== 1 || finalAlpha !== 1) {
        frames[0].opacity = alpha;
        frames[1].opacity = finalAlpha;
      }

      effects.push(target.animate(frames, timing));
    }

    const axis = stacked ? 'Y' : 'X';
    const distance = rail + 1;
    const hidden = previous ? distance : distance * (1 - from);
    const alpha = previous ? 1 : opacity ?? (!to ? from : 1);

    if (swap) {
      effects.push(...swapEffects(back, node));

      if (!panelReady(node)) {
        for (const effect of effects) effect.pause();
        whenReady(node, () => {
          for (const effect of effects) {
            if (effect.playState === 'paused') effect.play();
          }
        });
      }

      const clock = effects[0];
      clock.oncancel = clock.onfinish = () => {
        if (running?.clock === clock) finish();
      };

      return { clock, effects, movie, node, from, to, alpha: 1, previous: back };
    }

    if (slices) {
      const shift = stacked ? '0 ' + distance + 'px' : distance + 'px 0';

      for (const { node: piece, transform, opacity: initial, clipPath } of slices) {
        effects.push(piece.animate([
          { transform, clipPath, opacity: initial, translate: '0 0' },
          { transform, clipPath, opacity: 0, translate: shift }
        ], timing));
      }
    } else {
      animate(node, 'translate' + axis + '(' + hidden + 'px)', 'translate' + axis + '(' + distance * (1 - to) + 'px)',
        alpha, to);
    }

    // YouTube's cards can be translucent. Trim the outgoing list exactly
    // at the arriving edge, including the different native card margins.
    if (back && !slices) {
      const edge = stacked ? bounds.bottom - panel.top : bounds.right - panel.left;
      /** @param {number} cut */
      const clip = (cut) => stacked ? 'inset(0 0 ' + cut + 'px 0)' : 'inset(0 ' + cut + 'px 0 0)';
      const offset = 'translate' + axis + '(' + distance * (1 - from) + 'px)';
      effects.push(back.animate([
        { transform: offset, clipPath: clip(edge - distance * from), opacity: opacity ?? 1 },
        { transform: 'none', clipPath: clip(edge), opacity: 0 }
      ], timing));
    }

    if (delta) movePlayer(movie, box.width, box.height, dx, dy, animate);

    const clock = effects[0];
    clock.oncancel = clock.onfinish = () => {
      if (running?.clock === clock) finish();
    };

    return { clock, effects, movie, node, from, to, alpha, previous: back };
  }

  /** @param {Element} node @param {() => void} done */
  function whenReady(node, done) {
    const observer = new MutationObserver(() => {
      if (!panelReady(node)) return;
      stop();
      done();
    });

    const timer = window.setTimeout(() => {
      stop();
      done();
    }, SWAP_WAIT);

    function stop() {
      observer.disconnect();
      window.clearTimeout(timer);
    }

    observer.observe(node, { childList: true, subtree: true });
  }

  function position() {
    if (!running) return { from: shown ? 1 : 0 };
    const { clock, from, to, alpha } = running;
    const progress = clock.effect?.getComputedTiming().progress ?? 0;

    return { from: from + (to - from) * progress, opacity: alpha + (to - alpha) * progress };
  }

  function closeChat() {
    if (!root || !shown || document.fullscreenElement || document.hidden || reduced.matches) return false;
    const movie = root.querySelector('#movie_player:not(.ytp-player-minimized)');

    if (!movie?.animate) return false;
    const start = position();
    const slices = interruptedSwap();
    finish();
    running = slide(movie, shown, root.hasAttribute('is-single-column'), start, 0, null, slices);
    pointerUntil = 0;

    if (!running) return false;

    // Keep Escape on the watch page once the iframe starts leaving.
    if (movie instanceof HTMLElement && shown.contains(document.activeElement)) movie.focus({ preventScroll: true });

    // YouTube won't resize its timeline until it receives the deferred click.
    resizePlayer();

    return true;
  }

  /** @param {Element|null} host @param {Element|null} next @param {boolean} enabled */
  function sync(host, next, enabled) {

    if (host !== root) {
      reset();
      root = host;
      shown = next;
      chat.attach(next, enabled);

      return;
    }

    chat.attach(next, enabled);

    if (shown === next) return;
    const old = shown;
    const escaped = !next && old && old === escaping && performance.now() < escapeUntil;
    const previous = old || running?.node;

    const canMove = enabled && !reduced.matches && !document.hidden && !document.fullscreenElement &&
      (escaped || performance.now() < pointerUntil);

    shown = next;

    // A rapid second press can return to the renderer still underneath.
    // Reverse both effects in place, without starting another slide.
    if (canMove && running?.previous && running.from === 1 && old?.isConnected && next?.isConnected &&
      ((old === running.node && next === running.previous) || (old === running.previous && next === running.node))) {
      old.setAttribute('data-ytzt-leaving', 'swap');
      next.removeAttribute('data-ytzt-leaving');

      for (const effect of running.effects) effect.reverse();

      return;
    }

    const start = running ? position() : { from: old ? 1 : 0 };
    const node = next || old;
    const slices = !next && canMove ? interruptedSwap() : null;
    finish();

    if (!canMove || !host || !node?.isConnected || (!next && old?.matches('ytd-live-chat-frame'))) return;
    const movie = host.querySelector('#movie_player:not(.ytp-player-minimized)');

    if (!movie || !movie.animate) return;
    const replace = next && previous?.isConnected && previous !== next && start.from > 0;
    running = slide(movie, node, host.hasAttribute('is-single-column'), start, next ? 1 : 0, replace ? previous : null, slices);
  }

  return { bind, sync, escape, finish, reset };
};
