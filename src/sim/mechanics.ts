import type { Layout } from "../config.ts";
import type { ControllerOutputs } from "./io.ts";

export interface DriveFeedback {
  enabled: boolean;
  ready: boolean;
  running: boolean;
  fault: boolean;
  referenceHz: number;
  actualHz: number;
  motorRPM: number;
}
export interface MechanicalState extends DriveFeedback {
  speed: number;
  acceleration: number;
  rampSeconds: number;
  startSpeed: number;
  travel: number;
  previousTravel: number;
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
    enabled: true,
    ready: true,
    running: speed > 0,
    fault: false,
    referenceHz: speed / d.metresPerHz,
    actualHz: speed / d.metresPerHz,
    acceleration: 0,
    rampSeconds: 0,
    startSpeed: speed,
    travel: 0,
    previousTravel: 0,
    motorRPM: (d.ratedRPM * speed) / (d.ratedHz * d.metresPerHz),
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
  m.enabled = o.Drive_Enable && m.ready && !m.fault;
  const request = o.Drive_SpeedReference / d.metresPerHz;
  m.referenceHz =
    m.enabled && Number.isFinite(request) && request > 0
      ? Math.min(d.limitHz, Math.max(d.minHz, request))
      : 0;
  // VFD-01 owns the only slew limiter. Both times refer to the full range.
  const difference = m.referenceHz - m.actualHz;
  const rate =
    d.limitHz /
    (difference > 0 ? d.accelerationSeconds : d.decelerationSeconds);
  const ramp = Math.min(dt, Math.abs(difference) / rate);
  m.actualHz =
    Math.abs(difference) <= dt * rate + 1e-10
      ? m.referenceHz
      : m.actualHz + Math.sign(difference) * dt * rate;
  m.running = m.actualHz > 0;
  m.motorRPM = (d.ratedRPM * m.actualHz) / d.ratedHz;
  m.gearboxRPM = m.motorRPM / d.ratio;
  m.driveRPM = m.gearboxRPM;
  m.speed = (m.driveRPM * Math.PI * d.driveDiameter) / 60;
  m.rampSeconds = ramp;
  m.startSpeed = before;
  m.acceleration = (m.speed - before) / dt;
  m.previousTravel = m.travel;
  // Integrate the ramp and any constant-speed remainder of the same scan.
  m.travel += (before + m.speed) * 0.5 * ramp + m.speed * (dt - ramp);
  shafts(d, m);
  // Running portion of this scan, including a stop part-way through the ramp.
  return m.running ? dt : before > 0 ? ramp : 0;
}
