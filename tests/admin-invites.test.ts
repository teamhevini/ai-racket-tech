import { describe, expect, it } from "vitest";
import { getApp, request, signUp, storage } from "./helpers";
import { db } from "../server/db";
import { stringerInvites } from "../shared/schema";
import { eq } from "drizzle-orm";

let ip = 0;
const fromIp = () => `10.88.${(ip >> 8) & 255}.${ip++ & 255}`;

describe("admin invited stringers", () => {
  it("groups invites by place, sorts by invite count, and shows no inviter details", async () => {
    const app = await getApp();
    const admin = await signUp();
    await storage.updateUser(admin.user.id, { isAdmin: true });
    const tag = `inv${Date.now()}`;
    const hot = { placeId: `${tag}-hot`, name: `${tag} Hot Strings`, address: "12345 Research Blvd, Austin, TX 78759, USA" };
    const cold = { placeId: `${tag}-cold`, name: `${tag} Cold Strings`, address: "9 Elm St, Nashville, TN 37203" };
    const players = await Promise.all([signUp(), signUp(), signUp()]);
    for (const p of players) expect((await p.agent.post("/api/stringers/invites").send(hot)).status).toBe(200);
    await request(app).post("/api/stringers/invites").set("X-Forwarded-For", fromIp()).send(hot); // signed out
    await players[0].agent.post("/api/stringers/invites").send(cold);
    // An admin's invite never counts.
    await admin.agent.post("/api/stringers/invites").send(cold);
    // Two opens on the hot place, and the cold one joined.
    await db.update(stringerInvites).set({ opens: 2 }).where(eq(stringerInvites.placeId, hot.placeId));
    await db.update(stringerInvites).set({ acceptedAt: new Date() }).where(eq(stringerInvites.placeId, cold.placeId));

    const res = await admin.agent.get("/api/admin/cc/invited-stringers");
    expect(res.status).toBe(200);
    const mine = res.body.rows.filter((r: { name: string }) => r.name.startsWith(tag));
    expect(mine.map((r: { name: string }) => r.name)).toEqual([hot.name, cold.name]);
    expect(mine[0]).toMatchObject({ placeId: hot.placeId, address: hot.address, city: "Austin", state: "TX", invites: 4, players: 3, signedOut: 1, opens: 8, accepted: false });
    expect(mine[1]).toMatchObject({ city: "Nashville", state: "TN", invites: 1, players: 1, accepted: true });
    // Sorted by invite count across the whole list.
    const counts = res.body.rows.map((r: { invites: number }) => r.invites);
    expect(counts).toEqual([...counts].sort((x: number, y: number) => y - x));

    // Nothing about who invited: no emails, names, ids or invite codes.
    const body = JSON.stringify(res.body);
    for (const p of players) {
      expect(body).not.toContain(p.email);
      expect(body).not.toMatch(new RegExp(`"(inviterUserId|inviter|code|email|firstName)"`));
    }
    const csv = await admin.agent.get("/api/admin/cc/invited-stringers.csv");
    expect(csv.status).toBe(200);
    expect(csv.text).toContain(`${hot.name},`);
    for (const p of players) expect(csv.text).not.toContain(p.email);
  });
});
