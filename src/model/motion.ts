import { trackingOverlay, type Overlays } from "./trackingOverlay";
import * as T from "three";
import { packages } from "./pack";
import type { Transfer } from "../sim/rejectStation";
import type { Appearance } from "../sim/quality";
import { machine as d } from "../config";
import type { Simulation } from "../sim/engine";
import {
  Parts,
  front,
  halfPi,
  steel,
  slot,
  texture,
  type Palette,
} from "./parts";

// Unwrap the entire endless skin in travel order. Both runs and both
// semicircles use one map with an integer number of repeats around the loop.
function belt() {
  const points: [number, number, number, number][] = [];
  for (const side of [1, -1]) {
    const r = side === 1 ? d.radius : d.tailRadius,
      x = side === 1 ? d.end : d.tailX;
    for (let i = 0; i <= 48; i++) {
      const a = (Math.PI * i) / 48,
        nx = side * Math.sin(a),
        ny = side * Math.cos(a);
      points.push([x + r * nx, d.surface - r + r * ny, nx, ny]);
    }
  }
  points.push(points[0]);
  const pos: number[] = [],
    uv: number[] = [],
    indices: number[] = [],
    normals: number[] = [];
  let length = 0;
  for (let i = 0; i < points.length; i++) {
    const [x, y, nx, ny] = points[i];
    if (i) length += Math.hypot(x - points[i - 1][0], y - points[i - 1][1]);
    const n = i * 8;
    for (const [a, b] of [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
    ]) {
      for (const j of [a, b]) {
        const t = j >= 2 ? d.beltThickness : 0;
        const z = j === 0 || j === 3 ? -d.beltWidth / 2 : d.beltWidth / 2;
        pos.push(x - t * nx, y - t * ny, z);
        uv.push(length, (z + d.beltWidth / 2) / d.beltWidth);
        normals.push(
          ...(a === 0
            ? [nx, ny, 0]
            : a === 2
              ? [-nx, -ny, 0]
              : [0, 0, a === 1 ? 1 : -1]),
        );
      }
      const k = n + 2 * a;
      if (i < points.length - 1)
        indices.push(k, k + 1, k + 8, k + 8, k + 1, k + 9);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  const map = texture(1024, 512, (c) => {
    c.fillStyle = "#f1f1f1";
    c.fillRect(0, 0, 1024, 512);
    let seed = 42;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 33000; i++) {
      c.fillStyle = rand() < 0.5 ? "#1010100e" : "#ffffff99";
      c.fillRect(rand() * 1024, rand() * 512, rand() * 10 + 1, 1);
    }
    // Slightly angled splice and intermittent edge witness marks.
    c.fillStyle = "#13131349";
    c.transform(1, 0, 0.12, 1, 0, 0);
    c.fillRect(280, 0, 3, 512);
    c.fillStyle = "#ffffffaa";
    c.fillRect(284, 0, 1, 512);
    c.resetTransform();
    for (const y of [12, 494]) {
      c.fillStyle = "#30303050";
      for (let x = 44; x < 1024; x += 256) c.fillRect(x, y, 32, 5);
    }
  });
  map.wrapS = T.RepeatWrapping;
  map.repeat.x = Math.round(length / 1.35) / length;
  const mesh = new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({
      color: 0x33373b,
      metalness: 0.04,
      roughness: 0.8,
      map,
    }),
  );
  mesh.name = "CV-01-belt";
  mesh.receiveShadow = mesh.castShadow = true;
  return mesh;
}

