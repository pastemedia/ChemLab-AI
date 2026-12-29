import { CalibrationPanel } from "./CalibrationPanel.tsx";
import {
  scales,
  readCalibration,
  calibrateReport,
  type Calibration,
} from "../calibration.ts";
import { researchSpec } from "../researchEquipment.ts";
import { tint } from "../chemistry.ts";
import React, { useState } from "react";
import { Download, Network, NotebookPen, Trash2 } from "lucide-react";
import {
  add,
  bath,
  evaporate,
  fmt,
  library,
  lyophilize,
  vessel,
  type Vessel,
} from "../chemistry.ts";
import {
  analyzeWithInstrument,
  type InstrumentPlot as InstrumentPlotData,
  type InstrumentReport,
} from "../instruments.ts";
import type { Lab } from "../data.ts";
import type { Action } from "../effects.ts";

const DRY_SOLVENTS = ["Ethanol", "Methanol", "Acetone", "Benzene"];

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function reportToCsv(report: InstrumentReport) {
  const esc = (s: string) => `"${String(s).replace(/"/g, '""')}"`;
  const lines = ["Section,Name,Detail,Value"];
  for (const calibration of report.calibrations ?? [])
    for (const [name, value] of Object.entries(calibration))
      lines.push(
        ["Calibration", calibration.key, name, String(value ?? "")]
          .map(esc)
          .join(","),
      );
  for (const m of report.metrics)
    lines.push(["Metric", m.label, "", m.value].map(esc).join(","));
  for (const r of report.rows)
    lines.push(["Row", r.name, r.detail, r.value].map(esc).join(","));
  if (report.plot) {
    lines.push("");
    lines.push(
      [esc(report.plot.xLabel), esc(report.plot.yLabel), esc("Label")].join(
        ",",
      ),
    );
    for (const pt of report.plot.points) {
      lines.push(
        [pt.x, pt.y, pt.label ?? ""].map((v) => esc(String(v))).join(","),
      );
    }
  }
  return lines.join("\n");
}

