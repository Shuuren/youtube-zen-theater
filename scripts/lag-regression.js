const fs = require('node:fs');

const path = require('node:path');

const vm = require('node:vm');

const manifest = require('../manifest.json');

const source = manifest.content_scripts.find((entry) => entry.js.includes('src/content.js')).js
  .map((file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8')).join('\n');

class FakeClassList {
  constructor() {
    this.values = new Set();
  }

  add(...values) {
    values.forEach((value) => this.values.add(value));
  }

  remove(...values) {
    values.forEach((value) => this.values.delete(value));
  }

  toggle(value, force) {
    const shouldHave = force === undefined ? !this.values.has(value) : force;

    if (shouldHave) this.values.add(value);
    else this.values.delete(value);

    return shouldHave;
  }

  contains(value) {
    return this.values.has(value);
  }

  [Symbol.iterator]() {
    return this.values[Symbol.iterator]();
  }
}

class FakeNodeList {
  constructor(nodes) {
    nodes.forEach((node, index) => {
      this[index] = node;
    });
    this.length = nodes.length;
  }

  [Symbol.iterator]() {
    return Array.from({ length: this.length }, (_, index) => this[index])[Symbol.iterator]();
  }
}

class FakeNode {
  constructor(nodeType) {
    this.nodeType = nodeType;
    this.parentElement = null;
    this.childNodes = [];
    this.listeners = new Map();
  }

  addEventListener(type, listener) {
    const listeners = this.listeners.get(type) || [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }

  removeEventListener(type, listener) {
    const listeners = this.listeners.get(type) || [];
    this.listeners.set(
      type,
      listeners.filter((candidate) => candidate !== listener)
    );
  }

  dispatchEvent(event) {
    for (const listener of this.listeners.get(event.type) || []) {
      if (!(event instanceof Event)) event.currentTarget = this;
      listener(event);
    }

    return true;
  }

  append(...nodes) {
    nodes.forEach((node) => {
      if (!(node instanceof FakeNode)) node = new FakeText(String(node));
      node.parentElement = this;
      node.ownerDocument = this.ownerDocument || (this.nodeType === 9 ? this : null);
      this.childNodes.push(node);
      emitMutation({
        type: 'childList',
        target: this,
        addedNodes: new FakeNodeList([node]),
        removedNodes: new FakeNodeList([])
      });
    });
  }

  prepend(...nodes) {
    nodes.reverse().forEach((node) => {
      node.parentElement = this;
      node.ownerDocument = this.ownerDocument || (this.nodeType === 9 ? this : null);
      this.childNodes.unshift(node);
      emitMutation({
        type: 'childList',
        target: this,
        addedNodes: new FakeNodeList([node]),
        removedNodes: new FakeNodeList([])
      });
    });
  }

  before(...nodes) {
    const parent = this.parentElement;
    const position = parent.childNodes.indexOf(this);
    parent.childNodes.splice(position, 0, ...nodes);

    for (const node of nodes) {
      node.parentElement = parent;
      node.ownerDocument = this.ownerDocument;
    }
  }

  remove() {
    if (!this.parentElement) return;
    const parent = this.parentElement;
    const index = parent.childNodes.indexOf(this);

    if (index >= 0) parent.childNodes.splice(index, 1);
    this.parentElement = null;
    emitMutation({
      type: 'childList',
      target: parent,
      addedNodes: new FakeNodeList([]),
      removedNodes: new FakeNodeList([this])
    });
  }

  get isConnected() {
    let node = this;

    while (node?.parentElement) node = node.parentElement;

    return node?.nodeType === 9 || node?.tagName === 'HTML';
  }

  contains(node) {
    return Boolean(node && (node === this || this.contains(node.parentElement)));
  }

  get textContent() {
    return this.childNodes.map((node) => node.textContent || '').join('');
  }

  set textContent(value) {
    const removedNodes = this.childNodes.splice(0);
    removedNodes.forEach((node) => {
      node.parentElement = null;
    });

    if (removedNodes.length > 0) {
      emitMutation({
        type: 'childList',
        target: this,
        addedNodes: new FakeNodeList([]),
        removedNodes: new FakeNodeList(removedNodes)
      });
    }

    if (value !== '') {
      const text = new FakeText(value);
      text.parentElement = this;
      this.childNodes.push(text);
      emitMutation({
        type: 'childList',
        target: this,
        addedNodes: new FakeNodeList([text]),
        removedNodes: new FakeNodeList([])
      });
    }
  }

  descendants() {
    return this.childNodes.flatMap((node) => [node, ...node.descendants()]);
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  querySelectorAll(selector) {
    return this.descendants().filter((node) => node.nodeType === 1 && matchesSelector(node, selector));
  }

  matches(selector) {
    return matchesSelector(this, selector);
  }

  closest(selector) {
    let node = this;

    while (node?.nodeType === 1) {
      if (node.matches(selector)) return node;
      node = node.parentElement;
    }

    return null;
  }
}

class FakeText extends FakeNode {
  constructor(value) {
    super(3);
    this.value = value;
  }

  get textContent() {
    return this.value;
  }

  set textContent(value) {
    this.value = value;
  }

  descendants() {
    return [];
  }
}

class FakeKeyframeEffect {
  constructor(target, frames) {
    this.target = target;
    this.frames = frames;
  }

  setKeyframes(frames) {
    this.frames = frames;
  }
}

class FakeElement extends FakeNode {
  constructor(tagName) {
    super(1);
    this.tagName = tagName.toUpperCase();
    this.attributes = new Map();
    this.classList = new FakeClassList();
    this.dataset = {};
    this.style = {
      getPropertyValue(key) { return this[key] || ''; },
      setProperty(key, value) { this[key] = value; },
      removeProperty(key) { delete this[key]; }
    };
    this.shadowRoot = null;
    this.scrollHeight = 0;
    this.clientHeight = 0;
    this.scrollTop = 0;
    this.scrollLeft = 0;
    this.isContentEditable = false;
  }

  animate(keyframes, options = {}) {
    const clock = this.ownerDocument.clock;
    const duration = Number(options.duration);
    let started = clock.now;
    let timer = 0;
    let reversed = false;
    let pausedAt = 0;

    const animation = {
      effect: new FakeKeyframeEffect(this, keyframes),
      options,
      onfinish: null,
      playState: 'running',
      get canceled() { return this.playState === 'idle'; },
      get keyframes() { return this.effect.frames; },
      get currentTime() {
        if (this.playState === 'paused') return pausedAt;
        const elapsed = Math.min(duration, clock.now - started);

        return this.canceled ? null : reversed ? duration - elapsed : elapsed;
      },
      set currentTime(value) {
        const elapsed = reversed ? duration - value : value;
        started = clock.now - elapsed;
        clock.clearTimeout(timer);
        timer = clock.setTimeout(() => {
          this.playState = 'finished';
          this.onfinish?.();
        }, duration - elapsed);
      },
      pause() {
        pausedAt = this.currentTime;
        clock.clearTimeout(timer);
        this.playState = 'paused';
      },
      play() {
        if (this.playState !== 'paused') return;
        this.playState = 'running';
        this.currentTime = pausedAt;
      },
      reverse() {
        const at = this.currentTime;
        reversed = !reversed;
        this.currentTime = at;
      },
      cancel() {
        this.playState = 'idle';
        clock.clearTimeout(timer);
      }
    };

    animation.effect.getComputedTiming = () => ({ progress: animation.currentTime / duration });
    animation.currentTime = 0;
    this.lastAnimation = animation;

    return animation;
  }

  getBoundingClientRect() {
    return { left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 };
  }

  click() {
    this.dispatchEvent({
      type: 'click',
      detail: 1,
      target: this,
      preventDefault() {},
      stopPropagation() {},
      stopImmediatePropagation() {}
    });
  }

  focus() {
    this.focused = true;
    let root = this;

    while (root.parentElement) root = root.parentElement;

    if (root.nodeType === 9) root.activeElement = this;
  }

  blur() {
    this.focused = false;
    let root = this;

    while (root.parentElement) root = root.parentElement;

    if (root.activeElement === this) root.activeElement = root.body;
  }

  setAttribute(name, value) {
    const stringValue = String(value);

    if (this.attributes.get(name) === stringValue) return;
    this.attributes.set(name, stringValue);

    if (name === 'class') {
      this.classList = new FakeClassList();
      stringValue
        .split(/\s+/)
        .filter(Boolean)
        .forEach((className) => this.classList.add(className));
    }

    emitMutation({ type: 'attributes', target: this, attributeName: name });
  }

  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }

  hasAttribute(name) {
    return this.attributes.has(name);
  }

  removeAttribute(name) {
    if (!this.attributes.delete(name)) return;
    emitMutation({ type: 'attributes', target: this, attributeName: name });
  }

  get id() {
    return this.getAttribute('id') || '';
  }

  set id(value) {
    this.setAttribute('id', value);
  }

  get className() {
    return [...this.classList].join(' ');
  }

  set className(value) {
    this.setAttribute('class', value);
  }
}

class ForeignElement extends FakeNode {
  constructor(tagName) {
    super(1);
    this.tagName = tagName.toUpperCase();
    this.attributes = new Map();
    this.classList = new FakeClassList();
    this.shadowRoot = null;
    this.style = {};
  }

  getBoundingClientRect() {
    return { left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 };
  }

  click() {
    this.dispatchEvent({
      type: 'click',
      detail: 1,
      target: this,
      preventDefault() {},
      stopPropagation() {},
      stopImmediatePropagation() {}
    });
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value));
    emitMutation({ type: 'attributes', target: this, attributeName: name });
  }

  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }

  hasAttribute(name) {
    return this.attributes.has(name);
  }

  removeAttribute(name) {
    if (!this.attributes.delete(name)) return;
    emitMutation({ type: 'attributes', target: this, attributeName: name });
  }

  get id() {
    return this.getAttribute('id') || '';
  }
}

// What a new harness page starts with. YouTube's own theater is on (wide=1),
// as the default watch surface is in theater.
const harnessSeed = { cookie: 'wide=1', local: {} };

class FakeDocument extends FakeNode {
  constructor() {
    super(9);
    this.cookieJar = new Map(harnessSeed.cookie.split('; ').filter(Boolean).map((pair) => pair.split('=')));
    this.cookieWrites = [];
    this.documentElement = new FakeElement('html');
    this.documentElement.parentElement = this;
    this.documentElement.ownerDocument = this;
    this.body = new FakeElement('body');
    this.body.ownerDocument = this;
    this.documentElement.append(this.body);
    this.activeElement = this.body;
    this.hidden = false;
  }

  get cookie() {
    return [...this.cookieJar].map(([name, value]) => `${name}=${value}`).join('; ');
  }

  set cookie(text) {
    this.cookieWrites.push(text);
    const [pair, ...attributes] = text.split('; ');
    const [name, value] = pair.split('=');

    if (attributes.includes('max-age=0')) this.cookieJar.delete(name);
    else this.cookieJar.set(name, value);
  }

  createElement(tagName) {
    const element = new FakeElement(tagName);
    element.ownerDocument = this;

    return element;
  }

  elementFromPoint() {
    return this.body;
  }

  elementsFromPoint(x, y) {
    return [this.elementFromPoint(x, y)];
  }

  querySelector(selector) {
    if (matchesSelector(this.documentElement, selector)) return this.documentElement;

    return this.documentElement.querySelector(selector);
  }

  querySelectorAll(selector) {
    const rootMatch = matchesSelector(this.documentElement, selector) ? [this.documentElement] : [];

    return [...rootMatch, ...this.documentElement.querySelectorAll(selector)];
  }

  addEventListener(type, listener) {
    super.addEventListener(type, listener);
  }
}

