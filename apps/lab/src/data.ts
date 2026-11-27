import { parseGhost, type Ghost } from "@ghost-trap/ghost-format";
import type { BenchApp } from "@ghost-trap/engine";
import { ghostcart } from "@ghost-trap/ghostcart";
import { ghostdocs } from "@ghost-trap/ghostdocs";
import { ghostchat } from "@ghost-trap/ghostchat";
import { get, set, keys, del } from "idb-keyval";

export const APPS: BenchApp[] = [ghostcart, ghostdocs, ghostchat];
export const appById = (id: string): BenchApp => {
  const a = APPS.find((x) => x.id === id);
  if (!a) throw new Error(`unknown app ${id}`);
  return a;
};

const raw = import.meta.glob("../../../ghostatlas/specimens/*.ghost", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

/** Committed GhostAtlas specimens. Invalid files are reported, never silently shown. */
export const ATLAS: { ghosts: Ghost[]; errors: string[] } = (() => {
  const ghosts: Ghost[] = [];
  const errors: string[] = [];
  for (const [path, text] of Object.entries(raw).sort()) {
    const r = parseGhost(text);
    if (r.ok) ghosts.push(r.value);
    else errors.push(`${path.split("/").pop()}: ${r.errors.map((e) => `${e.path} ${e.message}`).join("; ")}`);
  }
  // Real captures first: they are the point of GhostAtlas.
  const rank = { captured: 0, mutated: 1, synthetic: 2 } as const;
  ghosts.sort((a, b) => rank[a.provenance.kind] - rank[b.provenance.kind] || a.id.localeCompare(b.id));
  return { ghosts, errors };
})();

// Captures made in this browser (Trapper). IndexedDB can be unavailable (private mode): degrade to none.
const PREFIX = "ghost:";
export async function loadLocalGhosts(): Promise<Ghost[]> {
  try {
    const ks = (await keys()).filter((k): k is string => typeof k === "string" && k.startsWith(PREFIX));
    const out: Ghost[] = [];
    for (const k of ks) {
      const r = parseGhost(await get(k));
      if (r.ok) out.push(r.value);
    }
    return out;
  } catch {
    return [];
  }
}
export async function saveLocalGhost(g: Ghost): Promise<boolean> {
  try {
    await set(PREFIX + g.id, g);
    return true;
  } catch {
    return false;
  }
}
export async function deleteLocalGhost(id: string): Promise<void> {
  try {
    await del(PREFIX + id);
  } catch {
    /* storage unavailable: nothing stored to delete */
  }
}

export function download(name: string, text: string, type = "application/json") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const SPECIES_LABEL: Record<string, string> = {
  "tunnel-wraith": "Tunnel Wraith",
  "elevator-banshee": "Elevator Banshee",
  "stadium-poltergeist": "Stadium Poltergeist",
  "basement-shade": "Basement Shade",
  "cafe-revenant": "Café Revenant",
  shapeshifter: "Shapeshifter",
};
