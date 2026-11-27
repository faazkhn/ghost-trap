#!/usr/bin/env node
// stdio MCP server. Logs go to stderr only (stdout carries the protocol).
import { register } from "tsx/esm/api";
register();
const { serveStdio } = await import("../src/server.ts");
await serveStdio();