function splitSelectors(selector) {
  return selector
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

function matchesSimple(element, selector) {
  if (selector === ':hover') return Boolean(element.hovered);

  if (selector === ':focus-visible') return Boolean(element.focusVisible);

  const withoutNot = selector.replace(/:not\(([^)]+)\)/g, (_, excluded) => {
    element.__excludedSelector = excluded;

    return '';
  });

  if (element.__excludedSelector) {
    const excluded = element.__excludedSelector;
    delete element.__excludedSelector;

    if (matchesSimple(element, excluded)) return false;
  }

  const tag = withoutNot.match(/^[a-z][\w-]*/i)?.[0];

  if (tag && element.tagName.toLowerCase() !== tag.toLowerCase()) return false;
  const id = withoutNot.match(/#([\w-]+)/)?.[1];

  if (id && element.id !== id) return false;
  const classes = [...withoutNot.matchAll(/\.([\w-]+)/g)].map((match) => match[1]);

  if (classes.some((className) => !element.classList.contains(className))) return false;

  for (const [, name, operator, rawValue] of withoutNot.matchAll(/\[([\w-]+)(?:([*^$|~]?=)["']?([^\]"']+)["']?)?\]/g)) {
    if (!element.hasAttribute(name)) return false;

    if (operator) {
      const value = element.getAttribute(name);

      if (operator === '=' && value !== rawValue) return false;

      if (operator === '*=' && !value.includes(rawValue)) return false;
    }
  }

  return true;
}

function matchesSelector(element, selector) {
  return splitSelectors(selector).some((alternative) => {
    const parts = alternative.match(/(?:\[[^\]]+\]|[^\s[]+)+/g) || [];
    let candidate = element;

    for (let index = parts.length - 1; index >= 0; index -= 1) {
      if (!candidate || !matchesSimple(candidate, parts[index])) return false;

      if (index > 0) candidate = candidate.parentElement;
    }

    return true;
  });
}

const observers = new Set();

let pendingRecords = [];

let deliveryQueued = false;

function emitMutation(record) {
  pendingRecords.push(record);

  if (deliveryQueued) return;
  deliveryQueued = true;
  queueMicrotask(() => {
    deliveryQueued = false;
    const records = pendingRecords;
    pendingRecords = [];

    for (const observer of observers) {
      const relevant = records.filter((record) => observer.accepts(record));

      if (relevant.length > 0) observer.callback(relevant);
    }
  });
}

class FakeMutationObserver {
  constructor(callback) {
    this.callback = callback;
    this.registrations = new Map();
  }

  observe(root, options) {
    this.registrations.set(root, options);
    observers.add(this);
  }

  disconnect() {
    this.registrations.clear();
    observers.delete(this);
  }

  accepts(record) {
    for (let node = record.target; node; node = node.parentElement) {
      const options = this.registrations.get(node);

      if (!options || (node !== record.target && !options.subtree)) continue;

      if (record.type === 'childList' && options.childList) return true;

      if (record.type === 'attributes' && options.attributes &&
        (!options.attributeFilter || options.attributeFilter.includes(record.attributeName))) return true;
    }

    return false;
  }
}

class FakeClock {
  constructor() {
    this.now = 0;
    this.nextId = 1;
    this.timers = new Map();
  }

  setTimeout(callback, delay = 0) {
    const id = this.nextId;
    this.nextId += 1;
    this.timers.set(id, { callback, due: this.now + Math.max(0, delay) });

    return id;
  }

  clearTimeout(id) {
    this.timers.delete(id);
  }

  advance(milliseconds) {
    const target = this.now + milliseconds;

    while (true) {
      const next = [...this.timers.entries()]
        .filter(([, timer]) => timer.due <= target)
        .sort((left, right) => left[1].due - right[1].due)[0];

      if (!next) break;
      this.timers.delete(next[0]);
      this.now = next[1].due;
      next[1].callback();
    }

    this.now = target;
  }

  pendingCount() {
    return this.timers.size;
  }
}

function createStorage(initialSettings, shouldRejectGet = false) {
  const listeners = [];
  const writes = [];

  const storage = {
    sync: {
      get(defaults) {
        if (shouldRejectGet) {
          return Promise.reject(new Error('storage read failed'));
        }

        return Promise.resolve({ ...defaults, ...initialSettings });
      },
      set(values) {
        writes.push(values);

        return Promise.resolve();
      }
    },
    // The temporary Mode timing (test) lives in local storage.
    local: {
      writes: [],
      removed: [],
      values: { ...harnessSeed.local },
      get(key) {
        return Promise.resolve(Object.hasOwn(this.values, key) ? { [key]: this.values[key] } : {});
      },
      set(values) {
        this.writes.push(values);
        Object.assign(this.values, values);

        return Promise.resolve();
      },
      remove(key) {
        this.removed.push(key);
        delete this.values[key];

        return Promise.resolve();
      }
    },
    onChanged: {
      addListener(listener) {
        listeners.push(listener);
      }
    },
    writes,
    emit(changes, area = 'sync') {
      for (const listener of listeners) {
        listener(changes, area);
      }
    }
  };

  return storage;
}

async function flushMicrotasks() {
  await Promise.resolve();
  await Promise.resolve();
}

async function createHarness(initialSettings = {}, shouldRejectGet = false, beforeTimers = false) {
  observers.clear();
  pendingRecords = [];
  deliveryQueued = false;
  const clock = new FakeClock();
  const document = new FakeDocument();
  document.clock = clock;
  const windowListeners = new Map();
  const storage = createStorage(initialSettings, shouldRejectGet);
  let animationFrameRequests = 0;
  let scrollYValue = 0;
  let scrollYReadLog = null;
  let computedStyleCalls = 0;

  const location = {
    href: 'https://www.youtube.com/watch?v=lag-check',
    pathname: '/watch',
    search: '?v=lag-check'
  };

  const RealDate = Date;

  class HarnessDate extends RealDate {
    static now() {
      return clock.now;
    }
  }

  const motion = { matches: false };

  const sandbox = {
    console,
    document,
    Element: FakeElement,
    KeyframeEffect: FakeKeyframeEffect,
    HTMLElement: FakeElement,
    HTMLIFrameElement: FakeElement,
    HTMLVideoElement: FakeElement,
    CustomEvent,
    matchMedia: () => motion,
    MutationObserver: FakeMutationObserver,
    URLSearchParams,
    location,
    chrome: { storage },
    getComputedStyle: (element) => {
      computedStyleCalls += 1;

      // zen.css hides the list while this class is on.
      const hiddenList = element?.tagName?.toLowerCase() === 'ytd-playlist-panel-renderer' &&
        document.documentElement.classList.contains('ytzt-playlist-hidden');

      return {
        display: hiddenList || element?.hasAttribute?.('hidden') ? 'none' : element?.style?.display || 'block',
        visibility: element?.style?.visibility || 'visible',
        getPropertyValue: () => ''
      };
    },
    requestAnimationFrame: (callback) => {
      animationFrameRequests += 1;

      return clock.setTimeout(() => callback(clock.now), document.documentElement.classList.contains('ytzt-sliding-header') ? 16 : 0);
    },
    cancelAnimationFrame: (id) => {
      clock.clearTimeout(id);
    },
    performance: { now: () => clock.now },
    Date: HarnessDate,
    setTimeout: clock.setTimeout.bind(clock),
    clearTimeout: clock.clearTimeout.bind(clock),
    queueMicrotask,
    get scrollY() {
      scrollYReadLog?.();

      return scrollYValue;
    },
    set scrollY(value) {
      scrollYValue = value;
    },
    scrollTo: ({ top = 0 }) => { scrollYValue = top; },
    innerWidth: 1280,
    innerHeight: 800,
    addEventListener: (type, listener) => {
      const listeners = windowListeners.get(type) || [];
      listeners.push(listener);
      windowListeners.set(type, listeners);
    }
  };

  sandbox.Event = Event;
  sandbox.dispatchEvent = (event) => {
    for (const listener of windowListeners.get(event.type) || []) listener(event);
  };

  sandbox.window = sandbox;
  sandbox.navigation = { addEventListener: sandbox.addEventListener };
  vm.runInNewContext(source, sandbox, { filename: 'src/content.js' });

  const harness = {
    clock,
    document,
    location,
    storage,
    motion,
    setWidth(width) { sandbox.innerWidth = width; },
    windowListeners,
    get pageScrollY() { return scrollYValue; },
    setPageScroll(top) { scrollYValue = top; },
    setScrollYObserver(observer) { scrollYReadLog = observer; },
    get computedStyleCalls() { return computedStyleCalls; },
    get animationFrameRequests() {
      return animationFrameRequests;
    },
    dispatch(type, options = {}) {
      const target = options.target || document.body;

      const event = {
        type,
        target,
        relatedTarget: options.relatedTarget ?? null,
        key: options.key || 't',
        code: options.code || 'KeyT',
        detail: options.detail ?? 0,
        button: options.button ?? 0,
        buttons: options.buttons ?? 0,
        isComposing: options.isComposing === true,
        repeat: options.repeat === true,
        isTrusted: options.isTrusted === true,
        defaultPrevented: false,
        metaKey: options.metaKey === true,
        ctrlKey: options.ctrlKey === true,
        altKey: options.altKey === true,
        shiftKey: options.shiftKey === true,
        deltaY: options.deltaY ?? 0,
        deltaX: options.deltaX ?? 0,
        deltaMode: options.deltaMode ?? 0,
        clientX: options.clientX ?? 1279,
        clientY: options.clientY ?? 200,
        composedPath: () => options.path || [target],
        preventDefault() {
          this.defaultPrevented = true;
        },
        stopPropagation() {
          this.propagationStopped = true;
        },
        stopImmediatePropagation() {
          this.immediatePropagationStopped = true;
        }
      };

      for (const listener of windowListeners.get(type) || []) {
        listener(event, true);
      }

      document.dispatchEvent(event);

      return event;
    },
    async settle(milliseconds = 0) {
      await flushMicrotasks();
      clock.advance(milliseconds);
      await flushMicrotasks();
      clock.advance(0);
      await flushMicrotasks();
    }
  };

  if (beforeTimers) await flushMicrotasks();
  else await harness.settle();

  return harness;
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function hasClass(harness, className) {
  return harness.document.documentElement.classList.contains(className);
}

async function testStartupAndShortcut() {
  const rejected = await createHarness({}, true);
  const rejectedEvent = rejected.dispatch('keydown');
  await rejected.settle();
  assert(!hasClass(rejected, 'ytzt-watch-page'), 'startup read rejection did not bind shortcut events');
  assert(rejectedEvent.defaultPrevented, 'bound shortcut did not prevent YouTube after read rejection');

  const harness = await createHarness({ hideLiveChat: false });
  assert(hasClass(harness, 'ytzt-watch-page'), 'Auto Zen did not activate on a watch page');
  harness.dispatch('keydown');
  await harness.settle();
  assert(!hasClass(harness, 'ytzt-watch-page'), 'T keydown did not toggle exactly once');
  harness.dispatch('keypress');
  harness.dispatch('keyup');
  await harness.settle();
  assert(!hasClass(harness, 'ytzt-watch-page'), 'T keypress/keyup toggled a second time');

  harness.clock.advance(400);
  harness.dispatch('keydown', { repeat: true });
  await harness.settle();
  assert(!hasClass(harness, 'ytzt-watch-page'), 'held T repeat toggled Zen');
  harness.dispatch('keyup');
  harness.dispatch('keydown');
  await harness.settle();
  assert(hasClass(harness, 'ytzt-watch-page'), 'rapid independent T press was suppressed');
  harness.dispatch('keyup');

  const editable = harness.document.createElement('input');
  harness.document.body.append(editable);
  const editableEvent = harness.dispatch('keydown', { target: editable, path: [editable] });
  await harness.settle();
  assert(hasClass(harness, 'ytzt-watch-page'), 'editable T keydown toggled Zen');
  assert(!editableEvent.defaultPrevented, 'editable T keydown was intercepted');

  const modifierEvent = harness.dispatch('keydown', { ctrlKey: true });
  await harness.settle();
  assert(hasClass(harness, 'ytzt-watch-page') && !modifierEvent.defaultPrevented, 'modified T keydown was intercepted');

  harness.location.pathname = '/feed';
  harness.location.href = 'https://www.youtube.com/feed';
  const routeEvent = harness.dispatch('keydown');
  assert(!routeEvent.defaultPrevented, 'non-watch T keydown was intercepted');
}

async function testStartupAndShortcutChoices() {
  const harness = await createHarness({ hideLiveChat: false, zenShortcut: 'shift-t' });
  const plain = harness.dispatch('keydown');
  harness.dispatch('keyup');
  await harness.settle(1000);
  // T is the theater key here: from Yūgen mode it steps back to theater.
  assert(plain.defaultPrevented, 'plain T did not step back from Yūgen mode');
  assert(!hasClass(harness, 'ytzt-watch-page'), 'plain T left Zen active');
  harness.dispatch('ytd-player-updated');
  await harness.settle(1000);
  assert(!hasClass(harness, 'ytzt-watch-page'), 'player update overrode the native T choice');
  const shifted = harness.dispatch('keydown', { shiftKey: true });
  harness.dispatch('keypress', { shiftKey: true });
  harness.dispatch('keyup');
  await harness.settle();
  assert(shifted.defaultPrevented && hasClass(harness, 'ytzt-watch-page'), 'Shift+T did not toggle Zen once');
  harness.dispatch('keydown', { shiftKey: true });
  harness.dispatch('keyup');
  await harness.settle();
  assert(!hasClass(harness, 'ytzt-watch-page'), 'releasing Shift before T left shortcut latched');
  // Outside Yūgen mode, with no size button to animate, T stays YouTube's.
  const nativeT = harness.dispatch('keydown');
  harness.dispatch('keyup');
  await harness.settle();
  assert(!nativeT.defaultPrevented && !hasClass(harness, 'ytzt-watch-page'), 'the theater key took T from YouTube');

  const native = await createHarness({ startupMode: 'theater', hideLiveChat: false });
  const flexy = native.document.createElement('ytd-watch-flexy');
  const button = native.document.createElement('button');
  button.classList.add('ytp-size-button');
  button.setAttribute('aria-label', 'Theater mode (t)');
  let clicks = 0;
  button.addEventListener('click', () => {
    clicks += 1;
    flexy.setAttribute('theater', '');
  });
  flexy.append(button);
  native.document.body.append(flexy);
  native.dispatch('ytd-player-updated');
  await native.settle(1000);
  native.dispatch('ytd-player-updated');
  await native.settle(200);
  assert(flexy.hasAttribute('theater') && clicks === 1, 'native theater did not start exactly once');
  assert(!hasClass(native, 'ytzt-watch-page'), 'native startup applied Zen layout');
  flexy.removeAttribute('theater');
  native.dispatch('ytd-player-updated');
  await native.settle(1000);
  assert(clicks === 1, 'native startup kept forcing theater after the user left it');
  native.location.href = 'https://www.youtube.com/watch?v=next-native-video';
  native.dispatch('yt-navigate-finish');
  await native.settle(1000);
  assert(clicks === 2 && flexy.hasAttribute('theater'), 'new-video navigation did not reapply native startup');
  const off = await createHarness({ autoZen: false, startupMode: 'theater' });
  assert(!hasClass(off, 'ytzt-watch-page'), 'disabled automatic startup enabled Zen');
}

async function testDelayedTheaterStart() {
  for (const outcome of ['delayed', 'unavailable', 'manual', 'answered']) {
    const harness = await createHarness({ startupMode: 'theater' });
    const flexy = harness.document.createElement('ytd-watch-flexy');
    const button = harness.document.createElement('button');
    button.className = 'ytp-size-button';
    button.setAttribute('aria-label', 'Modo cine (t)');
    let clicks = 0;
    button.addEventListener('click', () => {
      clicks++;

      if (outcome === 'delayed' && clicks === 2) flexy.setAttribute('theater', '');

      // YouTube answers with its own transition but applies theater late.
      if (outcome === 'answered' && clicks === 1) harness.dispatch('ytzt-mode-request');
    });
    flexy.append(button);
    harness.document.body.append(flexy);
    await harness.settle();
    assert(clicks === 1, 'late theater button was ignored');

    if (outcome === 'manual') {
      const manual = harness.dispatch('click', { target: button, isTrusted: true });
      assert(!manual.defaultPrevented, 'user theater control was intercepted');
    }

    if (outcome === 'answered') {
      await harness.settle(2500);
      assert(clicks === 1, 'auto theater clicked again while YouTube was applying theater');
      flexy.setAttribute('theater', '');
    }

    await harness.settle(3000);
    harness.dispatch('yt-page-data-updated');
    await harness.settle(3000);
    assert(clicks === ({ delayed: 2, unavailable: 3, manual: 1, answered: 1 })[outcome], 'unexpected theater retries after ' + outcome);
    assert(!hasClass(harness, 'ytzt-watch-page'), 'native startup used Zen sizing');
  }

  // A saved "shortcut off" from older builds no longer strands Yūgen mode.
  const legacy = await createHarness({ shortcutEnabled: false, autoZen: false });
  const legacyKey = legacy.dispatch('keydown');
  legacy.dispatch('keyup');
  await legacy.settle();
  assert(legacyKey.defaultPrevented && hasClass(legacy, 'ytzt-watch-page'), 'an old off switch kept T from Yūgen mode');
}

async function testAutoZenNavigation() {
  const harness = await createHarness({ hideLiveChat: false });
  harness.dispatch('keydown');
  harness.dispatch('keyup');
  await harness.settle();
  assert(!hasClass(harness, 'ytzt-watch-page'), 'setup toggle did not disable Zen');

  harness.location.href = 'https://www.youtube.com/watch?v=lag-check#comments';
  harness.dispatch('yt-navigate-finish');
  await harness.settle(1000);
  assert(!hasClass(harness, 'ytzt-watch-page'), 'same-video navigation re-enabled Zen');

  harness.location.href = 'https://www.youtube.com/watch?v=new-video';
  harness.location.search = '?v=new-video';
  harness.dispatch('yt-navigate-finish');
  await harness.settle(1000);
  assert(hasClass(harness, 'ytzt-watch-page'), 'new-video navigation did not re-enable Auto Zen');
}

async function testFirstWatchFrame() {
  for (const settings of [{}, { startupMode: 'theater' }, { autoZen: false }]) {
    const harness = await createHarness({ ...settings, hideLiveChat: false }, false, true);
    const automatic = !settings.startupMode && settings.autoZen !== false;
    assert(hasClass(harness, 'ytzt-watch-page') === automatic, 'direct link waited for a timer or ignored startup preferences');

    for (const event of ['currententrychange', 'yt-page-type-changed', 'yt-page-data-fetched', 'yt-navigate-finish']) {
      Object.assign(harness.location, { pathname: '/', href: 'https://www.youtube.com/', search: '' });
      harness.dispatch('currententrychange');
      assert(!hasClass(harness, 'ytzt-watch-page'), 'Zen leaked onto the home feed');
      harness.dispatch('yt-navigate-start');
      assert(!hasClass(harness, 'ytzt-watch-page'), 'uncommitted navigation changed the current page');
      Object.assign(harness.location, { pathname: '/watch', href: 'https://www.youtube.com/watch?v=next', search: '?v=next' });
      harness.dispatch(event);
      harness.dispatch('ytd-player-updated');
      assert(hasClass(harness, 'ytzt-watch-page') === automatic, `${event} missed the first watch layout`);
      await harness.settle(1000);
      assert(hasClass(harness, 'ytzt-watch-page') === automatic, 'late page events changed the first layout');
    }
  }
}

function appendChatSurface(harness) {
  const flexy = harness.document.createElement('ytd-watch-flexy');
  flexy.setAttribute('theater', '');
  harness.document.body.append(flexy);
  const frame = harness.document.createElement('ytd-live-chat-frame');
  frame.setAttribute('id', 'chat');
  flexy.append(frame);
  const closeContainer = harness.document.createElement('div');
  closeContainer.setAttribute('id', 'show-hide-button');
  frame.append(closeContainer);

  return { flexy, frame, closeContainer };
}

function appendChatControl(surface, label, onClick) {
  const closeButton = surface.frame.ownerDocument?.createElement('button') || new FakeElement('button');
  closeButton.setAttribute('aria-label', label);
  closeButton.addEventListener('click', onClick);
  surface.closeContainer.append(closeButton);

  return closeButton;
}

async function testLiveChatBoundaries() {
  const harness = await createHarness({ hideLiveChat: true });
  const surface = appendChatSurface(harness);
  await harness.settle(2200);
  const unrelatedButton = harness.document.createElement('button');
  unrelatedButton.setAttribute('aria-label', 'Close');
  let unrelatedClicks = 0;
  unrelatedButton.addEventListener('click', () => {
    unrelatedClicks += 1;
  });
  surface.frame.append(unrelatedButton);
  await harness.settle(1000);
  assert(unrelatedClicks === 0, 'generic unrelated chat control was clicked');

  let closeClicks = 0;
  const closeButton = harness.document.createElement('button');
  closeButton.setAttribute('aria-label', 'Hide chat');
  closeButton.addEventListener('click', () => {
    closeClicks += 1;
    surface.frame.setAttribute('collapsed', '');
  });
  surface.closeContainer.append(closeButton);
  await harness.settle(300);
  assert(closeClicks === 1, 'late semantic chat control was not clicked');
  await harness.settle(1000);
  assert(harness.clock.pendingCount() === 0, 'chat lookup timer leaked after close');

  for (let index = 0; index < 5; index += 1) {
    surface.frame.append(harness.document.createElement('div'));
  }

  await flushMicrotasks();
  assert(harness.clock.pendingCount() === 0, 'collapsed chat churn rescheduled a lookup timer');

  surface.frame.remove();
  const replacementFrame = harness.document.createElement('ytd-live-chat-frame');
  replacementFrame.setAttribute('id', 'chat');
  surface.flexy.append(replacementFrame);
  const replacementContainer = harness.document.createElement('div');
  replacementContainer.setAttribute('id', 'show-hide-button');
  replacementFrame.append(replacementContainer);
  const replacement = { flexy: surface.flexy, frame: replacementFrame, closeContainer: replacementContainer };
  let replacementClicks = 0;
  const replacementButton = harness.document.createElement('button');
  replacementButton.setAttribute('aria-label', 'Close chat');
  replacementButton.addEventListener('click', () => {
    replacementClicks += 1;
    replacement.frame.setAttribute('collapsed', '');
  });
  replacement.closeContainer.append(replacementButton);
  await harness.settle(400);
  assert(
    replacementClicks === 1,
    `frame replacement did not restart bounded chat handling: clicks=${replacementClicks}, collapsed=${replacement.frame.hasAttribute('collapsed')}, pending=${harness.clock.pendingCount()}`
  );

  const pendingHarness = await createHarness({ hideLiveChat: true });
  const pendingSurface = appendChatSurface(pendingHarness);
  await pendingHarness.settle(2200);
  appendChatControl(pendingSurface, 'Hide chat', () => {});
  await flushMicrotasks();
  assert(pendingHarness.clock.pendingCount() > 0, 'replacement fixture did not create an old pending lookup');
  pendingSurface.frame.remove();
  const pendingReplacementFrame = pendingHarness.document.createElement('ytd-live-chat-frame');
  pendingReplacementFrame.setAttribute('id', 'chat');
  pendingSurface.flexy.append(pendingReplacementFrame);
  const pendingReplacementContainer = pendingHarness.document.createElement('div');
  pendingReplacementContainer.setAttribute('id', 'show-hide-button');
  pendingReplacementFrame.append(pendingReplacementContainer);
  let pendingReplacementClicks = 0;
  const pendingReplacementButton = pendingHarness.document.createElement('button');
  pendingReplacementButton.setAttribute('aria-label', 'Hide chat');
  pendingReplacementButton.addEventListener('click', () => {
    pendingReplacementClicks += 1;
    pendingReplacementFrame.setAttribute('collapsed', '');
  });
  pendingReplacementContainer.append(pendingReplacementButton);
  await pendingHarness.settle(1200);
  await pendingHarness.settle(1000);
  assert(pendingReplacementClicks === 1, 'replacement frame did not get a fresh schedule after old timer cancellation');
  assert(pendingHarness.clock.pendingCount() === 0, 'replacement lifecycle left a pending timer');

  const collapseHarness = await createHarness({ hideLiveChat: true });
  const collapseSurface = appendChatSurface(collapseHarness);
  await collapseHarness.settle(2200);
  collapseSurface.closeContainer.append(collapseHarness.document.createElement('div'));
  await flushMicrotasks();
  assert(collapseHarness.clock.pendingCount() > 0, 'collapse fixture did not queue a lookup');
  collapseSurface.frame.setAttribute('collapsed', '');
  await collapseHarness.settle();
  assert(collapseHarness.clock.pendingCount() === 0, 'collapse mutation left its queued retry timer pending');

  let collapseClicks = 0;

  appendChatControl(collapseSurface, 'Hide chat', () => {
    collapseClicks += 1;
    collapseSurface.frame.setAttribute('collapsed', '');
  });

  collapseSurface.frame.removeAttribute('collapsed');
  await collapseHarness.settle(1200);
  assert(collapseClicks === 1, 'reopening a collapsed frame did not start a fresh retry lifecycle');
  assert(collapseHarness.clock.pendingCount() === 0, 'reopened chat left a retry timer pending');

  const candidateHarness = await createHarness({ hideLiveChat: true });
  const candidateSurface = appendChatSurface(candidateHarness);
  await candidateHarness.settle(2200);
  const disabledCandidate = candidateHarness.document.createElement('button');
  disabledCandidate.setAttribute('aria-label', 'Hide chat');
  disabledCandidate.setAttribute('disabled', '');
  candidateSurface.closeContainer.append(disabledCandidate);
  let localizedClicks = 0;
  const localizedButton = candidateHarness.document.createElement('button');
  localizedButton.setAttribute('aria-label', 'Ocultar chat');
  localizedButton.addEventListener('click', () => {
    localizedClicks += 1;
    candidateSurface.frame.setAttribute('collapsed', '');
  });
  candidateSurface.closeContainer.append(localizedButton);
  await candidateHarness.settle(1200);
  await candidateHarness.settle(1000);
  assert(localizedClicks === 1, 'valid localized control was blocked by disabled structural candidate');
  assert(candidateHarness.clock.pendingCount() === 0, 'candidate validation left a timer pending');

  const disabledRecoveryHarness = await createHarness({ hideLiveChat: true });
  const disabledRecoverySurface = appendChatSurface(disabledRecoveryHarness);
  let disabledRecoveryClicks = 0;

  const disabledRecoveryButton = appendChatControl(disabledRecoverySurface, 'Hide chat', () => {
    disabledRecoveryClicks += 1;
    disabledRecoverySurface.frame.setAttribute('collapsed', '');
  });

  disabledRecoveryButton.setAttribute('disabled', '');
  await disabledRecoveryHarness.settle(2200);
  assert(disabledRecoveryClicks === 0, 'disabled chat control was selected before recovery');
  disabledRecoveryButton.removeAttribute('disabled');
  await disabledRecoveryHarness.settle(1200);
  assert(disabledRecoveryClicks === 1, 'disabled chat control did not restart after becoming enabled');
  assert(disabledRecoveryHarness.clock.pendingCount() === 0, 'disabled-control recovery left a timer pending');

  const stubbornHarness = await createHarness({ hideLiveChat: true });
  const stubbornSurface = appendChatSurface(stubbornHarness);
  await stubbornHarness.settle(2200);
  const hiddenCandidate = stubbornHarness.document.createElement('button');
  hiddenCandidate.setAttribute('aria-label', 'Hide chat');
  hiddenCandidate.setAttribute('hidden', '');
  stubbornSurface.closeContainer.append(hiddenCandidate);
  let stubbornClicks = 0;
  const stubbornButton = stubbornHarness.document.createElement('button');
  stubbornButton.setAttribute('aria-label', 'Hide chat');
  stubbornButton.addEventListener('click', () => {
    stubbornClicks += 1;
  });
  stubbornSurface.closeContainer.append(stubbornButton);
  await stubbornHarness.settle(5000);
  assert(stubbornClicks === 1, `non-collapsing close control was clicked again: ${stubbornClicks}`);
  assert(stubbornHarness.clock.pendingCount() === 0, 'non-collapsing chat control leaked a retry timer');

  const visibilityHarness = await createHarness({ hideLiveChat: true });
  const visibilitySurface = appendChatSurface(visibilityHarness);
  await visibilityHarness.settle(2200);
  let visibilityClicks = 0;

  const visibilityButton = appendChatControl(visibilitySurface, 'Hide chat', () => {
    visibilityClicks += 1;
    visibilitySurface.frame.setAttribute('collapsed', '');
  });

  visibilityButton.setAttribute('hidden', '');
  await visibilityHarness.settle(300);
  assert(visibilityClicks === 0, 'hidden chat control was selected');
  visibilityButton.removeAttribute('hidden');
  await visibilityHarness.settle(600);
  await visibilityHarness.settle(1000);
  assert(visibilityClicks === 1, 'relevant visibility change did not restart exhausted lookup');
  assert(visibilityHarness.clock.pendingCount() === 0, 'visibility restart left a timer pending');

  const iframeHarness = await createHarness({ hideLiveChat: true });
  const iframeSurface = appendChatSurface(iframeHarness);
  const iframe = iframeHarness.document.createElement('iframe');
  const foreignDocument = new FakeDocument();
  iframe.contentDocument = foreignDocument;
  iframeSurface.frame.append(iframe);
  const foreignContainer = new ForeignElement('div');
  foreignContainer.setAttribute('id', 'close-button');
  foreignDocument.body.append(foreignContainer);
  const foreignUnclickable = new ForeignElement('div');
  foreignUnclickable.setAttribute('role', 'button');
  foreignUnclickable.setAttribute('aria-label', 'Close chat');
  foreignContainer.append(foreignUnclickable);
  const foreignButton = new ForeignElement('button');
  foreignButton.setAttribute('aria-label', 'Close chat');
  let foreignClicks = 0;
  foreignButton.addEventListener('click', () => {
    foreignClicks += 1;
    iframeSurface.frame.setAttribute('collapsed', '');
  });
  foreignContainer.append(foreignButton);
  await iframeHarness.settle(1200);
  await iframeHarness.settle(1000);
  assert(foreignClicks === 1, 'cross-realm iframe close control was not selected safely');
  assert(
    iframeHarness.clock.pendingCount() === 0,
    `iframe close handling left ${iframeHarness.clock.pendingCount()} timer(s) pending`
  );

  const iframeReplacementHarness = await createHarness({ hideLiveChat: true });
  const iframeReplacementSurface = appendChatSurface(iframeReplacementHarness);
  const replacementIframe = iframeReplacementHarness.document.createElement('iframe');
  replacementIframe.contentDocument = new FakeDocument();
  iframeReplacementSurface.frame.append(replacementIframe);
  await iframeReplacementHarness.settle(2200);
  const replacementDocument = new FakeDocument();
  replacementIframe.contentDocument = replacementDocument;
  replacementIframe.dispatchEvent({ type: 'load', target: replacementIframe });
  const replacementForeignContainer = new ForeignElement('div');
  replacementForeignContainer.setAttribute('id', 'close-button');
  replacementDocument.body.append(replacementForeignContainer);
  const replacementForeignButton = new ForeignElement('button');
  replacementForeignButton.setAttribute('aria-label', 'Close chat');
  let replacementForeignClicks = 0;
  replacementForeignButton.addEventListener('click', () => {
    replacementForeignClicks += 1;
    iframeReplacementSurface.frame.setAttribute('collapsed', '');
  });
  replacementForeignContainer.append(replacementForeignButton);
  await iframeReplacementHarness.settle(1200);
  assert(replacementForeignClicks === 1, 'iframe document replacement did not attach a fresh observer');
  assert(iframeReplacementHarness.clock.pendingCount() === 0, 'iframe document replacement left a timer pending');

  const lifecycleHarness = await createHarness({ hideLiveChat: true });
  const lifecycleSurface = appendChatSurface(lifecycleHarness);
  const lifecycleIframe = lifecycleHarness.document.createElement('iframe');
  const firstLifecycleDocument = new FakeDocument();
  lifecycleIframe.contentDocument = firstLifecycleDocument;
  lifecycleSurface.frame.append(lifecycleIframe);
  const firstLifecycleContainer = new ForeignElement('div');
  firstLifecycleContainer.setAttribute('id', 'close-button');
  firstLifecycleDocument.body.append(firstLifecycleContainer);
  let lifecycleClicks = 0;
  const stubbornLifecycleButton = new ForeignElement('button');
  stubbornLifecycleButton.setAttribute('aria-label', 'Close chat');
  stubbornLifecycleButton.addEventListener('click', () => {
    lifecycleClicks += 1;
  });
  firstLifecycleContainer.append(stubbornLifecycleButton);
  await lifecycleHarness.settle(5000);
  assert(lifecycleClicks === 1, `iframe lifecycle clicked the same close control again: ${lifecycleClicks}`);
  assert(lifecycleHarness.clock.pendingCount() === 0, 'click-exhausted iframe lifecycle left a timer pending');

  const secondLifecycleDocument = new FakeDocument();
  lifecycleIframe.contentDocument = secondLifecycleDocument;
  lifecycleIframe.dispatchEvent({ type: 'load', target: lifecycleIframe });
  await lifecycleHarness.settle(2200);
  const secondLifecycleContainer = new ForeignElement('div');
  secondLifecycleContainer.setAttribute('id', 'close-button');
  secondLifecycleDocument.body.append(secondLifecycleContainer);

  for (let index = 0; index < 5; index += 1) {
    secondLifecycleContainer.append(new ForeignElement('div'));
    await lifecycleHarness.settle(2200);
  }

  assert(lifecycleHarness.clock.pendingCount() === 0, 'lookup/restart-exhausted iframe lifecycle left a timer pending');

  const thirdLifecycleDocument = new FakeDocument();
  lifecycleIframe.contentDocument = thirdLifecycleDocument;
  lifecycleIframe.dispatchEvent({ type: 'load', target: lifecycleIframe });
  const thirdLifecycleContainer = new ForeignElement('div');
  thirdLifecycleContainer.setAttribute('id', 'close-button');
  thirdLifecycleDocument.body.append(thirdLifecycleContainer);
  const freshLifecycleButton = new ForeignElement('button');
  freshLifecycleButton.setAttribute('aria-label', 'Close chat');
  freshLifecycleButton.addEventListener('click', () => {
    lifecycleClicks += 1;
    lifecycleSurface.frame.setAttribute('collapsed', '');
  });
  thirdLifecycleContainer.append(freshLifecycleButton);
  await lifecycleHarness.settle(1200);
  assert(lifecycleClicks === 2, 'new iframe document did not reset the close-click lifecycle');
  assert(lifecycleHarness.clock.pendingCount() === 0, 'fresh iframe lifecycle left a timer pending');

  const burstHarness = await createHarness({ hideLiveChat: true });
  const burstSurface = appendChatSurface(burstHarness);
  await burstHarness.settle(2500);

  for (let index = 0; index < 100; index += 1) {
    burstSurface.frame.append(burstHarness.document.createElement('div'));
  }

  await burstHarness.settle(5000);
  assert(burstHarness.clock.pendingCount() === 0, 'unrelated chat mutation burst left a timer running');

  const disabledHarness = await createHarness({ hideLiveChat: false });
  const disabledSurface = appendChatSurface(disabledHarness);
  let disabledClicks = 0;
  appendChatControl(disabledSurface, 'Hide chat', () => {
    disabledClicks += 1;
  });
  await disabledHarness.settle(1000);
  assert(disabledClicks === 0, 'disabled chat hiding clicked a control');
}

function appendPanelSurface(harness) {
  const flexy = harness.document.createElement('ytd-watch-flexy');
  flexy.setAttribute('theater', '');
  const below = harness.document.createElement('div');
  below.setAttribute('id', 'below');
  const nativeControl = harness.document.createElement('button');
  nativeControl.setAttribute('aria-label', 'Native panel control');
  below.append(nativeControl);
  flexy.append(below);
  const secondary = harness.document.createElement('div');
  secondary.setAttribute('id', 'secondary');
  flexy.append(secondary);
  harness.document.body.append(flexy);

  return { flexy, below, nativeControl, secondary };
}

async function testNativePlayerTreatment() {
  const harness = await createHarness({ hideLiveChat: false });
  const player = harness.document.createElement('div');
  player.className = 'html5-video-player ytp-player-minimized';
  const ambient = harness.document.createElement('div');
  ambient.id = 'cinematics';
  ambient.style.display = 'grid';
  player.append(ambient);
  const disabledAmbient = harness.document.createElement('div');
  disabledAmbient.id = 'cinematics-container';
  disabledAmbient.setAttribute('hidden', '');
  disabledAmbient.style.display = 'none';
  player.append(disabledAmbient);
  harness.document.body.append(player);
  await harness.settle(800);
  assert(!ambient.hasAttribute('hidden') && ambient.style.display === 'grid', 'Zen changed native ambient visibility');
  assert(disabledAmbient.hasAttribute('hidden') && disabledAmbient.style.display === 'none', 'Zen forced disabled ambient on');
  assert(player.classList.contains('ytp-player-minimized'), 'Zen overrode YouTube minimization');
  assert(hasClass(harness, 'ytzt-hide-recommendations'), 'recommendation hiding is not enabled by default');
  harness.storage.emit({ hideRecommendations: { newValue: false } });
  await harness.settle();
  assert(!hasClass(harness, 'ytzt-hide-recommendations'), 'recommendation toggle failed to restore native visibility');
  harness.dispatch('keydown');
  harness.dispatch('keyup');
  await harness.settle();
  assert(player.classList.contains('ytp-player-minimized'), 'Zen exit failed to restore prior minimization');
  assert(!ambient.hasAttribute('hidden') && ambient.style.display === 'grid', 'Zen exit changed ambient styling');
}

// The side details card is archived. Details stay in YouTube's page flow,
// even when older saves still hold the card or hover keys.
async function testScrollingModes() {
  const harness = await createHarness({ hideLiveChat: false, scrollBehavior: 'card', revealMetaOnHover: true, detailsLocation: 'card', detailsTrigger: 'scroll-hover', hoverRevealDelay: 0 });
  const surface = appendPanelSurface(harness);
  const player = harness.document.createElement('div');
  player.className = 'html5-video-player';
  surface.flexy.append(player);
  await harness.settle(800);
  const archived = ['ytzt-reveal-meta-enabled', 'ytzt-reveal-meta-hover', 'ytzt-reveal-meta-drawer', 'ytzt-drawer-custom', 'ytzt-drawer-native', 'ytzt-details-hover'];
  const pageOnly = () => archived.every((name) => !hasClass(harness, name)) && !harness.document.querySelector('.ytzt-meta-drawer-button');
  assert(pageOnly(), 'an archived details card key moved details out of the page');
  assert(!harness.dispatch('wheel', { target: player, deltaY: 100 }).defaultPrevented, 'page scrolling was intercepted');
  harness.dispatch('mousemove', { clientX: 1279, clientY: 240 });
  await harness.settle(250);
  assert(pageOnly(), 'edge hover opened an archived details card');
  harness.setPageScroll(1500);
  harness.storage.emit({ detailsLocation: { newValue: 'card' }, sideRevealMode: { newValue: 'hover' } });
  await harness.settle();
  assert(pageOnly() && harness.pageScrollY === 1500, 'an archived key change moved the reader');
}

async function testNativePlaylist() {
  const harness = await createHarness({ hideLiveChat: false, playlistLocation: 'card', drawerImplementation: 'native' });
  const surface = appendPanelSurface(harness);
  const player = harness.document.createElement('div');
  player.className = 'html5-video-player';
  player.id = 'movie_player';
  const button = harness.document.createElement('button');
  button.className = 'ytp-playlist-menu-button';
  player.append(button);
  surface.flexy.append(player);
  await harness.settle(800);
  assert(!hasClass(harness, 'ytzt-native-playlist'), 'plain video gained a playlist');
  const playlist = harness.document.createElement('ytd-playlist-panel-renderer');
  playlist.id = 'playlist';
  const items = harness.document.createElement('div');
  items.id = 'items';
  items.scrollTop = 389;
  items.scrollHeight = 500;
  const link = harness.document.createElement('a');
  link.setAttribute('href', '/watch?v=queued&list=queue');
  items.append(link);
  playlist.append(items, harness.document.createElement('ytd-playlist-panel-video-renderer'));
  surface.secondary.append(playlist);
  await harness.settle();
  assert(hasClass(harness, 'ytzt-native-playlist') && hasClass(harness, 'ytzt-playlist-in-player'), 'late native queue without list= was missed');
  assert(!hasClass(harness, 'ytzt-playlist-open'), 'expanded page list shrank the first frame');
  assert(!harness.document.querySelector('.ytzt-playlist-drawer-button, .ytzt-playlist-hover-zone'), 'extension edge control survived');
  assert(!harness.dispatch('wheel', { target: player, deltaY: 100 }).defaultPrevented, 'the player intercepted page scrolling');
  harness.dispatch('mousemove', { clientX: 1279, clientY: 240 });
  await harness.settle(250);
  assert(!hasClass(harness, 'ytzt-playlist-open'), 'stale hover setting opened native queue');
  let viewport = 1280;
  let rail = 360;
  playlist.getBoundingClientRect = () => ({ left: viewport - rail, right: viewport, width: rail, height: 800 });

  player.getBoundingClientRect = () => {
    const width = hasClass(harness, 'ytzt-playlist-open') ? viewport - rail : viewport;

    return { left: 0, right: width, width, height: 800, bottom: 800 };
  };

  harness.dispatch('pointerdown', { target: button });
  const open = harness.dispatch('click', { target: button });
  await harness.settle();
  assert(open.defaultPrevented && hasClass(harness, 'ytzt-playlist-open'), 'first click collapsed already-expanded page list');
  assert(button.getAttribute('aria-pressed') === 'true', 'the playlist button showed no on-state while its list was docked');
  assert(playlist.lastAnimation?.options.duration === 290 && player.hasAttribute('data-ytzt-moving'), 'native queue did not slide with the player');
  await harness.settle(310);
  assert(!player.hasAttribute('data-ytzt-moving') && items.scrollTop === 389, 'opening the queue lost its position');

  // The pointer can stay near the top when a keyboard action undocks the
  // player. Recheck the old clearance without requiring a trip down the page.
  viewport = 1066;
  rail = 320;
  harness.setWidth(viewport);

  button.getBoundingClientRect = () => {
    const left = hasClass(harness, 'ytzt-playlist-open') ? 698 : 1018;

    return { left, top: 8, right: left + 36, bottom: 44, width: 36, height: 36 };
  };

  harness.dispatch('mousemove', { clientX: 695, clientY: 20 });
  await harness.settle(155);
  assert(!hasClass(harness, 'ytzt-reveal-header'), 'docked list lost its top clearance');
  harness.dispatch('click', { target: button });
  await harness.settle();
  harness.dispatch('mousemove', { clientX: 694, clientY: 20 });
  await harness.settle(155);
  assert(hasClass(harness, 'ytzt-reveal-header'), 'undocking left the old playlist clearance over Search');
  harness.dispatch('mouseleave');
  harness.dispatch('click', { target: button });
  await harness.settle();

  harness.location.href = 'https://www.youtube.com/watch?v=queued';
  harness.dispatch('currententrychange');
  assert(hasClass(harness, 'ytzt-playlist-open') && items.scrollTop === 389, 'queued video lost its list or scroll');
  playlist.setAttribute('collapsed', '');
  await harness.settle();
  assert(!hasClass(harness, 'ytzt-playlist-open'), 'native collapse left empty space');
  assert(button.getAttribute('aria-pressed') === 'false', 'the playlist button stayed on after its list closed');
  assert(!harness.dispatch('click', { target: button }).defaultPrevented, 'native expansion was blocked');
  playlist.removeAttribute('collapsed');
  await harness.settle();
  assert(hasClass(harness, 'ytzt-playlist-open'), 'a collapsed list needed two clicks');
  const comments = harness.document.createElement('ytd-engagement-panel-section-list-renderer');
  surface.flexy.append(comments);
  comments.setAttribute('visibility', 'ENGAGEMENT_PANEL_VISIBILITY_EXPANDED');
  await harness.settle();
  assert(!hasClass(harness, 'ytzt-playlist-open'), 'playlist overlapped comments');
  comments.setAttribute('visibility', 'ENGAGEMENT_PANEL_VISIBILITY_HIDDEN');
  await harness.settle();
  assert(!hasClass(harness, 'ytzt-playlist-open'), 'playlist reappeared after closing comments');
  harness.dispatch('click', { target: button });
  await harness.settle();
  const menu = harness.document.createElement('ytd-menu-popup-renderer');
  harness.document.body.append(menu);
  harness.dispatch('keydown', { key: 'Escape', code: 'Escape' });
  assert(hasClass(harness, 'ytzt-playlist-open'), 'Escape closed the list behind the More menu');
  menu.style.display = 'none';

  // The docked list leaves the player 746px of the 1066px window.
  for (const clientY of [137, 34]) {
    harness.dispatch('mousemove', { clientX: 373, clientY });
    assert(harness.document.querySelector('.ytzt-top-guide')?.style.left === '373px', 'the search hint was off the center of a docked player');
    const dismiss = harness.dispatch('keydown', { key: 'Escape', code: 'Escape' });
    harness.clock.advance(150);
    assert(dismiss.defaultPrevented && hasClass(harness, 'ytzt-playlist-open') && !harness.document.querySelector('.ytzt-top-guide') &&
      !hasClass(harness, 'ytzt-reveal-header'), 'dismissing the hint also closed the playlist or left a pending reveal');
  }

  revealHeader(harness);
  const guide = harness.document.createElement('tp-yt-app-drawer');
  guide.id = 'guide';
  guide.setAttribute('opened', '');
  harness.document.body.append(guide);
  const escape = () => harness.dispatch('keydown', { key: 'Escape', code: 'Escape' });
  assert(!escape().defaultPrevented && hasClass(harness, 'ytzt-reveal-header') && hasClass(harness, 'ytzt-playlist-open'), 'Escape bypassed the open YouTube guide');
  guide.removeAttribute('opened');
  assert(escape().defaultPrevented && !hasClass(harness, 'ytzt-reveal-header') && hasClass(harness, 'ytzt-playlist-open'), 'closing the header dismissed the playlist behind it');
  harness.dispatch('keydown', { key: 'Escape', code: 'Escape' });
  assert(!hasClass(harness, 'ytzt-playlist-open'), 'cached More menu blocked Escape');
  assert(harness.document.activeElement === button, 'Escape did not return focus to YouTube’s button');
  // YouTube shows a button's tooltip on focus, which the browser repeats when its window comes back.
  button.focusVisible = true;
  harness.dispatch('blur');
  assert(harness.document.activeElement === button, 'leaving the window took keyboard focus from the playlist button');
  button.focusVisible = false;
  harness.dispatch('blur');
  assert(harness.document.activeElement === player, 'a clicked playlist button kept focus, so its tooltip returned with the window');
  assert(playlist.hasAttribute('data-ytzt-leaving') && playlist.lastAnimation.options.duration === 270, 'Escape snapped the queue shut');
  await harness.settle(275);
  assert(!playlist.hasAttribute('data-ytzt-leaving') && items.scrollTop === 389, 'Escape lost the native queue position');

  harness.storage.emit({ playlistLocation: { newValue: 'page' } });
  await harness.settle(50);
  assert(!hasClass(harness, 'ytzt-playlist-in-player'), 'page playlist retained overlay geometry');
  assert(!harness.dispatch('wheel', { target: player, deltaY: 100 }).defaultPrevented, 'page playlist intercepted scrolling');
  assert(!harness.dispatch('click', { target: button }).defaultPrevented, 'page placement captured native playlist click');
  harness.storage.emit({ playlistLocation: { newValue: 'hidden' } });
  await harness.settle(50);
  assert(hasClass(harness, 'ytzt-playlist-hidden') && !hasClass(harness, 'ytzt-native-playlist'), 'hidden playlist class missing');

  // Yūgen's own rule hides the list here. Going back to the player must not read that as a missing list.
  harness.storage.emit({ playlistLocation: { newValue: 'card' } });
  await harness.settle();
  assert(!hasClass(harness, 'ytzt-playlist-hidden') && hasClass(harness, 'ytzt-native-playlist') && hasClass(harness, 'ytzt-playlist-in-player'),
    'Hidden to In player did not bring the player list back');
  harness.storage.emit({ playlistLocation: { newValue: 'hidden' } });
  await harness.settle();
  harness.storage.emit({ drawerImplementation: { newValue: 'custom' } });
  await harness.settle(50);
  assert(hasClass(harness, 'ytzt-playlist-hidden'), 'appearance changed explicit playlist location');
}

// The user's screenshots (r26): Comments opened in Yūgen mode stayed beside
// the theater and default layouts. Leaving Yūgen mode closes such panels;
// a panel opened outside it, and live chat, stay YouTube's.
async function testPanelsStayInYugen() {
  const harness = await createHarness({ hideLiveChat: false, zenShortcut: 't' });
  const { flexy } = appendPanelSurface(harness);
  const expanded = 'ENGAGEMENT_PANEL_VISIBILITY_EXPANDED';
  const hidden = 'ENGAGEMENT_PANEL_VISIBILITY_HIDDEN';
  const comments = harness.document.createElement('ytd-engagement-panel-section-list-renderer');
  comments.setAttribute('target-id', 'engagement-panel-comments-section');
  comments.setAttribute('visibility', hidden);
  const header = harness.document.createElement('ytd-engagement-panel-title-header-renderer');
  const wrapper = harness.document.createElement('div');
  wrapper.id = 'visibility-button';
  const close = harness.document.createElement('button');
  close.addEventListener('click', () => comments.setAttribute('visibility', hidden));
  wrapper.append(close);
  header.append(wrapper);
  comments.append(header);
  flexy.append(comments);
  await harness.settle(900);

  const press = async (options = {}) => {
    harness.dispatch('keyup');
    harness.clock.advance(400);
    harness.dispatch('keydown', options);
    await harness.settle(100);
  };

  assert(hasClass(harness, 'ytzt-watch-page'), 'Yūgen mode did not start');
  comments.setAttribute('visibility', expanded);
  await harness.settle();
  await press({ shiftKey: true });
  assert(!hasClass(harness, 'ytzt-watch-page') && comments.getAttribute('visibility') === hidden, 'Comments from Yūgen mode stayed open in theater');

  comments.setAttribute('visibility', expanded);
  await harness.settle();
  assert(comments.getAttribute('visibility') === expanded, 'a panel opened outside Yūgen mode was closed');
}

async function testPanelSwitches() {
  const harness = await createHarness({ hideLiveChat: false });
  const { flexy } = appendPanelSurface(harness);
  const actions = harness.document.createElement('div');
  actions.className = 'ytp-fullscreen-quick-actions';
  flexy.append(actions);
  const expanded = 'ENGAGEMENT_PANEL_VISIBILITY_EXPANDED';
  const hidden = 'ENGAGEMENT_PANEL_VISIBILITY_HIDDEN';

  function addPanel(id, description) {
    const panel = harness.document.createElement('ytd-engagement-panel-section-list-renderer');
    panel.setAttribute('target-id', id);
    panel.setAttribute('visibility', hidden);
    const header = harness.document.createElement(description ? 'yt-video-title-header-view-model' : 'ytd-engagement-panel-title-header-renderer');
    const wrapper = harness.document.createElement('div');

    if (description) wrapper.className = 'ytVideoTitleHeaderViewModelHeaderButton';
    else wrapper.id = 'visibility-button';
    const close = harness.document.createElement('button');
    close.addEventListener('click', () => panel.setAttribute('visibility', hidden));
    wrapper.append(close);
    header.append(wrapper);
    panel.append(header);
    flexy.append(panel);

    return panel;
  }

  const comments = addPanel('engagement-panel-comments-section', false);
  const title = addPanel('engagement-panel-structured-description', true);
  const ask = addPanel('PAyouchat', false);
  await harness.settle(800);

  for (const next of [comments, title, ask, comments, title]) {
    next.setAttribute('visibility', expanded);
    await harness.settle();

    for (const panel of [comments, title, ask]) {
      assert(panel.getAttribute('visibility') === (panel === next ? expanded : hidden), 'two native panels occupied the same space');
    }
  }

  flexy.setAttribute('live-chat-present-and-expanded', '');
  await harness.settle();
  assert(hasClass(harness, 'ytzt-chat-open') && title.getAttribute('visibility') === hidden, 'chat covered the open description');
  flexy.removeAttribute('live-chat-present-and-expanded');
  await harness.settle();
  assert(!hasClass(harness, 'ytzt-chat-open') && title.getAttribute('visibility') === hidden, 'old panel came back when chat closed');

  const hideChat = harness.document.createElement('button');
  hideChat.setAttribute('aria-label', 'Hide chat');
  hideChat.setAttribute('aria-pressed', 'true');
  let hides = 0;
  hideChat.addEventListener('click', () => {
    hides++;
    flexy.removeAttribute('live-chat-present-and-expanded');
  });
  actions.append(hideChat);
  flexy.setAttribute('live-chat-present-and-expanded', '');
  await harness.settle();
  title.setAttribute('visibility', expanded);
  await harness.settle();
  assert(hides === 1 && !hasClass(harness, 'ytzt-chat-open') && title.getAttribute('visibility') === expanded, 'Description left chat open');
  flexy.setAttribute('live-chat-present-and-expanded', '');
  await harness.settle();
  flexy.removeAttribute('live-chat-present-and-expanded');
  title.setAttribute('visibility', expanded);
  await harness.settle();
  assert(hides === 1 && title.getAttribute('visibility') === expanded, 'a native chat close was toggled twice');

  const player = harness.document.createElement('div');
  player.id = 'movie_player';
  const menu = harness.document.createElement('tp-yt-iron-dropdown');
  const input = harness.document.createElement('textarea');
  flexy.append(player, menu, input);
  comments.setAttribute('visibility', expanded);
  await harness.settle();
  const escape = (target) => harness.dispatch('keydown', { key: 'Escape', code: 'Escape', target });
  assert(!escape(menu).defaultPrevented && comments.getAttribute('visibility') === expanded, 'Escape closed Comments behind Sort');
  menu.style.display = 'none';
  assert(!escape(input).defaultPrevented && comments.getAttribute('visibility') === expanded, 'Escape in the composer closed Comments');
  assert(escape(comments).defaultPrevented && comments.getAttribute('visibility') === hidden, 'Escape did not close Comments');
  assert(harness.document.activeElement === player, 'missing quick action did not return focus to the player');
  // With nothing left to close, Esc steps down from Yūgen mode (testEscapeSteps).
  assert(escape(player).defaultPrevented && !hasClass(harness, 'ytzt-watch-page'), 'Esc without a panel did not leave Yūgen mode');
}

async function testNativeChatStartup() {
  const harness = await createHarness();
  const { flexy } = appendPanelSurface(harness);
  const actions = harness.document.createElement('div');
  actions.className = 'ytp-fullscreen-quick-actions';
  const button = harness.document.createElement('button');
  actions.append(button);
  flexy.append(actions);
  await harness.settle();
  flexy.setAttribute('live-chat-present-and-expanded', '');
  await flushMicrotasks();
  assert(!hasClass(harness, 'ytzt-chat-open'), 'startup chat could transiently narrow the video');
  let clicks = 0;
  button.addEventListener('click', () => {
    clicks += 1;
    flexy.removeAttribute('live-chat-present-and-expanded');
    button.setAttribute('aria-label', 'Live chat');
    button.setAttribute('aria-pressed', 'false');
  });
  button.setAttribute('aria-pressed', 'true');
  button.setAttribute('aria-label', 'Hide chat');
  await harness.settle();
  assert(clicks === 1 && !hasClass(harness, 'ytzt-chat-open'), 'late native hide action did not complete');
  harness.dispatch('click', { target: button });
  flexy.setAttribute('live-chat-present-and-expanded', '');
  button.setAttribute('aria-pressed', 'true');
  button.setAttribute('aria-label', 'Hide chat');
  harness.dispatch('ytd-player-updated');
  await harness.settle(1500);
  assert(clicks === 1 && hasClass(harness, 'ytzt-chat-open'), 'user-opened chat closed again');
  harness.dispatch('keydown', { key: 'Escape', code: 'Escape' });
  await harness.settle();
  assert(clicks === 2 && !hasClass(harness, 'ytzt-chat-open'), 'Escape did not use the real chat toggle');
}

async function testLocalizedChat() {
  const harness = await createHarness();
  const { flexy, frame } = appendChatSurface(harness);
  const actions = harness.document.createElement('div');
  actions.className = 'ytp-fullscreen-quick-actions';
  const iframe = harness.document.createElement('iframe');
  frame.append(iframe);
  flexy.append(actions);
  await harness.settle();
  flexy.setAttribute('live-chat-present-and-expanded', '');
  await harness.settle(300);
  iframe.contentDocument = new FakeDocument();
  const header = iframe.contentDocument.createElement('yt-live-chat-header-renderer');
  const close = iframe.contentDocument.createElement('div');
  close.id = 'close-button';
  const button = new ForeignElement('button');
  button.setAttribute('aria-label', 'Cerrar');
  let clicks = 0;
  button.addEventListener('click', () => {
    clicks++;
    flexy.removeAttribute('live-chat-present-and-expanded');
  });
  close.append(button);
  header.append(close);
  iframe.contentDocument.body.append(header);
  await harness.settle(700);
  assert(clicks === 1 && !hasClass(harness, 'ytzt-chat-open'), 'localized chat header did not close the startup panel');
  flexy.setAttribute('live-chat-present-and-expanded', '');
  await harness.settle(1000);
  assert(clicks === 1 && hasClass(harness, 'ytzt-chat-open'), 'manual chat reopen was reversed');
}

async function testNativeExitResize() {
  const harness = await createHarness({ hideLiveChat: false });
  await harness.settle(1000);
  let resizeCount = 0;
  harness.windowListeners.set('resize', [() => { resizeCount += 1; }]);
  harness.dispatch('keydown');
  harness.dispatch('keyup');
  await harness.settle(800);
  assert(!hasClass(harness, 'ytzt-watch-page'), 'Zen did not exit');
  assert(resizeCount === 2, 'native exit must notify once after layout and once after settling');
  const settled = resizeCount;
  await harness.settle(2000);
  assert(resizeCount === settled, 'native resize recovery kept recurring');
}

function revealHeader(harness) {
  harness.dispatch('keydown', { key: '/', code: 'Slash' });
  assert(hasClass(harness, 'ytzt-reveal-header'), 'slash did not reveal search');
}

function assertHeaderHoverContainment(harness) {
  const controls = [
    ['ytd-masthead', '', ''],
    ['div', '', 'gstl_50'],
    ['div', '', 'ytSearchboxSuggestionsContainer'],
    ['div', '', 'ytSearchboxComponentSuggestionsContainer'],
    ['yt-searchbox-suggestions', '', ''],
    ['ytd-guide-renderer', 'guide', '']
  ];

  const drawer = harness.document.createElement('tp-yt-app-drawer');
  const panel = harness.document.createElement('div');
  panel.id = 'contentContainer';
  drawer.append(panel);
  harness.document.body.append(drawer);

  const containers = controls.map(([tag, id, className]) => {
    const container = harness.document.createElement(tag);

    if (id) container.id = id;

    if (className) container.classList.add(className);
    harness.document.body.append(container);

    return container;
  });

  for (const container of [...containers, panel]) {
    const row = harness.document.createElement('button');
    container.append(row);
    revealHeader(harness);
    harness.dispatch('mousemove', { target: row, clientX: 200, clientY: 600 });
    assert(hasClass(harness, 'ytzt-reveal-header'), 'lower header control closed the header');
    harness.dispatch('mousemove', { target: drawer, clientX: 600, clientY: 600 });
    assert(!hasClass(harness, 'ytzt-reveal-header'), 'drawer backdrop kept the header open');
    harness.dispatch('mousemove', { target: row, clientY: 600 });
    assert(!hasClass(harness, 'ytzt-reveal-header'), 'closed header reopened away from the top edge');
  }

  containers.forEach((container) => container.remove());
  drawer.remove();
}

async function testHeaderHoverContainment() {
  assertHeaderHoverContainment(await createHarness());
}

async function testHeaderIntent() {
  const harness = await createHarness({ hideLiveChat: false });
  const { flexy } = appendPanelSurface(harness);
  const title = harness.document.createElement('div');
  title.className = 'ytp-fullscreen-metadata';
  const list = harness.document.createElement('button');
  list.className = 'ytp-playlist-menu-button';
  const icon = harness.document.createElement('svg');
  list.append(icon);
  flexy.append(title, list);
  await harness.settle(900);
  const move = (clientX, clientY, target, buttons) => harness.dispatch('mousemove', { clientX, clientY, target, buttons });
  const revealed = () => hasClass(harness, 'ytzt-reveal-header');

  // The strip along the top opens the bar in either corner, over the title or
  // the playlist button too, but only after the usual pause.
  for (const [x, target] of [[4, null], [40, title], [240, title], [1250, icon], [1276, null]]) {
    move(x, 5, target);
    harness.clock.advance(120);
    assert(!revealed(), 'the strip opened the bar before the pause ended at ' + x);
    harness.clock.advance(15);
    assert(revealed(), 'a pause on the strip did not open the bar at ' + x);
    assert(!harness.document.querySelector('.ytzt-top-guide'), 'the strip left a Search hint behind at ' + x);
    move(x, 28, harness.document.createElement('ytd-masthead'));
    assert(revealed(), 'moving down onto the bar closed it at ' + x);
    move(x, 190);
    assert(!revealed(), 'the bar stayed after leaving it at ' + x);
  }

  // Passing through it, to the browser's tabs or back down, does nothing.
  move(40, 60);
  move(40, 6, title);
  harness.clock.advance(60);
  harness.dispatch('mouseleave');
  harness.clock.advance(200);
  assert(!revealed(), 'a pass through the strip to the tabs opened the bar');
  move(240, 3);
  harness.clock.advance(90);
  move(240, 25, title);
  harness.clock.advance(250);
  assert(!revealed(), 'the header covered the title after a brief overshoot');
  move(1250, 14);
  harness.clock.advance(250);
  assert(!revealed(), 'the bar opened below the strip in a corner');

  for (const [x, y, target, buttons] of [[640, 100], [480, 56], [383, 20], [897, 20], [640, 25, title], [640, 25, icon], [240, 25, title], [1250, 25, icon], [640, 3, null, 1], [40, 3, null, 1]]) {
    move(x, y, target, buttons);
    harness.clock.advance(160);
    assert(!revealed(), 'hover stole a player control or an active drag');
  }

  for (const [x, y] of [[384, 55], [479, 0], [801, 23], [896, 40], [640, 8], [640, 99]]) {
    move(x, y);
    harness.clock.advance(130);
    assert(revealed(), 'a pause inside the larger target failed at ' + x + ', ' + y);
    move(640, 180);
  }

  harness.setWidth(1440);
  move(1008, 24);
  harness.clock.advance(135);
  assert(revealed(), 'rounding lost the right edge of a 1440px window');
  move(720, 190);
  harness.setWidth(1280);

  move(640, 3);
  harness.clock.advance(95);
  move(706, 3);
  harness.clock.advance(100);
  assert(!revealed(), 'a horizontal pass across the top triggered search');
  move(726, 34);
  harness.dispatch('yt-page-data-updated');
  harness.dispatch('resize', { isTrusted: false });
  await harness.settle(29);
  assert(!revealed(), 'header opened before the end of the pause');
  harness.clock.advance(1);
  assert(revealed(), 'small pointer movements or player updates postponed the reveal');
  move(634, 64);
  assert(!revealed(), 'the header lingered below the toolbar');

  move(640, 20);
  list.getBoundingClientRect = () => ({ left: 623, top: 8, right: 659, bottom: 44, width: 36, height: 36 });
  harness.clock.advance(155);
  assert(!revealed(), 'the top edge covered a playlist button shifted inward by a panel');

  // In a docked player Info can sit inside the usual Search target.
  harness.setWidth(1066);
  const cards = harness.document.createElement('button');
  cards.className = 'ytp-cards-button';
  list.getBoundingClientRect = () => ({ left: 698, top: 8, right: 734, bottom: 44, width: 36, height: 36 });
  move(680, 20);
  cards.getBoundingClientRect = () => ({ left: 654, top: 8, right: 690, bottom: 44, width: 36, height: 36 });
  flexy.append(cards);
  harness.clock.advance(155);
  assert(!revealed(), 'Info appeared during the pause but Search covered it');

  for (const x of [680, 643]) {
    move(x, 20);
    harness.clock.advance(155);
    assert(!revealed() && !harness.document.querySelector('.ytzt-top-guide'), 'Search took the clearance around Info at ' + x);
  }

  move(642, 20);
  harness.clock.advance(155);
  assert(revealed(), 'the last safe pixel before Info should still open Search');
  move(640, 180);
  cards.getBoundingClientRect = () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 });
  move(680, 20);
  harness.clock.advance(155);
  assert(revealed(), 'hidden Info unnecessarily narrowed the Search target');
  move(640, 180);
  cards.remove();
  list.remove();
  harness.setWidth(1280);
  title.getBoundingClientRect = () => ({ left: 12, top: 8, right: 760, bottom: 64, width: 748, height: 56 });
  move(640, 136);
  const guide = harness.document.querySelector('.ytzt-top-guide');
  assert(guide?.style.left === '640px', 'a long title moved the guide out of the center despite space below it');
  move(640, 24, title);
  harness.clock.advance(135);
  assert(!revealed() && !harness.document.querySelector('.ytzt-top-guide'), 'guide intercepted a long title');
  move(640, 81);
  harness.clock.advance(130);
  assert(revealed(), 'centered guide below a long title did not reveal the bar');
  move(640, 190);
  title.getBoundingClientRect = () => ({ left: 12, top: 8, right: 760, bottom: 76, width: 748, height: 68 });
  move(640, 136);
  assert(harness.document.querySelector('.ytzt-top-guide')?.style.left === '842px', 'a taller title overlapped the Search guide');
  move(842, 81);
  harness.clock.advance(130);
  assert(revealed(), 'the shifted guide was unreachable');
  move(776, 67);
  move(754, 60, title);
  assert(revealed(), 'the diagonal route into the native search box crossed the old title boundary');
  move(689, 49, harness.document.createElement('ytd-masthead'));
  assert(revealed() && !harness.document.querySelector('.ytzt-top-guide'), 'reaching the native bar did not release the guide');
  move(640, 190);
  move(640, 2);
  harness.clock.advance(130);
  assert(revealed(), 'the original route above the title stopped working');
  move(640, 190);
  title.remove();
  move(640, 1);
  harness.clock.advance(85);
  move(646, 20);
  harness.document.elementFromPoint = (x, y) => x === 646 && y === 20 ? title : harness.document.body;
  harness.clock.advance(160);
  assert(!revealed(), 'a title that appeared under the final pointer position lost its click');
}

