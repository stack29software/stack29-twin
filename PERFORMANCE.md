# Performance review · Engineering views

The production preview ran in headless Chrome 159.0.8154.113 on Windows with hardware WebGL 2 through ANGLE, Intel Arc 140V and Direct3D 11. Medium quality, 1440 × 900 CSS pixels and DPR 1 were used. Each standard scenario ran for ten seconds after warmup.

| Scenario | Average FPS | p95 interval (ms) | Mean GPU sample (ms) | Peak main triangles | Main draws |
| --- | ---: | ---: | ---: | ---: | ---: |
| A | 120.0 | 8.9 | 4.79 | 98,680 | 138 |
| B | 120.0 | 8.8 | 5.05 | 98,814 | 138 |
| C | 120.0 | 8.9 | 4.15 | 98,814 | 138 |
| D | 120.0 | 8.9 | 4.65 | 99,082 | 138 |

All four checks recorded zero extra idle-check frames. The main pass stayed below 100,000 triangles. Main draw calls exceed the historical 80-call objective. Peak measured calls including extra passes reached 341 in motion. The base JavaScript chunk was about 402 kB gzip. The lazy engineering module adds about 12 kB gzip plus its stylesheet.

With the cabinet open, the sidebar reduced the drawing area to 1065 × 900. A separate five-second sample of the electrical view with the local conveyor running recorded approximately 69 submissions per second. The overlay reported 134 main calls and 91,494 triangles in the sampled frame. Playback pause settled to Idle. This is a short diagnostic sample, sensitive to concurrent machine load. The standard camera benchmark uses different framing. Phone layouts and gestures were emulated on the same desktop. Physical mobile, software rasterisation and extended endurance remain unverified.

## Archived Phase 1C review

All browser results below predate the inspection retrofit. The revised cell uses instanced packs, up to eight cached artwork maps per recipe, batched guard panels and a single non-shadowing inspection light. The optional inspection preview adds one event-driven render per acquisition. Browser measurements for this revision are pending.

Windows, headless Chrome 159.0.8154.59 with hardware WebGL 2 via ANGLE, Intel Arc 140V and Direct3D 11. The fixed Medium preset used 1440 × 900 CSS pixels, DPR 1 and a 1440 × 900 drawing buffer. These runs include the live cabinet screen with the expanded dialog closed. Phone checks emulated viewports and touch on this desktop. Physical mobile and software rasteriser results are unverified.

## Phase 1C results

| Scenario | Avg FPS | Median ms | p95 ms | p99 ms | GPU mean ms | Mean µs/scan | Live JS heap MB before → after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A · Paused, orbit | 119.9 | 8.3 | 8.6 | 8.8 | 2.27 | — | 8.25 → 8.59 |
| B · Running, fixed | 120.0 | 8.3 | 8.8 | 9.0 | 2.90 | 18.8 | 8.19 → 8.36 |
| C · Running, orbit | 120.0 | 8.3 | 8.8 | 9.0 | 2.38 | 22.2 | 8.40 → 8.70 |
| D · Five cartons, fixed | 120.0 | 8.3 | 8.8 | 9.1 | 2.85 | 18.6 | 8.23 → 8.38 |

| Scenario | Main calls | Calls including shadows | Main triangles | All triangles | Geometries | Textures |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| A | 59 | 59 | 33,892 | 33,892 | 69 | 19 |
| B and C | 64 | 101 | 34,060 | 65,320 | 69 | 19 |
| D | 69 | 108 | 34,228 | 65,644 | 69 | 19 |

The main pass meets the 80-call target. **Total submissions exceed 80 during motion.** The directional shadow pass adds 37–39 draws to keep shadows aligned with moving boxes. The overlay shows only Three.js main-pass counters. The same all-pass costs were observed in Phase 1B. Geometry, textures, resolution and shadow quality were retained. Profile static shadow caching or a separate moving-caster pass on phones before changing visual quality. Motion stopped rendering on idle and the controller continued to advance after Stop.

The initial compressed JS transfer was 345,481 B, up 6,453 B from Phase 1B. The minified bundle exceeds Vite's 500 kB advisory. Consider lazy loading the viewer at site integration. No external 3D assets are downloaded.

