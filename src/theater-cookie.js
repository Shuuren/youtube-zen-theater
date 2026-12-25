// Start in → Load videos in theater. YouTube keeps its theater choice in the
// wide cookie: its size button writes wide=1 or wide=0, and a watch page built
// with wide=1 is in theater before it paints. Clicking into theater after the
// page appears moves the whole page, so while auto-start wants theater the
// cookie stays at 1. The value it had before is kept in local storage and put
// back when the switch or auto-start is turned off.
//
// A page that was already requested when this runs keeps YouTube's layout, and
// content.js clicks it into theater as before. Without permissions beyond
// storage, a removed extension cannot reset the cookie; YouTube's own size
// button does, once.

const THEATER_COOKIE_ORIGIN = 'theaterCookieOrigin';

// A year, refreshed on every YouTube page, so a browser restart starts in theater.
const THEATER_COOKIE_AGE = 31536000;

window.createTheaterCookie = function createTheaterCookie() {
  const local = globalThis.chrome?.storage?.local;

  // The value before Yūgen set it: '' when there was none. null while the
  // cookie is YouTube's alone.
  /** @type {string|null} */
  let origin = null;

  let loaded = false;

  let wanted = false;

  function read() {
    const match = String(document.cookie || '').match(/(?:^|;\s*)wide=([^;]*)/);

    return match ? match[1] : '';
  }

  /** @param {string} value @param {string} lifetime */
  function write(value, lifetime) {
    document.cookie = `wide=${value}; domain=.youtube.com; path=/; secure${lifetime}`;
  }

  function apply() {
    if (!loaded) return;

    if (wanted) {
      if (origin === null) {
        origin = read();
        void local?.set({ [THEATER_COOKIE_ORIGIN]: origin })?.catch?.(() => {});
      }

      write('1', `; max-age=${THEATER_COOKIE_AGE}`);

      return;
    }

    if (origin === null) return;
    // YouTube writes its own choice for the session, so that is how it returns.
    write(origin, origin ? '' : '; max-age=0');
    origin = null;
    void local?.remove?.(THEATER_COOKIE_ORIGIN)?.catch?.(() => {});
  }

  return {
    async load() {
      try {
        const saved = await local?.get(THEATER_COOKIE_ORIGIN);
        const value = saved?.[THEATER_COOKIE_ORIGIN];
        origin = value === undefined || value === null ? null : String(value);
      } catch {
        origin = null;
      }

      loaded = true;
    },

    // Holds or restores the cookie. Nothing is written before load().
    /** @param {boolean} want */
    sync(want) {
      wanted = want;
      apply();
    },

    // YouTube's own theater choice while Yūgen holds the cookie, else null.
    /** @returns {'default'|'theater'|null} */
    own() {
      if (origin === null) return null;

      return origin === '1' ? 'theater' : 'default';
    }
  };
};
