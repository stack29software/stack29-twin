# Programming the IC-01 virtual PLC

This is a local training cell with simulated I/O. Use trusted programs on a development machine. Never connect this example to physical machinery.

## First run

1. Install Node 24, pnpm 11 and Docker with Linux containers. From the repository root run `pnpm install --frozen-lockfile` and `pnpm dev:plc`. If Vite is already running, use `pnpm launch` to start the containers only.
2. In a second terminal run `pnpm plc:studio`. Copy the private code. It expires after eight hours. Running the command again replaces it.
3. Open [PLC Studio](http://127.0.0.1:5173/?controller=openplc&engineering=plcstudio). Use one vPLC tab at a time. Wait for **Virtual PLC · Online**. You can also select **PLC Studio** from the engineering drawer heading or **PLC I/O**.
4. Try **Start** with the original IC-01 program. Observe the stack light, drive ramp and cartons. Press **Stop** and wait for standstill. If motion playback is paused, press **Resume**.
5. Choose **Learn**, enter the local code and edit the example. **Check ST** validates Structured Text without changing the running program. **Download to PLC** asks for confirmation, checks the code again, releases the current rack session, downloads a native build over HTTPS, starts OpenPLC and reconnects with an empty conveyor. The online check requires a valid Stop reply. Each download clears the current simulation, including counters and inventory.

The public site and static preview allow reading and editing examples. Only the loopback development server offers live programming. The standalone controller and comparison mode cannot download from the drawer.

## Four experiments

| Lesson | What to try | Evidence in the twin |
| --- | --- | --- |
| Light the tower | Change `Green := FALSE;` to `Green := TRUE;`. Assignment uses `:=`. Equality tests use `=`. | Green lights with no motor command. |
| Latch a start command | Write TRUE into `RunMotor` when `StartPressed AND Permitted`. Keep Stop last so it wins if both instructions arrive. | Press Start, let the belt accelerate, then press Stop. The lamp and drive switch off and the belt coasts to rest. |
| Set the belt speed | Change `SpeedPercent` to 50. The wrapper scales the HMI demand in integer units. | With a 360 mm/s demand the reference becomes 180 mm/s. Actual speed approaches the reference. |
| Time a flashing lamp | Increment `ScanCount`, wrap it with `MOD 100` and turn on Amber for counts 0–49. | Two on/off cycles while stopped. Each half-cycle lasts 0.5 simulated seconds. |

Each exercise checks observed values after its own download. **Show solution** fills in the example and **Reset exercise** returns to its starting point. Neither changes the PLC until you download. The browser stores the draft, exercise edits and completions locally for this origin. Export important work before clearing browser storage or switching devices.

## Build a new controller

In **Program**, choose **New program**. The editor selects the empty logic section in a working I/O adapter. Try this program first.

```iecst
IF StartPressed AND Permitted THEN
  RunMotor := TRUE;
END_IF;
IF StopPressed OR NOT Permitted THEN
  RunMotor := FALSE;
END_IF;
SpeedPercent := 35;
Green := MotorRunning;
Amber := Permitted AND NOT MotorRunning;
Red := NOT Permitted;
```

Check and download. Press Start, compare actual and requested speeds, then stop. Try changing the speed and the relationship between the lamp and the actual motor feedback. Add private variables at the declaration marker. Initialise persistent state on `NewSession`. Use `EntryDetected` for PE-01. Setting `Feed` true enables cartons, which will need your own tracking and inspection logic. The blank template supplies basic drive and lamp control. The full IC-01 sample implements product tracking, inspection and rejection.

You may replace the whole source, including function blocks and configuration, or import a complete UTF-8 `.st` file up to 96,000 bytes. Preserve the [register contract](README.md#register-map). Read each new image once, handle the initial Stop probe without motion, and echo schema, session, sequence, command, encoder and fixture words. The PLC task runs every 5 ms. Each distinct frame advances 10 ms of plant time, irrespective of elapsed wall time. The virtual rack polls over Modbus at 2 ms. Avoid wall timers for plant sequencing.

**Load IC-01** puts the reference source in the draft. **Restore IC-01** downloads the original program without replacing the draft. The program editor is a local working copy. Changes made externally in the desktop editor are not read back into that draft.

## OpenPLC Editor and Ladder

Install the [desktop editor](https://github.com/Autonomy-Logic/openplc-editor/releases) with Runtime v4 and STruCpp support. Use **OpenPLC Editor** in the drawer after entering the local code, or use these commands.

| Command | Editable project |
| --- | --- |
| `pnpm plc:editor` | `infrastructure/openplc/workspace/IC01` with the full conveyor |
| `pnpm plc:editor new` | `infrastructure/openplc/workspace/NewCell` with the I/O handshake and empty logic |
| `pnpm plc:editor new MyLine` | Another independent working folder |

The launcher looks in common Windows installation directories. Set `OPENPLC_EDITOR` to the full executable path if needed. Open the printed folder in the application. Existing folders are preserved. Generated templates in `generated/editor` are rebuilt by `pnpm plc:build`. Save your work in the workspace and keep your own backups. Only source templates belong in version control.

1. Select **OpenPLC Runtime v4**, address `127.0.0.1`. Its local HTTPS API uses port 8443. Sign in as `stack29` with the password in `infrastructure/openplc/.env.engineer`. The container uses a self-signed certificate. Verify its identity against the local `.env.cert` before trusting it.
2. Open the IC01 remote device. It targets the internal Docker name `bridge`, TCP port 1502, unit 1. Keep both groups of 32 registers and the 5 ms task.
3. Open **Cell**. Follow the inputs through CellChecks, TrackWindow, CameraMatch, RejectPoint and BeltDrive. **DrivePilot** uses one normally open AtSpeed contact and one Lamp coil. The browser and Docker build use the equivalent ST assignment in [blocks.st](blocks.st).
4. Stop the belt, wait for standstill, save the project, compile, download and start the PLC from the editor. Use **Reset & reconnect** after the exchange stops. Keep the same tab active during the run.
5. Enable the editor debugger and watch `running`, `speedRef`, `phase`, `fault` and `Q8`. Press Start. The green lamp follows the DrivePilot rung when the drive reaches speed. Use **PLC I/O** in the twin to trace the corresponding signals. Download the same desktop build before debugging so the symbols match.

## Recovery and boundaries

- A syntax error leaves the current program running. Native compilation, a timeout or an invalid handshake may leave the PLC stopped. Check the status before retrying. Close competing tabs. Choose **Restore IC-01** and confirm to start over.
- If the controller stops responding, close its viewer and run `pnpm plc:restore`. This recreates the local runtime with the reference image and refreshes the pinned certificate. Downloaded programs and runtime account changes inside the container are lost. Browser drafts and desktop project folders are preserved.
- The current program remains in the container on normal restart. Recreating it, including after `pnpm plc:down`, returns to the preloaded program. Keep copies of any custom source.
- The service provisions the local administrator before listening. Keep the ignored `.env*` files private. The browser receives no OpenPLC password. Studio uses a separate expiring code, same-origin loopback POSTs, bounded compiler processes and a pinned TLS connection. **Lock** clears the code from this panel. Rotate the code from the CLI to revoke it globally.
- Downloads run native code in the local simulator. Never give untrusted users the code or administrator password, expose development ports publicly or import unreviewed programs. The runtime watchdog stays active. A VM scheduling delay can stop a PLC task. Consult `docker compose -f infrastructure/openplc/compose.yaml logs --tail 100 openplc` for the first error.
- Run `pnpm test` for offline checks. With the factory program installed and the rack idle, use `pnpm plc:test` for controller parity. **Only on a disposable test rack**, `pnpm plc:studio:test --replace-program` runs the four exercises, a custom lamp program and a factory restore. It requires the local development server, Chrome and a current Studio code. A failed test can leave a training program loaded.
