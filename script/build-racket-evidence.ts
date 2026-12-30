/**
 * Builds shared/racket-evidence.ts from research notes (one JSON file per racket).
 *
 *   npx tsx script/build-racket-evidence.ts <folder-of-json> [YYYY-MM]
 *
 * The notes come from public reviews and player discussion (see the header of shared/racket-profile.ts).
 * This script checks them before anything reaches the app: the racket must be in the catalog, every
 * draft line must cite a source that exists, ratings must be 1–5 or null, and reviewer names, quotes and
 * over-long summaries are refused. It keeps nothing but what the profile needs.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { RACKET_CATALOG } from "../server/seed-data";
import { toAmerican } from "./us-english";
import { ATTRIBUTES, keyOf, type EvidenceSource, type RacketEvidence, type SourcedLine } from "../shared/racket-profile";

type Raw = Record<string, any>;

const [dir, gathered = new Date().toISOString().slice(0, 7)] = process.argv.slice(2);
if (!dir) throw new Error("usage: build-racket-evidence.ts <folder> [YYYY-MM]");

const catalog = new Set(RACKET_CATALOG.map(keyOf));
/** Problems stop the build; warnings (a line dropped for having no source) don't. */
const problems: string[] = [];
const warnings: string[] = [];
const words = (s: string) => s.trim().split(/\s+/).length;
const KINDS = new Set(["retailer-playtest", "expert-review", "forum", "video"]);

function cleanText(where: string, s: unknown, maxWords: number): string | null {
  if (typeof s !== "string" || !s.trim()) return null;
  const t = toAmerican(s.trim().replace(/\s+/g, " "));
  if (/["“”]/.test(t)) problems.push(`${where}: contains quotation marks (paraphrase, don't quote)`);
  if (words(t) > maxWords) problems.push(`${where}: ${words(t)} words (max ${maxWords})`);
  return t;
}

function line(where: string, raw: Raw | null | undefined, ids: Set<string>, maxWords: number): SourcedLine | null {
  if (!raw || typeof raw !== "object") return null;
  const text = cleanText(where, raw.text, maxWords);
  const sources = (Array.isArray(raw.sources) ? raw.sources : []).filter((s: unknown) => typeof s === "string");
  if (!text) return null;
  const missing = sources.filter((s: string) => !ids.has(s));
  if (missing.length) problems.push(`${where}: cites unknown source ${missing.join(", ")}`);
  if (!sources.length) {
    warnings.push(`${where}: no source cited, dropped`);
    return null;
  }
  return { text, sources: sources.filter((s: string) => ids.has(s)) };
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

function build(raw: Raw): RacketEvidence | null {
  const name = `${raw.brand} ${raw.model}`;
  if (!catalog.has(keyOf(raw as { brand: string; model: string }))) {
    problems.push(`${name}: not in the catalog`);
    return null;
  }
  const sources: EvidenceSource[] = (raw.sources ?? []).map((s: Raw, i: number) => {
    const where = `${name} ${s.id ?? i}`;
    if (!KINDS.has(s.kind)) problems.push(`${where}: unknown kind ${s.kind}`);
    if (!/^https?:\/\//.test(s.url ?? "")) problems.push(`${where}: no URL`);
    const ratings: EvidenceSource["ratings"] = {};
    for (const a of ATTRIBUTES) {
      const v = s.ratings?.[a];
      if (v == null) ratings[a] = null;
      else if ([1, 2, 3, 4, 5].includes(v)) ratings[a] = v;
      else problems.push(`${where}: rating ${a}=${v}`);
    }
    return {
      id: String(s.id),
      kind: s.kind,
      site: String(s.site),
      title: String(s.title ?? s.site),
      url: String(s.url),
      date: typeof s.date === "string" && /^\d{4}(-\d{2})?$/.test(s.date) ? s.date : null,
      ratings,
      summary: cleanText(`${where} summary`, s.summary, 40) ?? "",
    };
  });
  const ids = new Set(sources.map((s) => s.id));
  if (ids.size !== sources.length) problems.push(`${name}: duplicate source ids`);
  const d = raw.draft ?? {};
  const m = raw.measured;
  const tw = raw.twScores;
  return {
    brand: raw.brand,
    model: raw.model,
    gathered,
    measured:
      m && m.source?.url
        ? {
            strungWeightG: num(m.strungWeightG),
            swingweight: num(m.swingweight),
            balanceCm: num(m.balanceCm),
            balancePtsHL: num(m.balancePtsHL),
            flexRa: num(m.flexRa),
            source: { name: String(m.source.name), url: String(m.source.url) },
          }
        : null,
    twScores: tw?.url
      ? {
          power: num(tw.power),
          control: num(tw.control),
          maneuverability: num(tw.maneuverability),
          stability: num(tw.stability),
          comfort: num(tw.comfort),
          feel: num(tw.feel),
          topspin: num(tw.topspin),
          url: String(tw.url),
          reviewDate: typeof tw.reviewDate === "string" ? tw.reviewDate : null,
        }
      : null,
    sources,
    plays: {
      contact: line(`${name} contact`, d.contact, ids, 30),
      feedback: line(`${name} feedback`, d.feedback, ids, 30),
      swing: line(`${name} swing`, d.swing, ids, 30),
      forgiveness: line(`${name} forgiveness`, d.forgiveness, ids, 30),
    },
    greatIf: (d.greatIf ?? []).map((l: Raw, i: number) => line(`${name} greatIf ${i}`, l, ids, 18)).filter(Boolean),
    skipIf: (d.skipIf ?? []).map((l: Raw, i: number) => line(`${name} skipIf ${i}`, l, ids, 18)).filter(Boolean),
    notes: cleanText(`${name} notes`, raw.publicNotes, 60) ?? undefined,
  };
}

const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
const built = files.map((f) => build(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")))).filter((x): x is RacketEvidence => !!x);
const out = built;
out.sort((a, b) => `${a.brand} ${a.model}`.localeCompare(`${b.brand} ${b.model}`));

if (warnings.length) console.log(`${warnings.length} warning(s):\n${warnings.map((w) => ` - ${w}`).join("\n")}`);
if (problems.length) {
  console.error(`${problems.length} problem(s), nothing written:\n${problems.map((p) => ` - ${p}`).join("\n")}`);
  process.exit(1);
}

const header = `/**
 * Racket play evidence: public reviews and player discussion, summarised in our own words.
 * Generated by script/build-racket-evidence.ts; edit the research notes and rebuild rather than this file.
 * No reviewer or user names are kept. Every line cites its sources; see shared/racket-profile.ts for scoring.
 */
import type { RacketEvidence } from "./racket-profile";

export const RACKET_EVIDENCE: RacketEvidence[] = `;
fs.writeFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../shared/racket-evidence.ts"), `${header}${JSON.stringify(out, null, 2)};\n`);
console.log(`${out.length} rackets written`);
