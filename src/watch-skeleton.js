// Runs in the page's world (manifest "world": "MAIN"). YouTube's own layout
// shift on a direct watch link (r38), seen with auto-start off: the server
// page holds the player's space with a thumbnail, #player-placeholder. A
// script removes it as the app boots, but #player-api takes no space until
// the player starts about a second later, so the loading page below jumped
// up about 550 px, then back down. The placeholder's height stays on its
// wrapper until the player has a height of its own.
(() => {
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.removedNodes) {
        if (!(node instanceof HTMLElement) || node.id !== 'player-placeholder') continue;
        observer.disconnect();
        hold(record.target, node.style.height);

        return;
      }
    }
  });

  /** @param {Node} wrap @param {string} height */
  function hold(wrap, height) {
    const api = wrap instanceof HTMLElement ? wrap.querySelector('#player-api') : null;

    if (!(wrap instanceof HTMLElement) || !(api instanceof HTMLElement) || !height) return;
    wrap.style.minHeight = height;

    const release = () => {
      sizes.disconnect();
      wrap.style.removeProperty('min-height');
    };

    const sizes = new ResizeObserver(() => {
      if (api.offsetHeight) release();
    });

    sizes.observe(api);
    setTimeout(release, 15000);
  }

  observer.observe(document, { childList: true, subtree: true });
  // A page without the skeleton never removes a placeholder.
  addEventListener('load', () => observer.disconnect(), { once: true });
})();
