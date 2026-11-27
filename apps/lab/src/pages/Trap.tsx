import { useEffect, useMemo, useRef, useState } from "react";
import { buildSpecimen, ENVIRONMENTS, fingerprint, trimSpecimen, type Ghost, type RawProbeEvent } from "@ghost-trap/ghost-format";
import { download, saveLocalGhost, SPECIES_LABEL } from "../data.js";
import { useLab } from "../state.js";
import { ghostSegments, GhostGlyph, Waveform, type WaveSeg } from "../components/viz.js";

const INTERVAL = 100;
const TIMEOUT = 1500;
const BASE = (import.meta.env.VITE_PROBE_URL as string | undefined)?.replace(/\/$/, "") || "";

type Pings = Extract<RawProbeEvent, { kind: "ping" }>;

function liveSegments(pings: Pings[], now: number): WaveSeg[] {
  const from = Math.max(0, now - 30_000);
  return pings.filter((p) => p.t >= from).map((p) => ({ from: p.t, to: p.t + INTERVAL, offline: p.rttMs === null || !p.online, latencyMs: (p.rttMs ?? 0) / 2 }));
}

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[s.length >> 1]!;
};

function connectionType(): Ghost["capture"]["connection"] {
  const c = (navigator as Navigator & { connection?: { type?: string } }).connection?.type;
  return c === "wifi" ? "wifi" : c === "cellular" ? "cellular" : "unknown";
}

