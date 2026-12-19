import type { Appearance, Production } from "../sim/quality";
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { machine as d, type ProductDefinition } from "../config";
import { texture } from "./parts";

type C = CanvasRenderingContext2D;
const cream = "#fff1cf",
  gold = "#f3c67d";
function type(
  c: C,
  x: number,
  y: number,
  str: string,
  font: string,
  fill = cream,
) {
  c.font = font;
  c.fillStyle = fill;
  c.fillText(str, x, y);
}
// Code 39 narrow / wide masks, numeric subset plus stop and start.
function barcode(c: C, value: string) {
  const patterns = [
    0x034, 0x121, 0x061, 0x160, 0x031, 0x130, 0x070, 0x025, 0x124, 0x064,
  ];
  c.fillStyle = "#10151d";
  let x = 787;
  for (const ch of "*" + value + "*") {
    const bits = ch === "*" ? 0x094 : patterns[Number(ch)];
    for (let i = 8; i >= 0; i--) {
      const width = bits & (1 << i) ? 4 : 2;
      if (!(i % 2)) c.fillRect(x, 240, width, 108);
      x += width;
    }
    x += 2;
  }
  type(
    c,
    819,
    376,
    value.split("").join(" "),
    "bold 20px monospace",
    "#10151d",
  );
}
function trace(c: C, p: ProductDefinition, batch: string | null) {
  if (batch)
    type(c, 789, 434, "LOT " + batch, "bold 23px monospace", p.artwork);
  type(c, 789, 479, "BEST BEFORE", "bold 20px Arial", p.artwork);
  type(c, 789, 511, p.bestBefore, "bold 24px monospace", p.artwork);
  type(c, 789, 568, p.sku, "bold 23px Arial", p.artwork);
}
function label(c: C, [u, v]: readonly [number, number], angle: number) {
  c.save();
  c.translate(u * 1024, v * 624);
  c.rotate(angle);
  c.fillStyle = "#fffdfa";
  c.fillRect(-84, -55, 168, 110);
  c.strokeStyle = "#163f37";
  c.lineWidth = 3;
  c.strokeRect(-77, -48, 154, 96);
  c.beginPath();
  c.arc(0, -14, 20, 0, Math.PI * 2);
  c.stroke();
  c.stroke(new Path2D("M-10 -14 L-2 -6 L12 -22"));
  type(c, -53, 31, "INSPECTED", "bold 19px Arial", "#163f37");
  c.restore();
}
function wafer(c: C, x: number, y: number, angle: number) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  const poly = (path: string, color: string) => {
    c.fillStyle = color;
    c.fill(new Path2D(path));
  };
  poly("M-120 16L41 -61L135 -21L-27 59Z", "#562820");
  poly("M-120 12L-27 58L-27 109L-120 61Z", "#321622");
  poly("M-27 58L135 -21L135 28L-27 109Z", "#401b19");
  poly("M-111 26L-35 64L-35 95L-111 57Z", "#ba7040");
  for (let i = 0; i < 3; i++)
    poly("M-110 " + (26 + i * 12) + " l74 37 v6 l-74 -37 Z", "#ffdd99");
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 2; j++) {
      const px = -109 + i * 39 + j * 43,
        py = 10 - i * 19 + j * 20;
      poly("M" + px + " " + py + " l34 -16 37 16 -34 17 Z", "#8d4831");
      poly("M" + px + " " + py + " l34 -16 37 16 -34 -10 Z", "#b66b43");
    }
  c.restore();
}
function artwork(c: C, p: ProductDefinition) {
  const ink = p.artwork;
  c.fillStyle = ink;
  c.fillRect(0, 0, 1024, 1024);
  c.strokeStyle = gold;
  c.lineWidth = 3;
  c.strokeRect(19, 19, 985, 586);
  // Engraved sunrise and sloping ridges behind the wafer illustration.
  c.save();
  c.beginPath();
  c.rect(22, 22, 724, 580);
  c.clip();
  c.strokeStyle = "#f3bf6766";
  c.lineWidth = 2;
  for (let i = 0; i < 52; i++) {
    const a = (i * Math.PI) / 26;
    c.beginPath();
    c.moveTo(532 + Math.cos(a) * 117, 373 + Math.sin(a) * 117);
    c.lineTo(532 + Math.cos(a) * 208, 373 + Math.sin(a) * 208);
    c.stroke();
  }
  c.fillStyle = gold;
  c.beginPath();
  c.arc(532, 373, 141, 0, 2 * Math.PI);
  c.fill();
  for (let i = 0; i < 11; i++) {
    c.beginPath();
    c.moveTo(0, 401 + i * 15);
    c.bezierCurveTo(266, 348 + i * 15, 336, 642 + i * 15, 780, 426 + i * 15);
    c.stroke();
  }
  wafer(c, 558, 315, -0.12);
  wafer(c, 514, 406, 0.07);
  c.restore();
  type(
    c,
    62,
    84,
    "S M A L L   B A T C H    /    C O C O A",
    "bold 21px Arial",
    gold,
  );
  type(c, 49, 218, "Orrivale", "bold 154px Georgia");
  type(
    c,
    62,
    303,
    p.variant,
    "italic bold " + (p.variant === "Raspberry" ? 53 : 64) + "px Georgia",
    gold,
  );
  type(c, 64, 355, "DARK CHOCOLATE", "bold 25px Arial");
  type(c, 64, 387, "CRISP WAFERS", "bold 25px Arial");
  type(c, 63, 568, "NET WT  36 g", "bold 23px Arial");
  c.fillStyle = cream;
  c.fillRect(754, 24, 247, 576);
  c.fillStyle = gold;
  c.fillRect(744, 24, 5, 576);
  for (const y of [627, 1006]) c.fillRect(0, y, 1024, 5);
  type(c, 46, 784, "Orrivale", "bold 118px Georgia");
  type(c, 590, 770, p.variant, "italic bold 59px Georgia", gold);
  type(
    c,
    49,
    842,
    "DARK CHOCOLATE     •     CRISP WAFERS     /     36 g",
    "bold 27px Arial",
  );
  c.fillStyle = cream;
  c.fillRect(0, 880, 1024, 115);
  type(c, 65, 958, p.variant + "    /    ORRIVALE", "bold 60px Georgia", ink);
}
export function thumbnail(
  canvas: HTMLCanvasElement,
  variant: ProductDefinition["variant"],
) {
  const p = d.skus.find((item) => item.variant === variant)!;
  const c = canvas.getContext("2d")!;
  c.setTransform(canvas.width / 1024, 0, 0, canvas.height / 624, 0, 0);
  artwork(c, p);
  barcode(c, p.barcode);
  trace(c, p, p.batch);
  label(c, p.label, 0);
}
function print(p: ProductDefinition, a: Appearance) {
  return texture(1024, 1024, (c) => {
    artwork(
      c,
      d.skus.find((item) => item.variant === a.variant)!,
    );
    if (a.barcode) barcode(c, a.barcode);
    trace(c, p, a.batch);
    if (a.label) label(c, a.label, a.angle);
    if (a.damaged) {
      c.strokeStyle = "#e5d6b3";
      c.lineWidth = 9;
      c.stroke(
        new Path2D("M108 401l81 59 38-7 61 52M133 430l74 51 27-3 27 29"),
      );
    }
    if (a.crushed) {
      // Split fibres and pressure creases around the collapsed top flap.
      for (const [path, color, width] of [
        ["M0 125 L47 81 L36 44 L78 31 L129 0", "#23182899", 9],
        ["M0 122 L44 78 L34 42 L76 29 L127 0", "#f1dab9", 4],
        ["M7 174 L86 96 L69 62 L167 3", "#ffe4cd80", 3],
        ["M43 77 L87 92 L140 73", "#f7e4beaa", 2],
      ] as const) {
        c.strokeStyle = color;
        c.lineWidth = width;
        c.stroke(new Path2D(path));
      }
    }
  });
}

