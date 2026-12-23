# Stack29 digital twin

Run `pnpm launch` to start both Docker Compose projects, or `pnpm dev:plc` to start them with the viewer. See [Local endpoints](ENDPOINTS.md) for the vPLC, engineering views, Node-RED, MQTT and health checks.

To **program the virtual PLC**, run `pnpm plc:studio` in another terminal. Open [PLC Studio](http://127.0.0.1:5173/?controller=openplc&engineering=plcstudio) in the local development viewer and enter the private code. Try a lesson, edit the working conveyor or start from a blank program. The [programming guide](infrastructure/openplc/STUDIO.md) also covers desktop OpenPLC Editor, Ladder, online debugging and recovery.

Select **Open cabinet** beside the handle, click the handle itself or select **Engineering views** in the camera menu. Open [the standalone cabinet](http://127.0.0.1:5173/?engineering=electrical) or [the OpenPLC cabinet with MQTT](http://127.0.0.1:5173/?controller=openplc&mode=edge&engineering=electrical). The [engineering walkthrough](ENGINEERING.md) covers the engineering views, including [Safety relays](http://127.0.0.1:5173/?engineering=safetyrelays), signal tracing and fault recovery.

For **OpenPLC control**, run `pnpm dev:plc` after installation. Open the [live simulated cell with MQTT](http://127.0.0.1:5173/?controller=openplc&mode=edge&debug=1), wait for **Virtual PLC · Online** and select **Start**. It starts empty and stopped. See the [commissioning guide and register map](infrastructure/openplc/README.md) for shadow comparison, empty-belt operation and recovery.

The default viewer and `?mode=simulation` run entirely in the browser. For optional local MQTT monitoring, run `pnpm dev:edge` after installation and open [edge mode](http://127.0.0.1:5173/?mode=edge) alongside the [standalone viewer](http://127.0.0.1:5173/) and [Node-RED](http://127.0.0.1:1880/). See the [Phase 3 setup, demonstration and MQTT contracts](infrastructure/edge/README.md). Both modes use the same simulator and HMI.

The regular viewer opens with the production challenge. Select **Close**, choose **Open HMI** beside the screen, open **Recipes**, edit the controls, select **Apply**, then **Return to 3D** and **Run simulation**. Each attempt compares the applied settings with the standard eight-hour shift under the same seeded conditions. The percentage is the change in net contribution relative to standard. A higher result only wins if the operating limits are met. **Last result** recalls the latest completed attempt until reload. Diagnostics and performance views skip the challenge.

## Accelerated evaluation

Open `?debug=1` → **Shift evaluation**. Choose duration and seed, run the baseline, then run current operating settings or a preset. Comparison is automatic. Changing the duration or seed clears both results. Restore affects only the proposal panel. Export JSON for full measurements, percentage changes, assumptions and investment projections. The isolated worker terminates on completion, cancellation or panel removal.

Node (from the project root, with native TypeScript support) can run the same evaluator.

```sh
node --input-type=module -e "import {scenario} from './src/sim/scenario.ts'; import {evaluate} from './src/sim/shift.ts'; console.time('shift'); console.log(evaluate(scenario('Baseline')).money); console.timeEnd('shift')"
```

- The standard shift starts with an empty running belt at the normal reference, 2% incoming defects and condition-dependent vision. Current settings copies recipe, feed, drive, ramps, sensitivity, exposure, processing and hardware. Debug overrides, stock, faults and demo conditions stay local. Reduced capacity is a diagnostic stress case with a tenth of standard processing speed.
- Timely unreadable packs require physical rejection in shift mode. The interactive default still trips. Full bins get a three-second service followed by acknowledgement, reset and restart through the controller. Routine stop requests last 60 seconds every two hours, deferred during a planned rejection. Other faults stay latched through cutoff. Only actual running time outside faults and bin service counts as productive. Peak counts physical exits per aligned minute.
- Illustrative eligibility limits in `src/sim/scenario.ts` allow at most 0.5% defective dispatches, zero unverified dispatches, at least 98% valid completed inspections, 1,200 good dispatches per hour and at most 25% downtime. Short samples can fail on one escape. Open faults, discrepancies, incomplete shifts and unreconciled inventory fail. In-process packs earn nothing. Development seeds are selectable. Future ranking must enforce trusted configurations and fixed seeds independently.
- `src/sim/finance.ts` uses pence. Good dispatches earn incremental contribution after ordinary variable costs. Collection incurs unrecovered product and disposal cost. Escapes incur expected incident cost. Restarts exclude initial running, extensions incur a provision at first movement, and full-bin recovery consumes labour. These allowances are illustrative, with no extra lost-output charge or failure prediction. Shift net allocates annual operating cost across shifts. Annual projections use pre-allocation contribution and deduct annual operating costs once. Capital applies separately. Projections assume 250 equivalent runs with sufficient demand, even for short diagnostics.

By default CV-01 runs locally in WebGL 2 with six Orrivale wafer packs already in motion. PE-01 begins occupied. The first new PE-02 detection is about 0.24 s into the run. The live cabinet display opens an eight-screen operator panel. The default TypeScript controller works offline. All modes simulate machinery and provide no safety function.

## Run locally

Use Node.js 24 and pnpm 11.25.0. From the project root run

```sh
pnpm install --frozen-lockfile
pnpm dev --host 127.0.0.1 --port 5173 --strictPort
```

Open [the viewer](http://127.0.0.1:5173/) or [development diagnostics](http://127.0.0.1:5173/?debug=1). Use the diagnostics quality menu or set `?quality=low`, `?quality=medium` (default) or `?quality=high`. Pixel ratio caps are 1, 1.5 and 2. Shadows use 512², 2048² and 4096² maps respectively. No automatic switching.

Drag to orbit. Right-drag or drag with two fingers to pan. Pinch or scroll to zoom. Use the camera dropdown for all eight views. Open **?** for gesture help and full screen. **Overview** restores the opening camera. **Packaging** pauses for a static sample. Selecting another view resumes a previously running simulation.

Append `?stats=1` to enable the developer readout. It samples frame intervals, calls, triangles, geometries, textures, buffer size and effective DPR while moving. It reads **Idle** after rendering stops.

## Operator HMI

Select the physical CP-01 display or choose **Open HMI** in the camera dropdown. The camera frames the screen and a keyboard-accessible dialog opens. **Return to 3D** or Escape returns to the previous camera pose without resetting the machine. On phones the panel fills the screen. Scroll the content area for additional readings.

- **Overview** shows IC-01 and encoder-estimated packs. Select M-01, CAM-01 or CY-01 to open the corresponding screen. **Vision** pairs the latest result with its acquisition image. **Reject** shows end feedback and estimated intermediate travel.
- Choose **Control cabinet** in the camera dropdown, then select SA01 while stopped to change mode. Manual commissioning uses Overview for a timed jog, one feed or a test inspection, and Reject for empty strokes. Automatic mode requires a separate Start. SB01, SB02 and SB03 request Start, Stop and fault reset. Select ES01 again to release it or QS01 to restore power. Clear faults, acknowledge in Alarms, reset and start separately. These are illustrative simulation functions only.
- In **Recipes**, edit the active variant and select **Apply**. Feed settings affect new packs and vision settings affect new acquisitions. Applying another variant queues the change, inhibits feed, clears the line by encoder travel and stops before switching. If stopped, press Start to finish clearing. Cancel withdraws the queued recipe. Start separately after changeover.
- **Drive** accepts 0–50 Hz. Use +, − or a typed value. Apply submits the edit. Cancel discards it. The drive trend shows the reference and actual frequency over 30 simulated seconds. At zero Hz an enabled drive resumes on a positive edit. Stop removes enable. Editing after Stop does not start the conveyor.
- **Production** counts controller-accepted discharges and confirmed rejects and supports a confirmed counter reset. **I/O** presents read-only signals. **Alarms** shows active and historical conditions.
- To restore the demonstration, leave the HMI and choose **View controls (?) → Reset demonstration**. This is separate from Reset view and operator Stop.

## Development controls

- Open `?debug=1` for the collapsible, scrollable development panel. It includes the renderer readout. Use `?stats=1` alone for just rendering metrics.
- Start and Stop command the local drive. The speed slider requests m/s. Reset controller stops the drive and restores the nominal request. Stop lets the system clock, drive ramp and sensor timers continue.
- **Cell preview** in `?debug=1` selects eight views and a static extended CY-01 preview. Inspection camera looks down the actual optical axis. Packaging pauses for a single sample. Extended pauses and hides any pack inside the stroke envelope. Neither preview changes inventory. Resume restores live products and the simulated plate position.
- **Encoder & tracking** in `?debug=1` shows the live queue. Click an ID and expand **Record** for count targets, stopping calculations and a comparison with the simulated pack. The selector includes the last 20 completed records. **Reconciliation** lists outcomes and discrepancies. **Tracking overlays** enables individual guides and IDs.
- The pack initially blocking PE-01 registers on its first real trailing edge. The other five initial packs leave as startup stock. Later packs register on the leading edge. PE-02 confirms passage at the sensor. Only accepted tracks contribute to operator throughput.
- **Inspection** selects one of four recipes. Changing recipe resets the run. Random defects default to 10% with a repeatable seed. Select **Next defect** and **Add defective**, or use **Add good**. A blocked insertion waits for the next feed. Rate changes affect new packs.
- Enable **Camera preview** to mirror the latest CAM-01 acquisition. The image shows the actual pack. Decisions use simulated observations and a 120 ms default delay. Delays above 3,000 ms demonstrate timeouts. Reset inspection statistics clears completed totals and history while pending jobs continue. Failed inspections schedule an automatic stop and rejection.
- **Rejection** shows the active track, actuator, sensors, bin and outcomes. Select **Pneumatic pusher** or **Reject chute**, then **Next defect** or **3 consecutive** with automatic feed on. **Simulated faults** can remove air, open the guard, freeze the cylinder or mask PE-04. Acknowledge, clear the condition, wait for standstill and home, then Reset fault and Start separately. Empty a full bin before resetting. Lost tracking, unreliable inspections and uncertain transfers require Reset simulation.
- Pause freezes time. Step pauses and executes exactly one scan. Resume runs at 0.25×, 0.5× or 1×. Commands entered while paused take effect on the next scan. Reset simulation restores initial inventory, speed, time, counts and automatic feed.
- Toggle automatic feed, add one carton if space permits, inspect active positions, display beam paths and bounds, or reset counters. Manual placement is allowed while paused or stopped. New cartons keep distinct serial numbers across counter resets.
- A hidden tab suspends simulation time. Reduced motion starts paused with a Play simulation button. In diagnostics use Resume instead.

## Repeatable production scenarios

Save a copy of `dimensions` as JSON and pass the parsed settings to `layout()`. The existing configuration separates machine characteristics, external conditions and tunable settings. `simulationSeed` drives independent feed, defect and inspection streams. Optional `defectSeed` pins the defect sequence. `feedJitterSeconds` and `inspectionJitterMs` set maximum timing variation in either direction and default to zero.

```ts
const sim = new Simulation(layout({ ...dimensions, simulationSeed: 417 }))
sim.runFor(60)
const report = sim.measurements.snapshot()
```

`runFor` uses the viewer's fixed scans without a frame cap or playback multiplier. It carries partial scans forward. Schedule identical requests at the same simulation times for comparisons. Only a full simulation reset clears the report, which includes the six initial packs and the latest 64 events.

An inspection escape is a defective pack discharged without a Fail verdict. A missed rejection is a defective pack discharged despite a rejection request. The inventory partitions packs into conveyor, pusher, chute, bin, removed and discharged. PE-04 confirmation, controller acceptance and physical delivery are separate. The five untracked startup packs count as unverified at discharge. Time categories prioritise bin service, then faults, moving production, rejection stops and operator stops. Starts and stops count actual transitions after initialisation.

## Simulated vision assumptions · version 1

These are illustrative curves, with no measured camera or hardware performance data. Use **Vision performance** under `?debug=1` for model, light, seed, incoming defect rate and device settings. **Independent quality** compares classifications and physical outcomes. The demonstration starts ideal at 10% incoming defects. Use `layout(productionScenario)` for 2% and condition-dependent inspection. The new keyed streams change earlier seeded sequences.

- Edit `inspectionModel` in the JSON scenario. [Default values](src/sim/vision.ts) include the eight feature detection probabilities, difficulty weights and blur tolerances. Ideal compares all available features exactly. Probabilistic uses the feature probability plus profile gain times difficulty. On valid classifications the baseline false rejection probability is 0.5%. Error is sampled first (default zero), then no-read (0.1%), then classification, with independent seed and pack serial keys. Ideal skips those draws. Absent packs are unreadable in all modes.
- Condition-dependent uses continuous illumination × exposure / 2 ms. Blur integrates belt travel over the exposure ending at acquisition, using the last drive ramp and constant speed outside it. Loss is the sum of under/overexposure, alignment and feature blur penalties, clipped to 0–1. Light below/above unity costs 0.65/0.25 per unit. Excess alignment above 3 mm and blur above each feature limit cost 0.08 and 0.12 per excess multiple. Alignment combines trigger offset with seeded lateral variation of ±4 mm. Severity ranges from 0.5 to 1.
- The difficulty-weighted adjustment combines profile gain, 0.28 × sensitivity offset from 75%, and −0.18 × severity shortfall from 1. Detection is capped at 99.99% before multiplying by remaining image quality. False rejection scales by 1 + 3 × sensitivity offset, floored at zero, plus 0.04 × loss. No-read adds 0.06 × loss. All probabilities are clipped.
- Fast, Balanced and Detailed assume 40, 120 and 250 ms with gains −0.12, 0 and +0.06. Standard, Enhanced and Accelerated assume 1×/1, 2×/2 and 4×/2 speed/workers. The FIFO holds four waiting jobs. Overflow reports Error. Service variation is ±10% outside ideal, unless absolute jitter is configured. Legacy non-default `inspectionMs` overrides nominal timing. Queue wait counts towards the 3 s timeout. The encoder decision forecast follows the current speed command, ramp, braking distance, scan and reserve. Actual margin is updated at publication and negative after a missed threshold.
- Quality rates use valid classifications with defective as positive. Coverage, no-read and timeout use completed production requests. Deadline misses use registered tracks. Empty denominators display a dash. Operator counters, physical collection and evaluation remain separate.

## Verify the production build

```sh
pnpm typecheck
pnpm test
pnpm build
pnpm preview --host 127.0.0.1 --port 4173 --strictPort
```

Open [the production preview](http://127.0.0.1:4173/). With the preview running, run `pnpm review`, `pnpm hmi` and `pnpm baseline` in another shell. These use local Chrome via Playwright Core. Set `BROWSER_CHANNEL=msedge` to use installed Edge or `TWIN_URL` to specify another local preview URL ending in a slash. The review and HMI tests write representative PNGs in [review/phase-1c](review/phase-1c/). The baseline measures four 10-second scenarios. Run `node tests/record.mjs` for a short WebM if Playwright’s FFmpeg helper is installed.

## Optional independent endurance check

With the local preview running, execute `pnpm endurance` in a separate terminal. It runs for ten minutes without Codex, sampling frame rate, inventory, sensor counts, timing drift and post-GC heap once per minute. Stop with Ctrl+C. The faster `pnpm test` needs neither Chrome nor a server and includes a 5,000-carton accelerated run.

## Earlier HMI captures before the inspection retrofit

[Installation](review/phase-1c/desktop.png) · [Overview](review/phase-1c/overview.png) · [VFD trend](review/phase-1c/drive.png) · [Mobile](review/phase-1c/mobile-drive.png)

## Phase 1B references and project guides

- [Desktop](review/phase-1b/desktop.png) · [Portrait](review/phase-1b/portrait.png) · [Landscape](review/phase-1b/landscape.png) · [Motor and sensor](review/phase-1b/drive-and-sensor.png)
- [Recording](review/phase-1b/operation.webm) · [Diagnostics](review/phase-1b/diagnostics.png) · [Virtual I/O](IO.md)
- [Equipment and assumptions](EQUIPMENT.md) · [Architecture](ARCHITECTURE.md) · [Performance](PERFORMANCE.md) · [Future phases](ROADMAP.md)
