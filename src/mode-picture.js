// The picture during a mode change (mode-motion.js). The player's box changes
// shape between modes: Yūgen mode fills the window, theater is wide and short,
// default is 16:9. Morphing that box and cropping or fitting the live snapshot
// inside it made the video pop bigger, then shrink. Instead, the player group
// holds its new box and the live snapshot is scaled uniformly so the video's
// own rectangle travels from where it was to where it lands.
//
// YouTube sizes the <video> from a ResizeObserver, which never runs while a
// transition updates, so the new snapshot would show the old video size and
// jump once YouTube caught up. While a change runs, the video fills the new
// player box with object-fit: contain (mode-motion.css), which is the size
// YouTube settles on.

const PICTURE_PLAYER = '#movie_player:not(.ytp-player-minimized)';

/** @typedef {{x: number, y: number, width: number, height: number}} PictureRect */

// Where the frame is drawn: object-fit: contain inside the element's box.
/** @param {Element|null} player @returns {PictureRect|null} */
function pictureRect(player) {
  const video = player?.querySelector('video.html5-main-video');

  if (!(video instanceof HTMLVideoElement) || !video.videoWidth || !video.videoHeight) return null;
  const box = video.getBoundingClientRect();

  if (!box.width || !box.height) return null;
  const scale = Math.min(box.width / video.videoWidth, box.height / video.videoHeight);
  const width = video.videoWidth * scale;
  const height = video.videoHeight * scale;

  return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height };
}

/** @param {string} name @param {number} fallback */
function modeTime(name, fallback) {
  const value = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));

  return Number.isFinite(value) ? value : fallback;
}

window.createModePicture = function createModePicture() {
  /** @type {PictureRect|null} */
  let from = null;

  /** @type {{player: HTMLElement, transform: string}|null} */
  let plan = null;

  function clear() {
    const player = plan?.player;

    if (player instanceof HTMLElement) {
      player.removeAttribute('data-ytzt-mode-fit');
      player.style.removeProperty('--ytzt-mode-fit-width');
      player.style.removeProperty('--ytzt-mode-fit-height');
    }

    document.documentElement.classList.remove('ytzt-mode-picture');
    from = plan = null;
  }

  // Before the old snapshot: where the video is on screen now.
  function before() {
    clear();
    from = pictureRect(document.querySelector(PICTURE_PLAYER));
  }

  // After the change, before the new snapshot: fit the video to the new
  // player box, then work out the scale that puts it back where it was.
  function after() {
    const player = document.querySelector(PICTURE_PLAYER);

    if (!from || !(player instanceof HTMLElement)) return;
    const box = player.getBoundingClientRect();
    player.style.setProperty('--ytzt-mode-fit-width', `${box.width}px`);
    player.style.setProperty('--ytzt-mode-fit-height', `${box.height}px`);
    player.setAttribute('data-ytzt-mode-fit', '');
    plan = { player, transform: '' };
    const to = pictureRect(player);

    if (!to || !box.width) {
      clear();

      return;
    }

    const scale = from.width / to.width;
    const dx = from.x - box.x - scale * (to.x - box.x);
    const dy = from.y - box.y - scale * (to.y - box.y);
    plan.transform = `translate(${dx}px, ${dy}px) scale(${scale})`;
    document.documentElement.classList.add('ytzt-mode-picture');
  }

  // Once the pseudo-elements exist, scale the live snapshot back to its new
  // box on the mode-change clock.
  function play() {
    if (!plan) return;
    document.documentElement.animate([{ transform: plan.transform }, { transform: 'none' }], {
      duration: modeTime('--ytzt-mode-ms', 720),
      easing: getComputedStyle(document.documentElement).getPropertyValue('--ytzt-mode-ease').trim() || 'ease',
      pseudoElement: '::view-transition-new(ytzt-player)'
    });
  }

  return { before, after, play, clear };
};
