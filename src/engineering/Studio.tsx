import { useEffect, useRef, useState } from "react";
import type { Runtime } from "../runtime";
import { expand, workshop } from "../../infrastructure/openplc/templates";
import blocks from "../../infrastructure/openplc/blocks.st?raw";
import cell from "../../infrastructure/openplc/cell.st?raw";
import practice from "../../infrastructure/openplc/practice.st?raw";
import { lessons, checkpoint } from "./lessons";
import "./studio.css";

const reference = expand(blocks + "\n" + cell);
const blank = workshop(practice, "(* Write your scan logic here. *)");
const tabs = ["Learn", "Program", "OpenPLC Editor"] as const;
type Tab = (typeof tabs)[number];
const storageKey = "ic01.studio.v1.";
function read(key: string, fallback: string) {
  try {
    return localStorage.getItem(storageKey + key) ?? fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, value: string) {
  try {
    localStorage.setItem(storageKey + key, value);
    return true;
  } catch {
    return false;
  }
}
function numberSpeed(speed: number) {
  return (speed * 1000).toFixed(0) + " mm/s";
}

export default function Studio({
  runtime: r,
  local,
}: {
  runtime: Runtime;
  local: boolean;
}) {
  const [tab, setTab] = useState<Tab>("Learn");
  const [index, select] = useState(0);
  const lesson = lessons[index];
  const learn = tab === "Learn";
  const [draft, setDraft] = useState(() => read("draft", reference));
  const [exercise, setExercise] = useState(() =>
    read("exercise0", lessons[0].start),
  );
  const [completed, mark] = useState(() =>
    lessons.map((_, i) => read("pass" + i, "") === "1"),
  );
  const [stored, setStored] = useState(true);
  const [message, report] = useState("");
  const [failed, setFailed] = useState(false);
  const [confirm, ask] = useState<"download" | "restore" | null>(null);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [unlocked, unlock] = useState(false);
  const [watch, setWatch] = useState(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  const state = r.sim.state,
    o = r.sim.appliedOutputs;
  const online = r.plc?.state === "Online";
  const available = local && import.meta.env.DEV;
  const control = r.sim.execution === "external";
  const source = learn ? workshop(practice, exercise) : draft;
  const machine = state.mechanical;
  const stopped =
    !online || (!machine.running && machine.speed === 0 && !o.Drive_Enable);
  function clear() {
    report("");
    setFailed(false);
    ask(null);
    setWatch(false);
  }
  function edit(value: string) {
    clear();
    if (learn) setExercise(value);
    else setDraft(value);
    setStored(save(learn ? "exercise" + index : "draft", value));
  }
  function change(i: number) {
    clear();
    select(i);
    setExercise(read("exercise" + i, lessons[i].start));
  }
  function replace(value: string) {
    if (
      draft !== reference &&
      draft !== blank &&
      !window.confirm(
        "Replace your saved draft? Export it first to keep a copy.",
      )
    )
      return;
    edit(value);
    requestAnimationFrame(() => {
      const el = editor.current;
      if (!el) return;
      const marker = "(* Write your scan logic here. *)";
      const position = value.indexOf(marker);
      el.focus();
      el.setSelectionRange(
        Math.max(0, position),
        position < 0 ? 0 : position + marker.length,
      );
      el.scrollTop =
        position < 0
          ? 0
          : (value.slice(0, position).split("\n").length - 5) *
            parseFloat(getComputedStyle(el).lineHeight);
    });
  }
  function exportFile() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([source], { type: "text/plain" }));
    a.download = learn ? "IC01-lesson-" + (index + 1) + ".st" : "IC01.st";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  useEffect(() => {
    if (!watch || !online || !learn) return;
    const passed = checkpoint(index);
    const timer = setInterval(() => {
      const { speed } = r.sim.state.mechanical,
        outputs = r.sim.appliedOutputs;
      if (
        passed({
          speed,
          time: r.sim.state.time,
          enabled: outputs.Drive_Enable,
          green: outputs.StackLight_Green,
          amber: outputs.StackLight_Amber,
          demand: r.sim.requests.speed,
          reference: outputs.Drive_SpeedReference,
        })
      ) {
        save("pass" + index, "1");
        mark((prev) => prev.map((v, i) => v || index === i));
        setWatch(false);
        report("Lesson complete · " + lessons[index].title);
      }
    }, 80);
    return () => clearInterval(timer);
  }, [r, index, watch, online, learn]);
  useEffect(() => {
    if (!busy) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  async function desktop(project: "new" | "starter") {
    clear();
    setBusy(true);
    try {
      const response = await fetch("/__studio", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + code.trim(),
          "X-PLC-Action": "editor",
        },
        body: project,
        signal: AbortSignal.timeout(15000),
      });
      if (response.status === 403) unlock(false);
      const text = await response.text();
      if (!response.ok) throw Error(text);
      unlock(true);
      report(text);
    } catch (error) {
      setFailed(true);
      report(error instanceof Error ? error.message : "Could not open project");
    } finally {
      setBusy(false);
    }
  }
  async function run(intent: "check" | "download" | "restore") {
    const deploy = intent !== "check";
    const program = intent === "restore" ? reference : source;
    clear();
    setBusy(true);
    report("Checking Structured Text…");
    async function submit(action: string) {
      const res = await fetch("/__studio", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + code.trim(),
          "X-PLC-Action": action,
          "Content-Type": "text/plain",
        },
        body: program,
        signal: AbortSignal.timeout(80000),
      });
      if (res.status === 403) unlock(false);
      const result = await res.text();
      if (!res.ok) {
        const lineOffset =
          program === source && learn
            ? expand(practice).split("(*LOGIC*)")[0].split("\n").length - 1
            : 0;
        throw Error(
          result.replace(
            /Line (\d+)/g,
            (_, n) => "Line " + Math.max(1, Number(n) - lineOffset),
          ),
        );
      }
      unlock(true);
    }
    try {
      await submit("check");
      if (!deploy) {
        report("Structured Text passed. No changes to the PLC.");
        return;
      }
      if (
        r.plc?.state === "Online" &&
        (r.sim.state.mechanical.running || r.sim.appliedOutputs.Drive_Enable)
      )
        throw Error("Stop the belt before downloading.");
      report("Downloading and compiling on OpenPLC…");
      r.beginProgramming?.();
      try {
        await submit("download");
      } catch (error) {
        if (r.plc?.state === "Programming") r.disconnectPlc?.();
        throw error;
      }
      report("Starting a fresh run…");
      r.reset();
      for (let n = 0; n < 70; n++) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        if (r.plc?.state === "Online") {
          report(
            intent === "restore"
              ? "Original IC-01 restored and online."
              : learn
                ? "Online · " + lesson.goal
                : "Program online · Test your changes in the twin.",
          );
          setWatch(intent === "download" && learn);
          return;
        }
      }
      throw Error(
        "No valid stop reply. Check the I/O mapping or restore IC-01.",
      );
    } catch (error) {
      report(
        error instanceof Error ? error.message : "Check your local connection.",
      );
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="studio">
      <div className="studioTabs">
        {tabs.map((name) => (
          <button
            key={name}
            disabled={busy}
            aria-pressed={tab === name}
            onClick={() => {
              clear();
              setTab(name);
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="studioSignals">
        <div>
          Demand<b>{numberSpeed(r.sim.requests.speed)}</b>
        </div>
        <div>
          Reference<b>{numberSpeed(o.Drive_SpeedReference)}</b>
        </div>
        <div>
          Actual<b>{numberSpeed(machine.speed)}</b>
        </div>
        <div>
          Tower
          <b className="studioLamps">
            {(["Green", "Amber", "Red"] as const).map((lamp, i) => {
              const on = o[("StackLight_" + lamp) as keyof typeof o];
              return (
                <i
                  key={lamp}
                  style={{
                    background: on
                      ? ["#008363", "#c67a00", "#cd4545"][i]
                      : undefined,
                  }}
                  title={lamp + (on ? " on" : " off")}
                  aria-label={lamp + (on ? " on" : " off")}
                  role="img"
                />
              );
            })}
          </b>
        </div>
      </div>
      {tab === "OpenPLC Editor" ? (
        <div className="studioHelp">
          <h3>Desktop engineering</h3>
          <p>
            Use the desktop editor for Ladder, function blocks and online
            debugging. The twin stays open as the simulated plant.
          </p>
          <a
            href="https://github.com/Autonomy-Logic/openplc-editor/releases"
            target="_blank"
            rel="noreferrer"
          >
            Get OpenPLC Editor ↗
          </a>
          <ol>
            <li>
              Run <code>pnpm plc:up</code> in the project root. Then launch the
              editor with a working copy.
            </li>
            <li>
              <code>pnpm plc:editor</code> opens the starter. For a blank
              controller use <code>pnpm plc:editor new</code>. Open the printed
              folder in the editor.
            </li>
            <li>
              Select <b>OpenPLC Runtime v4</b> at <b>127.0.0.1</b>. Sign in as{" "}
              <b>stack29</b> using the password in{" "}
              <code>infrastructure/openplc/.env.engineer</code>.
            </li>
            <li>
              Open <b>DrivePilot</b> in IC01. Its normally open AtSpeed contact
              energises the Lamp coil. Watch the rung online as the belt
              accelerates.
            </li>
            <li>
              Stop the belt, save your work, download and start the PLC. Reset
              the twin to begin a new run. One connected tab at a time.
            </li>
          </ol>
          <p>
            Keep the IC01 remote device, task and register handshake when
            replacing the program. Use only with this simulated rack.
          </p>
        </div>
      ) : (
        <>
          {learn ? (
            <>
              <div className="lessonHeading">
                <h3>Guided practice</h3>
                <span>
                  {completed.filter(Boolean).length} / {lessons.length} complete
                </span>
              </div>
              <select
                disabled={busy}
                aria-label="PLC lesson"
                value={index}
                onChange={(e) => change(Number(e.target.value))}
              >
                {lessons.map((item, i) => (
                  <option key={i} value={i}>
                    {completed[i] ? "✓ " : ""}0{i + 1} · {item.title}
                  </option>
                ))}
              </select>
              <p>{lesson.brief}</p>
              <p className="studioGoal">{lesson.goal}</p>
            </>
          ) : (
            <>
              <div className="keys">
                <button disabled={busy} onClick={() => replace(blank)}>
                  New program
                </button>
                <button disabled={busy} onClick={() => replace(reference)}>
                  Load IC-01
                </button>
                <button
                  disabled={busy}
                  onClick={() =>
                    document.getElementById("studio-import")?.click()
                  }
                >
                  Import .st
                </button>
                <input
                  id="studio-import"
                  hidden
                  type="file"
                  accept=".st,text/plain"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    if (file.size > 96000) {
                      setFailed(true);
                      report("Maximum size is 96,000 bytes.");
                      return;
                    }
                    replace(await file.text());
                  }}
                />
              </div>
              <p>
                {draft === reference
                  ? "IC-01 · Full conveyor source"
                  : draft === blank
                    ? "New controller · Find “Write your scan logic here”"
                    : "Local draft · Check before downloading"}
                . The editor shows your draft, which can differ from the live
                PLC.
              </p>
            </>
          )}
          <div className="studioCode">
            <div>
              <span>ST　{learn ? "Scan logic" : "Full program"}</span>
              <button onClick={exportFile}>Export .st ↓</button>
            </div>
            <textarea
              aria-label="Structured Text"
              ref={editor}
              value={learn ? exercise : draft}
              disabled={busy}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              wrap="off"
              rows={
                learn
                  ? Math.min(10, Math.max(3, exercise.split("\n").length))
                  : 17
              }
              onChange={(e) => edit(e.target.value)}
            />
          </div>
          {!stored && (
            <p role="alert">
              Browser storage unavailable. Export your draft before leaving.
            </p>
          )}
          {learn ? (
            <div className="keys">
              <button disabled={busy} onClick={() => edit(lesson.start)}>
                Reset exercise
              </button>
              <button disabled={busy} onClick={() => edit(lesson.answer)}>
                Show solution
              </button>
              {completed[index] && index < lessons.length - 1 && (
                <button disabled={busy} onClick={() => change(index + 1)}>
                  Next lesson →
                </button>
              )}
            </div>
          ) : (
            <details>
              <summary>Program mapping and timing</summary>
              <p>
                One fresh frame = 10 ms. The cyclic task polls every 5 ms.
                Preserve the stop probe, session and sequence echoes. I8
                contains the interlocks, I9 the sensors. Q8 commands the drive
                (bit 0), feed (1), valve (4) and green, amber and red lamps
                (5–7).
              </p>
              <p>
                New program includes the rack adapter. Edit its logic, declare
                variables, or replace all code. Keep output speed within demand.
                See infrastructure/openplc/README.md for the full map.
              </p>
            </details>
          )}
        </>
      )}
      {local && !control ? (
        <p>
          <a href="?controller=openplc&engineering=plcstudio">
            Switch to the virtual PLC →
          </a>{" "}
          Starts a fresh simulation.
        </p>
      ) : null}
      {!available ? (
        <p>
          For live programming open the local development server with{" "}
          <code>pnpm dev:plc</code>.
        </p>
      ) : (
        control && (
          <>
            {!unlocked && (
              <div className="studioUnlock">
                <label>
                  Run <code>pnpm plc:studio</code> to enable downloads.
                  <input
                    type="password"
                    autoComplete="off"
                    placeholder="Local studio code"
                    aria-label="Local studio code"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    disabled={busy}
                  />
                </label>
              </div>
            )}
            {confirm ? (
              <div className="studioConfirm">
                <p>
                  {confirm === "restore"
                    ? "Restore the original IC-01 conveyor?"
                    : "Replace the current PLC program?"}{" "}
                  This restarts the simulation and clears inventory and
                  counters. Save any desktop edits first.
                </p>
                <div className="keys">
                  <button onClick={() => ask(null)}>Cancel</button>
                  <button
                    className="primary"
                    disabled={!stopped}
                    onClick={() => void run(confirm)}
                  >
                    Confirm download
                  </button>
                </div>
              </div>
            ) : (
              <>
                {tab === "OpenPLC Editor" ? (
                  <div className="keys">
                    <button
                      disabled={!code || busy}
                      className="primary"
                      onClick={() => void desktop("starter")}
                    >
                      Open PLC Editor
                    </button>
                    <button
                      disabled={!code || busy}
                      onClick={() => void desktop("new")}
                    >
                      New project
                    </button>
                  </div>
                ) : (
                  <div className="keys">
                    <button
                      disabled={!code || busy}
                      onClick={() => void run("check")}
                    >
                      Check ST
                    </button>
                    <button
                      disabled={!code || busy || !stopped}
                      className="primary"
                      onClick={() => ask("download")}
                    >
                      Download to PLC
                    </button>
                  </div>
                )}
                {!stopped && (
                  <p>
                    Stop the belt and wait for standstill before downloading.
                  </p>
                )}
              </>
            )}
            {message && (
              <p className="studioFeedback" role={failed ? "alert" : "status"}>
                {message}
              </p>
            )}
            {!online && !busy && (
              <p>
                {r.plc?.detail} Check <code>pnpm plc:up</code> or restore the
                original program.
              </p>
            )}
            <div className="keys">
              <button disabled={busy || !code} onClick={() => ask("restore")}>
                Restore IC-01
              </button>
              {!online && (
                <button disabled={busy} onClick={() => r.reset()}>
                  Reset &amp; reconnect
                </button>
              )}
              {unlocked && (
                <button
                  disabled={busy}
                  onClick={() => {
                    setCode("");
                    unlock(false);
                  }}
                >
                  Lock
                </button>
              )}
            </div>
          </>
        )
      )}
    </div>
  );
}
