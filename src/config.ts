export type Point = [number, number, number];
export interface Dimensions {
  length: number;
  beltWidth: number;
  surface: number;
  driveDiameter: number;
  returnDiameter: number;
  idlerDiameter: number;
  ratedRPM: number;
  ratedHz: number;
  minHz: number;
  maxHz: number;
  ratio: number;
  accelerationSeconds: number;
  decelerationSeconds: number;
  speedLimit: number;
  speed: number;
  stepSeconds: number;
  productSizes: [Point, Point, Point];
  maxProducts: number;
  spacing: number;
  feedSeconds: number;
  sensorFractions: [number, number];
  beamHeight: number;
  beamRadius: number;
  beltThickness: number;
  rail: number;
  footHeight: number;
  cabinet: Point;
}
export const dimensions: Dimensions = {
  length: 4,
  beltWidth: 0.6,
  surface: 0.9,
  driveDiameter: 0.142,
  returnDiameter: 0.142,
  idlerDiameter: 0.044,
  ratedRPM: 1450,
  ratedHz: 50,
  minHz: 0,
  maxHz: 50,
  ratio: 20,
  accelerationSeconds: 2,
  decelerationSeconds: 1.5,
  speedLimit: 0.54,
  speed: 0.36,
  stepSeconds: 0.01,
  productSizes: [
    [0.45, 0.305, 0.35],
    [0.52, 0.37, 0.39],
    [0.395, 0.27, 0.32],
  ],
  maxProducts: 5,
  spacing: 0.18,
  feedSeconds: 2.75,
  sensorFractions: [-0.47, 0.64],
  beamHeight: 0.138,
  beamRadius: 0.004,
  beltThickness: 0.004,
  rail: 0.045,
  footHeight: 0.104,
  cabinet: [0.72, 1.58, 0.395],
};
export function layout(d: Dimensions) {
  const { length, beltWidth, surface, beltThickness, rail } = d;
  const drumRadius = d.driveDiameter / 2,
    radius = drumRadius + beltThickness;
  const tailRadius = d.returnDiameter / 2 + beltThickness;
  const tailX = -length / 2 + tailRadius;
  const metresPerHz =
    (d.ratedRPM * Math.PI * d.driveDiameter) / (60 * d.ratio * d.ratedHz);
  const limitHz = Math.min(d.maxHz, d.ratedHz, d.speedLimit / metresPerHz);
  const maxSpeed = limitHz * metresPerHz;
  const defaultHz = d.speed / metresPerHz;
  if (!(
    d.minHz >= 0 &&
    d.minHz < limitHz &&
    d.ratedHz > 0 &&
    (defaultHz === 0 || defaultHz >= d.minHz)
  ))
    throw Error("Invalid VFD frequency range");
  const end = length / 2 - radius,
    axis = surface - radius,
    side = beltWidth / 2 + 0.038;
  const frameTop = axis + 0.045,
    base = axis - 0.045;
  const cabinetAngle = 0.31;
  const trayZ = side - 0.088,
    trayY = base - 0.116;
  const returnY = (x: number) =>
    surface -
    2 * (tailRadius + ((radius - tailRadius) * (x - tailX)) / (end - tailX));
  const stations = [-1, 0, 1].map((i) => i * (end - 0.27));
  const sensors = d.sensorFractions.map((i) => i * end);
  const beams = sensors.map((x) => ({
    x,
    y: surface + d.beamHeight,
    halfSpan: side + rail / 2 - 0.024,
    radius: d.beamRadius,
  }));
  const parcels: { center: Point; size: Point }[] = d.productSizes.map(
    ([w, h, b], i) => ({
      center: [
        [sensors[0], 0.065 * end, sensors[1] - 0.305][i],
        surface + h / 2,
        0,
      ],
      size: [w, h, b],
    }),
  );
  const drive: Point = [end, axis, side + rail / 2 + 0.047];
  const enclosure: Point = [-length / 2 - 0.11, 0, side + 0.82];
  return {
    ...d,
    radius,
    drumRadius,
    tailRadius,
    tailX,
    beams,
    maxSpeed,
    limitHz,
    metresPerHz,
    defaultHz,
    end,
    axis,
    side,
    frameTop,
    returnY,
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
