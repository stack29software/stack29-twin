import * as T from "three";
import { machine as d } from "../config";
import type { ProductTracker } from "../sim/tracking";
import { texture } from "./parts";

export const overlayNames = {
  centres: "Estimated centres",
  ids: "Tracking IDs",
  camera: "Acquisition line",
  reject: "Rejection target",
  stop: "Predicted stop initiation",
};
export type Overlays = Record<keyof typeof overlayNames, boolean>;
export function trackingOverlay(root: T.Group) {
  const group = new T.Group();
  group.name = "Tracking diagnostics";
  root.add(group);
  const height = d.surface + d.pack[1] + 0.003;
  const mark = (color: number) =>
    new T.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.88,
      depthTest: false,
      depthWrite: false,
    });
  const line = (color: number, x: number) => {
    const obj = new T.Mesh(
      new T.BoxGeometry(0.004, 0.002, d.beltWidth),
      mark(color),
    );
    obj.position.set(x, height, 0);
    obj.renderOrder = 11;
    group.add(obj);
    return obj;
  };
  const camera = line(0x008bb4, d.vision.x),
    reject = line(0xf19632, d.reject),
    stop = line(0xeb5f3a, 0);
  const ring = new T.RingGeometry(0.009, 0.014, 20).rotateX(-Math.PI / 2);
  const ink = mark(0x34d8d0);
  const slots = Array.from({ length: d.tracking.capacity }, () => {
    const centre = new T.Mesh(ring, ink);
    centre.renderOrder = 12;
    const map = texture(160, 52, () => {});
    const label = new T.Sprite(
      new T.SpriteMaterial({ map, depthTest: false, depthWrite: false }),
    );
    label.scale.set(0.162, 0.053, 1);
    label.renderOrder = 13;
    group.add(label, centre);
    return { centre, label, map, id: 0 };
  });
  function update(tracker: ProductTracker, show: Overlays) {
    group.visible = true;
    camera.visible = show.camera;
    reject.visible = show.reject;
    stop.visible = show.stop;
    stop.position.x =
      d.reject - tracker.braking - tracker.speed * d.stepSeconds;
    for (let j = 0; j < slots.length; j++) {
      const t = tracker.active[j],
        slot = slots[j];
      slot.label.visible = !!t && show.ids;
      slot.centre.visible = !!t && show.centres;
      if (!t) continue;
      slot.centre.position.set(t.centre, height, 0);
      slot.label.position.set(t.centre, height + 0.074, 0);
      if (show.ids && t.id !== slot.id) {
        const c = slot.map.image.getContext("2d")!;
        c.fillStyle = "#173042";
        c.fillRect(0, 0, 160, 52);
        c.fillStyle = "#fff";
        c.font = "bold 30px Arial";
        c.textAlign = "center";
        c.fillText("TR-" + t.id, 80, 37, 150);
        slot.map.needsUpdate = true;
        slot.id = t.id;
      }
    }
  }
  return { group, update };
}
