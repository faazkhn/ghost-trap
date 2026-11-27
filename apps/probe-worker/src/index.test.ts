import { describe, expect, it } from "vitest";
import worker, { MAX_BYTES } from "./index.js";

const env = { LAB_ORIGINS: "http://localhost:5173" };
const call = (path: string, init?: RequestInit) => worker.fetch(new Request(`https://probe.test${path}`, init), env);

describe("probe worker", () => {
  it("/ping is tiny, uncached and CORS-enabled for the lab origin", async () => {
    const r = await call("/ping", { headers: { Origin: "http://localhost:5173" } });
    expect(await r.text()).toBe("ok");
    expect(r.headers.get("Cache-Control")).toBe("no-store");
    expect(r.headers.get("Access-Control-Allow-Origin")).toBe("http://localhost:5173");
  });
  it("does not grant CORS to other origins", async () => {
    const r = await call("/ping", { headers: { Origin: "https://evil.example" } });
    expect(r.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });
  it("/down returns exactly N bytes and caps N", async () => {
    expect((await (await call("/down?bytes=65536")).arrayBuffer()).byteLength).toBe(65536);
    expect((await call(`/down?bytes=${MAX_BYTES + 1}`)).status).toBe(400);
    expect((await call("/down?bytes=-1")).status).toBe(400);
  });
  it("/up accepts and discards up to 256 KiB", async () => {
    const ok = await call("/up", { method: "POST", body: new Uint8Array(32 * 1024) });
    expect(await ok.json()).toEqual({ received: 32 * 1024 });
    expect((await call("/up", { method: "POST", body: new Uint8Array(MAX_BYTES + 1) })).status).toBe(413);
  });
  it("answers preflight and 404s everything else", async () => {
    expect((await call("/ping", { method: "OPTIONS", headers: { Origin: "http://localhost:5173" } })).status).toBe(204);
    expect((await call("/admin")).status).toBe(404);
  });
});
