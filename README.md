# Stack29 digital twin · Phase 1B

CV-01 runs locally in WebGL 2 with three cartons already in motion. PE-01 begins occupied. The first new PE-02 detection is about 0.29 s into the run. The panel on the cabinet remains a static faceplate. The controller is a TypeScript simulation. No external PLC, network or safety functions are involved.

## Run locally

Use Node.js 24 and pnpm 11.25.0. From the project root run

```sh
pnpm install --frozen-lockfile
pnpm dev --host 127.0.0.1 --port 5173 --strictPort
```

Open [the viewer](http://127.0.0.1:5173/) or [development diagnostics](http://127.0.0.1:5173/?debug=1). Use the quality menu or set `?quality=low`, `?quality=medium` (default) or `?quality=high`. Pixel ratio caps are 1, 1.5 and 2. Shadows use 512², 2048² and 4096² maps respectively. No automatic switching.

Drag to orbit. Right-drag or drag with two fingers to pan. Pinch, scroll or use the zoom buttons to vary distance. The title fades during exploration. **Reset view** restores the opening camera, as does resizing. Focus the button and press Enter or Space to reset by keyboard.

Append `?stats=1` to enable the developer readout. It samples frame intervals, calls, triangles, geometries, textures, buffer size and effective DPR while moving. It reads **Idle** after rendering stops.

## Simulation controls

- Open `?debug=1` for the collapsible, scrollable development panel. It includes the renderer readout. Use `?stats=1` alone for just rendering metrics.
- Start and Stop command the local drive. The speed slider requests m/s. Reset controller stops the drive and restores the nominal request. Stop lets the system clock, drive ramp and sensor timers continue.
- Pause freezes time. Step pauses and executes exactly one scan. Resume runs at 0.25×, 0.5× or 1×. Commands entered while paused take effect on the next scan. Reset simulation restores initial inventory, speed, time, counts and automatic feed.
- Toggle automatic feed, add one carton if space permits, inspect active positions, display beam paths and bounds, or reset counters. Manual placement is allowed while paused or stopped. New cartons keep distinct serial numbers across counter resets.
- A hidden tab suspends simulation time. Reduced motion starts paused with a Play simulation button. In diagnostics use Resume instead.

## Verify the production build

```sh
pnpm typecheck
pnpm test
pnpm build
pnpm preview --host 127.0.0.1 --port 4173 --strictPort
```

Open [the production preview](http://127.0.0.1:4173/). With the preview running, run `pnpm review` and then `pnpm baseline` in another shell. These use local Chrome via Playwright Core. Set `BROWSER_CHANNEL=msedge` to use installed Edge or `TWIN_URL` to specify another local preview URL ending in a slash. The review command writes five PNGs in [review/phase-1b](review/phase-1b/). The baseline measures four 10-second scenarios. Run `node tests/record.mjs` for a short WebM if Playwright’s FFmpeg helper is installed.

## Optional independent endurance check

With the local preview running, execute `pnpm endurance` in a separate terminal. It runs for ten minutes without Codex, sampling frame rate, inventory, sensor counts, timing drift and post-GC heap once per minute. Stop with Ctrl+C. The faster `pnpm test` needs neither Chrome nor a server and includes a 5,000-carton accelerated run.

## Review files

- [Desktop](review/phase-1b/desktop.png) · [Portrait](review/phase-1b/portrait.png) · [Landscape](review/phase-1b/landscape.png) · [Motor and sensor](review/phase-1b/drive-and-sensor.png)
- [Recording](review/phase-1b/operation.webm) · [Diagnostics](review/phase-1b/diagnostics.png) · [Virtual I/O](IO.md)
- [Equipment and assumptions](EQUIPMENT.md) · [Architecture](ARCHITECTURE.md) · [Performance](PERFORMANCE.md) · [Future phases](ROADMAP.md)
