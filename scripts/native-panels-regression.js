const fs = require('node:fs');

const path = require('node:path');

const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'native-panels.js'), 'utf8');

const hidden = 'ENGAGEMENT_PANEL_VISIBILITY_HIDDEN';

const expanded = 'ENGAGEMENT_PANEL_VISIBILITY_EXPANDED';

const timers = [];

const commands = [];

let visibility = hidden;

let listener;

let available = true;

let enabled = true;

let mode = 'success';

let nativeClicks = 0;

let renderer;

class NativeTarget {
  constructor(label, metadata = false, link = false) {
    this.label = label;
    this.metadata = metadata;
    this.link = link;
    this.isConnected = true;
  }
  closest(selector) {
    if (selector.startsWith('yt-video-title-header-view-model') && this.closeFor) {
      return {
        data: { onTap: { innertubeCommand: { hideEngagementPanelEndpoint: { panelIdentifier: this.closeFor } } } },
        querySelector: () => this
      };
    }

    if (selector === 'ytd-watch-flexy:not([hidden])') return document.querySelector('ytd-watch-flexy');

    if (selector === 'toggle-button-view-model') {
      const iconName = ['Live chat', 'Ocultar chat'].includes(this.label) ? 'MESSAGE_BUBBLE_OVERLAP' : this.label === 'Comentarios' ? 'COMMENT' : null;

      if (iconName) return { parentElement: { tagName: 'YT-PLAYER-QUICK-ACTION-BUTTONS' }, data: { defaultButtonViewModel: { buttonViewModel: { iconName } } } };
    }

    if (selector === '.ytp-fullscreen-metadata') return this.metadata ? this : null;

    if (selector === '.ytp-fullscreen-quick-actions button') return this.metadata || this.closeFor ? null : this;

    if (selector === 'a, button, input, [role="link"]') return this.link ? this : null;

    return null;
  }
  querySelector() { return null; }
  getAttribute(name) { return name === 'aria-pressed' ? String(Boolean(this.pressed)) : this.label; }
  toggleAttribute(name, enabled) { this[name] = enabled; }
  click() { nativeClicks++; dispatch(this); }
}

const location = { pathname: '/watch', search: '?v=test' };

const document = {
  fullscreenElement: null,
  documentElement: { classList: { contains: () => enabled } },
  addEventListener: (_, callback) => { listener = callback; },
  querySelector: (selector) => selector === 'ytd-watch-flexy'
    ? { querySelector: () => ({ isConnected: true, contains: (button) => !button.outside, getAttribute: () => visibility, polymerController: renderer }), polymerController: available ? { resolveCommand(command) {
      if (mode === 'throw') throw new Error('unavailable');
      commands.push(command);

      if (mode === 'success') visibility = command.signalServiceEndpoint.actions[0].showEngagementPanelEndpoint ? expanded : hidden;

      if (mode === 'reject') return Promise.reject(new Error('unavailable'));
    } } : {} }
    : null
};

vm.runInNewContext(source, { document, location, Element: NativeTarget, HTMLElement: NativeTarget, window: { setTimeout: (callback) => timers.push(callback) } });

function dispatch(target) {
  const event = { target, prevented: false, preventDefault() { this.prevented = true; }, stopImmediatePropagation() {} };
  listener(event);

  return event;
}

function click(label = 'Comments', metadata = false, link = false) { return dispatch(new NativeTarget(label, metadata, link)); }

function flush() { while (timers.length) timers.shift()(); }

function assert(value, message) { if (!value) throw new Error(message); }

async function main() {
  assert(click().prevented && visibility === expanded, 'comments did not open native drawer');
  flush();
  assert(nativeClicks === 0, 'successful command replayed');
  click();
  assert(visibility === hidden, 'second click did not hide drawer');
  click('', true);
  assert(commands.at(-1).signalServiceEndpoint.actions[0].showEngagementPanelEndpoint.panelIdentifier === 'engagement-panel-structured-description', 'title requested wrong panel');
  flush();
  assert(!click('Share').prevented && !click('', true, true).prevented, 'unrelated native action intercepted');
  assert(!click('Live chat').prevented, 'native live chat was redirected to comments');
  const chat = new NativeTarget('Ocultar chat');
  chat.pressed = true;
  assert(!dispatch(chat).prevented && chat['data-ytzt-chat-toggle'], 'localized chat toggle missed its exit marker');
  chat.label = 'Comentarios';
  dispatch(chat);
  assert(!chat['data-ytzt-chat-toggle'], 'a reused toggle inherited a chat exit marker');
  flush();
  visibility = expanded;
  assert(click('Comentarios').prevented && commands.at(-1).signalServiceEndpoint.actions[0].hideEngagementPanelEndpoint.panelIdentifier === 'engagement-panel-comments-section', 'localized comments action was missed');
  flush();
  available = false;
  assert(!click().prevented, 'missing controller blocked native fallback');
  renderer = {
    showPanel() { visibility = expanded; },
    hidePanel() { visibility = hidden; }
  };
  assert(click('', true).prevented && visibility === expanded, 'native renderer could not show a live description');
  assert(click('', true).prevented && visibility === hidden, 'native renderer failed to close a live description');
  const close = new NativeTarget('Cerrar');
  close.closeFor = 'engagement-panel-structured-description';
  assert(!dispatch(close).prevented && visibility === hidden, 'stale close action opened a hidden description');
  click('', true);
  close.outside = true;
  assert(!dispatch(close).prevented && visibility === expanded, 'close action from another player was intercepted');
  close.outside = false;
  assert(dispatch(close).prevented && visibility === hidden, 'localized description close did not hide its renderer');
  flush();
  assert(nativeClicks === 0, 'rapid native toggles replayed a settled click');
  renderer = undefined;
  available = true;
  mode = 'throw';
  assert(!click().prevented, 'throw blocked native fallback');
  mode = 'noop';
  click();
  flush();
  assert(nativeClicks === 1, 'silent no-op did not replay native action once');
  mode = 'reject';
  click();
  await Promise.resolve();
  await Promise.resolve();
  flush();
  assert(nativeClicks === 2, 'rejection replayed native action twice');
  mode = 'noop';
  click();
  enabled = false;
  flush();
  assert(nativeClicks === 2, 'fallback ran after leaving Zen');
  enabled = true;
  click();
  location.search = '?v=other';
  flush();
  assert(nativeClicks === 2, 'fallback ran after navigation');
  document.fullscreenElement = {};
  assert(!click().prevented, 'actual fullscreen intercepted');
  console.log('native panels regression: PASS');
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
