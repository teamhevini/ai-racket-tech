import { describe, expect, it } from "vitest";
import { getApp, request } from "./helpers";
import { fallbackRecommendation } from "../server/recommend-engine";
import { kgToLbs, stepsFor } from "../client/src/lib/setup-steps";

describe("setup questions", () => {
  it("asks a beginner six questions and everyone else all eleven, starting the same way", () => {
    const ids = (level: string) => stepsFor(level).map((s) => s.id);
    expect(ids("beginner")).toHaveLength(6);
    expect(ids("advanced")).toHaveLength(11);
    expect(ids("beginner").slice(0, 2)).toEqual(ids("").slice(0, 2));
    // These two keep stiff strings away from new players and sore arms.
    expect(ids("beginner")).toEqual(expect.arrayContaining(["experience", "injury"]));
  });

  it("never gives a new player full polyester from the short set of answers", () => {
    const r = fallbackRecommendation({ racketId: null, level: "beginner", experience: "<2", injuryRisk: "none", frequency: "1-2" }, null);
    expect(r.setup.mains.stringFamily).not.toBe("Polyester");
  });

  it("turns a tension typed in kilograms into pounds", () => {
    expect(kgToLbs("24")).toBe("53");
    expect(kgToLbs("24.5/23.5")).toBe("54/52");
  });

  it("keeps the name of a racket that isn't in the catalog", async () => {
    const agent = request.agent(await getApp());
    const made = await agent.post("/api/recommend").send({ racketId: null, racketName: "  Artengo TR930 ", level: "beginner", experience: "<2" });
    expect(made.status).toBe(201);
    expect(made.body.confidence).toBe("estimated");
    const run = await agent.get(`/api/recommendation-runs/${made.body.runId}`);
    expect(run.body.racketLabel).toBe("Artengo TR930");
    expect(run.body.racket).toBeNull();
  });
});
