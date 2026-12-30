import { attachSimilar, buildProfile, keyOf, type ProfileRacket, type RacketProfile } from "@shared/racket-profile";
import { RACKET_EVIDENCE } from "@shared/racket-evidence";
import { MAKER_NOTES } from "@shared/maker-notes";
import type { Racket } from "@shared/schema";
import { storage } from "./storage";

const evidence = new Map(RACKET_EVIDENCE.map((e) => [keyOf(e), e]));
const makers = new Map(MAKER_NOTES.map((m) => [keyOf(m), m]));

export const hasEvidence = (r: { brand: string; model: string }) => evidence.has(keyOf(r));

/** Every catalog frame gets a profile: source-backed where we have evidence, estimated from specs otherwise. */
export function profilesFor(catalog: ProfileRacket[]): Map<number, RacketProfile> {
  const all = catalog.map((r) => buildProfile(r, evidence.get(keyOf(r)) ?? null, makers.get(keyOf(r)) ?? null));
  const withSimilar = attachSimilar(all, new Map(catalog.map((r) => [r.id, r])));
  return new Map(withSimilar.map((p) => [p.racketId, p]));
}

let cache: { catalog: Racket[]; profiles: Map<number, RacketProfile>; at: number } | null = null;

/** The catalog changes only on deploy (seedCatalog); a minute's cache keeps this cheap. */
export async function catalogProfiles(): Promise<{ catalog: Racket[]; profiles: Map<number, RacketProfile> }> {
  if (cache && Date.now() - cache.at < 60_000) return cache;
  const catalog = await storage.getAllRackets();
  cache = { catalog, profiles: profilesFor(catalog), at: Date.now() };
  return cache;
}

/** For the string recommendation: the profile of one catalog frame, or null. */
export async function profileForRacket(id: number | null | undefined): Promise<RacketProfile | null> {
  if (!id) return null;
  const { profiles } = await catalogProfiles();
  return profiles.get(id) ?? null;
}
