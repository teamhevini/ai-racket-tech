import { describe, expect, it } from "vitest";
import { getApp, request, signUp } from "./helpers";
import { fallbackRecommendation } from "../server/recommend-engine";
import type { OnboardingInputs, Racket } from "../shared/schema";

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
const base: OnboardingInputs = { racketId: null, level: "intermediate" };
const stiffFrame = { brand: "Babolat", model: "Pure Drive", stiffnessRa: 71, stringPattern: "16x19", recTensionMin: 50, recTensionMax: 59 } as Racket;
const mainFamily = (i: OnboardingInputs, r?: Racket | null) => fallbackRecommendation(i, r).setup.mains.stringFamily;

describe("string picks use years played, spin, feel and preferred type", () => {
  it("doesn't put a newer player on full poly, unless they already use it", () => {
    expect(mainFamily({ ...base, experience: "<2" })).not.toBe("Polyester");
    expect(mainFamily({ ...base, experience: "2-5", stringHistory: "RPM Blast 17" })).toBe("Polyester");
    expect(mainFamily({ ...base, experience: "10+" })).toBe("Polyester");
  });

  it("matches the poly to spin and feel", () => {
    expect(fallbackRecommendation({ ...base, experience: "10+", spin: "heavy" }, null).setup.mains.exampleStrings[0]).toMatch(/RPM Blast/);
    expect(fallbackRecommendation({ ...base, experience: "10+", feel: "muted" }, null).setup.mains.exampleStrings[0]).toMatch(/Poly Tour Pro/);
    expect(fallbackRecommendation({ ...base, experience: "10+", feel: "crisp" }, null).setup.mains.exampleStrings[0]).toMatch(/ALU Power/);
  });

  it("honours a preferred type, but protects a sore arm", () => {
    expect(mainFamily({ ...base, preferredType: "gut" })).toBe("Natural Gut");
    const r = fallbackRecommendation({ ...base, preferredType: "poly", injuryRisk: "elbow" }, stiffFrame);
    expect(r.setup.crosses?.stringFamily).toBe("Multifilament");
    expect(Number(r.setup.mains.tension)).toBeLessThan(55);
    expect(r.factors?.some((f) => /arm/i.test(f.effect + f.factor))).toBe(true);
  });

  it("shows its working: factors, a reason for each alternative, plain text and the same answer every time", () => {
    const input: OnboardingInputs = { ...base, experience: "5-10", spin: "extreme", feel: "crisp", injuryRisk: "none" };
    const a = fallbackRecommendation(input, stiffFrame);
    expect(a).toEqual(fallbackRecommendation(input, stiffFrame));
    expect(a.factors!.length).toBeGreaterThanOrEqual(2);
    expect(a.factors!.map((f) => f.factor).join(" ")).toMatch(/RA 71/);
    expect(a.alternatives.every((x) => !!x.why)).toBe(true);
    expect(a.explanation).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it("follows the player's verdict on the last set", () => {
    const last = { mains: "Luxilon ALU Power", crosses: null, tensionMains: 55, tensionCrosses: null };
    expect(Number(fallbackRecommendation(base, stiffFrame, { ...last, feel: "too_firm" }).setup.mains.tension)).toBeLessThanOrEqual(53);
    expect(Number(fallbackRecommendation(base, stiffFrame, { ...last, feel: "too_soft" }).setup.mains.tension)).toBe(57);
    const same = fallbackRecommendation({ ...base, experience: "10+" }, stiffFrame, { ...last, feel: "just_right" });
    expect(same.setup.mains.tension).toBe("55");
    expect(same.setup.mains.exampleStrings[0]).toBe("Luxilon ALU Power");
  });

  it("stays inside the racket's tension range", () => {
    const r = fallbackRecommendation(base, stiffFrame, { mains: null, crosses: null, tensionMains: 46, tensionCrosses: null, feel: "too_firm" });
    expect(Number(r.setup.mains.tension)).toBe(50);
  });
});

describe("after-restring check-in", () => {
  it("the player rates how the strings played and the next setup for that racket adjusts", async () => {
    const { agent } = await signUp();
    const racket = (await agent.post("/api/bag/rackets").send({ nickname: "Match racket", brand: "Wilson", model: "Blade 98" })).body;
    const job = (await agent.post(`/api/bag/rackets/${racket.id}/jobs`).send({ strungAt: daysAgo(10), mains: "Luxilon ALU Power", tensionMains: 56 })).body;

    expect((await agent.patch(`/api/bag/jobs/${job.id}`).send({ feel: "mushy" })).status).toBe(400);
    const rated = await agent.patch(`/api/bag/jobs/${job.id}`).send({ feel: "too_firm" });
    expect(rated.status).toBe(200);
    expect(rated.body.feel).toBe("too_firm");
    expect((await agent.get(`/api/bag/rackets/${racket.id}`)).body.history[0].feel).toBe("too_firm");

    // Someone else can't rate your strings.
    const other = await signUp();
    expect((await other.agent.patch(`/api/bag/jobs/${job.id}`).send({ feel: "just_right" })).status).toBe(404);

    const rec = await agent.post("/api/recommend").send({ racketId: null, savedRacketId: racket.id, level: "advanced", experience: "10+" });
    expect(rec.status).toBe(201);
    expect(Number(rec.body.recommendation.setup.mains.tension)).toBeLessThanOrEqual(54);
    expect(rec.body.recommendation.factors.map((f: { factor: string }) => f.factor).join(" ")).toMatch(/too firm/);
  });

  it("accepts the new quiz answers and rejects made-up ones", async () => {
    const app = await getApp();
    const ok = await request(app).post("/api/recommend").send({ ...base, experience: "<2", spin: "flat", feel: "lively", preferredType: "unsure" });
    expect(ok.status).toBe(201);
    expect(ok.body.recommendation.setup.mains.stringFamily).not.toBe("Polyester");
    expect((await request(app).post("/api/recommend").send({ ...base, spin: "sideways" })).status).toBe(400);
  });
});
