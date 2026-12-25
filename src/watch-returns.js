// Loaded in the isolated content-script world, before content.js.

// Back to video introduces itself, then gets out of the way. The label shows
// once per video and folds to the arrow in place. Every introduction is the
// same; after the last one only the arrow appears (hovering it still shows
// the label). The count is user state in chrome.storage.local, not a
// setting: it is never exported, imported or reset with settings.
const RETURN_INTRO_HOLD = 1800;

const RETURN_INTRO_LIMIT = 4;

// Renamed from backToVideoIntros, which earlier builds spent on every reveal.
const RETURN_INTRO_KEY = 'backToVideoIntroCount';

let returnIntrosSeen = 0;

(() => {
  const local = globalThis.chrome?.storage?.local;

  if (!local) return;
  void local.remove?.('backToVideoIntros')?.catch?.(() => {});
  local.get(RETURN_INTRO_KEY).then((stored) => {
    returnIntrosSeen = Math.max(returnIntrosSeen, Number(stored?.[RETURN_INTRO_KEY]) || 0);
  }, () => {});
})();

window.createWatchReturns = function createWatchReturns(watch) {
  // The page position and the playback time are independent, per watch URL.
  const readingReturn = (() => {
    /** @type {HTMLButtonElement|null} */
    let pill = null;

    /** @type {ReturnType<typeof capture>|null} */
    let saved = null;
    let revealedAt = -1;
    let introTimer = 0;
    // Videos on this page that already showed the label.
    const introduced = new Set();

    function player() {
      return watch.root?.querySelector('#movie_player');
    }

    // Off in the popup: no pill, no Esc return and no ⋯ menu entry.
    function away() {
      if (!watch.active || !watch.videoReturn || document.fullscreenElement || document.pictureInPictureElement ||
        window.scrollY < 1) return false;

      const movie = player();

      if (!movie || movie.classList.contains('ytp-player-minimized')) return false;
      const rect = movie.getBoundingClientRect();

      return rect.height > 0 && rect.bottom <= 0;
    }

    function createPill() {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ytzt-back-video';
      button.setAttribute('aria-label', 'Back to video');
      button.setAttribute('aria-keyshortcuts', 'Escape');
      button.setAttribute('aria-describedby', 'ytzt-back-tip');
      const face = document.createElement('span');
      face.className = 'ytzt-return-face';
      const label = document.createElement('span');
      label.textContent = 'Back to video';
      face.append(label);
      const tip = document.createElement('span');
      tip.id = 'ytzt-back-tip';
      tip.setAttribute('role', 'tooltip');
      const key = document.createElement('kbd');
      key.textContent = 'Esc';
      tip.append(key, ' to return to video');
      button.append(face, tip);
      button.addEventListener('click', () => {
        if (away() && !watch.hasOverlay()) up();
      });
      button.addEventListener('animationend', () => button.classList.remove('ytzt-arrive'));
      // Join the page hidden: a visible, unfolded first frame would replay
      // the fold once update() settles the shape.
      button.hidden = true;
      document.body.prepend(button);

      return button;
    }

    function hide() {
      if (pill && !pill.hidden) {
        pill.hidden = true;
        pill.classList.remove('ytzt-arrive');
      }
    }

    function leave() {
      revealedAt = -1;
      window.clearTimeout(introTimer);
      introTimer = 0;
      hide();
    }

    function currentVideo() {
      return new URLSearchParams(location.search).get('v') || location.pathname;
    }

    // The next introduction for this video, or none: once per video, and
    // none after the last step. Leaving before the label folds does not
    // spend it, so an interrupted introduction plays again.
    function nextIntro() {
      if (introduced.has(currentVideo()) || returnIntrosSeen >= RETURN_INTRO_LIMIT) return false;

      return true;
    }

    /** @param {string} video */
    function introDone(video) {
      if (introduced.has(video)) return;
      introduced.add(video);
      returnIntrosSeen += 1;
      void globalThis.chrome?.storage?.local?.set({ [RETURN_INTRO_KEY]: returnIntrosSeen }).catch(() => {});
    }

    function update() {
      if (!away()) return leave();
      const focus = document.activeElement;

      if (watch.editable(focus) || focus?.closest(watch.headerControls) || watch.hasOverlay()) return hide();

      const first = revealedAt < 0;

      if (!pill?.isConnected) pill = createPill();

      // Settle the shape while still hidden, so a return never replays a fold.
      if (first) {
        revealedAt = window.scrollY;
        const intro = nextIntro();
        window.clearTimeout(introTimer);
        introTimer = 0;
        pill.classList.toggle('ytzt-compact', !intro);

        if (intro) {
          const shown = pill;
          const video = currentVideo();
          introTimer = window.setTimeout(() => {
            introTimer = 0;
            shown.classList.add('ytzt-compact');
            introDone(video);
          }, RETURN_INTRO_HOLD);
        }
      }

      if (pill.hidden) pill.hidden = false;

      if (!first) return;

      if (watch.animations && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) pill.classList.add('ytzt-arrive');
    }

    // It appears on the scroll that takes the video away, in one spot.
    function scroll() {
      if (!away()) return leave();

      if (!pill || pill.hidden) update();
    }

    function capture() {
      const column = watch.root?.querySelector('#below');
      const left = column?.getBoundingClientRect().left || 0;
      const selector = 'ytd-comment-view-model, ytd-comment-thread-renderer, ytd-comments-header-renderer, ytd-watch-metadata';

      // The first point can land in the gap between two comment threads.
      const row = document.elementFromPoint(left + 72, watch.headerHeight + 12)?.closest(selector) ||
        document.elementFromPoint(left + 72, watch.headerHeight + 40)?.closest(selector) || column;

      const link = row?.querySelector('#published-time-text a[href]')?.getAttribute('href');

      return { row, link, offset: row?.getBoundingClientRect().top || 0, y: window.scrollY };
    }

    /** @param {number} top */
    function move(top) {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top, behavior: reduced || !watch.animations ? 'instant' : 'smooth' });
    }

    /** @param {ReturnType<typeof capture>} [position] */
    function up(position = capture()) {
      saved = position;
      hide();
      const movie = player();

      if (movie instanceof HTMLElement) movie.focus({ preventScroll: true });
      move(0);
    }

    function restore() {
      if (!saved) return;
      const { row, offset, y, link } = saved;
      saved = null;

      const same = row?.isConnected && (!link || row.querySelector('#published-time-text a[href]')?.getAttribute('href') === link);
      const anchor = same ? row : link && watch.root?.querySelector('#below #published-time-text a[href="' + CSS.escape(link) + '"]')?.closest('ytd-comment-view-model');

      if (anchor instanceof HTMLElement) {
        const target = anchor.querySelector('#published-time-text a[href], #sort-menu button, #action-menu button');

        if (target instanceof HTMLElement) target.focus({ preventScroll: true });
      }

      move(anchor ? window.scrollY + anchor.getBoundingClientRect().top - offset : y);
    }

    function reset() {
      window.clearTimeout(introTimer);
      introTimer = 0;
      revealedAt = -1;
      saved = null;
      pill?.remove();
      pill = null;
    }

    return { away, update, scroll, up, capture, restore, reset, hasMark: () => Boolean(saved) };
  })();

  // Let YouTube seek. Only a confirmed change to this video's time earns Undo.
  const playbackReturn = (() => {
    /** @type {number|null} */
    let origin = null;

    /** @type {HTMLButtonElement|null} */
    let notice = null;

    /** @type {ReturnType<typeof inlineSource>|null} */
    let source = null;

    /** @type {HTMLButtonElement|null} */
    let inline = null;

    /** @type {MutationObserver|null} */
    let identity = null;

    /** @type {{video:HTMLVideoElement, time:number, source:ReturnType<typeof inlineSource>, line:ReturnType<typeof readingReturn.capture>|null}|null} */
    let pending = null;
    let timeout = 0;
    let expiry = 0;

    function media() {
      const movie = watch.root?.querySelector('#movie_player');

      if (!movie || movie.matches('.ad-showing, .ytp-player-minimized, .ytp-live')) return null;
      const video = movie.querySelector('video.html5-main-video');

      return video instanceof HTMLVideoElement && Number.isFinite(video.duration) ? video : null;
    }

    function label() {
      const time = Math.floor(origin || 0);
      const hours = Math.floor(time / 3600);
      const minutes = String(Math.floor(time / 60) % 60);
      const seconds = String(time % 60).padStart(2, '0');

      return 'Back to ' + (hours ? hours + ':' + minutes.padStart(2, '0') : minutes) + ':' + seconds;
    }

    function hideNotice() {
      window.clearTimeout(expiry);
      notice?.remove();
      notice = null;
    }

    function cancelPending() {
      window.clearTimeout(timeout);
      pending = null;
    }

    function reset() {
      cancelPending();
      hideNotice();
      clearInline();
      source = null;
      origin = null;
    }

    function undo() {
      const video = media();

      if (!video || origin === null || origin >= video.duration) return;
      video.currentTime = origin;
      reset();

      if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'instant' });
      const movie = video.closest('#movie_player');

      if (movie instanceof HTMLElement) movie.focus({ preventScroll: true });
    }

    function arm() {
      window.clearTimeout(expiry);

      if (notice && document.activeElement !== notice && !notice.matches(':hover')) {
        expiry = window.setTimeout(hideNotice, 6500);
      }
    }

    /** @param {HTMLVideoElement} video */
    function showNotice(video) {
      const movie = video.closest('#movie_player');

      if (!movie) return;

      if (!notice?.isConnected) {
        notice = document.createElement('button');
        notice.className = 'ytzt-playback-return';
        notice.type = 'button';
        notice.setAttribute('aria-live', 'polite');
        notice.addEventListener('pointerenter', () => window.clearTimeout(expiry));
        notice.addEventListener('pointerleave', arm);
        notice.addEventListener('focus', () => window.clearTimeout(expiry));
        notice.addEventListener('blur', () => queueMicrotask(arm));
        notice.addEventListener('click', (event) => {
          event.stopPropagation();
          undo();
        });
        // Leave YouTube's first video child and its native sibling order intact.
        movie.append(notice);
      }

      notice.textContent = label();
      arm();
    }

    // Timestamp hrefs repeat across comments. Keep the clicked row, and
    // check its permalink before reusing a recycled YouTube renderer.
    /** @param {Element} target */
    function inlineSource(target) {
      const comment = target.closest('ytd-comment-view-model, ytd-comment-renderer');
      const panel = target.closest('ytd-engagement-panel-section-list-renderer');
      const row = target.closest('ytd-macro-markers-list-item-renderer, ytd-transcript-segment-renderer, macro-markers-panel-item-view-model');
      const anchor = comment?.querySelector('#published-time-text a[href]');

      const slot = comment ? comment.querySelector('#action-buttons #toolbar, #toolbar') :
        (row && panel?.querySelector('#subheader chip-bar-view-model')) ||
        panel?.querySelector('ytd-video-description-header-renderer #channel-info') ||
        target.closest('#description')?.querySelector('#info-container');

      return { slot, comment, anchor, href: anchor?.getAttribute('href') };
    }

    function clearInline() {
      identity?.disconnect();
      identity = null;
      inline?.remove();
      inline = null;
    }

    function validSource() {
      if (!source?.slot?.isConnected) return false;
      const { comment, anchor, href } = source;

      return !comment || (comment.contains(source.slot) && (!anchor ||
        (comment.contains(anchor) && anchor.getAttribute('href') === href)));
    }

    function showInline() {
      if (!validSource()) return false;
      const { slot, comment } = source;
      const button = document.createElement('button');
      button.className = 'ytzt-inline-return';
      button.type = 'button';
      button.title = label();
      button.setAttribute('aria-label', label());
      const time = document.createElement('span');
      time.textContent = label().slice('Back to '.length);
      button.append(time);
      button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();

        if (button === inline && validSource() && !document.fullscreenElement) undo();
      });
      inline = button;
      slot.append(button);

      if (comment) {
        identity = new MutationObserver(() => {
          if (!validSource()) clearInline();
        });
        identity.observe(comment, { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] });
      }

      return true;
    }

    function present() {
      if (watch.timeReturn === 'off') return reset();
      clearInline();
      const video = media();

      if (origin === null || !video || document.fullscreenElement) return;
      const placed = watch.timeReturn !== 'video' && showInline();

      if (placed && watch.timeReturn === 'inline') hideNotice();
      else showNotice(video);
    }

    /** @param {Element} target */
    function cue(target) {
      if (target.closest('ytd-transcript-segment-renderer, macro-markers-panel-item-view-model')) return true;
      const link = target.closest('a[href]');

      if (!link) return false;
      const href = link.getAttribute('href') || '';

      if (!/^(?:https:\/\/(?:www\.)?youtube\.com)?\/watch\?/.test(href) || watch.target(href) !== watch.target(location.href)) return false;

      if (link.closest('ytd-macro-markers-list-item-renderer')) return true;

      return Boolean(link.closest('ytd-comment-view-model, ytd-comment-renderer, ytd-text-inline-expander, #description') &&
        /[?&](?:t|start|time_continue)=\d/.test(href));
    }

    /** @param {MouseEvent|KeyboardEvent} event */
    function follow(event) {
      if (!(event.target instanceof Element) || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
        event.shiftKey || !watch.active || document.fullscreenElement || !cue(event.target)) return;
      const video = media();

      if (!video || video.ended) return;
      cancelPending();
      const line = event.target.closest('#below') && readingReturn.away() ? readingReturn.capture() : null;
      pending = { video, time: video.currentTime, source: inlineSource(event.target), line };
      timeout = window.setTimeout(cancelPending, 1800);
    }

    /** @param {Event} event */
    function confirm(event) {
      if (!pending || pending.video !== event.target) return;
      const { video, time, line, source: next } = pending;
      cancelPending();

      if (document.fullscreenElement || video !== media() || Math.abs(video.currentTime - time) < 0.5) return;

      if (line) readingReturn.up(line);

      // Back to timestamp is off: keep Back to comments, skip the time.
      if (watch.timeReturn === 'off') return reset();

      if (origin !== null && Math.abs(video.currentTime - origin) < 0.5) return reset();
      origin ??= time;
      source = next;
      present();
    }

    function bind() {
      document.addEventListener('click', (event) => {
        if (!event.button) follow(event);
      }, true);
      document.addEventListener('keydown', (event) => {
        if (event.isComposing || event.repeat || watch.editable(document.activeElement)) return;

        if (event.key === 'Enter' || event.key === ' ') follow(event);
      }, true);
      document.addEventListener('seeking', confirm, true);
      document.addEventListener('pointerdown', (event) => {
        if ((pending || origin !== null) && event.target instanceof Element &&
          event.target.closest('#movie_player .ytp-progress-bar-container, #movie_player .ytp-progress-bar')) reset();
      }, true);
      document.addEventListener('ended', (event) => {
        if (origin !== null && event.target === media()) reset();
      }, true);
    }

    return { bind, hideNotice, present, reset, undo, label, available: () => origin !== null && Boolean(media()) };
  })();

  // YouTube reuses one popup renderer for many unrelated buttons. Only add
  // actions for the current opener and remove them before the next open.
  /** @type {''|'player'|'comment'} */
  let returnMenuSource = '';

  /** @type {HTMLButtonElement[]} */
  const returnItems = [];

  /** @type {HTMLElement|null} */
  let returnMenu = null;

  function clearReturnMenu() {
    returnMenuSource = '';
    returnMenu?.removeEventListener('keydown', stopMenuEscape);
    returnMenu = null;

    for (const button of returnItems) button.remove();
    returnItems.length = 0;
  }

  function resetWatchReturns() {
    clearReturnMenu();
    readingReturn.reset();
    playbackReturn.reset();
  }

  /** @param {MouseEvent} event */
  function rememberMenuSource(event) {
    returnMenuSource = '';

    if (!watch.active || document.fullscreenElement || !(event.target instanceof Element)) return;
    const button = event.target.closest('button');

    if (!button) return;

    if (button.closest('#below ytd-comment-view-model #action-menu') && readingReturn.away()) {
      returnMenuSource = 'comment';
    } else if (button.closest('#below ytd-watch-metadata #actions ytd-menu-renderer > #button-shape, #below ytd-watch-metadata #actions yt-icon-button.dropdown-trigger') &&
      (!watch.root?.querySelector('.ytp-fullscreen-quick-actions') || watch.root.querySelector('#movie_player.ytp-xsmall-width-mode'))) {
      // The compact desktop player has no quick actions. Its own More
      // button is in the video metadata instead.
      returnMenuSource = 'player';
    } else if (button.closest('.ytp-fullscreen-quick-actions') &&
      (button.getAttribute('aria-label') === 'More actions' || button.closest('yt-player-quick-action-buttons > button-view-model:last-child'))) {
      returnMenuSource = 'player';
    }
  }

  /** @param {Element} menu @param {string} title @param {'up'|'down'|'undo'} kind @param {() => void} action */
  function returnItem(menu, title, kind, action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ytzt-return-item ytzt-' + kind;
    button.setAttribute('role', 'menuitem');
    button.setAttribute('aria-label', title);
    button.textContent = title;

    if (kind === 'up') {
      const hint = document.createElement('kbd');
      hint.textContent = 'Esc';
      button.append(hint);
      button.setAttribute('aria-keyshortcuts', 'Escape');
    }

    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();

      if (!button.isConnected || !returnItems.includes(button)) return;

      // Let the popup finish restoring focus before moving the page.
      menu.dispatchEvent(new CustomEvent('yt-action', {
        bubbles: true, composed: true, detail: { actionName: 'yt-close-popup-action', args: [] }
      }));
      const page = watch.target(location.href);
      window.requestAnimationFrame(() => {
        if (watch.active && !document.fullscreenElement && watch.target(location.href) === page) action();
      });
    });
    returnItems.push(button);
  }

  /** @param {Event} event */
  function extendReturnMenu(event) {
    readingReturn.update();
    const menu = event.target;

    // YouTube sends a second notification on the trigger after the renderer.
    if (!(menu instanceof HTMLElement) || !menu.matches('ytd-menu-popup-renderer')) return;
    const source = returnMenuSource;
    clearReturnMenu();

    if (!source || document.fullscreenElement) return;
    const list = menu.querySelector('#items');

    if (!list) return;

    if (source === 'comment' && readingReturn.away()) {
      returnItem(menu, 'Back to video', 'up', readingReturn.up);
    } else if (source === 'player') {
      if (playbackReturn.available()) returnItem(menu, playbackReturn.label(), 'undo', playbackReturn.undo);

      if (readingReturn.hasMark()) returnItem(menu, 'Back to comments', 'down', readingReturn.restore);
    }

    if (!returnItems.length) return;
    // The listbox reconciles its children after the opening event when
    // switching from a different menu. Keep our rows outside that list.
    list.before(...returnItems);
    // Let the dropdown handle Esc without also exiting native theater.
    returnMenu = menu;
    menu.addEventListener('keydown', stopMenuEscape);
    // Polymer measures and clamps the dropdown before yt-popup-opened.
    menu.dispatchEvent(new CustomEvent('iron-resize', { bubbles: true }));
  }

  /** @param {KeyboardEvent} event */
  function stopMenuEscape(event) {
    if (event.key === 'Escape') event.stopPropagation();
  }

  /** @param {KeyboardEvent} event */
  function navigateReturnMenu(event) {
    if (!returnItems.length || !(event.target instanceof Element) || event.defaultPrevented) return;
    const menu = event.target.closest('ytd-menu-popup-renderer');

    if (!menu || !menu.contains(returnItems[0])) return;
    const key = event.key;

    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) return;
    const list = menu.querySelector('#items');

    if (!list) return;
    const rows = [...returnItems, ...Array.from(list.children)].filter((row) => row instanceof HTMLElement && watch.visible(row));
    const current = rows.findIndex((row) => row.contains(document.activeElement));
    const first = key === 'Home' || (key === 'ArrowDown' && current < 0);
    const last = key === 'End' || (key === 'ArrowUp' && current < 0);
    const next = (current + (key === 'ArrowUp' ? -1 : 1) + rows.length) % rows.length;
    const row = rows[first ? 0 : last ? rows.length - 1 : next];

    if (!(row instanceof HTMLElement)) return;
    event.preventDefault();
    event.stopPropagation();
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: 'nearest' });
  }

  function bindReturnMenus() {
    document.addEventListener('click', rememberMenuSource, true);
    document.addEventListener('keydown', navigateReturnMenu, true);
    document.addEventListener('yt-popup-opened', extendReturnMenu, true);
    document.addEventListener('yt-popup-closed', (event) => {
      if (event.target instanceof HTMLElement && event.target.matches('ytd-menu-popup-renderer')) clearReturnMenu();

      readingReturn.update();
    }, true);
  }

  function bind() {
    bindReturnMenus();
    playbackReturn.bind();
    window.addEventListener('resize', readingReturn.update);
    document.addEventListener('enterpictureinpicture', readingReturn.update, true);
    document.addEventListener('leavepictureinpicture', readingReturn.update, true);
    document.addEventListener('focusin', readingReturn.update);
    document.addEventListener('focusout', () => {
      if (watch.active) queueMicrotask(readingReturn.update);
    });
  }

  function fullscreenChange() {
    readingReturn.update();
    playbackReturn.hideNotice();
    clearReturnMenu();
  }

  return {
    bind, fullscreenChange, reset: resetWatchReturns,
    preferenceChanged() {
      playbackReturn.present();
      readingReturn.update();
    },
    update: readingReturn.update, scroll: readingReturn.scroll,
    away: readingReturn.away, up: readingReturn.up
  };
};
