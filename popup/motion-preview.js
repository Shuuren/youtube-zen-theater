// A local, reversible jump. The demo never seeks or opens a panel on YouTube.
(() => {
  const demo = document.getElementById('demo');
  const video = document.getElementById('preview-scene');
  const feedback = document.getElementById('preview-feedback');
  const chapters = document.getElementById('demo-chapters');
  const toggle = document.getElementById('preview-chapters');
  const time = document.getElementById('demo-time');
  const help = document.getElementById('motion-help');
  const videoReturn = demo.querySelector('.demo-video .demo-undo');
  const inlineReturn = chapters.querySelector('.demo-undo');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let position = '1:27';
  let sequence = 0;

  /** @type {import('./popup.js').PopupSettings|null} */
  let settings = null;

  function render() {
    if (!settings) return;
    const open = !chapters.inert;
    const jumped = position !== '1:27' && settings.timeReturnEnabled !== false;
    videoReturn.toggleAttribute('hidden', !jumped || settings.timeReturn === 'inline');
    inlineReturn.toggleAttribute('hidden', !jumped || settings.timeReturn === 'video');
    time.textContent = position;
    // YouTube's chapter title in the control bar opens the list.
    toggle.textContent = (position === '3:58' ? 'Outlook' : 'Intro') + ' ›';
    toggle.setAttribute('aria-label', (open ? 'Close' : 'Open') + ' chapters');
    toggle.setAttribute('aria-expanded', String(open));

    for (const row of chapters.querySelectorAll('[data-time]')) {
      row.setAttribute('aria-pressed', String(row.getAttribute('data-time') === position));
    }

    if (demo.hidden) return;

    if (feedback) feedback.textContent = !open ? 'Select the chapter title in the player to open Chapters.' :
      jumped ? 'Select the return button to go back to 1:27.' : 'Select a chapter to jump to its timestamp.';
  }

  /** @param {boolean} open @param {boolean} animate */
  function reveal(open, animate) {
    sequence++;
    demo.classList.toggle('still', !settings?.animations || settings.animatePanels === false || !animate || reduced.matches);
    chapters.inert = !open;
    demo.classList.toggle('show-panel', open);
    render();
  }

  // Give each choice the same opening motion. A later selection or a manual
  // close supersedes the pending replay, even halfway through its exit.
  async function replay() {
    if (!chapters.inert) {
      reveal(false, true);
      const current = sequence;
      await Promise.allSettled(chapters.getAnimations().map((animation) => animation.finished));

      if (current !== sequence || demo.hidden) return;
    }

    reveal(true, true);
  }

  function syncMotion() {
    // The settings summary owns this line unless the system has Reduce Motion on.
    if (reduced.matches) help.textContent = 'Paused by system Reduce Motion';
    const still = !settings?.animations || settings.animatePanels === false || reduced.matches;
    demo.classList.toggle('still', still);
    video.classList.toggle('still', still);
  }

  window.updateMotionPreview = (next) => {
    sequence++;
    const previous = settings;
    settings = next;
    syncMotion();

    // Turning animations back on replays the sample once.
    if (previous && !demo.hidden && next.animations && !previous.animations && !reduced.matches) {
      void replay();
    } else if (previous && !demo.hidden && (previous.timeReturn !== next.timeReturn || previous.timeReturnEnabled !== next.timeReturnEnabled)) {
      // A new placement replays the jump so the return shows up again.
      playJump();
    } else render();
  };

  let introTimer = 0;

  // Back to timestamp plays the whole moment: the chapters open, you jump
  // to Outlook, and the return control appears where you chose.
  function playJump() {
    window.clearTimeout(introTimer);
    position = '1:27';
    reveal(false, false);

    if (!settings || demo.hidden) return;
    introTimer = window.setTimeout(() => {
      reveal(true, true);
      introTimer = window.setTimeout(() => {
        position = '3:58';
        demo.classList.toggle('still', !settings?.animations || settings.animateReturns === false || reduced.matches);
        render();
      }, 650);
    }, 300);
  }

  /** @param {string} page */
  window.introMotionPreview = (page) => {
    if (page === 'timestamp') playJump();
  };

  window.showMotionPreview = (shown) => {
    sequence++;
    demo.hidden = !shown;
    video.hidden = shown;

    if (shown) render();
  };

  reduced.addEventListener('change', () => {
    syncMotion();
    render();
  });
  toggle.addEventListener('click', () => reveal(chapters.inert, true));
  demo.addEventListener('click', (event) => {
    const button = event.target instanceof Element && event.target.closest('button');

    if (!button || button === toggle) return;

    if (button.id === 'demo-close') {
      reveal(false, true);
      toggle.focus();
    } else {
      const undo = button.classList.contains('demo-undo');
      position = button.dataset.time || '1:27';
      render();

      if (undo) toggle.focus();
    }
  });
  document.addEventListener('keydown', (event) => {
    // Choosing a motion style opens the sample with focus still on its radio.
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.repeat ||
      demo.hidden || chapters.inert) return;
    event.preventDefault();
    const inPanel = chapters.contains(document.activeElement);
    reveal(false, true);

    if (inPanel) toggle.focus();
  });
})();
