const fs = require('node:fs');

const path = require('node:path');

const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'popup', 'popup.js'), 'utf8');

// Switches keep their stored key as the element id. Choices are radios named after their key.
const settingIds = ['autoZen', 'theaterOnLoad', 'hideLiveChat', 'hideHeader', 'hideRecommendations', 'revealHeaderOnHover', 'animations', 'timeReturnEnabled', 'videoReturnEnabled',
  'animatePanels', 'animateTopBar', 'animateReturns', 'animateModes'];

const choiceValues = {
  startupMode: ['zen', 'theater'],
  zenShortcut: ['t', 'shift-t'],
  playlistLocation: ['card', 'page', 'hidden'],
  timeReturn: ['video', 'inline', 'both']
};

// The side details card and its hover options were removed in 1.0.
const archivedIds = [
  'detailsLocation', 'detailsSide', 'detailsTrigger', 'hoverRevealDelay', 'drawerImplementation', 'drawerGlassEffect',
  'playlistSide', 'playlistTrigger', 'sameSideSplit'
];

class FakeElement {
  constructor(id, type = 'div') {
    this.id = id;
    this.type = type;
    this.value = '';
    this.checked = false;
    this.hidden = false;
    this.textContent = '';
    this.dataset = {};
    this.listeners = new Map();
  }

  addEventListener(type, listener) {
    const listeners = this.listeners.get(type) || [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }

  dispatch(type) {
    for (const listener of this.listeners.get(type) || []) {
      listener({ type, target: this });
    }
  }
}

class FakeDocument {
  constructor() {
    this.elements = new Map();

    for (const id of settingIds) this.elements.set(id, new FakeElement(id, 'checkbox'));

    for (const id of ['status', 'startup-mode', 'shortcut-key', 'time-return-place', 'motion-parts']) this.elements.set(id, new FakeElement(id));
    this.choices = Object.entries(choiceValues).flatMap(([name, values]) => values.map((value) => {
      const input = new FakeElement('', 'radio');
      input.name = name;
      input.value = value;

      return input;
    }));
  }

  choice(name, value) {
    return this.choices.find((input) => input.name === name && input.value === value);
  }

  chosen(name) {
    return this.choices.find((input) => input.name === name && input.checked)?.value;
  }

  pick(name, value) {
    const input = this.choice(name, value);
    input.checked = true;
    input.dispatch('change');
  }

  getElementById(id) {
    return this.elements.get(id) || null;
  }

  querySelector() {
    return null;
  }