async function testSearchGuide() {
  const harness = await createHarness({ hideLiveChat: false });
  const { document, clock } = harness;
  const bar = document.createElement('ytd-masthead');
  const upload = document.createElement('input');
  upload.setAttribute('type', 'file');
  const input = document.createElement('input');
  input.setAttribute('name', 'search_query');
  input.setAttribute('placeholder', 'Buscar');
  bar.append(upload, input);
  document.body.append(bar);
  const move = (clientX, clientY, target) => harness.dispatch('mousemove', { clientX, clientY, target });
  const guide = () => document.querySelector('.ytzt-top-guide');
  const open = () => hasClass(harness, 'ytzt-reveal-header');
  move(640, 160);
  assert(!guide(), 'search was visible over playback');
  move(640, 132);
  assert(guide()?.getAttribute('aria-label') === 'Buscar', 'the guide did not use the native search label');
  clock.advance(1799);
  assert(guide() && !open(), 'approach alone opened the bar or removed the hint');
  clock.advance(1);
  assert(!guide(), 'a stationary pointer left the guide on the video');
  move(640, 125);
  move(640, 84, guide());
  const target = guide();
  clock.advance(90);
  move(661, 104);
  clock.advance(40);
  assert(open() && target === guide() && document.activeElement !== input, 'small drift lost the target or focused search on hover');
  move(651, 61);
  assert(open() && guide(), 'crossing the gap to the search field closed the bar');
  move(651, 26, input);
  assert(open() && !guide(), 'the guide lingered in native search');
  move(650, 169);
  assert(!open(), 'leaving the bar kept search open');
  move(640, 82);
  clock.advance(95);
  move(640, 108);
  clock.advance(140);
  assert(!open(), 'leaving the target completed a canceled pause');
  move(641, 80, guide());
  harness.dispatch('pointerdown', { target: guide() });
  clock.advance(250);
  assert(!open() && guide(), 'a long click lost the Search button');
  guide().click();
  assert(open() && !guide() && document.activeElement === input, 'guide click missed the search field');
  harness.dispatch('keydown', { key: 'Escape', code: 'Escape', target: input });
  assert(!open(), 'Escape did not dismiss search after a click');
  const menu = document.createElement('div');
  menu.setAttribute('role', 'menu');
  document.body.append(menu);
  move(644, 23);
  clock.advance(150);
  assert(!open() && !guide(), 'guide covered a native menu');
}

