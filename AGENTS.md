# Agent instructions

- The handoff gate is `bun run check`.
- Treat the first lint result as the baseline. Fix only findings introduced by the task or needed to restore green; keep semantic edits separate from readable-spacing autofixes.
- `tsc --noEmit` checkJs covers the direct-loaded `src/` and `popup/` runtime. Fake-DOM regression and DevTools/Helium diagnostic scripts stay outside that typecheck and must pass their focused execution or syntax gates.
- Preserve direct-loadable MV3 JavaScript, stored keys, and native YouTube controls. Do not add runtime frameworks, permissions, telemetry, or generated bundles.
- Zen root classes are toggled in `src/content.js` `applyZen` and matched by `html.ytzt-*` rules in `src/zen.css`. `ytzt-native-playlist` means a playlist panel is present in native drawer mode.
- User-facing words follow the `renshu-copywriting` skill where it is installed.
- This repository is public and holds the extension only. On the maker's machine two repositories share this folder: this one, and the private website in `taste/`, which has its own git. The working notes are in there too (`plans/` is a link to `taste/plans/`). Commit website and notes changes from inside `taste/`, extension changes from here. The site uses paid components, so never add any of it, or `archive/`, to this repository.
- On the maker's machine, read and update `plans/WORKFLOW.md` for delegated work or handoffs. Elsewhere the repository is the source of truth.
