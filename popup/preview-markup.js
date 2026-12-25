// A YouTube dark-theme watch page with Zen applied, laid out at true size
// (960 × 520) and scaled to fit the popup. Real words and numbers throughout
// (stageshow "realistic" fidelity); the photos are CC0 (popup/assets/CREDITS.md).
(() => {
  /** @param {string} d @param {number} [size=24] */
  const icon = (d, size = 24) => `<svg class="yt-i" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

  const I = {
    menu: 'M3 6h18M3 12h18M3 18h18',
    search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 21 21',
    mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
    bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0',
    create: 'M3 7h12v10H3zM15 10l6-3v10l-6-3',
    like: 'M7 11v9H4v-9zM7 11l4-7a2 2 0 0 1 2 2v4h6a2 2 0 0 1 2 2l-2 7a2 2 0 0 1-2 1H7',
    dislike: 'M17 13V4h3v9zM17 13l-4 7a2 2 0 0 1-2-2v-4H5a2 2 0 0 1-2-2l2-7a2 2 0 0 1 2-1h10',
    comment: 'M4 4h16v12H8l-4 4zM8 9h8M8 12h5',
    share: 'M14 5l6 6-6 6M20 11H9a5 5 0 0 0-5 5v3',
    save: 'M6 4h12v17l-6-4-6 4z',
    play: 'M8 5v14l11-7z',
    next: 'M6 6l9 6-9 6zM17 6v12',
    volume: 'M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6',
    cc: 'M3 6h18v12H3zM10 10a2 2 0 1 0 0 4M17 10a2 2 0 1 0 0 4',
    gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2',
    full: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
    list: 'M3 6h12M3 11h12M3 16h7M15 15l6 3.5-6 3.5z',
    sort: 'M3 6h18M6 12h12M10 18h4',
    close: 'M6 6l12 12M18 6 6 18',
    up: 'M12 19V5M6 11l6-6 6 6'
  };

  const RECS = [
    ['thumb-1', '14:08', 'Snowfall in the Rockies — 4K ambient walk', 'Quiet Places', '820K views · 2 weeks ago'],
    ['thumb-2', '22:41', 'A slow evening by a Scottish loch', 'Northbound', '1.1M views · 1 month ago'],
    ['thumb-3', '9:57', 'Watching the clouds turn orange', 'Field Notes', '310K views · 5 days ago'],
    ['thumb-4', '31:12', 'Sunrise from Cadillac Mountain, uncut', 'Long Takes', '2.4M views · 1 year ago']
  ];

  /** @param {string} cls */
  const rows = (cls) => RECS.map(([thumb, time, title, channel, meta], index) => `<div class="${cls}${index === 1 && cls === 'yt-pl-item' ? ' now' : ''}">
    ${cls === 'yt-pl-item' ? `<span class="yt-pl-n">${index === 1 ? '▶' : index + 1}</span>` : ''}
    <span class="yt-thumb" style="background-image:url(assets/${thumb}.jpg)"><b>${time}</b></span>
    <span class="yt-rec-text"><b>${title}</b><small>${channel}</small>${cls === 'yt-rec' ? `<small>${meta}</small>` : ''}</span></div>`).join('');

  const PLAYLIST = `<div class="yt-pl-head"><b>Calm evenings</b><small>Quiet Places · 2 / 24</small></div><div class="yt-pl-list">${rows('yt-pl-item')}</div>`;

  const COMMENTS = [
    ['#e6b2c6', '@mirasees', '2 days ago', 'The light at 3:58 is unreal. I keep coming back to this one before bed.'],
    ['#858fcd', '@tomwalks', '1 day ago', 'No music, no talking, just the lake. Exactly what I needed today.']
  ].map(([color, name, when, text]) => `<div class="yt-comment"><i class="yt-av" style="background:${color}"></i><div><small><b>${name}</b> ${when}</small><p>${text}</p><small class="yt-comment-actions">${icon(I.like, 14)} 1.2K ${icon(I.dislike, 14)} <b>Reply</b></small></div></div>`).join('');

  const CHAT = [['#ffdaae', 'lena', 'this view though 😮'], ['#85c1ff', 'okafor', 'watching from Lagos, hello all'], ['#b7f3c4', 'mira', 'the water is so still'], ['#f6a5b9', 'ash', 'perfect for studying']]
    .map(([color, name, text]) => `<p><i class="yt-av" style="background:${color}"></i><b style="color:${color}">${name}</b> ${text}</p>`).join('');

  window.YT_PREVIEW = `<div class="yt" role="img" aria-label="Sample YouTube watch page">
  <div class="yt-page">
    <header class="yt-mast" data-region="header">
      ${icon(I.menu)}<span class="yt-logo"><i>${icon(I.play, 14)}</i>YouTube</span>
      <span class="yt-searchbox"><span>Search</span><i>${icon(I.search, 20)}</i></span><span class="yt-round">${icon(I.mic, 20)}</span>
      <span class="yt-end">${icon(I.create)}${icon(I.bell)}<i class="yt-av yt-me"></i></span>
    </header>
    <div class="yt-stage">
      <div class="yt-video">
        <button type="button" class="sample-search" aria-label="Preview Search"><span>Search <kbd>/</kbd></span></button>
        <b class="yt-title">Golden hour at Peyto Lake — 4K ambient</b>
        <button type="button" class="sample-list-button yt-round" data-preview-open="playlist" aria-expanded="false" aria-label="Open playlist preview" title="Queue and playlists">${icon(I.list)}</button>
        <div class="yt-quick">${icon(I.like)}${icon(I.dislike)}<span class="yt-comments-button">${icon(I.comment)}</span>${icon(I.share)}</div>
        <div class="yt-controls"><i class="yt-progress"></i><div>${icon(I.play)}${icon(I.next)}${icon(I.volume)}<span>4:12 / 12:48</span><em></em>${icon(I.cc)}${icon(I.gear)}${icon(I.full)}</div></div>
      </div>
      <section class="yt-dock yt-dock-list sample-card sample-docked" data-region="dock" aria-label="Playlist preview">
        <header><span class="yt-pl-head"><b>Calm evenings</b><small>Quiet Places · 2 / 24</small></span><button type="button" data-preview-close aria-label="Close playlist preview">${icon(I.close, 18)}</button></header>
        <div class="yt-pl-list">${rows('yt-pl-item')}</div>
      </section>
      <section class="yt-dock yt-dock-comments" aria-hidden="true"><header><b>Comments</b> <small>2,184</small>${icon(I.sort, 20)}${icon(I.close, 20)}</header>${COMMENTS}${COMMENTS}</section>
      <section class="yt-dock yt-dock-chat" data-region="chat" aria-hidden="true"><header><b>Top chat</b>${icon(I.close, 20)}</header><div class="yt-chat">${CHAT}${CHAT}</div></section>
    </div>
    <div class="yt-below">
      <div class="yt-primary">
        <h3>Golden hour at Peyto Lake — 4K ambient</h3>
        <div class="yt-channel"><i class="yt-av" style="background:#47538f"></i><span><b>Quiet Places</b><small>412K subscribers</small></span><em>Subscribe</em>
          <span class="yt-actions"><span class="yt-pill">${icon(I.like, 20)} 48K <i></i>${icon(I.dislike, 20)}</span><span class="yt-pill">${icon(I.share, 20)} Share</span></span></div>
        <div class="yt-desc"><b>1.2M views · 3 days ago</b><p>Twenty minutes of the last light over Peyto Lake, Banff. Recorded in one take with no music.</p></div>
        <div class="yt-comments-head"><b>2,184 Comments</b> ${icon(I.sort, 20)} Sort by</div>${COMMENTS}
      </div>
      <aside class="yt-secondary">
        <div class="sample-fold" data-region="list"><div><div class="yt-pl-box">${PLAYLIST}</div></div></div>
        <div class="sample-fold" data-region="recs"><div>${rows('yt-rec')}</div></div>
      </aside>
    </div>
  </div>
  <span class="yt-back" aria-hidden="true">${icon(I.up, 16)}<b>Back to video</b></span>
</div>`;
})();
