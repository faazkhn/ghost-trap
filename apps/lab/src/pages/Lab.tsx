import { useEffect, useMemo, useRef, useState } from "react";
import type { Snapshot, UniverseResult } from "@ghost-trap/engine";
import { APPS, appById, SPECIES_LABEL } from "../data.js";
import { call } from "../rpc.js";
import { prefersReducedMotion, selKey, useLab } from "../state.js";
import { hauntedSegments, LifecycleRow, ProvenanceBadge, Waveform } from "../components/viz.js";
import { VIEWS } from "../views/index.js";
import { CuteGhost, Pumpkin } from "../components/scenery.js";

const snapAt = (snaps: Snapshot[] | undefined, t: number) => {
  if (!snaps?.length) return undefined;
  let s = snaps[0]!;
  for (const x of snaps) if (x.t <= t) s = x;
  return s;
};

export function Guide({ released, exorcised }: { released: boolean; exorcised: boolean }) {
  return (
    <ol className="guide" aria-label="First run">
      <li className="done">Pick an app and a ghost</li>
      <li className={released ? "done" : ""}>Release</li>
      <li className={exorcised ? "done" : ""}>Exorcise</li>
    </ol>
  );
}

function Verdict({ u }: { u: UniverseResult }) {
  return <span className={`badge ${u.verdict}`}>{u.verdict === "fail" ? `${u.failedInvariantIds.length} invariant${u.failedInvariantIds.length > 1 ? "s" : ""} broken` : u.verdict}</span>;
}