async function testPendingHeaderCancellation() {
  const harness = await createHarness({ hideLiveChat: false });
  const enter = () => harness.dispatch('mousemove', { clientX: 640, clientY: 0 });
  const closed = () => !hasClass(harness, 'ytzt-reveal-header') && !harness.document.querySelector('.ytzt-top-guide');

  for (const reason of ['mousemove', 'mouseleave', 'pointerdown', 'pointercancel', 'blur', 'scroll', 'resize', 'keydown', 'fullscreenchange', 'visibilitychange', 'currententrychange']) {
    enter();
    harness.clock.advance(80);

    if (reason === 'fullscreenchange') harness.document.fullscreenElement = harness.document.body;

    if (reason === 'visibilitychange') harness.document.hidden = true;

    if (reason === 'currententrychange') harness.location.href = 'https://www.youtube.com/watch?v=another';
    harness.dispatch(reason, { clientX: 230, clientY: 22, key: 'Escape', code: 'Escape', isTrusted: true });
    harness.document.hidden = false;
    harness.document.fullscreenElement = null;
    await harness.settle(220);
    assert(closed(), `${reason} allowed a pending header reveal`);
  }

  for (const key of ['revealHeaderOnHover', 'hideHeader', 'autoZen']) {
    enter();
    harness.storage.emit({ [key]: { newValue: false } });
    await harness.settle();
    enter();
    harness.clock.advance(190);
    assert(closed(), `header appeared with ${key} disabled`);
    harness.storage.emit({ [key]: { newValue: true } });
    await harness.settle();
  }

  revealHeader(harness);
  harness.dispatch('mouseleave');
  assert(closed(), 'leaving the document left an unfocused bar across the player');
}

async function testHeaderPageScroll() {
  const harness = await createHarness({ hideLiveChat: false });
  const { clock, document } = harness;
  const { flexy } = appendPanelSurface(harness);
  const player = document.createElement('div');
  player.id = 'movie_player';
  player.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1280, bottom: 800, width: 1280, height: 800 });
  flexy.append(player);
  const bar = document.createElement('ytd-masthead');
  const input = document.createElement('input');
  input.setAttribute('name', 'search_query');
  bar.append(input);
  document.body.append(bar);
  await harness.settle();
  const move = (clientY) => harness.dispatch('mousemove', { clientX: 640, clientY });

  const scroll = (top) => {
    harness.setPageScroll(top);
    harness.dispatch('scroll');
  };

  const guide = () => document.querySelector('.ytzt-top-guide');
  const open = () => hasClass(harness, 'ytzt-reveal-header');

  revealHeader(harness);
  scroll(0.5);
  assert(!open() && !guide(), 'scrolling away left the hover bar open');

  for (const top of [0.5, 64, 1381]) {
    scroll(top);
    move(130);
    assert(!guide(), 'approaching the viewport edge away from the player showed Search');
    move(2);
    clock.advance(160);
    assert(!guide() && !open() && harness.pageScrollY === top, 'top hover reopened search below the top of the page');
  }

  // The compositor can move the page before the scroll event reaches us.
  scroll(0);
  move(2);
  clock.advance(120);
  harness.setPageScroll(1);
  clock.advance(40);
  assert(!open() && !guide(), 'the hover timer opened search after the page moved');
  scroll(0);
  move(130);
  const held = guide();
  harness.dispatch('pointerdown', { target: held });
  harness.setPageScroll(1381);
  held.click();
  assert(!open() && !guide() && document.activeElement !== input, 'a held guide click opened search over the comments');

  harness.dispatch('keydown', { key: '/', code: 'Slash' });
  assert(open() && !guide(), 'scrolling disabled deliberate keyboard search');
  input.focus();
  scroll(1450);
  move(130);
  assert(open() && !guide() && document.activeElement === input, 'scrolling interrupted typing in search');
  harness.dispatch('keydown', { key: 'Escape', code: 'Escape', target: input });
  assert(!open() && document.activeElement === player && harness.pageScrollY === 1450, 'dismissing search lost focus or the reading position');
  scroll(0);
  assert(!open() && !guide(), 'scrolling back opened the bar without pointer input');
  move(130);
  held.click();
  assert(!open() && guide() !== held, 'a detached Search button activated the new hint');

  revealHeader(harness);
  const menu = document.createElement('div');
  menu.setAttribute('role', 'menu');
  document.body.append(menu);
  scroll(20);
  menu.remove();
  assert(!open(), 'an unrelated menu pinned the hover bar over the page');

  scroll(0);
  revealHeader(harness);
  const drawer = document.createElement('tp-yt-app-drawer');
  drawer.id = 'guide';
  drawer.setAttribute('opened', '');
  document.body.append(drawer);
  scroll(20);
  assert(open(), 'scrolling hid YouTube’s open navigation drawer');
  drawer.remove();
  move(130);
  assert(!open() && !guide(), 'leaving navigation reopened the guide in the thread');
}

function sampleHeaderKeyframe(animation, time = animation.currentTime ?? animation.options.duration) {
  const frames = animation.keyframes;
  const duration = Number(animation.options?.duration) || 1;
  const progress = Math.max(0, Math.min(1, time / duration));

  const points = frames.map((frame, index) => ({
    offset: frame.offset ?? (frames.length > 1 ? index / (frames.length - 1) : 1),
    frame
  }));

  let index = 0;

  while (index < points.length - 2 && points[index + 1].offset < progress) index += 1;
  const start = points[index];
  const end = points[Math.min(points.length - 1, index + 1)];
  const span = end.offset - start.offset;
  const mix = span > 0 ? Math.max(0, Math.min(1, (progress - start.offset) / span)) : 0;

  const parseY = (frame) => {
    const match = String(frame.transform || '').match(/translateY\((-?\d+(?:\.\d+)?)px\)/);

    return match ? Number(match[1]) : 0;
  };

  const y = parseY(start.frame) + (parseY(end.frame) - parseY(start.frame)) * mix;

  const opacity = start.frame.opacity === undefined && end.frame.opacity === undefined
    ? 1
    : (start.frame.opacity ?? 1) + ((end.frame.opacity ?? 1) - (start.frame.opacity ?? 1)) * mix;

  return { y, offset: -y, opacity };
}

async function testHeaderMotion() {
  const harness = await createHarness({ hideLiveChat: false });
  const { clock, document } = harness;
  const bar = document.createElement('ytd-masthead');
  const controls = document.createElement('div');
  controls.id = 'container';
  bar.append(controls);
  document.body.append(bar);

  const scroll = (top) => {
    harness.setPageScroll(top);
    harness.dispatch('scroll');
  };

  const moving = () => hasClass(harness, 'ytzt-sliding-header');
  const reading = () => hasClass(harness, 'ytzt-reading-header');
  const offset = () => sampleHeaderKeyframe(bar.lastAnimation).offset;
  const barOpacity = () => sampleHeaderKeyframe(bar.lastAnimation).opacity;
  const controlsOpacity = () => sampleHeaderKeyframe(controls.lastAnimation).opacity;
  const hover = () => harness.dispatch('mousemove', { clientX: 640, clientY: 3 });

  // Let the scheduled startup pass finish its player resize before counting frames.
  await harness.settle(1000);
  const rAFBeforeSlides = harness.animationFrameRequests;
  hover();
  clock.advance(130);
  assert(moving() && offset() === 56, 'hover snapped straight to the open bar');
  assert(
    bar.lastAnimation.playState === 'running' &&
    bar.lastAnimation.options.duration === 250 &&
    controls.lastAnimation.playState === 'running' &&
    controls.lastAnimation.options.duration === 250,
    'header slide did not run as an active 250ms compositor WAAPI animation'
  );

  for (const frame of bar.lastAnimation.keyframes) {
    const props = Object.keys(frame).filter((key) => key !== 'offset');
    assert(props.every((key) => key === 'transform' || key === 'opacity'), 'non-compositor property animated on header');
  }

  assert(barOpacity() === 0 && controlsOpacity() === 0, 'opening bar did not start hidden');
  clock.advance(125);
  assert(offset() >= 27.5 && offset() <= 28.5, 'hover stopped following the Smooth release curve');
  assert(barOpacity() === 1 && controlsOpacity() > 0.35 && controlsOpacity() < 0.5, 'wrong bar/control opacity split mid-slide');
  hover();
  assert(hasClass(harness, 'ytzt-reveal-header'), 'moving toward the sliding bar interrupted hover');
  clock.advance(125);
  assert(!moving() && offset() === 0 && bar.lastAnimation.canceled, 'hover never settled on the native header');
  harness.dispatch('mouseleave');
  clock.advance(250);
  assert(!moving() && offset() === 56, 'leaving the page did not finish closing the bar');
  assert(harness.animationFrameRequests === rAFBeforeSlides, 'free header open/close used requestAnimationFrame');

  scroll(150);
  const first = offset();
  assert(moving() && reading() && first > 49 && first < 56, 'a single wheel step snapped the whole bar into view');
  clock.advance(64);
  const during = offset();
  assert(during < first && during > 0, 'the bar did not slide after a wheel step');
  scroll(0);
  assert(!reading() && offset() >= during && offset() - during <= 9, 'reversal jumped to the previous target');
  clock.advance(250);
  assert(!moving() && offset() === 56, 'the old dropdown finished after reversal');
  assert(harness.animationFrameRequests === rAFBeforeSlides, 'scroll slide and reversal used requestAnimationFrame');

  scroll(59);
  assert(!moving() && !reading(), 'drift made the hidden header flicker');
  clock.advance(16);
  scroll(64);
  assert(offset() === 51 && moving() && controlsOpacity() === 0, 'the first 8px of travel must draw 5px after drift');
  clock.advance(300);
  scroll(81);
  assert(!moving() && offset() === 56, 'a single short wheel step flashed an empty strip of header');
  clock.advance(300);
  assert(!moving() && !reading() && offset() === 56, 'a short scroll stranded the header halfway');
  scroll(0);
  hover();
  clock.advance(420);

  for (const top of [5, 41, 65, 89, 123, 140]) {
    scroll(top);
    clock.advance(16);
    assert(reading() && !moving() && offset() === 0, 'hover dipped while the native reading header took over');
  }

  scroll(0);
  clock.advance(320);
  scroll(110);
  clock.advance(40);
  revealHeader(harness);
  clock.advance(300);
  assert(!moving() && offset() === 0, 'slash failed to take over a moving header');
  harness.dispatch('keydown', { key: 'Escape', code: 'Escape' });
  scroll(2000);
  clock.advance(300);
  const completed = bar.lastAnimation;
  scroll(450);
  assert(!moving() && reading() && bar.lastAnimation === completed, 'reading the thread restarted the animation');
  clock.advance(300);
  scroll(95);
  assert(!moving() && reading() && offset() === 0, 'one short step up pulled the settled bar off the page');

  // Consecutive trackpad deltas own the position. The autonomous release
  // between two events must not count as a second delta in the same direction.
  scroll(126);
  clock.advance(300);
  scroll(111);
  clock.advance(16);
  scroll(108);
  const drag = bar.lastAnimation;
  const dragControls = controls.lastAnimation;

  for (const y of [104, 98, 95, 92, 87, 85, 82, 79, 76, 73, 69, 66, 62, 59]) {
    clock.advance(16);
    scroll(y);
    assert(drag === bar.lastAnimation && controls.lastAnimation === dragControls, 'trackpad rebuilt header animations');
    assert(Math.abs(offset() - (109 - y)) < 0.1, 'release ran ahead of the scroll during a continuous gesture');
  }

  clock.advance(249);
  assert(moving(), 'first finish event stopped a reused trackpad slide');
  clock.advance(1);
  assert(!moving() && !reading() && offset() === 56, 'trackpad slide stayed active after release');
  scroll(150);
  clock.advance(300);
  scroll(0);
  clock.advance(48);
  assert(harness.animationFrameRequests === rAFBeforeSlides, 'header motion requested main-thread animation frames');
  document.fullscreenElement = document.body;
  harness.dispatch('fullscreenchange');
  clock.advance(300);
  assert(!moving() && !reading() && bar.lastAnimation.canceled, 'a slide survived native fullscreen');
  document.fullscreenElement = null;
  harness.dispatch('fullscreenchange');
  // Exiting fullscreen independently schedules a native player resize.
  const rAFBeforeReduced = harness.animationFrameRequests;
  harness.motion.matches = true;
  scroll(150);
  assert(reading() && !moving(), 'reduced motion started a slide');
  scroll(0);
  hover();
  clock.advance(160);
  assert(!moving() && hasClass(harness, 'ytzt-reveal-header'), 'reduced motion disabled the hover action');
  assert(harness.animationFrameRequests === rAFBeforeReduced, 'reduced motion requested animation frames');
}