function rollers(m: Palette, root: T.Group) {
  const cv = root.getObjectByName("CV-01")!;
  const drums = [d.tailX, d.end].map((x, i) => {
    const r = (i ? d.driveDiameter : d.returnDiameter) / 2;
    const p = new Parts(
      i ? "drive" : "return",
      [x, d.surface - r - d.beltThickness, 0],
      m,
    );
    p.cylinder([0, 0, 0], r, d.beltWidth + 0.018, steel, front, "alloy", 64);
    p.cylinder([0, 0, 0], 0.021, d.side * 2, steel, front);
    for (const side of [-1, 1]) {
      const z = side * (d.side + d.rail / 2 + 0.043);
      p.cylinder([0, 0, z], 0.016, 0.009, steel, front);
      p.box([0, 0.009, z + side * 0.0046], [0.004, 0.011, 0.0004], slot);
      p.box(
        [0, r * 0.63, side * (d.beltWidth / 2 + 0.0091)],
        [0.006, r * 0.57, 0.0004],
        slot,
      );
    }
    const g = p.finish();
    cv.add(g);
    return g;
  });
  const idlers = d.stations.map((x, i) => {
    const r = d.idlerDiameter / 2;
    const p = new Parts("idler" + i, [x, d.returnY(x) - r, 0], m);
    p.cylinder([0, 0, 0], r, d.side * 2 - d.rail - 0.005, steel, front);
    p.box([0, r, 0], [0.002, 0.0002, d.beltWidth], slot);
    const g = p.finish();
    cv.add(g);
    return g;
  });
  const motor = root.getObjectByName("M-01-housing")!;
  const shaft = new Parts("gear-output", [0, 0, 0.154], m);
  shaft.cylinder([0, 0, 0], 0.029, 0.006, slot, front);
  shaft.box([0, 0.019, 0.0031], [0.004, 0.014, 0.0004], steel);
  const output = shaft.finish();
  const [x, y] = motor.userData.mounts.input;
  const fan = new Parts("motor-shaft", [x, y, 0.454], m);
  fan.cylinder([0, 0, 0], 0.018, 0.004, steel, front);
  for (let i = 0; i < 5; i++) {
    const a = (i * 2 * Math.PI) / 5;
    fan.box(
      [0.04 * Math.cos(a), 0.04 * Math.sin(a), 0],
      [0.061, 0.012, 0.003],
      0x495761,
      "alloy",
      0,
      [0, 0, a],
    );
  }
  const rotor = fan.finish();
  const gear = new T.Group();
  gear.name = "GB-01";
  gear.add(output);
  motor.add(gear, rotor);
  return { drums, idlers, output, rotor };
}

function eye(root: T.Group, i: number) {
  const mount = root.getObjectByName("PE-0" + (i + 1))!;
  const led = new T.Mesh(
    new T.SphereGeometry(0.0065, 12, 8),
    new T.MeshStandardMaterial({ color: 0x593e15, emissive: 0xff9b17 }),
  );
  led.position.set(0, d.paths[i].y - d.axis, 0.06);
  mount.add(led);
  return led.material;
}

function guides() {
  const group = new T.Group();
  const material = new T.MeshBasicMaterial({
    color: 0xff5020,
    transparent: true,
    opacity: 0.65,
    depthTest: false,
    depthWrite: false,
  });
  for (const b of d.paths) {
    const path = new T.Mesh(
      new T.CylinderGeometry(d.beamRadius, d.beamRadius, b.half * 2, 8),
      material,
    );
    if (b.axis === "z") path.rotation.x = halfPi;
    else path.rotation.z = halfPi;
    path.position.set(b.x, b.y, b.z);
    path.renderOrder = 10;
    group.add(path);
  }
  for (let i = 0; i < d.maxProducts; i++) {
    const wire = new T.LineSegments(
      new T.EdgesGeometry(new T.BoxGeometry()),
      new T.LineBasicMaterial({ color: 0xe45923 }),
    );
    group.add(wire);
  }
  group.visible = false;
  return group;
}

