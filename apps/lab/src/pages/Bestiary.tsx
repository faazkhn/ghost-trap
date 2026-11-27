import { fingerprint, SPECIES_RULES, type Ghost, type MutationOp } from "@ghost-trap/ghost-format";
import { measureFidelity, mutate, type FidelityReport } from "@ghost-trap/engine";
import { useState } from "react";
import { download, SPECIES_LABEL } from "../data.js";
import { useLab } from "../state.js";
import { ghostSegments, GhostGlyph, ProvenanceBadge, Waveform } from "../components/viz.js";

const MUTATIONS: { label: string; op: MutationOp }[] = [
  { label: "stretch ×1.5", op: { op: "stretch", params: { factor: 1.5 } } },
  { label: "intensify ×2", op: { op: "intensify", params: { factor: 2, spread: 0.5 } } },
  { label: "shift 5 s", op: { op: "shift", params: { ms: 5000 } } },
];

function Lineage({ g, all }: { g: Ghost; all: Ghost[] }) {
  if (g.provenance.kind !== "mutated") return null;
  const p = g.provenance;
  return (
    <div className="small mono muted" aria-label="Lineage">
      {p.parents.map((id) => <span key={id}>{all.some((x) => x.id === id) ? id : `${id} (not loaded)`}</span>).reduce<React.ReactNode[]>((a, x, i) => (i ? [...a, " + ", x] : [x]), [])}
      {p.operations.map((o, i) => <div key={i}>└─ {o.op}({Object.entries(o.params).map(([k, v]) => `${k}=${v}`).join(", ")})</div>)}
      <div>seed {p.seed} · re-derivable from lineage</div>
    </div>
  );
}

export function BestiaryPage() {
  const lab = useLab();
  const [error, setError] = useState<string>();
  const [fidelity, setFidelity] = useState<Record<string, FidelityReport>>({});
  const lookup = (id: string) => lab.ghosts.find((g) => g.id === id);
  return (
    <section>
      <h1>Bestiary</h1>
      <p className="lede">
        Every specimen, classified by what was measured (never by its location label). Provenance is always shown: <span className="badge captured">captured</span> is a real
        application-observed capture, <span className="badge mutated">mutated</span> is derived with full lineage, <span className="badge synthetic">synthetic</span> is a generated model.
      </p>
      {error && <p className="error">{error}</p>}
      {!lab.ghosts.some((g) => g.provenance.kind === "captured") && (
        <div className="empty" style={{ marginBottom: 16 }}>
          No captured specimens yet. GhostAtlas field captures (Pune metro, lifts, basements) land in <code>ghostatlas/specimens/</code>; you can trap your own in <a href="#/trap">Trap</a>.
        </div>
      )}
      <div className="cards">
        {lab.ghosts.map((g) => {
          const f = fingerprint(g);
          const rule = SPECIES_RULES.find((r) => r.species === g.species);
          return (
            <article key={g.id} className="panel specimen">
              <div className="row" style={{ justifyContent: "space-between" }}>
                <div className="row" style={{ gap: 10 }}>
                  <span className="portrait-slot"><GhostGlyph size={40} color={g.provenance.kind === "captured" ? "#c8f7e3" : g.provenance.kind === "mutated" ? "#ffe7a8" : "#fbf6ec"} /></span>
                  <div>
                    <div className="species">{SPECIES_LABEL[g.species ?? "shapeshifter"]}</div>
                    <div className="small muted">{g.name}</div>
                  </div>
                </div>
                <ProvenanceBadge p={g.provenance} />
              </div>
              <Waveform label={`Application-observed one-way latency estimate for ${g.name}`} segments={ghostSegments(g)} domain={[0, g.capture.durationMs]} height={56} />
              <div className="meter" aria-hidden="true">
                <span className="icon"><svg width="18" height="18" viewBox="0 0 24 24"><path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z" fill="#ff8a1f" stroke="#150d2b" strokeWidth="2" /></svg></span>
                <span className="track"><span className="fill" style={{ display: "block", width: `${f.availability * 100}%` }} /></span>
              </div>
              <div className="stats">
                <span>duration <b>{(f.durationMs / 1000).toFixed(1)} s</b></span>
                <span>availability <b>{(f.availability * 100).toFixed(1)}%</b></span>
                <span>longest outage <b>{f.longestOutageMs.toFixed(0)} ms</b></span>
                <span>inferred outages <b>{f.outageCount}</b></span>
                <span>median RTT <b>{f.medianRttMs?.toFixed(0) ?? "—"} ms</b></span>
                <span>p95 RTT <b>{f.p95RttMs?.toFixed(0) ?? "—"} ms</b></span>
                <span>RTT CV <b>{f.rttCv?.toFixed(2) ?? "—"}</b></span>
                <span>median down <b>{f.medianDownKbps?.toFixed(0) ?? "—"} kbps</b></span>
              </div>
              <div className="small muted">
                {g.capture.environment} · {g.capture.connection}{g.capture.location ? ` · ${g.capture.location}` : ""} · probe every {g.capture.probeIntervalMs} ms, timeout {g.capture.timeoutMs} ms
                <br />
                {rule ? `Rule: ${rule.rule}` : "Shapeshifter: matches no single species rule (or several)."}
              </div>
              <Lineage g={g} all={lab.ghosts} />
              {fidelity[g.id] && (() => {
                const fr = fidelity[g.id]!;
                const row = (k: string, a: number | null, b: number | null, unit = "") => <span>{k} <b>{a?.toFixed(0) ?? "—"} → {b?.toFixed(0) ?? "—"}{unit}</b></span>;
                return (
                  <div aria-label="Replay fidelity">
                    <div className="small muted" style={{ marginBottom: 4 }}>Replay fidelity, measured: replayed through the engine to a probe that pings like the Trapper</div>
                    <Waveform label={`Replayed ${g.name} as observed by the fidelity probe`} segments={ghostSegments(fr.replayedGhost)} domain={[0, g.capture.durationMs]} height={40} />
                    <div className="stats" style={{ marginTop: 6 }}>
                      {row("longest outage", fr.captured.longestOutageMs, fr.replayed.longestOutageMs, " ms")}
                      {row("outages", fr.captured.outageCount, fr.replayed.outageCount)}
                      {row("median RTT", fr.captured.medianRttMs, fr.replayed.medianRttMs, " ms")}
                      {row("availability %", fr.captured.availability * 100, fr.replayed.availability * 100)}
                    </div>
                  </div>
                );
              })()}
              <div className="row small">
                {MUTATIONS.map((m) => (
                  <button
                    key={m.label}
                    className="btn"
                    onClick={() => {
                      try {
                        setError(undefined);
                        lab.addGhost(mutate(g, m.op, { seed: 7, lookup }));
                      } catch (e) {
                        setError((e as Error).message);
                      }
                    }}
                  >
                    {m.label}
                  </button>
                ))}
                <button className="btn" onClick={async () => { try { const fr = await measureFidelity(g); setFidelity((m) => ({ ...m, [g.id]: fr })); } catch (e) { setError((e as Error).message); } }}>fidelity</button>
                <button className="btn" onClick={() => download(`${g.id}.ghost`, JSON.stringify(g, null, 1))}>.ghost</button>
                <button className="btn" onClick={() => { lab.setSel({ ghostId: g.id }); location.hash = "#/lab"; }}>Release →</button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
