import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Layout, Point } from "../config";
import {
  Parts,
  type Palette,
  front,
  halfPi,
  rubber,
  slot,
  texture,
} from "./parts";

// The bore is local zero. Inset the outline by the bevel size so the
// finished plate is full thickness from the door to the bezel gasket.
function legendBlank({
  legend,
  deviceRadius,
  labelThickness,
}: Layout["panel"]) {
  const { width, height, corner, bevel, boreFromBottom } = legend;
  const right = width / 2 - bevel,
    bottom = bevel - boreFromBottom;
  const top = height - boreFromBottom - bevel,
    r = corner - bevel;
  const outline = new T.Shape();
  outline.moveTo(-right + r, bottom);
  outline.lineTo(right - r, bottom);
  outline.quadraticCurveTo(right, bottom, right, bottom + r);
  outline.lineTo(right, top - r);
  outline.quadraticCurveTo(right, top, right - r, top);
  outline.lineTo(-right + r, top);
  outline.quadraticCurveTo(-right, top, -right, top - r);
  outline.lineTo(-right, bottom + r);
  outline.quadraticCurveTo(-right, bottom, -right + r, bottom);
  const hole = new T.Path();
  hole.absarc(0, 0, deviceRadius, 0, Math.PI * 2, true);
  outline.holes.push(hole);
  return new T.ExtrudeGeometry(outline, {
    depth: labelThickness - 2 * bevel,
    curveSegments: 20,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
  }).translate(0, 0, bevel);
}

// One mipmapped sheet for the laminate faces, the circular legend and the
// isolator dial. All coordinates on the sheet are measured from the top left.
function engraving(p: Parts, d: Layout) {
  const { labelHeight: h, labelThickness: t } = d.panel;
  const blank = legendBlank(d.panel);
  const faces: T.BufferGeometry[] = [];
  const map = texture(1024, 1024, () => {});
  const c = map.image.getContext("2d") as CanvasRenderingContext2D;
  c.textAlign = "center";
  c.textBaseline = "middle";
  const place = (
    g: T.BufferGeometry,
    pos: Point,
    x: number,
    y: number,
    w: number,
    h: number,
  ) => {
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(
        i,
        (x + uv.getX(i) * w) / 1024,
        1 - (y + (1 - uv.getY(i)) * h) / 1024,
      );
    }
    faces.push((g.index ? g.toNonIndexed() : g).translate(...pos));
  };
  // Four tiles per row for the seven full plates. The two narrow tags
  // share the strip below, above the emergency legend and isolator dial.
  let nextLegend = 0,
    nextTag = 0;
  function plate(text: string, pos: Point, w: number, pierced = false) {
    const [x, y, z] = pos;
    const tile = pierced ? nextLegend++ : nextTag++;
    const height = pierced ? d.panel.legend.height : h;
    const scale = pierced ? Math.min(248 / w, 274 / height) : 6800;
    const sw = Math.round(w * scale);
    const sh = Math.round(height * scale);
    const u = pierced ? (tile % 4) * 256 + 4 : tile * 512 + 8;
    const v = pierced ? Math.floor(tile / 4) * 282 + 4 : 565;
    c.fillStyle = "#f8f8f5";
    c.fillRect(u - 4, v - 4, sw + 8, sh + 8);
    const fontSize = pierced ? 0.0056 : 0.00485;
    c.font = "bold " + Math.round(fontSize * scale) + "px Arial";
    c.fillStyle = "#101114";
    const baseline = v + (pierced ? 0.0105 : 0.5 * h + 0.0002) * scale;
    if (text === "MANUAL / AUTO") {
      c.fillText("MANUAL", u + sw * 0.25, baseline, sw * 0.45);
      c.fillText("AUTO", u + sw * 0.75, baseline, sw * 0.42);
    } else c.fillText(text, u + sw / 2, baseline, sw - 0.003 * scale);

    if (pierced) {
      const g = blank.clone();
      const { position, uv } = g.attributes;
      for (let i = 0; i < position.count; i++) {
        uv.setXY(
          i,
          0.5 + position.getX(i) / w,
          (position.getY(i) + d.panel.legend.boreFromBottom) / height,
        );
      }
      place(g, pos, u, v, sw, sh);
    } else {
      p.box([x, y, z + t / 2], [w, h, t], 0xf6f6f3, "rubber", 0.00036);
      place(
        new T.PlaneGeometry(w - 0.00055, h - 0.00055),
        [x, y, z + t + 0.00007],
        u,
        v,
        sw,
        sh,
      );
    }
  }
  function legends(stop: Point, isolator: Point) {
    // Render lettering along the arc while leaving the mushroom clear.
    c.fillStyle = "#ffcf12";
    c.fillRect(0, 664, 1024, 360);
    c.save();
    c.translate(180, 844);
    c.fillStyle = "#161819";
    c.font = "bold 25px Arial";
    const title = "EMERGENCY STOP";
    const step = 0.151;
    for (let i = 0; i < title.length; i++) {
      c.save();
      c.rotate((i - (title.length - 1) / 2) * step);
      c.fillText(title[i], 0, -137);
      c.restore();
    }
    c.restore();
    place(new T.CircleGeometry(0.044, 64), stop, 4, 668, 352, 352);
    c.fillStyle = "#191c20";
    c.font = "bold 33px Arial";
    c.fillText("I", 552, 703);
    c.fillText("O", 403, 846);
    c.font = "bold 20px Arial";
    c.fillText("ON", 599, 702);
    c.fillText("OFF", 407, 888);
    place(new T.PlaneGeometry(0.071, 0.071), isolator, 376, 668, 352, 352);
    const ink = new T.Mesh(
      mergeGeometries(faces),
      new T.MeshStandardMaterial({ map, roughness: 0.75 }),
    );
    ink.name = "CP01-engraving";
    ink.castShadow = ink.receiveShadow = true;
    p.group.add(ink);
  }
  return { plate, legends };
}

