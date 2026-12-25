const HEADER_RELEASE_MS = 250;

const HEADER_KEYFRAME_STEPS = 24;

// Quieter X's Smooth release. The travel is reversed here: scrolling down
// reveals YouTube's masthead. Measure visibility in CSS pixels, speed in px/ms.
/** @param {number} from @param {number} to @param {number} time @param {number} speed */
function headerRelease(from, to, time, speed) {
  if (from === to || time >= HEADER_RELEASE_MS) return to;

  // Invert the time axis of cubic-bezier(.42, 0, .58, 1). Faster scrolls
  // blend toward cubic ease-out so the bar carries its starting velocity.
  const t = time / HEADER_RELEASE_MS;
  let u = t;

  for (let i = 0; i < 3; i++) {
    const x = u * (1.26 + u * (-0.78 + 0.52 * u));
    u -= (x - t) / (1.26 - 1.56 * u + 1.56 * u * u);
  }

  const gentle = u * u * (3 - 2 * u);
  const weight = Math.max(0, Math.min(1, speed * HEADER_RELEASE_MS / (3 * (to - from))));

  return from + (to - from) * (gentle + weight * (1 - (1 - t) ** 3 - gentle));
}

// Each pair of effects uses the same 250 ms clock. Sample Smooth once per
// input, and let the browser interpolate transform and opacity between stops.
// Insert the 15% boundary so the controls only fade over the remaining 85%.
/** @param {number} from @param {number} to @param {number} speed @param {number} height */
function buildHeaderKeyframes(from, to, speed, height) {
  /** @type {Keyframe[]} */
  const bar = [];

  /** @type {Keyframe[]} */
  const controls = [];
  const edge = height * 0.15;

  /** @param {number} offset @param {number} value */
  function add(offset, value) {
    bar.push({
      offset,
      transform: `translateY(${Math.round((value - height) * 1000) / 1000}px)`,
      opacity: Math.min(1, value / edge)
    });
    controls.push({ offset, opacity: Math.max(0, (value - edge) / (height - edge)) });
  }

  let previous = from;
  add(0, from);

  for (let i = 1; i <= HEADER_KEYFRAME_STEPS; i++) {
    const offset = i / HEADER_KEYFRAME_STEPS;
    const value = headerRelease(from, to, offset * HEADER_RELEASE_MS, speed);

    if ((previous - edge) * (value - edge) < 0) {
      const fraction = (edge - previous) / (value - previous);
      add((i - 1 + fraction) / HEADER_KEYFRAME_STEPS, edge);
    }

    add(offset, value);
    previous = value;
  }

  return { bar, controls };
}

/** @param {Element} element @param {Keyframe[]} frames @param {Animation|null} existing */
function playHeaderEffect(element, frames, existing) {
  // Reuse the same two animations while tracking a trackpad gesture. Reset
  // their clocks only on new input. Free movement never needs a JS tick.
  if (existing && existing.playState === 'running' && existing.effect instanceof KeyframeEffect &&
    existing.effect.target === element) {
    existing.effect.setKeyframes(frames);
    existing.currentTime = 0;

    return existing;
  }

  existing?.cancel();

  return element.animate(frames, { duration: HEADER_RELEASE_MS, fill: 'both', id: 'ytzt-header' });
}

