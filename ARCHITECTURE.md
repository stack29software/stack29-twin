# Architecture

The Vite entry in `src/main.tsx` mounts the React component in `src/DigitalTwin.tsx`. It owns the HTML controls, fixed quality selection and WebGL error boundary. To embed later, load the component as a client-only React island in Astro. It reads browser globals and uses the viewport height. Set a host-specific height on .twin if an inset viewer is needed. This project has no site or deployment integration.

`src/Scene.tsx` owns one React Three Fiber canvas scene, Drei OrbitControls, the directional shadow and optional renderer statistics. Movement invalidates a frame. The overlay reads the previous completed frame from Three.js and updates the DOM at roughly 350 ms intervals. Its 300 ms idle timeout does not request more WebGL frames.

`src/camera.ts` projects the corners of each assembly bound into the chosen camera basis. It solves both perspective fit constraints with margins for the controls. Portrait uses a steeper view along the belt. Wide landscape favours a lower side view. Pan is bounded relative to the nearest assembly, zoom is limited and eye height stays above the floor. Only the first fit, viewport changes and an explicit reset reframe the scene.

## Geometry and lifetime

- `src/config.ts` derives mounting coordinates from one design configuration. Change these before constructing the scene.
- `src/model/parts.ts` builds local geometry, projects surface grain in metres, merges static geometry by finish within an assembly and instances hex heads. Material instances and generated maps are shared. Small lettering and hazard markings use local canvas maps.
- `src/model/conveyor.ts` builds the frame, guided belt, roller wraps, glands and photoeye pairs. `src/model/equipment.ts` builds the drive and cabinet. `src/model/cell.ts` adds the inspection and rejection equipment. `src/model/pack.ts` lazily caches at most eight instanced print batches per recipe. Packs share intact or crushed geometry. Changing recipes releases the old batches.
- `src/model/studio.ts` builds the installation, environment and floor. Floor occlusion remains static. `src/model/motion.ts` unwraps a continuous belt, rotates shaft and roller groups about their local axes, updates instanced pack transforms and clips moving contact pads to the carrying run. Dynamic shadows refresh with travel. Stationary views retain the cached map.
- The model is memoised across UI updates. The scene releases generated maps, meshes and materials on unmount. Quality changes refresh the shadow map without rebuilding the equipment.

The tests cover dimensions and fit in Node. Chrome tests exercise user gestures, compare rendered pixels, check reset and quality, simulate WebGL failure and sample draw cadence. See PERFORMANCE.md for interpretation.

## Standalone plant and scan order

The engine in `src/sim/engine.ts` is synchronous TypeScript. Its accumulator consumes elapsed seconds supplied by the caller. Default dt is 0.010 s. Interactive elapsed input is capped at 250 ms and a call can run at most 25 steps. Excess backlog is dropped. The browser adapter in `src/runtime.ts` suspends time when hidden, preserves a manual pause and rebases the clock on return. Reduced motion starts paused. Stop keeps the controller clock running. Step pauses and advances one scan.

1. Apply queued requests once, including counter reset and alarm acknowledgement. The controller reads the preceding typed input image and operator requests. The automatic sequence retains the production request across rejection stops and writes the drive, SV-01 and stack lights.
2. VFD-01 ramps output frequency. The same model derives rpm and belt velocity and integrates the ramp plus any constant-speed remainder within this scan. All roller angles and normal carton positions derive from cumulative travel.
3. Test swept carton bounds against the finite transverse photoeyes before discharge. A complete crossing inside one step records both edges and latches detection for one input scan. Apply transfer boundaries and spacing rules. Publish the new input image and inventory.
4. Process history consumes only signal feedback, simulation time and operator actions. It records sensor edges and alarms each scan, with a 151-sample frequency ring at 5 Hz. The HMI production reset retains previous signal levels. Debug counts use separate ground truth.
5. The browser interpolates one travel coordinate between completed scans. It updates Three.js objects directly. React diagnostics sample at 5 Hz. No React or WebGL dependency enters the Node plant.

## HMI and future controller

`src/PanelFace.tsx` uses a single canvas texture at the original bezel, checked at 8 Hz. The canvas is repainted and uploaded only when its visible readings change. Click selection or the accessible toolbar button saves the camera, restricts orbit, and frames the display. The native modal traps focus. Exit restores the saved pose. Reduced motion skips the tween.

`src/OperatorPanel.tsx` presents a single responsive React interface. It refreshes copied readings every 150 ms and requests locally updated values immediately on edits. Navigation affects only panel state. The only plant command route is the typed `OperatorPort` in `src/sim/operator.ts`. Demo reset, reduced-motion playback and development tools are separate from operator commands.

For a future external controller, put communication behind the port and replace the local scan implementation at the process-image boundary. Map the logical signals in [IO.md](IO.md), preserve scan order and units, and supply accepted setpoints, edge counts and alarm acknowledgement state from the controller. Define command identifiers, timeout behaviour and stale-data handling in that later integration. No gateway or external transport runs here.

## Inspection boundary

ENC-01 integrates the clockwise return shaft angle with a retained fractional count. Two consecutive six-scan averages estimate speed during ramps. Signed modular subtraction handles 32-bit rollover within half a counter range. Only the process image, recipe key, station configuration and scan time enter the tracking task.

After mechanics, the controller tracking task samples latched counts, requests inspection and reconciles replies before checking PE-02. PE-01 registers a centre one half-length plus beam radius upstream. Initial occupancy instead uses the first observed release with the opposite offset. Earlier unmatched outfeed crossings before the earliest possible tracked exit are startup stock. The bounded queue matches PE-03 and PE-02 by order and position within 24 mm, flagging errors over 8 mm. Acquisition uses the count-derived centre. The simulated provider observes only the pack in the field of view.

The stop threshold reserves one scan of measured travel plus the drive braking distance. The decision deadline precedes it by 20 mm. A late pass cannot authorise acceptance. A failed track records the stop threshold crossing and its predicted error against a 10 mm tolerance. The default controller in `sequence.ts` stops through VFD-01, confirms standstill and position, extends CY-01, checks PE-04 and returns home before restarting. `rejectStation.ts` resolves contact from physical bounds and moves the same carton through the chute. Only the independent observer compares its identity and condition with the request. The optional diagnostics observer pairs serials independently at entry and never writes back to the controller.

The recipe supplies the SKU, print, dimensions, 3 mm position tolerance and 0.06 radian angle tolerance. Only the simulated provider reads pack appearance at acquisition. Requests contain identifiers, timing, recipe and an optional image for a future image-only provider. Replies are correlated by request identity and pack ID, checked against the simulation deadline and counted once. Only the last 20 completions are retained. A run reset invalidates outstanding callbacks.

When enabled, the diagnostic preview renders a single overhead view at the captured belt pose before the main frame. It copies the drawing buffer directly to one 640 × 480 canvas, scaling from the available viewport on small displays. The preview does not participate in decisions.
