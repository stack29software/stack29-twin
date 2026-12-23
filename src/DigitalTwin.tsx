import { OperatorPanel } from "./OperatorPanel";
import { Challenge } from "./Challenge";
import { Diagnostics } from "./Diagnostics";
import { Runtime, views, type View } from "./runtime";
import {
  Component,
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { Canvas } from "@react-three/fiber";
import { PanelTargets } from "./PanelFace";
import { Scene, type Navigation } from "./Scene";
import { dimensions, presets, type Quality } from "./config";
import stack29Logo from "./assets/stack29-primary.svg";
import "@fontsource-variable/inter/index.css";
import "./style.css";

const paths = {
  screen: "M3 4h18v13H3zM8 21h8M12 17v4M7 13V9m4 4v-3m4 3V7",
  cabinet: "M4 2h16v20H4zM7 5h10v5H7zM16 13v4M8 14h3",
  settings:
    "M3 7h4m4 0h10M3 17h10m4 0h4 M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  down: "m6 9 6 6 6-6",
  minus: "M5 12h14",
  plus: "M5 12h14M12 5v14",
  reset: "M3 10a9 9 0 1 1 2 8M3 4v6h6",
  expand: "M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5",
  shrink: "M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4.5 2.6C12 12.5 12 13 12 14M12 17h.01",
  check: "m5 12 4 4L19 6",
};
function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={paths[name]} />
    </svg>
  );
}

class WebGLBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed)
      return (
        <section className="fallback" role="alert">
          <h2>3D view unavailable</h2>
          <p>
            Enable hardware acceleration or open this page in a WebGL 2 browser.
            The inspection cell includes a conveyor, vision gantry, pneumatic
            pusher and control cabinet.
          </p>
          <button onClick={() => location.reload()}>Retry 3D view</button>
        </section>
      );
    return this.props.children;
  }
}

const params = new URLSearchParams(location.search);
const Engineering = lazy(() => import("./engineering/Engineering"));
const plc = params.get("controller") === "openplc";
const execution = !plc
  ? "local"
  : params.get("shadow") === "1"
    ? "shadow"
    : params.get("empty") === "1"
      ? "commissioning"
      : "external";
