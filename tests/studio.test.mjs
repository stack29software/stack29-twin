import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkpoint, lessons } from "../src/engineering/lessons.ts";
import { expand, workshop } from "../infrastructure/openplc/templates.ts";
import { editorProject } from "../infrastructure/openplc/editor.mjs";
const dir = new URL("../infrastructure/openplc/", import.meta.url);
const read = (name) => readFileSync(new URL(name, dir), "utf8");

test("The starter and all lessons include the complete mapped rack and scan handshake", () => {
  const practice = read("practice.st");
  for (const program of [
    expand(read("cell.st")),
    ...lessons.map((lesson) => workshop(practice, lesson.answer)),
  ]) {
    for (const area of ["I", "Q"]) {
      const registers = [
        ...program.matchAll(new RegExp("%" + area + "W(\\d+)", "g")),
      ].map((m) => Number(m[1]));
      assert.deepEqual(
        registers,
        Array.from({ length: 32 }, (_, i) => i),
      );
    }
    assert.match(program, /Q31:=I31/);
    assert.match(program, /T#5ms/);
    assert.doesNotMatch(program, /\(\*(LOCATION_MAP|GEOMETRY|LOGIC)\*\)/);
  }
  assert.ok(workshop(practice, "(* $& *)").includes("(* $& *)"));
});

test("Native desktop projects bind their program to the 5 ms task and private Modbus device", () => {
  for (const fresh of [false, true]) {
    const { files } = editorProject(
      expand(read("blocks.st") + "\n" + read("cell.st")),
      fresh,
    );
    const { tasks, instances } = JSON.parse(files["project.json"]).data
      .configuration.resource;
    assert.equal(tasks[0].interval, "T#5ms");
    assert.equal(tasks[0].name, instances[0].task);
    assert.ok(files["pous/programs/" + instances[0].program + ".st"]);
    const { modbusTcpConfig: rack } = JSON.parse(
      files["devices/remote/IC01.json"],
    );
    assert.equal(rack.host, "bridge");
    assert.deepEqual(
      rack.ioGroups.map((g) => [
        g.functionCode,
        g.ioPoints.length,
        g.ioPoints[31].iecLocation,
      ]),
      [
        ["4", 32, "%IW31"],
        ["16", 32, "%QW31"],
      ],
    );
    assert.doesNotMatch(JSON.stringify(files), /password|token/i);
    if (!fresh) {
      const ld = files["pous/function-blocks/DrivePilot.ld"];
      const graph = JSON.parse(
        ld.slice(ld.indexOf("{"), ld.lastIndexOf("}") + 1),
      );
      assert.deepEqual(
        graph.rungs[0].nodes.map((n) => n.data.variable.name),
        ["", "AtSpeed", "Lamp", ""],
      );
      assert.equal(graph.rungs[0].edges.length, 3);
    }
  }
});

test("Checkpoints use observed movement, speed and scan timing", () => {
  const stopped = {
    speed: 0,
    reference: 0,
    enabled: false,
    demand: 0.36,
    time: 0,
    amber: false,
    green: false,
  };
  assert.equal(checkpoint(0)(stopped), false);
  const latch = checkpoint(1);
  assert.equal(latch(stopped), false);
  assert.equal(
    latch({ ...stopped, speed: 0.25, enabled: true, green: true }),
    false,
  );
  assert.equal(latch(stopped), true);
  const speed = checkpoint(2);
  assert.equal(
    speed({ ...stopped, reference: 0.18, enabled: true, time: 1 }),
    false,
  );
  assert.equal(
    speed({
      ...stopped,
      speed: 0.18,
      reference: 0.18,
      enabled: true,
      time: 1.4,
    }),
    true,
  );
  for (const duration of [0.1, 0.5, 1]) {
    const blink = checkpoint(3);
    let passed = false;
    for (let i = 0; i <= 4; i++)
      passed = blink({ ...stopped, amber: i % 2 === 1, time: i * duration });
    assert.equal(passed, duration === 0.5);
  }
});
