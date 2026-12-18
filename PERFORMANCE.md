# Phase 1A performance review

Measured 18 December 2026 on Windows, using the local Vite production preview and headless Chrome 159.0.8154.59. WebGL 2 reported ANGLE on Intel Arc 140V (16 GB), Direct3D 11. All runs used this hardware renderer. There was no software rasteriser run and no physical phone run.

## Camera movement at fixed Medium

| CSS viewport | Effective DPR | Drawing buffer | Frames | Mean FPS | Mean interval | Median | Longest |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| Desktop 1440 × 900 | 1 | 1440 × 900 | 1,201 | 120.0 | 8.33 ms | 8.30 ms | 9.40 ms |
| Emulated portrait 390 × 844 | 1.5 | 585 × 1266 | 1,202 | 120.0 | 8.33 ms | 8.30 ms | 9.30 ms |
| Emulated landscape 844 × 390 | 1.5 | 1266 × 585 | 1,202 | 120.0 | 8.33 ms | 8.30 ms | 9.20 ms |

Intervals measure submission cadence between WebGL colour clears. They do not establish display presentation time. The two small viewports used device scale 3 with the renderer capped at 1.5. These runs measure desktop rendering and verify responsive layouts. Mobile frame rate, memory pressure and thermal behaviour remain unverified.

The overlay reached Idle and the harness saw zero further clears during the 650 ms check after each path. The scene reported 63 geometries and 18 textures. Startup work, initial shadow rendering and quality switches are excluded from the motion figures.

| Medium budget | Measured | Assessment |
| --- | --- | --- |
| 60 FPS desktop | 120.0 FPS | Met in this environment |
| 60 FPS capable phone, stable 30 FPS on lower-powered hardware | No physical measurements | Open |
| Under 80 calls per frame | 53 peak sampled | Met |
| Under 100,000 visible triangles | 33,012 peak submitted | Met even counting occluded geometry |
| Under 3 MB compressed 3D assets | 0 B separate downloads | Geometry, decals and lighting are generated in the browser |

Chrome recorded **331,959 bytes** of compressed initial JavaScript, including the procedural generators. Vite reported 1,169.96 kB of minified JS before gzip and issued its large-chunk warning. CSS and Latin Inter transferred another 2,015 and 48,368 bytes respectively. No remote model, image or HDR request was required. Generated maps still consume device memory. ANGLE logged shader precision warnings during compilation. No program failed to link and no resulting visual defect was observed.

## GPU timing and reserve

A separate 1440 × 900 run on the same machine sampled every tenth main rendering pass with EXT_disjoint_timer_query_webgl2. All 121 queries returned valid results. GPU elapsed time averaged **1.80 ms** with a median of 1.64 ms and a maximum of 7.46 ms. The query begins at the colour clear and ends after the synchronous draw commands. It excludes CPU work, browser composition, initial environment filtering and the cached shadow pass.

At 60 FPS the frame period is 16.67 ms. Preserving a 30% reserve gives an 11.67 ms working limit. The longest sampled desktop GPU pass was 4.21 ms below that limit. This supports keeping the current detail on this GPU. It does not quantify end-to-end reserve or predict the cost of moving shadows, controller work or phone rendering.

## Repeat the measurements

1. Build and serve the production preview as described in README.md. Close other GPU-heavy applications. Use the same Chrome version and record changes in window size, power mode or driver.
2. Run `pnpm baseline`. The harness opens each viewport with `?quality=medium&stats=1`, waits for load, orbits for two seconds, allows idle, resets, then waits 500 ms.
3. Each ten-second pass simulates a constant horizontal drag from viewport centre towards the left by one canvas CSS height divided by 0.68. At the configured rotation speed that is a 360° orbit. Elevation, distance and quality stay fixed. It collects frame intervals from WebGL and samples Three.js counters from the overlay.
4. For the separate desktop GPU check use `$env:TWIN_GPU='1'` in PowerShell, run `pnpm baseline`, then `Remove-Item Env:TWIN_GPU`. The script reports unmeasured when timer queries are unavailable or disjoint.

For a physical Android check, forward localhost port 4173 over USB with Chrome remote debugging and load the preview on the handset with the same flags. For iOS use a trusted local test host and Safari Web Inspector. Record device, browser, GPU if exposed, DPR and buffer. Warm up, reset, then perform a full turn in ten seconds using horizontal swipes totalling 1.47 viewport heights. Record a performance trace and check idle, pinch, two-finger pan and orientation changes. Repeat at Low on an entry-level device if Medium misses 30 FPS. Keep those results separate from the scripted desktop measurements.

## Review recommendations

- Retain cached shadows and the current part count until the first real-phone trace. If constrained, compare smaller shadow maps and the Low DPR cap before removing mechanically useful geometry.
- Load the viewer on demand when integrating into a larger site. The JS bundle is a more useful first-load optimisation target than compressing nonexistent external models.
- Check the offset gearbox, bearing clearance and sensor brackets against selected hardware before replacing the procedural parts with CAD. Re-measure when shadows or carton contacts become dynamic.
