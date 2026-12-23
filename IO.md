# Logical I/O and operator contract

The [OpenPLC register map](infrastructure/openplc/README.md#register-map) binds this logical image to simulated Modbus TCP I/O. An external scan returns a typed `ControllerReport` with outputs, status and one-shot tracking events. The session and sequence identify the request, including consecutive identical commands.

Directions in `src/sim/io.ts` use controller perspective. The controller samples inputs and requests each 10 ms scan, writes outputs and then receives the next input image after mechanics and sensing. There are no physical addresses or safety functions. The optional [edge monitor](infrastructure/edge/README.md) publishes selected readings after each completed scan or at lower sampling rates. MQTT has no write path into this image.

| Direction | Equipment | Signal | Type and units | Meaning |
| --- | --- | --- | --- | --- |
| In | PE-01 | PE01_Detected | Boolean | Infeed beam occupied, with a one-scan latch for a complete swept crossing |
| In | PE-02 | PE02_Detected | Boolean | Outfeed beam occupied, same latch |
| In | VFD-01 | Drive_Ready | Boolean | Drive available |
| In | VFD-01 | Drive_Running | Boolean | Output above zero including the stop ramp |
| In | VFD-01 | Drive_ActualSpeed | Number, 0–0.539045 m/s | Simulated belt velocity |
| Out | VFD-01 | Drive_Enable | Boolean | Enable latch |
| Out | VFD-01 | Drive_SpeedReference | Number, 0–0.539045 m/s | Belt command, zero when disabled |
| Out | CP-01 | StackLight_Green | Boolean | Running at target |
| Out | CP-01 | StackLight_Amber | Boolean | Starting, changing speed or stopping |
| Out | CP-01 | StackLight_Red | Boolean | Latched sequencing fault |

## Operator channel

`OperatorPort.send` submits start, stop, setFrequency, resetProduction or acknowledge by event ID. Stop wins conflicting start requests in one scan. Setpoints must be finite and in range. Acceptance happens on the next scan. A stopped drive retains the accepted setpoint while receiving zero command. An enabled drive at zero Hz ramps to rest and resumes on a positive setpoint. Stop removes enable to prevent that restart.

`OperatorPort.read` returns copies of the process image, status, production, history and drive fields. No carton coordinates or simulation inventory cross this boundary.

| Equipment | Field | Type and range | Source |
| --- | --- | --- | --- |
| VFD-01 | requestedHz / acceptedHz | Number, 0–50 Hz | Operator request and controller acceptance |
| VFD-01 | referenceHz / actualHz | Number, 0–50 Hz | Enabled command and ramped frequency |
| M-01 | motorRPM | Number, 0–1450 rpm | Frequency-proportional motor speed |
| VFD-01 | enabled, ready, running, fault | Boolean | Drive feedback. QF-02 trip inhibits the drive and removes readiness |

Production retains raw PE-01 and PE-02 rises. Displayed throughput uses accepted tracking completions per elapsed minute since counter reset, including stops and faults. The rolling figure uses up to 60 seconds. Both wait five seconds. Rejection percentage uses accepted plus confirmed rejects. Counter resets preserve timers, active records and independent evaluation.

The alarm history holds up to 32 drive and sequence fault events with simulation timestamps for onset, acknowledgement and return to normal. Acknowledgement never clears the underlying condition or requests a restart. The normal demo creates no alarm events.

ENC01_Count is an unsigned 32-bit counter. ENC01_Delta is the signed change over a scan, ENC01_Direction is its sign, ENC01_Speed is measured forward speed in m/s and ENC01_Valid indicates usable feedback. PE01_Latch, PE02_Latch and PE03_Latch hold the integer count at the detected transition for one scan. PE-01 also latches the trailing edge. Zeroing requires a stopped conveyor and an empty tracking queue.

PE03_Detected uses the same swept detection and latch as PE01_Detected. Inspection_Trigger and Inspection_TriggerId identify a one-scan acquisition pulse and controller-issued request number at CAM-01. Inspection_Busy indicates outstanding requests. Inspection_ResultAvailable publishes one completion per scan with Inspection_ResultId (request number), Inspection_CorrelationId (controller tracking ID), Inspection_ResultTime (simulation seconds), Inspection_Defect (reported finding), Inspection_Status and exactly one of Inspection_Passed, Inspection_Failed or Inspection_Error. No read, Timeout and Error set the error flag. With no completion the status is Pending while busy and null otherwise. The controller receives no appearance or position data.

## Rejection signals

| Direction | Boolean signal | Meaning |
| --- | --- | --- |
| In | CY01_Retracted / CY01_Extended | Physical slide within the configured end tolerance |
| In | PS01_PressureAvailable / GS01_GuardClosed | Illustrative air and guard inputs only |
| In | PE04_RejectConfirmed | Physical pack crossing the chute beam, rising edge confirms the current track |
| In | PE05_BinFull / Bin_ServiceActive | Logical capacity reached / bin removal in progress |
| Out | SV01_Extend | Monostable 5/2 valve, energise to extend and de-energise to return. Loss of pressure freezes motion. |

SR-01 monitors ES01_Latched and SR-02 monitors GS01_GuardClosed. Both drop with control power loss. In the twin, open contacts inhibit the applied drive, feed and valve commands while preserving the requested controller outputs for diagnostics. The existing process image and OpenPLC register map are unchanged. See [simulated relay feedback](ENGINEERING.md#simulated-safety-relays).

These simulation interlocks have no validated safety function. Operator requests `acknowledgeFault` and `resetFault` are distinct from Start. A missed decision deadline, missing result or tracking error stops the drive and inhibits restart until a complete simulation reset.

## CP-01

The [engineering signal table](src/engineering/wiring.ts) pairs the existing schedule with register addresses, wire numbers and equipment references. Derived HMI signals have no register assignment. The controller continues to see the same image. Simulated control power loss, low pressure, open guard, drive trip, invalid encoder and unavailable camera affect its existing inputs. Load, current, temperature and image confidence remain diagnostic estimates.

QS01_Power, ES01_Latched, SA01_Auto and momentary SB01_Start, SB02_Stop and SB03_Reset are inputs. Feed_Enable, Feed_Once and CAM01_Inspect are controller outputs. A manual test acquisition has correlation ID zero and cannot complete a production track. The typed signal schedule in `src/sim/schedule.ts` supplies the read-only HMI table.
