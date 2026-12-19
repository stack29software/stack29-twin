import type { ControllerStatus } from "./sim/operator";
import { machine as d } from "./config";

const steel = "#435b70",
  green = "#147858",
  pale = "#e0e9ee",
  blue = "#226e98",
  amber = "#c46b20",
  red = "#b03432";
function eye(on: boolean) {
  return on ? green : steel;
}
function stroke(s: ControllerStatus) {
  const i = s.inputs;
  return i.CY01_Extended ? 1 : i.CY01_Retracted ? 0 : s.extensionEstimate;
}

export function CellPlan({
  s,
  go,
}: {
  s: ControllerStatus;
  go: (page: "Drive" | "Vision" | "Reject") => void;
}) {
  const i = s.inputs,
    x = (value: number) => 50 + (600 * (value - d.tailX)) / (d.end - d.tailX);
  const cam = x(d.vision.x),
    pusher = x(d.reject),
    latest = s.vision.history[0];
  const plate = 65 + stroke(s) * 75;
  const select = (page: "Drive" | "Vision" | "Reject") => ({
    role: "button",
    tabIndex: 0,
    "aria-label": "Open " + page,
    onClick: () => go(page),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        go(page);
      }
    },
  });
  return (
    <div className="schematic plan">
      <svg
        viewBox="0 0 728 224"
        aria-label="IC-01 plan, encoder-estimated pack locations"
      >
        <rect
          x="41"
          y="72"
          width="618"
          height="54"
          rx="4"
          fill={pale}
          stroke={steel}
          strokeWidth="3"
        />
        <path
          d="M53 79v40m594-40v40M50 99H650"
          stroke="#afc0cc"
          strokeDasharray="6 6"
          fill="none"
        />
        <g transform="translate(24 99)">
          <circle r="14" fill={i.ENC01_Valid ? steel : red} />
          <circle r="8" stroke="white" fill="none" strokeWidth="2" />
          <path d="M0 -10V-3" stroke="white" strokeWidth="2" />
        </g>
        <text x="7" y="152">
          ENC-01
        </text>
        <g {...select("Vision")} transform={`translate(${cam} 0)`}>
          <rect
            x="-40"
            y="60"
            width="80"
            height="78"
            fill={i.Inspection_Busy ? "#fff0c8" : "#d4e8ef"}
            stroke={blue}
            strokeDasharray="5 3"
          />
          <path d="M-38 68h76m-76 62h76" stroke={blue} strokeWidth="5" />
          <rect
            x="-20"
            y="22"
            width="40"
            height="26"
            rx="3"
            fill={s.reject.fault?.includes("inspection") ? red : blue}
          />
          <circle cy="35" r="8" fill={steel} stroke="white" strokeWidth="2" />
          <path d="M-10 48l-10 12h40L10 48" fill={blue} />
          <text x="29" y="40">
            CAM-01
          </text>
          <text textAnchor="middle" y="159">
            {i.Inspection_Busy
              ? "Inspecting"
              : latest
                ? "#" + latest.id + " · " + latest.status
                : "Ready"}
          </text>
        </g>
        {s.tracks.map((t) => (
          <rect
            key={t.id}
            x={50 + t.position * 600 - 14}
            y="87"
            width="28"
            height="24"
            rx="2"
            stroke={t.reject ? amber : blue}
            strokeWidth="2"
            fill={t.reject ? "#ffdfbe" : "#fff"}
          >
            <title>
              TR-{t.id}
              {t.reject ? " · Reject" : ""}
            </title>
          </rect>
        ))}
        {[i.PE01_Detected, i.PE02_Detected, i.PE03_Detected].map((on, k) => (
          <g key={k} transform={`translate(${x(d.beams[k].x)} 0)`}>
            <text textAnchor="middle" y="45">
              PE-0{k + 1}
            </text>
            <rect x="-9" y="52" width="18" height="14" rx="2" fill={eye(on)} />
            <path
              d="M0 67v62"
              stroke={eye(on)}
              strokeWidth="2"
              strokeDasharray="4 3"
            />
            <path d="M-8 132h16" stroke={eye(on)} strokeWidth="4" />
          </g>
        ))}
        <g {...select("Reject")} transform={`translate(${pusher} 0)`}>
          <rect
            x="-20"
            y="4"
            width="40"
            height="41"
            rx="3"
            fill={i.PS01_PressureAvailable ? steel : red}
          />
          <text x="28" y="29">
            CY-01
          </text>
          <path
            d="M-23 127v48h46v-48"
            fill={pale}
            stroke={steel}
            strokeWidth="2"
          />
          <path d={`M0 45V${plate}`} stroke="#91a7b8" strokeWidth="9" />
          <rect
            x="-19"
            y={plate - 3}
            width="38"
            height="6"
            fill={s.outputs.SV01_Extend ? amber : steel}
          />
          <rect
            x="-38"
            y="174"
            width="76"
            height="40"
            rx="3"
            fill={i.PE05_BinFull ? red : blue}
          />
          <text y="199" textAnchor="middle" style={{ fill: "white" }}>
            {i.PE05_BinFull ? "FULL" : "Bin"}
          </text>
          <path
            d="M-24 153h48"
            stroke={eye(i.PE04_RejectConfirmed)}
            strokeWidth="3"
            strokeDasharray="4 3"
          />
          <rect
            x="23"
            y="146"
            width="13"
            height="14"
            fill={eye(i.PE04_RejectConfirmed)}
          />
          <text x="44" y="159">
            PE-04
          </text>
        </g>
        <g {...select("Drive")} transform="translate(659 78)">
          <rect
            width="57"
            height="42"
            rx="4"
            fill={s.drive.fault ? red : s.drive.running ? blue : steel}
          />
          <path d="M9 11h39M9 21h39M9 31h39" stroke={pale} strokeWidth="3" />
          <text x="28" y="68" textAnchor="middle">
            M-01
          </text>
        </g>
        <text x="310" y="158">
          CV-01
        </text>
        <path
          d="M311 174h56l-9-7m9 7-9 7"
          stroke={s.drive.running ? green : steel}
          strokeWidth="3"
          fill="none"
        />
        <rect
          x="15"
          y="188"
          width="16"
          height="13"
          stroke={blue}
          fill="white"
          strokeWidth="2"
        />
        <text x="39" y="201">
          Estimated pack
        </text>
        <rect
          x="183"
          y="188"
          width="16"
          height="13"
          stroke={amber}
          fill="#ffdfbe"
          strokeWidth="2"
        />
        <text x="207" y="201">
          Pending reject
        </text>
      </svg>
    </div>
  );
}

