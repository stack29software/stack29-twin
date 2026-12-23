import { compile, loadStlibFromBuffer } from "strucpp";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, cpSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { machine } from "../../src/config.ts";

process.chdir(import.meta.dirname);
const root = dirname(
  fileURLToPath(import.meta.resolve("strucpp/package.json")),
);
const libs = ["iec-standard-fb", "iec-std-functions"].map((name) =>
  loadStlibFromBuffer(readFileSync(join(root, "libs", name + ".stlib"))),
);
const g = machine.tracking;
const counts = (x) => Math.round(x / g.encoder.metresPerCount);
const constants = {
  toTrigger: counts(g.triggerCentre - g.entryCentre),
  toLens: counts(g.camera - g.entryCentre),
  toReject: counts(g.reject - g.entryCentre),
  toExit: counts(g.outfeedCentre - g.entryCentre),
  releaseOffset: counts(g.releaseCentre - g.entryCentre),
  margin: counts(g.tolerance),
  stopTolerance: counts(g.rejectionTolerance),
  decisionReserve: counts(g.decisionReserve),
  clearDistance: counts(machine.length + machine.pack[0]),
  maxVelocity: Math.round(machine.maxSpeed * 1e6),
  stepMs: Math.round(machine.stepSeconds * 1000),
  ...Object.fromEntries(
    Object.entries(machine.rejectTimeouts).map(([k, t]) => [
      k + "Limit",
      Math.round(t / g.step),
    ]),
  ),
};
const symbols = Object.entries(constants)
  .map(([k, v]) => k + " : DINT := " + v + ";")
  .join("\n");
const mapped = ["I", "Q"]
  .flatMap((area) =>
    Array.from(
      { length: 32 },
      (_, i) => area + i + " AT %" + area + "W" + i + " : UINT;",
    ),
  )
  .join("\n");
const source = readFileSync("cell.st", "utf8")
  .replace("(*LOCATION_MAP*)", mapped)
  .replace(
    "(*GEOMETRY*)",
    symbols +
      "\nmetresPerCount : LREAL := " +
      g.encoder.metresPerCount.toFixed(16) +
      ";",
  );
const result = compile(source, {
  debug: true,
  headerFileName: "generated.hpp",
  libraries: libs,
});
for (const e of result.errors) console.error(e, source.split("\n")[e.line - 1]);
if (!result.success || !result.debugTableCpp) throw Error("PLC compile failed");
mkdirSync("generated/program", { recursive: true });
for (const f of result.cppFiles)
  writeFileSync("generated/program/" + f.name, f.content);
writeFileSync("generated/program/generated_debug.cpp", result.debugTableCpp);
writeFileSync("generated/program/generated.hpp", result.headerCode);
writeFileSync(
  "generated/program/defines.h",
  '#pragma once\n#define PROGRAM_MD5 "' +
    createHash("md5").update(source).digest("hex") +
    '"\n',
);
writeFileSync("generated/expanded.st", source);
cpSync(
  join(root, "src/runtime/include"),
  "generated/program/strucpp_runtime/include",
  { recursive: true },
);
cpSync(
  dirname(fileURLToPath(import.meta.resolve("ws/package.json"))),
  "generated/ws",
  { recursive: true },
);
try {
  writeFileSync(
    ".env",
    "PLC_TOKEN=" + randomBytes(32).toString("hex") + "\nPLC_PORT=9082\n",
    { flag: "wx", mode: 0o600 },
  );
} catch (e) {
  if (e.code !== "EEXIST") throw e;
}
