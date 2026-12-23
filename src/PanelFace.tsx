import { useEffect, useMemo, type RefObject } from "react";
import { createPortal, useThree, useFrame } from "@react-three/fiber";
import type { Object3D } from "three";
import { Vector3 } from "three";
import { cellState } from "./sim/operator";
import { machine as d } from "./config";
import type { Runtime } from "./runtime";
import { texture } from "./model/parts";

export const outward = new Vector3(
  Math.sin(d.cabinetAngle),
  0,
  Math.cos(d.cabinetAngle),
);
export const panelCenter = new Vector3(...d.enclosure).addScaledVector(
  outward,
  d.cabinet[2] / 2 + 0.0434,
);
panelCenter.y = d.panel.hmi;

// Project the two targets into the viewer, keeping readable, keyboard-accessible
// buttons at a constant screen size. No animation loop or React state per frame.
const screenEdge = panelCenter
  .clone()
  .addScaledVector(new Vector3(outward.z, 0, -outward.x), -0.186);
const handle = new Vector3(...d.panel.handle)
  .applyAxisAngle(new Vector3(0, 1, 0), d.cabinetAngle)
  .add(new Vector3(...d.enclosure));

export function PanelTargets({
  runtime,
  screen,
  door,
}: {
  runtime: Runtime;
  screen: RefObject<HTMLDivElement | null>;
  door: RefObject<HTMLDivElement | null>;
}) {
  const projected = useMemo(() => new Vector3(), []);
  useFrame(({ camera, size: { width, height } }) => {
    const front =
      !runtime.doorOpen &&
      runtime.view !== "Inspection camera" &&
      projected
        .copy(camera.position)
        .sub(panelCenter)
        .normalize()
        .dot(outward) > 0.15;
    function place(
      el: HTMLDivElement | null,
      point: Vector3,
      isScreen: boolean,
    ) {
      if (!el) return;
      const p = projected.copy(point).project(camera);
      const x = Math.round(((1 + p.x) * width) / 2),
        y = Math.round(((1 - p.y) * height) / 2);
      const hide =
        !front ||
        Math.abs(p.z) > 1 ||
        x < 6 ||
        x > width - 6 ||
        y < 60 ||
        y > height - 55 ||
        (isScreen && !runtime.sim.state.inputs.QS01_Power);
      if (hide) {
        if (!el.hidden) el.hidden = true;
        return;
      }
      const key = [x, y, width, height].join("/");
      if (el.hidden) el.hidden = false;
      if (el.dataset.pose === key) return;
      el.dataset.pose = key;
      const half = isScreen ? 53 : 66;
      const side = isScreen || x > width - 2 * half - 32 ? -1 : 1;
      const vertical = width < 530 && height > width;
      const centreX = Math.min(
        width - half - 10,
        Math.max(half + 10, x + (vertical ? 0 : side * (half + 35))),
      );
      const centreY = Math.max(
        82,
        Math.min(
          height - 70,
          y +
            (isScreen ? -1 : 1) *
              (vertical ? 92 : Math.abs(centreX - x) < half + 15 ? 56 : 24),
        ),
      );
      const dx = centreX - x,
        dy = centreY - y;
      el.style.transform = "translate(" + x + "px," + y + "px)";
      el.style.setProperty("--dx", dx + "px");
      el.style.setProperty("--dy", dy + "px");
      el.style.setProperty("--length", Math.hypot(dx, dy) + "px");
      el.style.setProperty("--angle", Math.atan2(dy, dx) + "rad");
    }
    place(screen.current, screenEdge, true);
    place(door.current, handle, false);
  });
  return null;
}

