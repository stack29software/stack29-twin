import { defineConfig, type Connect } from "vite";
import { readFileSync, existsSync } from "node:fs";
import { parseEnv } from "node:util";
import react from "@vitejs/plugin-react";
import { studio } from "./infrastructure/openplc/studio";

// Read on demand so local credentials never become VITE_* build constants.
function localEdge(
  { middlewares }: { middlewares: Connect.Server },
  development = false,
) {
  for (const service of [
    "edge",
    "plc",
    "monitor",
    ...(development ? ["studio"] : []),
  ])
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
      if (service === "studio") return studio(req, res);
      const path =
        service === "plc"
          ? "infrastructure/openplc/.env"
          : "infrastructure/edge/.env";
      const env = existsSync(path) ? parseEnv(readFileSync(path, "utf8")) : {};
      if (service === "monitor") {
        const plcPath = "infrastructure/openplc/.env";
        const plc = existsSync(plcPath)
          ? parseEnv(readFileSync(plcPath, "utf8"))
          : {};
        const editorPort = Number(env.EDITOR_PORT || 1880);
        const reachable = async (port: number, path: string) => {
          if (!Number.isInteger(port) || port < 1 || port > 65535) return false;
          try {
            const response = await fetch("http://127.0.0.1:" + port + path, {
              method: "HEAD",
              redirect: "manual",
              signal: AbortSignal.timeout(1250),
            });
            return response.ok;
          } catch {
            return false;
          }
        };
        const [editor, plcReady] = await Promise.all([
          reachable(editorPort, "/"),
          !!plc.PLC_TOKEN &&
            reachable(
              Number(process.env.PLC_PORT || plc.PLC_PORT || 9082),
              "/health",
            ),
        ]);
        res.writeHead(200, {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        });
        res.end(
          JSON.stringify({ editorPort: editor ? editorPort : null, plcReady }),
        );
        return;
      }
      res.writeHead(200, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(
        JSON.stringify(
          service === "plc"
            ? {
                token: env.PLC_TOKEN,
                port: Number(process.env.PLC_PORT || env.PLC_PORT || 9082),
              }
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
      configureServer: (server) => localEdge(server, true),
      configurePreviewServer: localEdge,
    },
  ],
});
