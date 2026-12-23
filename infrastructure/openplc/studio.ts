import type { IncomingMessage, ServerResponse } from "node:http";
import { readFileSync, statSync } from "node:fs";
import { execFile } from "node:child_process";
import { timingSafeEqual } from "node:crypto";
import { parseEnv } from "node:util";

const dir = "infrastructure/openplc/";
let busy = false;

// Called only after Vite checks loopback, origin and method. The random access
// code is separate from the native runtime password and expires after 8 hours.
function authorised(code: string | undefined) {
  try {
    const path = dir + ".env.studio";
    if (
      !code ||
      !/^[a-f0-9]{16}$/.test(code) ||
      Date.now() - statSync(path).mtimeMs > 8 * 3600_000
    )
      return false;
    return timingSafeEqual(Buffer.from(code), readFileSync(path));
  } catch {
    return false;
  }
}
export async function studio(req: IncomingMessage, res: ServerResponse) {
  function end(status: number, message: string) {
    res
      .writeHead(status, {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      })
      .end(message);
  }
  if (!authorised(req.headers.authorization?.replace(/^Bearer /, "")))
    return end(403, "Run pnpm plc:studio and enter the current local code.");
  const action = req.headers["x-plc-action"];
  if (action !== "check" && action !== "download" && action !== "editor")
    return end(400, "Unknown operation.");
  if (busy) return end(409, "A PLC build is already in progress.");
  const length = Number(req.headers["content-length"]);
  if (!Number.isInteger(length) || length < 1 || length > 96000)
    return end(413, "Use 1–96,000 bytes of Structured Text.");
  busy = true;
  try {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk);
    const config = parseEnv(readFileSync(dir + ".env", "utf8"));
    const args =
      action === "editor"
        ? [
            dir + "manage.mjs",
            "editor",
            Buffer.concat(chunks).toString() === "new" ? "new" : "starter",
          ]
        : [dir + "compile.mjs", action];
    await new Promise<void>((resolve) => {
      const child = execFile(
        process.execPath,
        ["--max-old-space-size=384", ...args],
        {
          env: {
            ...process.env,
            PLC_PORT: process.env.PLC_PORT || config.PLC_PORT || "9082",
            PLC_API_PORT:
              process.env.PLC_API_PORT || config.PLC_API_PORT || "8443",
          },
          windowsHide: true,
          timeout: action === "check" ? 15000 : 75000,
          maxBuffer: 32000,
        },
        (error, out, err) => {
          if (action === "editor") {
            end(
              error ? 503 : 200,
              error
                ? "Run pnpm plc:build and check OPENPLC_EDITOR."
                : out.trim(),
            );
            resolve();
            return;
          }
          if (error)
            end(
              422,
              error.killed
                ? "Compiler timed out. Check the rack before retrying."
                : err.startsWith("file:") || err.startsWith("node:")
                  ? "Compiler unavailable. Check your source and run pnpm plc:up."
                  : err.trim().slice(0, 500) || "Compilation failed.",
            );
          else
            end(
              200,
              action === "check"
                ? "Structured Text passed."
                : "Program started. Reconnecting to the rack…",
            );
          resolve();
        },
      );
      child.stdin?.on("error", () => {}).end(Buffer.concat(chunks));
    });
  } catch {
    end(503, "Run pnpm plc:up to prepare the engineering tools.");
  } finally {
    busy = false;
  }
}