function InstrumentPlot({ plot }: { plot: InstrumentPlotData }) {
  const width = 560;
  const height = 190;
  const padL = 46;
  const padR = 16;
  const padT = 16;
  const padB = 34;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const xSpan = Math.max(1e-9, plot.xMax - plot.xMin);
  const ySpan = Math.max(1e-9, plot.yMax - plot.yMin);

  const mapX = (x: number) => {
    const t = (x - plot.xMin) / xSpan;
    return padL + (plot.reverseX ? 1 - t : t) * innerW;
  };
  const mapY = (y: number) =>
    padT + innerH - ((y - plot.yMin) / ySpan) * innerH;

  const polyline = plot.points
    .map((pt) => `${mapX(pt.x).toFixed(1)},${mapY(pt.y).toFixed(1)}`)
    .join(" ");
  const baselineY = mapY(plot.yMin);
  const area =
    plot.kind === "curve" && plot.points.length
      ? `${mapX(plot.points[0].x).toFixed(1)},${baselineY.toFixed(1)} ${polyline} ${mapX(plot.points[plot.points.length - 1].x).toFixed(1)},${baselineY.toFixed(1)}`
      : "";

  const xTicks = [0, 0.25, 0.5, 0.75, 1].map((t) =>
    plot.reverseX ? plot.xMax - t * xSpan : plot.xMin + t * xSpan,
  );
  const yTicks = [0, 0.5, 1].map((t) => plot.yMin + t * ySpan);

  return (
    <div className="instrument-plot">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${plot.yLabel} versus ${plot.xLabel} spectrum`}
      >
        {yTicks.map((val) => {
          const y = mapY(val);
          return (
            <g key={`y-${val}`}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="#e7e4f8"
                strokeWidth="1"
              />
              <text
                x={padL - 6}
                y={y + 4}
                textAnchor="end"
                fontSize="10"
                fill="#6b6b88"
              >
                {Number(val.toPrecision(3))}
              </text>
            </g>
          );
        })}
        {xTicks.map((val) => {
          const x = mapX(val);
          return (
            <text
              key={`x-${val}`}
              x={x}
              y={height - 18}
              textAnchor="middle"
              fontSize="10"
              fill="#6b6b88"
            >
              {Number(val.toPrecision(4))}
            </text>
          );
        })}
        <line
          x1={padL}
          y1={padT}
          x2={padL}
          y2={baselineY}
          stroke="#b9b5dc"
          strokeWidth="1"
        />
        <line
          x1={padL}
          y1={baselineY}
          x2={width - padR}
          y2={baselineY}
          stroke="#b9b5dc"
          strokeWidth="1"
        />
        {plot.kind === "curve" ? (
          <>
            {area && <polygon points={area} fill="#7048ec18" />}
            <polyline
              fill="none"
              stroke="#7048ec"
              strokeWidth="2"
              points={polyline}
            />
          </>
        ) : (
          plot.points.map((pt, index) => {
            const x = mapX(pt.x);
            const y = mapY(pt.y);
            return (
              <g key={`${pt.x}-${index}`}>
                <line
                  x1={x}
                  y1={baselineY}
                  x2={x}
                  y2={y}
                  stroke="#7048ec"
                  strokeWidth="2.2"
                />
                {pt.label && (
                  <text
                    x={x}
                    y={Math.max(padT + 9, y - 4)}
                    textAnchor="middle"
                    fontSize="9.5"
                    fill="#4c359d"
                  >
                    {pt.label}
                  </text>
                )}
              </g>
            );
          })
        )}
        <text
          x={padL + innerW / 2}
          y={height - 3}
          textAnchor="middle"
          fontSize="10.5"
          fill="#454563"
        >
          {plot.xLabel}
        </text>
        <text
          x={12}
          y={padT + innerH / 2}
          textAnchor="middle"
          fontSize="10.5"
          fill="#454563"
          transform={`rotate(-90 12 ${padT + innerH / 2})`}
        >
          {plot.yLabel}
        </text>
      </svg>
    </div>
  );
}

const ResearchModel = React.lazy(() => import("./ResearchModel.tsx"));
export function InstrumentModal({
  onSelectVessel,
  instrumentId,
  lab,
  selectedVessel,
  onEditLab,
  onAddEquipment,
  onOpenGraph,
  onPlayEffect,
  onStopEffects,
  onShowToast,
}: {
  instrumentId: string;
  onSelectVessel: (id: number) => void;
  lab: Lab;
  selectedVessel: Vessel;
  onEditLab: (
    updater: (targetVessel: Vessel, draftLab: Lab) => string,
    targetId?: number,
  ) => void;
  onAddEquipment: (type: string) => void;
  onOpenGraph: (id: string) => void;
  onPlayEffect: (action: Action, sample?: Vessel) => void;
  onStopEffects: () => void;
  onShowToast: (message: string) => void;
}) {
  const [evapText, setEvapText] = useState(() =>
    String(Number((selectedVessel.ml * 0.5).toFixed(2)) || 10),
  );
  const [solventName, setSolventName] = useState("Ethanol");
  const [msMode, setMsMode] = useState<"ESI+" | "ESI-">("ESI+");
  const [nmrNucleus, setNmrNucleus] = useState<"1H" | "13C">("1H");

  const spec = researchSpec(instrumentId);
  const [settings, setSettings] = useState<[number, number]>(() => [
    spec?.dials[0][4] ?? 0,
    spec?.dials[1][4] ?? 0,
  ]);
  const [scanned, setScanned] = useState(false);
  const keys =
    instrumentId === "ph-conductivity"
      ? ["ph", "conductivity"]
      : instrumentId === "nmr" && nmrNucleus === "13C"
        ? ["carbon"]
        : scales[instrumentId]
          ? [instrumentId]
          : [];
  const [profiles, update] = useState<Record<string, Calibration>>(() =>
    Object.fromEntries(
      [...keys, ...(instrumentId === "nmr" ? ["carbon"] : [])].map((k) => [
        k,
        readCalibration(scales[k]),
      ]),
    ),
  );
  const model = analyzeWithInstrument(instrumentId, selectedVessel, lab.items, {
    msMode,
    nmrNucleus,
    settings,
  });

  const report = keys.reduce(
    (r, key) => calibrateReport(r, scales[key], profiles[key]),
    model,
  );
  return (
    <section className="instrument">
      <p>{report.subtitle}</p>
      {keys.map((key) => (
        <CalibrationPanel
          key={key}
          scale={scales[key]}
          profile={profiles[key]}
          onChange={(c) => {
            update({ ...profiles, [key]: c });
            setScanned(false);
          }}
        />
      ))}
      {spec && (
        <div className="research-console">
          <React.Suspense fallback={<p>Loading virtual instrument…</p>}>
            <ResearchModel
              id={instrumentId}
              settings={settings}
              active={scanned && !!report.plot}
              color={selectedVessel.mystery ? "#91c7ee" : tint(selectedVessel)}
            />
          </React.Suspense>
          <div>
            <label>
              Sample
              <select
                aria-label="Instrument sample"
                value={selectedVessel.id}
                onChange={(e) => onSelectVessel(Number(e.target.value))}
              >
                {lab.items.map((v) => (
                  <option value={v.id} key={v.id}>
                    {v.label} · {fmt(v.ml)} mL
                  </option>
                ))}
              </select>
            </label>
            {spec.dials.map(([label, min, max, step], i) => (
              <label key={label}>
                <span>
                  {label}
                  <b>{settings[i]}</b>
                </span>
                <input
                  type="range"
                  aria-label={label}
                  min={min}
                  max={max}
                  step={step}
                  value={settings[i]}
                  onChange={(e) => {
                    const next: [number, number] = [...settings];
                    next[i] = e.target.valueAsNumber;
                    setSettings(next);
                    setScanned(false);
                  }}
                />
              </label>
            ))}
            <button
              className="primary"
              onClick={() => {
                setScanned(true);
                onPlayEffect("Scan");
              }}
            >
              Run scan
            </button>
          </div>
        </div>
      )}
      {spec && !scanned ? (
        <p>
          {spec.sample} Adjust the controls and run a virtual scan. The sample
          stays on the bench.
        </p>
      ) : (
        <>
          {instrumentId === "ms" && (
            <div
              className="ms-mode"
              role="group"
              aria-label="Ionisation polarity"
            >
              {(["ESI+", "ESI-"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={msMode === mode ? "chosen" : ""}
                  onClick={() => setMsMode(mode)}
                >
                  {mode === "ESI+" ? "ESI+ (cations)" : "ESI− (anions)"}
                </button>
              ))}
            </div>
          )}
          {instrumentId === "nmr" && (
            <div className="ms-mode" role="group" aria-label="NMR nucleus">
              {(["1H", "13C"] as const).map((nuc) => (
                <button
                  key={nuc}
                  type="button"
                  className={nmrNucleus === nuc ? "chosen" : ""}
                  onClick={() => setNmrNucleus(nuc)}
                >
                  {nuc === "1H" ? "¹H NMR (400 MHz)" : "¹³C NMR (100 MHz)"}
                </button>
              ))}
            </div>
          )}
          <div className="instrument-metrics">
            {report.metrics.map((metric) => (
              <div key={metric.label}>
                <span>{metric.label}</span>
                <strong>{metric.value}</strong>
              </div>
            ))}
          </div>

          {report.plot && <InstrumentPlot plot={report.plot} />}

          {report.rows.length > 0 && (
            <div className="properties instrument-rows">
              {report.rows.map((row, index) => (
                <div key={row.name + index}>
                  <span>
                    <b>{row.name}</b>
                    <small>{row.detail}</small>
                  </span>
                  <strong>{row.value}</strong>
                </div>
              ))}
            </div>
          )}

          {report.notes.map((note) => (
            <p key={note}>{note}</p>
          ))}

          {instrumentId === "rotavap" && (
            <form
              className="instrument-action"
              onSubmit={(event) => {
                event.preventDefault();
                const removeMl = Number(evapText);
                onEditLab((targetVessel) => {
                  evaporate(targetVessel, removeMl);
                  onPlayEffect("Heat", targetVessel);
                  return `Rotavap evaporated ${fmt(removeMl)} mL from ${targetVessel.label}`;
                });
              }}
            >
              <input
                aria-label="Volume to evaporate (mL)"
                type="number"
                step="any"
                min="0.01"
                max={Math.max(0.01, selectedVessel.ml)}
                value={evapText}
                onChange={(event) => setEvapText(event.target.value)}
                required
              />
              <button
                className="primary"
                disabled={selectedVessel.ml <= 0 || selectedVessel.frozen}
              >
                Evaporate solvent
              </button>
            </form>
          )}

          {instrumentId === "lyophilizer" && (
            <button
              className="primary"
              disabled={selectedVessel.ml <= 0}
              onClick={() =>
                onEditLab((targetVessel) => {
                  const removed = targetVessel.ml;
                  lyophilize(targetVessel);
                  onPlayEffect("Cool", targetVessel);
                  return `Freeze-dried ${targetVessel.label} (removed ${fmt(removed)} mL solvent)`;
                })
              }
            >
              Freeze-dry sample
            </button>
          )}

          {instrumentId === "sps" && (
            <div className="instrument-action">
              <select
                aria-label="Dry solvent"
                value={solventName}
                onChange={(event) => setSolventName(event.target.value)}
              >
                {DRY_SOLVENTS.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
              <button
                className="primary"
                onClick={() => {
                  const index = library.findIndex(
                    (row) => row[1] === solventName,
                  );
                  if (index < 0) {
                    onShowToast("Solvent unavailable.");
                    return;
                  }
                  const volume = Math.min(
                    25,
                    selectedVessel.cap - selectedVessel.ml,
                  );
                  if (volume <= 0) {
                    onShowToast("Not enough space in " + selectedVessel.label);
                    return;
                  }
                  onEditLab((targetVessel) => {
                    add(targetVessel, index, volume);
                    onPlayEffect("Pour", targetVessel);
                    return `Dispensed ${fmt(volume)} mL dry ${solventName} into ${targetVessel.label}`;
                  });
                }}
              >
                Dispense 25 mL dry solvent
              </button>
            </div>
          )}

          {(instrumentId === "schlenk-line" || instrumentId === "glovebox") && (
            <div className="quick">
              <button
                type="button"
                onClick={() =>
                  onEditLab((targetVessel) => {
                    targetVessel.atmosphere = "N2";
                    onPlayEffect("Stir", targetVessel);
                    return `${report.title}: purged ${targetVessel.label} with N₂`;
                  })
                }
              >
                Purge with N₂
              </button>
              <button
                type="button"
                onClick={() =>
                  onEditLab((targetVessel) => {
                    targetVessel.atmosphere = "Ar";
                    onPlayEffect("Stir", targetVessel);
                    return `${report.title}: purged ${targetVessel.label} with Ar`;
                  })
                }
              >
                Purge with Ar
              </button>
              <button
                type="button"
                onClick={() => onAddEquipment("Schlenk flask")}
              >
                Place Schlenk flask
              </button>
            </div>
          )}

          {instrumentId === "autoclave" && (
            <button
              className="primary"
              disabled={selectedVessel.ml <= 0}
              onClick={() =>
                onEditLab((targetVessel) => {
                  bath(targetVessel, 120, true);
                  onPlayEffect("Heat", targetVessel);
                  return `Autoclave heated ${targetVessel.label} to 120 °C (pressurised)`;
                })
              }
            >
              Run at 120 °C (pressurised)
            </button>
          )}

          {instrumentId === "explosion-fridge" && (
            <button
              className="primary"
              disabled={selectedVessel.ml <= 0}
              onClick={() =>
                onEditLab((targetVessel) => {
                  bath(targetVessel, 4);
                  onPlayEffect("Cool", targetVessel);
                  return `Chilled ${targetVessel.label} to 4 °C in explosion-proof fridge`;
                })
              }
            >
              Chill to 4 °C
            </button>
          )}

          {instrumentId === "waste" && (
            <button
              className="primary"
              disabled={
                selectedVessel.ml <= 0 && !Object.keys(selectedVessel.q).length
              }
              onClick={() =>
                onEditLab((targetVessel) => {
                  const stream = report.rows.find(
                    (row) => row.name === targetVessel.label,
                  )?.detail;
                  Object.assign(
                    targetVessel,
                    vessel(
                      targetVessel.type,
                      targetVessel.id,
                      targetVessel.x,
                      targetVessel.z,
                    ),
                  );
                  onStopEffects();
                  return `Disposed ${targetVessel.label} into ${stream || "hazardous waste carboy"}`;
                })
              }
            >
              <Trash2 />
              Dispose vessel into waste carboy
            </button>
          )}

          <div className="quick export-row">
            <button
              type="button"
              onClick={() => onEditLab(() => report.logSummary)}
            >
              <NotebookPen />
              Record in notebook
            </button>
            <button
              type="button"
              onClick={() =>
                downloadFile(
                  `${instrumentId}-${selectedVessel.id}.csv`,
                  reportToCsv(report),
                  "text/csv;charset=utf-8",
                )
              }
            >
              <Download />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() =>
                downloadFile(
                  `${instrumentId}-${selectedVessel.id}.json`,
                  JSON.stringify(report, null, 2),
                  "application/json",
                )
              }
            >
              <Download />
              Export JSON
            </button>
            {["nmr", "ftir", "ms"].includes(instrumentId) &&
              !selectedVessel.mystery && (
                <button
                  type="button"
                  onClick={() => onOpenGraph("stock:CuSO₄")}
                >
                  <Network />
                  Open ChemGraph
                </button>
              )}
          </div>
        </>
      )}
    </section>
  );
}
