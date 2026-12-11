# bb-plugin-alacritty-themes

Adds every theme from [alacritty-theme](https://github.com/alacritty/alacritty-theme)
to bb as a selectable palette (Settings → Appearance, or `bb theme list` /
`bb theme set plugin:alacritty-themes:<id>`). Each palette colours the app,
the terminal's ANSI colours, code blocks and diffs.

## Install

```sh
bb plugin install git:https://github.com/humanbeeng/bb-alacritty-themes.git@main
bb theme set plugin:alacritty-themes:catppuccin_mocha
```

## Regenerate

```sh
npm run generate                  # shallow-clones upstream into vendor/ (or pulls it), then rewrites themes/ and bb.themes
node generator/generate.mjs <dir> # use an existing alacritty-theme checkout instead
bb plugin reload alacritty-themes
```

The generator prints themes whose text contrast is under 4.5:1, themes whose
ink it strengthened, themes whose blue was too faint for an accent and what
replaced it, and any colours a theme left out. `themes/` and the `bb.themes` list in package.json are generated:
change `generator/map.mjs`, not the output.

## Mapping

- `--canvas` / `--ink`: the theme's primary background / foreground. Text
  tiers mix ink into canvas, so they follow the anchors.
- Where that mix would leave `--muted-foreground` (labels, timestamps) under
  4.5:1, `--ink` moves toward black or white just far enough to reach it, so
  on those themes body text is a little stronger than the original
  foreground. The generator lists each one, and any theme whose canvas no
  ink can reach 4.5:1 on.
- `--primary`: normal blue; if it is under 3:1 on the background, the first of
  bright blue, cyan, bright cyan that reaches 3:1; failing all, blue mixed
  toward black or white until it does.
- `--timeline-accent` / `--file-accent`: the same pick at 4.5:1.
- Red, yellow, green and magenta feed the destructive, warning, success and
  merged tokens the same way (4.5:1 for red, which bb draws as error text;
  3:1 for the rest, plus 4.5:1 for `--warning-text`).
- `color-scheme` follows the theme, so native controls match it.
- `--ansi-0..15`: normal then bright colours.
- Both bb modes get the same colours: an Alacritty theme has one mode.
- Code blocks and diffs use a generated VS Code theme (`themes/<id>.code.json`)
  built from the ANSI colours, plus the theme's cursor and selection colours.
  bb has no app token for cursor or selection, so those reach code views only.

Only `#rgb`, `#rrggbb` and `0xrrggbb` values are read; anything else in a
theme file is ignored, so a theme cannot inject CSS.

## Palette list scrolling (temporary)

bb 0.51 doesn't limit the height of the Palette menu, so with 180+ themes the
list runs off the window and can't be scrolled. `app.css` limits that one
menu to the window while it is open, and `app.ts` only exists to keep that
stylesheet loaded. Delete both, and `bb.app` in package.json, once bb fixes it.

## Tests

```sh
npm test
```

## Licence

The plugin's code is MIT (see `LICENSE`). The theme colours come from
alacritty-theme under the Apache License 2.0; see `themes/LICENSE` and
`themes/NOTICE`.