export function PanelFace({
  runtime,
  open,
  door,
  cabinet,
}: {
  runtime: Runtime;
  open: () => void;
  door: Object3D;
  cabinet: () => void;
}) {
  const map = useMemo(() => texture(640, 360, () => {}), []);
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);

  useEffect(() => {
    const c = map.image.getContext("2d")!;
    let previous = "";
    const draw = () => {
      const { mechanical: m, inputs: i } = runtime.sim.state;
      const mode = cellState(runtime.sim.sequence, i, runtime.sim.state.mode);
      const sku = runtime.sim.production.recipe.id;
      const count = runtime.sim.history.production.accepted;
      const key = [
        mode,
        i.QS01_Power,
        sku,
        i.SA01_Auto,
        m.actualHz.toFixed(1),
        count,
        i.PE01_Detected,
        i.PE02_Detected,
      ].join("/");
      if (key === previous) return;
      previous = key;
      if (!i.QS01_Power) {
        c.fillStyle = "#0c1116";
        c.fillRect(0, 0, 640, 360);
        map.needsUpdate = true;
        invalidate();
        return;
      }
      c.fillStyle = "#102234";
      c.fillRect(0, 0, 640, 360);
      c.fillStyle = "#223b50";
      c.fillRect(0, 0, 640, 76);
      c.font = "bold 35px Arial";
      c.fillStyle = "white";
      c.fillText("IC-01 · " + sku, 24, 51);
      c.textAlign = "right";
      c.fillStyle = mode === "Running" ? "#70e6b8" : "#ffd181";
      c.fillText(mode, 612, 51);
      c.textAlign = "left";
      c.fillStyle = "#bdd1e1";
      c.font = "26px Arial";
      c.fillText("VFD-01", 26, 127);
      c.fillText("ACCEPTED", 360, 127);
      c.fillStyle = "white";
      c.font = "bold 59px Arial";
      c.fillText(m.actualHz.toFixed(1) + " Hz", 24, 198);
      c.fillText(String(count), 360, 198);
      for (const [x, label, on] of [
        [24, "PE-01", i.PE01_Detected],
        [332, "PE-02", i.PE02_Detected],
      ] as const) {
        c.fillStyle = on ? "#87e6c1" : "#334a60";
        c.fillRect(x, 230, 280, 60);
        c.fillStyle = on ? "#0e3027" : "#ffffff";
        c.font = "bold 26px Arial";
        c.fillText(label + (on ? "   Detected" : "   Clear"), x + 15, 269);
      }
      c.fillStyle = "#d9e5f1";
      c.font = "24px Arial";
      c.fillText(
        "Stack29     /     " +
          (runtime.sim.external
            ? "OpenPLC controller"
            : "Simulated controller") +
          "     /     " +
          (i.SA01_Auto ? "Auto" : "Manual"),
        24,
        337,
      );
      map.needsUpdate = true;
      invalidate();
    };
    draw();
    const timer = setInterval(draw, 125);
    return () => {
      clearInterval(timer);
      map.dispose();
      gl.domElement.style.cursor = "";
    };
  }, [runtime, map, invalidate, gl]);
  const { pitch, buttons, isolatorX, isolator, stop } = d.panel;
  return createPortal(
    <>
      <group>
        <mesh
          position={d.panel.handle}
          onPointerOver={() => {
            gl.domElement.style.cursor = "pointer";
          }}
          onPointerOut={() => {
            gl.domElement.style.cursor = "";
          }}
          onClick={(e) => {
            if (e.delta < 5 && e.button === 0) {
              e.stopPropagation();
              gl.domElement.style.cursor = "";
              cabinet();
            }
          }}
        >
          <planeGeometry args={[0.068, 0.239]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        {(
          [
            ["SA01", -1.5 * pitch, buttons, 0.052, 0.028],
            ["SB01", -pitch / 2, buttons, 0.052, 0.014],
            ["SB02", pitch / 2, buttons, 0.052, 0.016],
            ["SB03", 1.5 * pitch, buttons, 0.052, 0.014],
            ["ES01", 0, stop, 0.084, 0.036],
            ["QS01", isolatorX, isolator, 0.084, 0.045],
          ] as const
        ).map(([id, x, y, size, depth]) => (
          <mesh
            key={id}
            name={id + "-touch"}
            position={[x, y, d.cabinet[2] / 2 + 0.025 + depth]}
            visible={false}
            onPointerOver={() => {
              gl.domElement.style.cursor = "pointer";
            }}
            onPointerOut={() => {
              gl.domElement.style.cursor = "";
            }}
            onClick={(e) => {
              if (e.delta >= 5 || e.button !== 0) return;
              e.stopPropagation();
              runtime.operator.send({ type: "panel", device: id });
              runtime.refresh();
            }}
          >
            <planeGeometry args={[size, size]} />
            <meshBasicMaterial />
          </mesh>
        ))}
      </group>
      <mesh
        name="HMI-01"
        position={[0, panelCenter.y, d.cabinet[2] / 2 + 0.0434]}
        onPointerOver={() => {
          gl.domElement.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          gl.domElement.style.cursor = "";
        }}
        onClick={(e) => {
          if (e.delta < 5 && e.button === 0) {
            gl.domElement.style.cursor = "";
            open();
          }
        }}
      >
        <planeGeometry args={[0.339, 0.191]} />
        <meshBasicMaterial map={map} />
      </mesh>
    </>,
    door,
  );
}