export function LabPage() {
  const lab = useLab();
  const { sel } = lab;
  const app = appById(sel.appId);
  const ghost = lab.ghosts.find((g) => g.id === sel.ghostId);
  const preset = app.anchorPresets.find((p) => p.id === sel.presetId) ?? app.anchorPresets[0]!;
  const key = selKey(sel);
  const rel = lab.release?.key === key ? lab.release.value : undefined;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [t, setT] = useState(0);
  const raf = useRef(0);

  const domain = useMemo<[number, number]>(() => {
    if (!rel) return [0, 1];
    const last = Math.max(...[rel.result.control, rel.result.haunted].flatMap((u) => (u.snapshots ?? []).map((s) => s.t)), 1);
    return [0, last + 300];
  }, [rel]);

  const play = (end: number) => {
    cancelAnimationFrame(raf.current);
    if (prefersReducedMotion()) return setT(end);
    const start = performance.now();
    const dur = 3200;
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / dur);
      setT(end * k);
      if (k < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const doRelease = async () => {
    if (!ghost) return;
    setBusy(true);
    setError(undefined);
    try {
      const value = await call({ type: "release", appId: sel.appId, variant: sel.variant, ghost, presetId: preset.id, seed: sel.seed });
      lab.setRelease({ key, value });
      const last = Math.max(...[value.result.control, value.result.haunted].flatMap((u) => (u.snapshots ?? []).map((s) => s.t)), 1);
      play(last + 300);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const View = VIEWS[app.id]!;
  const hauntedClient = preset.clients?.[0] ?? app.journeys[app.defaultJourney]!.clients[0]!;
  const violations = rel?.result.haunted.invariants.filter((i) => i.status === "fail") ?? [];
  const firstV = rel?.result.haunted.firstViolationAt;
  const showClaim = rel && violations.length > 0 && (firstV === undefined || t >= firstV);

  return (
    <section>
      <h1>Release a ghost into two universes</h1>
      <p className="lede">
        Same seed, same user actions, same starting data. One universe gets a healthy network; the other is haunted by a real (or clearly labelled synthetic) network
        experience, placed at the moment that hurts. Deterministic invariants, not screenshots, decide who survived.
      </p>
      <Guide released={!!rel} exorcised={!!lab.exorcism} />

      <div className="panel row" style={{ alignItems: "flex-end" }}>
        <div className="field">
          <label htmlFor="app">App</label>
          <select id="app" value={sel.appId} onChange={(e) => lab.setSel({ appId: e.target.value })}>
            {APPS.map((a) => <option key={a.id} value={a.id}>{a.title} — {a.tagline}</option>)}
          </select>
        </div>
        <div className="field" style={{ maxWidth: 170 }}>
          <label htmlFor="variant">Variant</label>
          <select id="variant" value={sel.variant} onChange={(e) => lab.setSel({ variant: e.target.value as "vulnerable" | "fixed" })}>
            <option value="vulnerable">vulnerable</option>
            <option value="fixed">fixed</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="ghost">Ghost</label>
          <select id="ghost" value={sel.ghostId} onChange={(e) => lab.setSel({ ghostId: e.target.value })}>
            {lab.ghosts.map((g) => (
              <option key={g.id} value={g.id}>
                {SPECIES_LABEL[g.species ?? "shapeshifter"]} ({g.provenance.kind.toUpperCase()}) — {g.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="preset">Strike</label>
          <select id="preset" value={preset.id} onChange={(e) => lab.setSel({ presetId: e.target.value })}>
            {app.anchorPresets.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </div>
        <button className="btn primary" onClick={doRelease} disabled={busy || !ghost} aria-busy={busy}>{busy ? "Releasing…" : "Release"}</button>
      </div>
      {ghost && (
        <p className="small muted" style={{ marginTop: 8 }}>
          <ProvenanceBadge p={ghost.provenance} /> &nbsp;{ghost.name}. The ghost plays from journey start; its longest inferred outage strikes {preset.label}.
          {ghost.provenance.kind === "synthetic" && " Synthetic specimens are generated models, not measurements."}
        </p>
      )}
      {error && <p className="error">{error}</p>}

      {!rel && !busy && <div className="empty" style={{ marginTop: 20 }}>Press <b>Release</b>. The default is GhostCart's checkout with a phantom response on <code>POST /orders</code>.</div>}

      {rel && (
        <>
          <div className="grid2" style={{ marginTop: 20 }}>
            {(["control", "haunted"] as const).map((which) => {
              const u = rel.result[which];
              const snap = snapAt(u.snapshots, t);
              const failedNow = which === "haunted" && u.verdict === "fail" && firstV !== undefined && t >= firstV;
              return (
                <article key={which} className={`frame universe ${which === "haunted" ? "haunted" : ""} ${failedNow ? "failed pulse-once" : ""}`} aria-label={`${which} universe`}>
                  <div className="inner">
                  <header>
                    <b>{which === "control" ? "Healthy universe" : "Haunted universe"}</b>
                    <span className="row" style={{ gap: 8 }}>
                      <span className="mono small muted">{sel.variant}</span>
                      {t >= domain[1] - 301 && <Verdict u={u} />}
                    </span>
                  </header>
                  <div className="body">{snap ? <View server={snap.server} clients={snap.clients} /> : null}</div>
                  </div>
                </article>
              );
            })}
          </div>

          <div className="panel timeline">
            <div className="row" style={{ justifyContent: "space-between" }}>
              <h3 style={{ margin: 0 }}>Shared timeline · virtual time {Math.round(t)} ms</h3>
              <div className="legend"><span>● sent</span><span style={{ color: "var(--spectre)" }}>◆ committed</span><span style={{ color: "var(--blood)" }}>✕ dropped / phantom</span><span style={{ color: "var(--ectoplasm)" }}>✓ delivered</span><span><i style={{ background: "rgba(155,140,255,.5)" }} />inferred outage</span></div>
            </div>
            <div className="small muted" style={{ margin: "8px 0 2px" }}>Haunted network ({hauntedClient})</div>
            {ghost && <Waveform label="Haunted network condition over virtual time" domain={domain} cursor={t} segments={hauntedSegments(rel.haunting, rel.result.haunted.impairments, ghost, hauntedClient, domain, app.variants.vulnerable.baselineLatencyMs)}>
              {firstV !== undefined && <line x1={(firstV / domain[1]) * 1000} x2={(firstV / domain[1]) * 1000} y1="0" y2="64" stroke="#ff5d6c" strokeWidth="2" vectorEffect="non-scaling-stroke" />}
            </Waveform>}
            <div className="small muted" style={{ margin: "8px 0 0" }}>Requests · healthy</div>
            <LifecycleRow label="Healthy universe requests" records={rel.result.control.lifecycle.filter((r) => r.sentAt <= t)} domain={domain} />
            <div className="small muted">Requests · haunted</div>
            <LifecycleRow label="Haunted universe requests" records={rel.result.haunted.lifecycle.filter((r) => r.sentAt <= t)} domain={domain} />
            <div className="batbar">
              <input className="scrub" type="range" min={0} max={domain[1]} step={1} value={t} style={{ ["--pct" as string]: `${(t / domain[1]) * 100}%` }} onChange={(e) => { cancelAnimationFrame(raf.current); setT(Number(e.target.value)); }} aria-label="Scrub virtual time" aria-valuetext={`${Math.round(t)} milliseconds of virtual time`} />
            </div>
            <div className="small muted mono">
              {rel.result.haunted.lifecycle.filter((r) => r.outcome !== "delivered").map((r) => `#${r.id} ${r.route}: ${r.outcome}`).join(" · ") || "no request was dropped"} · engine time {rel.ms.toFixed(1)} ms in this browser
            </div>
          </div>

          {showClaim && violations.map((v) => (
            <div key={v.id} className="dialogue" role="alert">
              <div className="portrait frame">
                <span className="tiny"><Pumpkin size={22} /></span>
                <div className="inner"><CuteGhost size={64} className="drift" /></div>
              </div>
              <div className="box pulse-once">
                <span className="nametag">The app says</span>
                <div className="says">“{v.violation?.claim ?? "—"}”</div>
                <div className="evidence"><span className="k">Evidence · {v.id}</span>{v.violation?.evidence ?? v.violation?.message}</div>
                <span className="next" aria-hidden="true" />
              </div>
            </div>
          ))}
          {t >= domain[1] - 301 && violations.length === 0 && (
            <div className="panel" style={{ marginTop: 16, borderColor: "var(--ectoplasm)" }}>
              <b style={{ color: "var(--ectoplasm)" }}>Warded.</b> Every invariant held in the haunted universe{rel.result.haunted.verdict === "unarmed" ? " — but part of the haunting never fired, so this run is not counted as a pass" : ""}.
            </div>
          )}

          <div className="grid2" style={{ marginTop: 16 }}>
            <div className="panel">
              <h3>Invariants (haunted)</h3>
              {rel.result.haunted.invariants.map((i) => (
                <div key={i.id} className="row small" style={{ justifyContent: "space-between", padding: "4px 0" }}>
                  <span><code>{i.id}</code> {i.description}{i.eventual ? " (eventual)" : ""}</span>
                  <span className={`badge ${i.status}`}>{i.status}</span>
                </div>
              ))}
            </div>
            <div className="panel">
              <h3>Divergences (not failures on their own)</h3>
              {rel.result.divergences.length === 0 ? <p className="small muted">The universes ended in the same state.</p> : (
                <ul className="small mono" style={{ margin: 0, paddingLeft: 16, maxHeight: 160, overflow: "auto" }}>
                  {rel.result.divergences.slice(0, 12).map((d) => <li key={d.path}>{d.path}: {JSON.stringify(d.control)} → {JSON.stringify(d.haunted)}</li>)}
                </ul>
              )}
            </div>
          </div>

          {sel.variant === "vulnerable" && violations.length > 0 && (
            <div className="row" style={{ marginTop: 20 }}>
              <a className="btn primary" href="#/chamber" style={{ textDecoration: "none" }}>Exorcise this haunting →</a>
              <span className="small muted">Shrink it to the smallest haunting that still breaks {app.title}, then map where it breaks.</span>
            </div>
          )}
        </>
      )}
    </section>
  );
}
