// Extras previews: three true-size YouTube dark-theme pictures (Home, a watch
// page and the player), scaled to the popup like preview-markup.js. Every
// part an Extra changes carries data-x="<key>"; parts that only exist for one
// Extra carry data-for="<key>". The photos are CC0 (popup/assets/CREDITS.md).
(() => {
  /** @param {string} d @param {number} [size=24] */
  const icon = (d, size = 24) => `<svg class="yt-i" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

  const I = {
    menu: 'M3 6h18M3 12h18M3 18h18',
    search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 21 21',
    mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
    bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0',
    create: 'M3 7h12v10H3zM15 10l6-3v10l-6-3',
    home: 'M4 10.5 12 4l8 6.5V20h-5v-6H9v6H4z',
    shorts: 'M14.5 3.5 7 7.8a3.5 3.5 0 0 0 1.6 6.5L7.5 15a3.5 3.5 0 1 0 3.5 6l7.5-4.3a3.5 3.5 0 0 0-1.6-6.5l1.1-.7a3.5 3.5 0 1 0-3.5-6zM10.5 9.5v5l4-2.5z',
    subs: 'M4 8h16v12H4zM6 5h12M8 2h8M10.5 11v6l5-3z',
    music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-3-3 3 3 0 0 1 3 3zM20 16a3 3 0 1 1-3-3 3 3 0 0 1 3 3z',
    film: 'M4 4h16v16H4zM8 4v16M16 4v16M4 9h4M4 15h4M16 9h4M16 15h4',
    gaming: 'M6 8h12a4 4 0 0 1 4 4v1a3 3 0 0 1-5.4 1.8L15 13H9l-1.6 1.8A3 3 0 0 1 2 13v-1a4 4 0 0 1 4-4zM7 10.5v3M5.5 12h3M16 11.5h.01M18 13h.01',
    news: 'M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2M7 9h7M7 12h7M7 15h4',
    sports: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3.5 9.5c5 1 12 1 17 0M3.5 14.5c5-1 12-1 17 0M12 3c-3 4-3 14 0 18',
    gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2',
    history: 'M4 12a8 8 0 1 0 2.4-5.7L4 8.5M4 4v4.5h4.5M12 8v4l3 2',
    play: 'M8 5v14l11-7z',
    next: 'M6 6l9 6-9 6zM17 6v12',
    volume: 'M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6',
    cc: 'M3 6h18v12H3zM10 10a2 2 0 1 0 0 4M17 10a2 2 0 1 0 0 4',
    full: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
    like: 'M7 11v9H4v-9zM7 11l4-7a2 2 0 0 1 2 2v4h6a2 2 0 0 1 2 2l-2 7a2 2 0 0 1-2 1H7',
    dislike: 'M17 13V4h3v9zM17 13l-4 7a2 2 0 0 1-2-2v-4H5a2 2 0 0 1-2-2l2-7a2 2 0 0 1 2-1h10',
    share: 'M14 5l6 6-6 6M20 11H9a5 5 0 0 0-5 5v3',
    sort: 'M3 6h18M6 12h12M10 18h4',
    bag: 'M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2',
    info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v6M12 7.5h.01',
    mix: 'M4 7h11M4 12h11M4 17h7M17 10v9M17 10l4-1'
  };

  /** @param {number} n */
  const thumb = (n) => `background-image:url(assets/thumb-${n}.jpg)`;

  const VIDEOS = [
    [1, '14:08', 'Snowfall in the Rockies — 4K ambient walk', 'Quiet Places', '820K views', '2 weeks ago', '#47538f'],
    [2, '22:41', 'A slow evening by a Scottish loch', 'Northbound', '1.1M views', '1 month ago', '#858fcd'],
    [3, '9:57', 'Watching the clouds turn orange', 'Field Notes', '310K views', '5 days ago', '#e6b2c6'],
    [4, '31:12', 'Sunrise from Cadillac Mountain, uncut', 'Long Takes', '2.4M views', '1 year ago', '#ffdaae'],
    [2, '18:20', 'Rain on a tin roof in the Highlands', 'Northbound', '96K views', '3 days ago', '#858fcd'],
    [1, '41:05', 'Night train through the Alps', 'Slow Rail', '1.8M views', '8 months ago', '#b7f3c4']
  ];

  /** @param {number} index */
  const card = (index) => {
    const [n, time, title, channel, views, when, color] = VIDEOS[index];

    return `<div class="x-card"><span class="yt-thumb" style="${thumb(Number(n))}"><b>${time}</b></span>
      <div class="x-card-meta"><i class="yt-av" style="background:${color}"></i><span><b>${title}</b><small>${channel}</small><small>${views} • ${when}</small></span></div></div>`;
  };

  /** @param {string} glyph @param {string} label @param {string} [cls] */
  const entry = (glyph, label, cls = '') => `<span class="x-entry ${cls}">${icon(glyph)}<span>${label}</span></span>`;

  const SHORTS = [[3, 'The lake froze overnight', '1.4M'], [1, 'First snow, no talking', '880K'], [4, '30 seconds of sunrise', '2.1M'], [2, 'Loch at dusk', '640K']]
    .map(([n, title, views]) => `<div class="x-short"><span style="${thumb(Number(n))}"></span><b>${title}</b><small>${views} views</small></div>`).join('');

  const HOME = `<div class="yt x-yt x-home" role="img" aria-label="Sample YouTube Home page">
  <header class="yt-mast">
    ${icon(I.menu)}<span class="yt-logo"><i>${icon(I.play, 14)}</i>YouTube</span>
    <span class="yt-searchbox"><span>Search</span><i>${icon(I.search, 20)}</i></span><span class="yt-round">${icon(I.mic, 20)}</span>
    <span class="yt-end"><span class="x-create">${icon(I.create)}<b>Create</b></span><span class="x-bell x-fade" data-x="hideNotifications">${icon(I.bell)}<i>9+</i></span><i class="yt-av yt-me"></i></span>
  </header>
  <div class="x-browse">
    <nav class="x-guide"><div class="x-guide-in">
      ${entry(I.home, 'Home', 'x-lose" data-x="homeToSubscriptions')}
      <div class="x-fold" data-x="hideShorts"><div>${entry(I.shorts, 'Shorts')}</div></div>
      ${entry(I.subs, 'Subscriptions', 'x-gain" data-x="homeToSubscriptions')}
      <hr>
      ${entry(I.history, 'History')}
      <hr>
      <div class="x-fold" data-x="hideExplore"><div><h4>Explore</h4>${entry(I.music, 'Music')}${entry(I.film, 'Movies &amp; TV')}${entry(I.gaming, 'Gaming')}${entry(I.news, 'News')}${entry(I.sports, 'Sports')}<hr></div></div>
      <div class="x-fold" data-x="hideMoreFromYouTube"><div><h4>More from YouTube</h4>${entry(I.play, 'YouTube Premium', 'x-red')}${entry(I.create, 'YouTube Studio', 'x-red')}${entry(I.music, 'YouTube Music', 'x-red')}${entry(I.play, 'YouTube Kids', 'x-red')}<hr></div></div>
      ${entry(I.gear, 'Settings')}
    </div></nav>
    <main class="x-feed">
      <div class="x-scroll">
        <div class="x-home-feed x-fade" data-x="hideHomeFeed homeToSubscriptions">
          <div class="x-chips"><b>All</b><span>Music</span><span>Nature</span><span>Ambient</span><span>Live</span><span>Podcasts</span><span>Recently uploaded</span></div>
          <div class="x-grid">${card(0)}${card(1)}${card(2)}</div>
          <div class="x-fold" data-x="hideShorts"><div><section class="x-shelf"><h3><span class="x-shorts-logo">${icon(I.shorts, 26)}</span>Shorts</h3><div class="x-shorts">${SHORTS}</div></section></div></div>
          <div class="x-grid">${card(3)}${card(4)}${card(5)}</div>
          <div class="x-grid">${card(2)}${card(0)}${card(1)}</div>
        </div>
        <div class="x-subs-feed x-appear" data-x="homeToSubscriptions">
          <div class="x-subs-head"><b>Latest</b><span>Manage</span></div>
          <div class="x-grid">${card(4)}${card(0)}${card(3)}</div>
          <div class="x-grid">${card(1)}${card(5)}${card(2)}</div>
        </div>
      </div>
    </main>
  </div>
</div>`;

  /** @param {number} index */
  const rec = (index) => {
    const [n, time, title, channel, views, when] = VIDEOS[index];

    return `<div class="yt-rec"><span class="yt-thumb" style="${thumb(Number(n))}"><b>${time}</b></span><span class="yt-rec-text"><b>${title}</b><small>${channel}</small><small>${views} • ${when}</small></span></div>`;
  };

  const COMMENTS = [
    ['#e6b2c6', '@mirasees', '2 days ago', 'The light at 3:58 is unreal. I keep coming back to this one before bed.', '1.2K'],
    ['#858fcd', '@tomwalks', '1 day ago', 'No music, no talking, just the lake. Exactly what I needed today.', '864'],
    ['#b7f3c4', '@hollowpine', '20 hours ago', 'Watched this on a night shift break. Ten minutes of calm.', '311']
  ].map(([color, name, when, text, likes]) => `<div class="yt-comment"><i class="yt-av" style="background:${color}"></i><div><small><b>${name}</b> ${when}</small><p>${text}</p><small class="yt-comment-actions">${icon(I.like, 16)} ${likes} ${icon(I.dislike, 16)} <b>Reply</b></small></div></div>`).join('');

  const PRODUCTS = [[3, 'Peyto Lake art print', '$24.00'], [2, 'Loch at dusk poster', '$18.00'], [4, 'Sunrise wall calendar', '$22.00']]
    .map(([n, name, price]) => `<div class="x-product"><span style="${thumb(Number(n))}"></span><b>${name}</b><small>${price}</small><small>Quiet Places store</small></div>`).join('');

  const WATCH = `<div class="yt x-yt x-watch" role="img" aria-label="Sample YouTube watch page">
  <header class="yt-mast">
    ${icon(I.menu)}<span class="yt-logo"><i>${icon(I.play, 14)}</i>YouTube</span>
    <span class="yt-searchbox"><span>Search</span><i>${icon(I.search, 20)}</i></span><span class="yt-round">${icon(I.mic, 20)}</span>
    <span class="yt-end"><span class="x-create">${icon(I.create)}<b>Create</b></span><span class="x-bell">${icon(I.bell)}<i>9+</i></span><i class="yt-av yt-me"></i></span>
  </header>
  <div class="x-feed"><div class="x-scroll x-cols">
    <div class="x-primary">
      <div class="x-player"><div class="yt-controls"><i class="yt-progress"></i><div>${icon(I.play)}${icon(I.next)}${icon(I.volume)}<span>4:12 / 12:48</span><em></em>${icon(I.cc)}${icon(I.gear)}${icon(I.full)}</div></div></div>
      <h3>Golden hour at Peyto Lake — 4K ambient</h3>
      <div class="yt-channel"><i class="yt-av" style="background:#47538f"></i><span><b>Quiet Places</b><small>412K subscribers</small></span><em>Subscribe</em>
        <span class="yt-actions"><span class="yt-pill">${icon(I.like, 20)} 48K <i></i>${icon(I.dislike, 20)}</span><span class="yt-pill">${icon(I.share, 20)} Share</span></span></div>
      <div class="x-fold" data-x="hideDescription"><div><div class="yt-desc"><b>1.2M views  3 days ago  #banff #ambient</b><p>Twenty minutes of the last light over Peyto Lake, Banff. Recorded in one take with no music. Filmed on a still evening in late September.</p><p class="x-more">...more</p></div></div></div>
      <div class="x-fold" data-x="hideMerch" data-for="hideMerch"><div><section class="x-merch"><header>${icon(I.bag, 20)}<b>Quiet Places store</b><small>Shop</small></header><div class="x-products">${PRODUCTS}</div></section></div></div>
      <div class="x-fold" data-x="hideComments"><div><div class="yt-comments-head"><b>2,184 Comments</b> ${icon(I.sort, 20)} Sort by</div><div class="x-add"><i class="yt-av yt-me"></i><span>Add a comment…</span></div>${COMMENTS}</div></div>
    </div>
    <aside class="x-secondary">
      <div class="x-chips"><b>All</b><span>From Quiet Places</span><span>Related</span></div>
      ${rec(0)}
      <div class="x-fold" data-x="hideMixes"><div><div class="yt-rec x-mix"><span class="yt-thumb" style="${thumb(4)}"><span class="x-mix-badge">${icon(I.mix, 18)}Mix</span></span><span class="yt-rec-text"><b>Mix – Quiet Places</b><small>Quiet Places, Northbound, Field Notes and more</small><small>Updated today</small></span></div></div></div>
      ${rec(1)}${rec(2)}${rec(4)}${rec(3)}${rec(5)}
    </aside>
  </div></div>
</div>`;

  const PLAYER = `<div class="yt x-yt x-play" role="img" aria-label="Sample YouTube player">
  <div class="x-frame"></div>
  <b class="yt-title">Golden hour at Peyto Lake — 4K ambient</b>
  <div class="x-teaser x-fade" data-x="hideInfoCards" data-for="hideInfoCards"><span>Snowfall in the Rockies</span><i>${icon(I.info, 26)}</i></div>
  <div class="x-endscreen x-fade" data-x="hideEndScreen" data-for="hideEndScreen">
    <span class="x-ce x-ce-sub"><i class="yt-av" style="background:#47538f"></i></span>
    <span class="x-ce x-ce-video" style="${thumb(1)}"><b>Snowfall in the Rockies</b></span>
    <span class="x-ce x-ce-video x-ce-2" style="${thumb(2)}"><b>A slow evening by a Scottish loch</b></span>
  </div>
  <div class="x-upnext x-fade" data-x="disableAutoplay" data-for="disableAutoplay">
    <small>Up next in 6</small>
    <span class="x-upnext-thumb" style="${thumb(1)}"><b>14:08</b></span>
    <b>Snowfall in the Rockies — 4K ambient walk</b><small>Quiet Places</small>
    <span class="x-upnext-actions"><span>Cancel</span><span>Play now</span></span>
  </div>
  <div class="yt-controls"><i class="yt-progress"></i><div>${icon(I.play)}${icon(I.next)}${icon(I.volume)}<span class="x-time"></span><em></em><span class="x-autonav" data-x="disableAutoplay"><i>${icon(I.play, 12)}</i></span>${icon(I.cc)}${icon(I.gear)}${icon(I.full)}</div></div>
</div>`;

  window.YT_EXTRAS_PREVIEW = { home: HOME, watch: WATCH, player: PLAYER };
})();
