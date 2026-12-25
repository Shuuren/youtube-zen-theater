---
name: Prism Twilight
status: approved for now, 2026-12-16. Expect tweaks once it is applied.
modes:
  light:
    surface-page: "#f6ede3"
    surface-raised: "#fefcf8"
    surface-sunken: "#ece4e6"
    content-primary: "#181939"
    content-secondary: "#514b68"
    content-tertiary: "#625e7c"
    border-default: "#e6dee6"
    border-strong: "#cfcaed"
    accent: "#232454"
    on-accent: "#fefcf8"
    danger: "#c41d3a"
  dark:
    surface-page: "#06091b"
    surface-raised: "#1b1b39"
    surface-sunken: "#0c0d22"
    content-primary: "#fefcf8"
    content-secondary: "#e5dff3"
    content-tertiary: "#a9a3c4"
    border-default: "#232454"
    border-strong: "#5e5997"
    accent: "#f6ede3"
    on-accent: "#181939"
    danger: "#ff8597"
light-band:
  light: ["#7c86d4", "#ada3e1", "#d1b8d6", "#e6b2c6", "#ffddc5", "#efbfbe", "#a6b0f0", "#b1a9be"]
  dark: ["#7c86d4", "#b1a9be", "#dccdd1", "#f4e8df", "#ffeae0", "#e6b2c6", "#7c86d4", "#5e5997"]
type:
  family: -apple-system, BlinkMacSystemFont, Inter, "Segoe UI", sans-serif
  display: { size: 40px, weight: 650, tracking: -0.035em }
  title: { size: 22px, weight: 620, tracking: -0.025em }
  body: { size: 16px, weight: 450 }
  label: { size: 14px, weight: 560 }
  caption: { size: 12px, weight: 500 }
radius: { sm: 10px, md: 16px, pill: 999px }
shadow:
  raised: "0 1px 2px #1819390d, 0 6px 20px #1819391a"
  overlay: "0 2px 6px #18193914, 0 18px 48px #18193929"
motion: { fast: 150ms, slow: 300ms, ease: "cubic-bezier(.2,.8,.2,1)" }
key:
  size: 96px # everything else scales from it
  face: ["#232454", "#303169"]
  sides: { top: "#3a3b78", left: "#1c1d47", right: "#141533", front: "#101128", edge: "#55539a" }
  rim: "#a6b0f0"
  letter: "#f6ede3"
  press: { travel: 5px, scale: 0.91, brightness: 0.87, down: "210ms cubic-bezier(.22,1,.36,1)", hold: 125ms, up: "540ms cubic-bezier(.2,1.08,.34,1)" }
---

# Prism Twilight

The look comes from the light in the N6 icon at twilight.

## Colors

The light band is the only decorative color. It sits behind one main object per view. Everything else uses the roles below. Dark mode maps the same roles to other values.

- **surface-page**: The page background.
- **surface-raised**: Cards and settings groups.
- **surface-sunken**: Wells, switch tracks and the segmented control background.
- **content-primary**: Titles and labels. Contrast is 14.7:1 in light mode and 19.3:1 in dark mode.
- **content-secondary**: Body text.
- **content-tertiary**: Hints and metadata. Contrast is 5.3:1 in light mode and 8.2:1 in dark mode.
- **border-default**: Dividers.
- **border-strong**: Outlines and the off switch track. The off track alone is under 3:1, so an off switch also gets a 1.5 px inset ring in `content-tertiary`.
- **accent**: An on switch and the main button. Text on it uses `on-accent`.
- **Focus ring**: `accent` in light mode and `#7c86d4` from the light band in dark mode.
- **danger**: Errors and reset.

YouTube red appears only in the N6 icon and the video progress bar.

## Type, shape, motion

There are five sizes: display, title, body, label and caption. The radii are 10, 16 and pill. There are two shadows: raised for cards and overlay for popovers. Transitions last 150 ms or 300 ms with ease-out, and they stop when the user has turned on reduced motion.

## Key

A shortcut shown as a picture is a sculpted keycap: a face in `accent`, four sloped sides lit from the top left, a rim from the light band and a cream letter. It looks the same in light and dark mode. A word such as Esc or Shift gets a cap one and a half times as wide.

A press moves the whole cap. It goes down fast and a little too far, rests for at least 125 ms, then springs back past the top and settles. The shadow pulls in under it. What the key does starts 60 ms into the press, before it reaches the bottom.

Use it in demos, the README and the guide, at 48 px or larger. Inside the popup and in running text a key stays a small outlined label.

## Not yet done

Use lines, Avoid lines, component metadata, lint rules and the validator come in later parts of design-system-setup, after the system is applied to the popup. The popup still uses its own raw colors.