async function testHeaderPerformanceAndInterruptions() {
  const harness = await createHarness({ hideLiveChat: false });
  const { clock, document } = harness;
  const { flexy } = appendPanelSurface(harness);
  const bar = document.createElement('ytd-masthead');
  const controls = document.createElement('div');
  controls.id = 'container';
  bar.append(controls);
  document.body.append(bar);
  const cards = document.createElement('button');
  cards.className = 'ytp-cards-button';
  let rectReads = 0;

  cards.getBoundingClientRect = () => {
    rectReads += 1;

    return { left: 654, top: 8, right: 690, bottom: 44, width: 36, height: 36 };
  };

  flexy.append(cards);
  await harness.settle();

  const scroll = (top) => {
    harness.setPageScroll(top);
    harness.dispatch('scroll');
  };

  const moving = () => hasClass(harness, 'ytzt-sliding-header');

  // 1. Stale finish callback after mid-slide reversal must never cancel the active slide.
  scroll(150);
  const firstAnim = bar.lastAnimation;
  const staleFinish = firstAnim.onfinish;
  clock.advance(64);
  scroll(0);
  const secondAnim = bar.lastAnimation;
  assert(firstAnim !== secondAnim && firstAnim.canceled && moving(), 'reversal did not replace the running slide');
  staleFinish();
  assert(moving() && !secondAnim.canceled && secondAnim.playState === 'running', 'stale finish callback killed the replacement slide');
  clock.advance(250);
  assert(!moving() && secondAnim.canceled && sampleHeaderKeyframe(secondAnim).offset === 56, 'replacement slide did not complete cleanly');

  // 2. Stale finish callback after fullscreen reset must not stop a later slide.
  harness.dispatch('mousemove', { clientX: 640, clientY: 3 });
  clock.advance(130);
  const preFullscreenFinish = bar.lastAnimation.onfinish;
  document.fullscreenElement = document.body;
  harness.dispatch('fullscreenchange');
  document.fullscreenElement = null;
  harness.dispatch('fullscreenchange');
  scroll(150);
  const postFullscreenAnim = bar.lastAnimation;
  preFullscreenFinish();
  assert(moving() && !postFullscreenAnim.canceled, 'stale pre-fullscreen finish callback stopped a new slide');
  clock.advance(250);
  assert(!moving() && sampleHeaderKeyframe(postFullscreenAnim).offset === 0, 'post-fullscreen slide did not finish');
  scroll(0);
  clock.advance(250);

  // 3. Mid-flight reversal from partial close to explicit `/` search opens cleanly.
  scroll(59);
  clock.advance(16);
  scroll(64);
  clock.advance(40);
  const beforeSlash = sampleHeaderKeyframe(bar.lastAnimation).offset;
  revealHeader(harness);
  const atSlash = sampleHeaderKeyframe(bar.lastAnimation).offset;
  assert(moving() && Math.abs(atSlash - beforeSlash) < 0.5, 'slash jumped instead of continuing from displayed position');
  clock.advance(250);
  assert(!moving() && sampleHeaderKeyframe(bar.lastAnimation).offset === 0, 'slash takeover did not finish opening');
  harness.dispatch('keydown', { key: 'Escape', code: 'Escape' });
  scroll(0);
  clock.advance(250);

  // 4. No read-after-write forced layout during finishHeaderHover or leaveHeader.
  let wroteDom = false;
  let scrollYReadAfterWrite = false;
  let pointerEventsMutated = false;

  const origToggle = document.documentElement.classList.toggle.bind(document.documentElement.classList);

  document.documentElement.classList.toggle = (name, force) => {
    if (name === 'ytzt-reveal-header') wroteDom = true;

    return origToggle(name, force);
  };

  harness.setScrollYObserver(() => {
    if (wroteDom) scrollYReadAfterWrite = true;
  });

  harness.dispatch('mousemove', { clientX: 600, clientY: 120 });
  const guide = document.querySelector('.ytzt-top-guide');
  assert(guide, 'guide did not appear in center approach');
  Object.defineProperty(guide.style, 'pointerEvents', {
    configurable: true,
    get() { return ''; },
    set() { pointerEventsMutated = true; }
  });

  const origRemove = guide.remove.bind(guide);

  guide.remove = () => {
    wroteDom = true;
    origRemove();
  };

  harness.dispatch('mousemove', { clientX: 600, clientY: 20 });
  wroteDom = false;
  scrollYReadAfterWrite = false;
  clock.advance(130);
  assert(!pointerEventsMutated, 'finishHeaderHover mutated guide pointerEvents before hit testing');
  assert(!scrollYReadAfterWrite, 'finishHeaderHover read window.scrollY after DOM/class writes');

  wroteDom = false;
  scrollYReadAfterWrite = false;
  harness.dispatch('mouseleave');
  assert(!scrollYReadAfterWrite, 'leaveHeader read window.scrollY after DOM/class writes');

  clock.advance(250);
  harness.dispatch('mousemove', { clientX: 600, clientY: 120 });
  const scrollGuide = document.querySelector('.ytzt-top-guide');
  assert(scrollGuide, 'guide did not reappear before scroll check');
  const origScrollRemove = scrollGuide.remove.bind(scrollGuide);

  scrollGuide.remove = () => {
    wroteDom = true;
    origScrollRemove();
  };

  wroteDom = false;
  scrollYReadAfterWrite = false;
  scroll(150);
  assert(!scrollYReadAfterWrite, 'scroll handler read window.scrollY after DOM/class writes');
  scroll(0);
  harness.setScrollYObserver(null);
  document.documentElement.classList.toggle = origToggle;
  clock.advance(250);

  // 5. Hot-path mousemove overhead: outside approach and in docked clearance must not churn layout.
  harness.dispatch('mousemove', { clientX: 640, clientY: 300 });
  const rectBeforeOutside = rectReads;
  const styleBeforeOutside = harness.computedStyleCalls;

  for (let i = 0; i < 30; i += 1) {
    harness.dispatch('mousemove', { clientX: 400 + i * 10, clientY: 300 });
  }

  assert(rectReads === rectBeforeOutside && harness.computedStyleCalls === styleBeforeOutside, 'pointer outside header approach triggered layout or style reads');

  harness.setWidth(1066);
  const rectBeforeClearance = rectReads;
  const styleBeforeClearance = harness.computedStyleCalls;

  for (let i = 0; i < 20; i += 1) {
    harness.dispatch('mousemove', { clientX: 650 + i, clientY: 20 });
  }

  assert(rectReads - rectBeforeClearance <= 1, 'mousemove beside docked Info button repeatedly forced layout');
  assert(harness.computedStyleCalls === styleBeforeClearance, 'mousemove beside docked Info button scanned overlays');

  // 6. CSS contract: sliding ytd-masthead must not be overridden by transform: none !important or permanent will-change.
  const css = fs.readFileSync(path.join(__dirname, '..', 'src/zen.css'), 'utf8');
  assert(
    css.includes(':not(.ytzt-sliding-header) ytd-masthead') &&
    !/ytd-masthead\s*,\s*#masthead-container\)\s*\{[^}]*transform:\s*none\s*!important/.test(css),
    'zen.css overrides sliding ytd-masthead transform with !important'
  );
  const headerCss = css.slice(0, css.indexOf('ytzt-watch-page ytd-app {'));
  assert(!/will-change\s*:/.test(headerCss), 'header has a permanent will-change');

  // The former fullscreen query invalidated the whole page as the guide
  // appeared. Both stylesheets are loaded for every watch page.
  const returns = fs.readFileSync(path.join(__dirname, '..', 'src/returns.css'), 'utf8');

  for (const sheet of [css, returns]) {
    assert(!/:has\(\s*:fullscreen\s*\)/.test(sheet), 'fullscreen check made hint insertion restyle the page');
    assert(sheet.includes(':-webkit-full-screen-ancestor'), 'lost the native descendant fullscreen guard');
  }
}

async function testHeaderAndReading() {
  const harness = await createHarness({ hideLiveChat: false });
  const { document, clock } = harness;
  const { flexy, below } = appendPanelSurface(harness);
  const player = document.createElement('div');
  player.id = 'movie_player';
  player.getBoundingClientRect = () => ({ height: 800, bottom: 800 - harness.pageScrollY });
  const actions = document.createElement('div');
  actions.className = 'ytp-chrome-top-buttons';
  player.append(actions);
  flexy.append(player);
  const bar = document.createElement('ytd-masthead');
  const upload = document.createElement('input');
  const field = document.createElement('input');
  field.setAttribute('name', 'search_query');
  field.setAttribute('placeholder', 'Buscar');
  bar.append(upload, field);
  document.body.append(bar);
  await harness.settle();
  const search = () => actions.querySelector('.ytzt-search');
  const pill = () => document.querySelector('.ytzt-back-video');
  const escape = () => harness.dispatch('keydown', { key: 'Escape', code: 'Escape', target: document.activeElement });

  const scroll = (y) => {
    harness.setPageScroll(y);
    harness.dispatch('scroll');
  };

  assert(!search(), 'Zen added a Search icon to the native player controls');
  harness.dispatch('mousemove', { clientX: 640, clientY: 140 });
  const hint = document.querySelector('.ytzt-top-guide');
  assert(hint, 'approaching the center did not offer the Search hint');
  hint.click();
  assert(document.activeElement === field && hasClass(harness, 'ytzt-reveal-header'), 'Search did not focus the native text field');
  assert(escape().defaultPrevented && document.activeElement === player, 'Search did not return focus to the player');

  harness.dispatch('mousemove', { clientX: 640, clientY: 81 });
  clock.advance(420);
  const held = document.querySelector('.ytzt-top-guide');
  harness.dispatch('pointerdown', { target: held });
  harness.dispatch('focusout', { target: player, relatedTarget: held });
  await flushMicrotasks();
  assert(held?.isConnected, 'focus leaving the player removed Search before the click landed');
  held.click();
  assert(document.activeElement === field && escape().defaultPrevented, 'the guide could not activate an already open header');

  for (const y of [0, 22, 56, 60, 91, 112, 120]) {
    scroll(y);
    clock.advance(300);
    assert(hasClass(harness, 'ytzt-reading-header') === (y >= 84), 'wrong resting side of the slide at ' + y);
    assert(!hasClass(harness, 'ytzt-sliding-header') && !search(), 'the header stayed halfway open or kept a redundant control');
    revealHeader(harness);
    field.focus();
    escape();
    assert(!hasClass(harness, 'ytzt-reveal-header') && harness.pageScrollY === y, 'dismissing Search moved the page');
  }

  scroll(799);
  clock.advance(200);
  assert(!pill(), 'pill appeared over the player');
  // Back to video appears on the scroll that takes the video away, with its
  // label, then folds to the arrow in place.
  scroll(800);
  assert(pill() && !pill().hidden && pill().getAttribute('aria-keyshortcuts') === 'Escape', 'pill or Esc hint missing');
  const initialPill = pill();
  assert(initialPill.classList.contains('ytzt-arrive'), 'reading return had no entrance');
  initialPill.dispatchEvent({ type: 'animationend' });
  assert(!pill().classList.contains('ytzt-compact'), 'the first reveal did not introduce the label');
  const introWrites = () => harness.storage.local.writes.filter((values) => 'backToVideoIntroCount' in values);
  // Leaving before the label folds does not spend the introduction: it
  // plays again in full, and only a finished fold counts.
  clock.advance(1000);
  scroll(0);
  clock.advance(1000);
  assert(introWrites().length === 0, 'an interrupted introduction was counted');
  scroll(800);
  assert(!pill().hidden && !pill().classList.contains('ytzt-compact'), 'an interrupted introduction did not play again');
  scroll(830);
  clock.advance(1799);
  assert(!pill().classList.contains('ytzt-compact'), 'the label folded early');
  clock.advance(1);
  assert(!pill().hidden && pill().classList.contains('ytzt-compact') && !pill().style.top, 'the label did not fold to the arrow in place');
  assert(introWrites().length === 1 && introWrites()[0].backToVideoIntroCount === 1, 'a finished introduction was not counted once');
  pill().focus();
  scroll(855);
  assert(!pill().hidden && document.activeElement === pill(), 'scrolling removed keyboard focus from the return');
  // Once per video: the same video brings back only the arrow.
  scroll(0);
  clock.advance(200);
  scroll(900);
  assert(!pill().hidden && pill().classList.contains('ytzt-compact'), 'the label introduced itself twice on one video');
  assert(introWrites().length === 1, 'returning to an introduced video counted again');
  const link = document.createElement('a');
  below.append(link);
  harness.setWidth(1280);
  scroll(881);
  const draft = document.createElement('textarea');
  below.append(draft);
  draft.focus();
  harness.dispatch('focusin', { target: draft });
  assert(pill().hidden && !escape().defaultPrevented && harness.pageScrollY === 881, 'pill or Esc intercepted a draft');
  field.focus();
  harness.dispatch('focusin', { target: field });
  scroll(84);
  assert(hasClass(harness, 'ytzt-reveal-header') && document.activeElement === field, 'scroll hid the native Search field during editing');
  scroll(881);
  clock.advance(175);
  assert(pill().hidden && escape().defaultPrevented && harness.pageScrollY === 881, 'Esc left the page during Search');
  assert(document.activeElement === document.body, 'Search focused the offscreen player');
  link.focus();
  revealHeader(harness);
  field.focus();
  harness.dispatch('focusin', { target: field, relatedTarget: link });
  assert(escape().defaultPrevented && document.activeElement === link && harness.pageScrollY === 881, 'Esc missed the comment that opened Search');
  field.focus();
  harness.dispatch('focusin', { target: field, relatedTarget: link });
  link.remove();
  assert(escape().defaultPrevented && document.activeElement === document.body, 'Esc tried to focus a retired comment');
  assert(escape().defaultPrevented && harness.pageScrollY === 0, 'Esc did not return to video');
  scroll(940);
  clock.advance(200);
  pill().click();
  assert(harness.pageScrollY === 0 && document.activeElement === player, 'click did not return to playback');

  // Each new video gets the same full introduction until only the arrow appears.
  const folds = [];

  for (const id of ['second', 'third', 'fourth', 'fifth']) {
    harness.location.search = '?v=' + id;
    harness.location.href = 'https://www.youtube.com/watch?v=' + id;
    scroll(0);
    clock.advance(200);
    scroll(900);
    const label = !pill().classList.contains('ytzt-compact');
    clock.advance(1799);
    const held = !pill().classList.contains('ytzt-compact');
    clock.advance(201);
    folds.push(label ? (held ? 'label' : 'short') : 'arrow');
  }

  assert(folds.join() === 'label,label,label,arrow', 'the introductions did not stay whole until the arrow: ' + folds.join());
  scroll(0);
  clock.advance(200);

  // Back to video can be turned off: no pill.
  harness.storage.emit({ videoReturnEnabled: { newValue: false } });
  await harness.settle();
  scroll(900);
  clock.advance(200);
  assert((!pill() || pill().hidden) && harness.pageScrollY === 900, 'Back to video showed while off');
  harness.storage.emit({ videoReturnEnabled: { newValue: true } });
  await harness.settle();
  scroll(0);
  clock.advance(200);
  harness.storage.emit({ revealHeaderOnHover: { newValue: false } });
  await harness.settle();
  scroll(910);
  assert(!search() && !hasClass(harness, 'ytzt-reading-header'), 'opt-out left automatic Search enabled');
  revealHeader(harness);
  escape();
  harness.storage.emit({ hideHeader: { newValue: false } });
  await harness.settle(190);
  assert(!search() && !hasClass(harness, 'ytzt-hide-header') && !pill().hidden, 'permanent bar duplicated Search or lost the pill');
  harness.document.fullscreenElement = player;
  harness.dispatch('fullscreenchange');
  assert(pill().hidden && !escape().defaultPrevented, 'returns intercepted fullscreen');
  harness.document.fullscreenElement = null;
  harness.dispatch('fullscreenchange');
  harness.dispatch('keydown');
  assert(!pill() && !search(), 'leaving Zen kept page controls');
}

async function testPanelMotion() {
  const harness = await createHarness({ hideLiveChat: false });
  const { document, storage, clock } = harness;
  const { flexy } = appendPanelSurface(harness);
  const player = document.createElement('div');
  player.id = 'movie_player';
  const controls = document.createElement('div');
  controls.className = 'ytp-fullscreen-quick-actions';
  const video = document.createElement('video');
  video.className = 'html5-main-video';
  video.videoWidth = 1920;
  video.videoHeight = 1080;
  player.append(controls);
  player.append(video);
  const stage = document.createElement('div');
  stage.id = 'player-full-bleed-container';
  const light = document.createElement('div');
  light.id = 'cinematics';
  stage.append(light);
  stage.append(player);
  flexy.append(stage);
  const panel = document.createElement('ytd-engagement-panel-section-list-renderer');
  flexy.append(panel);
  harness.setWidth(1440);
  const visible = 'ENGAGEMENT_PANEL_VISIBILITY_EXPANDED';
  const collapsed = 'ENGAGEMENT_PANEL_VISIBILITY_HIDDEN';
  const header = document.createElement('ytd-engagement-panel-title-header-renderer');
  const close = document.createElement('button');
  close.setAttribute('aria-label', 'Close');
  header.append(close);
  panel.append(header);
  close.addEventListener('click', () => panel.setAttribute('visibility', collapsed));
  const escape = () => harness.dispatch('keydown', { key: 'Escape', code: 'Escape', target: player });
  panel.getBoundingClientRect = () => ({ left: 1096, right: 1424, width: 328, height: 868 });
  player.getBoundingClientRect = () => {
    const open = panel.getAttribute('visibility') === visible;
    const stacked = flexy.hasAttribute('is-single-column');

    return { width: open && !stacked ? 1080 : 1440, height: stacked && open ? 450 : 900, bottom: 900 };
  };

  async function change(open, pointer = true) {
    if (pointer) harness.dispatch('pointerdown', { target: controls });
    panel.setAttribute('visibility', open ? visible : collapsed);
    await harness.settle();
  }

  const moving = () => player.hasAttribute('data-ytzt-moving');
  const leaving = () => panel.hasAttribute('data-ytzt-leaving');
  await harness.settle(1300);
  await change(true, false);
  await change(false, false);
  assert(!panel.lastAnimation && !moving(), 'automatic mount or startup close animated');
  await change(true);
  const entrance = panel.lastAnimation;
  assert(entrance?.options.duration === 290 && moving(), 'pointer did not move the player and panel together');
  assert(video.lastAnimation.keyframes[0].transform.startsWith('translate(180px, 0px) scale(1.333'), 'wide picture did not preserve its aspect ratio');
  assert(light.lastAnimation.keyframes[0].transform.startsWith('translate(180px, 0px) scale(1.333'), 'ambient lighting snapped to the final width');
  const stale = entrance.onfinish;
  clock.advance(145);
  await change(false);
  assert(entrance.canceled && leaving() && moving(), 'reversal did not reuse the closing renderer');
  assert(panel.lastAnimation.options.duration === 135 && panel.lastAnimation.keyframes[0].transform === 'translateX(180.5px)', 'reversal restarted from an endpoint');
  assert(panel.lastAnimation.keyframes[0].opacity === 1, 'the opaque panel flashed translucent at reversal');
  stale();
  assert(moving() && leaving(), 'stale completion canceled the newer slide');
  clock.advance(140);
  assert(!leaving() && !moving() && video.lastAnimation.canceled, 'exit left a player or panel override');
  // Quick slide is retired. A saved 'quick' still plays Smooth.
  storage.emit({ panelMotion: { newValue: 'quick' } });
  await harness.settle();
  video.videoWidth = 720;
  video.videoHeight = 1280;
  await change(true);
  assert(panel.lastAnimation.options.duration === 290 && panel.lastAnimation.keyframes[0].opacity === undefined, 'a saved Quick slide changed the Smooth slide');
  assert(video.lastAnimation.keyframes[0].transform.endsWith('scale(1)'), 'portrait video stretched');
  storage.emit({ animations: { newValue: false } });
  await harness.settle();
  assert(!moving() && hasClass(harness, 'ytzt-motion-off'), 'switch did not end an in-flight slide');
  const last = panel.lastAnimation;
  assert(escape().defaultPrevented, 'Escape was ignored with animations off');
  await harness.settle();
  assert(panel.lastAnimation === last && !leaving() && panel.getAttribute('visibility') === collapsed, 'disabled motion played a closing slide');

  // Each part can be turned off on its own while Animations stays on.
  storage.emit({ animations: { newValue: true }, animatePanels: { newValue: false }, animateTopBar: { newValue: false } });
  await harness.settle();
  await change(true);
  assert(panel.lastAnimation === last && !moving() && !hasClass(harness, 'ytzt-motion-off') &&
    hasClass(harness, 'ytzt-header-motion-off') && !hasClass(harness, 'ytzt-returns-motion-off'), 'side panels still slid with their animation off');
  await change(false);
  storage.emit({ animatePanels: { newValue: true }, animateTopBar: { newValue: true } });
  await harness.settle();
  assert(!hasClass(harness, 'ytzt-header-motion-off'), 'turning the top bar animation back on was ignored');
  storage.emit({ animations: { newValue: true } });
  harness.motion.matches = true;
  await change(true);
  assert(panel.lastAnimation === last && !moving(), 'reduced motion was ignored');
  escape();
  await harness.settle();
  assert(!leaving() && panel.lastAnimation === last, 'reduced motion played the Escape slide');
  harness.motion.matches = false;
  await change(true, false);
  assert(escape().defaultPrevented && document.activeElement === player, 'Escape did not restore focus before the slide');
  await harness.settle();
  const exit = panel.lastAnimation;
  assert(leaving() && moving() && exit.options.duration === 270, 'Escape did not use the Smooth exit');
  harness.dispatch('keydown', { key: 'Escape', code: 'Escape', repeat: true });
  clock.advance(271);
  assert(!leaving() && !moving() && exit.canceled, 'Escape left a stale motion layer');
  await change(true, false);
  await change(false, false);
  assert(!leaving() && panel.lastAnimation === exit, 'Escape animated an unrelated automatic close');
  flexy.setAttribute('is-single-column', '');
  await change(true);
  assert(panel.lastAnimation.keyframes[0].transform === 'translateY(451px)', 'single-column layout slid in horizontally');
  clock.advance(145);
  escape();
  await harness.settle();
  assert(leaving() && panel.lastAnimation.options.duration === 135 && panel.lastAnimation.keyframes[0].transform === 'translateY(225.5px)', 'Escape restarted a partial drawer at full size');
  harness.dispatch('resize', { isTrusted: true });
  assert(!moving() && !leaving() && panel.lastAnimation.canceled, 'trusted resize kept outdated transforms');
}

