# Equipment register

This is a visual concept. Dimensions and clearances are design assumptions for review. Drive sizing, real component interfaces, guarding, electrical design and structural loads remain unverified.

The world origin is on the floor beneath midspan. Y is up and travel is along +X. The operator side is +Z. All values in the code are metres. The default belt is 4,000 mm nose to nose and 300 mm wide. Its working surface is 900 mm above the floor. A 4 mm belt around 71 mm radius drums places the roller axes at Y = 825 mm, X = ±1,925 mm. The underside of the return is 750 mm above the floor.

| Group | Local origin | Design intent |
| --- | --- | --- |
| CV-01 | World origin | Slotted 45 mm stock, slider bed, bearing housings, three return idlers, three transverse bases, six adjustable pads on 620 mm centres and cable trunking |
| M-01, GB-01 | Drive-end bearing output face on the +Z shaft axis | Parallel-shaft geared drive, offset motor input, frame torque restraint, terminal box and conduit to trunking |
| PE-01, PE-02, PE-03 | Near rail at X = −1.540, +1.540 and −0.9625 m | Retroreflective infeed, outfeed and camera trigger. Beams run across Z, 30 mm above the belt with a 3 mm radius. |
| ENC-01 | Return shaft, +Z end | Coupling rotates with the tail drum. Nominal +X travel, 142 mm drum, 1,024 pulses per 446.1 mm revolution. Quadrature ×4 gives 4,096 counts per revolution or 0.1089 mm per count. |
| CAM-01, LT-01 | X = −693 mm | Vertical lens, paired angled bar lights and JB-01. The optical attachment sits 325 mm above the belt. |
| CY-01, CY-01A/B | X = +693 mm | Guided slide along +Z with home and extended switches, guarded by GD-01 with illustrative GS-01 interlock |
| FR-01, PS-01, SV-01 | Service plate behind the pusher | Filter regulator, pressure switch and directional valve |
| PE-04, PE-05 | Across X on the chute and bin stand | Retroreflective reject confirmation and full detection above the rim. The bin slides out along +Z. |
| CP-01 | Floor centre of plinth | 1,000 × 1,580 × 395 mm cabinet with a left-hinged front, interactive HMI-01, side vent and a controller-driven three-colour beacon. The outward door sweep faces free floor. |
| PK-01 onwards | Each pack centre | Sequential simulation IDs. One shared SKU per run. |

Assemblies use stable Three.js names with local mount references. For a future GLB replacement keep its enclosing transform and register its shaft or plinth to local zero. Check the drive input, output and gland or the cabinet base, hinge and beacon references before swapping geometry. The cabinet yaw is in radians.

The equipment labels are illustrative. The cabinet uses the original Stack29 wordmark. No manufacturer CAD or wiring schedule was supplied. [Engineering views](ENGINEERING.md) add a serviceable cabinet, field junction, trunking, patch leads, numbered terminals and traceable signal paths. Routes through closed ducts are schematic. The transfer stations extend 410 mm beyond each end of the original 4 m conveyor. Cartons count as introduced and discharged at the original drum axes.


## Operating assumptions

- VFD-01 controls M-01. The normal range is 0 to 50 Hz. At the 50 Hz rating the motor runs at 1,450 rpm, the 20 to 1 gearbox delivers 72.5 rpm and the 142 mm drive drum moves the belt at 0.539045 m/s. The illustrative gearmotor housing and rotating details are 85% of their original linear dimensions. Both end drums retain the approved diameter. Lower idlers are 44 mm.
- The working preset retains 0.360 m/s, equivalent to 33.392 Hz. The drive ramps over the full configured frequency range in 2 s up and 1.5 s down. Partial changes take proportionally less time. Motor rpm equals actual Hz times rated rpm divided by rated Hz. Belt m/s equals gearbox rpm times π times drive diameter in metres divided by 60. These are illustrative no-slip calculations below rated frequency. Electrical behaviour and loads are outside this model.
- Orrivale wafer packs measure 180 × 110 × 45 mm. SKU-001 to SKU-004 cover Original, Orange, Mint and Raspberry. Code 39 values are fictional internal identifiers. Feed interval is 1.55 s with 180 mm minimum edge spacing and capacity for eight packs. Centres enter and leave at the open drum axes.
- A 33° vertical field at 280 mm working distance covers 249 × 166 mm at 3:2. At 0.36 m/s the nominal stopping distance is 180 mm. At maximum speed it is 404 mm, using v²/(2a) with a = 0.539045/1.5 m/s². Of the 1,386 mm from lens to pusher, 982 mm remains for acquisition, decisions and positioning at maximum speed before allowing for tolerances.
- The flared polymer guides are spaced 124 mm apart and leave 7 mm per side with a 292 mm break. The 152 × 36 mm pusher sits 5 mm above the belt. Its face travels from Z = −76 mm to +255.5 mm, a 331.5 mm stroke ending 25 mm beyond the chute lip. Illustrative settings in `src/config.ts` use 350 ms out, 300 ms back, 40 ms valve delay and 1 mm switch tolerances. Nominal stop, extension, PE-04 and home timeouts are 3, 0.85, 1 and 0.8 s. The 244 mm chute uses 2.5 mm sheet with 70 mm returned sides. It drops 400 mm over 478 mm and extends 152 mm into the bin footprint. Sliding assumes gravity of 9.81 m/s² and friction of 0.24. Simplified settling uses three rows with small seeded rotations. The logical bin defaults to 18 packs with 3 s simulated service and up to 18 visible packs.
- HMI-01 occupies the original 339 × 191 mm opening in CP-01. PLC-01 denotes the local controller by default. IPC-01 represents the OpenPLC host in external control. Guarding and pneumatics are illustrative only.

## CP01 door and supply controls

- The 22 mm devices sit on 60 mm centres. Each bezel seats on a white engraved 52 × 60 × 1.5 mm plate with a 22 mm bore.
- HL01 follows QS01 control power, HL02 normal automatic running and HL03 active faults.
- SA01 selects Manual or Auto while stopped. SB01, SB02 and SB03 request Start, Stop and fault reset. ES01 latches until deliberately released. These simulated controls have no validated safety function.

- QS01 mounts on the top DIN rail at 1,355 mm above the plinth datum. The switch body, spindle and closed-door operator share one axis to the right of the HMI. The hinge moves the door, HMI, controls and rear loom together. The engineering view loads the switchgear on demand.
