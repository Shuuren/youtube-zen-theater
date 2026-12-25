// Information marks: a small ⓘ after a label. Hover for 500 ms or press
// the mark to show a short explanation. Leaving, Esc, blur or a click
// elsewhere closes it, so no hint outstays its welcome. The bubble is
// position: fixed, so the card around the row never clips it.
(() => {
  for (const mark of Array.from(document.querySelectorAll('.info-mark'))) {
    const bubble = document.getElementById(mark.getAttribute('aria-controls') || '');

    if (!(mark instanceof HTMLElement) || !bubble) continue;
    let timer = 0;
    let pinned = false;

    const place = () => {
      const box = mark.getBoundingClientRect();
      const width = bubble.offsetWidth;
      bubble.style.left = Math.max(8, Math.min(box.left + box.width / 2 - width / 2, window.innerWidth - width - 8)) + 'px';
      // Below its own row, so the row's label and hint stay readable.
      bubble.style.top = (mark.closest('.row') || mark).getBoundingClientRect().bottom + 6 + 'px';
    };

    const open = () => {
      bubble.hidden = false;
      place();
      mark.setAttribute('aria-expanded', 'true');
    };

    const close = () => {
      window.clearTimeout(timer);
      pinned = false;

      bubble.hidden = true;
      mark.setAttribute('aria-expanded', 'false');
    };

    mark.addEventListener('pointerenter', () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(open, 500);
    });
    mark.addEventListener('pointerleave', () => {
      window.clearTimeout(timer);

      if (!pinned) close();
    });
    // Inside a row's <label>: never toggle the row's switch.
    mark.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();

      if (pinned) {
        close();

        return;
      }

      pinned = true;
      open();
    });
    mark.addEventListener('blur', close);
    mark.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || bubble.hidden) return;
      event.preventDefault();
      event.stopPropagation();
      close();
    });
    document.addEventListener('pointerdown', (event) => {
      if (pinned && event.target !== mark && !mark.contains(/** @type {Node} */ (event.target))) close();
    });
  }
})();