async function testPanelReplacement() {
  for (const style of ['quick', 'together']) {
    const harness = await createHarness({ hideLiveChat: false, panelMotion: style, playlistLocation: 'card' });
    const { flexy, secondary } = appendPanelSurface(harness);
    const { document, clock } = harness;
    const player = document.createElement('div');
    player.id = 'movie_player';
    const controls = document.createElement('div');
    controls.className = 'ytp-fullscreen-quick-actions';
    const trigger = document.createElement('button');
    trigger.className = 'ytp-playlist-menu-button';
    player.append(controls, trigger);
    flexy.append(player);
    const playlist = document.createElement('ytd-playlist-panel-renderer');
    playlist.id = 'playlist';
    flexy.setAttribute('playlist', '');
    const comments = document.createElement('ytd-engagement-panel-section-list-renderer');
    const header = document.createElement('ytd-engagement-panel-title-header-renderer');
    const close = document.createElement('button');
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', () => comments.setAttribute('visibility', 'ENGAGEMENT_PANEL_VISIBILITY_HIDDEN'));
    header.append(close);
    comments.append(header);
    secondary.append(comments, playlist);
    player.getBoundingClientRect = () => ({ width: 920, height: 800, bottom: 800 });
    playlist.getBoundingClientRect = () => ({ left: 920, right: 1280, width: 360, height: 800 });
    comments.getBoundingClientRect = () => ({ left: 936, right: 1264, width: 328, height: 768 });
    const showComments = () => comments.setAttribute('visibility', 'ENGAGEMENT_PANEL_VISIBILITY_EXPANDED');
    await harness.settle(1300);
    showComments();
    await harness.settle();
    // A saved 'quick' from before the retirement plays Smooth too.
    const duration = 290;
    // Switching overlaps the panels ("Side + overlap"): the old one leaves in
    // 220 ms while the new one arrives in 300 ms, 60 ms later. In fake time
    // the delay is ignored, so 300 ms covers both.
    const swapTime = 300;

    async function swap(next) {
      harness.dispatch('pointerdown', { target: trigger });

      if (next === playlist) harness.dispatch('click', { target: trigger });
      else showComments();
      await harness.settle();
    }

    for (const [old, next] of [[comments, playlist], [playlist, comments]]) {
      await swap(next);
      const entrance = next.lastAnimation;
      assert(entrance?.options.duration === 300 && entrance.options.delay === 60 && entrance.keyframes[0].transform === 'translateX(12px)' &&
        entrance.keyframes[0].opacity === 0 && entrance.options.easing === 'cubic-bezier(.4,0,.2,1)', 'panel replacement slid in instead of swapping in place');
      assert(old.getAttribute('data-ytzt-leaving') === 'swap' && old.lastAnimation?.options.duration === 220 &&
        old.lastAnimation.keyframes[1].transform === 'translateX(-12px)' && old.lastAnimation.keyframes[1].opacity === 0,
      'the old panel did not rise and fade');
      assert(!player.hasAttribute('data-ytzt-moving'), 'switching resized an already docked video');
      clock.advance(swapTime);
      assert(!old.hasAttribute('data-ytzt-leaving') && entrance.canceled, 'replacement left duplicate controls');
    }

    // A native list can finish opening a task after the click. Keep the
    // current panel while waiting so no full-width player frame slips in.
    playlist.setAttribute('collapsed', '');
    await swap(playlist);
    await harness.settle(50);
    assert(comments.getAttribute('visibility') === 'ENGAGEMENT_PANEL_VISIBILITY_EXPANDED' &&
      !comments.hasAttribute('data-ytzt-leaving'), 'closed Comments before YouTube expanded the playlist');
    playlist.removeAttribute('collapsed');
    await harness.settle();
    assert(hasClass(harness, 'ytzt-playlist-open') && comments.getAttribute('data-ytzt-leaving') === 'swap' &&
      playlist.lastAnimation.options.duration === 300 && !player.hasAttribute('data-ytzt-moving'), 'lost the delayed playlist switch');
    clock.advance(swapTime);
    await swap(comments);
    clock.advance(swapTime);
    playlist.setAttribute('collapsed', '');
    await swap(playlist);
    await harness.settle(1250);
    playlist.removeAttribute('collapsed');
    await harness.settle();
    assert(!hasClass(harness, 'ytzt-playlist-open') &&
      comments.getAttribute('visibility') === 'ENGAGEMENT_PANEL_VISIBILITY_EXPANDED', 'stale list displaced Comments');

    // The main-world Comments toggle consumes the click. Its visibility
    // change may arrive before the list finishes expanding, or in the same batch.
    for (const choice of ['close', 'chat', 'escape']) {
      playlist.setAttribute('collapsed', '');
      await swap(playlist);

      if (choice === 'escape') harness.dispatch('keydown', { key: 'Escape', code: 'Escape' });
      else if (choice === 'chat') flexy.setAttribute('live-chat-present-and-expanded', '');
      else close.click();
      playlist.removeAttribute('collapsed');
      await harness.settle();
      assert(!hasClass(harness, 'ytzt-playlist-open') && hasClass(harness, 'ytzt-chat-open') === (choice === 'chat'),
        'delayed playlist overrode the newer ' + choice + ' action');
      flexy.removeAttribute('live-chat-present-and-expanded');
      await swap(comments);
      clock.advance(swapTime);
    }

    await swap(playlist);
    const halfway = playlist.lastAnimation;
    clock.advance(77);
    await swap(comments);
    assert(playlist.lastAnimation === halfway && halfway.currentTime === 77 && playlist.hasAttribute('data-ytzt-leaving'), 'rapid return restarted the swap');
    clock.advance(27);
    assert(halfway.currentTime === 50 && comments.lastAnimation.currentTime === 50, 'the two lists did not reverse together');
    clock.advance(51);
    assert(halfway.canceled && !playlist.hasAttribute('data-ytzt-leaving') && !comments.hasAttribute('data-ytzt-leaving'), 'a reversed swap left an inert list');
    await swap(playlist);
    clock.advance(66);
    const escape = harness.dispatch('keydown', { key: 'Escape', code: 'Escape', target: trigger });
    await harness.settle();
    const exit = 270;
    assert(escape.defaultPrevented && comments.lastAnimation.options.duration === exit &&
      playlist.lastAnimation.options.duration === exit, 'Escape snapped midway through a panel switch');
    assert(comments.lastAnimation.keyframes[1].translate === '361px 0' &&
      playlist.lastAnimation.keyframes[1].translate === '361px 0', 'Escape separated the moving edges');
    clock.advance(exit);
    assert(!comments.hasAttribute('data-ytzt-leaving') && !playlist.hasAttribute('data-ytzt-leaving') &&
      !player.hasAttribute('data-ytzt-moving'), 'Escape left a panel over the player');
    await swap(comments);
    clock.advance(duration);
    flexy.setAttribute('is-single-column', '');
    playlist.getBoundingClientRect = () => ({ top: 400, bottom: 800, height: 400, width: 390 });
    comments.getBoundingClientRect = () => ({ top: 416, bottom: 784, height: 368, width: 358 });
    player.getBoundingClientRect = () => ({ width: 390, height: 400, bottom: 400 });
    await swap(playlist);
    assert(playlist.lastAnimation.keyframes[0].transform === 'translateX(12px)' &&
      comments.lastAnimation.keyframes[1].transform === 'translateX(-12px)', 'stacked replacement did not swap in place');
    clock.advance(swapTime);

    // YouTube can leave an expanded ad detail card behind Comments.
    const details = document.createElement('ytd-engagement-panel-section-list-renderer');
    details.setAttribute('target-id', 'engagement-panel-ads');
    const adHeader = document.createElement('div');
    adHeader.id = 'header';
    const lockup = document.createElement('panel-ad-header-image-lockup-view-model');
    const center = document.createElement('button');
    center.addEventListener('click', () => assert(false, 'opened My Ad Center'));
    const toggle = document.createElement('toggle-button-view-model');
    const collapse = document.createElement('button');
    collapse.setAttribute('aria-pressed', 'false');
    collapse.addEventListener('click', () => {
      details.setAttribute('visibility', 'ENGAGEMENT_PANEL_VISIBILITY_COLLAPSED');
      collapse.setAttribute('aria-pressed', 'true');
    });
    toggle.append(collapse);
    lockup.append(center, toggle);
    adHeader.append(lockup);
    details.append(adHeader);
    secondary.append(details);
    details.setAttribute('visibility', 'ENGAGEMENT_PANEL_VISIBILITY_EXPANDED');
    await harness.settle(1300);
    await swap(comments);
    assert(details.getAttribute('visibility') === 'ENGAGEMENT_PANEL_VISIBILITY_COLLAPSED', 'ad details stayed expanded behind Comments');
    clock.advance(swapTime);
    await swap(playlist);
    assert(hasClass(harness, 'ytzt-playlist-open'), 'returning ad details overtook the requested playlist');

    // Comments still loading: keep the old panel until the first comment arrives.
    clock.advance(swapTime);
    comments.setAttribute('target-id', 'engagement-panel-comments-section');
    await swap(comments);
    const loading = comments.lastAnimation;
    assert(loading.playState === 'paused' && playlist.lastAnimation.playState === 'paused' &&
      playlist.getAttribute('data-ytzt-leaving') === 'swap', 'loading Comments swapped in before it had a comment');
    comments.append(document.createElement('ytd-comment-view-model'));
    await harness.settle();
    assert(loading.playState === 'running', 'loaded Comments did not swap in');
    clock.advance(swapTime);
    assert(!playlist.hasAttribute('data-ytzt-leaving'), 'the swap after loading left the old panel behind');
  }
}

async function testChatMotion() {
  const harness = await createHarness({ hideLiveChat: false });
  const { document, clock, storage } = harness;
  const { flexy } = appendPanelSurface(harness);
  const player = document.createElement('div');
  player.id = 'movie_player';
  const controls = document.createElement('div');
  controls.className = 'ytp-fullscreen-quick-actions';
  player.append(controls);
  flexy.append(player);
  const chat = document.createElement('ytd-live-chat-frame');
  chat.id = 'chat';
  chat.getBoundingClientRect = () => ({ left: 1038, right: 1440, width: 402, height: 900 });
  const frame = document.createElement('iframe');
  const inside = new FakeDocument();
  frame.contentDocument = inside;
  const header = inside.createElement('yt-live-chat-header-renderer');
  const close = inside.createElement('div');
  close.id = 'close-button';
  const button = inside.createElement('button');
  close.append(button);
  header.append(close);
  inside.body.append(header);
  chat.append(frame);
  flexy.append(chat);
  harness.setWidth(1440);
  let clicks = 0;
  let delayed = false;
  button.addEventListener('click', () => {
    clicks++;

    if (!delayed) flexy.removeAttribute('live-chat-present-and-expanded');
  });

  function clickClose() {
    const event = {
      type: 'click', button: 0, detail: 1, cancelable: true, target: button,
      preventDefault() { this.defaultPrevented = true; },
      stopImmediatePropagation() {}
    };

    inside.dispatchEvent(event);

    return event.defaultPrevented;
  }

  await harness.settle(1300);
  flexy.setAttribute('live-chat-present-and-expanded', '');
  await harness.settle();
  assert(clickClose() && chat.hasAttribute('data-ytzt-leaving'), 'the native chat frame disappeared before its slide');
  clock.advance(269);
  assert(!clicks, 'the iframe navigated during its slide');
  clock.advance(1);
  await harness.settle();
  assert(clicks === 1 && !chat.hasAttribute('data-ytzt-leaving'), 'chat did not close exactly once');
  flexy.setAttribute('live-chat-present-and-expanded', '');
  await harness.settle();
  const escape = () => harness.dispatch('keydown', { key: 'Escape', code: 'Escape', target: player });
  assert(escape().defaultPrevented && chat.hasAttribute('data-ytzt-leaving'), 'Escape blanked live chat');
  clock.advance(90);
  const exit = chat.lastAnimation;
  escape();
  assert(chat.lastAnimation === exit && clicks === 1, 'second Escape restarted the chat exit');
  clock.advance(180);
  await harness.settle();
  assert(clicks === 2 && !chat.hasAttribute('data-ytzt-leaving'), 'Escape did not commit exactly one native chat close');
  flexy.setAttribute('live-chat-present-and-expanded', '');
  await harness.settle();

  // The iframe's × can take another 400 ms to collapse the watch page.
  // During that gap the slide is over, but the player must stay wide.
  delayed = true;
  let resizes = 0;
  harness.windowListeners.get('resize').push(() => { resizes++; });
  const waiting = () => chat.getAttribute('data-ytzt-leaving') === 'pending';
  frame.focus();
  assert(clickClose(), 'the chat header did not start closing');
  assert(document.activeElement === player, 'Escape remained trapped in the closing chat frame');
  const leaving = chat.lastAnimation;
  await harness.settle(40);
  assert(resizes === 1 && clicks === 2, 'the timeline kept the narrow width until the native chat close');
  await harness.settle(230);
  assert(clicks === 3 && waiting() && !player.hasAttribute('data-ytzt-moving'), 'chat snapped back before YouTube confirmed the close');
  assert(clickClose() && escape().defaultPrevented, 'a repeated close reached YouTube while chat was closing');
  await harness.settle(400);
  assert(waiting() && chat.lastAnimation === leaving && clicks === 3, 'chat replayed the close while waiting for YouTube');
  controls.focus();
  flexy.removeAttribute('live-chat-present-and-expanded');
  await harness.settle();
  assert(document.activeElement === controls, 'late confirmation displaced focus from another control');
  assert(!chat.hasAttribute('data-ytzt-leaving') && chat.lastAnimation === leaving, 'native confirmation started a second slide');

  flexy.setAttribute('live-chat-present-and-expanded', '');
  await harness.settle();
  assert(clickClose(), 'reopening chat left the close button blocked');
  await harness.settle(270);
  assert(waiting() && clicks === 4, 'the slide released the chat too soon');
  await harness.settle(1400);
  assert(waiting() && clicks === 4, 'a slow native close was mistaken for an ignored click');
  await harness.settle(1099);
  assert(waiting(), 'a stale close timer released the new chat');
  const beforeRetry = resizes;
  await harness.settle(1);
  assert(!chat.hasAttribute('data-ytzt-leaving') && clicks === 4 && resizes === beforeRetry + 1, 'an ignored close failed to restore chat and controls');

  assert(clickClose(), 'a failed close could not be retried');
  clock.advance(90);
  harness.dispatch('resize', { isTrusted: true });
  await harness.settle(100);
  assert(waiting() && clicks === 5, 'resize lost or replayed the native close');
  flexy.removeAttribute('live-chat-present-and-expanded');
  await harness.settle();
  assert(!chat.hasAttribute('data-ytzt-leaving'), 'resized chat remained hidden after confirmation');
  flexy.setAttribute('live-chat-present-and-expanded', '');
  await harness.settle();
  assert(clickClose(), 'could not start closing chat before changing settings');
  clock.advance(90);
  storage.emit({ animations: { newValue: false } });
  await harness.settle(400);
  assert(waiting() && clicks === 6, 'disabling animations exposed a chat still waiting for collapse');
  flexy.removeAttribute('live-chat-present-and-expanded');
  await harness.settle();
  assert(!chat.hasAttribute('data-ytzt-leaving'), 'disabling motion left a stale chat override');
  flexy.setAttribute('live-chat-present-and-expanded', '');
  await harness.settle();
  assert(!clickClose(), 'motion off still intercepted live chat');
  storage.emit({ animations: { newValue: true } });
  await harness.settle();
  assert(clickClose(), 'reenabling motion did not restore chat exit');
  await harness.settle(270);
  assert(waiting() && clicks === 7, 'chat did not reach the pending state before fullscreen');
  document.fullscreenElement = player;
  harness.dispatch('fullscreenchange');
  assert(!chat.hasAttribute('data-ytzt-leaving') && !clickClose(), 'fullscreen retained the chat override or click listener');
  document.fullscreenElement = null;
  harness.dispatch('fullscreenchange');
  await harness.settle(2600);
  assert(clicks === 7 && clickClose(), 'fullscreen replayed the old click or blocked the next exit');
  frame.contentDocument = new FakeDocument();
  frame.dispatchEvent({ type: 'load' });
  clock.advance(300);
  assert(clicks === 7 && !clickClose(), 'a replaced chat document kept its pending click or listener');
}

async function testWatchReturns() {
  const harness = await createHarness({ hideLiveChat: false });
  const { document, clock } = harness;
  const { flexy, below } = appendPanelSurface(harness);

  function add(parent, tag, className = '', id = '') {
    const node = document.createElement(tag);
    node.className = className;
    node.id = id;
    parent.append(node);

    return node;
  }

  const player = add(flexy, 'div', '', 'movie_player');
  player.getBoundingClientRect = () => ({ height: 800, bottom: 800 - harness.pageScrollY });
  const video = add(player, 'video', 'html5-main-video');
  video.currentTime = 87;
  video.duration = 3710;
  const more = add(add(player, 'div', 'ytp-fullscreen-quick-actions'), 'button');
  more.setAttribute('aria-label', 'More actions');
  const progress = add(player, 'div', 'ytp-progress-bar');
  const chapter = add(add(flexy, 'ytd-macro-markers-list-item-renderer'), 'a');
  chapter.setAttribute('href', '/watch?v=lag-check');
  const transcript = add(flexy, 'macro-markers-panel-item-view-model');
  const row = add(below, 'ytd-comment-view-model');
  const stamp = add(row, 'a');
  stamp.setAttribute('href', '/watch?v=lag-check&t=70s');
  const trigger = add(add(row, 'div', '', 'action-menu'), 'button');
  const menu = add(document.body, 'ytd-menu-popup-renderer');
  const items = add(menu, 'div', '', 'items');
  const report = add(items, 'ytd-menu-service-item-renderer');
  const notice = () => document.querySelector('.ytzt-playback-return');
  const action = (kind) => menu.querySelector('.ytzt-' + kind);
  const pill = () => document.querySelector('.ytzt-back-video');
  const escape = () => harness.dispatch('keydown', { key: 'Escape', code: 'Escape' });

  function close() {
    menu.style.display = 'none';
    harness.dispatch('yt-popup-closed', { target: menu });
  }

  function open(button) {
    harness.dispatch('click', { target: button });
    menu.style.display = 'block';
    harness.dispatch('yt-popup-opened', { target: menu });
    harness.dispatch('yt-popup-opened', { target: button });
  }

  function jump(target, time) {
    const event = harness.dispatch('click', { target });
    assert(!event.defaultPrevented, 'Zen intercepted a YouTube timestamp');
    video.currentTime = time;
    harness.dispatch('seeking', { target: video });
  }

  function scroll(y) {
    harness.setPageScroll(y);
    harness.dispatch('scroll');
    clock.advance(180);
  }

  menu.addEventListener('yt-action', (event) => {
    if (event.detail.actionName === 'yt-close-popup-action') close();
  });
  close();
  await harness.settle(1250);
  let rowTop = 1020;
  row.getBoundingClientRect = () => ({ top: rowTop - harness.pageScrollY });
  document.elementFromPoint = () => row;
  scroll(950);
  open(trigger);
  assert(action('up') && pill().hidden, 'a duplicate popup event lost the menu return or leaked the pill');
  assert(action('up').getAttribute('aria-label') === 'Back to video', 'the shortcut leaked into the menu item name');
  assert(items.childNodes.length === 1 && items.childNodes[0] === report, 'YouTube could discard Zen items during native list reconciliation');
  assert(!escape().defaultPrevented && harness.pageScrollY === 950, 'Escape bypassed a native menu');
  action('up').click();
  await harness.settle();
  assert(harness.pageScrollY === 0 && video.currentTime === 87 && !action('up'), 'comment menu missed the player or changed playback');
  open(report);
  assert(menu.childNodes.length === 1, 'return action leaked into an unrelated menu');
  close();
  rowTop += 63;
  open(more);
  assert(action('down') && !action('undo'), 'missing reading line or spurious time');
  action('down').click();
  await harness.settle();
  assert(harness.pageScrollY === 1013, 'reading position ignored a reflow above the saved row');
  scroll(1013);
  jump(stamp, 70);
  assert(notice()?.textContent === 'Back to 1:27' && harness.pageScrollY === 0, 'timestamp lost the page position or origin');
  assert(player.childNodes[0] === video && player.childNodes.at(-1) === notice() &&
    !player.hasAttribute('data-ytzt-moving'), 'the timestamp return disturbed the native player');
  assert(row.childNodes.length === 2, 'return notice changed the comment layout');
  jump(chapter, 0);
  jump(transcript, 238);
  video.currentTime += 5;
  harness.dispatch('seeking', { target: video });
  notice().dispatchEvent({ type: 'pointerenter' });
  clock.advance(7000);
  assert(notice()?.textContent === 'Back to 1:27', 'second jump, nudge or hover discarded the first origin');
  notice().dispatchEvent({ type: 'pointerleave' });
  clock.advance(6499);
  assert(notice(), 'notice expired early');
  clock.advance(1);
  assert(!notice(), 'notice did not expire after the pointer left');
  open(more);
  assert(action('down') && action('undo') && items.childNodes.includes(report), 'More actions lost a native or return row');
  action('undo').click();
  await harness.settle();
  assert(video.currentTime === 87, 'menu undo did not restore the time');
  open(more);
  assert(action('down') && !action('undo'), 'undo consumed the reading line or could run twice');
  action('down').click();
  await harness.settle();
  assert(harness.pageScrollY === 1013, 'time and scroll origins interfered');
  scroll(0);
  open(more);
  assert(menu.childNodes.length === 1, 'consumed return left a duplicate menu item');
  close();
  jump(chapter, 0);
  assert(notice()?.textContent === 'Back to 1:27', 'the zero-time Intro chapter had no undo');
  notice().click();
  assert(video.currentTime === 87 && !notice(), 'notice did not undo exactly once');
  const inline = () => document.querySelector('.ytzt-inline-return');
  const toolbar = add(row, 'div', '', 'toolbar');
  const author = add(add(row, 'div', '', 'published-time-text'), 'a');
  author.setAttribute('href', '/watch?v=lag-check&lc=one');
  const panel = add(flexy, 'ytd-engagement-panel-section-list-renderer');
  const slots = add(add(panel, 'div', '', 'subheader'), 'chip-bar-view-model');
  const segment = add(panel, 'ytd-transcript-segment-renderer');
  const intro = add(add(panel, 'ytd-macro-markers-list-item-renderer'), 'a');
  intro.setAttribute('href', '/watch?v=lag-check');
  harness.storage.emit({ timeReturn: { newValue: 'both' } });
  jump(stamp, 70);
  assert(inline()?.parentElement === toolbar && notice() && inline().textContent === '1:27', 'Both did not place the comment and player controls together');
  jump(intro, 0);
  assert(inline()?.parentElement === slots && !toolbar.childNodes.length && notice()?.textContent === 'Back to 1:27', 'chapter jump kept the old button or changed the origin');
  clock.advance(6600);
  assert(!notice() && inline(), 'notice expiry discarded the inline return');
  jump(segment, 238);
  assert(inline()?.parentElement === slots && slots.childNodes.length === 1 && notice(), 'transcript shared header got duplicate buttons');
  harness.storage.emit({ timeReturn: { newValue: 'inline' } });
  assert(!notice() && inline(), 'switching placement during a jump failed');
  inline().click();
  assert(video.currentTime === 87 && !inline() && !notice(), 'inline undo did not consume the shared origin');
  const channel = add(add(panel, 'ytd-video-description-header-renderer'), 'div', '', 'channel-info');
  const description = add(add(panel, 'ytd-text-inline-expander'), 'a');
  description.setAttribute('href', '/watch?v=lag-check&t=70s');
  jump(description, 70);
  assert(!notice() && inline()?.parentElement === channel, 'the description panel missed its inline return');
  inline().click();
  const details = add(below, 'div', '', 'description');
  const facts = add(details, 'div', '', 'info-container');
  const timestamp = add(details, 'a');
  timestamp.setAttribute('href', '/watch?v=lag-check&t=70s');
  jump(timestamp, 70);
  assert(!notice() && inline()?.parentElement === facts, 'the page description missed its inline return');
  inline().click();
  jump(stamp, 70);
  assert(!notice() && inline(), 'inline-only placement still drew the player notice');
  author.setAttribute('href', '/watch?v=lag-check&lc=two');
  await harness.settle();
  assert(!inline(), 'a recycled comment inherited a timestamp');
  harness.storage.emit({ timeReturnEnabled: { newValue: false } });
  assert(!notice() && !inline(), 'turning Back to timestamp off left a return');
  jump(transcript, 40);
  assert(!notice() && !inline(), 'Back to timestamp off still offered a jump back');
  harness.storage.emit({ timeReturnEnabled: { newValue: true } });
  video.currentTime = 87;
  jump(transcript, 40);
  harness.storage.emit({ timeReturn: { newValue: 'video' } });
  assert(notice()?.textContent === 'Back to 1:27', 'changing placement lost the saved time');
  notice().click();
  jump(transcript, 60);
  harness.dispatch('pointerdown', { target: progress });
  assert(!notice(), 'scrub did not clear the notice');
  jump(transcript, 70);
  harness.dispatch('ended', { target: video });
  assert(!notice(), 'ended playback retained an offer');
  jump(transcript, 70.1);
  assert(!notice(), 'a no-op triggered a return');
  stamp.setAttribute('href', '/watch?v=different&t=5s');
  jump(stamp, 5);
  assert(!notice(), 'a different video borrowed the return action');
  harness.dispatch('click', { target: chapter, metaKey: true });
  video.currentTime = 65;
  harness.dispatch('seeking', { target: video });
  assert(!notice(), 'a modified click started a return');
  harness.dispatch('click', { target: chapter });
  clock.advance(2100);
  video.currentTime = 75;
  harness.dispatch('seeking', { target: video });
  assert(!notice(), 'a canceled jump claimed a later seek');
  video.currentTime = 3661;
  jump(chapter, 0);
  assert(notice()?.textContent === 'Back to 1:01:01', 'long video time was incorrect');
  harness.location.href = 'https://www.youtube.com/watch?v=lag-check&t=5s';
  harness.dispatch('yt-navigate-finish');
  await harness.settle();
  assert(notice(), 'same-video navigation discarded the return');
  harness.location.href = 'https://www.youtube.com/watch?v=another';
  harness.dispatch('yt-navigate-finish');
  await harness.settle();
  open(more);
  assert(!notice() && menu.childNodes.length === 1 && !pill(), 'a new video inherited return state');
}

