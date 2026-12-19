import type { VisionModel } from "./vision.ts";
import type { ProductionMeasurements } from "./measurements.ts";

export type Metrics = Omit<
  ReturnType<ProductionMeasurements["snapshot"]>,
  "recent"
>;
export const assumptions = {
  currency: "GBP" as const,
  annualShifts: 250,
  good: 15,
  discard: 35,
  escape: 5000,
  restart: 2,
  extension: 1,
  recoveryHour: 6000,
  devices: {
    Standard: { capital: 0, annual: 0 },
    Enhanced: { capital: 150000, annual: 15000 },
    Accelerated: { capital: 400000, annual: 35000 },
  },
};
export function finance(
  m: Metrics,
  recoverySeconds: number,
  hardware: VisionModel["hardware"],
  a = assumptions,
) {
  const { physical: p } = m;
  const { devices, currency, ...rates } = a;
  const equipment = devices[hardware];
  if (
    ![...Object.values(rates), ...Object.values(equipment)].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    ) ||
    !a.annualShifts ||
    currency !== "GBP" ||
    !(Number.isFinite(recoverySeconds) && recoverySeconds >= 0)
  )
    throw Error("Invalid financial assumptions");
  const gross = p.goodDischarged * a.good,
    waste = p.collected * a.discard,
    quality = p.defectiveDischarged * a.escape,
    conveyor = m.motion.starts * a.restart,
    pneumatic = m.pneumatic.extensions * a.extension,
    labour = Math.round((recoverySeconds * a.recoveryHour) / 3600);
  const contribution = gross - waste - quality - conveyor - pneumatic - labour;
  const operating = Math.round(equipment.annual / a.annualShifts);
  return {
    gross,
    waste,
    quality,
    conveyor,
    pneumatic,
    labour,
    contribution,
    operating,
    net: contribution - operating,
    ...equipment,
  };
}
type Money = ReturnType<typeof finance>;
export function investment(b: Money, p: Money, annualShifts: number) {
  const capital = Math.max(0, p.capital - b.capital),
    annualCost = p.annual - b.annual,
    additional = p.contribution - b.contribution,
    annualGross = additional * annualShifts,
    annualNet = annualGross - annualCost,
    firstYear = annualNet - capital;
  return {
    capital,
    annualCost,
    additional,
    annualGross,
    annualNet,
    firstYear,
    threeYears: 3 * annualNet - capital,
    paybackMonths: annualNet > 0 && capital ? (12 * capital) / annualNet : null,
    roiPercent: capital ? (100 * firstYear) / capital : null,
  };
}