## Comparison with Phase 1B

Identical computer, browser, quality, camera paths and geometry counts. Compressed JS was 339,028 B.

| Scenario | Avg FPS | Median / p95 / p99 ms | GPU mean ms | Mean µs/scan | Live heap MB before → after |
| --- | ---: | --- | ---: | ---: | ---: |
| A | 120.0 | 8.3 / 8.9 / 9.0 | 1.68 | — | 8.18 → 8.50 |
| B | 120.0 | 8.3 / 8.9 / 9.0 | 1.76 | 15.8 | 8.13 → 8.30 |
| C | 120.0 | 8.3 / 8.7 / 8.9 | 1.67 | 16.2 | 8.31 → 8.59 |
| D | 120.0 | 8.3 / 8.7 / 8.9 | 1.71 | 9.9 | 8.20 → 8.32 |

GPU timings rose in this run even in the paused case. Calls and triangles were unchanged. The extra HMI texture work is limited to changed values at 8 Hz. These short samples cannot isolate the cause of timing differences. The peak sampled GPU duration was 8.33 ms in D. GPU measurements exclude browser composition and UI layout. Refresh-limited cadence alone cannot establish available capacity. The largest mean engine scan cost was 22.2 µs against a 10,000 µs scan period.

## Reproduction and limitations

Use the production preview from README.md, then `pnpm baseline`. Each case warms for two seconds and measures ten seconds. A and C simulate a full horizontal revolution with a pointer drag of canvas height / 0.68. D uses the same five-product cap with a 100 ms feed request interval and 12 seconds of accelerated prefill. Frame intervals measure successive WebGL submissions, grouped by render. GPU elapsed queries sample every tenth render including shadow commands. Heap values use post-GC Chrome runtime samples before and after. This instrumentation adds overhead.

The node tests advance 1,375,245 scans in accelerated time. Over 13,752.45 simulated seconds, all 5,000 cartons discharged, with 4,997 new PE-01 rises and 5,000 PE-02 rises. The three original cartons start at or beyond PE-01. Absolute travel error was 7.89 × 10⁻⁹ m. Identity, spacing and inventory were checked along the way.

The earlier real-time run was stopped at user request. No ten-minute browser stability claim is made. Small positive heap deltas and steady resource counts in these short runs cannot exclude a slow leak. The renderer reuses carton groups and texture maps, deduplicates resource disposal, and tears down timers and listeners. The optional `pnpm endurance` command is available for a user-run check.

For physical verification, forward localhost port 4173 to the handset, open the preview with `?stats=1`, record the browser, GPU, DPR and buffer, warm up, reset and orbit once over ten seconds. Repeat with a fixed camera and test the full-screen controls in both orientations.

---

## Archived Phase 1A performance review

Measured 18 December 2026 on Windows, using the local Vite production preview and headless Chrome 159.0.8154.59. WebGL 2 reported ANGLE on Intel Arc 140V (16 GB), Direct3D 11. All runs used this hardware renderer. There was no software rasteriser run and no physical phone run.

## Camera movement at fixed Medium

| CSS viewport | Effective DPR | Drawing buffer | Frames | Mean FPS | Mean interval | Median | Longest |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| Desktop 1440 × 900 | 1 | 1440 × 900 | 1,201 | 120.0 | 8.33 ms | 8.30 ms | 9.40 ms |
| Emulated portrait 390 × 844 | 1.5 | 585 × 1266 | 1,202 | 120.0 | 8.33 ms | 8.30 ms | 9.30 ms |
| Emulated landscape 844 × 390 | 1.5 | 1266 × 585 | 1,202 | 120.0 | 8.33 ms | 8.30 ms | 9.20 ms |

Intervals measure submission cadence between WebGL colour clears. They do not establish display presentation time. The two small viewports used device scale 3 with the renderer capped at 1.5. These runs measure desktop rendering and verify responsive layouts. Mobile frame rate, memory pressure and thermal behaviour remain unverified.

The Phase 1A overlay reached Idle and the harness saw zero further clears during the 650 ms check after each path. The scene reported 63 geometries and 18 textures. Startup work, initial shadow rendering and quality switches are excluded from the motion figures.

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
