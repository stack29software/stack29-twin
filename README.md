# Stack29 digital twin · Phase 1A

A static WebGL 2 design review of a 4 m belt conveyor. The seal tape, labels, slotted profiles, drive, photoeyes, cabinet and lighting are generated locally. The HMI is a faceplate. The stack light is unlit. No simulation or PLC connection is present.

## Run locally

Use Node.js 24 and pnpm 11.25.0. From the project root run

```sh
pnpm install --frozen-lockfile
pnpm dev --host 127.0.0.1 --port 5173 --strictPort
```

Open [the viewer](http://127.0.0.1:5173/) or [the diagnostics view](http://127.0.0.1:5173/?quality=medium&stats=1). Use the quality menu or set `?quality=low`, `?quality=medium` (default) or `?quality=high`. Pixel ratio caps are 1, 1.5 and 2. Shadows use 512², 2048² and 4096² maps respectively. No automatic switching.

Drag to orbit. Right-drag or drag with two fingers to pan. Pinch, scroll or use the zoom buttons to vary distance. The title fades during exploration. **Reset view** restores the opening camera, as does resizing. Focus the button and press Enter or Space to reset by keyboard.

Append `?stats=1` to enable the developer readout. It samples frame intervals, calls, triangles, geometries, textures, buffer size and effective DPR while moving. It reads **Idle** after rendering stops.

## Verify the production build

```sh
pnpm typecheck
pnpm test
pnpm build
pnpm preview --host 127.0.0.1 --port 4173 --strictPort
```

Open [the production preview](http://127.0.0.1:4173/). With the preview running, run `pnpm review` and then `pnpm baseline` in another shell. These use local Chrome via Playwright Core. Set `BROWSER_CHANNEL=msedge` to use installed Edge or `TWIN_URL` to specify another local preview URL ending in a slash. The review command replaces the four PNGs in [review](review/). The baseline takes about a minute.

## Review files

- [Desktop](review/desktop.png) · [Portrait](review/portrait.png) · [Landscape](review/landscape.png) · [Motor and sensor](review/drive-and-sensor.png)
- [Equipment and assumptions](EQUIPMENT.md) · [Architecture](ARCHITECTURE.md) · [Performance](PERFORMANCE.md) · [Future phases](ROADMAP.md)
