import { defineConfig, type Plugin } from "vite";

const MAX = 256 * 1024;

/** Same-origin probe endpoints for local dev (production uses apps/probe-worker). */
function devProbe(): Plugin {
  return {
    name: "ghost-trap-dev-probe",
    configureServer(server) {
      server.middlewares.use(probeMiddleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(probeMiddleware);
    },
  };
}

function probeMiddleware(req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse, next: () => void) {
  {
    {
        const url = new URL(req.url ?? "/", "http://local");
        if (!["/ping", "/down", "/up"].includes(url.pathname)) return next();
        res.setHeader("Cache-Control", "no-store");
        if (url.pathname === "/ping") return res.end("ok");
        if (url.pathname === "/down") {
          const n = Math.min(MAX, Math.max(0, Number(url.searchParams.get("bytes")) || 0));
          return res.end(Buffer.alloc(n, 7));
        }
        let size = 0;
        req.on("data", (c: Buffer) => (size += c.length));
        req.on("end", () => res.end(JSON.stringify({ received: Math.min(size, MAX) })));
    }
  }
}

export default defineConfig({
  plugins: [devProbe()],
  // Specimens live in ../../ghostatlas; allow the dev server to read them.
  server: { fs: { allow: ["../.."] }, host: true },
  worker: { format: "es" },
  build: { target: "es2022", chunkSizeWarningLimit: 1500 },
});
