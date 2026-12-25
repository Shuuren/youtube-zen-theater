// The Extras catalog, shared by the popup (labels) and the page (selectors).
// Selectors come from YouTube's own markup, surveyed on the live site
// (diagnostics/extras-survey/survey.md). Each Extra is off by default.
// `hide` lists the parts to hide; `probe` is what Diagnostics looks for.
(() => {
  /** @type {ExtrasCatalog} */
  const catalog = {
    groups: [
      ['browse', 'Home and browsing'],
      ['watch', 'Watch page'],
      ['player', 'Player']
    ],
    autoplayToggle: '#movie_player .ytp-autonav-toggle-button',
    items: [
      {
        key: 'hideHomeFeed',
        group: 'browse',
        title: 'Hide the Home feed',
        detail: 'Home opens empty. Search still works',
        hide: ['ytd-browse[page-subtype="home"] ytd-rich-grid-renderer'],
        probe: 'ytd-browse[page-subtype="home"]'
      },
      {
        key: 'homeToSubscriptions',
        group: 'browse',
        title: 'Open Subscriptions instead of Home',
        detail: 'The logo and Home go to your subscriptions'
      },
      {
        key: 'hideShorts',
        group: 'browse',
        title: 'Hide Shorts',
        detail: 'Shelves, results and the Shorts link',
        // The full guide's Shorts row has no link to match, only a localized
        // title, so its rule only works in English. The mini guide and the
        // feeds match by link.
        hide: [
          'ytd-rich-shelf-renderer[is-shorts]',
          'ytd-reel-shelf-renderer',
          'grid-shelf-view-model:has(ytm-shorts-lockup-view-model-v2)',
          'ytd-rich-item-renderer:has(a[href^="/shorts/"])',
          'ytd-video-renderer:has(a[href^="/shorts/"])',
          'ytd-mini-guide-entry-renderer:has(a[href^="/shorts"])',
          'ytd-guide-entry-renderer:has(a#endpoint[title="Shorts"])'
        ],
        probe: 'ytd-guide-entry-renderer, ytd-mini-guide-entry-renderer'
      },
      {
        key: 'hideExplore',
        group: 'browse',
        title: 'Hide Explore',
        detail: 'Music, Movies, Gaming and more',
        // YouTube now keeps the whole sidebar in one section, so these are matched row by row. Hiding the section took Home with it.
        hide: [
          'ytd-guide-section-renderer:has(a[href="/gaming"]):not(:has(a[href="/"]))',
          'ytd-guide-entry-renderer:has(a:is([href="/gaming"], [href="/playables"], [href="/channel_memberships"], [href="/news"], [href="/sports"], [href="/podcasts"], [href="/learning"], [href^="/feed/storefront"], [href^="/feed/trending"], [href="/feed/charts"], [href="/channel/UC-9-kyTW8ZkZNDHQJ6FgpwQ"]))'
        ],
        probe: 'ytd-guide-section-renderer'
      },
      {
        key: 'hideMoreFromYouTube',
        group: 'browse',
        title: 'Hide More from YouTube',
        detail: 'Premium, Studio, Music and Kids links',
        hide: [
          'ytd-guide-section-renderer:has(a[href="/premium"]):not(:has(a[href="/"]))',
          'ytd-guide-entry-renderer:has(a:is([href="/premium"], [href="/labs"], [href^="https://studio.youtube.com"], [href^="https://music.youtube.com"], [href^="https://www.youtubekids.com"], [href^="https://tv.youtube.com"]))'
        ],
        probe: 'ytd-guide-section-renderer'
      },
      {
        key: 'hideNotifications',
        group: 'browse',
        title: 'Hide notifications',
        detail: 'The bell and its count',
        hide: ['ytd-notification-topbar-button-renderer'],
        probe: 'ytd-masthead'
      },
      {
        key: 'hideComments',
        group: 'watch',
        title: 'Hide comments',
        detail: 'Below the video and in the Comments panel',
        hide: [
          'ytd-watch-flexy ytd-comments#comments',
          'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-comments-section"]'
        ],
        probe: 'ytd-watch-flexy'
      },
      {
        key: 'hideDescription',
        group: 'watch',
        title: 'Hide the description',
        detail: 'The box with views, date and the description',
        hide: ['ytd-watch-metadata #description'],
        probe: 'ytd-watch-flexy'
      },
      {
        key: 'hideMixes',
        group: 'watch',
        title: 'Hide Mixes',
        detail: 'Endless Mix playlists in suggestions and search',
        hide: [
          'ytd-radio-renderer',
          'ytd-compact-radio-renderer',
          'ytd-rich-item-renderer:has(a[href*="start_radio=1"])',
          'yt-lockup-view-model:has(a[href*="start_radio=1"])',
          'ytd-video-renderer:has(a[href*="start_radio=1"])'
        ],
        probe: 'ytd-app'
      },
      {
        key: 'hideMerch',
        group: 'watch',
        title: 'Hide shopping and donations',
        detail: 'Merch, tickets, offers and fundraisers',
        hide: [
          'ytd-merch-shelf-renderer',
          'ytd-ticket-shelf-renderer',
          'ytd-offer-module-renderer',
          '#donation-shelf'
        ],
        probe: 'ytd-watch-flexy'
      },
      {
        key: 'hideEndScreen',
        group: 'player',
        title: 'Hide the end screen',
        detail: 'Suggested videos when a video ends and in its last seconds',
        hide: ['#movie_player .ytp-ce-element', '#movie_player .html5-endscreen', '#movie_player .ytp-modern-videowall-still'],
        probe: '#movie_player'
      },
      {
        key: 'hideInfoCards',
        group: 'player',
        title: 'Hide info cards',
        detail: 'The card teasers that slide in during a video',
        hide: ['#movie_player .ytp-cards-button', '#movie_player .ytp-cards-teaser'],
        probe: '#movie_player'
      },
      {
        key: 'disableAutoplay',
        group: 'player',
        title: 'Turn off autoplay',
        detail: 'The next video waits until you choose it'
      }
    ]
  };

  globalThis.YUGEN_EXTRAS = catalog;
})();
