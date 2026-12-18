import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Point } from "../config";

export const halfPi = Math.PI / 2;
export const front: Point = [halfPi, 0, 0];
export const along: Point = [0, 0, halfPi];
const zero: Point = [0, 0, 0];
export const aluminium = 0xc0c7cd,
  slot = 0x34404c,
  rubber = 0x242a30,
  steel = 0x8b959e,
  bolt = 0xc9cfd2;
type Finish = "alloy" | "paint" | "rubber" | "paper" | "glass";
export type Palette = Record<Finish, T.MeshStandardMaterial>;
export function texture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext("2d")!);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}
function grain(strength: number, streak: number) {
  let seed = 846;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const map = texture(256, 256, (c) => {
    const pixels = c.createImageData(256, 256);
    for (let j = 0; j < 256; j++) {
      const line = random() * streak;
      for (let i = 0; i < 256; i++) {
        const v = 255 - line - strength * random();
        pixels.data.set([v, v, v, 255], (j * 256 + i) * 4);
      }
    }
    c.putImageData(pixels, 0, 0);
  });
  map.wrapS = map.wrapT = T.RepeatWrapping;
  return map;
}
export function palette(): Palette {
  const finish = (
    metalness: number,
    roughness: number,
    map: T.Texture | null = null,
  ) =>
    new T.MeshStandardMaterial({
      vertexColors: true,
      metalness,
      roughness,
      map,
    });
  return {
    alloy: finish(0.72, 0.29, grain(5, 14)),
    paint: finish(0.24, 0.32),
    rubber: finish(0.04, 0.8, grain(20, 4)),
    paper: finish(0, 0.94, grain(34, 4)),
    glass: finish(0.32, 0.16),
  };
}
// Merge static pieces within each replaceable assembly. Fasteners use one unit hexagon.
export class Parts {
  group = new T.Group();
  private batches = new Map<Finish, T.BufferGeometry[]>();
  private hardware: T.Matrix4[] = [];
  private palette: Palette;
  constructor(
    id: string,
    origin: Point,
    materials: Palette,
    mounts: Record<string, Point> = {},
  ) {
    this.group.name = id;
    this.group.position.set(...origin);
    this.group.userData.mounts = mounts;
    this.palette = materials;
  }
  add(
    source: T.BufferGeometry,
    p: Point,
    color: number,
    finish: Finish,
    rot: Point = zero,
  ) {
    const geo = source.index ? source.toNonIndexed() : source;
    geo.applyMatrix4(
      new T.Matrix4()
        .makeRotationFromEuler(new T.Euler(...rot))
        .setPosition(...p),
    );
    const { position, normal, uv } = geo.attributes;
    const colors = new Float32Array(position.count * 3);
    const tint = new T.Color(color);
    for (let i = 0; i < position.count; i++) {
      // Project in metres to preserve grain scale across different stock lengths.
      const x = position.getX(i),
        y = position.getY(i),
        z = position.getZ(i);
      // Darken the low edges where they meet the belt or floor.
      const shade =
        finish === "paper"
          ? 1 + Math.min(0, y - 0.1) * 1.04
          : Math.min(1, 0.66 + Math.max(0, y + this.group.position.y) * 0.34);
      tint
        .clone()
        .multiplyScalar(shade)
        .toArray(colors, i * 3);
      const u = Math.abs(normal.getX(i)) > 0.7 ? z : x;
      const v = Math.abs(normal.getY(i)) > 0.7 ? z : y;
      uv.setXY(i, u * 4, v * 4);
    }
    geo.setAttribute("color", new T.BufferAttribute(colors, 3));
    if (!this.batches.has(finish)) this.batches.set(finish, []);
    this.batches.get(finish)!.push(geo);
  }
  box(
    p: Point,
    size: Point,
    color: number,
    finish: Finish = "alloy",
    bevel = 0,
    rot: Point = zero,
  ) {
    this.add(
      bevel
        ? new RoundedBoxGeometry(...size, 1, bevel)
        : new T.BoxGeometry(...size),
      p,
      color,
      finish,
      rot,
    );
  }
  cylinder(
    p: Point,
    r: number,
    length: number,
    color: number,
    rot: Point = zero,
    finish: Finish = "alloy",
    segments = 24,
  ) {
    this.add(
      new T.CylinderGeometry(r, r, length, segments),
      p,
      color,
      finish,
      rot,
    );
  }
  hex(p: Point, r = 0.009, rot: Point = front, depth = 0.007) {
    this.hardware.push(
      new T.Matrix4().compose(
        new T.Vector3(...p),
        new T.Quaternion().setFromEuler(new T.Euler(...rot)),
        new T.Vector3(r, depth, r),
      ),
    );
  }
  hose(points: Point[], r: number, color: number) {
    const curve = new T.CatmullRomCurve3(
      points.map((p) => new T.Vector3(...p)),
    );
    this.add(
      new T.TubeGeometry(curve, points.length * 4, r, 8, false),
      zero,
      color,
      "rubber",
    );
  }
  decal(
    p: Point,
    w: number,
    h: number,
    map: T.Texture,
    rot: Point = zero,
    opacity = 1,
  ) {
    const material = new T.MeshStandardMaterial({
      map,
      transparent: true,
      opacity,
      roughness: 0.54,
      depthWrite: false,
    });
    const face = new T.Mesh(new T.PlaneGeometry(w, h), material);
    face.position.set(...p);
    face.rotation.set(...rot);
    face.receiveShadow = true;
    this.group.add(face);
  }
  // Each carton has five independent printed faces but just two inks.
  combineDecals() {
    const byMap = new Map<
      T.Texture,
      T.Mesh<T.PlaneGeometry, T.MeshStandardMaterial>[]
    >();
    for (const child of this.group.children) {
      if (!(child instanceof T.Mesh)) continue;
      const map = child.material.map;
      if (!byMap.has(map)) byMap.set(map, []);
      byMap.get(map)!.push(child);
    }
    for (const faces of byMap.values()) {
      const merged = mergeGeometries(
        faces.map((face) => {
          face.updateMatrix();
          this.group.remove(face);
          return face.geometry.applyMatrix4(face.matrix);
        }),
      );
      const mesh = new T.Mesh(merged, faces[0].material);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }
  finish() {
    this.batches.forEach((geos, finish) => {
      const mesh = new T.Mesh(mergeGeometries(geos), this.palette[finish]);
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
    });
    this.batches.clear();
    if (this.hardware.length) {
      const heads = new T.InstancedMesh(
        new T.CylinderGeometry(1, 1, 1, 6),
        new T.MeshStandardMaterial({
          metalness: 0.72,
          roughness: 0.32,
          color: bolt,
        }),
        this.hardware.length,
      );
      this.hardware.forEach((m, i) => heads.setMatrixAt(i, m));
      this.group.add(heads);
    }
    return this.group;
  }
}
