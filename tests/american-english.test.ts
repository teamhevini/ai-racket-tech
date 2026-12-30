import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { EN_LOCALES, SOURCES, americanLocale, americanSource } from "../script/us-english";

describe("American English", () => {
  it("has no British spelling in the English text people see", () => {
    const bad = [...EN_LOCALES.map((f) => [f, americanLocale] as const), ...SOURCES.map((f) => [f, (s: string) => americanSource(f, s)] as const)].flatMap(([f, fix]) => {
      const a = fs.readFileSync(f, "utf8").split("\n");
      const b = fix(a.join("\n")).split("\n");
      return a.flatMap((line, i) => (line === b[i] ? [] : [`${path.relative(process.cwd(), f)}:${i + 1} ${line.trim().slice(0, 120)}`]));
    });
    expect(bad, "Run: npx tsx script/us-english.ts --fix").toEqual([]);
  });
});
