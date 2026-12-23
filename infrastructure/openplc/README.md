# IC-01 with OpenPLC

This local demo connects the simulated inspection cell to OpenPLC v4.3.2. It has no physical I/O or safety function. The default viewer, MQTT monitoring and the accelerated shift evaluator work without the PLC containers.

## Start the cell

For hands-on programming use the [PLC Studio and OpenPLC Editor guide](STUDIO.md). Each fresh container starts with the working IC-01 controller. A downloaded program replaces it until restored or the container is recreated.

Use Node 24, pnpm 11 and Docker with Linux containers and Compose. Run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm dev:plc
```

If the local Vite server is already running, use `pnpm plc:up`. Add `pnpm edge:up` for the optional [MQTT and Node-RED services](../edge/README.md). The first build downloads the toolchain and container images.

Choose **one** PLC tab at a time. Close it before opening a different PLC mode. Other standalone and MQTT tabs can run alongside it.

| Local viewer | Purpose |
| --- | --- |
| [Shadow](http://127.0.0.1:5173/?controller=openplc&shadow=1&debug=1) | TypeScript controls the plant. Wait for Online and start from the HMI or diagnostics. Expand the PLC badge to compare outputs for matching scans. |
| [Empty belt](http://127.0.0.1:5173/?controller=openplc&empty=1&debug=1) | Commission the drive with feed, camera requests and rejection inhibited. |
| [Full cell](http://127.0.0.1:5173/?controller=openplc&debug=1) | OpenPLC controls the simulated line independently of MQTT. |
| [Full cell with monitoring](http://127.0.0.1:5173/?controller=openplc&mode=edge&debug=1) | Observe the same line through [Node-RED](http://127.0.0.1:1880/). MQTT carries observations only. |

1. Wait for **Virtual PLC · Online** or **Virtual PLC · Empty belt · Online**. The plant starts empty and stopped. If playback is paused, resume it. Press **Start**. Expand the status button to see the exchange count, latest round trip and achieved simulation speed.
2. In full control, set the **Next defect** dropdown to **Missing barcode** and press **Next defect** under Rejection. Follow the camera result, belt stop, cylinder extension, confirmation and return home. The outfeed sensor counts an acceptance before the pack clears the conveyor.
3. Stage a different product in the HMI while running. The controller inhibits new feed and drains the line. Check that the new recipe appears at standstill and press **Start** again. For manual tests stop the belt, wait for standstill and select Manual. Extension requires a cleared line.
4. For a recoverable guard fault on the empty belt, restore the guard, acknowledge the alarm, reset the fault at standstill and press **Start**. An unrecoverable tracking fault requires a new run.

`pnpm plc:status` shows the rack and runtime. `pnpm plc:down` stops just those two containers. Stop Vite separately with Ctrl+C and use `pnpm edge:down` to stop the monitoring services.

## Timing and recovery

The browser sends one process image at a time. A new session begins with a Stop probe at sequence zero. Each matching reply after the probe authorises exactly one 10 ms simulated step. A 5 ms cyclic PLC task ignores repeated sequence numbers, so repeated Modbus polls never advance the sequence timers. The viewer paces requests using the playback multiplier. A slow exchange slows the plant. There is no hard real-time guarantee.

Pause and hidden tabs suspend new control steps and hold any pending response until resume or single-step. A closed socket, invalid image or live exchange exceeding 750 ms disables outputs and freezes the plant. The last measured speed can remain visible at the frozen instant. There is no automatic transfer to local control. Restore both services, close any competing PLC tab and choose **Reset run and reconnect**. **This discards the current simulated inventory, counters and pending commands.** Wait for Online and issue a fresh Start. Reload also starts a new session.

Shadow mode queues up to 64 copies without blocking local motion. A link failure or queue overflow stops comparison. The first mismatch logs the image and both output sets in the browser console. Reset for a new comparison. The separate accelerated shift worker always uses its own local controller.

## Build and network

```mermaid
flowchart LR
  H[Operator panel] --> P[Browser plant and simulated camera]
  P <-->|Local WebSocket| B[Virtual I/O rack]
  B <-->|Modbus TCP| C[OpenPLC Structured Text]
  P -->|Optional MQTT| M[Mosquitto] --> N[Node-RED]
