#!/usr/bin/env node
// Runs the TypeScript sources directly (tsx), so configs can be written in TypeScript too.
import { register } from "tsx/esm/api";
register();
const { main } = await import("../src/cli.ts");
await main();
