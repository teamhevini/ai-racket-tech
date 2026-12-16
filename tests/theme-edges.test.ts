import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Before the stylesheet loads, index.html has to name the page colors itself. If someone changes --bg and
// forgets index.html, phones show a strip of the wrong color above and below the page.
const css = readFileSync("client/src/index.css", "utf8");
const html = readFileSync("client/index.html", "utf8");
const bg = (block: string) => {
  const from = css.indexOf(`${block} {`);
  const rgb = css.slice(from).match(/--bg: (\d+) (\d+) (\d+);/)!.slice(1).map(Number);
  return `#${rgb.map((n) => n.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
};

describe("the color around the page on phones", () => {
  it("is one tag that does not follow the phone's own day/night setting", () => {
    const tags = html.match(/<meta name="theme-color"[^>]*>/g)!;
    expect(tags).toHaveLength(1);
    expect(tags[0]).not.toContain("media=");
  });
  it("matches the page by day and by night", () => {
    expect(html).toContain(`<meta name="theme-color" content="${bg(":root")}" />`);
    expect(html).toContain(`.content = "${bg(':root[data-theme="dark"]')}"`);
  });
  it("is solid behind the tabs, or iPhone Safari paints its own bar gray", () => {
    const rule = css.slice(css.indexOf("  .edge-bottom {")).split("\n  }")[0];
    expect(rule).toContain("background-color: rgb(var(--bg));");
    expect(rule).not.toMatch(/background(-image)?: linear-gradient/);
  });
});
