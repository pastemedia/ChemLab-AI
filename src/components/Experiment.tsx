import React, { useEffect, useRef, useState } from "react";
import { Play, Pause, RotateCcw, Download } from "lucide-react";
import {
  axes,
  feeds,
  initial,
  reading,
  version,
  type Protocol,
  type Frame,
} from "../experiment.ts";
import { upgrade, type Lab } from "../data.ts";
import { tint, type Vessel } from "../chemistry.ts";
import { inferImportedModel } from "../importedChemistry.ts";
import { records } from "../graph.ts";
import type { Action } from "../effects.ts";

const fmt = (x: number | null) => (x === null ? "—" : Number(x.toPrecision(5)));
type Run = { frames: Frame[]; p: Protocol; label: string };
function download(name: string, content: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([content], {
      type: name.endsWith(".csv")
        ? "text/csv"
        : name.endsWith(".svg")
          ? "image/svg+xml"
          : name.endsWith(".txt")
            ? "text/plain"
            : "application/json",
    }),
  );
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
function curve(run: Run, key: string) {
  return run.frames.map((f, i) => reading(f, key, run.p, i));
}
function Chart({
  run,
  previous,
  metric,
  index,
  reference,
}: {
  run: Run;
  previous?: Run;
  metric: string;
  index: number;
  reference: number[][];
}) {
  const current = curve(run, metric),
    other = previous ? curve(previous, metric) : [];
  const numbers = [...current, ...other, ...reference.map((r) => r[1])].filter(
    (x): x is number => x !== null,
  );
  if (!numbers.length)
    return (
      <article>
        No reading for this sample. Select a different measurement.
      </article>
    );
  const lo = Math.min(...numbers);
  const high = Math.max(...numbers);
  const hi = high - lo < Math.max(1, Math.abs(lo)) * 1e-12 ? lo : high;
  const x = (i: number) =>
    58 + (480 * i) / Math.max(current.length - 1, other.length - 1);
  const y = (n: number) =>
    hi === lo ? 100 : 178 - (154 * (n - lo)) / (hi - lo);
  function line(series: (number | null)[], color: string) {
    return (
      <path
        fill="none"
        stroke={color}
        strokeWidth="2.7"
        d={series
          .map((v, i) =>
            v === null
              ? ""
              : (i === 0 || series[i - 1] === null ? "M" : "L") +
                x(i) +
                " " +
                y(v),
          )
          .join(" ")}
      />
    );
  }
  return (
    <svg
      className="runChart"
      viewBox="0 0 560 218"
      role="img"
      aria-label={"Simulated " + metric + " by interval"}
    >
      {(hi === lo ? [lo] : [lo, (hi + lo) / 2, hi]).map((n) => (
        <g key={n}>
          <path stroke="#e1dff1" d={"M58 " + y(n) + "h480"} />
          <text x="53" y={y(n) + 4} textAnchor="end">
            {Number(n.toPrecision(3))}
          </text>
        </g>
      ))}
      {line(other, "#148979")}
      {line(current, "#7048ec")}
      {reference.map(([i, n], j) => (
        <circle key={j} cx={x(i)} cy={y(n)} r="3.5" fill="#d47617" />
      ))}
      <path
        d={"M" + x(index) + " 14v172"}
        stroke="#6652b0"
        strokeDasharray="4 4"
      />
      {current[index] !== null && (
        <circle cx={x(index)} cy={y(current[index]!)} r="5" fill="#7048ec" />
      )}
      <text x="58" y="205">
        0
      </text>
      <text x="280" y="205" textAnchor="middle">
        {previous
          ? "Interval"
          : run.p.feed
            ? "Total dose"
            : run.p.seconds
              ? "Time (s)"
              : "Interval"}
      </text>
      <text x="538" y="205" textAnchor="end">
        {previous
          ? Math.max(current.length, other.length) - 1
          : fmt(run.p.count * (run.p.feed ? run.p.dose : run.p.seconds || 1))}
      </text>
    </svg>
  );
}

