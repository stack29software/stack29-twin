const latch = `IF StartPressed AND Permitted THEN
  RunMotor := TRUE;
END_IF;
IF StopPressed OR NOT Permitted THEN
  RunMotor := FALSE;
END_IF;
Green := RunMotor;`;

export const lessons = [
  {
    title: "Light the tower",
    brief:
      "A PLC reads inputs and writes outputs on every scan. Use := to assign TRUE to the green lamp. End each statement with a semicolon.",
    goal: "Download your edit. Look for green on the tower with the belt stopped.",
    start: "Green := FALSE;",
    answer: "Green := TRUE;",
  },
  {
    title: "Latch a start command",
    brief:
      "StartPressed is a short pulse. RunMotor remembers its value between scans. Set it on Start, then clear it on Stop or loss of permission. The last assignment wins.",
    goal: "Download, press Start, let the belt run, then press Stop and wait for standstill.",
    start: latch.replace(
      "RunMotor := TRUE;",
      "RunMotor := FALSE;  (* change me *)",
    ),
    answer: latch,
  },
  {
    title: "Set the belt speed",
    brief:
      "The drive takes a percentage of the requested speed. Use an integer from 0 to 100. Compare reference and actual speed as the motor ramps up.",
    goal: "Run at 50% of demand until actual speed settles.",
    start: "SpeedPercent := 100;\n" + latch,
    answer: "SpeedPercent := 50;\n" + latch,
  },
  {
    title: "Time a flashing lamp",
    brief:
      "The rack advances by 10 ms per distinct image. MOD gives the remainder after division. Count 100 scans for one second and energise amber for the first 50.",
    goal: "Make amber flash while stopped. Watch for two on/off cycles.",
    start: "ScanCount := (ScanCount + 1) MOD 100;\nAmber := ScanCount < 0;",
    answer: "ScanCount := (ScanCount + 1) MOD 100;\nAmber := ScanCount < 50;",
  },
] as const;

export type Observation = {
  time: number;
  green: boolean;
  amber: boolean;
  speed: number;
  demand: number;
  reference: number;
  enabled: boolean;
};
export function checkpoint(index: number) {
  let moving = false,
    toggles = 0,
    previous: boolean | undefined,
    last = 0,
    stable = 0;
  return (sample: Observation) => {
    const { time, green, amber, speed, demand, reference, enabled } = sample;
    if (index === 0) return green && speed === 0 && !enabled;
    if (index === 1) {
      if (enabled && speed > 0.05 && green) moving = true;
      return moving && !enabled && !green && speed === 0;
    }
    if (index === 2) {
      if (
        !enabled ||
        demand <= 0 ||
        Math.abs(reference - demand / 2) > 0.000002 ||
        Math.abs(speed - reference) > 0.001
      ) {
        stable = time;
        return false;
      }
      return time - stable > 0.35;
    }
    if (previous !== amber) {
      const duration = time - last;
      toggles =
        previous !== undefined &&
        duration >= 0.32 &&
        duration <= 0.68 &&
        !enabled
          ? toggles + 1
          : 0;
      previous = amber;
      last = time;
    }
    return toggles >= 4;
  };
}