// Revolve a shallow optical cap. An opaque tinted core and a polished dome
// convey the lens depth without a second transparent pass.
function capGeometry(button: boolean) {
  const profile = button
    ? [
        [0.0106, 0],
        [0.0106, 0.003],
        [0.01, 0.0038],
        [0.009, 0.004],
        [0.0087, 0.0036],
        [0, 0.0036],
      ]
    : [
        [0.0114, 0],
        [0.0114, 0.002],
        [0.011, 0.0032],
        [0.0105, 0.0035],
        [0.0104, 0.0048],
        [0.0096, 0.0058],
        [0.006, 0.0066],
        [0, 0.007],
      ];
  return new T.LatheGeometry(
    profile.map(([r, z]) => new T.Vector2(r, z)),
    40,
  ).rotateX(halfPi);
}

export function panelHardware(d: Layout, p: Parts, m: Palette, face: number) {
  const { pitch, lamps, buttons, stop, isolator, deviceRadius: r } = d.panel;
  const { plate, legends } = engraving(p, d);
  const { isolatorX, legend, labelThickness } = d.panel;
  const seat = face + labelThickness;
  const lampCap = capGeometry(false),
    buttonCap = capGeometry(true);
  const black = 0x181c20,
    red = 0xd72119,
    yellow = 0xffcc0d;
  function device(id: string, x: number, y: number, title: string) {
    plate(title, [x, y, face], legend.width, true);
    const node = new T.Group();
    node.name = id;
    node.position.set(x, y, seat);
    node.userData.mounts = { bore: [0, 0, -labelThickness], axis: [0, 0, 1] };
    p.group.add(node);
    p.cylinder(
      [x, y, face + labelThickness / 2],
      r - 0.00025,
      labelThickness,
      black,
      front,
      "rubber",
      40,
    );
    // Batch static gaskets, knurled mounting rings and inset trim with the door.
    p.cylinder(
      [x, y, seat + 0.0007],
      r + 0.005,
      0.0014,
      black,
      front,
      "rubber",
      40,
    );
    p.cylinder(
      [x, y, seat + 0.004],
      r + 0.004,
      0.0054,
      rubber,
      front,
      "rubber",
      40,
    );
    p.cylinder(
      [x, y, seat + 0.007],
      r + 0.0032,
      0.0012,
      slot,
      front,
      "paint",
      40,
    );
    p.cylinder(
      [x, y, seat + 0.008],
      r + 0.0026,
      0.0016,
      black,
      front,
      "rubber",
      40,
    );
    return node;
  }
  function lens(
    id: string,
    x: number,
    y: number,
    title: string,
    color: number,
    emissive: number,
    button = false,
  ) {
    const node = device(id, x, y, title);
    const cap = new T.Mesh(
      button ? buttonCap : lampCap,
      new T.MeshStandardMaterial({
        color,
        emissive,
        emissiveIntensity: 0,
        roughness: emissive ? 0.25 : 0.49,
      }),
    );
    cap.name = id + "-lens";
    cap.position.z = id === "SB02" ? 0.011 : 0.0086;
    cap.castShadow = cap.receiveShadow = true;
    node.add(cap);
    if (id === "SB02")
      p.cylinder(
        [x, y, seat + 0.0098],
        0.0103,
        0.0028,
        black,
        front,
        "rubber",
        36,
      );
  }
  lens("HL01", -pitch, lamps, "CONTROL POWER", 0xb4bdc1, 0xfffaec);
  lens("HL02", 0, lamps, "RUNNING", 0x056339, 0x12de65);
  lens("HL03", pitch, lamps, "FAULT", 0xb0630c, 0xff960b);
  lens("SB01", -0.5 * pitch, buttons, "START", 0x00864d, 0x12de65, true);
  lens("SB02", 0.5 * pitch, buttons, "STOP", 0x292d32, 0, true);
  lens("SB03", 1.5 * pitch, buttons, "RESET", 0x155dab, 0x307dff, true);

  const sx = -1.5 * pitch;
  const selector = device("SA01", sx, buttons, "MANUAL / AUTO");
  const lever = new Parts("SA01-lever", [0, 0, 0.0086], m);
  lever.cylinder([0, 0, 0.002], 0.012, 0.004, black, front, "rubber", 36);
  lever.box([0, 0, 0.009], [0.008, 0.028, 0.014], rubber, "rubber", 0.002);
  lever.box([0, 0.007, 0.016], [0.0017, 0.01, 0.00035], 0xf5f5ee, "paint");
  lever.group.rotation.z = -Math.PI / 4;
  selector.add(lever.finish());
  for (const sign of [-1, 1])
    p.box(
      [sx + sign * 0.013, buttons + 0.013, seat + 0.00012],
      [0.0012, 0.0035, 0.00024],
      black,
      "rubber",
      0,
      [0, 0, (-sign * Math.PI) / 4],
    );

  const es = new Parts("ES01", [0, stop, face], m);
  es.cylinder([0, 0, 0.0015], 0.045, 0.003, yellow, front, "paint", 64);
  es.cylinder([0, 0, 0.0075], 0.016, 0.009, black, front, "rubber", 40);
  es.cylinder([0, 0, 0.012], 0.014, 0.002, slot, front, "paint", 40);
  const head = new Parts("ES01-head", [0, 0, 0.013], m);
  head.cylinder([0, 0, 0.005], 0.011, 0.012, 0x971617, front, "paint", 40);
  head.add(
    new T.LatheGeometry(
      [
        [0.011, 0.009],
        [0.018, 0.011],
        [0.02, 0.013],
        [0.02, 0.02],
        [0.019, 0.022],
        [0.016, 0.023],
        [0, 0.023],
      ].map(([r, z]) => new T.Vector2(r, z)),
      48,
    ),
    [0, 0, 0],
    red,
    "paint",
    front,
  );
  for (const a of [0, Math.PI]) {
    head.add(
      new T.TorusGeometry(0.012, 0.00053, 5, 16, 1.38),
      [0, 0, 0.023],
      0xad1715,
      "paint",
      [0, 0, a + 0.5],
    );
    const tip = a + 0.5;
    head.add(
      new T.ConeGeometry(0.0016, 0.0037, 4),
      [0.012 * Math.cos(tip), 0.012 * Math.sin(tip), 0.023],
      0xad1715,
      "paint",
      [0, 0, tip + Math.PI],
    );
  }
  es.group.add(head.finish());
  p.group.add(es.finish());

  // Only the door operator moves with the door. The extension shaft
  // meets this coupling at the rear face when the door is closed.
  const qs = new Parts("QS01", [isolatorX, isolator, face], m, {
    shaftCoupling: [0, 0, -d.panel.doorThickness],
    shaftAxis: [0, 0, -1],
    interlock: [0, -0.029, -d.panel.doorThickness],
  });
  qs.box([0, 0, 0.002], [0.081, 0.081, 0.004], black, "rubber", 0.002);
  qs.box([0, 0, 0.008], [0.079, 0.079, 0.012], yellow, "paint", 0.003);
  qs.cylinder([0, 0, 0.016], 0.022, 0.004, black, front, "rubber", 48);
  const handle = new Parts("QS01-handle", [0, 0, 0.018], m);
  handle.cylinder([0, 0, 0.004], 0.019, 0.009, red, front, "paint", 48);
  handle.box([0, -0.004, 0.016], [0.014, 0.055, 0.019], red, "paint", 0.003);
  handle.box([0, 0.018, 0.0255], [0.002, 0.008, 0.0004], 0xffefdb, "paint");
  // Open shackle eye moulded into the lower end of the grip.
  handle.add(
    new T.TorusGeometry(0.0054, 0.002, 8, 24),
    [0, -0.022, 0.029],
    0xb82016,
    "paint",
    [0, halfPi, 0],
  );
  qs.group.add(handle.finish());
  p.group.add(qs.finish());
  plate("MAIN ISOLATOR", [isolatorX, isolator + 0.058, face], 0.052);
  plate("CP01", [0.239, d.cabinet[1] - 0.084, face], 0.034);
  legends([0, stop, face + 0.0031], [isolatorX, isolator, face + 0.0141]);
}