  querySelectorAll(selector) {
    return selector === 'input[type="radio"][name]' ? this.choices : [];
  }
}

function createStorage({ rejectGet = false, initialSettings = {}, pendingSets = [] } = {}) {
  const writes = [];

  const storage = {
    sync: {
      get(defaults) {
        if (rejectGet) return Promise.reject(new Error('popup read failed'));

        return Promise.resolve({ ...defaults, ...initialSettings });
      },
      set(values) {
        writes.push(values);

        return new Promise((resolve, reject) => {
          pendingSets.push({ values, resolve, reject });
        });
      }
    },
    writes,
    pendingSets
  };

  return storage;
}

async function flush() {
  for (let index = 0; index < 5; index += 1) {
    await Promise.resolve();
  }
}

async function createHarness(options = {}) {
  const document = new FakeDocument();
  const storage = createStorage(options);

  const sandbox = {
    console,
    document,
    window: {},
    HTMLElement: FakeElement,
    HTMLInputElement: FakeElement,
    HTMLFieldSetElement: FakeElement,
    chrome: { storage },
    Promise,
    Number,
    String,
    Object,
    Boolean
  };

  vm.runInNewContext(source, sandbox, { filename: 'popup/popup.js' });
  await flush();

  return { document, storage };
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function testOriginalControlCoverage() {
  const html = fs.readFileSync(path.join(__dirname, '..', 'popup', 'popup.html'), 'utf8');
  const ids = Array.from(html.matchAll(/<(?:input|select)\b[^>]*\bid="([^"]+)"/g), (match) => match[1]);

  for (const id of archivedIds) {
    assert(!ids.includes(id), `archived control ${id} still shown`);
  }

  for (const id of settingIds) {
    assert(ids.filter((candidate) => candidate === id).length === 1, `original setting ${id} is missing or duplicated in the real popup`);
  }

  // Every element the popup scripts look up must exist once, and every row that opens a page needs its page.
  const scriptIds = [
    'view-root', 'view-detail', 'detail-title', 'detail-back', 'auto-status', 'startup-help', 'topbar-summary',
    'playlist-value', 'shortcut-value', 'timestamp-value', 'refinements-summary', 'status',
    'startup-mode', 'shortcut-key', 'motion-help', 'preview-scene',
    'preview-feedback', 'preview-chapters', 'demo', 'check-again', 'page-checks', 'time-return-place', 'motion-parts',
    'demo-time', 'demo-chapters', 'demo-close'
  ];

  const allIds = Array.from(html.matchAll(/\bid="([^"]+)"/g), (match) => match[1]);

  for (const id of scriptIds) {
    assert(allIds.filter((candidate) => candidate === id).length === 1, `popup script target #${id} is missing or duplicated`);
  }

  for (const [, page] of html.matchAll(/data-open="([^"]+)"/g)) {
    assert(html.includes(`data-page="${page}"`), `row opens a missing page: ${page}`);
  }

  for (const [name, values] of Object.entries(choiceValues)) {
    for (const value of values) {
      assert(html.split(`name="${name}" value="${value}"`).length === 2, `choice ${name}=${value} is missing or duplicated in the real popup`);
    }
  }
}

async function testPlaylistMigration() {
  const legacyNative = await createHarness({ initialSettings: { drawerImplementation: 'native', detailsLocation: 'card', hoverRevealDelay: 300 } });
  assert(legacyNative.document.chosen('playlistLocation') === 'page', 'native legacy playlist did not stay on page');
  assert(legacyNative.storage.writes.length === 0, 'loading silently rewrote preferences');
  const hidden = await createHarness({ initialSettings: { revealPlaylistOnHover: false } });
  assert(hidden.document.chosen('playlistLocation') === 'hidden', 'disabled playlist was not preserved');
  const explicit = await createHarness({ initialSettings: { playlistLocation: 'card', drawerImplementation: 'native' } });
  assert(explicit.document.chosen('playlistLocation') === 'card', 'legacy styling overrode an explicit playlist location');
  explicit.document.pick('playlistLocation', 'hidden');
  const write = explicit.storage.writes.at(-1);
  assert(Object.keys(write).length === 1 && write.playlistLocation === 'hidden', 'playlist change wrote unrelated preferences');
}

async function testLoadFailureStillBinds() {
  const harness = await createHarness({ rejectGet: true });
  const status = harness.document.getElementById('status');
  const autoZen = harness.document.getElementById('autoZen');
  assert(harness.document.chosen('playlistLocation') === 'card', 'load failure did not normalize the playlist location');
  assert(status.textContent.includes('Could not load'), 'popup load failure was not announced');
  autoZen.checked = false;
  autoZen.dispatch('change');
  await flush();
  assert(harness.storage.writes.length === 1, 'controls were not bound after popup load failure');
}

async function testConcurrentWrites() {
  const harness = await createHarness();
  const autoZen = harness.document.getElementById('autoZen');
  const status = harness.document.getElementById('status');
  autoZen.checked = false;
  autoZen.dispatch('change');
  autoZen.checked = true;
  autoZen.dispatch('change');
  assert(harness.storage.pendingSets.length === 2, 'second setting write waited for the first');
  const older = harness.storage.pendingSets.shift();
  const newer = harness.storage.pendingSets.shift();
  older.resolve();
  await flush();
  assert(status.textContent === 'Saving settings.', 'older write announced success while a newer write was in flight');
  newer.resolve();
  await flush();
  assert(harness.storage.writes.length === 2, 'concurrent setting writes lost a completion');
  assert(harness.storage.writes[1].autoZen === true, 'newer setting value did not win');
  assert(status.textContent === 'Settings saved.', 'latest successful write was not announced');
}

async function testRejectedWriteStaysVisible() {
  const harness = await createHarness();
  const autoZen = harness.document.getElementById('autoZen');
  autoZen.checked = false;
  autoZen.dispatch('change');
  await flush();
  harness.storage.pendingSets.shift().reject(new Error('popup write failed'));
  await flush();
  const status = harness.document.getElementById('status');
  assert(status.textContent === 'Could not save settings.', 'rejected write was shown as saved');
  assert(status.dataset.state === 'error', 'rejected write did not set an accessible error state');

  const header = harness.document.getElementById('hideHeader');
  header.checked = false;
  header.dispatch('change');
  await flush();
  assert(harness.storage.writes.at(-1).hideHeader === false, 'second key was not queued');
  harness.storage.pendingSets.shift().resolve();
  await flush();
  assert(
    status.textContent === 'Could not save settings.',
    'successful write of another key cleared an earlier failure'
  );
  assert(status.dataset.state === 'error', 'earlier failure lost its accessible error state');

  autoZen.checked = true;
  autoZen.dispatch('change');
  await flush();
  harness.storage.pendingSets.shift().resolve();
  await flush();
  assert(status.textContent === 'Settings saved.', 'failed key stayed failed after it saved successfully');
  assert(status.dataset.state === 'ok', 'successful rewrite of the failed key stayed an error');
}

async function testStartupChoices() {
  const harness = await createHarness({ initialSettings: { startupMode: 'theater', zenShortcut: 'shift-t', autoZen: false } });
  const doc = harness.document;
  const startup = doc.getElementById('startup-mode');
  const automatic = doc.getElementById('autoZen');
  assert(doc.chosen('startupMode') === 'theater' && startup.disabled, 'dormant startup preference did not hydrate');
  assert(doc.chosen('zenShortcut') === 'shift-t', 'shortcut preference did not hydrate');
  automatic.checked = true;
  automatic.dispatch('change');
  assert(!startup.disabled && doc.chosen('startupMode') === 'theater', 'enabling automatic startup lost its mode');
  doc.pick('startupMode', 'zen');
  doc.pick('zenShortcut', 't');
  assert(harness.storage.writes.some((v) => v.startupMode === 'zen'), 'startup choice was not saved');
  assert(harness.storage.writes.some((v) => v.zenShortcut === 't'), 'shortcut choice was not saved');
  assert(!doc.getElementById('shortcutEnabled'), 'the shortcut came back as an off switch that strands Yūgen mode');
}

async function testHeaderChoices() {
  const harness = await createHarness({ initialSettings: { hideHeader: false, revealHeaderOnHover: true } });
  const hidden = harness.document.getElementById('hideHeader');
  const hover = harness.document.getElementById('revealHeaderOnHover');
  assert(hover.disabled && hover.checked, 'an always-visible bar exposed its dormant hover preference');
  hidden.checked = true;
  hidden.dispatch('change');
  assert(!hover.disabled && hover.checked, 'hiding the bar lost the saved hover choice');
  assert(harness.storage.writes.length === 1 && !('revealHeaderOnHover' in harness.storage.writes[0]), 'hiding the bar rewrote the hover preference');
}

function testSearchPreview() {
  const document = new FakeDocument();
  const scene = new FakeElement('preview-scene');
  scene.querySelector = () => null;
  document.elements.set(scene.id, scene);
  const window = {};
  const context = vm.createContext({ document, window, HTMLElement: FakeElement });

  for (const name of ['preview-markup.js', 'preview-render.js']) {
    const file = path.join(__dirname, '..', 'popup', name);
    vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
  }

  const settings = { hideHeader: true, revealHeaderOnHover: true, playlistLocation: 'card', hideRecommendations: true, hideLiveChat: true };
  window.renderPreviewScene(settings, null);
  const built = scene.innerHTML;
  assert(built.includes('class="sample-search"') && built.includes('aria-label="Preview Search"') && built.includes('Search <kbd>/</kbd>') &&
    scene.dataset.search === 'on' && scene.dataset.header === 'hidden', 'the preview lost the centered Search guide');
  window.renderPreviewScene(settings, 'playlist');
  assert(scene.dataset.search === 'off' && scene.dataset.open === 'playlist', 'the guide covered a preview panel');
  window.renderPreviewScene({ ...settings, revealHeaderOnHover: false }, null);
  assert(scene.dataset.search === 'off' && scene.dataset.header === 'hidden', 'hover off left the search preview visible');
  window.renderPreviewScene({ ...settings, hideHeader: false, hideRecommendations: false, playlistLocation: 'page' }, null);
  assert(scene.dataset.search === 'off' && scene.dataset.header === 'shown' && scene.dataset.recs === 'shown' && scene.dataset.list === 'page', 'a setting change did not reach the preview');
  assert(scene.innerHTML === built, 'a setting change redrew the preview instead of animating it');
}

function testPreviewPlacement() {
  const document = new FakeDocument();
  const scene = new FakeElement('preview-scene');
  const toolbar = new FakeElement('layout-preview');
  const list = new FakeElement('list');
  const close = new FakeElement('close');
  document.elements.set(scene.id, scene);
  scene.closest = (selector) => selector === '.layout-preview' ? toolbar : null;
  scene.querySelector = (selector) => selector.includes('preview-close') ? close : list;
  list.dataset.previewOpen = 'playlist';
  list.hasAttribute = () => false;
  list.closest = () => list;
  list.focus = () => { document.activeElement = list; };

  close.focus = () => { document.activeElement = close; };

  let panel;

  const window = {
    renderPreviewScene(_, next) { panel = next; },
    renderPreviewSummary() {}
  };

  class KeyboardEvent {
    constructor() { this.key = 'Escape'; }
    preventDefault() {}
  }

  const file = path.join(__dirname, '..', 'popup', 'preview.js');
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    document, window, HTMLElement: FakeElement, Element: FakeElement, HTMLButtonElement: FakeElement, KeyboardEvent
  }, { filename: file });
  const settings = { playlistLocation: 'card' };
  window.updateZenPreview(settings);
  const selectList = () => scene.listeners.get('click')[0]({ target: list });
  selectList();
  assert(panel === 'playlist' && document.activeElement === close, 'preview did not open the list and enter it');
  toolbar.listeners.get('keydown')[0](new KeyboardEvent());
  assert(!panel && document.activeElement === list, 'Escape did not restore preview focus');
  const search = new FakeElement('sample-search');
  search.matches = (selector) => selector === '.sample-search';
  scene.focus = () => { document.activeElement = scene; };

  const escape = new KeyboardEvent();
  escape.target = search;
  toolbar.listeners.get('keydown')[0](escape);
  assert(document.activeElement === scene, 'Escape did not close the Search preview');
  selectList();
  window.updateZenPreview({ ...settings, playlistLocation: 'page' });
  assert(!panel, 'moving the playlist left its preview open');
  assert(!scene.listeners.has('pointermove') && !scene.listeners.has('wheel'), 'the preview still listens for the archived side card');
}

