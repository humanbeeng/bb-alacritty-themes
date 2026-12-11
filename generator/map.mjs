// Pure mapping from a parsed alacritty-theme TOML document to bb theme files.

const ANSI_NAMES = ["black", "red", "green", "yellow", "blue", "magenta", "cyan", "white"];

// Used only when a theme omits a colour, so every token still gets a value.
const XTERM_NORMAL = ["#000000", "#cd0000", "#00cd00", "#cdcd00", "#0000ee", "#cd00cd", "#00cdcd", "#e5e5e5"];

const BUILT_IN_IDS = new Set(["default", "nord", "dracula", "solarized", "gruvbox", "catppuccin"]);

// Every colour lands inside a CSS declaration or JSON, so anything that is not
// a plain hex colour (Alacritty's CellForeground keywords, or a hostile value
// such as "red; } body { ...") is rejected rather than escaped.
export function parseColor(value) {
  if (typeof value !== "string") return null;
  const match = /^(?:#([0-9a-f]{3}|[0-9a-f]{6})|0x([0-9a-f]{6}))$/i.exec(value.trim());
  if (!match) return null;
  let hex = (match[1] ?? match[2]).toLowerCase();
  if (hex.length === 3) hex = [...hex].map((c) => c + c).join("");
  return `#${hex}`;
}

function luminance(hex) {
  const channel = (i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

function toOklch(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const C = Math.hypot(A, B);
  // Chromium treats a hue under chroma 0.02 as missing (measured; the spec leaves the cutoff to
  // engines), so the mix takes the other colour's hue. A smaller cutoff misjudges near-grey themes.
  return { L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, C, h: C < 0.02 ? null : Math.atan2(B, A) };
}

function fromOklch({ L, C, h }) {
  const [A, B] = [C * Math.cos(h ?? 0), C * Math.sin(h ?? 0)];
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return `#${rgb.map((c) => Math.round(Math.min(1, Math.max(0, toGamma(c))) * 255).toString(16).padStart(2, "0")).join("")}`;
}

/** What the browser renders for `color-mix(in oklch, a <weight>, b)`. */
function mixOklch(a, b, weight) {
  const [x, y] = [toOklch(a), toOklch(b)];
  const hx = x.h ?? y.h;
  const hy = y.h ?? x.h;
  let h = null;
  if (hx !== null) {
    let delta = hy - hx;
    if (delta > Math.PI) delta -= 2 * Math.PI;
    if (delta < -Math.PI) delta += 2 * Math.PI;
    h = hx + delta * (1 - weight);
  }
  return fromOklch({ L: x.L * weight + y.L * (1 - weight), C: x.C * weight + y.C * (1 - weight), h });
}

/** First candidate that reaches `min` contrast on `bg`, else the most readable one. */
function pickReadable(candidates, bg, min) {
  const found = candidates.find((c) => contrast(c, bg) >= min);
  if (found) return found;
  return candidates.reduce((best, c) => (contrast(c, bg) > contrast(best, bg) ? c : best));
}

/** Mix `hex` toward `target` in steps until `ok(mixed)`, keeping its hue. */
function deepen(hex, target, ok, step = 0.05) {
  const channels = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [from, to] = [channels(hex), channels(target)];
  for (let t = step; t < 1; t += step) {
    const mixed = `#${from.map((c, i) => Math.round(c + (to[i] - c) * t).toString(16).padStart(2, "0")).join("")}`;
    if (ok(mixed)) return mixed;
  }
  return target;
}

const awayFrom = (bg) => (contrast("#000000", bg) > contrast("#ffffff", bg) ? "#000000" : "#ffffff");

export function themeId(stem, taken = new Set()) {
  let id = stem.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^[^a-z0-9]+/, "").slice(0, 54) || "theme";
  if (BUILT_IN_IDS.has(id)) id = `${id}-alacritty`;
  let unique = id;
  for (let n = 2; taken.has(unique); n++) unique = `${id}-${n}`;
  return unique;
}

const NAME_WORDS = { github: "GitHub", vscode: "VS Code", ii: "II", msx: "MSX" };

// "catppuccin_mocha" -> "Catppuccin Mocha", "12-bit_rainbow" -> "12-bit Rainbow",
// "flexoki-light" -> "Flexoki Light": a hyphen after a number is part of the word.
export function displayName(stem, fallback = stem) {
  const name = stem
    .split("_")
    .flatMap((part) =>
      part.split("-").reduce((words, piece) => {
        const last = words.at(-1);
        if (last !== undefined && /^\d+$/.test(last)) words[words.length - 1] = `${last}-${piece}`;
        else words.push(piece);
        return words;
      }, []),
    )
    .filter(Boolean)
    .map((word) => NAME_WORDS[word.toLowerCase()] ?? word[0].toUpperCase() + word.slice(1))
    .join(" ");
  // bb rejects the whole manifest over one empty name, e.g. from "_.toml".
  return name || fallback;
}

/** Normalise the TOML document into a complete palette, noting every fallback taken. */
export function resolvePalette(doc) {
  const colors = doc?.colors ?? {};
  const warnings = [];
  const section = (name) => (colors[name] && typeof colors[name] === "object" ? colors[name] : {});
  const primary = section("primary");
  const normalRaw = section("normal");
  const brightRaw = section("bright");

  const normal = ANSI_NAMES.map((name, i) => {
    const value = parseColor(normalRaw[name]) ?? parseColor(brightRaw[name]);
    if (!value) warnings.push(`normal.${name} missing; using xterm default`);
    return value ?? XTERM_NORMAL[i];
  });
  if (Object.keys(brightRaw).length === 0) warnings.push("no bright colours; reusing normal");
  const bright = ANSI_NAMES.map((name, i) => parseColor(brightRaw[name]) ?? normal[i]);

  let bg = parseColor(primary.background);
  if (!bg) {
    warnings.push("primary.background missing; using black");
    bg = "#000000";
  }
  let fg = parseColor(primary.foreground);
  if (!fg) {
    warnings.push("primary.foreground missing; using the most readable ANSI white or black");
    fg = pickReadable([normal[7], bright[7], normal[0], "#ffffff", "#000000"], bg, 4.5);
  }

  return {
    bg,
    fg,
    normal,
    bright,
    cursor: parseColor(section("cursor").cursor),
    selection: parseColor(section("selection").background),
    mode: luminance(bg) > luminance(fg) ? "light" : "dark",
    warnings,
  };
}

const color = (palette, name) => palette.normal[ANSI_NAMES.indexOf(name)];
const brightColor = (palette, name) => palette.bright[ANSI_NAMES.indexOf(name)];
const both = (palette, name) => [color(palette, name), brightColor(palette, name)];

/** Text or icons drawn on `fill`: the theme's own bg or fg when readable, else black or white. */
function onColor(fill, palette) {
  return pickReadable([palette.bg, palette.fg, "#000000", "#ffffff"], fill, 4.5);
}

// Accents are UI fills, focus rings and icons, so they need WCAG's 3:1
// non-text contrast; tokens drawn as body-size text need 4.5:1.
const ACCENT_MIN = 3;
const TEXT_MIN = 4.5;

/**
 * The first candidate readable on the canvas; when none is, the first one mixed
 * toward black or white until it is, so the token keeps the theme's hue.
 */
function readable(candidates, palette, min) {
  const { bg } = palette;
  const picked = pickReadable(candidates, bg, min);
  if (contrast(picked, bg) >= min) return picked;
  return deepen(candidates[0], awayFrom(bg), (c) => contrast(c, bg) >= min);
}

const MUTED_INK_PERCENT = 70;

/** The colour bb renders for `--muted-foreground` given this ink and canvas. */
export const mixMuted = (ink, bg) => mixOklch(ink, bg, MUTED_INK_PERCENT / 100);

// Chromium's mix can land 1 step per channel off this model (seen live on
// GitHub Dark Default: 4.499:1 against a predicted 4.513:1), so the check
// assumes the error falls toward the canvas.
function roundedTowardCanvas(hex, bg) {
  const step = (i) => {
    const [c, b] = [parseInt(hex.slice(i, i + 2), 16), parseInt(bg.slice(i, i + 2), 16)];
    return (c + Math.sign(b - c)).toString(16).padStart(2, "0");
  };
  return `#${[1, 3, 5].map(step).join("")}`;
}

/**
 * `--ink`, nudged toward black or white just enough that `--muted-foreground`
 * (ink mixed into canvas: labels, timestamps) reads at 4.5:1. The other text
 * tiers mix in less of the same ink, so they rise with it. Themes already at
 * 4.5:1 keep their exact foreground.
 */
export function readableInk(palette) {
  const { fg, bg } = palette;
  const ok = (ink) => contrast(roundedTowardCanvas(mixMuted(ink, bg), bg), bg) >= TEXT_MIN;
  return ok(fg) ? fg : deepen(fg, awayFrom(bg), ok, 0.01);
}

const tone = (palette, name, min) => readable(both(palette, name), palette, min);

export function roles(palette) {
  const primary = readable([...both(palette, "blue"), ...both(palette, "cyan")], palette, ACCENT_MIN);
  // bb draws --destructive and --warning as text and icons too, not only as fills.
  const red = tone(palette, "red", TEXT_MIN);
  return {
    primary,
    primaryForeground: onColor(primary, palette),
    accentReplaced: primary !== color(palette, "blue"),
    destructive: red,
    destructiveForeground: onColor(red, palette),
    destructiveText: tone(palette, "red", TEXT_MIN),
    diffRemoved: tone(palette, "red", ACCENT_MIN),
    warning: tone(palette, "yellow", ACCENT_MIN),
    warningText: tone(palette, "yellow", TEXT_MIN),
    attention: tone(palette, "yellow", ACCENT_MIN),
    success: tone(palette, "green", ACCENT_MIN),
    prMerged: tone(palette, "magenta", ACCENT_MIN),
    fileAccent: readable([...both(palette, "blue"), ...both(palette, "cyan")], palette, TEXT_MIN),
  };
}

export function buildCss(palette, { name, source }) {
  const r = roles(palette);
  const ansi = [...palette.normal, ...palette.bright];
  const decls = [
    ["--canvas", palette.bg],
    ["--ink", readableInk(palette)],
    ["--primary", r.primary],
    ["--primary-foreground", r.primaryForeground],
    ["--muted-foreground", `color-mix(in oklch, var(--ink) ${MUTED_INK_PERCENT}%, var(--canvas))`],
    ["--subtle-foreground", "color-mix(in oklch, var(--ink) 58%, var(--canvas))"],
    ["--readback-foreground", "color-mix(in oklch, var(--ink) 64%, var(--canvas))"],
    ["--destructive", r.destructive],
    ["--destructive-foreground", r.destructiveForeground],
    ["--destructive-text", r.destructiveText],
    ["--warning", r.warning],
    ["--warning-text", r.warningText],
    ["--attention", r.attention],
    ["--success", r.success],
    ["--diff-added", r.success],
    ["--diff-removed", r.diffRemoved],
    ["--pr-merged", r.prMerged],
    ["--timeline-accent", r.fileAccent],
    ["--file-accent", "var(--timeline-accent)"],
    ...ansi.map((c, i) => [`--ansi-${i}`, c]),
    ...ansi.map((c, i) => [`--ansi-bg-fg-${i}`, onColor(c, palette)]),
  ];
  // Keeps native controls and scrollbars in the theme's own mode whichever mode bb is in.
  const body = [["color-scheme", palette.mode], ...decls].map(([k, v]) => `  ${k}: ${v};`).join("\n");
  // An Alacritty theme has one mode, so both bb modes get the same colours.
  return `/* ${name}: generated from alacritty-theme ${source} (Apache-2.0). Edit the generator, not this file. */
:root,
.light {
${body}
}
.dark {
${body}
}
`;
}

export function buildCodeTheme(palette, { name }) {
  const { bg, fg } = palette;
  const syntax = (name) => tone(palette, name, ACCENT_MIN);
  const comment = pickReadable([brightColor(palette, "black"), color(palette, "white"), fg], bg, 2.5);
  const ansiKeys = ["Black", "Red", "Green", "Yellow", "Blue", "Magenta", "Cyan", "White"];
  const colors = {
    "editor.background": bg,
    "editor.foreground": fg,
    "editorLineNumber.foreground": comment,
    "gitDecoration.addedResourceForeground": syntax("green"),
    "gitDecoration.deletedResourceForeground": syntax("red"),
    "gitDecoration.modifiedResourceForeground": syntax("blue"),
  };
  ansiKeys.forEach((k, i) => {
    colors[`terminal.ansi${k}`] = palette.normal[i];
    colors[`terminal.ansiBright${k}`] = palette.bright[i];
  });
  if (palette.cursor) colors["editorCursor.foreground"] = palette.cursor;
  if (palette.selection) colors["editor.selectionBackground"] = palette.selection;

  const rule = (scope, foreground, fontStyle) => ({ scope, settings: fontStyle ? { foreground, fontStyle } : { foreground } });
  return {
    name: `Alacritty ${name}`,
    type: palette.mode,
    colors,
    tokenColors: [
      { settings: { foreground: fg, background: bg } },
      rule(["comment", "punctuation.definition.comment"], comment, "italic"),
      rule(["string", "string.quoted", "string.template", "markup.inserted"], syntax("green")),
      rule(["constant.numeric", "constant.language", "constant.character", "constant.other", "entity.other.attribute-name"], syntax("yellow")),
      rule(["keyword", "keyword.control", "storage", "storage.type", "storage.modifier"], syntax("magenta")),
      rule(["entity.name.function", "support.function", "meta.function-call", "markup.changed"], syntax("blue")),
      rule(["entity.name.type", "entity.name.class", "support.type", "support.class", "entity.other.inherited-class", "markup.underline.link"], syntax("cyan")),
      rule(["entity.name.tag", "variable.language", "markup.deleted", "invalid"], syntax("red")),
      rule(["markup.heading"], syntax("blue"), "bold"),
      rule(["markup.bold"], fg, "bold"),
      rule(["markup.italic"], fg, "italic"),
    ],
  };
}
