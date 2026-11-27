import { describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "./server.js";

async function connect() {
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0" });
  await Promise.all([createServer().connect(a), client.connect(b)]);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = (await client.callTool({ name, arguments: args })) as { content: { text: string }[]; isError?: boolean };
    return { error: !!r.isError, text: r.content[0]!.text, data: r.isError ? undefined : JSON.parse(r.content[0]!.text) };
  };
  return { client, call };
}

describe("ghost-trap MCP server", () => {
  it("exposes the seven tools from the spec", async () => {
    const { client } = await connect();
    const names = (await client.listTools()).tools.map((t) => t.name).sort();
    expect(names).toEqual(["describe_ghost", "exorcise", "get_certificate", "list_ghosts", "release", "sweep", "ward"]);
  });

  it("releases a ghost in the lab with invariant-decided verdicts", async () => {
    const { call } = await connect();
    const list = await call("list_ghosts");
    expect(list.data.some((g: { provenance: string }) => g.provenance === "synthetic")).toBe(true);
    const r = await call("release", { ghost: "tunnel-wraith", app: "ghostcart" });
    expect(r.data.verdict).toEqual({ control: "pass", haunted: "fail" });
    expect(r.data.note).toMatch(/deterministic invariant/);
    const fixed = await call("release", { ghost: "tunnel-wraith", app: "ghostcart", variant: "fixed" });
    expect(fixed.data.verdict.haunted).toBe("pass");
  });

  it("exorcises, writes a certificate, and wards it", async () => {
    const { call } = await connect();
    const out = join(mkdtempSync(join(tmpdir(), "gt-mcp-")), "cert.json");
    const ex = await call("exorcise", { app: "ghostcart", out });
    expect(ex.data.reproduction.failures).toBeGreaterThan(0);
    expect((await call("get_certificate", { path: out })).data.invariant.id).toBe(ex.data.invariantId);
    expect((await call("ward", { path: out, variant: "fixed" })).data.returned).toBe(false);
    expect((await call("ward", { path: out, variant: "vulnerable" })).data.returned).toBe(true);
  });

  it("reports errors as tool errors, not crashes", async () => {
    const { call } = await connect();
    const r = await call("describe_ghost", { ghost: "no-such-ghost" });
    expect(r.error).toBe(true);
    expect(r.text).toMatch(/no ghost/);
  });
});