async function testHeaderKeyboard() {
  const harness = await createHarness({ revealHeaderOnHover: false, hideLiveChat: false });
  const { flexy } = appendPanelSurface(harness);
  const player = harness.document.createElement('div');
  player.id = 'movie_player';
  flexy.append(player);
  const bar = harness.document.createElement('ytd-masthead');
  const input = harness.document.createElement('input');
  input.setAttribute('name', 'search_query');
  bar.append(input);
  harness.document.body.append(bar);
  const compact = harness.document.createElement('div');
  compact.id = 'search-button-narrow';
  const button = harness.document.createElement('button');
  button.addEventListener('click', () => bar.setAttribute('show-input', ''));
  compact.append(button);
  const back = harness.document.createElement('div');
  back.id = 'back-button';
  const close = harness.document.createElement('button');
  close.addEventListener('click', () => bar.removeAttribute('show-input'));
  back.append(close);
  bar.append(compact, back);
  await harness.settle();
  const slash = (options) => harness.dispatch('keydown', { key: '/', code: 'Slash', ...options });
  const escape = () => harness.dispatch('keydown', { key: 'Escape', code: 'Escape', target: input });
  const showing = () => hasClass(harness, 'ytzt-reveal-header');

  for (const options of [{ target: input }, { ctrlKey: true }, { metaKey: true }, { altKey: true }, { repeat: true }, { isComposing: true }]) {
    assert(!slash(options).defaultPrevented && !showing(), 'modified slash or typing opened the header');
  }

  harness.document.fullscreenElement = player;
  slash();
  harness.document.fullscreenElement = null;
  assert(!showing(), 'slash overrode native fullscreen');
  const dialog = harness.document.createElement('div');
  dialog.setAttribute('role', 'dialog');
  harness.document.body.append(dialog);
  slash();
  assert(!showing(), 'slash opened search over a native dialog');
  dialog.remove();
  assert(!slash().defaultPrevented && showing() && bar.hasAttribute('show-input'), 'slash failed to expose compact search to YouTube with hover off');
  input.focus();
  input.setAttribute('aria-expanded', 'true');
  harness.dispatch('mouseleave');
  assert(!escape().defaultPrevented && showing(), 'Escape bypassed the native suggestion list');
  input.setAttribute('aria-expanded', 'false');
  assert(escape().defaultPrevented && !showing() && !bar.hasAttribute('show-input'), 'Escape left compact search open');
  assert(harness.document.activeElement === player, 'search did not return focus to playback');

  slash();
  close.focus();
  close.focusVisible = true;
  harness.dispatch('mousemove', { target: player, clientX: 400, clientY: 90 });
  harness.dispatch('mouseleave');
  assert(showing(), 'moving the pointer hid the keyboard-focused header button');
  close.focusVisible = false;
  harness.dispatch('mousemove', { target: player, clientX: 400, clientY: 90 });
  assert(!showing(), 'pointer focus on a toolbar button kept the bar open');
}

async function testNativeTheaterOwnership() {
  const harness = await createHarness({ hideLiveChat: false });
  const { flexy } = appendPanelSurface(harness);
  const actions = harness.document.createElement('div');
  actions.classList.add('ytp-fullscreen-quick-actions');
  actions.append(harness.document.createElement('button'));
  flexy.append(actions);
  harness.dispatch('yt-page-data-updated');
  await harness.settle(300);
  assert(hasClass(harness, 'ytzt-native-theater'), 'mounted native actions were not adopted');
  assert(!hasClass(harness, 'ytzt-native-actions-ready'), 'partial native action row was exposed');
  actions.querySelector('button').remove();

  for (const label of ['Like', 'Dislike', 'Comments', 'Share']) {
    const button = harness.document.createElement('button');
    button.setAttribute('aria-label', label);
    const icon = harness.document.createElement('svg');
    button.append(icon);
    actions.append(button);
  }

  await harness.settle();
  assert(!hasClass(harness, 'ytzt-native-actions-ready'), 'empty native icons were exposed');

  for (const icon of actions.querySelectorAll('svg')) {
    const path = harness.document.createElement('path');
    path.setAttribute('d', 'M0 0h24v24H0z');
    icon.append(path);
  }

  await harness.settle();
  assert(hasClass(harness, 'ytzt-native-actions-ready'), 'late native controls did not become ready without a page event');
  revealHeader(harness);
  assert(hasClass(harness, 'ytzt-reveal-header'), 'native theater lost the explicit search');
  harness.dispatch('mousemove', { clientY: 300 });
  assert(!hasClass(harness, 'ytzt-reveal-header'), 'explicit header did not close');
  assertHeaderHoverContainment(harness);
  const search = harness.document.createElement('yt-searchbox');
  const input = harness.document.createElement('input');
  input.setAttribute('name', 'search_query');
  search.append(input);
  harness.document.body.append(search);
  revealHeader(harness);
  input.focus();
  harness.dispatch('mousemove', { clientY: 300 });
  harness.dispatch('yt-page-data-updated');
  await harness.settle();
  assert(hasClass(harness, 'ytzt-reveal-header'), 'search disappeared while typing');
  assert(!harness.dispatch('keydown', { target: input }).defaultPrevented, 'typing in search toggled Zen');

  const replacement = harness.document.createElement('div');
  replacement.className = 'ytp-fullscreen-quick-actions';
  actions.remove();
  flexy.append(replacement);
  await harness.settle();
  assert(!hasClass(harness, 'ytzt-native-actions-ready'), 'the previous action row left the replacement marked ready');

  for (const label of ['Share', 'More']) {
    const item = harness.document.createElement('button');
    item.setAttribute('aria-label', label);
    item.textContent = label;
    replacement.append(item);
  }

  await harness.settle();
  assert(hasClass(harness, 'ytzt-native-actions-ready'), 'a complete compact row never appeared');
  replacement.remove();
  await harness.settle(300);
  assert(!hasClass(harness, 'ytzt-native-theater'), 'native mode remained after native actions disappeared');
  assert(!hasClass(harness, 'ytzt-reveal-meta-enabled') && !harness.document.querySelector('.ytzt-meta-drawer-button'), 'losing native actions brought back the archived details card');
}

async function testNativeFullscreenOwnership() {
  const harness = await createHarness({ hideLiveChat: true });
  appendPanelSurface(harness);
  await harness.settle();
  assert(hasClass(harness, 'ytzt-watch-page'), 'Zen did not start');
  harness.document.fullscreenElement = harness.document.body;
  harness.dispatch('fullscreenchange');
  await harness.settle(1200);
  assert(hasClass(harness, 'ytzt-watch-page'), 'fullscreen entry tore down the saved Zen presentation');
  const shortcut = harness.dispatch('keydown');
  assert(!shortcut.defaultPrevented, 'Zen consumed native fullscreen shortcut');
  const escape = harness.dispatch('keydown', { key: 'Escape', code: 'Escape' });
  assert(!escape.defaultPrevented, 'Zen consumed native fullscreen Escape');
  harness.document.fullscreenElement = null;
  harness.dispatch('fullscreenchange');
  await harness.settle(250);
  assert(hasClass(harness, 'ytzt-watch-page'), 'Zen state was lost after fullscreen exit');
}

async function testIdleLagRegression() {
  const harness = await createHarness();
  appendPanelSurface(harness);
  await harness.settle();
  harness.dispatch('yt-navigate-finish');
  await harness.settle(1100);
  await harness.settle(700);
  const settledAnimationFrameRequests = harness.animationFrameRequests;

  for (let index = 0; index < 100; index += 1) {
    harness.document.body.append(harness.document.createElement('div'));
  }

  await flushMicrotasks();
  await harness.settle(450);
  assert(harness.animationFrameRequests === settledAnimationFrameRequests, 'unrelated page churn triggered Zen work');
}

// Mode changes run in a view transition. The fake calls the update only when
// the test says the old picture was taken (run), like Chrome a frame later.
function installViewTransitions(harness) {
  const transitions = [];

  harness.document.startViewTransition = (update) => {
    let finish;
    let drawn;

    const transition = {
      called: false,
      skipped: false,
      ready: new Promise((resolve) => { drawn = resolve; }),
      finished: new Promise((resolve) => { finish = resolve; }),
      async run() {
        if (transition.called) return;
        transition.called = true;
        await update();
        drawn();
      },
      async end() {
        await transition.run();
        finish();
      },
      skipTransition() {
        if (transition.skipped) return;
        transition.skipped = true;
        void transition.run().then(finish);
      }
    };

    transitions.push(transition);

    return transition;
  };

  return transitions;
}

// YouTube's own view transition as src/page-transitions.js hands it over:
// unanswered it stays YouTube's, answered with the moving class it runs as a
// mode change, otherwise its update applies in place.
function youtubeTransition(harness, update) {
  const html = harness.document.documentElement;

  if (!harness.dispatch('ytzt-mode-request').defaultPrevented) {
    update();

    return { way: 'youtube' };
  }

  if (!html.classList.contains('ytzt-mode-moving')) {
    update();

    return { way: 'in place' };
  }

  const transition = harness.document.startViewTransition(async () => {
    update();
    harness.dispatch('ytzt-mode-after');
  });

  transition.ready.then(() => harness.dispatch('ytzt-mode-ready'));
  transition.finished.then(() => harness.dispatch('ytzt-mode-done'));

  return { way: 'hosted', transition };
}

// src/page-transitions.js itself, in a page world of its own: YouTube's
// transition stays YouTube's, runs as a mode change, or applies in place.
async function testPageTransitions() {
  const classes = new Set();
  const listeners = new Map();
  const signals = [];
  const starts = [];
  let answer = '';

  class FakePageDocument {
    startViewTransition(arg) {
      const transition = { arg, skipped: false, skipTransition() { transition.skipped = true; } };
      transition.ready = new Promise((resolve) => { transition.draw = resolve; });
      transition.finished = new Promise((resolve) => { transition.end = resolve; });
      starts.push(transition);

      return transition;
    }

    addEventListener(type, listener) {
      listeners.set(type, [...(listeners.get(type) || []), listener]);
    }

    dispatchEvent(event) {
      signals.push(event.type);

      if (event.type === 'ytzt-mode-request' && answer) {
        event.preventDefault();

        if (answer === 'host') classes.add('ytzt-mode-moving');
      }

      for (const listener of listeners.get(event.type) || []) listener(event);

      return !event.defaultPrevented;
    }
  }

  const document = new FakePageDocument();
  document.documentElement = { classList: { contains: (name) => classes.has(name) } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'src/page-transitions.js'), 'utf8'),
    { Document: FakePageDocument, document, CustomEvent, DOMException, Promise, Function }, { filename: 'src/page-transitions.js' });
  let updates = 0;
  const update = () => { updates += 1; };

  document.startViewTransition(update);
  assert(starts.length === 1 && starts[0].arg === update && signals.join() === 'ytzt-mode-request', 'an unanswered transition was not YouTube\'s own');

  answer = 'host';
  signals.length = 0;
  const types = ['player'];
  const hosted = document.startViewTransition({ update, types });
  assert(starts.length === 2 && hosted === starts[1] && starts[1].arg.update !== update && starts[1].arg.types === types, 'a hosted transition lost its options');
  await starts[1].arg.update();
  starts[1].draw();
  await flushMicrotasks();
  starts[1].end();
  await flushMicrotasks();
  assert(updates === 1 && signals.join() === 'ytzt-mode-request,ytzt-mode-after,ytzt-mode-ready,ytzt-mode-done',
    'a hosted transition did not report its update, picture and end: ' + signals.join());

  // While one runs, YouTube still asks; a new hosted transition replaces it
  // and the replaced one never reports again (the r21 snap).
  signals.length = 0;
  document.startViewTransition(update);
  document.startViewTransition(update);
  assert(starts.length === 4 && signals.join() === 'ytzt-mode-request,ytzt-mode-request', 'a transition during a mode change did not ask');
  await starts[2].arg();
  starts[2].draw();
  starts[2].end();
  await flushMicrotasks();
  assert(signals.length === 2, 'a replaced transition reported back: ' + signals.join());
  document.dispatchEvent(new CustomEvent('ytzt-mode-skip'));
  assert(starts[3].skipped, 'the running hosted transition could not be skipped');
  await starts[3].arg();
  starts[3].end();
  await flushMicrotasks();
  assert(signals.join() === 'ytzt-mode-request,ytzt-mode-request,ytzt-mode-skip', 'a skipped transition reported back: ' + signals.join());

  // Answered without the moving class (Yūgen mode): in place.
  classes.clear();
  answer = 'in place';
  const inPlace = document.startViewTransition(update);
  await inPlace.updateCallbackDone;
  assert(starts.length === 4 && updates === 4, 'an answered transition still animated');
  let rejected = false;
  await inPlace.ready.catch(() => { rejected = true; });
  await inPlace.finished;
  assert(rejected, 'an in-place transition reported a picture');
}

async function testModeMotion() {
  const harness = await createHarness({ hideLiveChat: false });
  const { document, storage, clock } = harness;
  const { flexy } = appendPanelSurface(harness);
  const player = document.createElement('div');
  player.id = 'movie_player';
  const size = document.createElement('button');
  size.className = 'ytp-size-button';
  player.append(size);
  flexy.append(player);
  const masthead = document.createElement('ytd-masthead');
  document.body.append(masthead);
  await harness.settle(900);
  const transitions = installViewTransitions(harness);
  const named = () => player.getAttribute('data-ytzt-mode') === 'player' && masthead.getAttribute('data-ytzt-mode') === 'masthead';
  const moving = () => hasClass(harness, 'ytzt-mode-moving');

  const press = async () => {
    harness.dispatch('keyup');
    clock.advance(400);
    harness.dispatch('keydown');
    await harness.settle();
  };

  assert(hasClass(harness, 'ytzt-watch-page') && !player.hasAttribute('data-ytzt-mode'), 'Yūgen mode did not start without names');
  await press();
  assert(transitions.length === 1 && hasClass(harness, 'ytzt-watch-page') && named() && moving(),
    'T did not wait for the old picture with the player and top bar named');
  await transitions[0].end();
  await harness.settle();
  assert(!hasClass(harness, 'ytzt-watch-page') && !player.hasAttribute('data-ytzt-mode') && !moving(), 'a finished mode change left names behind');

  // Rapid presses skip the running change. Its update still runs once.
  await press();
  await press();
  assert(transitions.length === 3 && transitions[1].skipped && transitions[1].called && !transitions[2].called,
    'a second press did not skip the running mode change');
  await harness.settle();
  assert(named() && moving(), 'the skipped change cleared the names of the running one');
  await transitions[2].end();
  await harness.settle();
  assert(!hasClass(harness, 'ytzt-watch-page') && !named() && !moving(), 'rapid presses did not end in the latest mode');

  // YouTube's size button. The click stays YouTube's; leaving Yūgen mode
  // waits for YouTube's own transition and runs inside it as the mode change.
  const flip = () => {
    if (flexy.hasAttribute('theater')) flexy.removeAttribute('theater');
    else flexy.setAttribute('theater', '');
  };

  await press();
  await transitions[3].end();
  await harness.settle();
  assert(hasClass(harness, 'ytzt-watch-page') && flexy.hasAttribute('theater'), 'Yūgen mode did not return before the size button');
  const click = harness.dispatch('click', { target: size, isTrusted: true });
  assert(!click.defaultPrevented && !click.immediatePropagationStopped && transitions.length === 4 &&
    hasClass(harness, 'ytzt-watch-page'), 'the size button changed the page before YouTube did');
  const hosted = youtubeTransition(harness, flip);
  assert(hosted.way === 'hosted' && named() && moving() && hasClass(harness, 'ytzt-watch-page'), 'YouTube\'s transition did not run as the mode change');
  await hosted.transition.run();
  await harness.settle();
  assert(!flexy.hasAttribute('theater') && !hasClass(harness, 'ytzt-watch-page') && moving(), 'Yūgen mode did not leave inside YouTube\'s update');
  await hosted.transition.end();
  await harness.settle();
  assert(!moving() && !named(), 'a hosted change left names behind');

  // Default to theater: YouTube's transition alone, as the mode change.
  const theater = youtubeTransition(harness, flip);
  assert(theater.way === 'hosted' && named(), 'default to theater did not run as the mode change');
  await theater.transition.end();
  await harness.settle();
  assert(flexy.hasAttribute('theater') && !moving(), 'default to theater did not settle');

  // YouTube's other transitions (one after a page load) follow no theater
  // request: they stay YouTube's own, never a mode change.
  clock.advance(1600);
  assert(youtubeTransition(harness, () => {}).way === 'youtube' && !moving() && !named(), 'an unrequested YouTube transition ran as a mode change');
  harness.dispatch('click', { target: size, isTrusted: false });
  const requested = youtubeTransition(harness, () => {});
  assert(requested.way === 'hosted', 'a scripted size click did not run as the mode change');
  await requested.transition.end();
  await harness.settle();

  // A YouTube transition during one of ours takes over, as a second press
  // would: ours is skipped (its update still runs) and YouTube's is hosted.
  await press();
  const takeover = youtubeTransition(harness, () => {});
  assert(takeover.way === 'hosted' && transitions[7].skipped && named() && moving(), 'YouTube\'s transition did not take over a running change');
  await takeover.transition.end();
  await harness.settle();
  assert(!moving() && hasClass(harness, 'ytzt-watch-page'), 'the replaced change did not still reach Yūgen mode');

  // Under Yūgen mode, theater is laid out of sight: YouTube's update applies in place.
  assert(hasClass(harness, 'ytzt-watch-page') && youtubeTransition(harness, () => {}).way === 'in place', 'Yūgen mode animated a hidden theater change');

  // Leaving Yūgen mode from the size button never waits on YouTube for long.
  harness.dispatch('click', { target: size, isTrusted: true });
  await harness.settle(600);
  assert(hasClass(harness, 'ytzt-watch-page'), 'the size button left Yūgen mode before YouTube could take it');
  await harness.settle(150);
  assert(!hasClass(harness, 'ytzt-watch-page'), 'a size button YouTube never answered kept Yūgen mode');
  await press();
  await transitions.at(-1).end();
  await harness.settle();

  // The main switch, the part switch and Reduce Motion make changes instant.
  for (const [change, reset] of [
    [() => storage.emit({ animateModes: { newValue: false } }), () => storage.emit({ animateModes: { newValue: true } })],
    [() => storage.emit({ animations: { newValue: false } }), () => storage.emit({ animations: { newValue: true } })],
    [() => { harness.motion.matches = true; }, () => { harness.motion.matches = false; }]
  ]) {
    change();
    await harness.settle();
    const count = transitions.length;
    const before = hasClass(harness, 'ytzt-watch-page');
    await press();
    assert(transitions.length === count && hasClass(harness, 'ytzt-watch-page') !== before && !named(), 'a mode change animated with its motion off');
    assert(youtubeTransition(harness, () => {}).way === (hasClass(harness, 'ytzt-watch-page') ? 'in place' : 'youtube') &&
      transitions.length === count, 'YouTube\'s transition was taken with motion off');
    reset();
    await harness.settle();
  }
}

