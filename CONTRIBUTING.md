# Contributing

Bug reports, YouTube breakages and small fixes are welcome. For anything bigger, open an issue first, so nobody builds something that won't fit.

## Report a problem

Use the [bug form](https://github.com/Shuuren/youtube-zen-theater/issues/new/choose). The most useful thing you can add is the text from **Advanced → Copy report**.

## Run it

Yūgen is plain JavaScript with nothing to compile. Load this folder as an unpacked extension, and reload it after a change.

The checks need [Bun](https://bun.sh) and Node 22 or later.

```sh
bun install
bun run check   # lint, types and tests
bun run build   # copies what the browser needs to install/
bun run pack    # makes the store zip in dist/
```

## Where things are

| Folder | What is in it |
| --- | --- |
| `src/` | What runs on YouTube. `content.js` turns the modes on and off, `zen.css` lays the page out, and each other file does one thing. |
| `popup/` | The settings. |
| `icons/n6/` | The icon. |
| `scripts/` | Tests, against a small stand-in for the page, and packaging. |
| `types/` | Types for the checks. The browser never loads them. |
| `tools/` | Lint rules, copied from [anti-slop](https://github.com/dmmulroy/anti-slop). |

## What a change needs

- `bun run check` passes.
- YouTube's own controls keep working. Yūgen moves and hides them, and never replaces them.
- Saved settings keep their names, so nobody loses theirs. In the code, Yūgen mode is still called `zen`.
- No new permissions, no tracking and nothing loaded from another server.
- You tried it on a real video: signed in, in a wide and a narrow window, with a playlist open.

Say in the pull request what changed for the person watching, and add a picture if it can be seen.
