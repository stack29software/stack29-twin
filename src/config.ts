import {
  visionDefaults,
  validateModel,
  type VisionModel,
} from "./sim/vision.ts";
export type Point = [number, number, number];
export type Variant = "Original" | "Orange" | "Mint" | "Raspberry";
export interface ProductDefinition {
  id: string;
  sku: string;
  variant: Variant;
  size: Point;
  artwork: string;
  barcode: string;
  batch: string;
  bestBefore: string;
  label: [number, number];
  features: readonly string[];
}
function definitions(size: Point) {
  const specs: ProductDefinition[] = [];
  for (const [variant, ink] of [
    ["Original", "#15294b"],
    ["Orange", "#b94b19"],
    ["Mint", "#14675f"],
    ["Raspberry", "#912049"],
  ] as const) {
    const n = specs.length + 1;
    specs.push({
      id: "OV-WAFER-" + n,
      sku: "SKU-00" + n,
      variant,
      size,
      artwork: ink,
      barcode: "2900" + n,
      batch: "OV 2681 " + n + "A",
      bestBefore: "28 AUG 2027",
      label: [0.857, 0.195],
      features: [
        "brand",
        "variant",
        "barcode",
        "batch",
        "label",
        "intact folds",
      ],
    });
  }
  return specs;
}
// JSON scenario input. Derive runtime geometry and functions with layout().
export interface Dimensions {
  // Fixed installation and simulation clock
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
  speedLimit: number;
  stepSeconds: number;
  visionFraction: number;
  rejectFraction: number;
  triggerFraction: number;
  encoderPPR: number;
  quadrature: number;
  encoderDirection: 1 | -1;
  cameraHeight: number;
  verticalFov: number;
  cylinderSeconds: [number, number];
  cylinderStroke?: number;
  valveDelay: number;
  endTolerance: number;
  gravity: number;
  chuteFriction: number;
  binCapacity: number;
  binServiceSeconds: number;
  pressureAvailable: boolean;
  rejectTimeouts: {
    stop: number;
    extension: number;
    confirmation: number;
    home: number;
  };
  maxProducts: number;
  sensorFractions: [number, number];
  beamHeight: number;
  beamRadius: number;
  beltThickness: number;
  rail: number;
  footHeight: number;
  cabinet: Point;

  // External production conditions
  pack: Point;
  defectSeed?: number;
  defectRate: number;
  spacing: number;
  simulationSeed: number;
  feedJitterSeconds: number;

