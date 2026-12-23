# Phase 3 · Local edge monitoring

The browser simulates IC-01. The standalone and edge viewers share a scene, HMI, mechanics, default TypeScript PLC-01 sequence and simulated CAM-01 provider. Adding `controller=openplc` selects the [optional external control path](../openplc/README.md). The shift challenge still runs in its own worker. MQTT only carries observations from the interactive line. There are no incoming MQTT commands, physical I/O or safety-rated functions.

## Run the demo

Install Node 24 and pnpm 11.25.0. For edge mode also start Docker Desktop with Linux containers or Docker Engine with Compose v2 supporting `up --wait`. From the repository root run

```sh
pnpm install --frozen-lockfile
pnpm dev:edge
```

If Vite is already running, just run `pnpm edge:up`. To run the frontend alone use `pnpm dev --host 127.0.0.1 --port 5173 --strictPort`. Vite serves both tabs and hot updates. Reloading creates a new independent runtime.

| URL | Use |
| --- | --- |
| [Default](http://127.0.0.1:5173/) or [explicit simulation](http://127.0.0.1:5173/?mode=simulation) | Standalone with no edge requests or sockets |
| [Edge](http://127.0.0.1:5173/?mode=edge) | Same viewer with MQTT status |
| [Edge with diagnostics](http://127.0.0.1:5173/?mode=edge&debug=1) | Generate defects, exercise faults and pause the simulation |
| [Node-RED](http://127.0.0.1:1880/) | Local editor and Debug sidebar |

Existing `quality`, `stats`, `stress` and `debug` flags still work. Unrecognised modes default to standalone. Use **separate visible windows** to watch production and the editor together. The existing viewer suspends its simulation clock in a hidden tab. Browser throttling can also delay wall timers.

```sh
pnpm edge:status
pnpm edge:logs
pnpm edge:down
```

Stop following logs or stop Vite with Ctrl+C. The two Docker services stay up until `pnpm edge:down`. The command preserves the named volumes. For direct Compose use, run `pnpm edge:init` once at the root, then `docker compose up -d --wait` inside `infrastructure/edge`.

## Architecture

```mermaid
flowchart LR
  V[Vite or static viewer] --> S[Standalone tab]
  V --> E[Local edge tab]
  subgraph T[Shared application code, separate state per tab]
    S --> A[Runtime and local simulation A]
    E --> B[Runtime and local simulation B]
    B -->|Completed scans and playback| M[Lazy MQTT.js publisher]
  end
  subgraph D[Local Docker Compose]
    Q[Mosquitto] -->|Native MQTT 1883| N[Node-RED monitoring]
  end
  M -->|MQTT 5 over WebSockets 9001| Q
  N --> U[Local editor 1880]
```

The existing Vite server supplies a local credential in development and preview. The static deployment only needs the existing build output. [Simulation](../../src/sim/engine.ts) keeps the 10 ms scan and exposes an optional observer. [Telemetry](../../src/edge/telemetry.ts) watches the typed image, controller tracking, drive feedback, history and simulated distance. The observer has no command path. [Connection](../../src/edge/connection.ts) defers socket writes to microtasks, caps pending messages and owns the timers. No R3F frame or mesh publishes data.

The [OpenPLC adapter](../openplc/README.md) handles synchronisation, stale frames and ownership outside MQTT. See the [logical signal contract](../../IO.md). A future image-only `InspectionProvider` can use request IDs, tracking references, acquisition time and deadlines. Physical appearance, seeded true defects, quality comparisons and inventory are excluded from this feed. Keep future evaluation truth in a separately authorised namespace. The financial score belongs to the isolated shift evaluation and its existing JSON export.

## Local configuration and persistence

- `edge:init` creates a private `infrastructure/edge/.env` from [.env.example](.env.example) with three independent random values. It leaves existing files alone. Keep that file private and backed up, especially `CREDENTIAL_SECRET` for Node-RED. Never commit generated credentials or paste resolved Compose output into tickets.
- `MQTT_PORT=1883`, `WS_PORT=9001` and `EDITOR_PORT=1880` control host ports. Edit the ignored file and run `pnpm edge:up` again. Node-RED connects to `mosquitto:1883` on the project network. The editor is intentionally unauthenticated on loopback for a trusted single-user development host. MQTT uses local plaintext transports. Do not forward, share or expose these ports.
- The browser uses `ws://127.0.0.1:9001/mqtt` by default. Optional `WS_URL` in the same file accepts a loopback ws/wss address without embedded credentials, query or fragment. The Vite-only `POST /__edge` checks loopback peer, Host, origin and same-origin fetch metadata. It returns only the browser credential and broker URL with no caching. Any local user with access to that viewer can inspect its password. Public static builds do not include this endpoint or credentials.
- The `twin` WebSocket login uses `PUBLISH_PASSWORD` and can only write under its MQTT client ID in the three documented namespaces. Native `monitor` uses `MONITOR_PASSWORD` with read access to IC-01 and broker version. The checked-in Node-RED credential template references the environment variable. Retain the MQTT configuration node ID when exporting. Health checks test authenticated native subscription, WebSocket port availability and the editor flows API. Check Node-RED's MQTT nodes for actual broker status.
- `broker-data` holds Mosquitto persistence. `editor-data` holds `/data` including `stack29.json`, credentials and installed nodes. The stock image includes a sample `flows.json`, so the demo uses a distinct active filename. The seed copies only when `stack29.json` is absent. Existing editor changes always take precedence over repository updates. Avoid `down -v`.
- After editing, select **Deploy**. Use **Menu → Export → all flows → formatted** or run the following from the root to copy the active file to a review location. Compare it with [flows.json](node-red/flows.json), check for embedded credentials, remove private changes, then update the seed intentionally. Never export `stack29_cred.json`. To apply a newer seed to an existing editor, export a backup first, then import and reconcile changes in the editor before deploying.

```sh
docker compose -f infrastructure/edge/compose.yaml cp node-red:/data/stack29.json flows-review.local
git diff --no-index infrastructure/edge/node-red/flows.json flows-review.local
```

## MQTT v1 reference

Subscribe with the native monitor account to `stack29/factory01/line01/IC-01/+/#`. Replace `+` with the full instance ID to isolate a tab. The suffixes below follow `stack29/{siteId}/{lineId}/{machineId}/{instanceId}/`. No command namespace is permitted. [TypeScript contracts](../../src/edge/contracts.ts) define the exact fields.

| Suffix | Contents | Default publication |
| --- | --- | --- |
| `system/status` | Online flag and connected, closed or will reason | Change, retained |
| `system/heartbeat` | Wall seconds since connection | 5 s |
| `telemetry/machine/state` | Cell state, Auto/Manual, running feedback, fault, playback, multiplier, power, emergency stop, feed | Change, retained |
| `telemetry/machine/config` | Active recipe, variant, spacing, feed interval, accepted Hz, ramps, simulated vision settings and nominal latency | Changes sampled at drive rate, retained |
| `telemetry/machine/faults` | Active alarm list | Change, retained |
| `telemetry/conveyor/state` | CV-01 running, speed and target in m/s, integrated travel in metres | 5 Hz |
| `telemetry/conveyor/encoder` | ENC-01 unsigned 32-bit count, measured m/s, direction and validity | 10 Hz |
| `telemetry/motor/state` | M-01 and VFD-01 enable, ready, running, fault, reference/actual Hz, motor rpm | 5 Hz |
| `telemetry/sensors/state` | PE-01 infeed, PE-02 outfeed, PE-03 trigger, PE-04 confirmation, PE-05 full, PS-01 pressure available and GS-01 guard closed | Change and heartbeat |
| `telemetry/rejector/state` | CY-01 sequence, target, extend, end switches and bin service | Change and heartbeat |
| `telemetry/production/metrics` | HMI counters, throughput, reject %, time use, starts, cycles and mean sequence duration | 1 Hz |
| `events/simulation/playback` | Playback state, rate and reset action | Change |
| `events/sensors/transition` | Equipment ID and new active level | Both edges |
| `events/vision/trigger` | CAM-01 request and product reference | Acquisition |
| `events/vision/inspection` | Reported verdict, detected defect, provider, processing, queue and response ms | Completion |
| `events/production/product` | Tracking reference and outcome, including Accepted and Rejected | Track archived |
| `events/alarms/change` | Raised or cleared, equipment, alarm ID, source, description, signals, timing and current target if known | Each change |
| `events/rejector/cycle` | CY-01 completed count and duration in simulated ms | Home following full extension |

`TR-1001` identifies a controller track. `TR-0` is a manual test. A confirmed reject uses PE-04. A failed rejection can appear as a timeout or missing confirmation alarm. SV-01 has one extend command, with return requested by removing it. Stroke duration starts at that command and ends at home after full extension, including dwell. The HMI mean rejection sequence also includes stopping. No invented severity, confidence or separate retract signal is supplied.

Processed equals accepted plus confirmed rejected, excluding untracked startup stock. Reject percent is null until a decision. Throughput counts accepted packs per minute since HMI counter reset, including stops. Rolling throughput covers up to 60 s. Both are null during the first five seconds. Resetting HMI counters updates the next metrics sample and preserves cycle history. Full simulation resets increment `run` and restart simulated time. Correlate by instance, run and track/request ID.

### Example messages

These examples use a short instance name and fixed UTC clock for readability. The first is `telemetry/conveyor/state`.

```json
{
  "schemaVersion": 1, "source": "simulation",
  "siteId": "factory01", "lineId": "line01", "machineId": "IC-01",
  "instanceId": "demo", "run": 1, "equipmentId": "CV-01", "sequence": 14,
  "timestamp": "2026-12-23T12:00:00.000Z", "simulationTimeMs": 0,
  "data": { "running": true, "speedMps": 0.36, "targetMps": 0.36, "distanceM": 0 }
}
```

The corresponding `events/vision/inspection` format carries a deduplication key.

```json
{
  "schemaVersion": 1, "source": "simulation",
  "siteId": "factory01", "lineId": "line01", "machineId": "IC-01",
  "instanceId": "demo", "run": 1, "equipmentId": "CAM-01", "sequence": 33,
  "timestamp": "2026-12-23T12:00:02.480Z", "simulationTimeMs": 2480,
  "eventId": "demo-33",
  "data": {
    "provider": "simulated", "requestId": 1, "productId": "TR-1001",
    "result": "Pass", "defect": null, "processingMs": 120, "responseMs": 120, "queueMs": 0
  }
}
```

### Delivery and timing

- UTC timestamps are browser wall time. Simulation time can freeze, accelerate or reset. Alarm fields `raised`, `acknowledged` and `returned` use simulated seconds. The Last Will is prepared at connection time. Use receipt time for that offline transition because its sequence and clocks describe preparation.
- Retained snapshots and events use QoS 1. Deduplicate events by `eventId`. Events are never retained. Other samples use QoS 0. Retained online and machine state expire after 120 seconds and refresh each minute. Offline status expires after 60 seconds. Treat an old heartbeat as stale even if retained status says online.
- The publisher takes a fresh snapshot on connection and reset. Disconnected events can be missed. No durable history or replay is provided. A clean connection retries after 1, 2, 4, 8 and then 15 seconds. A backlog of 64 queued or in-flight publishes or over 64 KiB buffered at the socket triggers recovery.
- To override target wall rates, set `VITE_EDGE_ENCODER_HZ`, `VITE_EDGE_DRIVE_HZ`, `VITE_EDGE_METRICS_HZ` or `VITE_EDGE_HEARTBEAT_HZ` in the **repository root** `.env.local` and restart Vite or rebuild. Accepted values are 0.1–20 Hz. Other values use defaults. Never put passwords in `VITE_*` settings. The 25 ms sampler skips missed periods. Browser load can lower actual rates.

## Demonstration for an automation engineer

1. Open the standalone and edge viewers in visible windows. Close the challenge brief. Expand **Edge · MQTT** and match the instance prefix to **01 · Connectivity** in Node-RED. Read the last UTC heartbeat, Auto/Manual and playback state. Each status displays the latest sender. Debug includes the full instance.
2. On **02 · Equipment**, watch the encoder and motor. Use the camera dropdown → **Open HMI → Drive** to change the frequency and observe the ramp. Enable one Debug output briefly for the complete envelope.
3. Compare **03 · Production** with HMI Production. Use the [diagnostic edge viewer](http://127.0.0.1:5173/?mode=edge&debug=1) and select **3 consecutive** in Rejection. Follow the CAM-01 verdict, tracked outcome and PE-04 confirmation. **05 · Pneumatics** displays latest stroke, mean of the last 20 observed strokes and controller count. The in-memory window covers at most 32 instances, ignores repeated cycle numbers and starts afresh on the first stroke of each run. Restarting Node-RED clears the sample window. Run totals come from the machine.
4. In **Simulated faults**, uncheck **Guard closed**. In **04 · Alarms**, inspect the raised GS-01 message. Restore the guard, acknowledge, wait for standstill and home, then reset the fault and start separately. Check the cleared message. Pause the simulation and compare frozen simulation time with continuing heartbeat UTC.
5. Stop the broker from a second terminal. Watch the edge badge retry while production continues. Start it again and verify the same instance sends a fresh snapshot. Repeat with Node-RED to show that the badge reports only broker connectivity.

```sh
docker compose -f infrastructure/edge/compose.yaml stop mosquitto
docker compose -f infrastructure/edge/compose.yaml start mosquitto
docker compose -f infrastructure/edge/compose.yaml stop node-red
docker compose -f infrastructure/edge/compose.yaml start node-red
```

## Verification and troubleshooting

- Run `pnpm test` and `pnpm build`. With the stack, Vite on 5173 and local Chrome running, use `pnpm edge:test`. Set `TWIN_URL` to a local preview ending in a slash to test the production build. `pnpm edge:test --outages` additionally stops and starts both services, interrupting all local clients. Tests expect the supplied flows and active stroke Debug node.
- If startup fails, check Docker, port conflicts and `pnpm edge:logs`. Change host port values in the ignored edge file. A missing or partial file needs all three generated values. Preserve the original encryption secret if editor data exists.
- If the badge retries, confirm local HTTP Vite dev or preview on 127.0.0.1, the WebSocket port and `pnpm edge:status`. Select **Reconnect MQTT** to retry immediately. A standalone static host has no edge configuration endpoint.
- If the editor has no readings, verify MQTT node status, the selected instance and tab visibility. Enable Debug on the relevant output. An existing editor volume keeps its deployed flows across restarts. Review and import the seed manually if necessary.