export function PneumaticPlan({ s }: { s: ControllerStatus }) {
  const i = s.inputs,
    out = s.outputs.SV01_Extend,
    x = 192 + stroke(s) * 145;
  return (
    <div className="schematic pneumatic">
      <svg
        viewBox="0 0 510 235"
        aria-label="CY-01 valve command and end switch feedback"
      >
        <rect
          x="211"
          y="12"
          width="104"
          height="210"
          fill={pale}
          stroke={steel}
          strokeWidth="2"
        />
        <path
          d="M263 64V31l-8 10m8-10 8 10"
          fill="none"
          stroke={steel}
          strokeWidth="3"
        />
        <text x="263" y="207" textAnchor="middle">
          CV-01
        </text>
        <rect
          x="315"
          y="77"
          width="113"
          height="74"
          fill={pale}
          stroke={steel}
          strokeWidth="2"
        />
        <rect
          x="420"
          y="57"
          width="82"
          height="113"
          rx="4"
          fill={i.PE05_BinFull ? red : blue}
        />
        <text x="461" y="120" textAnchor="middle" style={{ fill: "white" }}>
          {i.PE05_BinFull ? "Full" : "Bin"}
        </text>
        <path
          d="M373 77v74"
          stroke={eye(i.PE04_RejectConfirmed)}
          strokeDasharray="6 3"
          strokeWidth="3"
        />
        <rect
          x="364"
          y="62"
          width="18"
          height="15"
          fill={eye(i.PE04_RejectConfirmed)}
        />
        <text x="373" y="50" textAnchor="middle">
          PE-04
        </text>
        <path
          d="M45 136v52h94v-52"
          fill="none"
          stroke={steel}
          strokeWidth="3"
        />
        <rect
          x="58"
          y="171"
          width="68"
          height="34"
          fill={out ? amber : steel}
        />
        <text x="92" y="194" textAnchor="middle" style={{ fill: "white" }}>
          SV-01
        </text>
        <path d={`M131 114H${x}`} stroke="#9db3c1" strokeWidth="13" />
        <path d={`M${x} 84v60`} stroke={blue} strokeWidth="8" />
        <rect x="17" y="88" width="150" height="52" rx="3" fill={steel} />
        <text x="92" y="120" textAnchor="middle" style={{ fill: "white" }}>
          CY-01
        </text>
        {[i.CY01_Retracted, i.CY01_Extended].map((on, k) => (
          <g key={k} transform={`translate(${k ? 141 : 42} 0)`}>
            <rect x="-10" y="69" width="20" height="18" rx="2" fill={eye(on)} />
            <text y="56" textAnchor="middle">
              {k ? "End" : "Home"}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
