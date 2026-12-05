import type { Router } from "express";
import { eq } from "drizzle-orm";
import { savedStringers, shops, stringerInvites } from "@shared/schema";
import { asyncHandler } from "../auth";
import { db } from "../db";
import { resolvePlace } from "../geo";
import { loadFacts } from "./facts";
import { toCsv } from "./http";

/**
 * Invited stringers: every stringer a player asked to join 10IS, one row per place,
 * most-invited first. The warmest outreach leads (their own customers asked for them).
 *
 * Privacy: only the stringer's business name and address are shown. Nothing about who
 * invited them leaves the server except counts. Invites from 10IS admins are left out,
 * like every other business number. Reporting only: nothing here feeds ranking.
 */

export interface InvitedStringer {
  key: string;
  placeId: string | null;
  name: string;
  address: string | null;
  city: string | null;
  state: string | null;
  invites: number;
  /** Distinct signed-in players who sent an invite (signed-out invites can't be told apart). */
  players: number;
  signedOut: number;
  opens: number;
  accepted: boolean;
  acceptedAt: string | null;
  shop: { name: string; slug: string } | null;
  firstInvitedAt: string | null;
  lastInvitedAt: string | null;
}

/** City and state from a free-text address. Prefers the last ZIP (the first number is often the street). */
function cityState(address: string | null): { city: string | null; state: string | null } {
  if (!address) return { city: null, state: null };
  const zips = [...address.matchAll(/\b(\d{5})(?:-\d{4})?\b/g)];
  const last = zips[zips.length - 1];
  const byZip = last ? resolvePlace(last[1]) : null;
  if (byZip) return { city: byZip.city, state: byZip.state };
  const rest = address.split(",").slice(1).join(",").trim();
  const p = resolvePlace(rest || address);
  return { city: p?.city ?? null, state: p?.state ?? null };
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

export async function invitedStringers(): Promise<InvitedStringer[]> {
  const [f, rows] = await Promise.all([
    loadFacts(),
    db
      .select({
        id: stringerInvites.id,
        inviterUserId: stringerInvites.inviterUserId,
        placeId: stringerInvites.placeId,
        placeName: stringerInvites.placeName,
        placeAddress: stringerInvites.placeAddress,
        // The saved stringer's business details only (never its phone/email/notes).
        savedName: savedStringers.stringerName,
        savedAddress: savedStringers.stringerAddress,
        savedPlaceId: savedStringers.stringerPlaceId,
        acceptedAt: stringerInvites.acceptedAt,
        shopName: shops.name,
        shopSlug: shops.slug,
        opens: stringerInvites.opens,
        createdAt: stringerInvites.createdAt,
      })
      .from(stringerInvites)
      .leftJoin(savedStringers, eq(savedStringers.id, stringerInvites.savedStringerId))
      .leftJoin(shops, eq(shops.id, stringerInvites.acceptedShopId)),
  ]);

  const groups = new Map<string, InvitedStringer & { inviters: Set<number> }>();
  for (const x of rows) {
    if (x.inviterUserId != null && f.adminIds.has(x.inviterUserId)) continue;
    const placeId = x.placeId ?? x.savedPlaceId ?? null;
    const name = (x.placeName ?? x.savedName ?? "").trim() || "Unnamed stringer";
    const address = (x.placeAddress ?? x.savedAddress ?? "").trim() || null;
    const key = placeId ? `place:${placeId}` : `name:${norm(name)}|${norm(address ?? "")}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        key,
        placeId,
        name,
        address,
        city: null,
        state: null,
        invites: 0,
        players: 0,
        signedOut: 0,
        opens: 0,
        accepted: false,
        acceptedAt: null,
        shop: null,
        firstInvitedAt: null,
        lastInvitedAt: null,
        inviters: new Set(),
      };
      groups.set(key, g);
    }
    if (!g.address && address) g.address = address;
    g.invites++;
    g.opens += x.opens ?? 0;
    if (x.inviterUserId == null) g.signedOut++;
    else g.inviters.add(x.inviterUserId);
    if (x.acceptedAt) {
      const at = new Date(x.acceptedAt).toISOString();
      g.accepted = true;
      if (!g.acceptedAt || at < g.acceptedAt) g.acceptedAt = at;
      if (!g.shop && x.shopName && x.shopSlug) g.shop = { name: x.shopName, slug: x.shopSlug };
    }
    if (x.createdAt) {
      const at = new Date(x.createdAt).toISOString();
      if (!g.firstInvitedAt || at < g.firstInvitedAt) g.firstInvitedAt = at;
      if (!g.lastInvitedAt || at > g.lastInvitedAt) g.lastInvitedAt = at;
    }
  }

  return [...groups.values()]
    .map(({ inviters, ...g }) => ({ ...g, players: inviters.size, ...cityState(g.address) }))
    .sort((a, b) => b.invites - a.invites || b.opens - a.opens || (b.lastInvitedAt ?? "").localeCompare(a.lastInvitedAt ?? "") || a.name.localeCompare(b.name));
}

export function registerInvites(r: Router) {
  r.get(
    "/api/admin/cc/invited-stringers",
    asyncHandler(async (_req, res) => {
      const rows = await invitedStringers();
      res.json({
        totals: {
          stringers: rows.length,
          invites: rows.reduce((a, x) => a + x.invites, 0),
          opens: rows.reduce((a, x) => a + x.opens, 0),
          accepted: rows.filter((x) => x.accepted).length,
        },
        rows,
      });
    }),
  );

  r.get(
    "/api/admin/cc/invited-stringers.csv",
    asyncHandler(async (_req, res) => {
      const rows = await invitedStringers();
      const csv = toCsv([
        ["name", "address", "city", "state", "place_id", "invites", "players", "signed_out_invites", "opens", "accepted", "accepted_at", "shop_slug", "first_invited", "last_invited"],
        ...rows.map((x) => [
          x.name,
          x.address,
          x.city,
          x.state,
          x.placeId,
          x.invites,
          x.players,
          x.signedOut,
          x.opens,
          x.accepted ? "yes" : "no",
          x.acceptedAt,
          x.shop?.slug ?? null,
          x.firstInvitedAt,
          x.lastInvitedAt,
        ]),
      ]);
      const day = new Date().toISOString().slice(0, 10);
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="10is-invited-stringers-${day}.csv"`);
      res.send(csv);
    }),
  );
}
