// Generates ghost.schema.json from the zod schema (keeps the published contract in sync).
import { writeFileSync } from "node:fs";
import { z } from "zod";
import { GhostSchema } from "../src/schema.js";

const schema = z.toJSONSchema(GhostSchema, { unrepresentable: "any" });
const out = new URL("../ghost.schema.json", import.meta.url);
writeFileSync(out, JSON.stringify({ title: "ghost/1 specimen", ...schema }, null, 2) + "\n");
console.log(`wrote ${out.pathname}`);
