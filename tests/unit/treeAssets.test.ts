import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../src/world/treeModels.ts"), "utf8");

describe("Baumassets", () => {
  it("lädt Atlas und Modelle über BASE_URL statt über einen absoluten Pfad", () => {
    expect(source).toContain("import.meta.env.BASE_URL");
    expect(source).not.toMatch(/["'`]\/assets\//);
  });
});
