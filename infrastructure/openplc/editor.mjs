import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { workshop } from "./templates.ts";
const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");

// OpenPLC Editor stores graphical POUs as IEC headers followed by a rung graph.
// This contact and coil implement the same assignment as DrivePilot in blocks.st.
function pilotRung() {
  const id = "rung_DrivePilot";
  const nodes = [
    ["left-rail-" + id, "powerRail", 0, 3, "left", ""],
    ["CONTACT_AtSpeed", "contact", 80, 24, "default", "AtSpeed"],
    ["COIL_Lamp", "coil", 210, 28, "default", "Lamp"],
    ["right-rail-" + id, "powerRail", 294, 3, "right", ""],
  ].map(([key, type, x, width, variant, name], i) => {
    const rail = type === "powerRail",
      height = rail ? 40 : 24;
    function handle(input) {
      const dx = rail ? 3 : input ? 0 : width;
      return {
        id: rail ? variant + "-rail" : input ? "input" : "output",
        position: input ? "left" : "right",
        type: input ? "target" : "source",
        isConnectable: false,
        relPosition: { x: dx, y: height / 2 },
        glbPosition: { x: x + dx, y: 50 },
        style: { [input ? "left" : "right"]: -3, top: height / 2 },
      };
    }
    const inputHandles = i === 0 ? [] : [handle(true)],
      outputHandles = i === 3 ? [] : [handle(false)];
    return {
      id: key,
      type,
      position: { x, y: 50 - height / 2 },
      width,
      height,
      measured: { width, height },
      draggable: !rail,
      selectable: !rail,
      selected: false,
      data: {
        handles: [...inputHandles, ...outputHandles],
        variant,
        inputHandles,
        outputHandles,
        inputConnector: inputHandles[0],
        outputConnector: outputHandles[0],
        numericId: String(81001 + i),
        variable: rail
          ? { name }
          : {
              name,
              type: { definition: "base-type", value: "BOOL" },
              location: "",
              documentation: "",
            },
        executionOrder: 0,
        draggable: !rail,
        selectable: !rail,
        deletable: !rail,
      },
    };
  });
  const edges = nodes.slice(1).map((node, i) => ({
    id: "e_DrivePilot_" + i,
    source: nodes[i].id,
    target: node.id,
    sourceHandle: nodes[i].data.outputConnector.id,
    targetHandle: node.data.inputConnector.id,
  }));
  return JSON.stringify(
    {
      name: "DrivePilot",
      rungs: [
        {
          id,
          comment: "VFD-01 at speed energises the green pilot",
          defaultBounds: [300, 100],
          reactFlowViewport: [323, 120],
          selectedNodes: [],
          nodes,
          edges,
        },
      ],
    },
    null,
    2,
  );
}

export function editorProject(source, practice = false) {
  const program = practice ? "Workshop" : "Cell";
  const name = practice ? "NewCell" : "IC01";
  const files = {};
  const json = (path, data) =>
    (files[path] = JSON.stringify(data, null, 2) + "\n");
  json("project.json", {
    meta: { name, type: "plc-project" },
    data: {
      dataTypes: [],
      pous: [],
      libraries: [],
      configuration: {
        resource: {
          tasks: [
            {
              name: "Cyclic",
              triggering: "Cyclic",
              interval: "T#5ms",
              priority: 0,
            },
          ],
          instances: [{ name: "Instance", program, task: "Cyclic" }],
          globalVariables: [],
        },
      },
      debugVariables: {
        global: [],
        pous: {
          [program]: practice
            ? ["RunMotor", "SpeedPercent", "Permitted", "Green"]
            : [
                "running",
                "speedRef",
                "fault",
                "phase",
                "issue",
                "serialNo",
                "encoderSpeed",
                "Q8",
              ],
        },
      },
    },
  });
  json("devices/configuration.json", {
    deviceBoard: "OpenPLC Runtime v4",
    communicationPort: "",
    runtimeIpAddress: "127.0.0.1",
    selectedPlatformOptions: {},
  });
  json("devices/pin-mapping.json", {});
  const { config, name: device } = JSON.parse(read("modbus.json"))[0];
  const ioGroups = config.io_points.map(
    ({ fc, iec_location, len, cycle_time_ms, offset }) => {
      const id = fc === 4 ? "Inputs" : "Outputs";
      return {
        id,
        name: id,
        functionCode: String(fc),
        cycleTime: cycle_time_ms,
        offset: String(Number(offset)),
        length: len,
        errorHandling: "set-to-zero",
        ioPoints: Array.from({ length: len }, (_, i) => ({
          id: id + i,
          name: id + i,
          type:
            fc === 4
              ? "Analog Input (Input Register)"
              : "Analog Output (Multiple Registers)",
          iecLocation: iec_location.slice(0, -1) + i,
        })),
      };
    },
  );
  json("devices/remote/" + device + ".json", {
    name: device,
    protocol: "modbus-tcp",
    modbusTcpConfig: {
      transport: "tcp",
      host: config.host,
      port: config.port,
      reconnect: true,
      timeout: config.timeout_ms,
      slaveId: config.slave_id,
      ioGroups,
    },
  });
  const text = practice
    ? workshop(read("practice.st"), "(* Write your scan logic here. *)")
    : source;
  for (const match of text.matchAll(
    /^(PROGRAM|FUNCTION_BLOCK) (\w+)[\s\S]*?^END_\1\b/gm,
  )) {
    const [, kind, pou] = match;
    const ladder = pou === "DrivePilot";
    const path =
      "pous/" +
      (kind === "PROGRAM" ? "programs/" : "function-blocks/") +
      pou +
      (ladder ? ".ld" : ".st");
    files[path] =
      (ladder ? match[0].replace("Lamp := AtSpeed;", pilotRung()) : match[0]) +
      "\n";
  }
  return { name, files };
}
export function saveProject(project, folder) {
  for (const [path, value] of Object.entries(project.files)) {
    const dest = join(folder, path);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, value);
  }
}
