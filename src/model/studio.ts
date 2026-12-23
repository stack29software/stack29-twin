import { encoder, gantry, rejection, chute } from "./cell";
import { motion } from "./motion";
import { field, transfer } from "./field";
import { bounds } from "../camera";
import * as T from "three";
import { machine as d } from "../config";
import { cabinet, motor } from "./equipment";
import { conveyor, photoEye } from "./conveyor";
import { palette, texture } from "./parts";

export function installation(cabinetLogo: HTMLImageElement) {
  const m = palette();
  const root = new T.Group();
  root.add(
    conveyor(d, m),
    motor(d, m),
    cabinet(d, m, cabinetLogo),
    ...[0, 1, 2].map((i) => photoEye(d, m, i)),
    encoder(m),
    gantry(m),
    rejection(m),
    chute(m),
    field(m),
    transfer(-1, m),
    transfer(1, m),
  );
  root.updateMatrixWorld(true);
  const boxes = bounds(root);
  const moving = motion(root, m);
  const lightTarget = new T.Object3D();
  lightTarget.position.set(d.vision.x, d.surface, 0);
  root.add(lightTarget);
  return { root, boxes, lightTarget, ...moving };
}

export function environment() {
  const map = texture(512, 256, (c) => {
    const grad = c.createLinearGradient(0, 0, 0, 256);
    for (const [i, tint] of [
      "#ffffff",
      "#bac3ce",
      "#232734",
      "#878c92",
      "#e0e2e5",
    ].entries()) {
      grad.addColorStop(i / 4, tint);
    }
    c.fillStyle = grad;
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = "#ffffff";
    for (const x of [20, 142, 300, 427]) c.fillRect(x, 42, 47, 83);
    c.fillStyle = "#272933";
    for (const x of [83, 242, 392]) c.fillRect(x, 80, 19, 67);
  });
  map.mapping = T.EquirectangularReflectionMapping;
  return map;
}

// Static contact occlusion on the floor, independent of shadow-map resolution.
export function floorMap() {
  const size = 2048,
    scale = size / 12;
  return texture(size, size, (c) => {
    c.fillStyle = "#f5f6f7";
    c.fillRect(0, 0, size, size);
    c.translate(size / 2, size / 2);
    c.scale(scale, scale);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 5.9);
    g.addColorStop(0, "#d9dde1");
    g.addColorStop(1, "#f5f6f7");
    c.fillStyle = g;
    c.fillRect(-6, -6, 12, 12);
    const grid = c.createRadialGradient(0, 0, 0, 0, 0, 5);
    grid.addColorStop(0, "#68758049");
    grid.addColorStop(1, "#68758000");
    c.strokeStyle = grid;
    c.lineWidth = 0.004;
    for (let i = -5; i <= 5; i += 0.5) {
      c.beginPath();
      c.moveTo(i, -5);
      c.lineTo(i, 5);
      c.moveTo(-5, i);
      c.lineTo(5, i);
      c.stroke();
    }
    const shade = (
      x: number,
      z: number,
      w: number,
      b: number,
      blur: number,
      opacity: number,
    ) => {
      c.filter = "blur(" + blur * scale + "px)";
      c.fillStyle = "rgba(22,31,43," + opacity + ")";
      c.fillRect(x - w / 2, z - b / 2, w, b);
    };
    shade(0, 0, d.length, d.beltWidth + 0.19, 0.32, 0.27);
    shade(0.21, -0.24, d.length, d.beltWidth + 0.14, 0.19, 0.21);
    for (const x of d.stations)
      for (const s of [-1, 1]) {
        shade(x, s * d.footZ, 0.19, 0.15, 0.067, 0.41);
        shade(x, s * d.footZ, 0.088, 0.085, 0.013, 0.82);
      }
    shade(d.reject, d.binZ, 0.52, 0.51, 0.027, 0.64);
    shade(
      d.reject,
      d.chute.lip + d.chute.run / 2,
      0.54,
      d.chute.run + 0.3,
      0.14,
      0.21,
    );
    shade(
      d.reject,
      (d.cy.rear - d.side) / 2,
      0.52,
      -d.cy.rear - d.side,
      0.19,
      0.24,
    );
    for (const s of [-1, 1])
      shade(
        d.reject + s * d.cy.post,
        d.cy.rear + 0.03,
        0.088,
        0.088,
        0.014,
        0.8,
      );
    c.translate(d.enclosure[0], d.enclosure[2]);
    c.rotate(-d.cabinetAngle);
    const [w, , b] = d.cabinet;
    shade(0.17, -0.23, w + 0.1, b + 0.26, 0.19, 0.29);
    shade(0, 0, w + 0.08, b + 0.07, 0.068, 0.36);
    shade(0, 0, w, b, 0.016, 0.75);
  });
}
export function disposeModel(group: T.Group) {
  const materials = new Set<T.MeshStandardMaterial>();
  const geometries = new Set<T.BufferGeometry>();
  const maps = new Set<T.Texture>();
  group.traverse((o) => {
    if (o instanceof T.Sprite) {
      o.material.map?.dispose();
      o.material.dispose();
    } else if (o instanceof T.Mesh || o instanceof T.Line) {
      geometries.add(o.geometry);
      materials.add(o.material);
      if (o instanceof T.InstancedMesh) o.dispose();
    }
  });
  materials.forEach((m) => {
    if (m.map) maps.add(m.map);
    m.dispose();
  });
  geometries.forEach((g) => g.dispose());
  maps.forEach((map) => map.dispose());
}
