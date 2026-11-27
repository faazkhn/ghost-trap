// Node-side loader for ghostatlas specimens (the lab uses import.meta.glob instead).
import { readdirSync, readFileSync } from "node:fs";
import { parseGhost, type Ghost } from "@ghost-trap/ghost-format";
import { ghostcart } from "@ghost-trap/ghostcart";
import { ghostdocs } from "@ghost-trap/ghostdocs";
import { ghostchat } from "@ghost-trap/ghostchat";

export const SPECIMEN_DIR = new URL("../../ghostatlas/specimens/", import.meta.url);

export function loadSpecimens(): Record<string, Ghost> {
  const out: Record<string, Ghost> = {};
  for (const f of readdirSync(SPECIMEN_DIR).filter((f) => f.endsWith(".ghost")).sort()) {
    const r = parseGhost(readFileSync(new URL(f, SPECIMEN_DIR), "utf8"));
    if (!r.ok) throw new Error(`${f}: ${r.errors.map((e) => `${e.path}: ${e.message}`).join("; ")}`);
    out[r.value.id] = r.value;
  }
  return out;
}

export const BENCH_APPS = [ghostcart, ghostdocs, ghostchat];
