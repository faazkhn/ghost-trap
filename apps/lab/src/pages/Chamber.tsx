import { useEffect, useState } from "react";
import { impairmentMs, type ShrinkStep } from "@ghost-trap/engine";
import { appById } from "../data.js";
import { call } from "../rpc.js";
import { anchorText, describeImpairment, prefersReducedMotion, selKey, useLab } from "../state.js";
import { countCells, ThresholdMap } from "../components/viz.js";
import { Guide } from "./Lab.js";

export function ChamberPage() {
  const lab = useLab();
  const { sel } = lab;
  const app = appById(sel.appId);
  const ghost = lab.ghosts.find((g) => g.id === sel.ghostId);
  const key = selKey({ ...sel, variant: "vulnerable" });
  const ex = lab.exorcism?.key === key ? lab.exorcism.value : undefined;
  const sw = lab.sweep?.key === `${sel.appId}|${sel.ghostId}|${sel.seed}` ? lab.sweep.value : undefined;
  const [shown, setShown] = useState(ex ? ex.steps.length : 0);
  const [busy, setBusy] = useState<"exorcise" | "sweep" | undefined>();
  const [progress, setProgress] = useState(0);
  const [view, setView] = useState<"vulnerable" | "fixed">("vulnerable");
  const [error, setError] = useState<string>();

  // Reveal shrink steps one by one (the animation), all at once under reduced motion.
  useEffect(() => {
    if (!ex || shown >= ex.steps.length) return;
    if (prefersReducedMotion()) return setShown(ex.steps.length);
    const id = setTimeout(() => setShown((n) => n + 1), 260);
    return () => clearTimeout(id);
  }, [ex, shown]);

  const doExorcise = async () => {
    if (!ghost) return;
    setBusy("exorcise");
    setError(undefined);
    try {
      let rel = lab.release?.key === key ? lab.release.value : undefined;
      if (!rel) {
        rel = await call({ type: "release", appId: sel.appId, variant: "vulnerable", ghost, presetId: sel.presetId, seed: sel.seed });
        lab.setRelease({ key, value: rel });
      }
      if (rel.result.haunted.verdict !== "fail") throw new Error("This haunting does not break the vulnerable variant, so there is nothing to exorcise. Pick another strike in the Laboratory.");
      const value = await call({ type: "exorcise", appId: sel.appId, ghost, haunting: rel.haunting, seed: sel.seed });
      setShown(0);
      lab.setExorcism({ key, value });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(undefined);
    }
  };

  const doSweep = async () => {
    if (!ghost) return;
    setBusy("sweep");
    setError(undefined);
    setProgress(0);
    try {
      const value = await call({ type: "sweep", appId: sel.appId, ghost, seed: sel.seed }, (p) => {
        if (p.kind === "sweep") setProgress((p.variant === "fixed" ? 0.5 : 0) + p.done / p.total / 2);
      });
      lab.setSweep({ key: `${sel.appId}|${sel.ghostId}|${sel.seed}`, value });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(undefined);
    }
  };

  const steps: ShrinkStep[] = ex ? ex.steps.slice(0, shown) : [];
  const done = ex && shown >= ex.steps.length;
  return (
    <section>
      <h1>Exorcism Chamber</h1>
      <p className="lede">
        Shrink a failure to the smallest haunting that still breaks the same invariant, then map the Haunting Threshold: outage duration × offset from{" "}
        <code>{anchorText(app.sweepAnchor)}</code>, for the vulnerable and the fixed build.
      </p>
      <Guide released={!!lab.release} exorcised={!!ex} />
      {error && <p className="error">{error}</p>}

      <div className="grid2">
        <div className="panel stack">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2 style={{ margin: 0 }}>Exorcise</h2>
            <button className="btn primary" onClick={doExorcise} disabled={!!busy || !ghost}>{busy === "exorcise" ? "Shrinking…" : ex ? "Run again" : "Exorcise"}</button>
          </div>
          <p className="small muted" style={{ margin: 0 }}>
            {app.title} (vulnerable) · {ghost?.id} · seed {sel.seed}. A candidate is kept only if it breaks the <b>same</b> invariant.
          </p>
          {!ex && !busy && <div className="empty">Exorcise the Laboratory's current haunting.</div>}
          {ex && (
            <>
              <div className="small mono muted">
                step {shown}/{ex.steps.length} · {ex.candidatesTried} candidates tried · invariant <code>{ex.invariantId}</code>
              </div>
              <ul className="steps" aria-live="polite">
                {ex.original.map((imp, i) => (
                  <li key={`o${i}`} className={ex.steps.slice(0, shown).some((s) => s.kind === "remove" && s.description.startsWith(`removed impairment ${i + 1} `)) ? "remove" : ""}>
                    <span>original {i + 1}: {describeImpairment(imp)}</span>
                  </li>
                ))}
                {steps.map((s, i) => <li key={i} className={s.kind}>{s.kind} · {s.description}</li>)}
              </ul>
            </>
          )}
        </div>

        <div className={`panel stack ${done ? "minimal" : ""}`}>
          <h2 style={{ margin: 0 }}>Minimal haunting</h2>
          {!done && <div className="empty">{ex ? "Shrinking…" : "Appears here after the shrink."}</div>}
          {done && ex && (
            <>
              {ex.minimal.map((imp, i) => (
                <div key={i}>
                  <div className="big">{Math.round(impairmentMs(imp))} ms outage, {Math.round(imp.offsetMs)} ms after {anchorText(imp.anchor)}</div>
                  <div className="small muted mono">{describeImpairment(imp)}</div>
                </div>
              ))}
              <div className="row small">
                <span className={`badge ${ex.reproduction.failures === ex.reproduction.runs ? "fail" : "flaky"}`}>reproduces {ex.reproduction.failures}/{ex.reproduction.runs}</span>
                <span className="muted mono">
                  {ex.size.before.impairments} → {ex.size.after.impairments} impairment(s) · {Math.round(ex.size.before.windowMs)} → {Math.round(ex.size.after.windowMs)} ms · {ex.ms.toFixed(0)} ms in this browser
                </span>
              </div>
              <div className="row">
                <a className="btn" href="#/ward" style={{ textDecoration: "none" }}>Seal it in a certificate →</a>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="panel stack" style={{ marginTop: 16 }}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>Haunting Threshold</h2>
          <div className="row">
            {sw && (
              <div className="toggle" role="group" aria-label="Variant">
                <button aria-pressed={view === "vulnerable"} onClick={() => setView("vulnerable")}>vulnerable</button>
                <button aria-pressed={view === "fixed"} onClick={() => setView("fixed")}>fixed</button>
              </div>
            )}
            <button className="btn primary" onClick={doSweep} disabled={!!busy || !ghost}>{busy === "sweep" ? "Sweeping…" : sw ? "Sweep again" : "Map the threshold"}</button>
          </div>
        </div>
        {busy === "sweep" && <div className="progress" aria-label="Sweep progress"><div style={{ width: `${progress * 100}%` }} /></div>}
        {!sw && busy !== "sweep" && (
          <div className="empty">
            Runs the default grid ({app.title}: 9 outage durations × 21 offsets × 5 repeats, healthy + haunted universes) for both variants, in a Web Worker.
          </div>
        )}
        {sw && (
          <>
            <div className="row">
              <div className="big" style={{ fontSize: 20, fontWeight: 700 }}>
                {sw.comparison.grewBy > 0 ? <>Safe region grew by <span style={{ color: "var(--ectoplasm)" }}>{sw.comparison.grewBy}</span> cells</> : <>Safe region did not grow</>}
              </div>
              <span className="small muted mono">
                vulnerable {fmt(countCells(sw.vulnerable))} · fixed {fmt(countCells(sw.fixed))} · regressions {sw.comparison.regressions} · measured here: {sw.ms.vulnerable.toFixed(0)} + {sw.ms.fixed.toFixed(0)} ms for {sw.vulnerable.runs + sw.fixed.runs} universes
              </span>
            </div>
            <ThresholdMap sweep={sw[view]} anchorLabel={anchorText(app.sweepAnchor)} />
            <div className="legend">
              <span><i style={{ background: "#2e7d68" }} />pass (0 of {sw.vulnerable.repeats} runs failed)</span>
              <span><i style={{ background: "#ff5d6c" }} />fail (all runs)</span>
              <span><i style={{ background: "#f5b54a" }} />flaky (some runs; shade = rate)</span>
              <span><i style={{ background: "#3a3d4c" }} />unarmed (anchor never fired)</span>
            </div>
            <p className="small muted" style={{ margin: 0 }}>
              Each cell stretches {ghost?.id}'s longest inferred outage to the row's duration (a recorded <code>stretch</code>) and places it at the column's offset. Sweep seed {sel.seed}.
            </p>
          </>
        )}
      </div>
    </section>
  );
}

const fmt = (c: Record<string, number>) => `${c.pass} pass / ${c.fail} fail / ${c.flaky} flaky${c.unarmed ? ` / ${c.unarmed} unarmed` : ""}`;
