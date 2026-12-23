import { PanelFace, panelCenter, outward } from "./PanelFace";
import { Vector3, Vector4, Quaternion, Matrix4 } from "three";
import type { Runtime, View } from "./runtime";
import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  type ComponentRef,
  type Ref,
} from "react";
import {
  useFrame,
  useLoader,
  useThree,
  type ThreeEvent,
} from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import {
  DirectionalLight,
  ImageLoader,
  PerspectiveCamera,
  SpotLight,
} from "three";
import { constrainPan, home } from "./camera";
import {
  installation,
  disposeModel,
  environment,
  floorMap,
} from "./model/studio";
import { machine as d, presets, type Quality } from "./config";
import stack29Logo from "./assets/stack29-dark.svg";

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
  cabinet,
  open,
  runtime,
  quality,
  nav,
  stats,
  exploring,
  activeView,
}: {
  open: () => void;
  cabinet: () => void;
  runtime: Runtime;
  exploring: (moved: boolean) => void;
  activeView: (view: View | "Free orbit") => void;
  quality: Quality;
  nav: Ref<Navigation>;
  stats: HTMLElement | null;
}) {
  const cabinetLogo = useLoader(ImageLoader, stack29Logo);
  const model = useMemo(() => installation(cabinetLogo), [cabinetLogo]);
  const env = useMemo(environment, []);
  const floor = useMemo(floorMap, []);
  const boxes = model.boxes;
  const { width, height } = useThree((s) => s.size);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const invalidate = useThree((s) => s.invalidate);
  const controls = useRef<Controls>(null!);
  const orbiting = useRef(false);
  const sun = useRef<DirectionalLight>(null!);
  const lamp = useRef<SpotLight>(null!);
  const hinge = model.root.getObjectByName("CP-01-hinge")!;
  const lid = model.root.getObjectByName("GD-01-lid")!;
  useLayoutEffect(() => {
    runtime.root = model.root;
    return () => {
      runtime.root = undefined;
    };
  }, [runtime, model]);
  useFrame((_, dt) => {
    const s = runtime.sim;
    const lit = s.state.inputs.QS01_Power && !s.services.visionTrip;
    const flash = s.state.time - (s.inspection.latest?.acquiredAt ?? -1) < 0.09;
    lamp.current.intensity = lit ? (flash ? 0.38 : 0.147) : 0;
    const door = runtime.doorOpen ? d.service.doorAngle : 0,
      guard = s.station.guardClosed ? 0 : d.service.lidAngle;
    if (hinge.rotation.y === door && lid.rotation.z === guard) return;
    const step = matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 5
      : Math.min(0.05, dt) * 3.6;
    const move = (from: number, to: number) =>
      Math.abs(to - from) <= step ? to : from + Math.sign(to - from) * step;
    hinge.rotation.y = move(hinge.rotation.y, door);
    lid.rotation.z = move(lid.rotation.z, guard);
    runtime.engineeringPaint?.();
    sun.current.shadow.needsUpdate = true;
    invalidate();
  });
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
        model.update(
          runtime.sim,
          runtime.beams,
          runtime.extended,
          runtime.sample,
          undefined,
          runtime.overlays,
        );
        runtime.engineeringPaint?.();
        sun.current.shadow.needsUpdate = true;
        invalidate();
      }),
    [runtime, model, invalidate],
  );
  const vision = useMemo(() => {
    const aspect = 4 / 3;
    const fov =
      (360 / Math.PI) *
      Math.atan(
        (Math.tan((d.verticalFov * Math.PI) / 360) * d.vision.aspect) / aspect,
      );
    return {
      camera: new PerspectiveCamera(fov, aspect, 0.01, 2),
      viewport: new Vector4(),
    };
  }, []);
  // Copy just the acquisition frame directly from the existing drawing buffer.
  // R3F draws the visitor view immediately afterwards, before presentation.
  useFrame(({ gl, scene }) => {
    const request = runtime.capture;
    if (!request) return;
    runtime.capture = undefined;
    const canvas = runtime.preview,
      sim = runtime.sim;
    if (!canvas) return;
    const lens = model.root.getObjectByName("CAM-01-optical-axis")!;
    lens.getWorldPosition(vision.camera.position);
    lens.getWorldQuaternion(vision.camera.quaternion);
    const buffer = gl.domElement;
    const scale = Math.min(
      1,
      buffer.width / canvas.width,
      buffer.height / canvas.height,
    );
    const w = Math.floor(canvas.width * scale),
      h = Math.floor(canvas.height * scale);
    if (!w || !h) return;
    const ratio = gl.getPixelRatio();
    gl.getViewport(vision.viewport);
    try {
      // Replay the precise belt pose, excluding debug overlays and interpolation.
      model.update(sim, false, false, false, runtime.captureTravel);
      const traces = model.root.getObjectByName("Engineering overlays");
      if (traces) traces.visible = false;
      sun.current.shadow.needsUpdate = true;
      gl.setViewport(0, 0, w / ratio, h / ratio);
      gl.render(scene, vision.camera);
      canvas
        .getContext("2d")!
        .drawImage(
          buffer,
          0,
          buffer.height - h,
          w,
          h,
          0,
          0,
          canvas.width,
          canvas.height,
        );
      runtime.finishCapture(request);
    } finally {
      gl.setViewport(vision.viewport);
      model.update(
        sim,
        runtime.beams,
        runtime.extended,
        runtime.sample,
        undefined,
        runtime.overlays,
      );
      runtime.engineeringPaint?.();
      sun.current.shadow.needsUpdate = true;
    }
  });
  const saved = useRef<{
    position: Vector3;
    target: Vector3;
    rotation: Quaternion;
  } | null>(null);
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  function fly(position: Vector3, rotation: Quaternion, done: () => void) {
    cancelAnimationFrame(frame.current);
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
  const normalFov = useRef(camera.fov);
  function projection(view: View) {
    const optical = view === "Inspection camera";
    camera.fov = optical
      ? (360 / Math.PI) *
        Math.atan(
          Math.tan((d.verticalFov * Math.PI) / 360) *
            Math.max(1, d.vision.aspect / camera.aspect),
        )
      : normalFov.current;
    camera.updateProjectionMatrix();
  }
  function reset() {
    if (saved.current) return;
    cancelAnimationFrame(frame.current);
    const sample = runtime.sample;
    runtime.view = "Overview";
    activeView("Overview");
    if (sample) runtime.refresh();
    projection(runtime.view);
    controls.current.enabled = true;
    exploring(false);
    const c = controls.current;
    const fit = home(camera, boxes, width, height);
    c.maxDistance = fit.distance * 1.55;
    c.target.copy(fit.target);
    camera.position.copy(fit.position);
    c.update();
    invalidate();
  }
  function preset(name: View) {
    if (saved.current) return;
    if (name === "Overview") {
      reset();
      return;
    }
    const c = controls.current;
    c.enabled = false;
    exploring(true);
    runtime.view = name;
    activeView(name);
    projection(name);
    const position = new Vector3(),
      target = new Vector3(),
      rotation = new Quaternion();
    const y = d.surface,
      k = Math.max(1, 1.34 / camera.aspect);
    if (name === "Inspection camera") {
      const lens = model.root.getObjectByName("CAM-01-optical-axis")!;
      lens.getWorldPosition(position);
      lens.getWorldQuaternion(rotation);
      target
        .copy(position)
        .addScaledVector(new Vector3(...d.vision.axis), d.cameraHeight);
    } else {
      switch (name) {
        case "Safety relays":
          target
            .set(
              d.service.safetyX,
              d.service.railHeights[0],
              d.service.backplate + 0.14,
            )
            .applyAxisAngle(new Vector3(0, 1, 0), d.cabinetAngle)
            .add(new Vector3(...d.enclosure));
          position.copy(outward).multiplyScalar(0.54);
          position.y = 0.018;
          break;
        case "Cabinet interior":
        case "Drive keypad":
        case "I/O rack":
        case "Vision hardware": {
          const full = name === "Cabinet interior",
            drive = name === "Drive keypad",
            vision = name === "Vision hardware";
          target.set(
            full
              ? -0.16
              : drive
                ? d.service.driveX - 0.01
                : d.service.controlOffset + (vision ? 0.115 : -0.035),
            full
              ? 0.84
              : drive
                ? d.service.driveY
                : d.service.railHeights[vision ? 2 : 1],
            full ? 0.01 : drive ? 0.034 : -0.035,
          );
          target
            .applyAxisAngle(new Vector3(0, 1, 0), d.cabinetAngle)
            .add(new Vector3(...d.enclosure));
          position
            .copy(outward)
            .multiplyScalar(full ? 3.32 : drive ? 0.81 : 1.03);
          position.y = full ? 0.11 : 0.028;
          break;
        }
        case "Air supply":
          target.set(d.reject + 0.366, y + 0.1, d.cy.supplyZ + 0.066);
          position.set(0.28, 0.21, 0.56);
          break;
        case "Control cabinet":
          target.copy(panelCenter);
          target.y = d.panel.lamps + 0.05;
          position.copy(outward).multiplyScalar(1.14);
          break;
        case "Vision station":
          target.set(d.vision.x + 0.05, y + 0.21, 0);
          position.set(-0.69, 0.48, 1.16);
          break;
        case "Pneumatic pusher":
          target.set(d.reject + 0.09, y + 0.07, -0.34);
          position.set(0.84, 1.41, 0.46);
          break;
        case "Reject chute":
          target.set(d.reject, y - 0.42, d.binZ - 0.23);
          position.set(0.84, 0.89, 1.42);
          break;
        case "Encoder":
          target.set(d.tailX, d.axis, d.side + 0.13);
          position.set(0.26, 0.18, 0.32);
          break;
        case "Packaging":
          runtime.sim.pause();
          target.set(0, y + d.pack[1] / 2, 0);
          position.set(0.042, 0.329, 0.221);
          break;
      }
      position
        .multiplyScalar(
          name === "Control cabinet" ? Math.max(1.15, 1.5 / camera.aspect) : k,
        )
        .add(target);
      rotation.setFromRotationMatrix(
        new Matrix4().lookAt(position, target, camera.up),
      );
    }
    fly(position, rotation, () => {
      c.target.copy(target);
      c.enabled = name !== "Inspection camera";
      if (c.enabled) c.update();
      invalidate();
    });
  }
  useLayoutEffect(() => {
    runtime.preset = preset;
    if (runtime.view === "Overview") reset();
    else if (!saved.current) preset(runtime.view);
    return () => {
      runtime.preset = undefined;
    };
  }, [width, height, boxes, camera, runtime]);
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
      projection("Overview");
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
        projection(runtime.view);
        c.enabled = runtime.view !== "Inspection camera";
        if (c.enabled) c.update();
        invalidate();
        done();
      });
    },
    reset,
    zoom(factor) {
      if (!controls.current.enabled) return;
      exploring(true);
      activeView("Free orbit");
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
      <spotLight
        ref={lamp}
        position={[d.vision.x, d.vision.y, 0]}
        target={model.lightTarget}
        distance={0.58}
        angle={0.54}
        penumbra={0.52}
        intensity={0.147}
        color="#fff7e9"
      />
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
      <primitive
        object={model.root}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          if (!runtime.engineeringPick || e.delta >= 5 || e.button !== 0)
            return;
          // Three.js raycasts hidden descendants as well as visible ones.
          for (let parent = e.object.parent; parent; parent = parent.parent)
            if (!parent.visible) return;
          for (
            let obj: typeof e.object | null = e.object;
            obj;
            obj = obj.parent
          ) {
            if (!obj.visible) return;
            if (/^(PE-0[1-5]|ENC-01|CAM-01|PS-01|SV-01)$/.test(obj.name)) {
              e.stopPropagation();
              runtime.engineeringPick(obj.name);
              return;
            }
            if (obj.userData.pick) {
              e.stopPropagation();
              runtime.engineeringPick(obj.userData.pick);
              return;
            }
          }
        }}
      />
      <PanelFace
        runtime={runtime}
        open={open}
        cabinet={cabinet}
        door={model.root.getObjectByName("CP-01-door")!}
      />
      <OrbitControls
        ref={controls}
        onStart={() => {
          orbiting.current = true;
        }}
        onEnd={() => {
          orbiting.current = false;
        }}
        enableDamping={false}
        minDistance={0.17}
        minPolarAngle={0.09}
        maxPolarAngle={Math.PI / 2 + 0.24}
        rotateSpeed={0.68}
        zoomSpeed={0.86}
        onChange={() => {
          if (orbiting.current) {
            exploring(true);
            activeView("Free orbit");
          }
          limit();
        }}
      />
      {stats && <Telemetry output={stats} />}
    </>
  );
}
