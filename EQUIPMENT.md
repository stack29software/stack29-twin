# Equipment register

This is a visual concept. Dimensions and clearances are design assumptions for review. Drive sizing, real component interfaces, guarding, electrical design and structural loads remain unverified.

The world origin is on the floor beneath midspan. Y is up and travel is along +X. The operator side is +Z. All values in the code are metres. The default belt is 4,000 mm nose to nose and 600 mm wide. Its working surface is 900 mm above the floor. A 4 mm belt around 71 mm radius drums places the roller axes at Y = 825 mm, X = ±1,925 mm. The underside of the return is 750 mm above the floor.

| Group | Local origin | Design intent |
| --- | --- | --- |
| CV-01 | World origin | Slotted 45 mm stock, slider bed, bearing housings, three return idlers, three leg stations, six adjustable pads and cable trunking |
| M-01 | Drive-end bearing output face on the +Z shaft axis | Parallel-shaft geared drive, offset motor input, frame torque restraint, terminal box and conduit to trunking |
| PE-01, PE-02 | Near rail on the roller centreline at each sensing station | Retroreflective photoeyes with opposite reflectors, low guides, cable clips and glands. Axes are 138 mm above the belt. The first carton intersects PE-01. PE-02 has a clear path. |
| CP-01 | Floor centre of plinth | 720 × 1,580 × 395 mm cabinet with a left-hinged front, interactive HMI-01, side vent and a controller-driven three-colour beacon. The outward door sweep faces free floor. |
| PK-01 onwards | Centre of each carton | Three carton designs with sequential IDs, seated directly on the carrying surface |

Each group has a stable Three.js name and local `userData.mounts`. For a future GLB replacement keep its enclosing transform and register its shaft or plinth to local zero. Check the drive input, output and gland or the cabinet base, hinge and beacon references before swapping geometry. The cabinet yaw is in radians.

The labels and Stack29 stack mark are illustrative. No manufacturer CAD, approved brand artwork or wiring schedule was supplied. Cables terminate at the visible trunking. Hidden connections and cabinet internals are omitted.


## Operating assumptions

- VFD-01 controls M-01. The normal range is 0 to 50 Hz. At the 50 Hz rating the motor runs at 1,450 rpm, the 20 to 1 gearbox delivers 72.5 rpm and the 142 mm drive drum moves the belt at 0.539045 m/s. Both end drums retain the approved diameter. Lower idlers are 44 mm.
- The working preset retains 0.360 m/s, equivalent to 33.392 Hz. The drive ramps over the full configured frequency range in 2 s up and 1.5 s down. Partial changes take proportionally less time. Motor rpm equals actual Hz times rated rpm divided by rated Hz. Belt m/s equals gearbox rpm times π times drive diameter in metres divided by 60. These are illustrative no-slip calculations below rated frequency. Electrical behaviour and loads are outside this model.
- Each photoeye points across Z at 1.038 m above floor with a 4 mm sensing radius. PE-01 sits at X = −0.90475 m and PE-02 at +1.232 m. The two paths share their coordinates with the rendered mounts.
- Carton lengths are 450, 520 and 395 mm. The feeder waits at least 2.75 s and requires 180 mm edge clearance. Maximum inventory is five. Automatic feeding pauses at zero speed and never queues missed feeds. With open ends, cartons are introduced and removed when their centres meet the transfer axes at ±1.925 m. These transitions are visible. No adjoining machinery or artificial fades conceal them.
- HMI-01 occupies the original 339 × 191 mm opening in CP-01. Machine coordinates and the cabinet plinth, door, drive and sensor mount references remain unchanged.
