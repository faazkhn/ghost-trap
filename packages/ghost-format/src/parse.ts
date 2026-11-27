import type { z } from "zod";
import { GhostSchema, type Ghost, type GhostError, type Result } from "./schema.js";

export function zodErrors(err: z.ZodError): GhostError[] {
  return err.issues.map((i) => ({ path: i.path.length ? i.path.join(".") : "$", message: i.message }));
}

/** Parse a `.ghost` file (string) or an already-decoded value. Never throws. */
export function parseGhost(input: unknown): Result<Ghost, GhostError[]> {
  let value = input;
  if (typeof input === "string") {
    try {
      value = JSON.parse(input);
    } catch (e) {
      return { ok: false, errors: [{ path: "$", message: `invalid JSON: ${(e as Error).message}` }] };
    }
  }
  const r = GhostSchema.safeParse(value);
  return r.success ? { ok: true, value: r.data } : { ok: false, errors: zodErrors(r.error) };
}
