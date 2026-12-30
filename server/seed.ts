import { eq, sql } from "drizzle-orm";
import { db } from "./db";
import { rackets, recommendationRuns } from "@shared/schema";
import { storage } from "./storage";
import { MERGED_DUPLICATES, RACKET_CATALOG } from "./seed-data";
import { ADMIN_EMAIL } from "./auth";
import { log } from "./log";

/**
 * Bring the racket catalog up to date. Rows are never deleted, except a known
 * duplicate (MERGED_DUPLICATES), whose history moves to the row it duplicated first.
 * Existing rackets keep their ids (so recommendation history keeps pointing at
 * the right frame); specs are refreshed and new frames are added.
 */
export async function seedCatalog(): Promise<void> {
  await db.execute(sql`UPDATE ${rackets} SET brand = 'Völkl' WHERE brand = 'Volkl'`);
  const existing = await storage.getAllRackets();
  const byKey = new Map(existing.map((r) => [`${r.brand}|${r.model}`, r]));
  let added = 0;
  let updated = 0;
  for (const entry of RACKET_CATALOG) {
    const found = byKey.get(`${entry.brand}|${entry.model}`);
    if (!found) {
      await storage.createRacket(entry);
      added++;
      continue;
    }
    const changed = (Object.keys(entry) as Array<keyof typeof entry>).some(
      (k) => k in found && (found as Record<string, unknown>)[k] !== entry[k],
    );
    if (changed) {
      await storage.updateRacket(found.id, entry);
      updated++;
    }
  }
  let merged = 0;
  for (const dup of MERGED_DUPLICATES) {
    const from = byKey.get(`${dup.brand}|${dup.model}`);
    const into = byKey.get(`${dup.brand}|${dup.into}`);
    if (!from || !into) continue;
    await db.transaction(async (tx) => {
      await tx.update(recommendationRuns).set({ racketId: into.id }).where(eq(recommendationRuns.racketId, from.id));
      await tx.delete(rackets).where(eq(rackets.id, from.id));
    });
    merged++;
  }
  if (added || updated || merged) log(`catalog: ${added} added, ${updated} updated, ${merged} duplicates merged`, "seed");
}

export async function seedAdmin(): Promise<void> {
  await storage.ensureAdmin(ADMIN_EMAIL);
}