  // Tunable run settings
  accelerationSeconds: number;
  decelerationSeconds: number;
  speed: number;
  sku: Variant;
  inspectionModel: VisionModel;
  rejectNoRead?: boolean;
  startEmpty?: boolean;
  inspectionMs: number;
  inspectionTimeoutMs: number;
  positionTolerance: number;
  associationWindow: number;
  rejectionTolerance: number;
  decisionReserve: number;
  feedSeconds: number;
  inspectionJitterMs: number;
}
export const dimensions: Dimensions = {
  length: 4,
  beltWidth: 0.3,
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
  pack: [0.18, 0.045, 0.11],
  sku: "Original",
  simulationSeed: 2901,
  feedJitterSeconds: 0,
  inspectionJitterMs: 0,
  defectRate: 0.1,
  inspectionModel: visionDefaults,
  inspectionMs: 120,
  inspectionTimeoutMs: 3000,
  maxProducts: 8,
  spacing: 0.18,
  feedSeconds: 1.55,
  sensorFractions: [0.1, 0.9],
  triggerFraction: 0.25,
  visionFraction: 0.32,
  rejectFraction: 0.68,
  encoderPPR: 1024,
  quadrature: 4,
  encoderDirection: 1,
  positionTolerance: 0.008,
  associationWindow: 0.024,
  rejectionTolerance: 0.01,
  decisionReserve: 0.02,
  cameraHeight: 0.325,
  verticalFov: 33,
  cylinderSeconds: [0.35, 0.3],
  valveDelay: 0.04,
  endTolerance: 0.001,
  gravity: 9.81,
  chuteFriction: 0.24,
  binCapacity: 18,
  binServiceSeconds: 3,
  pressureAvailable: true,
  rejectTimeouts: { stop: 3, extension: 0.85, confirmation: 1, home: 0.8 },
  beamHeight: 0.03,
  beamRadius: 0.003,
  beltThickness: 0.004,
  rail: 0.045,
  footHeight: 0.104,
  cabinet: [1, 1.58, 0.395],
};
export const productionScenario: Dimensions = {
  ...dimensions,
  defectRate: 0.02,
  inspectionModel: {
    ...structuredClone(visionDefaults),
    mode: "Condition-dependent",
  },
};
export function layout(d: Dimensions) {
  validateModel(d.inspectionModel);
  if (
    !(d.inspectionTimeoutMs > 0 && Number.isFinite(d.inspectionTimeoutMs)) ||
    !Number.isSafeInteger(d.simulationSeed) ||
    !Number.isSafeInteger(d.defectSeed ?? d.simulationSeed) ||
    !(
      d.feedJitterSeconds >= 0 &&
      d.feedJitterSeconds < d.feedSeconds &&
      Number.isFinite(d.feedSeconds)
    ) ||
    !(
      d.inspectionJitterMs >= 0 &&
      Number.isFinite(d.inspectionJitterMs) &&
      Number.isFinite(d.inspectionMs) &&
      d.inspectionMs >= 0
    ) ||
    !(d.defectRate >= 0 && d.defectRate <= 1)
  )
    throw Error("Invalid scenario seed, timing or probability");
  if (
    ![
      ...d.cylinderSeconds,
      ...Object.values(d.rejectTimeouts),
      d.gravity,
      d.endTolerance,
    ].every((x) => Number.isFinite(x) && x > 0) ||
    ![d.valveDelay, d.binServiceSeconds, d.chuteFriction].every(
      (x) => Number.isFinite(x) && x >= 0,
    ) ||
    !Number.isSafeInteger(d.binCapacity) ||
    d.binCapacity < 1
  )
    throw Error("Invalid rejection configuration");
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
  const footZ = Math.max(side + 0.044, 0.31);
  const trayZ = side - 0.088,
    trayY = base - 0.116;
  const returnY = (x: number) =>
    surface -
    2 * (tailRadius + ((radius - tailRadius) * (x - tailX)) / (end - tailX));
  const stations = [-1, 0, 1].map((i) => i * (end - 0.27));
  const at = (fraction: number) => tailX + (end - tailX) * fraction;
  const sensors = d.sensorFractions.map(at);
  const trigger = at(d.triggerFraction);
  const inspection = at(d.visionFraction),
    reject = at(d.rejectFraction);
  const [lengthX, height, widthZ] = d.pack;
  const guide = widthZ / 2 + 0.007,
    opening = lengthX + 0.112;
  const chute = {
    start: beltWidth / 2 + 0.002,
    lip: side + rail / 2 + 0.02,
    run: 0.478,
    drop: 0.4,
    thickness: 0.0025,
    wall: 0.07,
    width: lengthX + 0.064,
  };
  const binZ = chute.lip + chute.run + 0.078;
  const home = -guide - 0.014,
    extended =
      d.cylinderStroke === undefined
        ? chute.lip + 0.025
        : home + d.cylinderStroke;
  const bodyZ = -side - 0.068,
    stroke = extended - home;
  if (
    !Number.isFinite(stroke) ||
    stroke <= 2 * d.endTolerance ||
    extended > chute.lip + 0.025 + 1e-9
  )
    throw Error("Invalid CY-01 stroke");
  const cy = {
    post: 0.202,
    home,
    extended,
    stroke,
    plate: [lengthX - 0.028, height - 0.009, 0.009] as Point,
    axisY: surface + 0.09,
    rear: bodyZ - stroke - 0.22,
    bodyZ,
    supplyZ: -side - rail / 2 - 0.203,
    // With the 35 mm carriage fully out, keep the piston in the bore
    // and both guides through the rear bearings.
    pistonLength: extended - 0.035 - bodyZ + 0.065,
    guideLength: extended - 0.035 - bodyZ + 0.136,
    extendSeconds: d.cylinderSeconds[0],
    retractSeconds: d.cylinderSeconds[1],
  };
  const fovHeight =
    2 * (d.cameraHeight - height) * Math.tan((d.verticalFov * Math.PI) / 360);
  const vision = {
    x: inspection,
    y: surface + d.cameraHeight,
    axis: [0, -1, 0] as Point,
    aspect: 1.5,
    fovHeight,
    fovWidth: 1.5 * fovHeight,
    barZ: Math.min(widthZ / 2 + 0.094, side - 0.066),
    barY: surface + 0.172,
  };
  const circumference = Math.PI * d.returnDiameter;
  const countsPerRev = d.encoderPPR * d.quadrature;
  if (
    !Number.isSafeInteger(countsPerRev) ||
    countsPerRev <= 0 ||
    !(circumference > 0) ||
    Math.abs(d.encoderDirection) !== 1
  )
    throw Error("Invalid encoder configuration");
  const encoder = {
    circumference,
    countsPerRev,
    quadrature: d.quadrature,
    metresPerCount: circumference / countsPerRev,
    direction: d.encoderDirection,
    ppr: d.encoderPPR,
    metresPerPulse: circumference / d.encoderPPR,
  };
  const stoppingDistance = (v: number) =>
    (v * v * d.decelerationSeconds) / (2 * maxSpeed);
  // A rising beam detects the leading edge at the near side of the spot.
  const reach = lengthX / 2 + d.beamRadius;
  const tracking = {
    rejectNoRead: d.rejectNoRead ?? false,
    encoder,
    infeed: sensors[0],
    trigger,
    camera: inspection,
    reject,
    outfeed: sensors[1],
    length: lengthX,
    minPitch: lengthX + d.spacing,
    expectedPitch: Math.max(lengthX + d.spacing, d.speed * d.feedSeconds),
    entryCentre: sensors[0] - reach,
    releaseCentre: sensors[0] + reach,
    triggerCentre: trigger - reach,
    outfeedCentre: sensors[1] - reach,
    tolerance: d.positionTolerance,
    window: d.associationWindow,
    rejectionTolerance: d.rejectionTolerance,
    decisionReserve: d.decisionReserve,
    capacity: d.maxProducts,
    historySize: 20,
    step: d.stepSeconds,
    maxSpeed,
    stoppingDistance,
  };
  const skus = definitions(d.pack);
  const beams = [...sensors, trigger].map((x) => ({
    x,
    y: surface + d.beamHeight,
    halfSpan: side + rail / 2 - 0.024,
    radius: d.beamRadius,
  }));
  const parcels: { center: Point; size: Point }[] = [
    sensors[0],
    inspection,
    at(0.43),
    at(0.55),
    reject,
    sensors[1] - 0.18,
  ].map((x) => ({ center: [x, surface + height / 2, 0], size: d.pack }));
  const slopeAngle = Math.atan2(chute.drop, chute.run);
  const bin = {
    floor: 0.048,
    depth: 0.46,
    rows: 3,
    layers: 6,
    rowPitch: 0.132,
    visible: Math.min(18, d.binCapacity),
  };
  const chuteSensorZ =
    chute.lip + chute.run * 0.6 + 0.026 * Math.sin(slopeAngle);
  const paths = [
    ...beams.map((b) => ({
      x: b.x,
      y: b.y,
      z: 0,
      half: b.halfSpan,
      axis: "z",
    })),
    {
      x: reject,
      y:
        surface -
        0.001 -
        chute.thickness / 2 -
        chute.drop * 0.6 +
        0.026 * Math.cos(slopeAngle),
      z: chuteSensorZ,
      half: chute.width / 2,
      axis: "x",
    },
    { x: reject, y: 0.375, z: binZ + 0.095, half: 0.207, axis: "x" },
  ];
  const drive: Point = [end, axis, side + rail / 2 + 0.047];
  // CP-01. The control rack ends at the divider. The drive mounts directly
  // to the backplate in the right-hand power bay, clear of the DIN rails.
  const railHeights = [1.355, 1.085, 0.817, 0.528, 0.25];
  const sideDuct = d.cabinet[0] / 2 - 0.055;
  const divider = 0.184;
  const controlOffset = -0.13;
  const safetyX = -0.19;
  const driveX = 0.31,
    driveY = 0.78;
  const enclosure: Point = [-length / 2 - 0.11, 0, 1.158];
  const encoderX = -0.194;
  const rear = d.cabinet[2] / 2 - 0.012;
  const sleeveStart: Point = [
    enclosure[0] +
      Math.cos(cabinetAngle) * encoderX -
      Math.sin(cabinetAngle) * rear,
    0.055,
    enclosure[2] -
      Math.sin(cabinetAngle) * encoderX -
      Math.cos(cabinetAngle) * rear,
  ];
  const floorTurnZ = sleeveStart[2] - 0.32;
  const sleeveEnd: Point = [sleeveStart[0] - 0.044, 0.036, floorTurnZ + 0.0675];
  return {
    ...d,
    defectSeed: d.defectSeed ?? d.simulationSeed,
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
    footZ,
    driveScale: 0.85,
    panel: {
      pitch: 0.06,
      lamps: 1.038,
      buttons: 0.94,
      stop: 0.806,
      hmi: d.cabinet[1] - 0.329,
      handle: [
        d.cabinet[0] / 2 - 0.059,
        0.866,
        d.cabinet[2] / 2 + 0.07,
      ] as Point,
      isolator: railHeights[0],
      isolatorX: sideDuct - 0.095,
      doorThickness: 0.02,
      legend: {
        width: 0.052,
        height: 0.06,
        boreFromBottom: 0.0235,
        corner: 0.0017,
        bevel: 0.00016,
      },
      deviceRadius: 0.011,
      labelHeight: 0.014,
      labelThickness: 0.0015,
    },
    trayZ,
    trayY,
    cabinetAngle,
    service: {
      doorAngle: -2.03,
      lidAngle: 1.38,
      binTravel: 0.63,
      transferLength: 0.41,
      backplate: -d.cabinet[2] / 2 + 0.035,
      doorPivot: [
        -d.cabinet[0] / 2,
        d.cabinet[1] / 2,
        d.cabinet[2] / 2 + 0.007,
      ] as Point,
      railHeights,
      sideDuct,
      safetyX,
      divider,
      controlOffset,
      driveX,
      driveY,
      ductWidth: 0.048,
      ductHeights: [1.495, 1.222, 0.953, 0.676, 0.367],
      isolatorSize: [0.082, 0.083, 0.125] as Point,
      // Rail 3 supports the PE and shield strip. The VFD uses its own mount.
      modules: [
        ["QF-01", 0.085, 0, 0.054, 0.128, 0.095],
        ["QF-02", 0.152, 0, 0.054, 0.128, 0.095],
        ["QF-03", 0.219, 0, 0.054, 0.128, 0.095],
        ["PSU-01", -0.045, 0, 0.124, 0.173, 0.14],
        ["SR-01", safetyX - 0.034, 0, 0.058, 0.154, 0.115],
        ["SR-02", safetyX + 0.034, 0, 0.058, 0.154, 0.115],
        ["KA-01", -0.3, 0, 0.042, 0.135, 0.1],
        ["KA-02", -0.36, 0, 0.042, 0.135, 0.1],
        ["IPC-01", controlOffset - 0.196, 1, 0.151, 0.184, 0.145],
        ["RIO-01", controlOffset - 0.009, 1, 0.194, 0.18, 0.123],
        ["HSC-01", controlOffset + 0.132, 1, 0.069, 0.18, 0.123],
        ["SW-01", controlOffset + 0.231, 1, 0.101, 0.18, 0.133],
        ["EDGE-01", controlOffset - 0.183, 2, 0.176, 0.183, 0.145],
        ["VIS-01", controlOffset + 0.011, 2, 0.179, 0.183, 0.145],
        ["LT-01", controlOffset + 0.2, 2, 0.142, 0.156, 0.123],
      ] as [string, number, number, number, number, number][],
      driveSize: [0.168, 0.238, 0.2] as Point,
      terminalPitch: 0.011,
      terminalBanks: [
        { id: "XT-01", label: "SENSORS", x: -0.304, count: 16 },
        { id: "XT-02", label: "OUTPUTS", x: -0.116, count: 10 },
        { id: "XT-03", label: "PANEL", x: 0.055, count: 10 },
      ],
      supplyX: 0.365,
      motorX: 0.262,
      encoderX,
      fieldConduit: {
        start: sleeveStart,
        end: sleeveEnd,
        floorTurnZ,
        radius: 0.021,
        ribPitch: 0.005,
      },
      junction: [sensors[0] + 0.19, trayY, trayZ + 0.087] as Point,
    },
    stations,
    sensors,
    parcels,
    productSizes: [d.pack],
    skus,
    trigger,
    vision,
    reject,
    opening,
    guide,
    chute,
    cy,
    binZ,
    bin,
    slopeAngle,
    operatorLimits: {
      rampMin: 0.3,
      rampMax: 2.5,
      intervalMin: 0.3,
      intervalMax: 20,
      spacingMin: 0.05,
      spacingMax: 0.6,
    },
    packInstances: d.maxProducts + 2 + bin.visible,
    paths,
    encoder,
    tracking,
    stoppingDistance,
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