function testPreviewIntro() {
  const document = new FakeDocument();
  const scene = new FakeElement('preview-scene');
  scene.classList = { items: new Set(), add(name) { this.items.add(name); }, remove(name) { this.items.delete(name); }, contains(name) { return this.items.has(name); } };
  scene.closest = () => null;
  document.elements.set(scene.id, scene);
  const renders = [];
  let timer = null;

  const window = {
    renderPreviewScene(settings) { renders.push({ recs: settings.hideRecommendations, instant: scene.classList.contains('instant') }); },
    setTimeout(callback) { timer = callback; },
    clearTimeout() { timer = null; }
  };

  const file = path.join(__dirname, '..', 'popup', 'preview.js');
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { document, window, HTMLElement: FakeElement, Element: FakeElement, HTMLButtonElement: FakeElement, KeyboardEvent: FakeElement }, { filename: file });
  window.updateZenPreview({ hideRecommendations: true, playlistLocation: 'card' });
  renders.length = 0;
  window.introZenPreview('recommendations');
  assert(renders.length === 1 && renders[0].recs === false && renders[0].instant, 'the intro did not start from YouTube\'s own state');
  timer();
  assert(renders.length === 2 && renders[1].recs === true && !renders[1].instant, 'the intro did not animate to the saved setting');
  renders.length = 0;
  window.updateZenPreview({ hideRecommendations: false, playlistLocation: 'card' });
  renders.length = 0;
  window.introZenPreview('recommendations');
  assert(renders.length === 1 && renders[0].recs === false && !timer, 'an unchanged setting replayed an intro');
}

