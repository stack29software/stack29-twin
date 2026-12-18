# Architecture

The Vite entry in `src/main.tsx` mounts the React component in `src/DigitalTwin.tsx`. It owns the HTML controls, fixed quality selection and WebGL error boundary. To embed later, load the component as a client-only React island in Astro. It reads browser globals and uses the viewport height. Set a host-specific height on .twin if an inset viewer is needed. This project has no site or deployment integration.

`src/Scene.tsx` owns one React Three Fiber canvas scene, Drei OrbitControls, the cached directional shadow and optional renderer statistics. Movement invalidates a frame. The overlay reads the previous completed frame from Three.js and updates the DOM at roughly 350 ms intervals. Its 300 ms idle timeout does not request more WebGL frames.

`src/camera.ts` projects the corners of each assembly bound into the chosen camera basis. It solves both perspective fit constraints with margins for the controls. Portrait uses a steeper view along the belt. Wide landscape favours a lower side view. Pan is bounded relative to the nearest assembly, zoom is limited and eye height stays above the floor. Only the first fit, viewport changes and an explicit reset reframe the scene.

## Geometry and lifetime

- `src/config.ts` derives mounting coordinates from one design configuration. Change these before constructing the scene.
- `src/model/parts.ts` builds local geometry, projects surface grain in metres, merges static geometry by finish within an assembly and instances hex heads. Material instances and generated maps are shared. Small lettering and hazard markings use local canvas maps.
- `src/model/conveyor.ts` builds the frame, guided belt, roller wraps, glands and photoeye pairs. `src/model/equipment.ts` builds the drive, cabinet and cartons.
- `src/model/studio.ts` builds the installation, environment and floor. Floor occlusion, carton contact and the shadow map assume stationary objects. A future moving carton will require updating or replacing its baked contact and shadow. Moving belt and roller parts will need separate transforms before simulation.
- The model is memoised across UI updates. The scene releases generated maps, meshes and materials on unmount. Quality changes refresh the shadow map without rebuilding the equipment.

The tests cover dimensions and fit in Node. Chrome tests exercise user gestures, compare rendered pixels, check reset and quality, simulate WebGL failure and sample draw cadence. See PERFORMANCE.md for interpretation.
