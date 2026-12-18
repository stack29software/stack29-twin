import type { Layout } from "../config.ts";
import type { ControllerOutputs } from "./io.ts";

export interface MechanicalState {
  speed: number;
  acceleration: number;
  travel: number;
  previousTravel: number;
  motorRPM: number;
  gearboxRPM: number;
  driveRPM: number;
  motorAngle: number;
  driveAngle: number;
  returnAngle: number;
  idlerAngle: number;
}

export function mechanics(d: Layout, speed: number): MechanicalState {
  const m = {
    speed,
    acceleration: 0,
    travel: 0,
    previousTravel: 0,
    motorRPM: 0,
    gearboxRPM: 0,
    driveRPM: 0,
    motorAngle: 0,
    driveAngle: 0,
    returnAngle: 0,
    idlerAngle: 0,
  };
  m.gearboxRPM = m.motorRPM / d.ratio;
  m.driveRPM = m.gearboxRPM;
  shafts(d, m);
  return m;
}
function shafts(d: Layout, m: MechanicalState) {
  // +X at the top of each drum requires clockwise rotation about +Z.
  m.driveAngle = (-2 * m.travel) / d.driveDiameter;
  m.motorAngle = m.driveAngle * d.ratio;
  m.returnAngle = (-2 * m.travel) / d.returnDiameter;
  // Free idlers touch the underside of the -X return run.
  m.idlerAngle = (2 * m.travel) / d.idlerDiameter;
}
export function advanceDrive(
  d: Layout,
  m: MechanicalState,
  o: ControllerOutputs,
) {
  const dt = d.stepSeconds,
    before = m.speed;
  const target = o.Drive_Enable
    ? Math.min(d.maxSpeed, Math.max(0, o.Drive_SpeedReference))
    : 0;
  const rate =
    d.maxSpeed /
    (target > before ? d.accelerationSeconds : d.decelerationSeconds);
  const ramp = Math.min(dt, Math.abs(target - before) / rate);
  const speed =
    ramp < dt ? target : before + Math.sign(target - before) * rate * dt;
  m.motorRPM =
    (Math.max(0, speed) * 60 * d.ratio) / (Math.PI * d.driveDiameter);
  m.gearboxRPM = m.motorRPM / d.ratio;
  m.driveRPM = m.gearboxRPM;
  m.speed = (m.driveRPM * Math.PI * d.driveDiameter) / 60;
  m.acceleration = (m.speed - before) / dt;
  m.previousTravel = m.travel;
  // Integrate the ramp and any constant-speed remainder of the same scan.
  m.travel += (before + m.speed) * 0.5 * ramp + m.speed * (dt - ramp);
  shafts(d, m);
}
