import { execFileSync, spawn } from "node:child_process";
import { randomBytes, X509Certificate } from "node:crypto";
import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

process.chdir(import.meta.dirname);
const action = process.argv[2];
if (action === "up" || action === "trust") {
  if (action === "up") {
    const args = [
      "compose",
      "-f",
      "compose.yaml",
      "--profile",
      "plc",
      "up",
      "-d",
      "--wait",
      "--wait-timeout",
      "45",
    ];
    try {
      execFileSync("docker", args, { stdio: "inherit" });
    } catch {
      // Compose can immediately report the previous bridge's unhealthy state
      // while the new OpenPLC runtime is still initialising its Modbus client.
      console.log("Waiting for the rack to resample the running PLC…");
      await wait(6500);
      execFileSync("docker", args, { stdio: "inherit" });
    }
  }
  const pem = execFileSync("docker", [
    "compose",
    "-f",
    "compose.yaml",
    "exec",
    "-T",
    "openplc",
    "cat",
    "webserver/certOPENPLC.pem",
  ]);
  const cert = new X509Certificate(pem);
  if (!cert.checkIP("127.0.0.1")) throw Error("Unexpected OpenPLC certificate");
  writeFileSync(process.env.PLC_CERT_FILE || ".env.cert", cert.toString());
  console.log(
    "OpenPLC engineering · HTTPS on 127.0.0.1:" +
      (process.env.PLC_API_PORT || 8443),
  );
} else if (action === "studio") {
  if (!existsSync(process.env.PLC_CERT_FILE || ".env.cert"))
    throw Error("Run pnpm plc:up first.");
  const code = randomBytes(8).toString("hex");
  writeFileSync(".env.studio", code, { mode: 0o600 });
  console.log(
    "Open http://127.0.0.1:5173/?controller=openplc&engineering=plcstudio",
  );
  console.log("Local studio code (8 hours, keep private)  " + code);
} else if (action === "editor") {
  const blank = process.argv[3] === "new";
  const name = process.argv[4] || (blank ? "NewCell" : "IC01");
  if (!/^[a-zA-Z][a-zA-Z0-9_-]{0,48}$/.test(name))
    throw Error("Choose a simple project name");
  const path = resolve("workspace", name);
  const template = resolve("generated/editor", blank ? "NewCell" : "IC01");
  if (!existsSync(template)) throw Error("Run pnpm plc:build first.");
  mkdirSync("workspace", { recursive: true });
  if (!existsSync(path))
    cpSync(template, path, {
      recursive: true,
      errorOnExist: true,
      force: false,
    });
  console.log("Open this folder in OpenPLC Editor\n" + path);
  console.log(
    "OpenPLC Runtime v4 · 127.0.0.1 · stack29\nPassword file  " +
      resolve(".env.engineer"),
  );
  const exe = [
    process.env.OPENPLC_EDITOR,
    ...[
      process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "Programs"),
      process.env.ProgramFiles,
    ]
      .filter(Boolean)
      .flatMap((root) =>
        ["OpenPLC Editor", "openplc-editor"].map((dir) =>
          join(root, dir, "OpenPLC Editor.exe"),
        ),
      ),
  ].find((p) => p && existsSync(p));
  if (exe) spawn(exe, [], { detached: true, stdio: "ignore" }).unref();
  else
    console.log(
      "Set OPENPLC_EDITOR to the desktop executable to launch it automatically.",
    );
} else throw Error("Expected up, trust, studio or editor");
