/** WCAG contrast for every text/background pair in the three palettes, read straight from index.css. */
import fs from "node:fs";
const css = fs.readFileSync(new URL("../../client/src/index.css", import.meta.url), "utf8");
const block = (sel) => {
  const i = css.indexOf(`\n  ${sel} {`);
  if (i < 0) throw new Error(sel);
  return Object.fromEntries([...css.slice(i, css.indexOf("\n  }", i)).matchAll(/--([\w-]+): (\d+) (\d+) (\d+);/g)].map((m) => [m[1], m.slice(2).map(Number)]));
};
const light = block(":root"), dark = { ...light, ...block(':root[data-theme="dark"]') };
export const PALETTES = {
  red: { light, dark },
  optic: { light: { ...light, ...block(':root[data-palette="optic"]') }, dark: { ...dark, ...block(':root[data-palette="optic"]'), ...block(':root[data-palette="optic"][data-theme="dark"]') } },
  clay: { light: { ...light, ...block(':root[data-palette="clay"]') }, dark: { ...dark, ...block(':root[data-palette="clay"]'), ...block(':root[data-palette="clay"][data-theme="dark"]') } },
};
const lum = (c) => c.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
export const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** [text, background, what it is, minimum]. 3 is the AA minimum for large text (24px+, or 19px+ bold) and graphics. */
export const PAIRS = [
  ["ink", "bg", "Main text on the page", 4.5], ["ink", "surface", "Main text on a card", 4.5], ["ink", "surface-2", "Text on a gray control", 4.5],
  ["muted", "bg", "Supporting text on the page", 4.5], ["muted", "surface", "Supporting text on a card", 4.5], ["muted", "surface-2", "Supporting text on gray", 4.5],
  ["faint", "surface", "Captions on a card", 4.5], ["faint", "surface-2", "Captions on gray", 4.5], ["faint", "bg", "Captions on the page", 4.5],
  ["bg", "ink", "Text on a black (selected) button", 4.5], ["brand-ink", "brand", "Words on the main button", 4.5],
  ["brand-text", "surface", "Accent words on a card", 4.5], ["brand-text", "bg", "Accent words on the page", 4.5], ["brand-text", "brand-soft", "Accent words on a tint", 4.5],
  ["danger", "surface", "Error words on a card", 4.5], ["danger", "bg", "Error words on the page", 4.5], ["danger", "surface-2", "Error words on gray", 4.5],
  ["grass", "surface", "Good news words", 4.5], ["grass", "surface-2", "Good news words on gray", 4.5], ["clay", "surface", "Careful words", 4.5], ["clay", "surface-2", "Careful words on gray", 4.5],
  ["mark", "surface", "The big number (large text)", 3], ["panel-ink", "panel", "Text on a dark panel", 4.5], ["panel-muted", "panel", "Quiet text on a dark panel", 4.5],
  ["board-muted", "board", "Command center bar", 4.5],
];
export const table = () => Object.entries(PALETTES).flatMap(([p, modes]) => Object.entries(modes).flatMap(([mode, t]) => PAIRS.map(([a, b, what, min]) => ({ palette: p, mode, a, b, what, min, ratio: Math.floor(ratio(t[a], t[b]) * 100) / 100 }))));
if (import.meta.url === `file://${encodeURI(process.argv[1])}`) {
  const rows = table();
  const bad = rows.filter((r) => r.ratio < r.min);
  for (const r of bad) console.log(`FAIL ${r.palette} ${r.mode}: ${r.a} on ${r.b} = ${r.ratio} (needs ${r.min})`);
  console.log(`${rows.length} pairs, ${bad.length} below AA. Lowest passing text pair: ${Math.min(...rows.filter((r) => r.min === 4.5 && r.ratio >= 4.5).map((r) => r.ratio))}`);
  for (const p of Object.keys(PALETTES)) console.log(p, ["light", "dark"].map((m) => `${m} button ${ratio(PALETTES[p][m]["brand-ink"], PALETTES[p][m].brand).toFixed(2)}, button shape against card ${ratio(PALETTES[p][m].brand, PALETTES[p][m].surface).toFixed(2)}`).join(" | "));
  process.exitCode = bad.length ? 1 : 0;
}
