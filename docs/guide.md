# Guide

Every setting, and what Yūgen does with it. Open the settings from the Yūgen icon in the toolbar.

<img src="images/settings.png" width="372" alt="Yūgen's settings">

## Playback

The header switch is **Start automatically on every video**. Under **Start in**, choose **Yūgen mode** or **Theater mode**. Yūgen mode fills the browser viewport as the watch page opens. Theater mode uses YouTube's theater layout, with the top bar and the page below. Turning off automatic startup leaves the initial layout to YouTube. **Load videos in theater** (on by default) sets YouTube's own theater setting, the `wide` cookie its theater button writes, so videos open in theater without the page jumping. Turning it or auto-start off puts your previous setting back. If you remove the extension with it on, press YouTube's theater button once to go back to the default view.

`T` turns Yūgen mode on and off, and `Shift+T` toggles theater mode. Select `Shift+T` as the Yūgen mode key to keep YouTube's native `T` for theater. From Yūgen mode the theater key steps back to theater. The keys leave text fields and fullscreen alone. YouTube's theater button also takes you out of Yūgen mode. **Esc** steps down one level: from Yūgen mode to theater, then from theater to YouTube's default view.

## Watching in Yūgen mode

- YouTube's title and player actions stay on the video. Comments, live chat, Chapters and other panels use YouTube's own controls and content.
- New installs use **In player** for queues and playlists. Open a list with YouTube's button at the top right of the video. Closing the list keeps its items. Choose **On page** to leave the list below the video or **Hidden** to hide it in Yūgen mode.
- The video and timeline make room for the open panel. In YouTube's single-column layout the panel sits below the player. Scrolling over the video moves both up to reveal the watch page.
- Video details stay below the video, where YouTube puts them.
- **Animations** covers mode changes, side panels, the top bar and return buttons. Each of those can be turned off on its own. Mode changes glide the player between YouTube's default view, theater and Yūgen mode, and never run in full screen. Turning off **Animations**, or using the system's Reduce Motion setting, makes those motions instant.
- Press **Esc** to close an open panel. Once nothing is open, Esc leaves Yūgen mode the way you entered it: back to theater, or straight to the default view. From theater, Esc goes to the default view. Menus, dialogs, Search, text fields and full screen keep Esc first. The popup preview includes chapters and does not save changes.
- With **Hide top bar** on, **Reveal top bar** shows a Search hint when you move toward the top center of the video. Pause there to reveal YouTube's top bar, or click the hint to start typing. The bar slides into view as you scroll down the page. Press `/` to search even if you turn off **Reveal top bar**.
- Once the player scrolls out of view, **Back to video** appears below the top bar. On your first four videos it shows its label, then folds to an up arrow; after that, only the arrow appears. Hover the arrow to see the label. It can be turned off in **Refinements**. Click the arrow, press Esc or use a comment's ⋯ menu to return. Open **More actions → Back to comments** to pick up where you left off.
- **Back to timestamp** controls where you can undo a jump. **On video** shows your original time above the timeline. **Inline** puts a return arrow beside Reply, in the description, or beside the Chapters and Transcript tabs. **Both** gives you both controls for the same saved time.
- The first time you left stays available in **More actions** after the video notice fades. On compact players, use the video's ⋯ below the player. Scrubbing the timeline, finishing the video or changing videos clears the time.
- **Hide** also controls recommendations and whether live chat closes when a video starts. A chat you reopen stays open.
- **Advanced** exports and imports Yūgen settings, resets them, and copies or downloads a layout report. The report has settings and layout only.

Yūgen mode uses the existing video, preserves its aspect ratio and keeps YouTube's ambient lighting and playback gradients. YouTube handles actual fullscreen.

## Good to know

The extension requests theater through YouTube's size button. The only YouTube cookie it writes is `wide`, while **Load videos in theater** is on. The native actions can arrive after playback starts. Yūgen mode waits for YouTube to populate the buttons before showing the group. When a player has no playlist button or engagement panel, the watch page still provides its usual controls.