// One key is Yūgen mode's, the other theater's. From Yūgen mode the theater
// key steps back to theater as a mode change. Otherwise plain T stays
// YouTube's own shortcut and Shift+T presses the size button; YouTube's own
// transition then runs as the mode change (testModeMotion).
async function testNativeTheaterKey() {
  const harness = await createHarness({ hideLiveChat: false, zenShortcut: 'shift-t' });
  const { document, storage, clock } = harness;
  const { flexy } = appendPanelSurface(harness);
  const player = document.createElement('div');
  player.id = 'movie_player';
  const size = document.createElement('button');
  size.className = 'ytp-size-button';
  player.append(size);
  flexy.append(player);
  await harness.settle(900);
  const transitions = installViewTransitions(harness);
  let sizeClicks = 0;

  size.addEventListener('click', () => {
    sizeClicks += 1;

    if (flexy.hasAttribute('theater')) flexy.removeAttribute('theater');
    else flexy.setAttribute('theater', '');
  });

  const press = (options = {}) => {
    harness.dispatch('keyup');
    clock.advance(400);

    return harness.dispatch('keydown', options);
  };

  assert(hasClass(harness, 'ytzt-watch-page') && flexy.hasAttribute('theater'), 'Yūgen mode did not start in theater');
  const back = press();
  assert(back.defaultPrevented && transitions.length === 1 && hasClass(harness, 'ytzt-watch-page'), 'T left Yūgen mode before the old picture');
  const stepped = transitions[0].end();
  await harness.settle(40);
  await stepped;
  assert(sizeClicks === 0 && flexy.hasAttribute('theater') && !hasClass(harness, 'ytzt-watch-page'), 'T from Yūgen mode did not stop at theater');

  // Outside Yūgen mode, plain T is YouTube's: nothing here holds it.
  const input = document.createElement('input');
  document.body.append(input);

  for (const [options, reason] of [
    [{}, 'T in theater'],
    [{ target: input, path: [input] }, 'typing'],
    [{ ctrlKey: true }, 'a modified T'],
    [{ key: 'k', code: 'KeyK' }, 'another key'],
    [{ repeat: true }, 'a held T']
  ]) {
    const event = press(options);
    await harness.settle();
    assert(!event.defaultPrevented && transitions.length === 1 && sizeClicks === 0, reason + ' was taken from YouTube');
  }

  // With Yūgen mode on plain T, Shift+T is the theater key: it presses the
  // size button and leaves the animation to YouTube's transition.
  storage.emit({ zenShortcut: { newValue: 't' } });
  await harness.settle();
  assert(press({ shiftKey: true }).defaultPrevented && transitions.length === 1 && sizeClicks === 1 && !flexy.hasAttribute('theater'),
    'Shift+T did not press the size button');
  assert(press({ shiftKey: true, repeat: true }).defaultPrevented && sizeClicks === 1, 'a held Shift+T pressed the size button again');
  const clicks = sizeClicks;
  press();
  await harness.settle();
  assert(transitions.length === 2 && sizeClicks === clicks, 'plain T as the Yūgen shortcut reached the size button');
  transitions[1].skipTransition();
  await harness.settle(600);
  const entered = sizeClicks;
  assert(hasClass(harness, 'ytzt-watch-page') && flexy.hasAttribute('theater') && press({ shiftKey: true }).defaultPrevented &&
    transitions.length === 3 && sizeClicks === entered, 'Shift+T from Yūgen mode did not step back to theater');
  transitions[2].skipTransition();
  await harness.settle();
}

// Real-browser bugs (r19): a direct watch link keeps the player under
// body > #player with no ytd-watch-flexy, and the popup's switches turn
// Yūgen mode on or off without any transition.
async function testModePaths() {
  const harness = await createHarness({ hideLiveChat: false });
  const { document, storage } = harness;
  const shell = document.createElement('div');
  shell.id = 'player';
  const player = document.createElement('div');
  player.id = 'movie_player';
  const size = document.createElement('button');
  size.className = 'ytp-size-button';
  player.append(size);
  shell.append(player);
  document.body.append(shell);
  await harness.settle(900);
  const transitions = installViewTransitions(harness);
  let sizeClicks = 0;
  size.addEventListener('click', () => { sizeClicks += 1; });

  assert(hasClass(harness, 'ytzt-watch-page'), 'Yūgen mode did not start on the early player');
  harness.dispatch('keydown');
  await harness.settle();
  assert(transitions.length === 1 && player.getAttribute('data-ytzt-mode') === 'player', 'the player outside ytd-watch-flexy was not named');
  const toggled = transitions[0].end();
  await harness.settle();
  await toggled;
  harness.dispatch('keyup');
  harness.clock.advance(400);
  harness.dispatch('keydown');
  await harness.settle();
  const back = transitions[1].end();
  await harness.settle();
  await back;
  assert(hasClass(harness, 'ytzt-watch-page'), 'Yūgen mode did not come back');

  const click = harness.dispatch('click', { target: size, isTrusted: true });
  assert(!click.immediatePropagationStopped && transitions.length === 2 && hasClass(harness, 'ytzt-watch-page'),
    'the size button without a watch host left Yūgen mode before YouTube');
  const hosted = youtubeTransition(harness, () => {});
  assert(hosted.way === 'hosted' && player.getAttribute('data-ytzt-mode') === 'player', 'YouTube\'s transition without a watch host was not the mode change');
  await hosted.transition.run();
  await harness.settle();
  assert(sizeClicks === 0 && !hasClass(harness, 'ytzt-watch-page'), 'Yūgen mode did not leave inside YouTube\'s transition without a watch host');
  await hosted.transition.end();
  await harness.settle();

  // Popup: Start automatically, and Start in.
  for (const [changes, zen] of [
    [{ autoZen: { newValue: true } }, true],
    [{ startupMode: { newValue: 'theater' } }, false],
    [{ startupMode: { newValue: 'zen' } }, true],
    [{ autoZen: { newValue: false } }, false]
  ]) {
    const count = transitions.length;
    storage.emit(changes);
    assert(transitions.length === count + 1 && hasClass(harness, 'ytzt-watch-page') !== zen, 'a popup switch changed Yūgen mode without a transition');
    const done = transitions.at(-1).end();
    await harness.settle();
    await done;
    assert(hasClass(harness, 'ytzt-watch-page') === zen, 'a popup switch did not reach the new mode');
  }

  const count = transitions.length;
  storage.emit({ hideHeader: { newValue: false } });
  storage.emit({ startupMode: { newValue: 'theater' } });
  await harness.settle();
  assert(transitions.length === count, 'a popup change that keeps the mode ran a transition');
}

// Entering Yūgen mode from YouTube's default view asks for theater. YouTube's
// re-layout would stall the player's glide, so it waits for the change to end.
async function testDeferredTheater() {
  const harness = await createHarness({ hideLiveChat: false, autoZen: false });
  const { flexy } = appendPanelSurface(harness);
  flexy.removeAttribute('theater');
  const player = harness.document.createElement('div');
  player.id = 'movie_player';
  const size = harness.document.createElement('button');
  size.className = 'ytp-size-button';
  player.append(size);
  flexy.append(player);
  let sizeClicks = 0;
  size.addEventListener('click', () => {
    sizeClicks += 1;
    flexy.setAttribute('theater', '');
  });
  await harness.settle(900);
  const transitions = installViewTransitions(harness);
  assert(!hasClass(harness, 'ytzt-watch-page'), 'Yūgen mode started without Start automatically');
  harness.dispatch('keydown');
  await harness.settle();
  void transitions[0].run();
  await harness.settle(100);
  assert(hasClass(harness, 'ytzt-watch-page') && sizeClicks === 0, 'theater was requested during the mode change');
  await transitions[0].end();
  await harness.settle(100);
  assert(sizeClicks === 1 && flexy.hasAttribute('theater'), 'theater was not requested after the mode change');
}

// Start in → Load videos in theater (r34). Auto-start keeps YouTube's wide
// cookie at 1 so watch pages are built in theater, and the value it had before
// comes back when the switch or auto-start is turned off.
async function testTheaterCookie() {
  const seed = (cookie, local = {}) => Object.assign(harnessSeed, { cookie, local });

  try {
    seed('');
    const fresh = await createHarness({ hideLiveChat: false });
    const held = fresh.document.cookieWrites.at(-1) || '';
    assert(fresh.document.cookie === 'wide=1' && held.includes('domain=.youtube.com') && held.includes('max-age=31536000'),
      'auto-start did not hold YouTube\'s theater cookie for a year');
    assert(fresh.storage.local.values.theaterCookieOrigin === '', 'the missing cookie was not saved as the one to restore');
    fresh.storage.emit({ theaterOnLoad: { newValue: false } });
    await fresh.settle();
    assert(fresh.document.cookie === '' && fresh.storage.local.removed.includes('theaterCookieOrigin'),
      'turning the switch off did not remove the cookie Yūgen added');
    fresh.storage.emit({ theaterOnLoad: { newValue: true } });
    await fresh.settle();
    fresh.document.cookie = 'wide=0';
    fresh.dispatch('yt-navigate-start');
    assert(fresh.document.cookie === 'wide=1', 'a size button click left the next page outside theater');

    // A default-view preference is restored for the session, the way YouTube writes it.
    seed('wide=0');
    const own = await createHarness({ hideLiveChat: false });
    own.storage.emit({ autoZen: { newValue: false } });
    await own.settle();
    assert(own.document.cookie === 'wide=0' && own.document.cookieWrites.at(-1) === 'wide=0; domain=.youtube.com; path=/; secure',
      'turning auto-start off did not put back the default view');

    // An earlier page saved the value; this one must not take Yūgen's 1 for yours.
    seed('wide=1', { theaterCookieOrigin: '0' });
    const later = await createHarness({ hideLiveChat: false });
    assert(later.storage.local.writes.length === 0 && later.storage.local.values.theaterCookieOrigin === '0',
      'a later page overwrote the saved theater preference');

    // Off: the cookie stays YouTube's.
    seed('wide=0');
    const off = await createHarness({ hideLiveChat: false, theaterOnLoad: false });
    assert(off.document.cookieWrites.length === 0 && off.storage.local.writes.length === 0, 'the switch off still wrote the cookie');

    // Esc retraces your own choice, not the theater Yūgen's cookie gave the page.
    const { flexy } = appendPanelSurface(later);
    const player = later.document.createElement('div');
    player.id = 'movie_player';
    const size = later.document.createElement('button');
    size.className = 'ytp-size-button';
    player.append(size);
    flexy.append(player);
    let clicks = 0;
    size.addEventListener('click', () => {
      clicks += 1;
      flexy.removeAttribute('theater');
    });
    await later.settle(900);
    installViewTransitions(later);
    const esc = later.dispatch('keydown', { key: 'Escape', code: 'Escape', target: player });
    assert(esc.defaultPrevented && clicks === 1, 'Esc from a cookie theater start did not leave theater first');
    const back = youtubeTransition(later, () => {});
    await back.transition.end();
    await later.settle();
    assert(!hasClass(later, 'ytzt-watch-page') && !flexy.hasAttribute('theater') && clicks === 1,
      'Esc from a cookie theater start did not return to the default view');
  } finally {
    seed('wide=1');
  }
}

// Esc steps down one level when nothing else wants it: Yūgen mode → theater
// → default view (through YouTube's size button). Menus, dialogs, text
// fields, open panels and full screen keep Esc.
async function testEscapeSteps() {
  const harness = await createHarness({ hideLiveChat: false });
  const { document, storage, clock } = harness;
  const { flexy } = appendPanelSurface(harness);
  const player = document.createElement('div');
  player.id = 'movie_player';
  const size = document.createElement('button');
  size.className = 'ytp-size-button';
  player.append(size);
  flexy.append(player);
  let sizeClicks = 0;
  size.addEventListener('click', () => {
    sizeClicks += 1;

    if (flexy.hasAttribute('theater')) flexy.removeAttribute('theater');
    else flexy.setAttribute('theater', '');
  });
  await harness.settle(900);
  const transitions = installViewTransitions(harness);
  const esc = (options = {}) => harness.dispatch('keydown', { key: 'Escape', code: 'Escape', target: player, ...options });
  const zen = () => hasClass(harness, 'ytzt-watch-page');

  async function step() {
    const pending = transitions.at(-1).end();
    await harness.settle(40);
    await harness.settle(40);
    await pending;
  }

  async function enterZen() {
    harness.dispatch('keyup');
    clock.advance(400);
    harness.dispatch('keydown', { target: player });
    await harness.settle();

    if (transitions.at(-1) && !transitions.at(-1).called) await step();
  }

  assert(zen() && flexy.hasAttribute('theater'), 'Yūgen mode did not start in theater');
  assert(esc().defaultPrevented && transitions.length === 1 && zen(), 'Esc did not start a step down from Yūgen mode');
  await step();
  assert(!zen() && flexy.hasAttribute('theater') && sizeClicks === 0, 'Esc did not step from Yūgen mode to theater');
  // Theater to default is YouTube's size button; its own transition animates.
  assert(esc().defaultPrevented && transitions.length === 1 && sizeClicks === 1 && !flexy.hasAttribute('theater') && !zen(),
    'Esc did not step from theater to the default view');
  assert(!esc().defaultPrevented && transitions.length === 1, 'Esc in the default view was taken from YouTube');

  // Priorities, in theater and in Yūgen mode.
  flexy.setAttribute('theater', '');
  await harness.settle();
  const menu = document.createElement('tp-yt-iron-dropdown');
  const input = document.createElement('textarea');
  const panel = document.createElement('ytd-engagement-panel-section-list-renderer');
  flexy.append(input);

  for (const level of ['theater', 'zen']) {
    if (level === 'zen') await enterZen();
    const count = transitions.length;
    flexy.append(menu);
    assert(!esc().defaultPrevented, `Esc closed a menu's ${level} level`);
    menu.remove();
    assert(!esc({ target: input, path: [input] }).defaultPrevented, `Esc while typing left ${level}`);
    assert(!esc({ shiftKey: true }).defaultPrevented && !esc({ repeat: true }).defaultPrevented, `a modified or held Esc left ${level}`);
    panel.setAttribute('visibility', 'ENGAGEMENT_PANEL_VISIBILITY_EXPANDED');
    flexy.append(panel);
    await harness.settle();
    assert(!esc().defaultPrevented, `Esc stepped down past an open panel in ${level}`);
    panel.remove();
    await harness.settle();
    document.fullscreenElement = document.body;
    assert(!esc().defaultPrevented, `Esc in full screen left ${level}`);
    document.fullscreenElement = null;
    assert(transitions.length === count && (level === 'zen') === zen() && flexy.hasAttribute('theater'), `a priority case changed the ${level} level`);
  }

  // With animation off, Esc still steps, instantly.
  storage.emit({ animations: { newValue: false } });
  await harness.settle();
  const count = transitions.length;
  assert(esc().defaultPrevented && !zen(), 'Esc did not leave Yūgen mode with animations off');
  const clicks = sizeClicks;
  assert(esc().defaultPrevented && sizeClicks === clicks + 1 && !flexy.hasAttribute('theater') && transitions.length === count,
    'Esc did not step to the default view instantly with animations off');

  // Leaving retraces the way in (r22): entered from the default view, Esc
  // and T go straight back to it, as one change inside YouTube's transition.
  storage.emit({ animations: { newValue: true } });
  await harness.settle();
  await enterZen();
  await harness.settle(600);
  assert(zen() && flexy.hasAttribute('theater'), 'Yūgen mode from the default view did not take theater');
  const before = sizeClicks;
  assert(esc().defaultPrevented && sizeClicks === before + 1 && zen(), 'Esc did not leave theater first from a default-view start');
  const back = youtubeTransition(harness, () => {});
  assert(back.way === 'hosted', 'leaving to the default view was not one mode change');
  await back.transition.end();
  await harness.settle();
  assert(!zen() && !flexy.hasAttribute('theater'), 'Esc from Yūgen mode did not return to the default view');

  // Entered from theater, T leaves to theater.
  flexy.setAttribute('theater', '');
  await enterZen();
  await harness.settle(600);
  const theaterClicks = sizeClicks;
  await enterZen();
  assert(!zen() && flexy.hasAttribute('theater') && sizeClicks === theaterClicks, 'T from a theater start did not return to theater');
}

// The user's recording (r20): leaving Yūgen mode for theater, the video
// popped bigger, then smaller. The live snapshot was cropped to cover a
// morphing box of another shape, and YouTube resized the <video> only after
// the new snapshot. Now the video fills the new box during the change and
// the snapshot scales uniformly from the old picture to the new one.
async function testModePicture() {
  const harness = await createHarness({ hideLiveChat: false });
  const { document } = harness;
  const { flexy } = appendPanelSurface(harness);
  const player = document.createElement('div');
  player.id = 'movie_player';
  const styles = new Map();
  player.style = { setProperty: (key, value) => styles.set(key, value), removeProperty: (key) => styles.delete(key) };
  const video = document.createElement('video');
  video.className = 'html5-main-video';
  video.videoWidth = 1920;
  video.videoHeight = 1080;
  player.append(video);
  flexy.append(player);
  const zen = () => hasClass(harness, 'ytzt-watch-page');
  player.getBoundingClientRect = () => zen() ? { x: 0, y: 0, width: 1440, height: 900 } : { x: 0, y: 56, width: 1425, height: 731 };
  // YouTube's stale inline size until its ResizeObserver runs.
  video.getBoundingClientRect = () => zen() || player.hasAttribute('data-ytzt-mode-fit') ? player.getBoundingClientRect() : { x: 0, y: 101, width: 1440, height: 810 };
  await harness.settle(900);
  const transitions = installViewTransitions(harness);
  harness.dispatch('keydown');
  await harness.settle();
  const drawn = transitions[0].run();
  await harness.settle();
  await drawn;
  await flushMicrotasks();
  const effect = document.documentElement.lastAnimation;
  const [from, to] = effect?.keyframes || [];
  const scale = Number(from?.transform.match(/scale\(([^)]+)\)/)?.[1]);
  const [dx, dy] = (from?.transform.match(/translate\(([^,]+)px, ([^)]+)px\)/) || []).slice(1).map(Number);
  assert(effect?.options.pseudoElement === '::view-transition-new(ytzt-player)' && to.transform === 'none',
    'the live snapshot was not scaled on the mode-change clock');
  // Zen draws 1440×810 at y 45; theater's 1425×731 box draws 1299.6×731 at x 62.7.
  const landed = 731 * 16 / 9;
  assert(Math.abs(scale - 1440 / landed) < 0.001 && Math.abs(dx + (1425 - landed) / 2 * scale) < 0.01 && Math.abs(dy + 11) < 0.01,
    'the video did not start where it was: ' + from?.transform);
  assert(effect.options.duration === 720, 'the picture ran on another clock');
  assert(hasClass(harness, 'ytzt-mode-picture') && player.hasAttribute('data-ytzt-mode-fit') && styles.get('--ytzt-mode-fit-width') === '1425px',
    'the video was not fitted to the new player box before the new snapshot');
  await transitions[0].end();
  await harness.settle();
  assert(!hasClass(harness, 'ytzt-mode-picture') && !player.hasAttribute('data-ytzt-mode-fit') && !styles.size, 'the picture fit outlived the change');

  const css = fs.readFileSync(path.join(__dirname, '..', 'src/mode-motion.css'), 'utf8');
  assert(!/object-fit:\s*cover/.test(css), 'the snapshot is still cropped to cover its box');
  assert(/html\.ytzt-mode-moving :not\(\[data-ytzt-mode\]\) \{\s*view-transition-name: none !important;/.test(css),
    "YouTube's own named parts still join the mode change");
  assert(/html\.ytzt-mode-moving #movie_player > :not\(\.html5-video-container\) \{\s*opacity: 0 !important;\s*transition: none !important;/.test(css),
    "the player's controls must disappear for every mode change, loaded video or not, without fading out");
  assert(/html\.ytzt-mode-moving:not\(\.ytzt-mode-picture\)::view-transition-new\(ytzt-player\) \{\s*height: 100%;/.test(css),
    'an unloaded player still overflows its moving box');
}

// src/watch-skeleton.js (r38): a direct watch link's loading page must not
// jump when YouTube removes #player-placeholder before the player has a size.
async function testWatchSkeleton() {
  const style = () => {
    const values = new Map();

    return { values, get minHeight() { return values.get('min-height') || ''; }, set minHeight(value) { values.set('min-height', value); },
      removeProperty(name) { values.delete(name); }, height: '' };
  };

  class Box {
    constructor(id) { this.id = id; this.style = style(); this.offsetHeight = 0; }
  }

  const api = new Box('player-api');
  const wrap = new Box('player-wrap');
  wrap.querySelector = (selector) => (selector === '#player-api' ? api : null);
  const placeholder = new Box('player-placeholder');
  placeholder.style.height = '557px';
  let mutations = null;
  let resized = null;
  let releaseTimer = null;

  const sandbox = {
    document: {},
    HTMLElement: Box,
    MutationObserver: class { constructor(callback) { mutations = callback; } observe() {} disconnect() { mutations = null; } },
    ResizeObserver: class { constructor(callback) { resized = callback; } observe() {} disconnect() { resized = null; } },
    setTimeout: (callback) => { releaseTimer = callback; },
    addEventListener() {}
  };

  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'src/watch-skeleton.js'), 'utf8'), sandbox, { filename: 'src/watch-skeleton.js' });
  mutations([{ target: wrap, removedNodes: [new Box('other')] }]);
  assert(!wrap.style.minHeight && mutations, 'an unrelated removal held the player space');
  mutations([{ target: wrap, removedNodes: [placeholder] }]);
  assert(wrap.style.minHeight === '557px', "the placeholder's height was not held when YouTube removed it");
  resized();
  assert(wrap.style.minHeight === '557px', 'the space was released before the player had a size');
  api.offsetHeight = 557;
  resized();
  assert(!wrap.style.minHeight && !resized && releaseTimer, 'the held space outlived the player getting its size');
}

async function main() {
  await testFirstWatchFrame();
  await testWatchSkeleton();
  await testStartupAndShortcut();
  await testStartupAndShortcutChoices();
  await testDelayedTheaterStart();
  await testAutoZenNavigation();
  await testLiveChatBoundaries();
  await testNativePlayerTreatment();
  await testScrollingModes();
  await testNativePlaylist();
  await testNativeChatStartup();
  await testPanelsStayInYugen();
  await testPanelSwitches();
  await testLocalizedChat();
  await testNativeExitResize();
  await testHeaderIntent();
  await testSearchGuide();
  await testPendingHeaderCancellation();
  await testHeaderPageScroll();
  await testHeaderMotion();
  await testHeaderPerformanceAndInterruptions();
  await testHeaderAndReading();
  await testPanelMotion();
  await testPanelReplacement();
  await testChatMotion();
  await testWatchReturns();
  await testHeaderKeyboard();
  await testHeaderHoverContainment();
  await testNativeTheaterOwnership();
  await testNativeFullscreenOwnership();
  await testIdleLagRegression();
  await testPageTransitions();
  await testModeMotion();
  await testNativeTheaterKey();
  await testModePaths();
  await testDeferredTheater();
  await testTheaterCookie();
  await testEscapeSteps();
  await testModePicture();
  console.log(
    'lag regression: PASS (storage fallback; shortcut phases; Auto Zen navigation; explicit Search; page and time returns; page scrolling with archived card keys; bounded live chat; idle writes; unrelated churn; mode changes)'
  );
}

main().catch((error) => {
  console.error(`lag regression: FAIL: ${error.message}`);
  process.exitCode = 1;
});
