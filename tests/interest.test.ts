import { describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { getApp, request, signUp, storage } from "./helpers";
import { db } from "../server/db";
import { contactRequests, courtWaitlist, users } from "../shared/schema";
import { BUSINESS_TYPES, NEEDS, SIZES, adminLabel } from "../shared/contact-form";
import { notifyTeam } from "../server/routes/interest";
import { seoFor } from "../server/seo/pages";

const form = (over = {}) => ({ businessType: "stringer", need: "open_shop", size: "5_20", email: "shop@example.com", ...over });
let ip = 0;
const post = async (body: object) => request(await getApp()).post("/api/contact").set("X-Forwarded-For", `10.91.0.${ip++}`).send(body);

describe("court booking waitlist", () => {
  it("needs an account", async () => {
    expect((await request(await getApp()).put("/api/courts/waitlist")).status).toBe(401);
  });

  it("joins once, however often you tap, and leaves again", async () => {
    const { agent, user } = await signUp();
    expect((await agent.get("/api/courts/waitlist")).body).toEqual({ joined: false });
    await agent.put("/api/courts/waitlist");
    expect((await agent.put("/api/courts/waitlist")).body).toEqual({ joined: true });
    expect(await db.select().from(courtWaitlist).where(eq(courtWaitlist.userId, user.id))).toHaveLength(1);
    expect((await agent.get("/api/account/export")).body.courtBookingSignup).toBeTruthy();
    await agent.delete("/api/courts/waitlist");
    expect((await agent.get("/api/courts/waitlist")).body).toEqual({ joined: false });
  });

  it("goes when the account is deleted", async () => {
    const { agent, user } = await signUp();
    await agent.put("/api/courts/waitlist");
    await storage.deleteUser(user.id);
    expect(await db.select().from(courtWaitlist).where(eq(courtWaitlist.userId, user.id))).toHaveLength(0);
  });

  it("keeps the preview page out of search engines", async () => {
    const page = await seoFor("/courts");
    expect(page).toMatchObject({ status: 200, index: false });
  });
});

describe("contact form", () => {
  it("offers at most five choices in every list, each with a label", () => {
    for (const b of BUSINESS_TYPES) {
      for (const list of [NEEDS[b], SIZES[b]]) {
        expect(list.length).toBeLessThanOrEqual(5);
        for (const id of list) expect(adminLabel(id)).not.toContain("_");
      }
    }
  });

  it("saves a request, linked to the account when signed in", async () => {
    expect((await post(form({ email: "guest1@example.com" }))).status).toBe(201);
    const [guest] = await db.select().from(contactRequests).where(eq(contactRequests.email, "guest1@example.com"));
    expect(guest).toMatchObject({ userId: null, need: "open_shop", note: null });
    const { agent, user } = await signUp();
    await agent.post("/api/contact").send(form({ email: "member1@example.com", note: "Hello" }));
    const [mine] = await db.select().from(contactRequests).where(eq(contactRequests.userId, user.id));
    expect(mine.note).toBe("Hello");
  });

  it("refuses a bad email and a choice from another business type", async () => {
    expect((await post(form({ email: "nope" }))).status).toBe(400);
    expect((await post(form({ need: "sponsored" }))).status).toBe(400);
  });

  it("keeps nothing a bot sends", async () => {
    expect((await post(form({ email: "bot@example.com", company_site: "http://spam" }))).status).toBe(201);
    expect(await db.select().from(contactRequests).where(eq(contactRequests.email, "bot@example.com"))).toHaveLength(0);
  });

  it("shows requests and the waitlist total to admins only", async () => {
    const { agent, user } = await signUp();
    expect([401, 403, 404]).toContain((await agent.get("/api/admin/cc/requests")).status);
    await db.update(users).set({ isAdmin: true }).where(eq(users.id, user.id));
    const res = await agent.get("/api/admin/cc/requests");
    expect(res.status).toBe(200);
    expect(res.body.open).toBeGreaterThan(0);
    const id = res.body.requests[0].id;
    await agent.patch(`/api/admin/cc/requests/${id}`).send({ answered: true });
    expect((await agent.get("/api/admin/cc/requests")).body.open).toBe(res.body.open - 1);
  });

  it("emails our own inbox at most once per request", async () => {
    const send = vi.fn(async () => ({ id: "x" }));
    const [r] = await db.select().from(contactRequests).limit(1);
    expect(await notifyTeam(r, { send: null })).toBe("dry-run");
    expect(await notifyTeam(r, { send: send as never })).toBe("sent");
    expect(await notifyTeam(r, { send: send as never })).toBe("taken");
    expect(send).toHaveBeenCalledTimes(1);
    expect((send.mock.calls as unknown as Array<[{ to: string }]>)[0][0].to).toBe("hello@10is.app");
  });
});
