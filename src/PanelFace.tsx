import { useEffect, useMemo } from "react";
import { useThree } from "@react-three/fiber";
import { Vector3 } from "three";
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
panelCenter.y = d.cabinet[1] - 0.329;

export function PanelFace({
  runtime,
  open,
}: {
  runtime: Runtime;
  open: () => void;
}) {
  const map = useMemo(() => texture(640, 360, () => {}), []);
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);

  useEffect(() => {
    const c = map.image.getContext("2d")!;
    let previous = "";
    const draw = () => {
      const { mechanical: m, mode, inputs: i } = runtime.sim.state;
      const count = runtime.sim.history.production.outfeed;
      const key = [
        mode,
        m.actualHz.toFixed(1),
        count,
        i.PE01_Detected,
        i.PE02_Detected,
      ].join("/");
      if (key === previous) return;
      previous = key;
      c.fillStyle = "#102234";
      c.fillRect(0, 0, 640, 360);
      c.fillStyle = "#223b50";
      c.fillRect(0, 0, 640, 76);
      c.font = "bold 35px Arial";
      c.fillStyle = "white";
      c.fillText("CV-01", 24, 51);
      c.textAlign = "right";
      c.fillStyle = mode === "Running" ? "#70e6b8" : "#ffd181";
      c.fillText(mode, 612, 51);
      c.textAlign = "left";
      c.fillStyle = "#bdd1e1";
      c.font = "26px Arial";
      c.fillText("VFD-01", 26, 127);
      c.fillText("CARTONS", 360, 127);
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
      c.fillText("Stack29     /     Simulated controller", 24, 337);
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
  return (
    <mesh
      name="HMI-01"
      position={panelCenter}
      rotation-y={d.cabinetAngle}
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
  );
}
