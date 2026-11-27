/// <reference lib="webworker" />
// The pure engine runs here so sweeps never block the UI. Verdicts come only from invariants.
import {
  buildCertificate,
  compareSweeps,
  exorcise,
  parseCertificate,
  presetHaunting,
  replayCertificate,
  runUniverses,
  sweepThreshold,
} from "@ghost-trap/engine";
import { appById } from "./data.js";
import type { Progress, Request, WorkerOut } from "./protocol.js";

const post = (m: WorkerOut) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m);

async function handle(id: number, req: Request): Promise<unknown> {
  const progress = (p: Progress) => post({ id, type: "progress", progress: p });
  switch (req.type) {
    case "release": {
      const app = appById(req.appId);
      const preset = app.anchorPresets.find((p) => p.id === req.presetId) ?? app.anchorPresets[0]!;
      const haunting = presetHaunting(req.ghost, preset);
      const t0 = performance.now();
      const result = await runUniverses(app.variants[req.variant], app.journeys[app.defaultJourney]!, haunting, { seed: req.seed, ghosts: { [req.ghost.id]: req.ghost }, snapshots: true });
      return { haunting, result, ms: performance.now() - t0 };
    }
    case "exorcise": {
      const app = appById(req.appId);
      const t0 = performance.now();
      const r = await exorcise(app.variants.vulnerable, app.journeys[app.defaultJourney]!, req.haunting, {
        seed: req.seed,
        ghosts: { [req.ghost.id]: req.ghost },
        onStep: (step) => progress({ kind: "step", step }),
      });
      return { ...r, ms: performance.now() - t0 };
    }
    case "sweep": {
      const app = appById(req.appId);
      const journey = app.journeys[app.defaultJourney]!;
      const o = (variant: string) => ({
        ghost: req.ghost,
        anchor: app.sweepAnchor,
        seed: req.seed,
        ...(app.sweepClients ? { clients: app.sweepClients } : {}),
        onProgress: (done: number, total: number) => progress({ kind: "sweep", variant, done, total }),
      });
      const t0 = performance.now();
      const vulnerable = await sweepThreshold(app.variants.vulnerable, journey, o("vulnerable"));
      const t1 = performance.now();
      const fixed = await sweepThreshold(app.variants.fixed, journey, o("fixed"));
      const t2 = performance.now();
      return { vulnerable, fixed, comparison: compareSweeps(vulnerable, fixed), ms: { vulnerable: t1 - t0, fixed: t2 - t1 } };
    }
    case "certificate": {
      const app = appById(req.appId);
      return buildCertificate({
        app: app.variants.vulnerable,
        alsoVerify: [app.variants.fixed],
        journey: app.journeys[app.defaultJourney]!,
        seed: req.seed,
        ghosts: [req.ghost],
        original: req.original,
        minimal: req.minimal,
        invariantId: req.invariantId,
        ...(req.threshold ? { threshold: req.threshold } : {}),
      });
    }
    case "replay": {
      const parsed = parseCertificate(req.cert);
      if (!parsed.ok) throw new Error(`not a valid ghost-cert/1 file: ${parsed.errors.slice(0, 3).join("; ")}`);
      const app = appById(parsed.value.app);
      return {
        cert: parsed.value,
        vulnerable: await replayCertificate(parsed.value, app.variants.vulnerable),
        fixed: await replayCertificate(parsed.value, app.variants.fixed),
      };
    }
  }
}

self.onmessage = (e: MessageEvent<{ id: number; req: Request }>) => {
  const { id, req } = e.data;
  handle(id, req).then(
    (value) => post({ id, type: "done", value }),
    (err: unknown) => post({ id, type: "error", message: err instanceof Error ? err.message : String(err) }),
  );
};
