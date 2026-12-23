import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bakePlan, planHash } from "./bake-plan";

const MANIFEST = new URL("../../../public/museum/bake-manifest.json", import.meta.url);

describe("bake manifest", () => {
  it("was baked from the current plan", () => {
    const { planHash: baked } = JSON.parse(readFileSync(MANIFEST, "utf8"));
    expect(baked, "The plan changed since the last bake: run npm run museum:build.").toBe(planHash(bakePlan()));
  });
});
