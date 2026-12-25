// Advanced page: settings file and reset with Undo. No extra permissions:
// downloads use a blob link. Diagnostics live in diagnostics.js.
(() => {
  const transfer = window.yugenTransfer;

  const message = document.getElementById('advanced-message');

  const undo = document.getElementById('advanced-undo');

  const review = document.getElementById('import-review');

  const summary = document.getElementById('import-summary');

  const file = /** @type {HTMLInputElement|null} */ (document.getElementById('import-file'));

  const inTab = new URLSearchParams(location.search).has('tab');

  /** @type {Record<string, boolean|string>|null} */
  let staged = null;

  /** @type {import('./popup.js').PopupSettings|null} */
  let previous = null;

  if (!transfer || !message || !undo || !review || !summary || !file) return;

  if (inTab) document.getElementById('import-hint')?.remove();

  /** @param {string} text @param {boolean} [undoable=false] */
  function say(text, undoable = false) {
    message.textContent = text;
    undo.hidden = !undoable;
  }

  /** @param {string} name @param {string} text */
  function download(name, text) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const link = document.createElement('a');
    link.download = name;
    link.href = url;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  /** @param {Record<string, boolean|string>} next @param {string} done */
  async function replace(next, done) {
    previous = window.getPopupSettings();

    try {
      await window.replaceSettings(next);
      say(done, true);
    } catch {
      previous = null;
      say('Could not save settings.');
    }
  }

  document.getElementById('export-settings')?.addEventListener('click', () => {
    download('yugen-settings.json', transfer.exportSettings(window.getPopupSettings()));
    say('Settings exported to Downloads.');
  });

  document.getElementById('import-settings')?.addEventListener('click', () => {
    if (inTab) {
      file.click();

      return;
    }

    void chrome.tabs.create({ url: chrome.runtime.getURL('popup/popup.html?tab&page=advanced') });
    window.close();
  });

  file.addEventListener('change', async () => {
    const chosen = file.files?.[0];
    file.value = '';

    if (!chosen) return;

    if (chosen.size > 65536) {
      say('Choose a settings file under 64 KB.');

      return;
    }

    try {
      const next = transfer.importSettings(await chosen.text());
      const count = transfer.settingDifferences(window.getPopupSettings(), next);

      if (!count) {
        say('File matches your current settings.');

        return;
      }

      staged = next;
      summary.textContent = `Update ${count} ${count === 1 ? 'setting' : 'settings'} from ${chosen.name}?`;
      review.hidden = false;
      say('');
      document.getElementById('import-apply')?.focus();
    } catch (error) {
      say(error instanceof SyntaxError ? 'Not a valid JSON file. Choose a file exported by Yūgen.' :
        error instanceof Error ? error.message : 'Could not read this file.');
    }
  });

  document.getElementById('import-cancel')?.addEventListener('click', () => {
    staged = null;
    review.hidden = true;
  });

  document.getElementById('import-apply')?.addEventListener('click', async () => {
    if (!staged) return;
    const next = staged;
    staged = null;
    review.hidden = true;
    await replace(next, 'Settings imported.');
  });

  document.getElementById('reset-settings')?.addEventListener('click', async () => {
    const defaults = transfer.defaults();

    if (!transfer.settingDifferences(window.getPopupSettings(), defaults)) say('Already using default settings.');
    else await replace(defaults, 'Default settings restored.');
  });

  undo.addEventListener('click', async () => {
    if (!previous) return;
    const back = transfer.pick(previous);
    previous = null;
    await window.replaceSettings(back);
    say('Previous settings restored.');
  });

  window.yugenAdvanced = { say, download };
})();