```

- `pnpm plc:build` installs the isolated, locked [STruCpp](https://github.com/Autonomy-Logic/STruCpp) 0.8.0 toolchain. [compile.mjs](compile.mjs) combines [blocks.st](blocks.st) with [cell.st](cell.st), inserts addresses and geometry from [config.ts](../../src/config.ts), and emits `generated/expanded.st`, native sources and desktop projects. The [OpenPLC runtime](https://github.com/Autonomy-Logic/openplc-runtime) image builds the program library and starts `plc_main` with its Modbus client. The engineering service listens on localhost HTTPS port 8443. Run `pnpm plc:up` after changing the program or configuration.
- The local Vite dev or preview server answers same-origin loopback POSTs to `/__plc`. It reads the token and port from the generated, ignored `infrastructure/openplc/.env`. Keep this file private. For a port conflict, change `PLC_PORT` and rerun `pnpm plc:up`. A static site has no token endpoint.
- The viewer connects over the loopback WebSocket `ws://127.0.0.1:9082/io`. The [bridge](bridge.mjs) grants one authenticated client a random nonzero session ID, enforces consecutive requests and clears the virtual rack on release. The PLC connects to `bridge:1502` inside the Compose network. The health checks require current Modbus output writes. Online in the viewer additionally requires a valid Stop reply.
- The controller sees the logical [process image](../../IO.md), configuration and operator requests. Physical carton coordinates, inventory and true defect labels stay in the browser. The PLC owns track IDs, camera requests, result association, stop timing, rejection, interlocks and drain permission. The simulated camera provides verdicts. A future CODESYS adapter could implement the same [ControllerReport](../../src/sim/io.ts) exchange and replay the same tests.

## Register map

[modbus.json](modbus.json) uses unit 1 and zero-based offset 0 in both directions. FC04 reads 32 input registers into `%IW0…31`. FC16 writes 32 holding registers from `%QW0…31`. Each image is 64 bytes in network order, with the high word first for 32-bit values. Words are unsigned unless specified. Flags below start at bit 0. See [protocol.ts](../../src/plc/protocol.ts) for the exact enums and validation.

| Word | Browser to PLC, I | PLC to browser, Q |
| --- | --- | --- |
| 0 | Schema `0x2901` | Echo |
| 1–2 | Session ID | Echo |
| 3–4 | Step sequence, unsigned 32-bit | Echo |
| 5 | Command code | Echo |
| 6–7 | Requested speed in µm/s | Drive reference in µm/s |
| 8 | Cabinet, interlocks and drive flags | Actuator and lamp flags |
| 9 | PE-01, PE-02, PE-03, inspection busy, result available | Drive mode |
| 10–11 | Unsigned wrapping encoder count | Reject phase, fault code |
| 12 | Signed 16-bit count delta | Target track |
| 13–15 | Counts since PE-01, PE-02, PE-03 latch respectively, 65535 absent | Status flags, new track, acquisition request ID |
| 16–17 | Encoder speed in µm/s | Acquisition track, accepted track |
| 18–19 | Actual drive speed in µm/s | Rejected track, accepted total |
| 20–21 | Result ID, correlated track | Rejected total, active recipe echo |
| 22 | Verdict 0 none, 1 pass, 2 fail, 3 error | Count high word |
| 23 | Deceleration time in ms | Count low word |
| 24 | Empty-belt fixture flag | Signed delta echo |
| 25 | One-based SKU index | Fixture echo |
| 26–27 | Reserved | PE-03 track, track requiring rejection |
| 28–30 | Reserved | Reserved |
| 31 | Step low word repeated | Echo |

- I5 codes 0–11 are idle, Start, Stop, reset, acknowledge fault, reset fault, jog, feed once, inspect, extend, retract and drain. Step and session identify each one-shot command.
- I8 bits 0–15 are power, emergency latch, Auto, Start, Stop, Reset, guard closed, air available, full bin, service, drive ready, drive running, encoder valid, reject confirmed, cylinder home and cylinder extended.
- Q8 bits 0–7 are drive enable, feed enable, feed once, manual inspection, extend, green, amber and red. Automatic acquisitions use Q15 and Q16. Q13 bits 0–5 indicate run latch, alarm acknowledged, draining, cleared, manual valve and jog.
- Track and request events use zero for none. A manual test has correlation zero. The PLC supports eight concurrent tracks. Track IDs start at 1001 and request IDs at 1. Start a new run before 16-bit IDs are exhausted. A full tracking table or exhausted track range trips a tracking fault.

## Verification

Run `pnpm test` and `pnpm build` for offline checks. With the PLC stack up and no viewer holding the rack, run `pnpm plc:test` for live drive comparisons, timing, rollover, commissioning, seeded shadow replay, full-cell inventory, manual operation and changeover. With both stacks, Chrome and Vite running, use `pnpm plc:browser`. Set `TWIN_URL` to a local preview URL ending in a slash to test a production build.

`pnpm plc:browser --outages` also stops and restarts the demo broker, PLC and bridge in turn. This interrupts other local clients. Run it on an idle demo. The separate `pnpm edge:test` checks the default and monitored viewers without using the PLC.
