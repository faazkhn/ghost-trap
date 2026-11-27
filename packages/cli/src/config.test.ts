import { describe, expect, it } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "./config.js";

describe("config", () => {
  it("requires a reset hook: control and haunted share one real server", async () => {
    const dir = mkdtempSync(join(tmpdir(), "gt-cfg-"));
    const p = join(dir, "ghost-trap.config.mjs");
    writeFileSync(p, `export default { name: "x", baseUrl: "http://localhost:3000", anchors: {}, journeys: { j: async () => {} }, invariants: [{ id: "i", description: "d", check: async () => null }] };`);
    await expect(loadConfig(p)).rejects.toThrow(/reset/);
  });
});
