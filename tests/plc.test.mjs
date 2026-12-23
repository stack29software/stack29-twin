import { test } from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/sim/engine.ts";
import { encode, decode, difference } from "../src/plc/protocol.ts";

const plant = () => new Simulation(undefined, undefined, undefined, "external");
function reply(frame) {
  const r = new DataView(new ArrayBuffer(64));
  const word = (n, x) => r.setUint16(2 * n, x);
  for (const n of [0, 1, 2, 3, 4, 5, 31]) word(n, frame.getUint16(n * 2));
  for (const [a, b] of [
    [21, 25],
    [22, 10],
    [23, 11],
    [24, 12],
    [25, 24],
  ])
    word(a, frame.getUint16(2 * b));
  return r;
}
test("a guard opened during a vPLC exchange inhibits the returned motion requests", () => {
  const s = plant();
  const frame = s.beginExchange(() => encode(s, 1, 1, false));
  s.station.guardClosed = false;
  const report = decode(reply(frame), frame);
  Object.assign(report.outputs, {
    Drive_Enable: true,
    Drive_SpeedReference: 0.25,
    Feed_Enable: true,
    Feed_Once: true,
    SV01_Extend: true,
  });
  s.completeExchange(report);
  assert.equal(s.state.outputs.Drive_Enable, true);
  assert.equal(s.state.mechanical.enabled, false);
  assert.equal(s.appliedOutputs.SV01_Extend, false);
  assert.equal(s.station.fraction, 0);
  assert.equal(s.state.introduced, 0);
  assert.equal(s.relayStatus("SR-02"), "Tripped");
});
test("process image round trips signed delta, 32-bit counts, rollover and step", () => {
  const s = plant(),
    i = s.state.inputs;
  i.ENC01_Count = 2;
  i.PE01_Latch = 0xffffffff;
  i.ENC01_Delta = -10;
  const frame = encode(s, 0xf0000001, 65539, false);
  assert.equal(frame.getUint32(2), 0xf0000001);
  assert.equal(frame.getUint32(6), 65539);
  assert.equal(frame.getInt16(24), -10);
  assert.equal(frame.getUint16(26), 3);
  assert.equal(frame.getUint16(28), 65535);
  const report = decode(reply(frame), frame);
  assert.equal(report.mode, "Stopped");
  assert.deepEqual(difference(s.state.outputs, report.outputs), []);
});
test("stale epoch, replay, truncated frames, bad feedback and excess speed fail closed", () => {
  const s = plant(),
    frame = encode(s, 21, 9, false);
  assert.throws(() => decode(new DataView(new ArrayBuffer(2)), frame));
  for (const [index, value] of [
    [2, 22],
    [4, 8],
    [31, 8],
    [11, 65535],
    [9, 98],
    [8, 17],
    [7, 1],
    [24, 14],
  ]) {
    const r = reply(frame);
    r.setUint16(index * 2, value);
    assert.throws(() => decode(r, frame));
  }
  const empty = encode(s, 21, 10, true),
    r = reply(empty);
  r.setUint16(16, 2);
  assert.throws(() => decode(r, empty));
});
test("PLC events require matching sensors, acquisition IDs and totals", () => {
  const s = plant(),
    frame = encode(s, 1, 1, false);
  for (const n of [14, 15, 16, 17, 18, 26, 27]) {
    const r = reply(frame);
    r.setUint16(n * 2, 1001);
    assert.throws(() => decode(r, frame));
  }
  s.beginExchange(() => frame);
  const r = reply(frame);
  r.setUint16(38, 1);
  assert.throws(() => s.completeExchange(decode(r, frame)), /tracking/);
  assert.equal(s.state.time, 0);
});
test("exclusive controller advances once per reply, queues requests and freezes on loss", () => {
  const s = plant();
  s.command("start");
  const frame = s.beginExchange(() => encode(s, 1, 1, false));
  assert.equal(frame.getUint16(10), 1);
  assert.throws(() => s.beginExchange(() => {}));
  s.command("stop");
  const r = reply(frame);
  r.setUint16(16, 1);
  r.setUint32(12, 360000);
  r.setUint16(18, 1);
  const result = decode(r, frame);
  s.completeExchange(result);
  assert.equal(s.requests.command, "stop");
  assert.throws(() => s.completeExchange(result));
  assert.equal(s.state.time, 0.01);
  assert.ok(s.state.mechanical.speed > 0);
  s.beginExchange(() => {});
  s.loseControl();
  assert.equal(s.state.outputs.Drive_Enable, false);
  assert.equal(s.state.outputs.SV01_Extend, false);
  assert.equal(s.history.alarms.events[0].equipment, "PLC-01");
  assert.throws(() => s.completeExchange(result));
  s.resume();
  s.step();
  s.advance(0.2);
  s.runFor(500);
  assert.equal(s.state.time, 0.01);
  s.reset();
  assert.equal(s.state.active, 0);
  assert.equal(s.state.mode, "Stopped");
  assert.ok(!s.state.outputs.Feed_Enable);
});
