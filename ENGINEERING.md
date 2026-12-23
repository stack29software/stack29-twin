# Engineering the IC-01 inspection cell

**[PLC Studio](http://127.0.0.1:5173/?controller=openplc&engineering=plcstudio)** opens the programming bench. Follow the [four live exercises and desktop editor walkthrough](infrastructure/openplc/STUDIO.md) to change the controller. Compare the [desktop](review/engineering/studio.png) and [mobile](review/engineering/studio-mobile.png) layouts.

[Cabinet layout](review/engineering/cp01-flat-lids.png) · [Rear conduit](review/engineering/cp01-rear.png) · [OpenPLC cabinet capture](review/engineering/cabinet.png) · [Vision acquisition capture](review/engineering/vision.png) · [Performance results](PERFORMANCE.md)

Open the [standalone engineering viewer](http://127.0.0.1:5173/?engineering=electrical) or the [OpenPLC and MQTT viewer](http://127.0.0.1:5173/?controller=openplc&mode=edge&engineering=electrical). In the regular viewer, close the challenge and select **Open cabinet** beside the handle, click the black handle or select **Engineering views** in the camera menu. Select the heading to change engineering discipline. The status line identifies the simulated PLC, comparison mode or virtual PLC. Green means ready, amber means connecting and red means offline. **Links** opens the available controller views and the Node-RED editor. Selecting a controller starts a new run in this tab. Node-RED opens separately. The × button closes the instruments without resetting the plant. Injected conditions persist until restored or the run is reset.

## Try a simulated inspection

1. Start the local server with `pnpm dev --host 127.0.0.1 --port 5173 --strictPort`. For the integrated environment use `pnpm dev:plc` instead. See [OpenPLC setup](infrastructure/openplc/README.md) if a server is already running. Keep only one OpenPLC tab open.
2. Open **Electrical**. The local line starts in motion. The external line starts empty and stopped. Wait for OpenPLC to come online and press **Start**. Resume playback if reduced motion has paused the simulation.
3. Select **Drive keypad** and press the 3D minus or plus key. Watch the actual frequency ramp to the new setpoint. RUN and STOP go through the operator interface. Closing the cabinet returns to the front controls.
4. Choose **PLC I/O**, select PE-01 and watch the amber path turn green on detection. **Field**, **Terminals** and **Modules** show the route at different scales. The signal list also allows selecting an individual field. Select SV-01 to see the commanded direction of the valve. The digital module shows inputs 0–20 and outputs 0–7 in the order defined by [wiring.ts](src/engineering/wiring.ts). See the [register map](infrastructure/openplc/README.md#register-map) for the corresponding data words.
5. In **Vision**, choose **Missing barcode** and **Queue next defect**. Wait for automatic feed. Watch the camera acquire the pack and check the result ID, processing latency and classification. **Product tracking** shows the track's centre relative to midspan, the predicted braking threshold and the rejection target.
6. In **Pneumatic**, use **Pusher** and **Show bin** to follow the rejection. Once the cylinder is home and the belt is stopped, choose **Empty bin**. The three-second simulation moves the bin out, hides the removed cartons and returns the bin. The inventory ledger completes the removal once at the end of service.
7. In **Network**, watch the real exchange count and MQTT publish count when connected. Suspend MQTT for this tab. The controller keeps running. Resume MQTT and verify the count increases. The local viewer checks Node-RED and the vPLC bridge every four seconds while Network or Links is open.
8. Use **Mechanical** for inventory, belt speed and estimated motor loading. Click the physical encoder in the scene to trace its signal and inspect its count.

## Simulated safety relays

Open [Safety relays](http://127.0.0.1:5173/?engineering=safetyrelays) or select a yellow module on the top rail. The [close-up](review/engineering/safety-relays.png) shows the control supply, input and output lamps. SR-01 monitors ES01 and SR-02 monitors GS-01. Select **Trace ES01** or **Trace GS-01** for the diagnostic path through the terminals, relay and remote I/O.

1. With playback running, choose **Open guard**. SR-02 trips and SR-01 stays ready. Either relay dropping inhibits drive enable, feed and valve extension. The simulated drive still ramps down.
2. Choose **Close guard**. The input lamp returns but the output stays open and shows **Reset required**. Try **Press E-stop** and **Release E-stop** to observe both trips together.
3. With the inputs restored and the belt stopped, select **Acknowledge**, **Reset fault**, then **Start**. Reset alone leaves the line stopped. An unresolved tracking or cylinder fault may still prevent reset.

This training model uses one logical input per device and simulated output contacts. The relay lamps reflect the 10 ms scan and current switch positions. There is no independent hardware feedback, channel discrepancy detection or safety rating.

## Fault exercises

Use **Fault finding** with the simulated machine. The control logic receives the same typed inputs in local and OpenPLC operation. A running drive can coast to a stop after a fault. For a recoverable interlock, restore the input, wait for standstill, acknowledge, reset the fault and issue a separate Start. Pause freezes simulation time, including pending actions.

| Condition | What to watch |
| --- | --- |
| QF-01 | Control power drops. Restore the breaker, then energise QS01 before acknowledgement. |
| QF-02 | Drive fault and readiness loss. Restoring the drive leaves it stopped. |
| QF-03 or camera link | A subsequent acquisition has no image. Check the inspection history for a no-read. |
| Guard or emergency stop | The interlock opens. The guard lid and cabinet controls follow their simulated inputs. |
| Air supply | Try 3.5 bar on the regulator. PS-01 changes at 4 bar. Low pressure holds the cylinder in position. |
| Cylinder jam or PE-04 loss | Queue a defective pack to exercise extension and confirmation timeouts. |
| Encoder link | Feedback becomes invalid. Tracking may require a new run. |
| PLC session loss | Disconnecting ends only this tab's PLC session. External control freezes the plant and clears actuator outputs. Shadow mode keeps local control. Use **Reset run and reconnect** for a fresh session. |

**A run reset discards current simulated stock, counters and injected plant faults.** Resume a suspended MQTT connection separately.

## Scope of the representation

The cell, breaker circuits, protective relays, wiring and clearances are illustrative. No safety function, electrical installation or machine sizing has been validated. The original conveyor axes remain the inventory boundaries. The new rollers and outfeed pack continuation are visual representations of handoff.

The proposed backplate places the control computer, remote I/O, counter and switch together, with separate edge and vision computers and a lighting controller. The actual PLC and broker run in local containers. The standard controller and simulated inspection provider run in the browser. Network port lights and moving paths illustrate logical connectivity. The PLC round trips and publish counts come directly from the live adapters. Physical port traffic and packet contents are not measured. The terminal index and wire numbers are local demonstration assignments. Software events and register values share the underlying links.

CP-01 has a 1,000 mm wide enclosure. The top rail carries QS01 alongside the breakers. XT-01 (sensors), XT-02 (outputs), XT-03 (panel) and the screened encoder lead occupy the left bay. VFD-01 mounts on the backplate in the right bay. XP-01 takes incoming power and the motor lead runs directly to its own gland and floor route. The door loom and protective bond meet the fixed wiring at the hinge. The internal trunking has flat covers. Four field cables share one flexible steel conduit between the rear plinth and floor trunking.

The model illustrates separation and access. Routes inside ducts, the plinth and the machine tray are schematic. The device envelopes and spacing are illustrative. A physical panel needs equipment-specific clearance, cooling, cable support, screening, protective bonding, fault protection and door interlock checks.

The operator can inspect an energised virtual cabinet without operating a physical door interlock. Do not apply this behaviour to real switchgear. The pressure control uses a threshold and fixed stroke times. The auxiliary motor model uses pack count, speed and acceleration. Its thermal estimate starts at 22 °C and uses a 95 s time constant. These values are uncalibrated. The quadrature graphic illustrates phases from the current count. Capture lighting stretches the trigger indication for visibility.

CAM-01 supplies a rendered image. The existing simulated provider evaluates the appearance sample. Displayed confidence represents modelled feature visibility, adjusted for image quality and read errors. It has no influence on rejection and is not a calibrated probability of correctness. Genuine image-based inference remains separate work.

## Verification

Run `pnpm test` and `pnpm build`. With local Chrome and the viewer running, `pnpm engineering:test` exercises the 3D keypad, guard, pressure, camera, tracing, tracking and resource removal. Run `pnpm engineering:test --connected` with both stacks available and an idle PLC to repeat those checks plus MQTT suspension and reconnection. Set `TWIN_URL` to a local preview URL ending in a slash to test the production bundle. Neither command stops the broker or PLC containers.