async function testMotionChoices() {
  const html = fs.readFileSync(path.join(__dirname, '..', 'popup', 'popup.html'), 'utf8');
  assert(!html.includes('name="panelMotion"') && !html.includes('Quick slide'), 'the retired Quick slide is still offered');
  const { document, storage } = await createHarness();
  const animations = document.getElementById('animations');
  assert(animations.checked && document.chosen('timeReturn') === 'video', 'wrong motion and timestamp defaults');

  for (const input of document.choices) {
    assert(html.includes('name="' + input.name + '" value="' + input.value + '"'), 'missing popup choice ' + input.value);
    input.checked = true;
    input.dispatch('change');
    const write = storage.writes.at(-1);
    assert(Object.keys(write).length === 1 && write[input.name] === input.value, 'radio wrote unrelated preferences');
  }

  for (const enabled of [false, true]) {
    const popup = await createHarness({ initialSettings: { animations: !enabled, panelMotion: 'quick', timeReturn: 'both' } });
    const toggle = popup.document.getElementById('animations');
    assert(toggle.checked === !enabled && popup.document.chosen('timeReturn') === 'both', 'popup did not restore motion settings');
    toggle.checked = enabled;
    toggle.dispatch('change');
    const write = popup.storage.writes.at(-1);
    assert(popup.storage.writes.length === 1 && Object.keys(write).length === 1 && write.animations === enabled, 'motion switch overwrote another preference');
  }

  const parts = await createHarness({ initialSettings: { animations: false, animateTopBar: false } });
  assert(parts.document.getElementById('motion-parts').disabled && !parts.document.getElementById('animateTopBar').checked &&
    parts.document.getElementById('animatePanels').checked, 'animation parts did not keep their saved values under the main switch');
  const panelsPart = parts.document.getElementById('animatePanels');
  panelsPart.checked = false;
  panelsPart.dispatch('change');
  assert(parts.storage.writes.at(-1).animatePanels === false && Object.keys(parts.storage.writes.at(-1)).length === 1, 'a part switch wrote other settings');

  // Mode changes is a new key. Older saves without it animate mode changes.
  assert(parts.document.getElementById('animateModes').checked, 'an older save turned off mode changes');
  const modesPart = parts.document.getElementById('animateModes');
  modesPart.checked = false;
  modesPart.dispatch('change');
  const modesWrite = parts.storage.writes.at(-1);
  assert(modesWrite.animateModes === false && Object.keys(modesWrite).length === 1, 'the mode changes switch wrote other settings');
  const modesOff = await createHarness({ initialSettings: { animateModes: false } });
  assert(!modesOff.document.getElementById('animateModes').checked && modesOff.document.getElementById('animations').checked &&
    !modesOff.document.getElementById('motion-parts').disabled, 'mode changes did not restore on its own');

  const invalid = await createHarness({ initialSettings: { timeReturn: 'other' } });
  assert(invalid.document.chosen('timeReturn') === 'video' && !invalid.storage.writes.length, 'unknown choices were not safely normalized');
}

