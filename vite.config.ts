import { defineConfig, type Connect } from "vite";
import { readFileSync, existsSync } from "node:fs";
import { parseEnv } from "node:util";
import react from "@vitejs/plugin-react";

// Read on demand so local credentials never become VITE_* build constants.
function localEdge({ middlewares }: { middlewares: Connect.Server }) {
  for (const service of ["edge", "plc", "monitor"])
    middlewares.use("/__" + service, async (req, res) => {
      const host = req.headers.host ?? "";
      if (
        req.method !== "POST" ||
        !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) ||
        req.headers.origin !== "http://" + host ||
        req.headers["sec-fetch-site"] !== "same-origin" ||
        !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
          req.socket.remoteAddress ?? "",
        )
      ) {
        res.writeHead(403).end();
        return;
      }
      const path =
        service === "plc"
          ? "infrastructure/openplc/.env"
          : "infrastructure/edge/.env";
      const env = existsSync(path) ? parseEnv(readFileSync(path, "utf8")) : {};
      if (service === "monitor") {
        const port = Number(env.EDITOR_PORT || 1880);
        try {
          const editor = await fetch("http://127.0.0.1:" + port + "/", {
            method: "HEAD",
            redirect: "manual",
            signal: AbortSignal.timeout(1250),
          });
          res.writeHead(editor.status < 500 ? 204 : 503).end();
        } catch {
          res.writeHead(503).end();
        }
        return;
      }
      res.writeHead(200, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(
        JSON.stringify(
          service === "plc"
            ? { token: env.PLC_TOKEN, port: Number(env.PLC_PORT || 9082) }
            : {
                password: env.PUBLISH_PASSWORD,
                broker:
                  env.WS_URL ??
                  "ws://127.0.0.1:" + (env.WS_PORT || 9001) + "/mqtt",
              },
        ),
      );
    });
}
export default defineConfig({
  base: "./",
  optimizeDeps: { include: ["mqtt"] },
  plugins: [
    react(),
    {
      name: "local-edge",
      configureServer: localEdge,
      configurePreviewServer: localEdge,
    },
  ],
});
