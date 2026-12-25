// Extras folder (the X extension's pattern): one group per area, one row per
// Extra. The switch toggles; the rest of the row opens that Extra's own page,
// where a preview shows what it changes. Built from the shared catalog before
// popup.js binds its controls by id and navigation.js collects the pages.
(() => {
  const catalog = globalThis.YUGEN_EXTRAS;
  const list = document.getElementById('extras-list');
  const folder = document.querySelector('[data-page="extras"]');

  if (!catalog || !list || !folder) return;
  const CHEVRON = '<svg class="chev" viewBox="0 0 7 12" aria-hidden="true"><path d="M1 1l5 5-5 5"/></svg>';

  /** @param {ExtraItem} item */
  function text(item) {
    const words = document.createElement('span');
    const name = document.createElement('strong');
    const detail = document.createElement('small');
    words.className = 'text';
    name.textContent = item.title;
    detail.textContent = item.detail;
    words.append(name, detail);

    return words;
  }

  /** @param {ExtraItem} item */
  function folderRow(item) {
    const row = document.createElement('div');
    const open = document.createElement('button');
    const input = document.createElement('input');
    row.className = 'row nav split';
    open.type = 'button';
    open.className = 'nav-hit';
    open.dataset.open = `extra-${item.key}`;
    open.setAttribute('aria-label', `${item.title} preview`);
    input.type = 'checkbox';
    input.id = item.key;
    input.setAttribute('role', 'switch');
    input.setAttribute('aria-label', item.title);
    row.append(open, text(item), input);
    row.insertAdjacentHTML('beforeend', CHEVRON);

    return row;
  }

  /** @param {ExtraItem} item */
  function itemPage(item) {
    const page = document.createElement('div');
    const card = document.createElement('div');
    const row = document.createElement('label');
    const input = document.createElement('input');
    page.className = 'page';
    page.hidden = true;
    page.dataset.page = `extra-${item.key}`;
    page.dataset.title = item.title;
    page.dataset.preview = 'extra';
    page.dataset.extra = item.key;
    page.dataset.parent = 'extras';
    card.className = 'card';
    row.className = 'row';
    input.type = 'checkbox';
    input.dataset.mirror = item.key;
    input.setAttribute('role', 'switch');
    row.append(text(item), input);
    card.append(row);
    page.append(card);

    return page;
  }

  /** @type {Element} */
  let after = folder;

  for (const [group, title] of catalog.groups) {
    const items = catalog.items.filter((item) => item.group === group);

    if (!items.length) continue;
    const fieldset = document.createElement('fieldset');
    const legend = document.createElement('legend');
    const card = document.createElement('div');
    fieldset.className = 'group';
    legend.textContent = title;
    card.className = 'card';

    for (const item of items) {
      card.append(folderRow(item));
      const page = itemPage(item);
      after.after(page);
      after = page;
    }

    fieldset.append(legend, card);
    list.append(fieldset);
  }
})();
