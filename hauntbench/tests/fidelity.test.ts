// honesty.md: replay fidelity is measured and shown, never assumed.
import { describe, expect, it } from "vitest";
import { measureFidelity } from "@ghost-trap/engine";
import { loadSpecimens } from "../src/specimens.js";

describe("replay fidelity (captured vs replayed, measured with the Trapper's probe pattern)", () => {
  for (const g of Object.values(loadSpecimens())) {
    it(`${g.id}: outages and RTT survive replay`, async () => {
      const f = await measureFidelity(g);
      const iv = g.capture.probeIntervalMs;
      // Measured bias (documented in METHODOLOGY): probes in flight when an outage begins are lost,
      // so replayed outages can start up to one in-flight RTT early and split off a short blip.
      const inflight = f.captured.p95RttMs ?? 0;
      expect(Math.abs(f.replayed.outageCount - f.captured.outageCount)).toBeLessThanOrEqual(1);
      expect(f.replayed.longestOutageMs).toBeGreaterThanOrEqual(f.captured.longestOutageMs - iv);
      expect(f.replayed.longestOutageMs - f.captured.longestOutageMs).toBeLessThanOrEqual(2 * iv + inflight);
      expect(Math.abs(f.replayed.availability - f.captured.availability)).toBeLessThan(0.05);
      expect(Math.abs(f.replayed.medianRttMs! - f.captured.medianRttMs!) / f.captured.medianRttMs!).toBeLessThan(0.1);
    });
  }
});
