import { describe, expect, it } from "vitest";
import { makeShop, signUp } from "./helpers";
import { normaliseWebsite } from "../shared/urls";

describe("website links", () => {
  it("normalises real addresses and rejects anything that isn't http(s)", () => {
    expect(normaliseWebsite("acestrings.com")).toBe("https://acestrings.com/");
    expect(normaliseWebsite("http://acestrings.com/shop")).toBe("http://acestrings.com/shop");
    expect(normaliseWebsite("javascript:alert(document.cookie)")).toBeNull();
    expect(normaliseWebsite("JavaScript:alert(1)")).toBeNull();
    expect(normaliseWebsite("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(normaliseWebsite("localhost")).toBeNull();
    expect(normaliseWebsite("")).toBeNull();
  });

  it("a shop or brand can't save a javascript: link", async () => {
    const owner = await makeShop();
    const bad = await owner.agent.patch("/api/shop").send({ website: "javascript:alert(document.cookie)" });
    expect(bad.status).toBe(400);
    const ok = await owner.agent.patch("/api/shop").send({ website: "acestrings.com" });
    expect(ok.status).toBe(200);
    expect(ok.body.shop?.website ?? ok.body.website).toBe("https://acestrings.com/");

    const b = await signUp();
    const brand = await b.agent.post("/api/brand").send({ name: `Link Test ${Date.now()}`, kind: "string", website: "javascript:alert(1)" });
    expect(brand.status).toBe(400);
  });
});
