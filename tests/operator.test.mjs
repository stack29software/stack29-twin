import { test } from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/sim/engine.ts";
import { localOperator, AlarmHistory } from "../src/sim/operator.ts";
import { machine, layout, dimensions } from "../src/config.ts";
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + " vs " + b);
function setup() {
  const sim = new Simulation(layout({ ...dimensions, defectRate: 0 }));
  const port = localOperator(sim);
  return {
    sim,
    read: port.read,
    send: port.send,
    hz: (n) => port.send({ type: "setFrequency", hz: n }),
    tick: (n) => {
      for (let i = 0; i < n; i++) sim.advance(0.01);
    },
  };
}
test("invalid references leave the accepted request unchanged", () => {
  const { read, hz } = setup();
  for (const value of [NaN, Infinity, -1, 50.01, "", null])
    assert.equal(hz(value), false);
  near(read().setpoint.requestedHz, machine.defaultHz);
  const min = new Simulation(layout({ ...dimensions, minHz: 5 }));
  assert.equal(min.requestFrequency(4), false);
});
test("operator request, scan acceptance and measured VFD response are distinct", () => {
  const { tick, read, hz } = setup();
  assert.ok(hz(50));
  const before = read();
  near(before.setpoint.acceptedHz, machine.defaultHz);
  near(before.setpoint.requestedHz, 50);
  tick(1);
  const ramp = read();
  near(ramp.drive.referenceHz, 50);
  near(ramp.drive.actualHz, machine.defaultHz + 0.25);
  tick(75);
  const rated = read();
  near(rated.drive.motorRPM, 1450);
  near(rated.inputs.Drive_ActualSpeed, (1450 * Math.PI * 0.142) / 1200);
  hz(25);
  tick(15);
  near(read().drive.actualHz, 45);
  tick(65);
  near(read().drive.actualHz, 25);
});
test("Stop priority, single requests, stopped edits and zero Hz enabled", () => {
  const { tick, read, hz, send } = setup();
  for (const type of ["start", "stop", "stop", "start"]) send({ type });
  tick(151);
  assert.equal(read().mode, "Stopped");
  assert.equal(read().pending, null);
  hz(50);
  tick(1);
  near(read().setpoint.acceptedHz, 50);
  near(read().drive.referenceHz, 0);
  near(read().drive.actualHz, 0);
  send({ type: "start" });
  send({ type: "start" });
  tick(100);
  near(read().drive.actualHz, 25);
  tick(100);
  near(read().drive.actualHz, 50);
  hz(0);
  tick(75);
  near(read().drive.actualHz, 25);
  tick(76);
  assert.equal(read().drive.enabled, true);
  near(read().drive.actualHz, 0);
  hz(20);
  tick(80);
  near(read().drive.actualHz, 20);
});
test("PE-02 counts first, before discharge. A reset preserves occupancy and movement", () => {
  const { sim, send, tick, read } = setup();
  tick(50);
  assert.equal(read().production.outfeed, 1);
  assert.equal(sim.state.discharged, 0);
  assert.equal(read().production.perMinute, null);
  const x = sim.state.mechanical.travel;
  send({ type: "resetProduction" });
  tick(20);
  assert.ok(sim.state.mechanical.travel > x);
  assert.ok(read().inputs.PE02_Detected);
  assert.equal(read().production.outfeed, 0);
  tick(7000);
  const s = read();
  assert.ok(Math.abs(s.production.perMinute - 60 / machine.feedSeconds) <= 1);
  assert.equal(s.production.outfeed, sim.state.sensors[1].count - 1);
  assert.equal(s.production.infeed, sim.state.sensors[0].count);
  send({ type: "stop" });
  tick(200);
  assert.equal(read().production.perMinute, 0);
  assert.equal(read().production.run, 0);
});
test("bounded signal history, detached operator view and demo reset", () => {
  const { sim, read, tick } = setup();
  tick(12000);
  const s = read();
  assert.equal(s.trend.length, 151);
  near(s.trend[0].time, 90);
  near(s.trend.at(-1).time, 120);
  assert.ok(!("products" in s) && !("travel" in s.drive));
  s.inputs.PE01_Detected = !s.inputs.PE01_Detected;
  assert.notEqual(read().inputs.PE01_Detected, s.inputs.PE01_Detected);
  sim.reset();
  assert.deepEqual(read(), setup().read());
});
test("acknowledgement does not clear faults, restart, or grow history indefinitely", () => {
  const history = new AlarmHistory();
  for (let j = 0; j < 50; j++) {
    history.sample(true, j * 2);
    history.sample(false, j * 2 + 1);
  }
  assert.equal(history.events.length, 32);
  const { sim, send, read, tick } = setup();
  send({ type: "stop" });
  tick(160);
  // Unit fixture for an input condition, no visitor fault injection.
  sim.state.mechanical.fault = true;
  tick(1);
  const event = read().alarms[0];
  send({ type: "acknowledge", id: event.id });
  tick(1);
  assert.ok(read().alarms[0].acknowledged > 0);
  assert.equal(read().alarms[0].returned, null);
  assert.ok(read().drive.fault && !read().drive.enabled);
  sim.state.mechanical.fault = false;
  tick(2);
  assert.ok(read().alarms[0].returned > 0);
  assert.equal(read().mode, "Stopped");
});
