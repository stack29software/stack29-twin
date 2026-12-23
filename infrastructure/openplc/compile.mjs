import { compile, loadStlibFromBuffer } from "strucpp";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, cpSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { expand } from "./templates.ts";
import { editorProject, saveProject } from "./editor.mjs";

process.chdir(import.meta.dirname);
try {
  writeFileSync(".env.engineer", randomBytes(20).toString("hex"), {
    flag: "wx",
    mode: 0o600,
  });
} catch (e) {
  if (e.code !== "EEXIST") throw e;
}
const root = dirname(
  fileURLToPath(import.meta.resolve("strucpp/package.json")),
);
const libs = ["iec-standard-fb", "iec-std-functions"].map((name) =>
  loadStlibFromBuffer(readFileSync(join(root, "libs", name + ".stlib"))),
);
const action = process.argv[2];
const source = action
  ? readFileSync(0, "utf8")
  : expand(
      readFileSync("blocks.st", "utf8") +
        "\n" +
        readFileSync("cell.st", "utf8"),
    );
const result = compile(source, {
  debug: true,
  headerFileName: "generated.hpp",
  libraries: libs,
});
if (!result.success || !result.debugTableCpp) {
  for (const e of result.errors.slice(0, 4))
    console.error("Line " + e.line + " · " + e.message);
  process.exit(1);
}
const files = Object.create(null);
for (const f of result.cppFiles) {
  if (!/^[A-Za-z0-9_.-]+\.cpp$/.test(f.name))
    throw Error("Invalid program name");
  files[f.name] = f.content;
}
files["generated_debug.cpp"] = result.debugTableCpp;
files["generated.hpp"] = result.headerCode;
files["defines.h"] =
  '#pragma once\n#define PROGRAM_MD5 "' +
  createHash("md5").update(source).digest("hex") +
  '"\n';
const include = join(root, "src/runtime/include");
if (action) {
  if (action === "download") {
    const { download } = await import("./upload.mjs");
    try {
      await download(files, include);
    } catch (error) {
      console.error(error.message);
      process.exit(1);
    }
  }
  process.exit(0);
}
mkdirSync("generated/program", { recursive: true });
for (const [name, value] of Object.entries(files))
  writeFileSync("generated/program/" + name, value);
writeFileSync("generated/expanded.st", source);
for (const practice of [false, true]) {
  const project = editorProject(source, practice);
  saveProject(project, join("generated/editor", project.name));
}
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
