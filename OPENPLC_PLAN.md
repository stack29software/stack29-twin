# OpenPLC integration plan for IC-01

**Implementation status** — The [commissioning guide](infrastructure/openplc/README.md) covers the working OpenPLC profile, live comparison, empty-belt commissioning and full-cell control. CODESYS remains future work. The following sections record the original design and acceptance criteria.

## What stays in place

- Keep both existing URLs unchanged. The default remains browser-only. `?mode=edge` still selects MQTT monitoring with local control. Propose `?mode=edge&controller=openplc` for the first opt-in trial. Keep the controller choice independent of monitoring and vision.
- Reuse the single plant, scene, [operator port](src/sim/operator.ts) and simulated inspection provider. Keep the shift evaluator isolated and accelerated. Never route PLC I/O through Node-RED or MQTT.
- The browser owns the simulated mechanics, sensor sampling and camera observations. The PLC receives [logical inputs](IO.md) and validated operator requests. It gets no carton coordinates, private inventory or true defect labels.

## Why the boundary needs work

[Controller.scan](src/sim/io.ts) returns synchronously every 10 ms of simulated time. The [engine](src/sim/engine.ts) can batch 25 scans per frame and invokes an initial Start during construction and reset. It also calls tracking and inspection directly. Recipe changes, HMI readings and telemetry currently consult the local sequence. Replacing the scan callback alone would leave inconsistent ownership.

Introduce an external stepping adapter outside `src/sim`. Extract only the common scan preparation and output application needed to advance one plant step. Preserve the synchronous local path. Hold the external plant at rest until the first validated exchange and explicit Start. Never await a network operation on the rendering path.

## Proposed communication path

```mermaid
flowchart LR
  H[Existing HMI] --> P[Browser process image]
  P <-->|Local authenticated WebSocket| G[Remote I/O adapter]
  G <-->|Private Modbus TCP| C[OpenPLC v4]
  P -->|Optional observation| M[Mosquitto] --> N[Node-RED]
```

The browser needs a bridge for raw Modbus TCP. First try OpenPLC as Modbus client and the bridge as simulated remote I/O. Keep the bridge free of machine sequencing. Run one active browser per PLC instance, with a session lease and reset generation. Reject a second owner. Keep Modbus on the internal Docker network. Bind engineering access to loopback only.

The installed image is `ghcr.io/autonomy-logic/openplc-runtime:v4.3.2`. Its image metadata declares TCP 8443. That does not establish a configured Modbus endpoint. Check the [runtime](https://github.com/Autonomy-Logic/openplc-runtime) and [Modbus mapping and v4 limitations](https://edge.autonomylogic.com/docs/openplc-editor/communication/modbus/README) against the deployed program before assigning addresses. Verify client support, register limits, word order and polling latency on this build.

## Milestones and acceptance gates

1. **I/O loopback.** Use a disposable program with an incrementing input sequence and echoed output sequence. Verify one coherent block per direction, signed values, 32-bit word order, stale frames, duplicates, resets and reconnects. Measure end-to-end round-trip percentiles, maximum lag and missed exchanges under load. A 10 ms simulation step does not guarantee a 10 ms network round trip.
2. **Drive comparison.** Mirror the same inputs and operator requests to a small Structured Text program. Leave TypeScript in control. Compare the PLC response for each matching sequence against local drive decisions across Start, Stop, ramping, zero reference and loss of readiness. Log mismatches with the input frame. The PLC must have no influence on the plant during this test.
3. **Exclusive control of an empty belt.** Disable feed and rejection in this commissioning fixture. Apply a complete, matching PLC reply once per plant step. Reject stale or malformed replies and never reuse an old enable after reconnection. Gate PLC logic on new input sequences and derive simulation timers from acknowledged steps. If lockstep is slower than real time, expose the slowdown and reassess the transport before enabling production.
4. **Full cell.** Move tracking, automatic acquisition requests, rejection timing, manual actions, interlocks and alarm acknowledgement to the PLC in tested increments. Return controller state, counters, track IDs, recipe handshakes and alarm status through the operator interface. Remove local decision-making from the external path as each responsibility transfers. Keep the simulated camera responsible for verdicts. Verify inventory conservation and compare seeded runs with the local controller.
5. **Portability.** Replay the same process-image fixtures against a future CODESYS adapter. Keep vendor addresses, protocol settings and engineering tools outside the scene and plant.

## First exchange to test

| Direction | Fields |
| --- | --- |
| Browser → PLC | Session generation, step sequence, simulated step duration, request ID, Start/Stop, requested speed, power, Auto, emergency latch, guard, pressure, drive ready/running and actual speed |
| PLC → browser | Echoed generation and step, request acknowledgement, PLC health, drive enable, speed reference, operating state and fault indication |

Use scaled integer speed with an explicit unit such as micrometres per second. Document range, byte order and invalid values in the register map. Latch one-shot requests until acknowledged. Add encoder rollover, nullable photoeye latches, inspection IDs and result validity before permitting product flow.

## Fault and regression checks

- Separate the wall-time link watchdog from simulation time. On expiry, invalidate outputs, inhibit new feeds, freeze the simulated plant, indicate lost control and require resynchronisation plus explicit restart. Set the timeout from measured latency. No automatic switch to another controller.
- Test pause, hidden tabs, single step, reload, stale sessions, bridge loss, PLC restart, two tabs competing for one PLC and MQTT outages. Time-based PLC logic must not advance during a simulation pause.
- Run accelerated Node tests for inventory, tracking, timing and protocol fixtures. Repeat the browser review and baseline within the project limits. Verify that both existing modes work without the PLC profile and that the standalone bundle loads no PLC transport.

This plan applies only to the simulated cell. Real machinery and safety functions require separate engineering and validation.
