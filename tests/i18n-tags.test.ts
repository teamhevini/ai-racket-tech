import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "fs";
import path from "path";

/**
 * react-i18next's <Trans> parses our strings as HTML. A void element such as <link> can't hold
 * text, so "<link>Sign up</link>" renders as an empty link. Use another name, like <lnk> or <a>.
 */
const VOID_TAGS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "menuitem", "meta", "param", "source", "track", "wbr"]);

const LOCALES = path.resolve(__dirname, "../client/src/i18n/locales");
const files = readdirSync(LOCALES, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".json"));

const voidTags = (text: string) =>
  [...text.matchAll(/<\/?([a-z][a-z0-9]*)\b[^>]*>/gi)].filter((m) => VOID_TAGS.has(m[1].toLowerCase())).map((m) => m[0]);

describe("translated strings", () => {
  it("spots a void tag", () => {
    expect(voidTags("<link>Sign up</link> <lnk>now</lnk> <b>x</b>")).toEqual(["<link>", "</link>"]);
  });

  it("never wrap text in a void HTML tag, which would render it blank", () => {
    expect(files.length).toBeGreaterThan(0);
    const bad = files.flatMap((f) => voidTags(readFileSync(path.join(LOCALES, f), "utf8")).map((tag) => `${f}: ${tag}`));
    expect(bad).toEqual([]);
  });
});