function cartonPool(root: T.Group) {
  const contact = texture(256, 256, (c) => {
    for (const blur of [5, 17]) {
      c.filter = "blur(" + blur + "px)";
      c.fillStyle = "rgba(0,0,0,.7)";
      c.fillRect(34, 34, 188, 188);
    }
  });
  const shadow = new T.MeshBasicMaterial({
    map: contact,
    transparent: true,
    depthWrite: false,
  });
  // Clip the contact patch to the planar belt at both transfer points.
  shadow.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "varying float worldX;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nworldX=(modelMatrix*instanceMatrix*vec4(position,1.)).x;",
      );
    shader.fragmentShader =
      "varying float worldX;\n" +
      shader.fragmentShader.replace(
        "#include <clipping_planes_fragment>",
        "if(worldX<" +
          d.tailX.toFixed(6) +
          " || worldX>" +
          d.end.toFixed(6) +
          ") discard;",
      );
  };
  const [w, h, b] = d.pack;
  const packs = packages();
  const { group, fold } = packs;
  const pad = new T.InstancedMesh(
    new T.PlaneGeometry((w * 256) / 188, (b * 256) / 188).rotateX(-halfPi),
    shadow,
    d.maxProducts + 1,
  );
  pad.frustumCulled = false;
  group.add(pad);
  root.add(group);
  const matrix = new T.Matrix4();
  const meshes = [fold, pad];
  for (const mesh of meshes) mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  function place(i: number, x: number, appearance: Appearance) {
    packs.place(appearance, matrix.makeTranslation(x, d.surface + h / 2, 0));
    pad.setMatrixAt(i, matrix.makeTranslation(x, d.surface + 0.00035, 0));
    const trim = appearance.crushed ? 0.038 : 0;
    matrix.makeScale(1, 1, 1 - trim / (b - 0.005));
    matrix.setPosition(x - w / 2, d.surface + h * 0.8, trim / 2);
    fold.setMatrixAt(i * 2, matrix);
    fold.setMatrixAt(
      i * 2 + 1,
      matrix.makeTranslation(x + w / 2, d.surface + h * 0.8, 0),
    );
  }
  const pose = new T.Matrix4(),
    rot = new T.Euler();
  function diverted(i: number, p: Transfer, shift = 0) {
    const { product, y, z, tilt, yaw } = p;
    pose
      .makeRotationFromEuler(rot.set(tilt, yaw, 0, "YXZ"))
      .setPosition(product.x, y, z + shift);
    packs.place(product.appearance, pose);
    const trim = product.appearance.crushed ? 0.038 : 0;
    matrix
      .makeScale(1, 1, 1 - trim / (b - 0.005))
      .setPosition(-w / 2, h * 0.3, trim / 2);
    fold.setMatrixAt(i * 2, matrix.premultiply(pose));
    fold.setMatrixAt(
      i * 2 + 1,
      matrix.makeTranslation(w / 2, h * 0.3, 0).premultiply(pose),
    );
  }
  function finish(count: number, onBelt: number) {
    packs.finish();
    pad.count = onBelt;
    fold.count = 2 * count;
    for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
  }
  return { place, diverted, finish, begin: packs.begin };
}

