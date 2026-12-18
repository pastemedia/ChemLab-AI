import { Assistant } from "./assistant";
import { MessagesSquare } from "lucide-react";
import { pKw } from "./equilibrium";
import { AlchemistEngine } from "./engine";
import { Explorer, Calculation } from "./explorer";
import { stockIds, records } from "./graph";
import { Network } from "lucide-react";
import {
  cue,
  silence,
  sound,
  mutedInitially,
  type Action,
  type Cue,
} from "./effects";
import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Volume2,
  VolumeX,
  FlaskConical,
  FlaskRound,
  Beaker,
  BookOpen,
  Grid2X2,
  Save,
  Undo2,
  Redo2,
  RotateCcw,
  Search,
  Plus,
  Minus,
  ChevronDown,
  ChevronRight,
  MousePointer2,
  Flame,
  Trash2,
  Thermometer,
  Droplets,
  Atom,
  History,
  PanelRightClose,
  PanelLeftClose,
  PanelRightOpen,
  PanelLeftOpen,
  Scan,
  TestTube,
  SwatchBook,
  Target,
  X,
  ArrowRight,
  CircleHelp,
  Activity,
  Pipette,
  Blend,
  Check,
  Scale,
  Move3d,
  NotebookPen,
  Printer,
  Box,
} from "lucide-react";
const Scene = React.lazy(() => import("./scene"));
// Keep the canvas independent of search and notebook edits while its callbacks
// always see the latest committed lab state.
function useLatestHandler<A extends unknown[]>(fn: (...args: A) => void) {
  const ref = useRef(fn);
  React.useLayoutEffect(() => {
    ref.current = fn;
  });
  return React.useCallback((...args: A) => ref.current(...args), []);
}
import type { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  bath,
  library,
  solid,
  tint,
  fmt,
  ph,
  add,
  transfer,
  vessel,
  nameOf,
  type Vessel,
} from "./chemistry";
import { start, persist, type Lab } from "./data";
import elements from "periodic-table/data.json";
import "@fontsource-variable/inter/index.css";
import "./style.css";

