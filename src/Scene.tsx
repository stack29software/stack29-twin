import { PanelFace, panelCenter, outward } from "./PanelFace";
import { Vector3, Quaternion } from "three";
import type { Runtime } from "./runtime";
import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  type ComponentRef,
  type Ref,
} from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { DirectionalLight, PerspectiveCamera } from "three";
import { constrainPan, home } from "./camera";
import {
  installation,
  disposeModel,
  environment,
  floorMap,
} from "./model/studio";
import { presets, type Quality } from "./config";

export interface Navigation {
  inspect: (show: () => void) => void;
  exit: (done: () => void) => void;
  reset: () => void;
  zoom: (scale: number) => void;
}
type Controls = ComponentRef<typeof OrbitControls>;
function Telemetry({ output }: { output: HTMLElement }) {
  const last = useRef(-Infinity);
  const timer = useRef<number>(0);
  const sample = useRef({ start: 0, count: 0 });
  useEffect(() => () => clearTimeout(timer.current), []);
  useFrame(({ gl }) => {
    const time = performance.now();
    if (time - last.current > 250) sample.current = { start: time, count: 0 };
    last.current = time;
    const windowMs = time - sample.current.start;
    if (windowMs > 350) {
      const ms = windowMs / ++sample.current.count;
      const { calls, triangles } = gl.info.render;
      const { textures, geometries } = gl.info.memory;
      const { width, height } = gl.domElement;
      output.textContent = [
        (1000 / ms).toFixed(1) + " FPS   " + ms.toFixed(2) + " ms",
        calls + " calls   " + triangles + " tris",
        geometries + " geometries   " + textures + " textures",
        width + " × " + height + "   DPR " + gl.getPixelRatio().toFixed(2),
      ].join("\n");
      sample.current = { start: time, count: 0 };
    } else if (windowMs > 0) sample.current.count++;
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      output.textContent = "Idle";
    }, 300);
  });
  return null;
}

export function Scene({
  open,
  runtime,
  quality,
  nav,
  stats,
  exploring,
}: {
  open: () => void;
  runtime: Runtime;
  exploring: (moved: boolean) => void;
  quality: Quality;
  nav: Ref<Navigation>;
  stats: HTMLElement | null;
}) {
  const model = useMemo(installation, []);
  const env = useMemo(environment, []);
  const floor = useMemo(floorMap, []);
  const boxes = model.boxes;
  const { width, height } = useThree((s) => s.size);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const invalidate = useThree((s) => s.invalidate);
  const controls = useRef<Controls>(null!);
  const sun = useRef<DirectionalLight>(null!);
  const shadow = presets[quality].shadow;
  useLayoutEffect(() => {
    const light = sun.current;
    light.shadow.autoUpdate = false;
    light.shadow.needsUpdate = true;
    invalidate();
    return () => light.shadow.dispose();
  }, [shadow, invalidate]);
  useEffect(
    () => () => {
      disposeModel(model.root);
      env.dispose();
      floor.dispose();
    },
    [model, env, floor],
  );
  useLayoutEffect(
    () =>
      runtime.connect(() => {
        model.update(runtime.sim, runtime.beams);
        sun.current.shadow.needsUpdate = true;
        invalidate();
      }),
    [runtime, model, invalidate],
  );
  const saved = useRef<{
    position: Vector3;
    target: Vector3;
    rotation: Quaternion;
  } | null>(null);
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  function fly(position: Vector3, rotation: Quaternion, done: () => void) {
    const from = camera.position.clone(),
      startRotation = camera.quaternion.clone();
    const start = performance.now();
    const duration = matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 0
      : 520;
    function animate(now: number) {
      const t = duration
        ? Math.min(1, Math.max(0, (now - start) / duration))
        : 1;
      const u = t * t * (3 - 2 * t);
      camera.position.lerpVectors(from, position, u);
      camera.quaternion.slerpQuaternions(startRotation, rotation, u);
      invalidate();
      if (t === 1) done();
      else frame.current = requestAnimationFrame(animate);
    }
    animate(start);
  }
  function reset() {
    if (saved.current) return;
    exploring(false);
    const c = controls.current;
    const fit = home(camera, boxes, width, height);
    c.maxDistance = fit.distance * 1.55;
    c.target.copy(fit.target);
    camera.position.copy(fit.position);
    c.update();
    invalidate();
  }
  useLayoutEffect(reset, [width, height, boxes, camera]);
  useImperativeHandle(nav, () => ({
    inspect(show) {
      const c = controls.current;
      if (saved.current) return;
      saved.current = {
        position: camera.position.clone(),
        target: c.target.clone(),
        rotation: camera.quaternion.clone(),
      };
      c.enabled = false;
      const dist = Math.max(0.55, 0.8 / camera.aspect);
      fly(
        panelCenter.clone().addScaledVector(outward, dist),
        new Quaternion().setFromAxisAngle(
          new Vector3(0, 1, 0),
          Math.atan2(outward.x, outward.z),
        ),
        show,
      );
    },
    exit(done) {
      const original = saved.current;
      if (!original) return;
      fly(original.position, original.rotation, () => {
        const c = controls.current;
        c.target.copy(original.target);
        saved.current = null;
        c.enabled = true;
        c.update();
        done();
      });
    },
    reset,
    zoom(factor) {
      exploring(true);
      const c = controls.current;
      camera.position.sub(c.target).multiplyScalar(factor).add(c.target);
      c.update();
      invalidate();
    },
  }));
  function limit() {
    const c = controls.current;
    if (!c) return;
    // Leave room to pan between separated assemblies at overview scale.
    const margin = Math.min(0.65, camera.position.distanceTo(c.target) * 0.1);
    constrainPan(c.target, camera.position, boxes, margin);
    // Keep the eye above the floor even after a downward pan.
    if (camera.position.y < 0.095) {
      camera.position.y = 0.095;
      camera.lookAt(c.target);
    }
  }
  return (
    <>
      <color attach="background" args={["#f5f6f7"]} />
      <primitive object={env} attach="environment" />
      <hemisphereLight args={["#fffefe", "#d1def0", 1.16]} />
      <directionalLight
        position={[3, 4, -4]}
        intensity={0.56}
        color="#ebf3ff"
      />
      <directionalLight
        key={shadow}
        ref={sun}
        position={[-3, 7, 4]}
        intensity={2.15}
        castShadow
        shadow-mapSize={[shadow, shadow]}
        shadow-camera-left={-3.6}
        shadow-camera-right={3.6}
        shadow-camera-bottom={-3}
        shadow-camera-top={3}
        shadow-camera-near={1}
        shadow-camera-far={15}
        shadow-normalBias={0.0025}
        shadow-bias={-0.00012}
      />
      <mesh rotation-x={-Math.PI / 2}>
        <planeGeometry args={[12, 12]} />
        <meshBasicMaterial map={floor} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={0.00025} receiveShadow>
        <planeGeometry args={[10, 10]} />
        <shadowMaterial opacity={0.052} color="#142231" depthWrite={false} />
      </mesh>
      <primitive object={model.root} />
      <PanelFace runtime={runtime} open={open} />
      <OrbitControls
        ref={controls}
        onStart={() => exploring(true)}
        enableDamping={false}
        minDistance={0.53}
        minPolarAngle={0.09}
        maxPolarAngle={Math.PI / 2 + 0.24}
        rotateSpeed={0.68}
        zoomSpeed={0.86}
        onChange={limit}
      />
      {stats && <Telemetry output={stats} />}
    </>
  );
}