export function motion(root: T.Group, m: Palette) {
  const skin = belt();
  root.getObjectByName("CV-01")!.add(skin);
  const { drums, idlers, output, rotor } = rollers(m, root);
  const lamps = [0, 1, 2].map((i) => {
    const lamp = root.getObjectByName("lens" + i)!.children[0] as T.Mesh<
      T.BufferGeometry,
      T.MeshStandardMaterial
    >;
    lamp.material.emissive.setHex([0x20ef86, 0xffae19, 0xff3224][i]);
    return lamp.material;
  });
  const indicators = ["HL01", "HL02", "HL03"].map(
    (id) =>
      (
        root.getObjectByName(id + "-lens") as T.Mesh<
          T.BufferGeometry,
          T.MeshStandardMaterial
        >
      ).material,
  );
  const selector = root.getObjectByName("SA01-lever")!,
    isolator = root.getObjectByName("QS01-handle")!,
    mushroom = root.getObjectByName("ES01-head")!;
  const buttons = ["SB01", "SB02", "SB03"].map((name) =>
    root.getObjectByName(name + "-lens")!,
  );
  const base = buttons.map((b) => b.position.z);
  let lastTime = 0;
  function approach(v: number, target: number, step: number) {
    return v + Math.min(step, Math.max(-step, target - v));
  }
  const leds = [eye(root, 0), eye(root, 1), eye(root, 2)];
  const lens = new T.BoxGeometry(0.007, 0.0022, 0.009);
  function indicator(name: string, x: number, y: number, z: number) {
    const led = new T.Mesh(
      lens,
      new T.MeshStandardMaterial({ color: 0x523615, emissive: 0xffa516 }),
    );
    led.position.set(x, y, z);
    root.getObjectByName(name)!.add(led);
    return led.material;
  }
  const home = indicator("CY-01A", 0, 0.0082, 0),
    end = indicator("CY-01B", 0, 0.0082, 0);
  const confirm = indicator("PE-04", 0.024, 0.019, 0),
    full = indicator("PE-05", 0.024, 0.019, 0);
  const valve = indicator("SV-01", 0.001, -0.056, 0.067);
  const pressure = indicator("PS-01", 0.002, -0.015, 0.069);
  const needle = root.getObjectByName("FR-01-needle")!;
  const inlet = root.getObjectByName("Feed wheel")!,
    outlet = root.getObjectByName("Exit wheel")!;
  const bin = root.getObjectByName("Reject bin")!;
  const camera = indicator("CAM-01", 0.02, d.cameraHeight + 0.081, 0.033);
  const trigger = indicator("CAM-01", -0.02, d.cameraHeight + 0.081, 0.033);
  const debug = guides();
  root.add(debug);
  let overlay: ReturnType<typeof trackingOverlay> | undefined;
  const pool = cartonPool(root);
  const coupling = root.getObjectByName("ENC-01-coupling")!;
  const slide = root.getObjectByName("CY-01-slide")!;
  function update(
    sim: Simulation,
    showBeams: boolean,
    extended: boolean,
    sample: boolean,
    travel = sim.displayTravel,
    show?: Overlays,
  ) {
    const s = sim.state,
      t = travel;
    skin.material.map!.offset.x = -((t * skin.material.map!.repeat.x) % 1);
    output.rotation.z = drums[1].rotation.z = (-2 * t) / d.driveDiameter;
    drums[0].rotation.z = (-2 * t) / d.returnDiameter;
    rotor.rotation.z = output.rotation.z * d.ratio;
    for (const g of idlers) g.rotation.z = (2 * t) / d.idlerDiameter;
    const i = s.inputs,
      power = i.QS01_Power;
    const dt = sim.panelMoving ? Math.max(0, s.time - lastTime) : 1;
    lastTime = s.time;
    selector.rotation.z = approach(
      selector.rotation.z,
      i.SA01_Auto ? -Math.PI / 4 : Math.PI / 4,
      dt * 12,
    );
    isolator.rotation.z = approach(
      isolator.rotation.z,
      power ? 0 : halfPi,
      dt * 10,
    );
    mushroom.position.z = approach(
      mushroom.position.z,
      i.ES01_Latched ? 0.007 : 0.013,
      dt * 0.07,
    );
    for (let j = 0; j < 3; j++) {
      const down =
        j === 0 ? i.SB01_Start : j === 1 ? i.SB02_Stop : i.SB03_Reset;
      buttons[j].position.z = approach(
        buttons[j].position.z,
        base[j] - (down ? 0.0026 : 0),
        dt * 0.05,
      );
    }
    indicators[0].emissiveIntensity = power ? 0.48 : 0;
    indicators[1].emissiveIntensity =
      power && s.outputs.StackLight_Green ? 0.78 : 0;
    indicators[2].emissiveIntensity =
      power && (s.mechanical.fault || s.outputs.StackLight_Red) ? 0.82 : 0;
    lamps[0].emissiveIntensity = power && s.outputs.StackLight_Green ? 0.72 : 0;
    lamps[1].emissiveIntensity = power && s.outputs.StackLight_Amber ? 0.75 : 0;
    lamps[2].emissiveIntensity = power && s.outputs.StackLight_Red ? 0.7 : 0;
    for (let i = 0; i < leds.length; i++)
      leds[i].emissiveIntensity = power && s.sensors[i].detected ? 1.4 : 0;
    debug.visible = showBeams;
    if (
      show &&
      !sample &&
      (show.camera || show.centres || show.ids || show.stop || show.reject)
    ) {
      overlay ??= trackingOverlay(root);
      overlay.update(sim.tracking, show);
    } else if (overlay) overlay.group.visible = false;
    coupling.rotation.z = drums[0].rotation.z;
    const station = sim.station;
    if (s.outputs.Feed_Enable || s.outputs.Feed_Once)
      inlet.rotation.z = t / 0.03;
    outlet.rotation.z = t / 0.03;
    needle.rotation.z = 2.25 - (4.5 * station.bar) / 8;
    pressure.emissive.setHex(0x49fca6);
    pressure.emissiveIntensity = power && station.pressure ? 1.7 : 0;
    const online =
      power && !sim.services.visionTrip && sim.services.cameraConnected;
    const busy = i.Inspection_Busy;
    const last = sim.history.vision.history[0];
    camera.emissive.setHex(
      busy ? 0xffa516 : last?.status === "Pass" ? 0x49fca6 : 0xff3128,
    );
    camera.emissiveIntensity = online && (busy || last) ? 1.8 : 0;
    trigger.emissiveIntensity =
      online && s.time - (sim.inspection.latest?.acquiredAt ?? -1) < 0.09
        ? 2
        : 0;
    const u = station.serviceProgress;
    const shift =
      d.service.binTravel * Math.sin(Math.PI * Math.min(1, u * 1.45)) ** 2;
    bin.position.z = d.binZ + shift;
    slide.position.z = extended ? d.cy.extended : station.face;
    home.emissiveIntensity =
      power && !extended && s.inputs.CY01_Retracted ? 1.5 : 0;
    end.emissiveIntensity =
      power && (extended || s.inputs.CY01_Extended) ? 1.5 : 0;
    confirm.emissiveIntensity =
      power && s.inputs.PE04_RejectConfirmed ? 1.5 : 0;
    full.emissiveIntensity = power && s.inputs.PE05_BinFull ? 1.5 : 0;
    valve.emissiveIntensity = power && s.outputs.SV01_Extend ? 1.5 : 0;
    pool.begin(sim.production);
    // A static artwork sample or an empty stroke envelope only affects rendering.
    let count = 0;
    for (let i = 0; i < d.maxProducts; i++) {
      const wire = debug.children[i + d.paths.length];
      const p = s.products[i];
      wire.visible = false;
      if (sample ? i !== 0 : !p) continue;
      const x = sample ? 0 : Math.max(d.tailX, p.offset + t);
      if (extended && Math.abs(x - d.reject) < (d.opening + d.pack[0]) / 2)
        continue;
      pool.place(count++, x, sample ? sim.production.good : p.appearance);
      if (showBeams) {
        wire.visible = true;
        wire.position.set(x, d.surface + d.pack[1] / 2, 0);
        wire.scale.set(...d.pack);
      }
    }
    if (!sample && sim.lastExit) {
      const x = t + sim.lastExit.offset;
      if (x < d.length / 2 + 0.282)
        pool.place(count++, x, sim.lastExit.appearance);
    }
    const beltCount = count;
    if (!sample) {
      if (station.transfer && !extended)
        pool.diverted(count++, station.transfer);
      if (u < 0.35)
        for (const pack of station.visible) pool.diverted(count++, pack, shift);
    }
    pool.finish(count, beltCount);
  }
  return { update, debug };
}