const types = ["Beaker", "Flask", "Test tube", "Cylinder"];
const challenges = [
  [
    "Neutralisation",
    "Bring an acidic sample to neutral pH at its temperature.",
    "Use equal volumes of HCl and NaOH.",
  ],
  [
    "Precipitation",
    "Make a visible solid from two solutions.",
    "Try copper sulfate and sodium hydroxide.",
  ],
  [
    "Gas evolution",
    "Release carbon dioxide.",
    "Combine bicarbonate and hydrochloric acid.",
  ],
  [
    "Displacement",
    "Deposit a new metal on a sample.",
    "Add zinc to copper sulfate solution.",
  ],
];
const norm = (s: string) => s.normalize("NFKC").toLowerCase();
function Bottle({ c }: { c: string }) {
  return (
    <span className="bottle" style={{ color: c }}>
      <i />
      <b />
    </span>
  );
}
function Table({ go }: { go: (id: string) => void }) {
  const [num, set] = useState(1);
  const a = elements[num - 1];
  return (
    <>
      <div className="scroll">
        <section className="periodic">
          {elements.map((e, i) => {
            let n = i + 1,
              row = [2, 10, 18, 36, 54, 86, 118].findIndex((k) => k >= n) + 1,
              col = n - [0, 2, 10, 18, 36, 54, 86][row - 1];
            if (row === 1 && n === 2) col = 18;
            if ((row === 2 || row === 3) && col > 2) col += 10;
            if (row >= 6 && col >= 3) {
              if (col <= 17) {
                row += 2;
                col += 0;
              } else col -= 14;
            }
            return (
              <button
                key={n}
                style={{
                  gridRow: row,
                  gridColumn: col,
                  background:
                    num === n
                      ? "#744cef"
                      : ["#e9e3ff", "#d4f3f0", "#ffead4", "#ffe1ee"][col % 4],
                  color: num === n ? "white" : "",
                }}
                onClick={() => set(n)}
              >
                <small>{n}</small>
                {e.symbol}
              </button>
            );
          })}
        </section>
      </div>
      <h3>
        {num} · {a.name} ({a.symbol})
      </h3>
      <p>
        Atomic mass {a.atomicMass} u · {a.groupBlock} ·{" "}
        {a.standardState || "State unknown"}
      </p>
      <button className="molecule" onClick={() => go("element:" + a.symbol)}>
        Explore in ChemGraph
      </button>
      <p>Electron configuration {a.electronicConfiguration || "unavailable"}</p>
    </>
  );
}
const searchable = library.map((a, i) => ({
  a,
  i,
  searchText: norm(a.slice(0, 2).join(" ")),
}));
function App() {
  const [node, setNode] = useState("stock:CuSO₄");
  function go(id: string) {
    setNode(id);
    open("ChemGraph");
  }
  const [lab, set] = useState(() => start()),
    [sel, select] = useState(0),
    [modal, open] = useState(""),
    [tab, setTab] = useState(0),
    [query, search] = useState(""),
    [cat, filter] = useState("All"),
    [idx, index] = useState(0),
    [amount, qty] = useState(25),
    [dest, to] = useState(1),
    [toast, msg] = useState(""),
    [fx, play] = useState<Cue | null>(null),
    [muted, mute] = useState(mutedInitially),
    [ready, loaded] = useState(false);
  const mobile = () => innerWidth < 970;
  const [small, resize] = useState(mobile),
    [left, L] = useState(!mobile()),
    [right, R] = useState(!mobile());
  type HistoryItem = { state: Lab; replaceNotes: boolean };
  const past = useRef<HistoryItem[]>([]),
    future = useRef<HistoryItem[]>([]),
    controls = useRef<OrbitControls | null>(null),
    labels = useRef<Record<number, HTMLButtonElement | null>>({}),
    dialog = useRef<HTMLDialogElement>(null),
    timer = useRef(0),
    etimer = useRef(0);
  const v = lab.items.find((x) => x.id === sel) || lab.items[0],
    p = React.useMemo(() => ph(v), [v]),
    sampleTint = React.useMemo(() => tint(v), [v]),
    li = library[idx],
    unit = solid(idx) ? "mmol" : "mL";
  function tell(s: string) {
    msg(s);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => msg(""), 3200);
  }
  function stopEffects() {
    clearTimeout(etimer.current);
    silence();
    play(null);
  }
  function effect(action: Action, sample?: Vessel) {
    stopEffects();
    const f = cue(action, sample);
    if (!muted) sound(f);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    play(f);
    etimer.current = window.setTimeout(() => play(null), f.duration * 1000);
  }
  useEffect(
    () => () => {
      silence();
      clearTimeout(etimer.current);
    },
    [],
  );
  function restore(d: Lab) {
    set(d);
    select(
      d.items.some((a) => a.id === d.selected) ? d.selected : d.items[0].id,
    );
    stopEffects();
  }
  useEffect(() => {
    persist("current")
      .then((d) => {
        if (d) restore(d);
      })
      .then(() => loaded(true))
      .catch(() => tell("Local storage unavailable. Autosave disabled."));
  }, []);
  useEffect(() => {
    const fn = () => {
      if (mobile() !== small) {
        resize(mobile());
        L(!mobile());
        R(!mobile());
      }
    };
    window.addEventListener("resize", fn);
    return () => window.removeEventListener("resize", fn);
  }, [small]);
  useEffect(() => {
    if (ready)
      persist("current", { ...lab, selected: sel }).catch(() =>
        tell("Could not autosave"),
      );
  }, [ready, lab, sel]);
  useEffect(() => {
    if (modal) dialog.current?.showModal();
    else dialog.current?.close();
  }, [modal]);
  function commit(d: Lab, replaceNotes = true) {
    past.current.push({ state: { ...lab, selected: sel }, replaceNotes });
    if (past.current.length > 60) past.current.shift();
    future.current = [];
    set(d);
  }
  function edit(fn: (a: Vessel, d: Lab) => string, id = v.id) {
    let d = structuredClone(lab),
      a = d.items.find((k) => k.id === id)!;
    try {
      let text = fn(a, d);
      if (text) d.log.unshift(text);
      commit(d, false);
      open("");
      if (small) {
        L(false);
        R(false);
      }
    } catch (e) {
      tell((e as Error).message);
    }
  }
  function undo(redo = false) {
    let from = redo ? future : past,
      target = redo ? past : future,
      d = from.current.pop();
    if (d) {
      msg("");
      target.current.push({
        state: { ...lab, selected: sel },
        replaceNotes: d.replaceNotes,
      });
      restore(d.replaceNotes ? d.state : { ...d.state, notes: lab.notes });
    }
  }
  function choose(id: number) {
    if (id !== sel) stopEffects();
    select(id);
  }
  function tool(s: string) {
    if (s === "Select") {
      tell("Select a vessel or drag it across the bench.");
      return;
    }
    if (["Pour", "Stir", "Heat"].includes(s) && !v.ml)
      return tell("Add a liquid first.");
    if (s === "Stir" && v.frozen) return tell("Melt the ice before stirring.");
    if (s === "Stir") {
      effect("Stir");
      edit((a) => "Stirred " + a.label + " · solutions mix automatically");
      return;
    }
    if (s === "Pour") {
      let b = lab.items.find((x) => x !== v && x.ml < x.cap);
      if (!b) return tell("Add another empty vessel first.");
      to(b.id);
      qty(Math.min(25, v.ml, b.cap - b.ml));
    }
    if (s === "Heat") qty(60);
    open(s);
  }
  function dispense(i: number, id = v.id) {
    if (!library[i]) return;
    msg("");
    choose(id);
    index(i);
    qty(
      solid(i) || library[i][2] === "Indicators"
        ? 1
        : Math.min(
            25,
            lab.items.find((a) => a.id === id)!.cap -
              lab.items.find((a) => a.id === id)!.ml,
          ),
    );
    open("Add chemical");
  }
  function move(id: number, x: number, z: number) {
    edit((a, d) => {
      if (!free(d, a, x, z)) throw Error("Leave some space between vessels.");
      a.x = x;
      a.z = z;
      return "";
    }, id);
  }
  function free(d: Lab, a: Vessel, x: number, z: number) {
    return !d.items.some(
      (b) =>
        a !== b &&
        Math.hypot(b.x - x, b.z - z) <
          (a.cap <= 100 ? 0.48 : 1.09) + (b.cap <= 100 ? 0.48 : 1.09),
    );
  }
  function equip(t: string) {
    edit((_, d) => {
      const a = vessel(t, d.next++, 0, 0);
      for (let z of [-1.48, 2.98, 0.75])
        for (let x of [0, -2.42, 2.42, -1.23, 1.23, 3.35, -3.35])
          if (free(d, a, x, z)) {
            a.x = x;
            a.z = z;
            d.items.push(a);
            choose(a.id);
            return "Placed " + a.label;
          }
      throw Error("Bench full. Remove a vessel using Clear.");
    });
  }
  function zoom(f: number) {
    let c = controls.current;
    if (c) {
      const camera = c.object as import("three").OrthographicCamera;
      camera.zoom = Math.max(0.54, Math.min(2.2, camera.zoom * f));
      camera.updateProjectionMatrix();
      c.dispatchEvent({ type: "change" });
    }
  }
  const chooseVessel = useLatestHandler(choose),
    moveVessel = useLatestHandler(move);
  const qtext = norm(query.trim());
  const visible = React.useMemo(
    () =>
      searchable.filter(
        ({ a, searchText }) =>
          (cat === "All" || a[2] === cat) && searchText.includes(qtext),
      ),
    [cat, qtext],
  );
  const entries = Object.entries(v.q);
  const inspect = (
    <>
      <div className="stats">
        <div>
          <Droplets color="#4195fb" />
          Volume
          <strong>
            {fmt(v.ml)} <small>mL</small>
          </strong>
        </div>
        <div>
          <Thermometer color="#ff795c" />
          Temp.
          <strong>
            {v.temp.toFixed(1)} <small>°C</small>
          </strong>
        </div>
      </div>
      <div className="between">
        <b>pH level</b>
        <strong>{p?.toFixed(1) ?? "—"}</strong>
      </div>
      <div className="rainbow">
        {p != null && (
          <i
            style={{ left: Math.min(100, Math.max(0, (p / 14) * 100)) + "%" }}
          />
        )}
      </div>
      <div className="between muted">
        <span>0</span>
        <span>7</span>
        <span>14</span>
      </div>
      <h4>Contents</h4>
      {v.ml > 0 && (
        <button className="line" onClick={() => go("H2O")}>
          <i style={{ background: "#aad9fd" }} />
          {v.frozen ? "Ice" : "Water"} <small>Solvent</small>
        </button>
      )}
      {entries.map(([k, n]) => (
        <button
          className="line"
          title={
            v.ml && !k.endsWith("_s") ? fmt(n / v.ml) + " mol/L" : nameOf(k)
          }
          key={k}
          disabled={!records.has(k)}
          onClick={() => go(k)}
        >
          <i style={{ background: sampleTint }} />
          {nameOf(k)} <small>{fmt(n)} mmol</small>
        </button>
      ))}
      {!entries.length && !v.ml && <p>Empty vessel</p>}
    </>
  );
  const results = (a: Vessel) => (
    <>
      {a.events.length ? (
        a.events.map((e, i) => {
          const step = a.steps?.[i];
          const [title, eq, why] = step
            ? [step.kind, step.equation, AlchemistEngine.explain(step)]
            : e.split("|");
          return (
            <article key={i}>
              <b>{title}</b>
              <h3>{eq}</h3>
              {why}
              {a.steps?.[i] && <Calculation step={a.steps[i]} go={go} />}
            </article>
          );
        })
      ) : (
        <p>{a.last}</p>
      )}
      {a.notes?.map((n) => (
        <p key={n}>{n}</p>
      ))}
      {a.warning && <p className="warn">{a.warning}</p>}
    </>
  );
  const log = (
    <>
      {lab.log.map((t, i) => (
        <div className="entry" key={i}>
          <i />
          {t}
        </div>
      ))}
    </>
  );
  function record(a: Vessel, text: string) {
    effect(modal === "Add chemical" && solid(idx) ? "Solid" : "Pour", a);
    tell(a.events.length ? a.last + " · See inspector" : text);
    return [text, ...a.events.map((e) => e.split("|")[1])].join(" · ");
  }
  return (
    <>
      <header>
        <div className="brand">
          <span>
            <FlaskConical size={24} />
          </span>
          ChemLab
        </div>
        <nav>
          {[
            [Box, "Free Lab"],
            [Target, "Challenges"],
            [Grid2X2, "Periodic Table"],
            [Network, "ChemGraph"],
            [MessagesSquare, "Lab tutor"],
          ].map(([Icon, s]: any, i) => (
            <button
              title={s}
              className={!i ? "active" : ""}
              key={s}
              onClick={() => (i ? open(s) : controls.current?.reset())}
            >
              <Icon />
              <span>{s}</span>
            </button>
          ))}
        </nav>
        <div className="actions">
          <button
            className="audioToggle"
            aria-label="Sound effects"
            aria-pressed={!muted}
            title={muted ? "Enable sound" : "Mute sound"}
            onClick={() => {
              if (!muted) silence();
              mute(!muted);
              try {
                localStorage.setItem("chemLabMuted", String(!muted));
              } catch {}
            }}
          >
            {muted ? <VolumeX /> : <Volume2 />}
          </button>
          <button title="Notebook" onClick={() => open("Notebook")}>
            <BookOpen />
            <span>Notebook</span>
          </button>
          <button
            className="primary"
            title="Save lab"
            onClick={() => open("Save lab")}
          >
            <Save />
            <span>Save lab</span>
          </button>
        </div>
      </header>
      <main>
        {left && (
          <aside className="library">
            <div className="tabs">
              {["Chemicals", "Equipment"].map((s, i) => (
                <button
                  key={s}
                  className={tab === i ? "active" : ""}
                  onClick={() => setTab(i)}
                >
                  {i ? <Beaker /> : <FlaskRound />}
                  {s}
                </button>
              ))}
              <button title="Hide library" onClick={() => L(false)}>
                {small ? <X /> : <PanelLeftClose />}
              </button>
            </div>
            {!tab ? (
              <>
                <label className="search">
                  <Search />
                  <input
                    placeholder="Search chemicals..."
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                  {query && (
                    <button onClick={() => search("")}>
                      <X />
                    </button>
                  )}
                </label>
                <div className="categories">
                  {["All", "Acids", "Bases", "Salts"].map((s) => (
                    <button
                      className={s === cat ? "chosen" : ""}
                      key={s}
                      onClick={() => filter(s)}
                    >
                      {s}
                    </button>
                  ))}
                  <label className="more">
                    <ChevronDown />
                    <select
                      aria-label="All categories"
                      value={cat}
                      onChange={(e) => filter(e.target.value)}
                    >
                      {[
                        "All",
                        "Acids",
                        "Bases",
                        "Salts",
                        "Metals",
                        "Solids",
                        "Indicators",
                        "Other",
                      ].map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="list">
                  {!["All", "Acids", "Bases", "Salts"].includes(cat) && (
                    <h4>{cat}</h4>
                  )}
                  {visible.map(({ a, i }) => (
                    <button
                      key={i}
                      draggable
                      onDragStart={(e) =>
                        e.dataTransfer.setData("chemical", String(i))
                      }
                      onClick={() => dispense(i)}
                    >
                      <Bottle c={a[4]} />
                      <span>
                        <b>{a[0]}</b>
                        <small>{a[1]}</small>
                      </span>
                      <Plus />
                    </button>
                  ))}
                  {!visible.length && (
                    <p>
                      No results.{" "}
                      <button
                        onClick={() => {
                          filter("All");
                          search("");
                        }}
                      >
                        Clear filters
                      </button>
                    </p>
                  )}
                </div>
                <div className="foot">
                  <span>
                    {visible.length} chemicals · {cat}
                  </span>
                  <button title="Lab guide" onClick={() => open("Lab guide")}>
                    <CircleHelp />
                  </button>
                </div>
              </>
            ) : (
              <div className="list">
                <h4>Glassware</h4>
                {types.map((s, i) => (
                  <button key={s} onClick={() => equip(s)}>
                    {i === 1 ? (
                      <FlaskConical />
                    ) : i > 1 ? (
                      <TestTube />
                    ) : (
                      <Beaker />
                    )}
                    <span>
                      {s}
                      <small>{vessel(s, 0, 0, 0).cap} mL</small>
                    </span>
                    <Plus />
                  </button>
                ))}
                <h4>Instruments</h4>
                {[
                  ["Dropper", Pipette],
                  ["Digital balance", Scale],
                  ["Thermometer", Thermometer],
                  ["pH meter", Activity],
                  ["Hot plate", Flame],
                ].map(([s, I]: any) => (
                  <button
                    key={s}
                    onClick={() =>
                      tool(
                        s === "Hot plate"
                          ? "Heat"
                          : s === "Dropper"
                            ? "Pour"
                            : "Measure",
                      )
                    }
                  >
                    <I />
                    {s}
                    <ChevronRight />
                  </button>
                ))}
              </div>
            )}
          </aside>
        )}
        <section
          className="bench"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            let s = e.dataTransfer.getData("chemical");
            if (/^\d+$/.test(s) && library[+s]) {
              let id = v.id,
                dist = 125;
              for (let a of lab.items) {
                let rect = labels.current[a.id]?.getBoundingClientRect();
                if (rect) {
                  let diff = Math.hypot(
                    e.clientX - rect.x - rect.width / 2,
                    e.clientY - rect.y + 80,
                  );
                  if (diff < dist) {
                    id = a.id;
                    dist = diff;
                  }
                }
              }
              dispense(+s, id);
            }
          }}
        >
          <React.Suspense fallback={<p role="status">Loading the 3D bench…</p>}>
            <Scene
              items={lab.items}
              sel={v.id}
              choose={chooseVessel}
              move={moveVessel}
              fx={fx}
              controls={controls}
              labels={labels}
              mobile={small}
            />
          </React.Suspense>
          {lab.items.map((a) => (
            <button
              key={a.id}
              ref={(el) => {
                labels.current[a.id] = el;
              }}
              data-vessel={a.id}
              className={"tag " + (v === a ? "selected" : "")}
              onClick={() => {
                choose(a.id);
                if (small) R(true);
              }}
            >
              {a.label}
            </button>
          ))}
          <div className="top">
            <div className="tools">
              {!left && (
                <button
                  title="Show library"
                  onClick={() => {
                    L(true);
                    if (small) R(false);
                  }}
                >
                  <PanelLeftOpen />
                </button>
              )}
              <button
                title="Undo"
                disabled={!past.current.length}
                onClick={() => undo()}
              >
                <Undo2 />
              </button>
              <button
                title="Redo"
                disabled={!future.current.length}
                onClick={() => undo(true)}
              >
                <Redo2 />
              </button>
              <button title="Reset lab" onClick={() => open("Reset lab")}>
                <RotateCcw />
              </button>
            </div>
            <div className="tools">
              <button title="Zoom out" onClick={() => zoom(0.85)}>
                <Minus />
              </button>
              <button title="Zoom in" onClick={() => zoom(1.18)}>
                <Plus />
              </button>
              <button
                title="Reset view"
                onClick={() => controls.current?.reset()}
              >
                <Scan />
              </button>
              {!right && (
                <button
                  title="Inspector"
                  onClick={() => {
                    R(true);
                    if (small) L(false);
                  }}
                >
                  <PanelRightOpen />
                </button>
              )}
            </div>
          </div>
          {lab.challenge && (
            <button className="challenge" onClick={() => open("Challenges")}>
              {lab.log.some((t) => t.includes("✓ " + lab.challenge))
                ? "✓ "
                : ""}
              {lab.challenge}
            </button>
          )}
          {toast && !modal && <output>{toast}</output>}
          <div className="bar">
            {[
              [MousePointer2, "Select"],
              [Pipette, "Pour"],
              [Blend, "Stir"],
              [Flame, "Heat"],
              [Scale, "Measure"],
              [Trash2, "Clear"],
            ].map(([Icon, s]: any) => (
              <button
                key={s}
                className={
                  (fx?.action === "Cool" ? "Heat" : fx?.action || "Select") ===
                  s
                    ? "chosen"
                    : ""
                }
                onClick={() => tool(s)}
              >
                <Icon />
                {s}
              </button>
            ))}
          </div>
        </section>
        {right && (
          <aside className="right">
            <section className="panel">
              <div className="heading">
                <Activity />
                Inspector
                <button title="Close inspector" onClick={() => R(false)}>
                  {small ? <X /> : <PanelRightClose />}
                </button>
              </div>
              <label className="vessel">
                {v.type === "Flask" ? <FlaskConical /> : <Beaker />}
                {v.label}
                <ChevronDown />
                <select
                  aria-label="Selected vessel"
                  value={v.id}
                  onChange={(e) => choose(+e.target.value)}
                >
                  {lab.items.map((a) => (
                    <option value={a.id} key={a.id}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </label>
              {(v.events.length > 0 ||
                v.status === "unknown" ||
                (v.status === "unchanged" &&
                  v.last !== "Ready for a reagent")) && (
                <>
                  <h4>Alchemist Engine</h4>
                  {results(v)}
                </>
              )}
              {inspect}
              <button
                className="molecule"
                onClick={() => open("Molecular view")}
              >
                <Atom />
                Molecular view
                <ChevronRight />
              </button>
              {!v.events.length &&
                v.status !== "unknown" &&
                v.status !== "unchanged" &&
                v.warning && <p className="warn">{v.warning}</p>}
            </section>
            <section className="panel history">
              <div className="heading">
                <History />
                Lab history
                <button title="Full history" onClick={() => open("Notebook")}>
                  <ChevronRight />
                </button>
              </div>
              {log}
            </section>
          </aside>
        )}
      </main>
      <dialog
        ref={dialog}
        className={
          ["Periodic Table", "ChemGraph", "Lab tutor"].includes(modal)
            ? "wide"
            : ""
        }
        onCancel={() => open("")}
        onClick={(e) => {
          if (e.target === dialog.current) open("");
        }}
      >
        <div className="inside">
          <div className="between">
            <h2>{modal}</h2>
            <button aria-label="Close" onClick={() => open("")}>
              <X />
            </button>
          </div>
          {modal === "Add chemical" && (
            <>
              <div className="dose">
                <Bottle c={li[4]} />
                <div>
                  <b>
                    {li[0]} · {li[1]}
                  </b>
                  <p>
                    {solid(idx)
                      ? "Solid"
                      : idx === 5
                        ? "Pure water"
                        : li[2] === "Indicators"
                          ? "Indicator solution"
                          : "0.10 mol/L solution"}
                  </p>
                </div>
              </div>
              <p>
                <button type="button" onClick={() => go(stockIds[idx])}>
                  <Network />
                  Explore in ChemGraph
                </button>
                Into {v.label} · {fmt(v.cap - v.ml)} mL available
              </p>
              <p className="warn">
                Simulation only. Reagents can be corrosive or toxic. Never
                recreate mixtures outside a supervised lab.
              </p>
            </>
          )}
          {modal === "Pour" && (
            <>
              <p>Transfer liquid from {v.label}. Settled solids stay behind.</p>
              <select value={dest} onChange={(e) => to(+e.target.value)}>
                {lab.items
                  .filter((a) => a !== v)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label} · {fmt(a.cap - a.ml)} mL free
                    </option>
                  ))}
              </select>
            </>
          )}
          {modal === "Heat" && (
            <p>
              Set the simulated bath temperature for {v.label}. The model
              excludes boiling and evaporation. Cool pure water below 0 °C to
              freeze it.
            </p>
          )}
          {["Pour", "Heat", "Add chemical"].includes(modal) && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                edit((a, d) => {
                  if (modal === "Add chemical")
                    return recordAfter(
                      a,
                      d,
                      () => add(a, idx, amount),
                      "Added " +
                        amount +
                        " " +
                        unit +
                        " " +
                        li[0] +
                        " to " +
                        a.label,
                    );
                  if (modal === "Heat") {
                    const old = a.temp;
                    bath(a, amount);
                    if (old !== amount)
                      effect(amount > old ? "Heat" : "Cool", a);
                    else stopEffects();
                    return "Set " + a.label + " to " + amount + " °C";
                  }
                  let b = d.items.find((x) => x.id === dest)!;
                  let t = recordAfter(
                    b,
                    d,
                    () => transfer(a, b, amount),
                    "Poured " +
                      amount +
                      " mL from " +
                      a.label +
                      " into " +
                      b.label,
                  );
                  select(b.id);
                  return t;
                });
              }}
            >
              <h4>
                {modal === "Heat"
                  ? "Temperature (°C)"
                  : modal === "Pour"
                    ? "Volume (mL)"
                    : "Amount (" + unit + ")"}
              </h4>
              <input
                type="number"
                step="any"
                required
                min={modal === "Heat" ? (entries.length ? 1 : -10) : 0.01}
                max={
                  modal === "Heat"
                    ? 95
                    : modal === "Pour"
                      ? v.ml
                      : solid(idx)
                        ? 100
                        : v.cap - v.ml
                }
                value={amount || (modal === "Heat" ? 0 : "")}
                onChange={(e) => qty(+e.target.value)}
              />
              <div className="quick">
                {(modal === "Heat"
                  ? [entries.length ? 10 : -5, 22, 50, 90]
                  : modal === "Pour"
                    ? [0.05, 1, 10, v.ml]
                    : solid(idx)
                      ? [1, 2, 5, 10]
                      : [1, 10, 25, 50]
                ).map((n, i) => (
                  <button type="button" key={i} onClick={() => qty(n)}>
                    {modal === "Pour" && i === 3 ? "All" : n}
                  </button>
                ))}
              </div>
              <button className="primary">
                {modal === "Pour"
                  ? "Pour into " + lab.items.find((a) => a.id === dest)?.label
                  : modal === "Heat"
                    ? "Set temperature"
                    : "Add to " + v.label}
                <ArrowRight />
              </button>
            </form>
          )}
          {modal === "Measure" && (
            <>
              <h3>{v.label}</h3>
              {inspect}
              <p>
                Approximate solution mass {fmt(v.ml)} g at 1 g/mL, excluding
                solids.
              </p>
              <p>
                pH uses an ideal charge balance with temperature-dependent water
                ionisation. Acid and metal constants are approximate. Solid
                equilibria are calculated separately.
              </p>
              {results(v)}
              <button
                className="primary"
                onClick={() =>
                  edit(
                    (a) =>
                      a.label +
                      " · " +
                      fmt(a.ml) +
                      " mL · " +
                      a.temp.toFixed(1) +
                      " °C · pH " +
                      (p?.toFixed(1) ?? "—"),
                  )
                }
              >
                Record in notebook
              </button>
            </>
          )}
          {modal === "Clear" && (
            <>
              <p>Clear the contents of {v.label}?</p>
              <button
                className="primary"
                onClick={() =>
                  edit((a) => {
                    Object.assign(a, vessel(a.type, a.id, a.x, a.z));
                    stopEffects();
                    return "Emptied " + a.label;
                  })
                }
              >
                Empty vessel
              </button>
              {lab.items.length > 1 && (
                <button
                  onClick={() =>
                    edit((a, d) => {
                      d.items = d.items.filter((b) => b !== a);
                      choose(d.items[0].id);
                      return "Removed " + a.label;
                    })
                  }
                >
                  Remove vessel
                </button>
              )}
            </>
          )}
          {modal === "Reset lab" && (
            <>
              <p>
                Replace the current bench and notebook. You can undo this
                action.
              </p>
              {["Empty glassware", "Restore sample solutions"].map((s, i) => (
                <button
                  key={s}
                  className={i ? "" : "primary"}
                  onClick={() => {
                    let d = start(!i);
                    commit(d);
                    stopEffects();
                    choose(0);
                    open("");
                    controls.current?.reset();
                  }}
                >
                  {s}
                </button>
              ))}
            </>
          )}
          {modal === "Save lab" && (
            <>
              <p>
                Work autosaves in this browser. Keep one separate snapshot here,
                including your notes. Saving again replaces that snapshot.
              </p>
              <button
                className="primary"
                onClick={() =>
                  persist("snapshot", { ...lab, selected: sel })
                    .then(() => {
                      open("");
                      tell("Lab saved");
                    })
                    .catch(() => tell("Could not save"))
                }
              >
                <Save />
                Save snapshot
              </button>
              <button
                onClick={() =>
                  persist("snapshot")
                    .then((d) => {
                      if (d) {
                        commit(d);
                        restore(d);
                        open("");
                      } else tell("No snapshot saved yet");
                    })
                    .catch(() => tell("Unable to load"))
                }
              >
                Open saved snapshot
              </button>
            </>
          )}
          {modal === "Periodic Table" && <Table go={go} />}
          {modal === "ChemGraph" && (
            <Explorer initial={node} dose={(i) => dispense(i)} />
          )}
          {modal === "Lab tutor" && <Assistant v={v} go={go} />}
          {modal === "Notebook" && (
            <>
              <textarea
                placeholder="Write your observations..."
                value={lab.notes}
                onChange={(e) => set({ ...lab, notes: e.target.value })}
              />
              <div className="print">{lab.notes}</div>
              <button className="primary" onClick={() => window.print()}>
                <Printer />
                Print report
              </button>
              {lab.items.map((a) => (
                <article key={a.id}>
                  <b>
                    {a.label} · {fmt(a.ml)} mL · {a.temp.toFixed(1)} °C · pH{" "}
                    {ph(a)?.toFixed(1) ?? "—"}
                  </b>
                  <p>
                    {Object.entries(a.q)
                      .map(([k, n]) => nameOf(k) + " " + fmt(n) + " mmol")
                      .join(", ")}
                  </p>
                  {results(a)}
                </article>
              ))}
              <h3>Lab history</h3>
              {log}
            </>
          )}
          {modal === "Challenges" && (
            <>
              <p>Pick an optional goal. Your current bench stays in place.</p>
              {challenges.map(([s, t, h]) => (
                <article key={s}>
                  <b>{s}</b>
                  <p>{t}</p>
                  <details>
                    <summary>Hint</summary>
                    {h}
                  </details>
                  <button
                    className="primary"
                    onClick={() => {
                      set({ ...lab, challenge: s === lab.challenge ? "" : s });
                      open("");
                    }}
                  >
                    {lab.challenge === s ? "End challenge" : "Try challenge"}
                  </button>
                </article>
              ))}
            </>
          )}
          {modal === "Molecular view" && (
            <>
              <p>{v.label} · Schematic particle view</p>
              <div className="particles">
                {entries.flatMap(([k, n], j) =>
                  Array.from(
                    {
                      length: Math.max(
                        1,
                        Math.round(
                          (n * 20) / entries.reduce((a, b) => a + b[1], 0),
                        ),
                      ),
                    },
                    (_, i) => (
                      <b
                        key={k + i}
                        style={{
                          background: [
                            "#cec2ff",
                            "#abe6ff",
                            "#ffd3ac",
                            "#95f1d4",
                          ][j % 4],
                          animationDelay: -i * 0.28 + "s",
                          order: (i * 7 + j * 3) % 13,
                        }}
                      >
                        {nameOf(k)}
                      </b>
                    ),
                  ),
                )}
                {!entries.length && (v.ml ? "H₂O" : "Empty")}
              </div>
              <p>
                Approximate proportions. Water is hidden when solutes are
                present. Trace species are enlarged.
              </p>
              {results(v)}
            </>
          )}
          {modal === "Lab guide" && (
            <>
              <p>
                Select glassware, then choose a chemical. Drag glassware to move
                it, or drag the bench to rotate. Use Pour to transfer a sample
                and Measure to log a reading.
              </p>
              <p>
                Try pouring Flask B into Beaker A to form a blue precipitate.
                Reset for empty glassware.
              </p>
              <p>
                Alchemist Engine uses net ionic equations. See Show calculation
                for masses, then click a product to open ChemGraph. Solutions
                mix instantly. Salt hydrolysis, complex formation, slow
                reactions, gas pressure and many redox reactions are omitted or
                approximated. Bottle colours are category cues. No visible
                change does not establish safety.
              </p>
            </>
          )}
          {toast && <p role="status">{toast}</p>}
        </div>
      </dialog>
    </>
  );
  function recordAfter(a: Vessel, d: Lab, fn: () => void, text: string) {
    fn();
    if (
      d.challenge &&
      a.events.some((e) => e.startsWith(d.challenge)) &&
      (d.challenge !== "Neutralisation" ||
        Math.abs((ph(a) ?? -10) - pKw(a.temp) / 2) < 0.05)
    )
      d.log.unshift("✓ " + d.challenge);
    return record(a, text);
  }
}
createRoot(document.getElementById("root")!).render(<App />);
