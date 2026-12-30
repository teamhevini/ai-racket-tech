/**
 * 10IS is written in American English. This is the list of British spellings and phrases to turn into American ones.
 * Used by tests/american-english.test.ts (so they can't come back) and by build-racket-evidence.ts.
 * To fix text in the code: npx tsx script/us-english.ts --fix
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import ts from "typescript";

const PAIRS: Array<[RegExp, string]> = [
  [/\blabour\b/g, "labor"],
  [/\b(col|fav|behavi|neighb|hon|flav)our(?=(s|ed|ing|ite|ites|able|hood|ful)?\b)/g, "$1or"],
  [/\bcentre(s|d)?\b/g, "center$1"],
  [/\bmanoeuvrab/g, "maneuverab"],
  [/\bmanoeuvre(s|d)?\b/g, "maneuver$1"],
  [/\bcatalogue(s)?\b/g, "catalog$1"],
  [/\bprogramme(s)?\b/g, "program$1"],
  [/\bplough/g, "plow"],
  [/\b(defen|offen|licen)ce\b/g, "$1se"],
  [/\b(dial|label|model|travel|cancel)led\b/g, "$1ed"],
  [/\b(dial|label|model|travel|cancel)ling\b/g, "$1ing"],
  [/\b(custom|summar|recogn|organ|personal|modern|optim|prior|real|minim|maxim|special|stabil|util|apolog|emphas)is(e|es|ed|ing|ation)\b/g, "$1iz$2"],
  [/\b(kilo)?metre(s)?\b/g, "$1meter$2"],
  [/\benquir(y|ies)\b/g, "inquir$1"],
  [/\bgrey\b/g, "gray"],
  [/\bwhilst\b/g, "while"],
  [/\bstraight away\b/g, "right away"],
  [/\b(T|t)owards\b/g, "$1oward"],
  [/\bunticked\b/g, "unchecked"],
  [/\bpick-up\b/g, "pickup"],
  [/\bpostcode(s)?\b/g, "postal code$1"],
];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** Words in {braces} are filled in by the code, so they are left alone. */
export const toAmerican = (s: string) => s.split(/(\{+\w+\}+)/).map((p, i) => (i % 2 ? p : convert(p))).join("");

function convert(s: string): string {
  for (const [re, to] of PAIRS) {
    s = s.replace(re, to);
    // The same word at the start of a sentence.
    s = s.replace(new RegExp(re.source, "gi"), (m, ...g) => (/^[A-Z]/.test(m) ? cap(m.toLowerCase().replace(new RegExp(re.source), to)) : m));
  }
  return s;
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// Emails are left out on purpose: their wording is changed on its own, not with the site.
const SKIP = /\/i18n\/locales\/|\/server\/email\/|\/shared\/schema\.ts$|\.test\.ts$/;
const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
export const EN_LOCALES = walk(path.join(ROOT, "client/src/i18n/locales/en"));
export const SOURCES = ["client/src", "server", "shared"].flatMap((d) => walk(path.join(ROOT, d))).filter((f) => /\.tsx?$/.test(f) && !SKIP.test(f));

/** Where the words people read are in a source file. Code names, database values and SQL are not words. */
function readable(file: string, src: string): Array<[number, number]> {
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true);
  const spans: Array<[number, number]> = [];
  const visit = (n: ts.Node) => {
    if (ts.isImportDeclaration(n) || ts.isLiteralTypeNode(n)) return;
    if (ts.isTaggedTemplateExpression(n) && n.tag.getText(sf).startsWith("sql")) return;
    if (ts.isPropertyAssignment(n)) return visit(n.initializer);
    const isText = ts.isStringLiteralLike(n) || ts.isJsxText(n) || n.kind === ts.SyntaxKind.TemplateHead || n.kind === ts.SyntaxKind.TemplateMiddle || n.kind === ts.SyntaxKind.TemplateTail;
    if (isText) {
      const raw = src.slice(n.getStart(sf), n.getEnd());
      const body = raw.replace(/^["'`}]|["'`]$|\$\{$/g, "");
      // One lowercase word, a key ("nav.queue") or a path is code.
      // (Between two filled-in values, as in `${price} labor, `, one word with a space beside it is still text.)
      const inTemplate = !ts.isStringLiteralLike(n) && !ts.isJsxText(n);
      if (/\s/.test(inTemplate ? body : body.trim()) || /^[A-Z][a-z]+\S*$/.test(body.trim()) || ts.isJsxText(n)) spans.push([n.getStart(sf), n.getEnd()]);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return spans;
}

export function americanSource(file: string, src: string): string {
  let out = src;
  for (const [a, b] of readable(file, src).sort((x, y) => y[0] - x[0])) out = out.slice(0, a) + toAmerican(out.slice(a, b)) + out.slice(b);
  return out;
}

/** In a locale file only the values are words; `"labour": "Labour"` keeps its key and its {{placeholders}}. */
export function americanLocale(src: string): string {
  return src.replace(/^(\s*(?:"[^"]+": )?)("(?:[^"\\]|\\.)*")(,?)$/gm, (_, k, v, c) => k + toAmerican(v) + c);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv.includes("--fix")) {
  for (const [files, fn] of [[EN_LOCALES, (_: string, s: string) => americanLocale(s)], [SOURCES, americanSource]] as const)
    for (const f of files) {
      const src = fs.readFileSync(f, "utf8");
      const out = fn(f, src);
      if (out !== src) {
        fs.writeFileSync(f, out);
        console.log("fixed", path.relative(ROOT, f));
      }
    }
}