/** @param {number} height */
window.createHeaderMotion = function createHeaderMotion(height) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let drawn = 0;
  let destination = 0;
  let position = -1;
  let pinned = false;
  let handoff = false;
  let drift = 0;
  let lastScroll = 0;

  /** @type {{node: Element, bar: Animation, controls: Animation|null, from: number, to: number, speed: number, step: number}|null} */
  let active = null;

  function stop() {
    if (!active) return;
    active.bar.onfinish = null;
    active.bar.cancel();
    active.controls?.cancel();
    active = null;
    document.documentElement.classList.remove('ytzt-sliding-header');
  }

  function reset() {
    stop();
    position = -1;
    drawn = destination = lastScroll = 0;
    pinned = handoff = false;
    drift = 0;
    document.documentElement.classList.remove('ytzt-reading-header');
  }

  function syncFinished() {
    // A scroll event can run before the browser delivers the finish event.
    if (active?.bar.playState !== 'finished') return;
    drawn = active.to;
    stop();
  }

  /** @param {Element} node @param {number} speed @param {number} step @param {boolean} tracking */
  function startSlide(node, speed, step, tracking) {
    const previous = active;
    const frames = buildHeaderKeyframes(drawn, destination, speed, height);
    const container = node.querySelector('#container');

    if (!previous) document.documentElement.classList.add('ytzt-sliding-header');

    if (previous && !tracking) {
      previous.bar.onfinish = null;
      previous.bar.cancel();
      previous.controls?.cancel();
    }

    const reuse = tracking ? previous : null;
    const bar = playHeaderEffect(node, frames.bar, reuse?.bar ?? null);
    const controls = container ? playHeaderEffect(container, frames.controls, reuse?.controls ?? null) : null;

    if (!container) reuse?.controls?.cancel();
    active = { node, bar, controls, from: drawn, to: destination, speed, step };

    if (bar !== previous?.bar) {
      bar.onfinish = () => {
        if (active?.bar === bar) syncFinished();
      };
    }
  }

  /** @param {number} y @param {boolean} open @param {boolean} scrolling @param {boolean} animate */
  function update(y, open, scrolling, animate) {
    syncFinished();

    if (y === position && open === pinned) return;
    const first = position < 0;
    const now = performance.now();
    const elapsed = scrolling && lastScroll ? now - lastScroll : 0;
    const delta = y - position;
    const speed = elapsed > 0 && elapsed < 120 ? delta / Math.max(8, elapsed) : 0;
    const travel = Math.max(0, Math.min(height, y - height));
    const prior = Math.max(0, Math.min(height, position - height));
    const follow = scrolling && !open && !pinned;

    // Keep an already exposed bar open as the page takes over from hover.
    // Returning to the top or reaching the reading area ends this handoff.
    handoff = scrolling && !open && (pinned || handoff) && y > 0 && y < height * 2;
    position = y;
    pinned = open;
    lastScroll = scrolling ? now : 0;
    const projection = Math.sign(speed) * Math.min(height / 4, Math.abs(speed) * 60);
    const reading = handoff || travel + projection >= height / 2;
    let movement = travel - prior;

    // Ignore 3px of drift at rest. Once moving, reverse from the drawn
    // position instead of jumping back to the page's absolute offset.
    if (follow && !handoff && !active && travel > 0 && travel < height) {
      const direction = drawn === 0 ? 1 : -1;
      drift = Math.max(0, drift + movement * direction);

      if (drift <= 3) return;
      movement = direction * (drift - 3);
    }

    drift = 0;
    const target = open || reading ? height : 0;
    document.documentElement.classList.toggle('ytzt-reading-header', reading);

    if (first || !animate || reduced.matches) {
      stop();
      drawn = destination = target;

      return;
    }

    if (target === destination) {
      // Keep a running slide when the wheel travels beyond the reveal band.
      if (!follow || handoff || travel === target) return;

      // Only follow a partial pull from rest on consecutive input. A lone
      // wheel step on this side of halfway would flash an empty strip.
      if (!active && drawn === target && (!speed || movement * (travel - drawn) <= 0)) return;
    }

    destination = target;
    const bar = active?.node.isConnected ? active.node : document.querySelector('ytd-masthead');

    if (!bar) {
      stop();
      drawn = target;

      return;
    }

    // Track fine input directly. Limit the first frame of a wheel flick to
    // one frame of a 150 ms slide, then release from the visible position.
    const limit = height * Math.max(8, Math.min(24, elapsed || 1000 / 60)) / 150;
    const step = follow ? Math.max(-limit, Math.min(limit, movement)) : 0;
    // Consecutive deltas already include the distance traveled during this
    // frame. On a reversal, resume at the current animation time instead.
    const tracking = Boolean(active && step * active.step > 0 && elapsed > 0 && elapsed <= 32);

    if (active && !tracking) {
      drawn = headerRelease(active.from, active.to, Number(active.bar.currentTime ?? 0), active.speed);
    }

    drawn = Math.max(0, Math.min(height, drawn + step));

    if (drawn === target) stop();
    else startSlide(bar, follow ? speed || delta / 140 : 0, step, tracking);
  }

  function moving() {
    syncFinished();

    return Boolean(active);
  }

  return { update, reset, moving };
};