function testMotionPreview() {
  const timers = [];
  const window = { setTimeout: (callback) => timers.push(callback), clearTimeout: () => { timers.length = 0; } };
  const runTimers = () => { while (timers.length) timers.shift()(); };

  const keys = [];
  const elements = new Map();

  function get(id) {
    if (elements.has(id)) return elements.get(id);
    const el = new FakeElement(id);
    const classes = new Set();
    el.classList = {
      contains: (name) => classes.has(name),
      toggle: (name, value) => value ? classes.add(name) : classes.delete(name)
    };
    el.toggleAttribute = (name, value) => { el[name] = value; };

    el.setAttribute = (name, value) => { el[name] = value; };

    el.querySelector = get;
    el.querySelectorAll = () => [];
    el.contains = (other) => other === el;
    el.focus = () => { document.activeElement = el; };

    elements.set(id, el);

    return el;
  }

  const document = {
    getElementById: get, querySelector: () => null,
    addEventListener: (type, handler) => { if (type === 'keydown') keys.push(handler); }
  };

  const system = { matches: false, addEventListener() {} };
  const file = path.join(__dirname, '..', 'popup', 'motion-preview.js');
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { document, window, matchMedia: () => system }, { filename: file });
  const chapters = get('demo-chapters');
  const demo = get('demo');
  const toggle = get('preview-chapters');
  const settings = { animations: true, timeReturn: 'both' };
  const escape = () => keys.forEach((fn) => fn({ key: 'Escape', preventDefault() {} }));
  chapters.inert = true;
  window.updateMotionPreview(settings);
  window.updateMotionPreview({ ...settings, timeReturn: 'video' });
  assert(chapters.inert && get('.demo-video .demo-undo').hidden, 'a new placement did not restart the jump');
  runTimers();
  assert(!chapters.inert && !get('.demo-video .demo-undo').hidden && get('demo-time').textContent === '3:58',
    'the jump did not play through to the on-video return');
  escape();
  get('radio').focus();
  window.updateMotionPreview({ ...settings, timeReturn: 'video', animations: false });
  window.updateMotionPreview({ ...settings, timeReturn: 'video' });
  assert(!chapters.inert, 'turning animations back on did not replay the sample');
  escape();
  assert(chapters.inert && !demo.classList.contains('still') && document.activeElement === get('radio'), 'Escape missed the preview or stole the selected radio');
  toggle.dispatch('click');
  chapters.focus();
  system.matches = true;
  escape();
  assert(chapters.inert && demo.classList.contains('still') && document.activeElement === toggle, 'reduced motion or focus failed in the sample');
}

