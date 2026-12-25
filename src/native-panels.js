(() => {
/**
 * @typedef {{panelIdentifier: string}} PanelEndpoint
 * @typedef {{signalServiceEndpoint: {signal: string, actions: Array<{showEngagementPanelEndpoint?: PanelEndpoint, hideEngagementPanelEndpoint?: PanelEndpoint}>}}} PanelCommand
 * @typedef {{resolveCommand?: (command: PanelCommand, context: Record<string, never>, quiet: boolean) => void|Promise<void>}} NativePanelController
 * @typedef {{showPanel?: () => void|Promise<void>, hidePanel?: () => void|Promise<void>}} PanelMethods
 * @typedef {HTMLElement & PanelMethods & {polymerController?: PanelMethods, inst?: PanelMethods}} NativePanelElement
 * @typedef {HTMLElement & NativePanelController & {polymerController?: NativePanelController, inst?: NativePanelController}} NativeWatchElement
 */
  let replaying = false;
  let requestGeneration = 0;

  // A description opened by showPanel() may be absent from YouTube's page
  // command registry. Its two Close controls still point to the same panel.
  /** @param {Element} target */
  function descriptionClose(target) {
    /** @type {(HTMLElement & {data?: {onTap?: {innertubeCommand?: {hideEngagementPanelEndpoint?: PanelEndpoint}}}})|null} */
    const model = target.closest('yt-video-title-header-view-model button-view-model, yt-floating-button-view-model button-view-model');

    if (model?.data?.onTap?.innertubeCommand?.hideEngagementPanelEndpoint?.panelIdentifier !== 'engagement-panel-structured-description') return null;

    return model.querySelector('button');
  }

  document.addEventListener('click', (event) => {
    if (replaying || document.fullscreenElement || !document.documentElement.classList.contains('ytzt-native-theater')) return;

    const target = event.target instanceof Element ? event.target : null;
    const button = target?.closest('.ytp-fullscreen-quick-actions button');
    const metadata = target?.closest('.ytp-fullscreen-metadata');
    /** @type {(Element & {data?: {defaultButtonViewModel?: {buttonViewModel?: {iconName?: string}}}})|null} */
    const toggle = button?.closest('toggle-button-view-model');
    const icon = toggle?.data?.defaultButtonViewModel?.buttonViewModel?.iconName;
    const comments = icon === 'COMMENT' || (!icon && button?.getAttribute('aria-label') === 'Comments');

    // Only the page world can read the localized toggle's underlying icon.
    // Classify each press before the isolated script considers a chat exit.
    if (button && toggle && button.getAttribute('aria-pressed') === 'true') {
      button.toggleAttribute('data-ytzt-chat-toggle', icon === 'MESSAGE_BUBBLE_OVERLAP');
    }

    if (metadata && target?.closest('a, button, input, [role="link"]')) return;

    const close = target && !metadata && !button ? descriptionClose(target) : null;

    const panelId = metadata || close ? 'engagement-panel-structured-description'
      : comments ? 'engagement-panel-comments-section' : null;

    if (!panelId) return;

    /** @type {NativeWatchElement|null} */
    const flexy = target.closest('ytd-watch-flexy:not([hidden])');

    if (!flexy) return;
    const controller = flexy?.polymerController || flexy?.inst || flexy;
    /** @type {NativePanelElement|null} */
    const panel = flexy.querySelector(`ytd-engagement-panel-section-list-renderer[target-id="${panelId}"]`);

    if (!panel || (close && !panel.contains(close))) return;

    const endpoint = { panelIdentifier: panelId };
    const expanded = panel.getAttribute('visibility') === 'ENGAGEMENT_PANEL_VISIBILITY_EXPANDED';

    if (close && !expanded) return;

    const renderer = panel.polymerController || panel.inst || panel;
    const method = expanded ? renderer.hidePanel : renderer.showPanel;

    if (!method && !controller?.resolveCommand) return;

    const expected = expanded ? 'ENGAGEMENT_PANEL_VISIBILITY_HIDDEN' : 'ENGAGEMENT_PANEL_VISIBILITY_EXPANDED';
    const trigger = close || button || metadata?.querySelector('[role="button"]') || metadata;
    let settled = false;
    const generation = ++requestGeneration;
    const page = location.pathname + location.search;

    const fallback = () => {
      if (settled) return;

      settled = true;

      if (generation !== requestGeneration || panel.getAttribute('visibility') === expected ||
        document.fullscreenElement || !trigger.isConnected || !panel.isConnected || flexy.hidden ||
        page !== location.pathname + location.search ||
        !document.documentElement.classList.contains('ytzt-native-theater')) return;

      replaying = true;

      try {
        if (trigger instanceof HTMLElement) trigger.click();
      } finally {
        replaying = false;
      }
    };

    // Newer players expose showPanel / hidePanel on the renderer itself.
    // Keep the older watch command for builds without those methods.
    try {
      const result = method ? method.call(renderer) : controller.resolveCommand({
        signalServiceEndpoint: {
          signal: 'CLIENT_SIGNAL',
          actions: [expanded ? { hideEngagementPanelEndpoint: endpoint } : { showEngagementPanelEndpoint: endpoint }]
        }
      }, {}, false);

      settled = panel.getAttribute('visibility') === expected;
      Promise.resolve(result).catch(fallback);
    } catch {
      // Preserve YouTube's default action if this internal command is unavailable.
      return;
    }

    event.preventDefault();
    event.stopImmediatePropagation();

    if (!settled) window.setTimeout(fallback, 250);
  }, true);
})();
