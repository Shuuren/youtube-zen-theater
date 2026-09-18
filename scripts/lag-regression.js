const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'content.js'), 'utf8');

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

class FakeNode {
  constructor(nodeType) {
    this.nodeType = nodeType;
    this.parentElement = null;
    this.childNodes = [];
    this.listeners = new Map();
  }

  addEventListener(type, listener) {
    this.listeners.set(type, listener);
  }

  append(...nodes) {
    nodes.forEach((node) => {
      node.parentElement = this;
      this.childNodes.push(node);
      emitMutation({ type: 'childList', target: this, addedNodes: [node], removedNodes: [] });
    });
  }

  remove() {
    if (!this.parentElement) return;
    const parent = this.parentElement;
    const index = parent.childNodes.indexOf(this);
    if (index >= 0) parent.childNodes.splice(index, 1);
    this.parentElement = null;
    emitMutation({ type: 'childList', target: parent, addedNodes: [], removedNodes: [this] });
  }

  get isConnected() {
    let node = this;
    while (node?.parentElement) node = node.parentElement;
    return node?.nodeType === 9 || node?.tagName === 'HTML';
  }

  get textContent() {
    return this.childNodes.map((node) => node.textContent || '').join('');
  }

  set textContent(value) {
    const removedNodes = this.childNodes.splice(0);
    removedNodes.forEach((node) => { node.parentElement = null; });
    if (removedNodes.length > 0) {
      emitMutation({ type: 'childList', target: this, addedNodes: [], removedNodes });
    }
    if (value !== '') {
      const text = new FakeText(value);
      text.parentElement = this;
      this.childNodes.push(text);
      emitMutation({ type: 'childList', target: this, addedNodes: [text], removedNodes: [] });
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

class FakeElement extends FakeNode {
  constructor(tagName) {
    super(1);
    this.tagName = tagName.toUpperCase();
    this.attributes = new Map();
    this.classList = new FakeClassList();
    this.dataset = {};
    this.style = {};
    this.shadowRoot = null;
  }

  setAttribute(name, value) {
    const stringValue = String(value);
    if (this.attributes.get(name) === stringValue) return;
    this.attributes.set(name, stringValue);
    if (name === 'class') {
      this.classList = new FakeClassList();
      stringValue.split(/\s+/).filter(Boolean).forEach((className) => this.classList.add(className));
    }
    emitMutation({ type: 'attributes', target: this, attributeName: name });
  }

  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }

  hasAttribute(name) {
    return this.attributes.has(name);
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

class FakeDocument extends FakeNode {
  constructor() {
    super(9);
    this.documentElement = new FakeElement('html');
    this.documentElement.parentElement = this;
    this.body = new FakeElement('body');
    this.documentElement.append(this.body);
    this.hidden = false;
  }

  createElement(tagName) {
    return new FakeElement(tagName);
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
    this.listeners.set(type, listener);
  }
}

function splitSelectors(selector) {
  return selector.split(',').map((part) => part.trim()).filter(Boolean);
}

function matchesSimple(element, selector) {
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
    const parts = alternative.split(/\s+/).filter(Boolean);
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
    this.root = null;
    this.options = null;
    observers.add(this);
  }

  observe(root, options) {
    this.root = root;
    this.options = options;
  }

  disconnect() {
    observers.delete(this);
  }

  accepts(record) {
    if (!this.root || !this.options) return false;
    let node = record.target;
    while (node && node !== this.root) node = node.parentElement;
    if (node !== this.root) return false;
    if (record.type === 'childList') return this.options.childList && this.options.subtree;
    if (record.type === 'attributes') {
      return this.options.attributes && (!this.options.attributeFilter || this.options.attributeFilter.includes(record.attributeName));
    }
    return false;
  }
}

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function main() {
  const document = new FakeDocument();
  const windowListeners = new Map();
  let drawerTextWrites = 0;
  let animationFrameRequests = 0;
  const originalTextContent = Object.getOwnPropertyDescriptor(FakeNode.prototype, 'textContent');
  Object.defineProperty(FakeElement.prototype, 'textContent', {
    configurable: true,
    get: originalTextContent.get,
    set(value) {
      if (this.matches('.ytzt-meta-drawer-button, .ytzt-playlist-drawer-button')) drawerTextWrites += 1;
      originalTextContent.set.call(this, value);
    }
  });

  const sandbox = {
    console,
    document,
    Element: FakeElement,
    MutationObserver: FakeMutationObserver,
    URLSearchParams,
    location: {
      href: 'https://www.youtube.com/watch?v=lag-check',
      pathname: '/watch',
      search: '?v=lag-check'
    },
    chrome: undefined,
    getComputedStyle: () => ({ display: 'block', visibility: 'visible' }),
    requestAnimationFrame: (callback) => {
      animationFrameRequests += 1;
      return setTimeout(callback, 0);
    },
    performance,
    setTimeout,
    clearTimeout,
    queueMicrotask,
    addEventListener: (type, listener) => {
      const listeners = windowListeners.get(type) || [];
      listeners.push(listener);
      windowListeners.set(type, listeners);
    }
  };
  sandbox.window = sandbox;
  vm.runInNewContext(source, sandbox, { filename: 'src/content.js' });

  await wait(450);
  if (drawerTextWrites !== 1) {
    throw new Error(`idle drawer text writes recurred: expected 1, got ${drawerTextWrites}; button=${Boolean(document.querySelector('.ytzt-meta-drawer-button'))}`);
  }

  const button = document.querySelector('.ytzt-meta-drawer-button');
  if (!button) throw new Error('drawer button was not created');
  button.remove();
  for (const listener of windowListeners.get('yt-navigate-finish') || []) listener();
  await wait(1100);
  if (!document.querySelector('.ytzt-meta-drawer-button')) {
    throw new Error('removed drawer button was not recreated');
  }
  if (drawerTextWrites !== 2) {
    throw new Error(`recreated drawer text write count mismatch: expected 2, got ${drawerTextWrites}`);
  }

  await wait(700);
  const settledAnimationFrameRequests = animationFrameRequests;
  for (let index = 0; index < 100; index += 1) {
    document.body.append(document.createElement('div'));
  }
  await wait(450);
  if (animationFrameRequests !== settledAnimationFrameRequests) {
    throw new Error(`unrelated page churn triggered Zen work: expected ${settledAnimationFrameRequests} animation frames, got ${animationFrameRequests}`);
  }

  console.log('lag regression: PASS (idle writes idempotent; removed button recovered; unrelated DOM churn ignored)');
}

main().catch((error) => {
  console.error(`lag regression: FAIL: ${error.message}`);
  process.exitCode = 1;
});
