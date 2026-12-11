Use any of the palettes from the alacritty-theme collection as your bb theme.

## What you get

- Every alacritty-theme palette in Settings → Appearance and `bb theme list`.
- The whole app recoloured: surfaces, text, accent, errors and success, the
  terminal's ANSI colours, code blocks and diffs.
- Accents that stay readable: when a theme's blue is too faint on its
  background, a readable colour from the same theme takes its place.
- Grey labels and timestamps that stay readable: on themes where they would be
  too faint, the text colour is strengthened just enough to fix it.

## Install

```sh
bb plugin install git:https://github.com/humanbeeng/bb-alacritty-themes.git@main
```

## How it works

The palettes are generated ahead of time from the alacritty-theme repository
and ship with the plugin as stylesheets. Nothing is fetched at runtime and the
plugin needs no account or settings. Each Alacritty theme has a single look,
so it shows the same in light and dark mode.
