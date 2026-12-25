// Closing chat can blank the iframe before YouTube collapses the sidebar.
// Let the real frame slide away before invoking the button.
// Never replay against a different watch page, frame, or newly opened panel.
/** @param {() => boolean} start @param {() => void} resizePlayer */
window.createChatExit = function createChatExit(start, resizePlayer) {
  /** @type {Element|null} */
  let panel = null;
  /** @type {HTMLIFrameElement|null} */
  let frame = null;
  /** @type {Document|null} */
  let chatDocument = null;
  /** @type {(Element & {click(): void})|null} */
  let deferredButton = null;
  let collapseTimer = 0;
  let animations = false;

  /** @param {Element & {click(): void}} button */
  function defer(button) {
    if (!panel) return false;

    if (deferredButton || collapseTimer) return true;

    if (!animations || !start()) return false;
    deferredButton = button;

    return true;
  }

  /** @param {MouseEvent} event */
  function intercept(event) {
    if (!panel || event.defaultPrevented || !event.detail || event.button || !event.cancelable) return;
    // The chat button belongs to a different window.
    const target = /** @type {Element} */ (event.target);

    const selector = event.currentTarget === document
      ? '.ytp-fullscreen-quick-actions yt-player-quick-action-buttons > toggle-button-view-model button[aria-pressed="true"]'
      : 'yt-live-chat-header-renderer #close-button button';

    const button = /** @type {HTMLElement|null} */ (target.closest?.(selector));

    if (!button) return;

    if (event.currentTarget === document && (!panel.closest('ytd-watch-flexy')?.contains(button) ||
      (!button.hasAttribute('data-ytzt-chat-toggle') && button.getAttribute('aria-label') !== 'Hide chat'))) return;

    if (!defer(button)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  function release() {
    if (!collapseTimer) return;
    window.clearTimeout(collapseTimer);
    collapseTimer = 0;
    panel?.removeAttribute('data-ytzt-leaving');
  }

  function commit() {
    const button = deferredButton;
    deferredButton = null;

    if (button?.isConnected && panel?.isConnected && !panel.hasAttribute('collapsed') &&
      panel.closest('ytd-watch-flexy[live-chat-present-and-expanded]:not([hidden])') &&
      (button.ownerDocument === document ? button.getAttribute('aria-pressed') === 'true' : button.ownerDocument === frame?.contentDocument)) {
      // The iframe's × can take another few frames to reach the watch page.
      // Hold the final layout until detach, or allow a retry if YouTube ignores it.
      panel.setAttribute('data-ytzt-leaving', 'pending');
      collapseTimer = window.setTimeout(() => {
        release();
        attach(panel, animations);
        resizePlayer();
      }, 2500);
      button.click();
    }
  }

  function loaded() {
    chatDocument?.removeEventListener('click', intercept, true);
    chatDocument = frame?.contentDocument || null;
    chatDocument?.addEventListener('click', intercept, true);
  }

  function detach() {
    if (!panel) return;
    release();
    document.removeEventListener('click', intercept, true);
    frame?.removeEventListener('load', loaded);
    chatDocument?.removeEventListener('click', intercept, true);
    panel = frame = chatDocument = deferredButton = null;
  }

  /** @param {Element|null} next @param {boolean} enabled */
  function attach(next, enabled) {
    animations = enabled;

    // The watch page owns the collapse. A settings change or an unloaded
    // iframe alone doesn't mean the player has its space back yet.
    if (collapseTimer && panel === next) return;
    const chat = enabled && next?.matches('ytd-live-chat-frame') ? next : null;

    if (panel === chat && (!chat || frame?.isConnected)) return;
    detach();

    if (!chat) return;
    panel = chat;
    frame = chat.querySelector('iframe');
    document.addEventListener('click', intercept, true);
    frame?.addEventListener('load', loaded);
    loaded();
  }

  return { attach, commit, defer, detach };
};