function testSettingsFile() {
  const window = {};
  const file = path.join(__dirname, '..', 'popup', 'transfer.js');
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { window }, { filename: file });
  const { exportSettings, importSettings, settingDifferences, defaults } = window.yugenTransfer;
  const saved = { ...defaults(), startupMode: 'theater', playlistLocation: 'hidden', panelMotion: 'quick', detailsLocation: 'card' };
  const text = exportSettings(saved);
  const parsed = JSON.parse(text);
  assert(parsed.format === 'yugen/settings' && !('panelMotion' in parsed.settings) && !('detailsLocation' in parsed.settings), 'export included retired settings');
  const restored = importSettings(text);
  assert(restored.startupMode === 'theater' && restored.playlistLocation === 'hidden' && settingDifferences(saved, restored) === 0, 'export and import did not round-trip');
  assert(settingDifferences(defaults(), restored) === 2, 'differences miscounted');
  const partial = importSettings(JSON.stringify({ format: 'yugen/settings', version: 1, settings: { hideHeader: false } }));
  assert(partial.hideHeader === false && partial.autoZen === true && partial.animateModes === true, 'a partial file did not fill defaults');
  const still = { ...defaults(), animateModes: false };
  const stillFile = JSON.parse(exportSettings(still));
  assert(stillFile.settings.animateModes === false && importSettings(JSON.stringify(stillFile)).animateModes === false &&
    settingDifferences(defaults(), still) === 1, 'mode changes did not round-trip through a settings file');

  for (const bad of [
    { format: 'x-extension/settings', version: 1, settings: {} },
    { format: 'yugen/settings', version: 2, settings: {} },
    { format: 'yugen/settings', version: 1, settings: { panelMotion: 'quick' } },
    { format: 'yugen/settings', version: 1, settings: { playlistLocation: 'side' } }
  ]) {
    let rejected = false;

    try {
      importSettings(JSON.stringify(bad));
    } catch {
      rejected = true;
    }

    assert(rejected, 'an unsupported settings file was accepted: ' + JSON.stringify(bad));
  }
}

async function main() {
  testMotionPreview();
  testSettingsFile();
  await testMotionChoices();
  testSearchPreview();
  testPreviewPlacement();
  testPreviewIntro();
  await testStartupChoices();
  await testHeaderChoices();
  testOriginalControlCoverage();
  await testPlaylistMigration();
  await testLoadFailureStillBinds();
  await testConcurrentWrites();
  await testRejectedWriteStaysVisible();
  console.log('popup regression: PASS (load fallback; concurrent writes; sticky failure until that key saves)');
}

main().catch((error) => {
  console.error(`popup regression: FAIL: ${error.message}`);
  process.exitCode = 1;
});
