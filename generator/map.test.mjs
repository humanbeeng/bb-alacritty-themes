import assert from "node:assert/strict";
import { test } from "node:test";
import { parse } from "smol-toml";
import { buildCodeTheme, buildCss, contrast, displayName, mixMuted, parseColor, readableInk, resolvePalette, roles, themeId } from "./map.mjs";

const NORMAL = `
[colors.normal]
black = "#000000"
red = "#cc0000"
green = "#00aa00"
yellow = "#aaaa00"
blue = "#3366ff"
magenta = "#aa00aa"
cyan = "#00aaaa"
white = "#cccccc"
`;

const theme = (toml) => resolvePalette(parse(toml));

test("only plain hex colours are accepted", () => {
  assert.equal(parseColor("#ABC"), "#aabbcc");
  assert.equal(parseColor("#1E1E2E"), "#1e1e2e");
  assert.equal(parseColor("0x1E1E2E"), "#1e1e2e");
  for (const bad of ["0xabc", "CellForeground", "red", "#12345", "#1e1e2e; } body { display: none", "url(x)", 0xffffff, null]) {
    assert.equal(parseColor(bad), null, String(bad));
  }
});

test("a hostile TOML value cannot break out of a CSS declaration", () => {
  const palette = theme(`
[colors.primary]
background = "#000000; } body { display: none } :root { --x: 1"
foreground = "#ffffff"
${NORMAL}
[colors.bright]
blue = "#fff;}*{color:red"
`);
  assert.equal(palette.bg, "#000000");
  const css = buildCss(palette, { name: "Hostile", source: "themes/hostile.toml" });
  assert.doesNotMatch(css, /body|display|color:red/);
  const declarations = css.split("\n").filter((line) => line.startsWith("  "));
  for (const line of declarations) {
    assert.match(line, /^ {2}(color-scheme: dark|--[a-z0-9-]+: (#[0-9a-f]{6}|color-mix\(in oklch, var\(--ink\) \d+%, var\(--canvas\)\)|var\(--timeline-accent\)));$/, line);
  }
});

test("missing bright colours reuse the normal ones", () => {
  const palette = theme(`[colors.primary]\nbackground = "#000000"\nforeground = "#ffffff"\n${NORMAL}`);
  assert.deepEqual(palette.bright, palette.normal);
  assert.deepEqual(palette.warnings, ["no bright colours; reusing normal"]);
});

test("a colour missing from normal comes from bright, else the xterm default", () => {
  const palette = theme(`
[colors.primary]
background = "#000000"
foreground = "#ffffff"
[colors.normal]
red = "#cc0000"
[colors.bright]
blue = "#5555ff"
`);
  assert.equal(palette.normal[4], "#5555ff");
  assert.equal(palette.normal[2], "#00cd00");
  assert.ok(palette.warnings.includes("normal.green missing; using xterm default"));
});

test("an unreadable blue accent falls back to a readable bright blue or cyan", () => {
  const palette = theme(`
[colors.primary]
background = "#000000"
foreground = "#ffffff"
${NORMAL.replace('blue = "#3366ff"', 'blue = "#0000aa"')}
[colors.bright]
blue = "#5555ff"
`);
  const r = roles(palette);
  assert.equal(r.primary, "#5555ff");
  assert.ok(r.accentReplaced);
  assert.ok(contrast(r.primary, palette.bg) >= 3);
});

test("when no accent candidate is readable, blue is deepened until it is", () => {
  const palette = theme(`
[colors.primary]
background = "#ffffff"
foreground = "#222222"
[colors.normal]
blue = "#aaccff"
cyan = "#bbffff"
magenta = "#ffccff"
`);
  const r = roles(palette);
  assert.ok(contrast(r.primary, palette.bg) >= 3, r.primary);
  assert.notEqual(r.primary, "#000000");
  assert.ok(contrast(r.primaryForeground, r.primary) >= 4.5);
  assert.ok(contrast(r.destructiveText, palette.bg) >= 4.5);
  assert.ok(contrast(r.warningText, palette.bg) >= 4.5);
  assert.ok(contrast(r.destructive, palette.bg) >= 4.5);
  assert.ok(contrast(r.warning, palette.bg) >= 3);
});

test("ink is nudged until muted text reads at 4.5:1, and readable themes keep their foreground", () => {
  // Nord Light's own colours: muted text derived from this ink is 1.77:1.
  const faint = theme(`[colors.primary]\nbackground = "#eceff4"\nforeground = "#81a1c1"`);
  const ink = readableInk(faint);
  assert.ok(contrast(mixMuted(ink, faint.bg), faint.bg) >= 4.5, ink);
  assert.ok(contrast(ink, "#000000") < contrast(faint.fg, "#000000"), "darkened, away from the light canvas");
  assert.match(buildCss(faint, { name: "Faint", source: "x" }), new RegExp(`--ink: ${ink};`));

  const fine = theme(`[colors.primary]\nbackground = "#1e1e2e"\nforeground = "#cdd6f4"`);
  assert.equal(readableInk(fine), "#cdd6f4");
});

test("contrast follows WCAG", () => {
  assert.equal(contrast("#000000", "#ffffff"), 21);
  assert.equal(contrast("#777777", "#777777"), 1);
});

test("mode follows which anchor is lighter", () => {
  assert.equal(theme(`[colors.primary]\nbackground = "#fdf6e3"\nforeground = "#586e75"`).mode, "light");
  assert.equal(theme(`[colors.primary]\nbackground = "#1e1e2e"\nforeground = "#cdd6f4"`).mode, "dark");
});

test("ids are safe, unique and never shadow a built-in palette", () => {
  assert.equal(themeId("nord"), "nord-alacritty");
  assert.equal(themeId("Cobalt2"), "cobalt2");
  assert.equal(themeId("../we ird!name"), "we-ird-name");
  assert.equal(themeId("ayu_dark", new Set(["ayu_dark"])), "ayu_dark-2");
});

test("display names are readable title case", () => {
  assert.equal(displayName("catppuccin_mocha"), "Catppuccin Mocha");
  assert.equal(displayName("12-bit_rainbow"), "12-bit Rainbow");
  assert.equal(displayName("flexoki-light"), "Flexoki Light");
  assert.equal(displayName("Cobalt2"), "Cobalt2");
  assert.equal(displayName("github_dark_dimmed"), "GitHub Dark Dimmed");
  assert.equal(displayName("_", "theme"), "theme");
});

test("the code theme carries the palette and the cursor and selection when defined", () => {
  const palette = theme(`
[colors.primary]
background = "#1e1e2e"
foreground = "#cdd6f4"
[colors.cursor]
cursor = "#f5e0dc"
text = "CellBackground"
[colors.selection]
background = "#585b70"
${NORMAL}
`);
  const code = buildCodeTheme(palette, { name: "Test" });
  assert.equal(code.type, "dark");
  assert.equal(code.colors["editor.background"], "#1e1e2e");
  assert.equal(code.colors["terminal.ansiBrightBlue"], "#3366ff");
  assert.equal(code.colors["editorCursor.foreground"], "#f5e0dc");
  assert.equal(code.colors["editor.selectionBackground"], "#585b70");
});
