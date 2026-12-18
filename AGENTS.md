# Working in this project

- Read README.md, EQUIPMENT.md and PERFORMANCE.md before modifying the scene. Read IO.md for signal definitions and ROADMAP.md for phase scope.
- Use pnpm and strict TypeScript. Keep the viewer standalone and its styles scoped to .twin. Do not alter the Stack29 site or deployment configuration.
- Keep dimensions in src/config.ts, in metres with Y up and travel along +X. Preserve assembly names, origins and mount coordinates.
- Retain demand rendering. Check geometry, shadow updates and idle behaviour after changes.
- Run pnpm test and pnpm build. For rendering changes, serve the production preview and run pnpm review then pnpm baseline. Inspect the Phase 1B captures. Distinguish real hardware, viewport emulation and software rendering in reports.

- Keep src/sim independent of rendering and wall time. The controller only sees the typed process image and operator requests. Test changes in Node and preserve inventory conservation.
- Use accelerated tests for sustained behaviour. Limit browser benchmarks to 15 seconds per scenario. The optional real-time endurance check is for the user to run independently.
