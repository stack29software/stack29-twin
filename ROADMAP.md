# Planned work after the static design review

The finished visitor experience should open on an already running conveyor. A carton should trigger a sensor within five seconds, then the visitor can explore the engineering.

- **Phase 1B** — Deterministic carton travel, moving belt and rollers, sensor feedback and a simple local controller. Advance the TypeScript simulation at a fixed timestep independent of React and rendering. Compare the same sequence at multiple rendering rates.
- **Phase 1C** — Select equipment and operate a React HMI with a full-screen mobile mode. Identify the controller as simulated. Keep operator requests, controller outputs, simulated VFD response, modelled movement and sensor feedback separate.
- **Phase 1D** — A repeatable 30-second benchmark with warm-up, fixed path and quality, p95 and p99 frame times, and JSON export. Compare refinements against the baseline before adding detail. Evaluate adaptive resolution separately.
- **Phase 2** — Run a genuine virtual PLC and an independent machinery simulation in containers. Keep the PLC private. Exchange state and commands with the browser through a gateway.
- **Phase 3** — Load cabinet internals on demand. Add wiring paths and illustrative faults. Distinguish measured feedback, simulated electrical state and inferred causes.
- **Phase 4** — Demonstrate containerised edge services, secure remote access, a separate monitoring dashboard, offline buffering, reconnection and historical playback.
- **Phase 5** — Process rendered camera frames with edge vision and let visitors test proposed production changes in simulation.
