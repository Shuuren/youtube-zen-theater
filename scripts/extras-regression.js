// Extras: the page script hides only what is switched on, a change applies
// live, Home redirects only when asked, autoplay is turned off
// once per video, and every catalog key reaches the popup and the settings file.
const fs = require('node:fs');

const path = require('node:path');

const vm = require('node:vm');

const root = path.join(__dirname, '..');

const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function harness({ stored = {}, pathname = '/', search = '' } = {}) {
  const listeners = { navigate: [], storage: [] };
  const replaced = [];
  const style = { id: '', textContent: '', isConnected: false };
  const toggle = { clicks: 0, checked: 'true', getAttribute: () => toggle.checked, click() { toggle.clicks += 1; toggle.checked = 'false'; } };
  const location = { pathname, search, replace: (url) => replaced.push(url) };
  const timers = [];

  const document = {
    head: { append: () => { style.isConnected = true; } },
    documentElement: { append: () => { style.isConnected = true; } },
    createElement: () => style,
    querySelector: (selector) => (selector.includes('autonav') ? toggle : null),
    querySelectorAll: () => [],
    addEventListener: (type, fn) => { if (type === 'yt-navigate-finish') listeners.navigate.push(fn); }
  };

  const context = {
    console,
    document,
    location,
    URLSearchParams,
    HTMLElement: Object,
    window: { setTimeout: (fn) => timers.push(fn) },
    chrome: {
      storage: {
        sync: { get: (defaults) => Promise.resolve({ ...defaults, ...stored }) },
        onChanged: { addListener: (fn) => listeners.storage.push(fn) }
      }
    }
  };

  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(read('src/extras-catalog.js'), context, { filename: 'src/extras-catalog.js' });
  vm.runInContext(read('src/extras.js'), context, { filename: 'src/extras.js' });

  return { context, style, toggle, replaced, listeners, timers, location };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

async function main() {
  const catalog = (() => {
    const context = { globalThis: {} };
    vm.createContext(context);
    vm.runInContext(read('src/extras-catalog.js'), context);

    return context.globalThis.YUGEN_EXTRAS;
  })();

  const keys = catalog.items.map((item) => item.key);
  assert(new Set(keys).size === keys.length, 'an Extras key is listed twice');

  // Nothing is hidden by default.
  const fresh = harness();
  await flush();
  assert(fresh.style.textContent === '', 'Extras hid something before any was switched on');
  assert(fresh.replaced.length === 0, 'Home redirected without the switch');

  // One switch hides only its own parts.
  const shorts = harness({ stored: { hideShorts: true } });
  await flush();
  const shortsItem = catalog.items.find((item) => item.key === 'hideShorts');
  assert(shortsItem.hide.every((selector) => shorts.style.textContent.includes(selector)), 'Hide Shorts did not hide its parts');
  assert(!shorts.style.textContent.includes('#comments'), 'Hide Shorts hid comments');

  // A change applies live.
  shorts.listeners.storage.forEach((fn) => fn({ hideShorts: { newValue: false } }, 'sync'));
  assert(shorts.style.textContent === '', 'turning Hide Shorts off left parts hidden');
  shorts.listeners.storage.forEach((fn) => fn({ hideShorts: { newValue: true } }, 'sync'));
  assert(shorts.style.textContent.includes('ytd-reel-shelf-renderer'), 'turning Hide Shorts back on did not restore them');

  // Home goes to Subscriptions only when asked, on load and after navigation.
  const home = harness({ stored: { homeToSubscriptions: true } });
  await flush();
  assert(home.replaced.at(-1) === '/feed/subscriptions', 'Home did not open Subscriptions');
  const watch = harness({ stored: { homeToSubscriptions: true }, pathname: '/watch', search: '?v=a' });
  await flush();
  assert(watch.replaced.length === 0, 'a watch page was redirected');

  // Autoplay turns off once per video, so turning it back on sticks.
  const auto = harness({ stored: { disableAutoplay: true }, pathname: '/watch', search: '?v=one' });
  await flush();
  assert(auto.toggle.clicks === 1, 'autoplay was not turned off');
  auto.toggle.checked = 'true';
  auto.listeners.navigate.forEach((fn) => fn());
  auto.timers.forEach((fn) => fn());
  assert(auto.toggle.clicks === 1, 'autoplay was turned off again on the same video');
  auto.location.search = '?v=two';
  auto.listeners.navigate.forEach((fn) => fn());
  auto.timers.forEach((fn) => fn());
  assert(auto.toggle.clicks === 2, 'autoplay was not turned off on the next video');

  // Every Extra reaches the popup, its export file and the manifest.
  const html = read('popup/popup.html');
  assert(html.includes('src="../src/extras-catalog.js"') && html.indexOf('extras-catalog.js') < html.indexOf('popup.js"'), 'the popup loads the catalog too late');
  assert(html.includes('id="extras-list"') && !html.includes('extrasEnabled') && html.includes('src="extras-preview.js"'), 'the popup lost its Extras controls');
  const manifest = JSON.parse(read('manifest.json'));
  const scripts = manifest.content_scripts.flatMap((entry) => entry.js);
  assert(scripts.indexOf('src/extras-catalog.js') >= 0 && scripts.indexOf('src/extras-catalog.js') < scripts.indexOf('src/extras.js'), 'the page loads Extras before its catalog');
  assert(read('popup/transfer.js').includes('EXTRA_KEYS'), 'the settings file leaves Extras out');

  console.log(`extras regression: PASS (${keys.length} Extras; off by default; live changes; Home redirect; autoplay once per video)`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
