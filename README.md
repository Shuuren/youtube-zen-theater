<p align="center"><img src="icons/n6/icon.svg" width="88" height="88" alt=""></p>
<h1 align="center">Yūgen for YouTube</h1>
<p align="center">Watch videos in theater mode without distractions.</p>

![A video in Yūgen mode, filling the browser window](docs/images/yugen.jpg)

You open YouTube for one video, and the page keeps pulling you toward the next one. Yūgen opens your videos in theater mode, or in **Yūgen mode**, where the video fills the browser window and everything else is out of the way.

It is YouTube's own player and YouTube's own page, with less around them.

| The usual YouTube | Theater mode | Yūgen mode |
| --- | --- | --- |
| ![YouTube's default page](docs/images/default.jpg) | ![Theater mode](docs/images/theater.jpg) | ![Yūgen mode](docs/images/yugen.jpg) |

## Install

Yūgen is on its way to the Chrome Web Store. Until then:

1. Download the `yugen` zip from the [latest release](../../releases/latest) and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Choose **Load unpacked** and select the unzipped folder.

Keep the folder where it is, because the browser loads Yūgen from there. You need Chrome 123 or later, or a browser built on it.

## What you get

- **Every video starts the way you like.** Choose Yūgen mode or theater mode, or turn that off and use the keyboard.
- **The top bar stays hidden and easy to reach.** Move to the top of the video or press `/` to search.
- **Comments, chapters, live chat and playlists open beside the video**, using YouTube's own panels.
- **Back to video** returns you to the player from deep in the comments.
- **Back to timestamp** undoes a jump to another part of the video.
- **Extras** hide more of YouTube, such as Shorts, the Home feed, end screens and autoplay. They are all off until you turn them on.

| Key | What it does |
| --- | --- |
| `T` | Turns Yūgen mode on or off |
| `Shift` `T` | Turns theater mode on or off |
| `Esc` | Goes back one step |
| `/` | Searches YouTube |

You can swap the first two in the settings. The [guide](docs/guide.md) explains every setting.

<img src="docs/images/settings.png" width="372" alt="Yūgen's settings">

## Questions

**How is this different from full screen?**
Full screen takes over your display, and on a Mac you wait for it to slide in and out. Yūgen mode stays inside the browser window, so your tabs and other apps are where you left them.

**Does it collect anything?**
No. Yūgen has no server, no account and no analytics. Your settings are saved by Chrome. See [privacy](docs/privacy.md).

**Why does it need access to youtube.com?**
To change how YouTube's pages are laid out. It runs on no other site.

**Does it block ads?**
No.

**Which browsers does it work in?**
Chrome and browsers built on it, such as Helium, Dia and Radian. It does not work in Firefox, Safari or on phones.

**Will I lose comments, likes or subscriptions?**
No. They are YouTube's own and they stay. Scroll down, or open them beside the video.

**Something looks wrong. What now?**
YouTube changes its pages often, and some changes break things. [Open an issue](../../issues/new/choose) and paste the report from **Advanced → Copy report**. It lists your settings and the page's layout, and leaves out the video and your account.

**Was this YouTube Zen Theater?**
Yes. It was rebuilt and renamed in version 1.0.

## Make it yours

Yūgen is open source so you can change it to watch the way you want. Fork it, edit it and load your own copy: it is plain JavaScript, with nothing to compile. [CONTRIBUTING.md](CONTRIBUTING.md) shows where things are.

Found a bug, or fixed one? [Open an issue](../../issues/new/choose) or a pull request. What changed in each version is in the [changelog](CHANGELOG.md).

## License

[MIT](LICENSE). Yūgen is not affiliated with YouTube or Google.
