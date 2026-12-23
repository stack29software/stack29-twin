import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const example = readFileSync(new URL(".env.example", import.meta.url), "utf8");
try {
  writeFileSync(
    new URL(".env", import.meta.url),
    example.replaceAll("GENERATE", () => randomBytes(24).toString("hex")),
    { flag: "wx", mode: 0o600 },
  );
  console.log("Created local edge credentials in infrastructure/edge/.env");
} catch (error) {
  if (error.code !== "EEXIST") throw error;
}
