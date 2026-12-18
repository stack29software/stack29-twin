# Working in this project

- Read README.md, EQUIPMENT.md and PERFORMANCE.md before modifying the scene. ROADMAP.md describes future scope only.
- Use pnpm and strict TypeScript. Keep the viewer standalone and its styles scoped to .twin. Do not alter the Stack29 site or deployment configuration.
- Keep dimensions in src/config.ts, in metres with Y up and travel along +X. Preserve assembly names, origins and mount coordinates.
- Retain demand rendering. Check geometry, shadow updates and idle behaviour after changes.
- Run pnpm test and pnpm build. For rendering changes, serve the production preview and run pnpm review then pnpm baseline. Inspect the four captures. Distinguish real hardware, viewport emulation and software rendering in reports.