function cartonGeometry(crushed: boolean) {
  const [w, h, b] = d.pack;
  const geo = crushed
    ? new T.BoxGeometry(w, h, b, 14, 4, 10).toNonIndexed()
    : new RoundedBoxGeometry(w, h, b, 1, 0.0017);
  const { position, normal, uv } = geo.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) / w,
      z = position.getZ(i) / b,
      y = position.getY(i) / h;
    const nx = normal.getX(i),
      ny = normal.getY(i),
      nz = normal.getZ(i);
    if (Math.abs(ny) > 0.7) uv.setXY(i, 0.5 + x, 1 - ((0.5 + z) * 624) / 1024);
    else if (Math.abs(nz) > 0.7)
      uv.setXY(i, 0.5 + x * Math.sign(nz), 1 - (628 + (0.5 - y) * 248) / 1024);
    else
      uv.setXY(i, 0.5 - z * Math.sign(nx), 1 - (881 + (0.5 - y) * 112) / 1024);
  }
  if (crushed) {
    // Bake one local dent once. Keep the nominal support plane and extents.
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i),
        y = position.getY(i),
        z = position.getZ(i);
      const dx = x + w / 2,
        dz = z + b / 2;
      const f =
        Math.max(0, 1 - dx / 0.038 - dz / 0.033) * Math.max(0, y / h + 0.5);
      position.setXYZ(i, x + 0.013 * f, y - 0.014 * f, z + 0.011 * f);
    }
    geo.computeVertexNormals();
  }
  return geo;
}
export function packages() {
  const b = d.pack[2];
  const plain = cartonGeometry(false),
    damaged = cartonGeometry(true);
  const fold = new T.InstancedMesh(
    new T.BoxGeometry(0.00035, 0.0006, b - 0.005),
    new T.MeshStandardMaterial({ color: 0x443329 }),
    d.packInstances * 2,
  );
  fold.frustumCulled = false;
  const group = new T.Group();
  group.name = "Pack line";
  group.add(fold);
  type Batch = T.InstancedMesh<T.BufferGeometry, T.MeshStandardMaterial>;
  const batches = new Map<Appearance, Batch>();
  let active: Production;
  function release(mesh: Batch) {
    group.remove(mesh);
    mesh.material.map?.dispose();
    mesh.material.dispose();
    mesh.dispose();
  }
  function clear(mesh: Batch) {
    mesh.count = 0;
  }
  function upload(mesh: Batch) {
    mesh.visible = mesh.count > 0;
    if (mesh.visible) mesh.instanceMatrix.needsUpdate = true;
  }
  function begin(production: Production) {
    if (active !== production) {
      if (batches.size) {
        batches.forEach(release);
        batches.clear();
        plain.dispose();
        damaged.dispose();
      }
      active = production;
    }
    batches.forEach(clear);
  }
  function place(a: Appearance, matrix: T.Matrix4) {
    let mesh = batches.get(a);
    if (!mesh) {
      const material = new T.MeshStandardMaterial({
        map: print(active.recipe.expected, a),
        roughness: 0.58,
      });
      mesh = new T.InstancedMesh(
        a.crushed ? damaged : plain,
        material,
        d.packInstances,
      );
      mesh.name = "PK";
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.count = 0;
      batches.set(a, mesh);
      group.add(mesh);
    }
    mesh.setMatrixAt(mesh.count++, matrix);
  }
  return { group, fold, begin, place, finish: () => batches.forEach(upload) };
}
