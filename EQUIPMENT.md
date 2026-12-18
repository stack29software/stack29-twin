# Equipment register

This is a visual concept. Dimensions and clearances are design assumptions for review. Drive sizing, real component interfaces, guarding, electrical design and structural loads remain unverified.

The world origin is on the floor beneath midspan. Y is up and travel is along +X. The operator side is +Z. All values in the code are metres. The default belt is 4,000 mm nose to nose and 600 mm wide. Its working surface is 900 mm above the floor. A 4 mm belt around 71 mm radius drums places the roller axes at Y = 825 mm, X = ±1,925 mm. The underside of the return is 750 mm above the floor.

| Group | Local origin | Design intent |
| --- | --- | --- |
| CV-01 | World origin | Slotted 45 mm stock, slider bed, bearing housings, three return idlers, three leg stations, six adjustable pads and cable trunking |
| M-01 | Drive-end bearing output face on the +Z shaft axis | Parallel-shaft geared drive, offset motor input, frame torque restraint, terminal box and conduit to trunking |
| PE-01, PE-02 | Near rail on the roller centreline at each sensing station | Retroreflective photoeyes with opposite reflectors, low guides, cable clips and glands. Axes are 138 mm above the belt. The first carton intersects PE-01. PE-02 has a clear path. |
| CP-01 | Floor centre of plinth | 720 × 1,580 × 395 mm cabinet with a left-hinged front, static touchscreen, side vent and three unlit lenses. The outward door sweep faces free floor. |
| PK-01 through PK-03 | Centre of each carton | Three taped kraft cartons seated directly on the carrying surface |

Each group has a stable Three.js name and local `userData.mounts`. For a future GLB replacement keep its enclosing transform and register its shaft or plinth to local zero. Check the drive input, output and gland or the cabinet base, hinge and beacon references before swapping geometry. The cabinet yaw is in radians.

The labels and Stack29 stack mark are illustrative. No manufacturer CAD, approved brand artwork or wiring schedule was supplied. Cables terminate at the visible trunking. Hidden connections and cabinet internals are omitted.
