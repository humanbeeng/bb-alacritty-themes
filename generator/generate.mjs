// Regenerates themes/ and the package.json `bb.themes` list from alacritty-theme.
// Usage: node generator/generate.mjs [path-to-alacritty-theme-checkout]
// Without a path it clones (or fast-forwards) a shallow copy into vendor/.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "smol-toml";
import { buildCodeTheme, buildCss, contrast, displayName, mixMuted, readableInk, resolvePalette, roles, themeId } from "./map.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const upstreamUrl = "https://github.com/alacritty/alacritty-theme";

function checkout() {
  if (process.argv[2]) return process.argv[2];
  const dir = join(root, "vendor", "alacritty-theme");
  if (existsSync(join(dir, ".git"))) execFileSync("git", ["-C", dir, "pull", "--ff-only", "-q"], { stdio: "inherit" });
  else execFileSync("git", ["clone", "--depth", "1", "-q", upstreamUrl, dir], { stdio: "inherit" });
  return dir;
}

const repo = checkout();
const commit = execFileSync("git", ["-C", repo, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const sourceDir = join(repo, "themes");
const outDir = join(root, "themes");

const files = new Map();
const taken = new Set();
const entries = [];
const lowText = [];
const replacedAccent = [];
const inkAdjusted = [];
const mutedUnreachable = [];
const fallbacks = [];

for (const file of readdirSync(sourceDir).filter((f) => f.endsWith(".toml")).sort()) {
  const stem = basename(file, ".toml");
  const id = themeId(stem, taken);
  taken.add(id);
  const name = displayName(stem, id);
  // A parse failure stops the run: silently dropping a theme is worse than a loud error.
  const palette = resolvePalette(parse(readFileSync(join(sourceDir, file), "utf8")));
  const source = `themes/${file}`;

  files.set(`${id}.css`, buildCss(palette, { name, source }));
  files.set(`${id}.code.json`, `${JSON.stringify(buildCodeTheme(palette, { name }), null, 2)}\n`);
  const codeFile = `./themes/${id}.code.json`;
  entries.push({
    id,
    name,
    description: `Alacritty: ${palette.mode}`,
    css: `./themes/${id}.css`,
    codeTheme: { dark: codeFile, light: codeFile },
  });

  const textRatio = contrast(palette.fg, palette.bg);
  if (textRatio < 4.5) lowText.push(`${name} (${id}): ${textRatio.toFixed(2)}:1`);
  const r = roles(palette);
  if (r.accentReplaced) {
    const blue = palette.normal[4];
    replacedAccent.push(`${name} (${id}): blue ${blue} ${contrast(blue, palette.bg).toFixed(2)}:1 -> ${r.primary} ${contrast(r.primary, palette.bg).toFixed(2)}:1`);
  }
  const ink = readableInk(palette);
  const muted = (i) => contrast(mixMuted(i, palette.bg), palette.bg);
  if (ink !== palette.fg) {
    inkAdjusted.push(`${name} (${id}): ink ${palette.fg} -> ${ink}, muted text ${muted(palette.fg).toFixed(2)}:1 -> ${muted(ink).toFixed(2)}:1`);
  }
  if (muted(ink) < 4.5) mutedUnreachable.push(`${name} (${id}): ${muted(ink).toFixed(2)}:1 even with ink ${ink}`);
  for (const warning of palette.warnings) fallbacks.push(`${name} (${id}): ${warning}`);
}

// Writing only after every theme parsed means a bad upstream file cannot leave
// the manifest pointing at missing files, which would stop the plugin loading.
// Clearing drops files for themes upstream has since removed.
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir);
for (const [file, content] of files) writeFileSync(join(outDir, file), content);

entries.sort((a, b) => a.name.localeCompare(b.name));
const pkgPath = join(root, "package.json");
const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
pkg.bb.themes = entries;
writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);

copyFileSync(join(repo, "LICENSE"), join(outDir, "LICENSE"));
writeFileSync(
  join(outDir, "NOTICE"),
  `The colours in this directory come from alacritty-theme (${upstreamUrl}),
commit ${commit}, licensed under the Apache License 2.0 (see LICENSE here).
Each theme's original authors are credited in its source TOML file.
Changes: each TOML theme was converted to a bb theme stylesheet (*.css) and a
VS Code colour theme (*.code.json) by generator/generate.mjs.
`,
);

const section = (title, lines) => console.log(`\n${title} (${lines.length})${lines.length ? `\n  ${lines.join("\n  ")}` : ""}`);
console.log(`Generated ${entries.length} themes from alacritty-theme ${commit.slice(0, 7)}.`);
section("Text contrast under 4.5:1", lowText);
section("Accent replaced (normal blue under 3:1)", replacedAccent);
section("Ink nudged so muted text reaches 4.5:1", inkAdjusted);
section("Muted text still under 4.5:1 (no ink can reach it on this canvas)", mutedUnreachable);
section("Fallbacks for missing colours", fallbacks);
