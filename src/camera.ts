import { Box3, Group, PerspectiveCamera, Vector3 } from "three";

export function bounds(root: Group) {
  return root.children.map((group) => new Box3().setFromObject(group));
}

// Fit each assembly separately, avoiding the large empty corners between the
// cabinet and discharge. Solve the perspective constraints in camera space.
export function home(
  camera: PerspectiveCamera,
  boxes: Box3[],
  width: number,
  height: number,
) {
  const portrait = width < height;
  const wide = width / height > 1.85;
  const angle = portrait ? 1.31 : wide ? 0.46 : 0.56;
  const elevation = portrait ? 0.765 : wide ? 0.28 : 0.395;
  const back = new Vector3().setFromSphericalCoords(
    1,
    Math.PI / 2 - elevation,
    angle,
  );
  const right = new Vector3(back.z, 0, -back.x).normalize();
  const up = new Vector3().crossVectors(back, right);
  const points = boxes.flatMap(({ min, max }) =>
    [min.x, max.x].flatMap((x) =>
      [min.y, max.y].flatMap((y) =>
        [min.z, max.z].map((z) => {
          const p = new Vector3(x, y, z);
          return new Vector3(right.dot(p), up.dot(p), back.dot(p));
        }),
      ),
    ),
  );
  const ty = Math.tan((camera.fov * Math.PI) / 360);
  const tx = (ty * width) / height;
  const limitX = tx * (portrait ? 0.91 : 0.895);
  const limitY = ty * (portrait ? 0.68 : height < 500 ? 0.7 : 0.745);
  function extent(axis: "x" | "y", slope: number) {
    const high = Math.max(...points.map((p) => p[axis] + p.z * slope));
    const low = Math.min(...points.map((p) => p[axis] - p.z * slope));
    return { mid: (high + low) / 2, depth: (high - low) / (2 * slope) };
  }
  const horizontal = extent("x", limitX),
    vertical = extent("y", limitY);
  const distance = Math.max(horizontal.depth, vertical.depth);
  const centerDepth = boxes
    .reduce((b, a) => b.union(a), new Box3())
    .getCenter(new Vector3())
    .dot(back);
  const target = right
    .clone()
    .multiplyScalar(horizontal.mid)
    .addScaledVector(
      up,
      vertical.mid -
        (portrait ? 0.105 : wide ? 0.03 : 0) * ty * (distance - centerDepth),
    )
    .addScaledVector(back, centerDepth);
  const position = target.clone().addScaledVector(back, distance - centerDepth);
  return { target, position, distance: distance - centerDepth };
}

export function constrainPan(
  target: Vector3,
  position: Vector3,
  boxes: Box3[],
  margin = 0.18,
) {
  const nearest = boxes.reduce((a, b) =>
    a.distanceToPoint(target) < b.distanceToPoint(target) ? a : b,
  );
  const delta = nearest.clampPoint(target, new Vector3()).sub(target);
  if (delta.length() > margin) {
    delta.setLength(delta.length() - margin);
    target.add(delta);
    position.add(delta);
  }
}
