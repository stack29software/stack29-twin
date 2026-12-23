# Stack29 digital twin · Local endpoints

**[Open the vPLC with live monitoring](http://127.0.0.1:5173/?controller=openplc&mode=edge&debug=1)** · [Open the cabinet](http://127.0.0.1:5173/?controller=openplc&mode=edge&engineering=electrical) · [Open Node-RED](http://127.0.0.1:1880/)

In the engineering drawer, select **Links** to open the simulated PLC, virtual PLC, comparison or empty-belt viewer. Switching controller views starts a new run in the current tab. The virtual PLC and Node-RED shortcuts appear when the local services respond. The editor opens in a separate tab. The vPLC runs headless and uses the digital twin as its frontend.

## Launch

Use Node 24, pnpm 11 and Docker with Linux containers. Run `pnpm install --frozen-lockfile` once from the repository root.

| Command | What it starts |
| --- | --- |
| `pnpm dev:plc` | Everything, including the viewer on port 5173. Leave this terminal open. |
| `pnpm launch` | Both Docker Compose projects in the background. Use this if the viewer is already running. |
| `pnpm dev:viewer` | Only the viewer on port 5173. |
| `pnpm plc:studio` | Generates a private eight-hour code for [PLC Studio](http://127.0.0.1:5173/?controller=openplc&engineering=plcstudio) after the local stack starts. |
| `pnpm plc:editor` | Prepares an editable IC01 project and launches the desktop editor if installed. Append `new` for a blank project. See [programming](infrastructure/openplc/STUDIO.md). |

The first Docker launch builds the PLC program, downloads images and generates local credentials. Both Compose projects wait for health checks.

## vPLC · OpenPLC

Use **one vPLC tab at a time**. Close the current one before switching links. For full control, wait for **Virtual PLC · Online** and press **Start**. The controller runs headless. Use the viewer to operate it.

| Open in a browser | Purpose |
| --- | --- |
| [Full control with MQTT](http://127.0.0.1:5173/?controller=openplc&mode=edge&debug=1) | OpenPLC controls the cell with diagnostics and Node-RED monitoring. |
| [Full control without MQTT](http://127.0.0.1:5173/?controller=openplc&debug=1) | Run the cell with the vPLC alone. |
| [Electrical cabinet](http://127.0.0.1:5173/?controller=openplc&mode=edge&engineering=electrical) | Inspect the open cabinet, drive and power circuits. |
| [Safety relays](http://127.0.0.1:5173/?controller=openplc&engineering=safetyrelays) | Inspect the E-stop and guard relays with OpenPLC. |
| [PLC I/O](http://127.0.0.1:5173/?controller=openplc&mode=edge&engineering=plcio) | Trace inputs, outputs and register values. |
| [Empty belt](http://127.0.0.1:5173/?controller=openplc&empty=1&debug=1) | Commission the drive with product feed inhibited. |
| [Shadow comparison](http://127.0.0.1:5173/?controller=openplc&shadow=1&debug=1) | The browser controls the cell and compares its outputs with OpenPLC. |
| [Bridge health](http://127.0.0.1:9082/health) | HTTP 200 with an empty body means the bridge is receiving PLC writes. HTTP 503 means the link is unavailable. |

## Standalone and monitoring

| Open in a browser | Purpose |
| --- | --- |
| [Standalone twin](http://127.0.0.1:5173/) | Browser controller, HMI and shift challenge. No Docker required. |
| [Standalone safety relays](http://127.0.0.1:5173/?engineering=safetyrelays) | Test the E-stop and guard with the browser controller. |
| [Standalone cabinet](http://127.0.0.1:5173/?engineering=electrical) | Inspect the electrical panel without OpenPLC. |
| [Diagnostics](http://127.0.0.1:5173/?debug=1) | Test faults, inspect signals and evaluate shifts locally. |
| [MQTT monitoring](http://127.0.0.1:5173/?mode=edge) | Browser controller with MQTT telemetry. |
| [Node-RED editor](http://127.0.0.1:1880/) | Open the Debug sidebar. Keep the monitored viewer visible in another window so its simulation continues. |

## Service connections

| Service | Default address | Client |
| --- | --- | --- |
| vPLC I/O bridge | `ws://127.0.0.1:9082/io` | Authenticated viewer WebSocket |
| OpenPLC engineering | `https://127.0.0.1:8443` | Authenticated API for the desktop editor. The [version endpoint](https://127.0.0.1:8443/api/version) uses a local self-signed certificate. |
| PLC Studio | `POST /__studio` | Development server only. Local code required for checks, downloads and editor launch. |
| Modbus TCP | `bridge:1502` | OpenPLC on the private Docker network, unit 1 |
| Mosquitto MQTT | `mqtt://127.0.0.1:1883` | Local monitor clients. Node-RED uses `mosquitto:1883` inside Docker. |
| MQTT over WebSocket | `ws://127.0.0.1:9001/mqtt` | Viewer telemetry publisher |
| Viewer connection setup | `POST /__plc`, `POST /__edge`, `POST /__monitor` | Local Vite viewer only. The first two return private connection details. |

For custom ports check `PLC_PORT` in `infrastructure/openplc/.env` and `EDITOR_PORT`, `MQTT_PORT`, `WS_PORT` or `WS_URL` in `infrastructure/edge/.env`. Keep both files private.

## Status and shutdown

- Check the four containers with `pnpm plc:status` and `pnpm edge:status`.
- If OpenPLC stays unhealthy, close any vPLC tab, run `docker compose -f infrastructure/openplc/compose.yaml --profile plc restart openplc`, then check bridge health before reopening the viewer. Restarting resets the simulated PLC session.
- Stop the viewer with Ctrl+C. Stop Docker with `pnpm plc:down` and `pnpm edge:down`. These preserve the monitoring volumes.

See the [OpenPLC commissioning guide and register map](infrastructure/openplc/README.md) and [MQTT topics and Node-RED setup](infrastructure/edge/README.md).
