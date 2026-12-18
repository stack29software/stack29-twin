# Development roadmap

The visitor view opens on a running conveyor. PE-02 first activates about 0.29 seconds after startup.

- **Phase 1B · complete** — Fixed-step TypeScript mechanics, deterministic feeding, local controller, virtual I/O, sensor feedback and diagnostics. Verified at 30, 60 and 120 Hz input cadence.
- **Phase 1C · complete** — HMI-01 selection, responsive operator screens, VFD-01 frequency ramp, PE-02 production counting, read-only logical I/O, bounded trend and alarm histories. Controller and drive remain local simulations.
- **Phase 1D** — A repeatable 30-second benchmark with warm-up, fixed path and quality, p95 and p99 frame times, and JSON export. Compare refinements against the baseline before adding detail. Evaluate adaptive resolution separately.
- **Phase 2** — Run a genuine virtual PLC and an independent machinery simulation in containers. Keep the PLC private. Exchange state and commands with the browser through a gateway.
- **Phase 3** — Load cabinet internals on demand. Add wiring paths and illustrative faults. Distinguish measured feedback, simulated electrical state and inferred causes.
- **Phase 4** — Demonstrate containerised edge services, secure remote access, a separate monitoring dashboard, offline buffering, reconnection and historical playback.
- **Phase 5** — Process rendered camera frames with edge vision and let visitors test proposed production changes in simulation.
