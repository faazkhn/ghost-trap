import { useState } from "react";
import type { Certificate } from "@ghost-trap/engine";
import { appById, download } from "../data.js";
import { call } from "../rpc.js";
import { anchorText, describeImpairment, selKey, useLab } from "../state.js";
import type { ReplayPair } from "../protocol.js";

export function regressionTest(cert: Certificate): string {
  return `// Exorcism Certificate ${cert.id} — exported by the GHOST TRAP lab.
// Ward: fails if the recorded ghost returns. Keep ${cert.id}.cert.json next to this file.
// Verdicts come from ${cert.app}'s deterministic invariants (${cert.invariant.id}).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCertificate, replayCertificate } from "@ghost-trap/engine";
import { ${cert.app} } from "@ghost-trap/${cert.app}";

const cert = parseCertificate(readFileSync(new URL("./${cert.id}.cert.json", import.meta.url), "utf8"));

describe("ward ${cert.id}: ${cert.invariant.id}", () => {
  it("the minimal haunting no longer breaks the fixed build", async () => {
    if (!cert.ok) throw new Error(cert.errors.join("; "));
    const r = await replayCertificate(cert.value, ${cert.app}.variants.fixed);
    expect(r.verdict).toBe("pass");
  });
});
`;
}

export function CertificateView({ cert }: { cert: Certificate }) {
  return (
    <article className="cert" aria-label="Exorcism Certificate">
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <h2 style={{ margin: 0 }}>EXORCISM CERTIFICATE</h2>
        <span style={{ fontFamily: "var(--mono)" }}>{cert.id}</span>
      </div>
      <p style={{ marginTop: 6 }}>
        <b>{cert.app}</b> ({cert.variant}) · journey <b>{cert.journey.name}</b> · seed {cert.seed} · invariant <b>{cert.invariant.id}</b>: {cert.invariant.description}
      </p>
      <table>
        <tbody>
          <tr><th>Recorded verdict</th><td>{cert.verdict.toUpperCase()} on {cert.variant}</td></tr>
          <tr><th>Ghosts</th><td>{cert.ghosts.map((g) => `${g.id} (${g.provenance.kind}${g.provenance.kind === "mutated" ? `: ${g.provenance.operations.map((o) => o.op).join(" → ")} from ${g.provenance.parents.join(", ")}, seed ${g.provenance.seed}` : g.provenance.kind === "synthetic" ? `, ${g.provenance.generator} seed ${g.provenance.seed}` : ""})`).join("; ")}</td></tr>
          <tr><th>Original haunting</th><td>{cert.haunting.original.map((i, k) => <div key={k}>{describeImpairment(i)}</div>)}</td></tr>
          <tr><th>Minimal haunting</th><td>{cert.haunting.minimal.map((i, k) => <div key={k}><b>{describeImpairment(i)}</b></div>)}</td></tr>
          <tr><th>Anchor</th><td>{cert.haunting.minimal.map((i) => anchorText(i.anchor)).join("; ")}</td></tr>
          {cert.verification.map((v) => (
            <tr key={v.variant}><th>Verification · {v.variant}</th><td>{v.failures} of {v.runs} runs broke {cert.invariant.id}</td></tr>
          ))}
          <tr><th>Journey</th><td>{cert.journey.steps.map((s) => `${s.client}.${s.action}${s.arg !== undefined ? `(${JSON.stringify(s.arg)})` : ""}`).join(" → ")}</td></tr>
        </tbody>
      </table>
      <p className="scope">Scope: {cert.scope}</p>
    </article>
  );
}

export function WardPage() {
  const lab = useLab();
  const { sel } = lab;
  const ghost = lab.ghosts.find((g) => g.id === sel.ghostId);
  const key = selKey({ ...sel, variant: "vulnerable" });
  const ex = lab.exorcism?.key === key ? lab.exorcism.value : undefined;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [replay, setReplay] = useState<ReplayPair>();
  const cert = lab.certificate;

  const build = async () => {
    if (!ex || !ghost) return;
    setBusy(true);
    setError(undefined);
    try {
      const sw = lab.sweep?.key === `${sel.appId}|${sel.ghostId}|${sel.seed}` ? lab.sweep.value : undefined;
      const threshold = sw ? (["vulnerable", "fixed"] as const).map((v) => ({ variant: v, cells: sw[v].cells.map((c) => ({ outageMs: c.outageMs, offsetMs: c.offsetMs, status: c.status, rate: c.rate })) })) : undefined;
      lab.setCertificate(await call({ type: "certificate", appId: sel.appId, ghost, original: ex.original, minimal: ex.minimal, invariantId: ex.invariantId, seed: sel.seed, ...(threshold ? { threshold } : {}) }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const importFile = async (f: File | undefined) => {
    if (!f) return;
    setError(undefined);
    setReplay(undefined);
    try {
      if (f.size > 5_000_000) throw new Error("certificate file is larger than 5 MB");
      let json: unknown;
      try {
        json = JSON.parse(await f.text());
      } catch {
        throw new Error("not a JSON file");
      }
      setReplay(await call({ type: "replay", cert: json }));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <section>
      <h1>Ward</h1>
      <p className="lede">
        Seal an exorcism into a portable, executable incident record: ghosts with lineage, the original and minimal hauntings, the journey, the seed, the invariant and
        verification runs on the vulnerable and fixed builds. Re-import it here, or run it in CI with <code>ghost-trap ward</code>.
      </p>
      {error && <p className="error">{error}</p>}

      <div className="panel row no-print" style={{ justifyContent: "space-between" }}>
        <span className="small muted">{ex ? `Exorcism ready: ${appById(sel.appId).title}, invariant ${ex.invariantId}.` : "Run an exorcism in the Chamber first."}</span>
        <div className="row">
          <button className="btn primary" disabled={!ex || busy} onClick={build}>{busy ? "Verifying…" : "Build certificate"}</button>
          <label className="btn">
            Import certificate…
            <input type="file" accept=".json,application/json" hidden onChange={(e) => void importFile(e.target.files?.[0])} />
          </label>
        </div>
      </div>

      {cert && (
        <div className="stack" style={{ marginTop: 16 }}>
          <div className="row no-print">
            <button className="btn" onClick={() => download(`${cert.id}.cert.json`, JSON.stringify(cert, null, 2))}>Download .cert.json</button>
            <button className="btn" onClick={() => window.print()}>Print</button>
            <button className="btn" onClick={() => download(`${cert.id}.ward.test.ts`, regressionTest(cert), "text/plain")}>Download regression test</button>
          </div>
          <CertificateView cert={cert} />
        </div>
      )}

      {replay && (
        <div className="panel stack" style={{ marginTop: 16 }}>
          <h2 style={{ margin: 0 }}>Imported {replay.cert.id} — replayed in this tab</h2>
          {(["vulnerable", "fixed"] as const).map((v) => (
            <div key={v} className="row small">
              <span className={`badge ${replay[v].verdict}`}>{replay[v].verdict}</span>
              <span>
                {v}: {replay[v].failures}/{replay[v].runs} runs broke <code>{replay.cert.invariant.id}</code>
                {replay.cert.variant === v && ` · recorded verdict ${replay.cert.verdict}: ${replay[v].reproduced ? "reproduced" : "NOT reproduced"}`}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