export function TrapPage() {
  const lab = useLab();
  const [state, setState] = useState<"idle" | "checking" | "recording" | "review">("idle");
  const [error, setError] = useState<string>();
  const [tick, setTick] = useState(0);
  const [sightings, setSightings] = useState<{ t: number; kind: string }[]>([]);
  const [hiddenWarn, setHiddenWarn] = useState(false);
  const events = useRef<RawProbeEvent[]>([]);
  const worker = useRef<Worker>();
  const wake = useRef<{ release(): Promise<void> } | null>(null);
  const started = useRef(0);
  const ghostActive = useRef(false);

  // Review form
  const [captured, setCaptured] = useState<Ghost>();
  const [name, setName] = useState("");
  const [environment, setEnvironment] = useState<Ghost["capture"]["environment"]>("metro");
  const [connection, setConnection] = useState<Ghost["capture"]["connection"]>("unknown");
  const [location, setLocation] = useState("");
  const [trim, setTrim] = useState<[number, number]>([0, 0]);
  const [saved, setSaved] = useState<string>();

  useEffect(() => () => stopRecording(false), []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const on = () => document.hidden && state === "recording" && setHiddenWarn(true);
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, [state]);

  const start = async () => {
    setError(undefined);
    setState("checking");
    // Preflight: a wrong probe URL must fail loudly, not record 404s as round trips.
    try {
      const r = await fetch(`${BASE}/ping?preflight=1`, { cache: "no-store" });
      if (!r.ok || (await r.text()) !== "ok") throw new Error(`status ${r.status}`);
    } catch (e) {
      setState("idle");
      setError(`Probe endpoint ${BASE || window.location.origin}/ping is not reachable (${(e as Error).message}). Set VITE_PROBE_URL to your deployed probe worker (apps/probe-worker).`);
      return;
    }
    events.current = [];
    setSightings([]);
    setHiddenWarn(false);
    try {
      wake.current = (await (navigator as Navigator & { wakeLock?: { request(t: "screen"): Promise<{ release(): Promise<void> }> } }).wakeLock?.request("screen")) ?? null;
    } catch {
      wake.current = null;
    }
    const w = new Worker(new URL("../trap/probe.worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<RawProbeEvent>) => {
      events.current.push(e.data);
      if (e.data.kind !== "ping") return;
      const pings = events.current.filter((x): x is Pings => x.kind === "ping");
      // Ghost emergence: inferred outage ≥ 1000 ms, or an RTT spike ≥ 5× the rolling median.
      let dark = 0;
      for (let i = pings.length - 1; i >= 0 && (pings[i]!.rttMs === null || !pings[i]!.online); i--) dark++;
      const answered = pings.slice(-60).flatMap((p) => (p.rttMs === null ? [] : [p.rttMs]));
      const spike = e.data.rttMs !== null && answered.length > 10 && e.data.rttMs >= 5 * median(answered);
      const emerging = dark * INTERVAL >= 1000 || spike;
      if (emerging && !ghostActive.current) {
        setSightings((s) => [...s, { t: e.data.t, kind: dark * INTERVAL >= 1000 ? "inferred outage" : "RTT spike" }]);
        navigator.vibrate?.(120);
      }
      ghostActive.current = emerging;
    };
    w.postMessage({ type: "start", base: BASE, intervalMs: INTERVAL, timeoutMs: TIMEOUT });
    worker.current = w;
    started.current = performance.now();
    setConnection(connectionType());
    setState("recording");
  };

  useEffect(() => {
    if (state !== "recording") return;
    const id = setInterval(() => setTick((n) => n + 1), 250);
    return () => clearInterval(id);
  }, [state]);

  function stopRecording(review = true) {
    worker.current?.postMessage({ type: "stop" });
    worker.current?.terminate();
    worker.current = undefined;
    void wake.current?.release().catch(() => undefined);
    wake.current = null;
    if (!review) return;
    const stoppedAtMs = performance.now() - started.current;
    const id = `cap-${Math.random().toString(36).slice(2, 10)}`;
    const r = buildSpecimen(events.current, { id, name: "Untitled capture", connection, environment, probeIntervalMs: INTERVAL, timeoutMs: TIMEOUT, stoppedAtMs });
    if (!r.ok) {
      setError(r.errors.map((e) => e.message).join("; "));
      setState("idle");
      return;
    }
    setCaptured(r.value);
    setTrim([0, r.value.capture.durationMs]);
    setName("");
    setSaved(undefined);
    setState("review");
  }

  const final = useMemo(() => {
    if (!captured) return undefined;
    const t = trimSpecimen(captured, trim[0], trim[1]);
    if (!t.ok) return { error: t.errors.map((e) => e.message).join("; ") };
    const g: Ghost = {
      ...t.value,
      name: (name.trim() || `${environment} capture`).slice(0, 120),
      capture: { ...t.value.capture, environment, connection, ...(location.trim() ? { location: location.trim().slice(0, 60) } : {}) },
    };
    if (!location.trim()) delete g.capture.location;
    return { ghost: g };
  }, [captured, trim, name, environment, connection, location]);

  const pings = events.current.filter((x): x is Pings => x.kind === "ping");
  const now = state === "recording" ? performance.now() - started.current : 0;
  void tick;
  const lastSighting = sightings[sightings.length - 1];

  return (
    <section className="trap">
      <h1>Trap a ghost</h1>
      <p className="lede">
        Keep this page open and the screen on, then walk into the metro, a lift or a basement. GHOST TRAP pings a probe every {INTERVAL} ms ({TIMEOUT} ms timeout) and records
        <b> application-observed</b> round-trip time and probe timeouts. It cannot measure packet loss and never records your IP, location or device.
      </p>
      {error && <p className="error">{error}</p>}

      {state !== "review" && (
        <div className="panel stack">
          {state === "recording" ? (
            <>
              <div className="row" style={{ justifyContent: "space-between" }}>
                <span className="row"><span className="recording-dot" aria-hidden="true" /> <b>Recording</b> <span className="mono muted">{(now / 1000).toFixed(1)} s · {pings.length} probes</span></span>
                <span className="small muted">{sightings.length} ghost{sightings.length === 1 ? "" : "s"} sighted</span>
              </div>
              <Waveform label="Live application-observed latency, last 30 seconds" segments={liveSegments(pings, now)} domain={[Math.max(0, now - 30_000), Math.max(30_000, now)]} height={90} />
              <div style={{ minHeight: 70, display: "grid", placeItems: "center" }} aria-live="polite">
                {ghostActive.current && lastSighting ? (
                  <div className="ghost-rise row" key={lastSighting.t}>
                    <GhostGlyph size={56} />
                    <span>A ghost is emerging — <b>{lastSighting.kind}</b></span>
                  </div>
                ) : <span className="small muted">The air is still.</span>}
              </div>
              {hiddenWarn && <p className="small" style={{ color: "var(--omen)" }}>The tab went to the background. Browsers throttle background timers, so that stretch is less reliable.</p>}
              <button className="btn primary rec" onClick={() => stopRecording()}>Stop</button>
            </>
          ) : (
            <>
              <button className="btn primary rec" onClick={start} disabled={state === "checking"}>{state === "checking" ? "Checking probe…" : "Record"}</button>
              <p className="small muted" style={{ margin: 0 }}>Probe: <code>{BASE || "same origin"}</code>. Background tabs are throttled by the OS: keep the screen on (a wake lock is requested).</p>
            </>
          )}
        </div>
      )}

      {state === "review" && captured && (
        <div className="panel stack">
          <h2 style={{ margin: 0 }}>Contain it</h2>
          {final && "ghost" in final && final.ghost ? (
            <>
              <div className="row" style={{ justifyContent: "space-between" }}>
                <span className="species" style={{ fontSize: 20, fontWeight: 700 }}>{SPECIES_LABEL[final.ghost.species ?? "shapeshifter"]}</span>
                <span className="badge captured">captured</span>
              </div>
              <Waveform label="Captured specimen" segments={ghostSegments(final.ghost)} domain={[0, final.ghost.capture.durationMs]} height={64} />
              <div className="stats">
                {(() => {
                  const f = fingerprint(final.ghost);
                  return (
                    <>
                      <span>duration <b>{(f.durationMs / 1000).toFixed(1)} s</b></span>
                      <span>availability <b>{(f.availability * 100).toFixed(1)}%</b></span>
                      <span>longest outage <b>{f.longestOutageMs.toFixed(0)} ms</b></span>
                      <span>inferred outages <b>{f.outageCount}</b></span>
                      <span>median RTT <b>{f.medianRttMs?.toFixed(0) ?? "—"} ms</b></span>
                      <span>p95 RTT <b>{f.p95RttMs?.toFixed(0) ?? "—"} ms</b></span>
                    </>
                  );
                })()}
              </div>
            </>
          ) : (
            <p className="error">{final && "error" in final ? final.error : ""}</p>
          )}
          <div className="row">
            <div className="field"><label htmlFor="tstart">Trim start (s)</label><input id="tstart" type="number" min={0} step={0.1} value={(trim[0] / 1000).toFixed(1)} onChange={(e) => setTrim([Math.max(0, Number(e.target.value) * 1000), trim[1]])} /></div>
            <div className="field"><label htmlFor="tend">Trim end (s)</label><input id="tend" type="number" min={0} step={0.1} value={(trim[1] / 1000).toFixed(1)} onChange={(e) => setTrim([trim[0], Math.min(captured.capture.durationMs, Number(e.target.value) * 1000)])} /></div>
          </div>
          <div className="field"><label htmlFor="gname">Name</label><input id="gname" type="text" maxLength={120} placeholder="e.g. Metro, going underground" value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="row">
            <div className="field">
              <label htmlFor="env">Environment</label>
              <select id="env" value={environment} onChange={(e) => setEnvironment(e.target.value as Ghost["capture"]["environment"])}>{ENVIRONMENTS.map((x) => <option key={x}>{x}</option>)}</select>
            </div>
            <div className="field">
              <label htmlFor="conn">Connection</label>
              <select id="conn" value={connection} onChange={(e) => setConnection(e.target.value as Ghost["capture"]["connection"])}><option>wifi</option><option>cellular</option><option>unknown</option></select>
            </div>
          </div>
          <div className="field"><label htmlFor="loc">Coarse location (optional, ≤ 60 chars, never GPS)</label><input id="loc" type="text" maxLength={60} placeholder="e.g. Pune, metro, underground" value={location} onChange={(e) => setLocation(e.target.value)} /></div>
          {final && "ghost" in final && final.ghost && (
            <div className="row">
              <button className="btn primary" onClick={async () => { const ok = await saveLocalGhost(final.ghost!); lab.addGhost(final.ghost!); setSaved(ok ? "Saved in this browser." : "Browser storage is unavailable; export the file instead."); }}>Save</button>
              <button className="btn" onClick={() => download(`${final.ghost!.id}.ghost`, JSON.stringify(final.ghost))}>Export .ghost</button>
              <button className="btn" onClick={() => { lab.addGhost(final.ghost!); lab.setSel({ ghostId: final.ghost!.id }); window.location.hash = "#/lab"; }}>Release it →</button>
              <button className="btn" onClick={() => { setState("idle"); setCaptured(undefined); }}>Discard</button>
            </div>
          )}
          {saved && <p className="small muted">{saved}</p>}
          <p className="small muted" style={{ margin: 0 }}>Contributing to GhostAtlas: commit the exported file to <code>ghostatlas/specimens/</code> under CC-BY-4.0 (see METHODOLOGY.md).</p>
        </div>
      )}
    </section>
  );
}