export default function Experiment({
  lab,
  selected,
  edit,
  play,
  restore,
  choose,
}: {
  lab: Lab;
  selected: Vessel;
  edit: (fn: (v: Vessel, l: Lab) => string, id?: number) => void;
  play: (a: Action, v: Vessel) => void;
  choose: (id: number) => void;
  restore: (lab: Lab) => void;
}) {
  const [id, setId] = useState(selected.id),
    [p, set] = useState(initial),
    [run, setRun] = useState<Run>(),
    [previous, pin] = useState<Run>(),
    [index, seek] = useState(0),
    [speed, rate] = useState(1),
    [playing, start] = useState(false),
    [metric, select] = useState("pH"),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [reference, overlay] = useState<number[][]>([]);
  const worker = useRef<Worker | null>(null);
  useEffect(() => () => worker.current?.terminate(), []);
  useEffect(() => {
    if (!playing || !run) return;
    if (index >= run.frames.length - 1) {
      start(false);
      return;
    }
    const t = setTimeout(() => seek(index + 1), 500 / speed);
    return () => clearTimeout(t);
  }, [playing, index, speed, run]);
  const options = React.useMemo(() => feeds(lab, id), [lab, id]);
  const feedChoices = React.useMemo(
    () =>
      options.map((f) => (
        <option key={f.value} value={f.value}>
          {f.label}
        </option>
      )),
    [options],
  );
  if (lab.items.some((v) => v.mystery) || lab.assignment)
    return <p>Use Reset lab to start an experiment with known samples.</p>;
  const feed = options.find((f) => f.value === p.feed) ?? options[0],
    target = lab.items.find((v) => v.id === id)!;
  const frame = run?.frames[index];
  const metrics: Record<string, string> = { ...axes };
  for (const r of [run, previous])
    for (const f of r?.frames ?? [])
      for (const key of Object.keys(f.values))
        if (key.startsWith("M:"))
          metrics[key] =
            (records.get(key.slice(2))?.formula ?? key.slice(2)) + " · bulk M";
  function update(change: Partial<Protocol>) {
    set({ ...p, ...change });
    setRun(undefined);
    start(false);
    fail("");
    seek(0);
  }
  function field(
    key: Exclude<keyof Protocol, "feed">,
    label: string,
    min: number,
    max: number,
  ) {
    return (
      <label>
        {label}
        <input
          type="number"
          required={initial[key] !== null}
          min={min}
          max={max}
          step={key === "count" || key === "seed" ? 1 : "any"}
          placeholder="As is"
          value={p[key] ?? ""}
          onChange={(e) =>
            update({
              [key]: e.target.value === "" ? null : e.target.valueAsNumber,
            })
          }
        />
      </label>
    );
  }
  function runTrial() {
    start(false);
    wait(true);
    fail("");
    overlay([]);
    worker.current?.terminate();
    const w = new Worker(new URL("../experiment.worker.ts", import.meta.url), {
      type: "module",
    });
    worker.current = w;
    w.onerror = () => {
      fail("Simulation could not start.");
      wait(false);
      w.terminate();
    };
    w.onmessage = ({ data }) => {
      wait(false);
      w.terminate();
      if (data.error) {
        fail(data.error);
        return;
      }
      if (data.parallel)
        pin({
          frames: data.parallel,
          p: { ...p, temperature: p.compareTemp },
          label: target.label + " · parallel run at " + p.compareTemp + " °C",
        });
      seek(0);
      if (
        !(metric in axes) &&
        !data.frames.some((f: Frame) => metric in f.values)
      )
        select("pH");
      setRun({
        frames: data.frames,
        p,
        label:
          target.label +
          " · " +
          (p.feed
            ? p.dose + " " + feed.unit + " × " + p.count + " " + feed.label
            : "Observe") +
          " · " +
          (p.temperature ?? target.temp) +
          " °C · " +
          p.seconds +
          " s/interval",
      });
      start(true);
    };
    w.postMessage({
      lab: { items: lab.items, customReagents: lab.customReagents },
      id,
      protocol: p,
    });
  }
  async function load(file: File, measurements = false) {
    try {
      if (file.size > 5000000) throw Error("File exceeds 5 MB.");
      const text = await file.text();
      if (measurements) {
        const rows = text
          .trim()
          .split(/\r?\n/)
          .map((s) => s.split(",").map((x) => (x.trim() ? Number(x) : NaN)));
        if (
          rows.length > 1000 ||
          rows.some(
            (r) =>
              r.length !== 2 ||
              !Number.isInteger(r[0]) ||
              r[0] < 0 ||
              r[0] > p.count ||
              !Number.isFinite(r[1]),
          )
        )
          throw Error(
            "Use up to 1000 numeric interval,value rows within this run, without a header.",
          );
        overlay(rows);
        fail("");
        return;
      }
      const data = JSON.parse(text);
      if (
        data.version !== version ||
        !data.protocol ||
        !Object.keys(initial).every((k) =>
          k === "feed"
            ? typeof data.protocol[k] === "string"
            : Number.isFinite(data.protocol[k]) ||
              (initial[k as keyof Protocol] === null &&
                data.protocol[k] === null),
        )
      )
        throw Error("Invalid or incompatible experiment.");
      const customReagents = data.lab.customReagents ?? [];
      const next = upgrade({
        items: data.lab.items,
        next: data.lab.next,
        selected: data.lab.selected,
        kineticsMode: "timed",
        customReagents,
      });
      if (
        !Array.isArray(customReagents) ||
        next.customReagents.length !== customReagents.length
      )
        throw Error("Invalid or duplicate custom reagent.");
      const species = new Set<string>();
      for (const stock of next.customReagents) {
        species.add(stock.id);
        if (inferImportedModel(stock)?.kind === "acid")
          species.add("conjugate:" + stock.id);
      }
      if (
        new Set(next.items.map((v) => v.id)).size !== next.items.length ||
        !next.items.every(
          (v) =>
            Array.isArray(v.steps) &&
            v.steps.every(
              (step) =>
                typeof step.equation === "string" &&
                Array.isArray(step.inputs) &&
                Array.isArray(step.outputs) &&
                Array.isArray(step.limiting) &&
                Number.isFinite(step.extent),
            ) &&
            Array.isArray(v.events) &&
            v.events.every((e) => typeof e === "string") &&
            Array.isArray(v.notes) &&
            v.notes.every((e) => typeof e === "string") &&
            Number.isFinite(v.rotation) &&
            Number.isFinite(v.elapsedSec) &&
            v.elapsedSec >= 0 &&
            v.cap > 0 &&
            Object.keys(v.q).every((k) =>
              /^(conjugate:)?custom:/.test(k) ? species.has(k) : records.has(k),
            ) &&
            typeof v.label === "string" &&
            Number.isFinite(v.cap) &&
            v.cap >= v.ml,
        )
      )
        throw Error("Invalid vessel data.");
      if (
        next.items.some((v) => v.mystery) ||
        !feeds(next, next.selected).some((f) => f.value === data.protocol.feed)
      )
        throw Error("Invalid experiment source.");
      restore({
        ...next,
        log: ["Opened experiment " + version, ...lab.log],
        notes: lab.notes,
        inventory: lab.inventory,
        operator: lab.operator,
        syncEndpoint: lab.syncEndpoint,
        elnEntries: lab.elnEntries,
      });
      setId(next.selected);
      update(data.protocol);
      pin(undefined);
      overlay([]);
    } catch (e) {
      fail((e as Error).message);
    }
  }
  function saveSetup() {
    if (
      !Object.entries(p).every(
        ([key, value]) =>
          value !== null || initial[key as keyof Protocol] === null,
      )
    ) {
      fail("Complete the run settings first.");
      return;
    }
    const { items, next, customReagents } = lab;
    download(
      "experiment.json",
      JSON.stringify({
        version,
        protocol: p,
        lab: {
          items,
          next,
          customReagents,
          selected: id,
          kineticsMode: "timed",
        },
      }),
    );
  }
  function exportChart(r: Run) {
    const chart = document.querySelector<SVGSVGElement>(".runChart");
    if (!chart) return;
    const copy = chart.cloneNode(true) as SVGSVGElement;
    copy.setAttribute("viewBox", "0 -52 560 270");
    copy.setAttribute("width", "1120");
    copy.setAttribute("height", "540");
    copy.setAttribute(
      "style",
      "background:white;font:12px sans-serif;fill:#444",
    );
    const label = (y: number, text: string) => {
      const title = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "text",
      );
      title.setAttribute("x", "12");
      title.setAttribute("y", String(y));
      title.textContent = text;
      copy.appendChild(title);
    };
    label(-36, "ChemLab · simulated " + metrics[metric] + " · " + version);
    label(-20, r.label.slice(0, 84));
    label(
      -4,
      (previous ? "Green · " + previous.label.slice(0, 48) : "") +
        (reference.length ? "   Orange · measured" : ""),
    );
    download("curve.svg", new XMLSerializer().serializeToString(copy));
  }
  function exportReport(r: Run) {
    const notes = new Set(r.frames.flatMap((f) => f.v.notes));
    download(
      "experiment.txt",
      [
        "ChemLab · simulated experiment · " + version,
        r.label,
        "Recorded channel · " + metrics[metric],
        "Sensor ±" +
          p.noise +
          ", offset " +
          p.offset +
          ", resolution " +
          p.resolution +
          ", seed " +
          p.seed,
        "Gas meter " +
          p.pressure +
          " kPa · " +
          (p.ambient === null
            ? "No bath"
            : "Bath " + p.ambient + " °C, " + p.rpm + " rpm"),
        ...(previous ? ["Pinned · " + previous.label] : []),
        "Modelled results only. Missing pathways and approximate constants limit predictions.",
        ...notes,
        "",
        ...r.frames.flatMap((f, i) => [
          "Interval " +
            i +
            " · " +
            fmt(f.time) +
            " s · " +
            fmt(f.v.ml) +
            " mL · " +
            fmt(f.v.temp) +
            " °C · reading " +
            fmt(reading(f, metric, p, i)),
          ...reference
            .filter((row) => row[0] === i)
            .map((row) => "Measured · " + row[1]),
          ...f.v.events.map((event) => event.split("|").join(" · ")),
          f.v.last,
          "",
        ]),
      ].join("\n"),
    );
  }
  function exportData(r: Run) {
    const keys = Object.keys(metrics);
    download(
      "experiment.csv",
      [
        "interval,seconds,dose_" +
          (feed.unit || "none") +
          "," +
          keys.join(",") +
          ",reading_" +
          metric +
          ",reference_" +
          metric +
          ",pinned_" +
          metric,
        ...r.frames.map((f, i) =>
          [
            i,
            f.time,
            f.dose,
            ...keys.map(
              (k) => f.values[k] ?? (k.startsWith("M:") && f.v.ml ? 0 : ""),
            ),
            reading(f, metric, r.p, i),
            reference
              .filter((row) => row[0] === i)
              .map((row) => row[1])
              .join(" "),
            previous?.frames[i]
              ? reading(previous.frames[i], metric, previous.p, i)
              : "",
          ].join(","),
        ),
      ].join("\n"),
    );
  }
  return (
    <div className="trial">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          runTrial();
        }}
      >
        <fieldset disabled={busy}>
          <label>
            Receiving vessel
            <select
              value={id}
              onChange={(e) => {
                setId(+e.target.value);
                update({ feed: "" });
              }}
            >
              {lab.items.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label} · {fmt(v.ml)} mL
                </option>
              ))}
            </select>
          </label>
          <label>
            Feed per interval
            <select
              value={p.feed}
              onChange={(e) => update({ feed: e.target.value })}
            >
              {feedChoices}
            </select>
          </label>
          <div className="runFields">
            {p.feed &&
              field("dose", "Dose (" + feed.unit + ")", 0.000001, 10000)}
            {field("count", "Intervals", 1, 200)}
            {field("seconds", "Seconds each", 0, 3600)}
            {field("temperature", "Starting °C", -20, 100)}
            {field("pressure", "Gas meter kPa", 10, 500)}
          </div>
          <details>
            <summary>Bath, stirring & parallel run</summary>
            <p>
              Optional bath temperature. Stirring speeds heat exchange in this
              simplified model. A second starting temperature runs a comparison
              on an identical copy.
            </p>
            <div className="runFields">
              {field("ambient", "Bath °C", 0, 95)}
              {field("rpm", "Stirrer rpm", 0, 1500)}
              {field("compareTemp", "Compare °C", 0, 95)}
            </div>
          </details>
          <details>
            <summary>Sensor settings</summary>
            <p>
              Applied to the selected reading only, in its display units. Noise
              is uniform within ± the chosen amount.
            </p>
            <div className="runFields">
              {field("noise", "Noise ±", 0, 10000)}
              {field("offset", "Offset", -10000, 10000)}
              {field("resolution", "Resolution", 0, 10000)}
              {field("seed", "Seed", 0, 2147483647)}
            </div>
          </details>
          <button className="primary" disabled={busy}>
            <Play />
            {busy ? "Calculating…" : "Run experiment"}
          </button>
          <div className="quick">
            <button type="button" onClick={saveSetup}>
              Save setup
            </button>
            <label className="fileBtn">
              Open setup
              <input
                type="file"
                accept=".json"
                onChange={(e) => {
                  if (e.target.files?.[0]) void load(e.target.files[0]);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
          <small>Opening replaces the bench. Undo restores it.</small>
        </fieldset>
        {error && (
          <p role="alert" className="warn">
            {error}
          </p>
        )}
      </form>
      <section>
        <div className="between">
          <b>Simulated readings</b>
          <select
            aria-label="Measurement"
            value={metric}
            onChange={(e) => {
              select(e.target.value);
              overlay([]);
            }}
          >
            {Object.entries(metrics).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </div>
        {previous && (
          <div className="between pinned">
            Pinned · {previous.label}
            <button onClick={() => pin(undefined)}>Clear</button>
          </div>
        )}
        {run && frame ? (
          <>
            <p>{run.label}</p>
            <Chart {...{ run, previous, metric, index, reference }} />
            <div className="playback">
              <button
                title="Rewind"
                onClick={() => {
                  start(false);
                  seek(0);
                }}
              >
                <RotateCcw />
              </button>
              <button
                title={playing ? "Pause" : "Play"}
                onClick={() => {
                  if (index === p.count) seek(0);
                  start(!playing);
                }}
              >
                {playing ? <Pause /> : <Play />}
              </button>
              <input
                aria-label="Interval"
                type="range"
                min="0"
                max={p.count}
                value={index}
                onChange={(e) => {
                  start(false);
                  seek(+e.target.value);
                }}
              />
              <select
                aria-label="Playback speed"
                value={speed}
                onChange={(e) => rate(+e.target.value)}
              >
                {[0.5, 1, 2, 5].map((s) => (
                  <option key={s} value={s}>
                    {s}×
                  </option>
                ))}
              </select>
            </div>
            <div className="statsRun">
              <strong style={{ borderLeft: "6px solid " + tint(frame.v) }}>
                {fmt(reading(frame, metric, p, index))} {metrics[metric]}
              </strong>
              <span>
                {index}/{p.count} · {fmt(frame.time)} s{" "}
                {p.feed && "· " + fmt(frame.dose) + " " + feed.unit}
              </span>
            </div>
            <p>
              {frame.source && (
                <>
                  {frame.source.label} ({fmt(frame.source.ml)} mL left) →{" "}
                  {frame.v.label} ·{" "}
                </>
              )}
              {frame.v.last} · {fmt(frame.v.ml)} mL · {fmt(frame.v.temp)} °C
            </p>
            {previous && previous.frames[index] && (
              <p className="pinned">
                Pinned at interval {index} ·{" "}
                {fmt(
                  reading(previous.frames[index], metric, previous.p, index),
                )}{" "}
                {metrics[metric]}
              </p>
            )}
            {frame.v.events.map((e, i) => (
              <details key={i}>
                <summary>{e.split("|")[1]}</summary>
                {e.split("|")[2]}
              </details>
            ))}
            {frame.v.notes.map((s, i) => (
              <p key={i}>{s}</p>
            ))}
            {frame.v.warning && <p className="warn">{frame.v.warning}</p>}
            <div className="quick">
              <button onClick={() => pin(run)}>Pin curve</button>
              <button onClick={() => exportReport(run)}>Report</button>
              {curve(run, metric).some((n) => n !== null) && (
                <button onClick={() => exportChart(run)}>SVG</button>
              )}
              <button onClick={() => exportData(run)}>
                <Download />
                CSV
              </button>
              <label className="fileBtn">
                Overlay CSV
                <input
                  type="file"
                  accept=".csv"
                  onChange={(e) => {
                    if (e.target.files?.[0]) void load(e.target.files[0], true);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
            {reference.length > 0 ? (
              <button onClick={() => overlay([])}>
                Clear measured points (orange)
              </button>
            ) : (
              <small>
                Overlay measured data as interval,value pairs without a header.
              </small>
            )}
            <button
              className="primary"
              disabled={!index || busy}
              onClick={() =>
                edit((v, draft) => {
                  Object.assign(v, frame.v);
                  if (frame.source)
                    Object.assign(
                      draft.items.find((x) => x.id === frame.source!.id)!,
                      frame.source,
                    );
                  draft.kineticsMode = "timed";
                  choose(id);
                  play(
                    feed.unit === "mmol"
                      ? "Solid"
                      : p.feed
                        ? "Pour"
                        : p.temperature === null
                          ? "Stir"
                          : p.temperature < target.temp
                            ? "Cool"
                            : "Heat",
                    v,
                  );
                  return (
                    "Simulation " +
                    version +
                    " · " +
                    run.label +
                    " · " +
                    p.pressure +
                    " kPa · " +
                    (p.ambient === null
                      ? "no bath"
                      : p.ambient + " °C bath · " + p.rpm + " rpm") +
                    " · applied interval " +
                    index +
                    " · " +
                    metrics[metric] +
                    " " +
                    fmt(reading(frame, metric, p, index)) +
                    " · " +
                    v.last
                  );
                }, id)
              }
            >
              Apply interval {index} to bench
            </button>
          </>
        ) : (
          <div className="runEmpty">
            <div
              style={{
                background:
                  "linear-gradient(transparent " +
                  (100 - (target.ml / target.cap) * 100) +
                  "%, " +
                  tint(target) +
                  " 0)",
              }}
            />
            <h3>
              {target.label} · {fmt(target.ml)} / {target.cap} mL
            </h3>
            <p>
              {target.ml
                ? "Choose a feed or watch this sample evolve."
                : "Choose a reagent or transfer liquid from another vessel."}{" "}
              Pin a curve to compare a second run.
            </p>
          </div>
        )}
        <small>
          Runs use copies. Applying a point updates both connected vessels and
          enables timed chemistry. Gas volume assumes an ideal gas at meter
          pressure. The bench stays open. Only supported pathways evolve over
          time.
        </small>
      </section>
    </div>
  );
}
