import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { Ghost } from "@ghost-trap/ghost-format";
import type { AnchorSelector, Certificate, ExorcismResult, Impairment } from "@ghost-trap/engine";
import { impairmentMs } from "@ghost-trap/engine";
import { APPS, ATLAS, loadLocalGhosts } from "./data.js";
import type { ReleaseResult, SweepPair } from "./protocol.js";

export interface Selection {
  appId: string;
  variant: "vulnerable" | "fixed";
  ghostId: string;
  presetId: string;
  seed: number;
}
export const selKey = (s: Selection) => `${s.appId}|${s.variant}|${s.ghostId}|${s.presetId}|${s.seed}`;

interface Lab {
  sel: Selection;
  setSel: (p: Partial<Selection>) => void;
  ghosts: Ghost[];
  addGhost: (g: Ghost) => void;
  release?: { key: string; value: ReleaseResult } | undefined;
  setRelease: (r: { key: string; value: ReleaseResult } | undefined) => void;
  exorcism?: { key: string; value: ExorcismResult & { ms: number } } | undefined;
  setExorcism: (r: { key: string; value: ExorcismResult & { ms: number } } | undefined) => void;
  sweep?: { key: string; value: SweepPair } | undefined;
  setSweep: (r: { key: string; value: SweepPair } | undefined) => void;
  certificate?: Certificate | undefined;
  setCertificate: (c: Certificate | undefined) => void;
}
const Ctx = createContext<Lab | null>(null);

export function LabProvider({ children }: { children: React.ReactNode }) {
  const [local, setLocal] = useState<Ghost[]>([]);
  const [session, setSession] = useState<Ghost[]>([]);
  useEffect(() => {
    void loadLocalGhosts().then(setLocal);
  }, []);
  const ghosts = useMemo(() => {
    const seen = new Set<string>();
    return [...local, ...ATLAS.ghosts, ...session].filter((g) => !seen.has(g.id) && seen.add(g.id));
  }, [local, session]);
  const first = APPS[0]!;
  const [sel, setSelState] = useState<Selection>({
    appId: first.id,
    variant: "vulnerable",
    ghostId: ATLAS.ghosts.find((g) => g.species === "tunnel-wraith")?.id ?? ATLAS.ghosts[0]?.id ?? "",
    presetId: first.anchorPresets[0]!.id,
    seed: 1,
  });
  const [release, setRelease] = useState<Lab["release"]>();
  const [exorcism, setExorcism] = useState<Lab["exorcism"]>();
  const [sweep, setSweep] = useState<Lab["sweep"]>();
  const [certificate, setCertificate] = useState<Certificate>();
  const value: Lab = {
    sel,
    setSel: (p) =>
      setSelState((s) => {
        const next = { ...s, ...p };
        if (p.appId && p.appId !== s.appId) next.presetId = APPS.find((a) => a.id === p.appId)!.anchorPresets[0]!.id;
        return next;
      }),
    ghosts,
    addGhost: (g) => {
      setSession((s) => [...s.filter((x) => x.id !== g.id), g]);
      if (g.provenance.kind === "captured") setLocal((s) => [...s.filter((x) => x.id !== g.id), g]);
    },
    release,
    setRelease,
    exorcism,
    setExorcism,
    sweep,
    setSweep,
    certificate,
    setCertificate,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLab(): Lab {
  const v = useContext(Ctx);
  if (!v) throw new Error("useLab outside LabProvider");
  return v;
}

export function anchorText(a: AnchorSelector): string {
  switch (a.type) {
    case "server:commit":
      return `${a.route ?? "a request"} commits`;
    case "request:start":
      return `${a.route ?? "a request"} is sent`;
    case "response:deliver":
      return `${a.route ?? "a"} response arrives`;
    case "mark":
      return `${a.client ? `${a.client}'s ` : ""}"${a.name}" (#${a.occurrence ?? 1})`;
    case "journey:start":
      return "journey start";
  }
}

export function describeImpairment(i: Impairment): string {
  const ms = Math.round(impairmentMs(i));
  const off = Math.round(i.offsetMs);
  const when = i.anchor.type === "journey:start" ? `starting ${off} ms after journey start` : `starting ${Math.abs(off)} ms ${off < 0 ? "before" : "after"} ${anchorText(i.anchor)}`;
  return `${ms} ms of ${i.ghostId}, ${when}${i.clients ? ` · possesses ${i.clients.join(", ")}` : ""}`;
}

export const prefersReducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
