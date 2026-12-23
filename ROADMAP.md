# Development roadmap

The public demonstration will be an interactive industrial production optimisation challenge. Visitors will compare recipes, machine settings, inspection parameters and PLC strategies against a repeatable baseline. The eventual objective is to maximise simulated net production contribution within mandatory quality and reliability limits.

No physical installation is connected. [Phase 3 local monitoring](infrastructure/edge/README.md) works independently with either controller. Historical calibration and fault reconstruction are deferred.

- **1A** — Initial industrial installation and visual design.
- **1B** — Mechanical simulation, product movement, virtual I/O and sensor feedback.
- **1C** — Inspection cell conversion, mechanical equipment, branded products and visual presentation.
- **1D** — Product defects, packaging variations and simulated inspection results.
- **1E** — Encoder-based product tracking and inspection result association. Seeded headless scenarios and independent production measurements establish the comparison baseline.
- **1F** — Pneumatic rejection sequencing, cycle counts, physical rejection confirmation and operational fault handling.
- **1G** — Interactive HMI, VFD control, recipes, production statistics and equipment diagnostics. The existing local HMI and drive remain available throughout.
- **1H** — Simulated inspection performance, bounded edge processing and independent quality metrics.
- **1I** — Headless shifts, eligibility, financial evaluation and development comparisons.
- **2A** — Containerised headless machinery simulation.
- **2B** — [OpenPLC v4 and Modbus TCP](infrastructure/openplc/README.md) available locally. A CODESYS adapter remains a future option.
- **2C** — The browser gateway supports one active owner and one acknowledged exchange per simulation step. Throughput depends on latency.
- **3** — Optional local Docker, MQTT and Node-RED monitoring.
- **4** — [Electrical, control and communications twin](ENGINEERING.md). Cabinet, field wiring, live instrumentation, network visualisation, tracing, service animations, fault exercises and vision hardware.
- **Deferred** — Remote monitoring, offline buffering and historical playback.
- **5** — Genuine machine vision using rendered industrial camera images.
- **6** — Public production challenge, trusted verification and scoring using the independent shift evaluator.