const PlcStatus = lazy(() =>
  import("./plc/PlcStatus").catch(() => ({
    default: () => <span className="surface debugToggle">PLC unavailable</span>,
  })),
);
const EdgeStatus = lazy(() =>
  import("./edge/EdgeStatus").catch(() => ({
    default: () => <span className="surface debugToggle">Edge offline</span>,
  })),
);
const initial = params.get("quality");
const levels = Object.keys(presets) as Quality[];
const mm = (n: number) => Math.round(n * 1000).toLocaleString("en-GB") + " mm";
export function DigitalTwin() {
  const [runtime] = useState(
    () => new Runtime(params.get("stress") === "1", execution),
  );
  useEffect(() => {
    if (params.get("stats") === "1") {
      Object.assign(window, { twinReview: runtime });
      return () => {
        Reflect.deleteProperty(window, "twinReview");
      };
    }
  }, [runtime]);
  const diagnostics = params.get("debug") === "1";
  const regular =
    !diagnostics && params.get("stats") !== "1" && params.get("stress") !== "1";
  const [engineering, setEngineering] = useState(params.get("engineering"));
  const [expanded, setExpanded] = useState(diagnostics && engineering === null);
  function enterEngineering() {
    setExpanded(false);
    setPanel(null);
    if (runtime.sample) selectView("Overview");
    runtime.clearPreview();
    setEngineering("electrical");
  }
  const [reduced, setReduced] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  useEffect(() => {
    const match = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(match.matches);
    match.addEventListener("change", update);
    return () => match.removeEventListener("change", update);
  }, []);
  const [quality, setQuality] = useState<Quality>(
    initial === "high" || initial === "low" ? initial : "medium",
  );
  const [panel, setPanel] = useState<"quality" | "help" | "views" | null>(null);
  const [activeView, setActiveView] = useState<View | "Free orbit">("Overview");
  const viewButton = useRef<HTMLButtonElement>(null);
  const screenTarget = useRef<HTMLDivElement>(null);
  const doorTarget = useRef<HTMLDivElement>(null);
  const [stats, setStats] = useState<HTMLElement | null>(null);
  const [exploring, setExploring] = useState(false);
  const [full, setFull] = useState(false);
  const [lost, setLost] = useState(false);
  const [hmi, setHmi] = useState<"closed" | "travel" | "open">("closed");
  const returnFocusTo = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (hmi === "closed" && returnFocusTo.current) {
      returnFocusTo.current.focus();
      returnFocusTo.current = null;
    }
  }, [hmi]);
  const wasExploring = useRef(false);
  const [recipes, setRecipes] = useState(false);
  const resumeAfterSample = useRef(false);
  function selectView(view: View) {
    setPanel(null);
    if (view === "Control cabinet") runtime.doorOpen = false;
    // Only undo a pause introduced by the Packaging shortcut.
    if (view === "Packaging" && !runtime.sample)
      resumeAfterSample.current = runtime.sim.status === "Running";
    if (view !== "Packaging" && resumeAfterSample.current) {
      if (runtime.sample && !runtime.extended && !reduced) runtime.sim.resume();
      resumeAfterSample.current = false;
    }
    runtime.preset?.(view);
    runtime.refresh();
  }
  function chooseView(view: View) {
    viewButton.current?.focus();
    selectView(view);
  }
  function open() {
    inspect(false);
  }
  function inspect(
    showRecipes: boolean,
    returnFocus: HTMLButtonElement | null = null,
  ) {
    runtime.doorOpen = false;
    runtime.refresh();
    if (!runtime.sim.state.inputs.QS01_Power) {
      selectView("Control cabinet");
      return;
    }
    if (hmi !== "closed") return;
    returnFocusTo.current = returnFocus;
    setRecipes(showRecipes);
    wasExploring.current = exploring && !runtime.sample;
    if (runtime.sample) selectView("Overview");
    runtime.clearPreview();
    runtime.refresh();
    setPanel(null);
    if (!nav.current) {
      setHmi("open");
      return;
    }
    setHmi("travel");
    cameraTravel.current = true;
    nav.current.inspect(() => setHmi("open"));
  }
  function exit() {
    if (!nav.current || !cameraTravel.current) {
      setHmi("closed");
      return;
    }
    cameraTravel.current = false;
    setHmi("travel");
    nav.current?.exit(() => {
      setExploring(wasExploring.current);
      setHmi("closed");
    });
  }
  function resetDemo() {
    resumeAfterSample.current = false;
    runtime.reset();
    setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    setPanel(null);
    nav.current?.reset();
  }
  const nav = useRef<Navigation>(null);
  const cameraTravel = useRef(false);
  const container = useRef<HTMLElement>(null);
  const menus = useRef<HTMLDivElement>(null);
  function toggleFullscreen() {
    setPanel(null);
    if (full) void document.exitFullscreen();
    else void container.current?.requestFullscreen();
  }
  useEffect(() => {
    function close(e: PointerEvent) {
      if (!menus.current?.contains(e.target as Node)) setPanel(null);
    }
    function escape(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (menus.current?.contains(document.activeElement)) {
        menus.current
          .querySelector<HTMLButtonElement>('button[aria-expanded="true"]')
          ?.focus();
      }
      setPanel(null);
    }
    function fullscreen() {
      setFull(!!document.fullscreenElement);
    }
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    document.addEventListener("fullscreenchange", fullscreen);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
      document.removeEventListener("fullscreenchange", fullscreen);
    };
  }, []);
  return (
    <main
      className={
        engineering !== null
          ? "twin inspecting engineering"
          : expanded
            ? "twin inspecting"
            : "twin"
      }
      ref={container}
    >
      <div className="viewport" data-view={activeView} inert={hmi !== "closed"}>
        <WebGLBoundary>
          <Canvas
            flat
            shadows
            frameloop="demand"
            camera={{ fov: 31, near: 0.025, far: 55 }}
            dpr={[0.75, presets[quality].dpr]}
            gl={{ antialias: true, alpha: false }}
            onCreated={({ gl }) =>
              gl.domElement.addEventListener("webglcontextlost", () =>
                setLost(true),
              )
            }
            aria-label="Simulated 3D conveyor installation. Drag to orbit, pinch or scroll to zoom."
          >
            <Scene
              cabinet={() => {
                if (engineering === null) enterEngineering();
                else {
                  runtime.doorOpen = !runtime.doorOpen;
                  runtime.refresh();
                }
              }}
              open={open}
              runtime={runtime}
              exploring={setExploring}
              activeView={setActiveView}
              quality={quality}
              nav={nav}
              stats={stats}
            />
            <PanelTargets
              runtime={runtime}
              screen={screenTarget}
              door={doorTarget}
            />
          </Canvas>
        </WebGLBoundary>
        <div
          hidden={
            !!panel ||
            lost ||
            hmi !== "closed" ||
            engineering !== null ||
            !["Overview", "Control cabinet", "Free orbit"].includes(activeView)
          }
        >
          <div className="panelTarget" ref={screenTarget} hidden>
            <button onClick={(e) => inspect(false, e.currentTarget)}>
              <Icon name="screen" />
              Open HMI
            </button>
          </div>
          <div className="panelTarget" ref={doorTarget} hidden>
            <button onClick={enterEngineering}>
              <Icon name="cabinet" />
              Open cabinet
            </button>
          </div>
        </div>
        {lost && (
          <section className="fallback" role="alert">
            Graphics context lost.{" "}
            <button onClick={() => location.reload()}>Reload view</button>
          </section>
        )}
        <header>
          <div className={exploring ? "brand hidden" : "brand"}>
            <img src={stack29Logo} alt="Stack29" width="1531" height="376" />
            <span>Digital twin</span>
          </div>
          <div className="menus" ref={menus}>
            <button
              className="surface viewSelect"
              aria-label={`Camera view: ${activeView}`}
              aria-expanded={panel === "views"}
              aria-controls={panel === "views" ? "camera-views" : undefined}
              ref={viewButton}
              onClick={() => setPanel(panel === "views" ? null : "views")}
            >
              <span>{activeView}</span>
              <Icon name="down" />
            </button>
            <button
              className="surface"
              aria-label="View controls"
              title="View controls"
              aria-expanded={panel === "help"}
              onClick={() => setPanel(panel === "help" ? null : "help")}
            >
              <Icon name="help" />
            </button>
            {!regular && (
              <button
                className="surface quality"
                aria-expanded={panel === "quality"}
                aria-label={"Graphics quality, " + quality}
                onClick={() => setPanel(panel === "quality" ? null : "quality")}
              >
                <Icon name="settings" />
                {quality}
                <Icon name="down" />
              </button>
            )}
            {!regular && panel === "quality" && (
              <div className="surface panel">
                <strong>Graphics quality</strong>
                {levels.map((level) => (
                  <button
                    key={level}
                    aria-pressed={quality === level}
                    onClick={() => {
                      setQuality(level);
                      setPanel(null);
                    }}
                  >
                    {level}
                    {quality === level && <Icon name="check" />}
                  </button>
                ))}
              </div>
            )}
            {panel === "views" && (
              <div className="surface panel viewPanel" id="camera-views">
                <div className="viewChoices">
                  {views.map((view) => (
                    <button
                      key={view}
                      aria-pressed={activeView === view}
                      onClick={() => chooseView(view)}
                    >
                      {view}
                      {activeView === view && <Icon name="check" />}
                    </button>
                  ))}
                </div>
                <button className="hmiChoice" onClick={enterEngineering}>
                  Engineering views <span aria-hidden="true">↗</span>
                </button>
                <button
                  className="hmiChoice"
                  onClick={() => {
                    viewButton.current?.focus();
                    inspect(false, viewButton.current);
                  }}
                >
                  Open HMI
                  <Icon name="screen" />
                </button>
              </div>
            )}
            {panel === "help" && (
              <div className="surface panel viewPanel">
                <strong>View controls</strong>
                <dl>
                  <dt>Orbit</dt>
                  <dd>Drag</dd>
                  <dt>Pan</dt>
                  <dd>Right-drag or use two fingers</dd>
                  <dt>Zoom</dt>
                  <dd>Scroll or pinch</dd>
                </dl>
                {regular && document.fullscreenEnabled && (
                  <button onClick={toggleFullscreen}>
                    {full ? "Exit full screen" : "Full screen"}
                    <Icon name={full ? "shrink" : "expand"} />
                  </button>
                )}
                <button onClick={resetDemo}>Reset demonstration</button>
              </div>
            )}
          </div>
        </header>
        {regular && !params.has("engineering") && (
          <Challenge sim={runtime.sim} edit={() => inspect(true)} />
        )}
        {plc && (
          <Suspense fallback={null}>
            <PlcStatus runtime={runtime} />
          </Suspense>
        )}
        {params.get("mode") === "edge" && (
          <Suspense fallback={null}>
            <EdgeStatus runtime={runtime} />
          </Suspense>
        )}
        {!expanded && params.get("stats") === "1" && (
          <pre className="stats" ref={setStats}>
            Idle
          </pre>
        )}
        {diagnostics && engineering === null && (
          <button
            className="surface debugToggle"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? "Hide diagnostics" : "Diagnostics"}
          </button>
        )}
        {reduced && !diagnostics && (
          <button
            className="surface debugToggle"
            onClick={() => {
              runtime.sim.resume();
              setReduced(false);
            }}
          >
            Play simulation
          </button>
        )}
        <footer>
          <div className={exploring ? "caption hidden" : "caption"}>
            <div className="eyebrow">
              <b>IC-01</b>{" "}
              {runtime.sim.external ? "OpenPLC simulation" : "Local simulation"}
            </div>
            <h1>Inspection cell</h1>
            <div className="dimensions">
              {mm(dimensions.length)} length <i />
              {mm(dimensions.beltWidth)} belt <i />
              {mm(dimensions.surface)} height
            </div>
          </div>
          {!regular && (
            <div className="surface toolbar">
              <button
                aria-label="Zoom out"
                title="Zoom out"
                onClick={() => nav.current?.zoom(1.22)}
              >
                <Icon name="minus" />
              </button>
              <button
                aria-label="Zoom in"
                title="Zoom in"
                onClick={() => nav.current?.zoom(1 / 1.22)}
              >
                <Icon name="plus" />
              </button>
              <i />
              <button className="reset" onClick={() => selectView("Overview")}>
                <Icon name="reset" />
                Reset view
              </button>
              {document.fullscreenEnabled && (
                <>
                  <i />
                  <button
                    aria-label={full ? "Exit full screen" : "Full screen"}
                    title={full ? "Exit full screen" : "Full screen"}
                    onClick={toggleFullscreen}
                  >
                    <Icon name={full ? "shrink" : "expand"} />
                  </button>
                </>
              )}
            </div>
          )}
        </footer>
      </div>
      {hmi === "open" && (
        <OperatorPanel
          recipes={recipes}
          port={runtime.operator}
          drawInspection={runtime.drawInspection}
          subscribe={runtime.subscribe}
          exit={exit}
          resume={() => {
            runtime.sim.resume();
            setReduced(false);
          }}
        />
      )}
      {expanded && <Diagnostics runtime={runtime} stats={setStats} />}
      {engineering !== null && (
        <Suspense fallback={<div>Loading instruments…</div>}>
          <Engineering
            runtime={runtime}
            initial={engineering}
            inert={hmi !== "closed"}
            close={() => {
              runtime.doorOpen = false;
              setEngineering(null);
              selectView("Overview");
              viewButton.current?.focus();
            }}
          />
        </Suspense>
      )}
    </main>
  );
}
