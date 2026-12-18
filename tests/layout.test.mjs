import { test } from "node:test";
import assert from "node:assert/strict";
import { layout, dimensions, presets } from "../src/config.ts";
import { Box3, PerspectiveCamera, Vector3 } from "three";
import { constrainPan, home } from "../src/camera.ts";

for (const variant of [
  dimensions,
  { ...dimensions, length: 5, surface: 1.1, beltWidth: 0.8 },
]) {
  test(
    "roller, guide and package registration for " + variant.length + " m",
    () => {
      const d = layout(variant);
      assert.equal(2 * (d.end + d.radius), variant.length);
      assert.equal(d.drive[0], d.end);
      assert.equal(d.drive[1] + d.radius, d.surface);
      assert.ok(d.drive[2] > d.side + d.rail / 2);
      for (const { center, size } of d.parcels) {
        assert.ok(Math.abs(center[1] - size[1] / 2 - d.surface) < 1e-8);
        assert.ok(size[2] < d.beltWidth);
      }
      const [length, height, width] = d.pack;
      const { cy, vision, chute } = d;
      assert.ok(vision.fovWidth > length && vision.fovHeight > width);
      assert.ok(d.guide > width / 2 && d.beamHeight + d.beamRadius < height);
      assert.ok(
        d.trigger < vision.x &&
          d.reject - vision.x > d.stoppingDistance(d.maxSpeed),
      );
      assert.ok(
        d.opening > length && chute.width > length && length > cy.plate[0],
      );
      assert.ok(cy.home < -d.guide && cy.home + cy.stroke > chute.lip);
      assert.ok(
        d.paths[3].z > chute.lip && d.paths[3].z < chute.lip + chute.run,
      );
      assert.equal(d.parcels[0].center[0], d.sensors[0]);
      assert.ok(
        d.parcels.every(
          (p) => Math.abs(p.center[0] - d.sensors[1]) > p.size[0] / 2,
        ),
      );
      assert.ok(
        d.enclosure[2] - Math.hypot(d.cabinet[0], d.cabinet[2]) / 2 >
          d.side + d.rail / 2,
      );
    },
  );
}
test("quality caps", () =>
  assert.deepEqual(
    Object.values(presets).map((q) => q.dpr),
    [1, 1.5, 2],
  ));
test("pan is bounded without changing the camera direction", () => {
  const target = new Vector3(100, 10, 100),
    position = new Vector3(102, 11, 103);
  const box = new Box3(new Vector3(-2, 0, -0.3), new Vector3(2, 1, 0.3));
  constrainPan(target, position, [box]);
  assert.ok(box.distanceToPoint(target) < 0.181);
  assert.ok(position.sub(target).distanceTo(new Vector3(2, 1, 3)) < 0.00001);
});
test("assembly corners stay inside the reset frustum", () => {
  const boxes = [
    new Box3(new Vector3(-2, 0, -0.4), new Vector3(2, 1.3, 0.4)),
    new Box3(new Vector3(-2.5, 0, 0.84), new Vector3(-1.7, 2, 1.5)),
  ];
  for (const [w, h] of [
    [1440, 900],
    [390, 844],
    [844, 390],
    [768, 1024],
  ]) {
    const camera = new PerspectiveCamera(31, w / h, 0.025, 55);
    const { target, position } = home(camera, boxes, w, h);
    camera.position.copy(position);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    for (const { min, max } of boxes)
      for (const x of [min.x, max.x])
        for (const y of [min.y, max.y])
          for (const z of [min.z, max.z]) {
            const p = new Vector3(x, y, z).project(camera);
            assert.ok(Math.max(Math.abs(p.x), Math.abs(p.y)) < 0.94);
          }
  }
});
