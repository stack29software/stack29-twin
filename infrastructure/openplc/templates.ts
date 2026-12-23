import { machine } from "../../src/config.ts";
const g = machine.tracking;
const counts = (x: number) => Math.round(x / g.encoder.metresPerCount);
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

export function expand(source: string) {
  return source
    .replace("(*LOCATION_MAP*)", mapped)
    .replace(
      "(*GEOMETRY*)",
      symbols +
        "\nmetresPerCount : LREAL := " +
        g.encoder.metresPerCount.toFixed(16) +
        ";",
    );
}

export function workshop(template: string, body: string) {
  return expand(template).replace("(*LOGIC*)", () => body);
}
