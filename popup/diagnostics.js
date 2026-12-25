// Advanced → Diagnostics: page health, Show what Zen hides, and a report.
// Page state comes from Yūgen's own content script on the active YouTube tab
// (no tabs permission needed to message it). No address, title or account.
(() => {
  const transfer = window.yugenTransfer;

  const helpers = window.yugenAdvanced;

  const tabState = document.getElementById('diagnostics-state');

  const inTab = new URLSearchParams(location.search).has('tab');

  if (!transfer || !helpers || !tabState) return;

  const { say, download } = helpers;

  /** @param {string} [message='yugen:report'] */
  async function pageState(message = 'yugen:report') {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

      return tab?.id ? (await chrome.tabs.sendMessage(tab.id, message)) || null : null;
    } catch {
      return null;
    }
  }

  async function report() {
    const page = await pageState();

    return JSON.stringify({
      format: 'yugen/report',
      version: 1,
      createdAt: new Date().toISOString(),
      extension: chrome.runtime.getManifest().version,
      browser: navigator.userAgent,
      settings: transfer.pick(window.getPopupSettings()),
      page: page || 'No active YouTube tab.'
    }, null, 2);
  }

  document.getElementById('copy-report')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(await report());
      say('Report copied.');
    } catch {
      say('Could not copy. Use Download report instead.');
    }
  });

  document.getElementById('download-report')?.addEventListener('click', async () => {
    download(`yugen-report-${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}.json`, await report());
    say('Report saved to Downloads.');
  });

  const checks = document.getElementById('page-checks');

  /** @param {{watchPage: boolean, zen: boolean, checks: {label: string, found: boolean, required: boolean}[]}|null} page */
  function showHealth(page) {
    if (!checks) return;
    checks.replaceChildren();
    checks.hidden = !page?.watchPage;

    if (!page) {
      tabState.textContent = inTab ? 'Open the popup from a YouTube tab to check.' : 'Open a YouTube video to check page health.';

      return;
    }

    if (!page.watchPage) {
      tabState.textContent = 'Open a video to check the watch page.';

      return;
    }

    const missing = page.checks.filter((check) => check.required && !check.found).length;
    tabState.textContent = missing ? `${missing} required ${missing === 1 ? 'element' : 'elements'} missing. YouTube may have changed.` :
      `All checks passed. Yūgen mode is ${page.zen ? 'on' : 'off'}.`;

    for (const check of page.checks) {
      const item = document.createElement('li');
      const name = document.createElement('span');
      const state = document.createElement('span');
      item.dataset.state = check.found ? 'found' : check.required ? 'missing' : 'absent';
      name.textContent = check.label;
      state.textContent = check.found ? 'Found' : check.required ? 'Missing' : 'Not on this video';
      item.append(name, state);
      checks.append(item);
    }
  }

  async function refreshHealth() {
    tabState.textContent = 'Checking current tab…';
    showHealth(await pageState());
  }

  document.getElementById('check-again')?.addEventListener('click', () => void refreshHealth());

  void refreshHealth();
})();
