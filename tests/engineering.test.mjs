import { test } from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/sim/engine.ts";
import {
  wires,
  read,
  inputBits,
  outputBits,
  route,
  ports,
} from "../src/engineering/wiring.ts";
import { encode } from "../src/plc/protocol.ts";
import { machine } from "../src/config.ts";

test("cabinet devices fit their rails and stay clear of the closed door", () => {
  const { service, cabinet, panel } = machine;
  const {
    sideDuct,
    divider,
    ductWidth,
    driveSize,
    driveX,
    driveY,
    railHeights,
  } = service;
  const outer = sideDuct - ductWidth / 2 - 0.004;
  const inner = divider - ductWidth / 2 - 0.004;
  assert.equal(panel.isolator, railHeights[0]);
  const devices = [
    ...service.modules,
    ["QS01", panel.isolatorX, 0, ...service.isolatorSize],
  ];
  for (const [id, x, row, w, h, b] of devices) {
    const y = service.railHeights[row];
    assert.ok(
      x - w / 2 >= -outer && x + w / 2 <= (row === 0 ? outer : inner),
      id,
    );
    for (const duct of service.ductHeights)
      assert.ok(
        Math.abs(duct - y) > (ductWidth + h) / 2,
        id + " overlaps duct at " + duct,
      );
    assert.ok(y + h / 2 < cabinet[1] && y - h / 2 > 0.11, id);
    assert.ok(
      service.backplate + 0.018 + b + 0.025 < cabinet[2] / 2 - 0.056,
      id,
    );
    for (const [other, a, j, width, height] of devices) {
      if (id !== other)
        assert.ok(
          Math.abs(a - x) >= (w + width) / 2 ||
            Math.abs(service.railHeights[j] - y) >= (height + h) / 2,
          id + " " + other,
        );
    }
  }
  assert.ok(driveX - driveSize[0] / 2 > divider + ductWidth / 2);
  assert.ok(driveX + driveSize[0] / 2 < outer);
  assert.ok(driveY + driveSize[1] / 2 < service.ductHeights[1] - ductWidth / 2);
  assert.ok(service.backplate + driveSize[2] + 0.05 < cabinet[2] / 2);
  assert.ok(
    service.motorX > divider + ductWidth / 2 &&
      service.motorX + 0.03 < service.supplyX - 0.036,
  );
  assert.ok(service.supplyX + 0.036 < outer);
  let edge = -outer;
  for (const { x, count } of service.terminalBanks) {
    const half = (service.terminalPitch * count) / 2 + 0.012;
    assert.ok(x - half > edge && x + half < inner);
    assert.ok(Math.abs(x - service.encoderX) > half + 0.009);
    edge = x + half;
  }
});
test("the field conduit meets the plinth and floor trunking with clearance for both fittings", () => {
  const { service, cabinet, enclosure, cabinetAngle } = machine;
  const { start, end, radius, floorTurnZ } = service.fieldConduit;
  const x = start[0] - enclosure[0],
    z = start[2] - enclosure[2];
  const localX = x * Math.cos(cabinetAngle) - z * Math.sin(cabinetAngle);
  const localZ = x * Math.sin(cabinetAngle) + z * Math.cos(cabinetAngle);
  assert.ok(Math.abs(localX - service.encoderX) < 1e-8);
  assert.ok(Math.abs(localZ + cabinet[2] / 2 - 0.012) < 1e-8);
  assert.ok(Math.abs(end[2] - floorTurnZ - 0.0675) < 1e-8);
  const gland = radius + 0.009;
  assert.ok(start[1] > gland && start[1] + gland < 0.11);
  assert.ok(end[1] > gland && end[1] + gland < 0.036 + 0.067 / 2);
  assert.ok(localX + gland < service.divider);
});
test("signal addresses and terminal routes match the process image", () => {
  const s = new Simulation();
  for (const [n, key] of inputBits.entries()) {
    for (const name of inputBits) s.state.inputs[name] = name === key;
    const frame = encode(s, 1, 1, false);
    assert.equal(frame.getUint16(16 + (n >= 16 ? 2 : 0)), 1 << (n % 16));
    assert.equal(read(s, key), true);
  }
  for (const [n, key] of outputBits.entries())
    assert.equal(wires.find((w) => w.key === key).address, "QW8." + n);
  const physical = wires.filter((w) => w.terminal);
  assert.equal(
    new Set(physical.map((w) => w.bank + "/" + w.terminal)).size,
    physical.length,
  );
  for (const w of physical) {
    const bank = machine.service.terminalBanks.find((b) => b.id === w.bank);
    assert.ok(w.terminal >= 1 && w.terminal <= bank.count);
    assert.ok(
      Math.abs(w.x - bank.x) < (bank.count * machine.service.terminalPitch) / 2,
    );
  }
  for (const key of [
    "Drive_ActualSpeed",
    "ENC01_Count",
    "Inspection_ResultId",
    "PE01_Latch",
  ]) {
    const data = wires.find((w) => w.key === key);
    assert.equal(data.terminal, undefined);
    assert.equal(data.wire, undefined);
  }
  assert.deepEqual(
    route(
      wires.find((w) => w.key === "Drive_ActualSpeed"),
      true,
    ).slice(0, 2),
    ["VFD-01", "SW-01"],
  );
  assert.deepEqual(
    route(
      wires.find((w) => w.key === "ENC01_Count"),
      true,
    ).slice(0, 3),
    ["ENC-01", "Screened encoder cable", "HSC-01"],
  );
  assert.deepEqual(route(wires[0], true), [
    "PE-01",
    "JB-02",
    "XT-01 / 1",
    "RIO-01",
    "Modbus TCP",
    "OpenPLC",
    "HMI-01",
  ]);
  assert.equal(
    route(
      wires.find((w) => w.key === "SV01_Extend"),
      true,
    )[0],
    "OpenPLC",
  );
});
test("safety contacts latch independently and require accepted reset followed by start", () => {
  const s = new Simulation();
  const contacts = () => [s.relayStatus("SR-01"), s.relayStatus("SR-02")];
  assert.deepEqual(contacts(), ["Ready", "Ready"]);
  s.panel("ES01");
  assert.deepEqual(contacts(), ["Tripped", "Ready"]);
  assert.equal(s.appliedOutputs.Drive_Enable, false);
  s.runFor(2);
  assert.equal(s.sequence.fault, "Emergency stop latched");
  s.station.guardClosed = false;
  s.runFor(0.02);
  assert.deepEqual(contacts(), ["Tripped", "Tripped"]);
  s.panel("ES01");
  s.runFor(0.02);
  s.command("acknowledgeFault");
  s.runFor(0.02);
  s.command("resetFault");
  s.runFor(0.02);
  assert.deepEqual(contacts(), ["Reset required", "Tripped"]);
  s.station.guardClosed = true;
  s.runFor(0.02);
  assert.deepEqual(contacts(), ["Reset required", "Reset required"]);
  s.command("start");
  s.runFor(0.02);
  assert.equal(s.motionPermitted, false);
  s.command("resetFault");
  s.runFor(0.02);
  assert.deepEqual(contacts(), ["Ready", "Ready"]);
  assert.equal(s.state.mechanical.running, false);
  s.command("start");
  s.runFor(0.1);
  assert.equal(s.state.mechanical.running, true);
  s.tripCircuit("controlTrip", true);
  s.runFor(0.02);
  assert.deepEqual(contacts(), ["Off", "Off"]);
  s.tripCircuit("controlTrip", false);
  s.panel("QS01");
  assert.deepEqual(contacts(), ["Reset required", "Reset required"]);
  s.reset();
  assert.deepEqual(contacts(), ["Ready", "Ready"]);
});
test("guard trip stays dropped after closing, even if reset is pressed before acknowledgement", () => {
  const s = new Simulation();
  s.station.guardClosed = false;
  s.runFor(2);
  assert.equal(s.relayStatus("SR-01"), "Ready");
  assert.equal(s.relayStatus("SR-02"), "Tripped");
  s.station.guardClosed = true;
  s.panel("SB03");
  s.runFor(0.2);
  assert.equal(s.relayStatus("SR-02"), "Reset required");
  assert.equal(s.appliedOutputs.Feed_Enable, false);
  s.command("acknowledgeFault");
  s.runFor(0.02);
  s.panel("SB03");
  s.runFor(0.02);
  assert.equal(s.motionPermitted, true);
  assert.equal(s.state.mechanical.running, false);
  for (const [key, id] of [
    ["ES01_Latched", "SR-01"],
    ["GS01_GuardClosed", "SR-02"],
  ]) {
    const wire = wires.find((w) => w.key === key);
    for (const external of [false, true]) {
      const path = route(wire, external);
      assert.equal(path[path.indexOf("RIO-01") - 1], id);
    }
  }
});
test("drive and control trips inhibit motion and need deliberate restoration", () => {
  const s = new Simulation();
  s.tripCircuit("driveTrip", true);
  s.runFor(2);
  assert.ok(s.state.mechanical.fault);
  assert.equal(s.state.mechanical.speed, 0);
  assert.equal(s.services.current, 0);
  assert.equal(ports(s, true, true)[2], false);
  s.tripCircuit("driveTrip", false);
  s.runFor(0.5);
  assert.equal(s.state.mechanical.speed, 0);
  s.command("start");
  s.runFor(0.2);
  assert.ok(s.services.current > 0);
  s.tripCircuit("controlTrip", true);
  assert.equal(s.panel("QS01"), false);
  s.runFor(0.4);
  assert.equal(s.sequence.fault, "Control supply isolated");
  s.tripCircuit("controlTrip", false);
  assert.ok(!s.state.inputs.QS01_Power);
  s.reset();
  assert.ok(s.state.inputs.QS01_Power);
});
test("simulated pressure, guard, encoder and camera faults reach the controller", () => {
  const s = new Simulation();
  s.station.bar = 3.9;
  s.runFor(0.1);
  assert.equal(s.sequence.fault, "Pressure unavailable");
  assert.throws(() => (s.station.bar = 10));
  s.reset();
  s.station.guardClosed = false;
  s.runFor(0.1);
  assert.equal(s.sequence.fault, "Guard open");
  s.reset();
  s.services.encoderConnected = false;
  s.runFor(0.1);
  assert.equal(s.state.inputs.ENC01_Valid, false);
  assert.ok(s.sequence.fault);
  for (const fail of ["visionTrip", "cameraConnected"]) {
    s.reset();
    s.services[fail] = fail === "visionTrip";
    s.runFor(9);
    assert.ok(s.history.vision.noRead > 0);
    assert.ok(s.sequence.fault);
  }
});
test("load, thermal response, confidence and outfeed conserve stock in accelerated scans", () => {
  const s = new Simulation();
  s.production.random = false;
  for (let k = 0; k < 900; k++) {
    s.runFor(0.1);
    assert.equal(
      s.state.active + s.state.discharged + s.state.rejected,
      s.state.introduced,
    );
  }
  assert.ok(s.services.temperature > 22);
  assert.ok(s.services.load > 0 && s.services.load <= 1);
  assert.ok(s.lastExit);
  assert.equal(s.history.vision.history[0].confidence, 1);
  s.pause();
  const temp = s.services.temperature;
  s.runFor(200);
  assert.equal(temp, s.services.temperature);
});
test("bin service moves through one cycle and removes collected packs once", () => {
  const s = new Simulation(undefined, undefined, undefined, "shadow");
  s.production.next = "Missing barcode";
  s.production.random = false;
  s.command("start");
  s.runFor(18);
  s.command("stop");
  s.runFor(2);
  assert.equal(s.station.binCount, 1);
  assert.ok(s.station.empty());
  assert.equal(s.station.empty(), false);
  s.runFor(1);
  assert.ok(s.station.serviceProgress > 0.3);
  s.runFor(2);
  assert.equal(s.station.removed, 1);
  assert.equal(s.station.binCount, 0);
  assert.equal(
    s.state.active + s.state.discharged + s.state.rejected,
    s.state.introduced,
  );
});
