export type Point = [number, number, number];
export interface Dimensions {
  length: number;
  beltWidth: number;
  surface: number;
  drumRadius: number;
  beltThickness: number;
  rail: number;
  footHeight: number;
  cabinet: Point;
}
export const dimensions: Dimensions = {
  length: 4,
  beltWidth: 0.6,
  surface: 0.9,
  drumRadius: 0.071,
  beltThickness: 0.004,
  rail: 0.045,
  footHeight: 0.104,
  cabinet: [0.72, 1.58, 0.395],
};
export function layout(d: Dimensions) {
  const { length, beltWidth, surface, drumRadius, beltThickness, rail } = d;
  const radius = drumRadius + beltThickness;
  const end = length / 2 - radius,
    axis = surface - radius,
    side = beltWidth / 2 + 0.038;
  const frameTop = axis + 0.045,
    base = axis - 0.045;
  const cabinetAngle = 0.31;
  const trayZ = side - 0.088,
    trayY = base - 0.116;
  const stations = [-1, 0, 1].map((i) => i * (end - 0.27));
  const sensors = [-0.47, 0.64].map((i) => i * end);
  const parcels: { center: Point; size: Point }[] = [
    [0.45, 0.305, 0.35],
    [0.52, 0.37, 0.39],
    [0.395, 0.27, 0.32],
  ].map(([w, h, b], i) => ({
    center: [
      [sensors[0], 0.065 * end, sensors[1] - 0.305][i],
      surface + h / 2,
      0,
    ],
    size: [w, h, b],
  }));
  const drive: Point = [end, axis, side + rail / 2 + 0.047];
  const enclosure: Point = [-length / 2 - 0.11, 0, side + 0.82];
  return {
    ...d,
    radius,
    end,
    axis,
    side,
    frameTop,
    base,
    trayZ,
    trayY,
    cabinetAngle,
    stations,
    sensors,
    parcels,
    drive,
    enclosure,
  };
}
export type Layout = ReturnType<typeof layout>;
export const machine = layout(dimensions);
export const presets = {
  low: { dpr: 1, shadow: 512 },
  medium: { dpr: 1.5, shadow: 2048 },
  high: { dpr: 2, shadow: 4096 },
};
export type Quality = keyof typeof presets;
