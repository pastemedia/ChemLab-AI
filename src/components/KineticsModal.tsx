import React, { useEffect, useMemo, useState } from "react";
import { Download, NotebookPen, Pause, Play, RotateCcw } from "lucide-react";
import type { Vessel } from "../chemistry.ts";
import {
  detectKineticsReaction,
  getVesselKineticsInitials,
  KINETICS_REACTIONS,
  simulateKinetics,
} from "../kinetics.ts";

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const fmtRate = (v: number) =>
  v === 0 ? "0" : v < 0.001 || v >= 1000 ? v.toExponential(2) : v.toFixed(4);

export function KineticsModal({
  selectedVessel,
  kineticsMode,
  onToggleKineticsMode,
  onApplyToVessel,
  onRecord,
}: {
  selectedVessel: Vessel;
  kineticsMode?: "instant" | "timed";
  onToggleKineticsMode?: (nextMode: "instant" | "timed") => void;
  onApplyToVessel?: (options: {
    durationSec: number;
    catalyzed: boolean;
    microwave: boolean;
  }) => void;
  onRecord: (summary: string) => void;
}) {
  const [reactionId, setReactionId] = useState(() =>
    detectKineticsReaction(selectedVessel),
  );
  const [tempC, setTempC] = useState(() =>
    Math.max(5, Math.min(120, Math.round(selectedVessel.temp))),
  );
  const [catalyzed, setCatalyzed] = useState(false);
  const [microwave, setMicrowave] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(1);

  const vesselInitials = useMemo(
    () => getVesselKineticsInitials(selectedVessel, reactionId),
    [selectedVessel, reactionId],
  );

  const sim = useMemo(
    () =>
      simulateKinetics({
        reactionId,
        tempC,
        catalyzed,
        microwave,
        a0: vesselInitials.hasReactants ? vesselInitials.a0 : undefined,
        b0: vesselInitials.hasReactants ? vesselInitials.b0 : undefined,
      }),
    [reactionId, tempC, catalyzed, microwave, vesselInitials],
  );

  useEffect(() => {
    if (!playing) return;
    const handle = window.setInterval(() => {
      setProgress((prev) => {
        const next = prev + 0.02;
        if (next >= 1) {
          setPlaying(false);
          return 1;
        }
        return next;
      });
    }, 60);
    return () => clearInterval(handle);
  }, [playing]);

  const width = 560;
  const height = 200;
  const padL = 48;
  const padR = 16;
  const padT = 16;
  const padB = 34;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const maxC = Math.max(
    0.05,
    ...sim.series.flatMap((s) => s.points.map((pt) => pt.c)),
  );
  const cursorT = progress * sim.durationSec;

  const mapX = (t: number) => padL + (t / sim.durationSec) * innerW;
  const mapY = (c: number) => padT + innerH - (c / (maxC * 1.12)) * innerH;

  const xTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * sim.durationSec);
  const yTicks = [0, 0.5, 1].map((f) => f * maxC * 1.12);

  function exportCsv() {
    const headers = ["time_s", ...sim.series.map((s) => `${s.name}_M`)];
    const len = sim.series[0].points.length;
    const lines = [headers.join(",")];
    for (let i = 0; i < len; i++) {
      lines.push(
        [
          sim.series[0].points[i].t,
          ...sim.series.map((s) => s.points[i].c),
        ].join(","),
      );
    }
    downloadFile(
      `kinetics-${sim.rxn.id}.csv`,
      lines.join("\n"),
      "text/csv;charset=utf-8",
    );
  }

  return (
    <section className="instrument">
      <p>
        {sim.rxn.equation} · Order {sim.rxn.order} · Eₐ ={" "}
        {sim.eaEffKj.toFixed(1)} kJ/mol
        {vesselInitials.hasReactants && (
          <> · Synced with {selectedVessel.label}</>
        )}
      </p>

      <div className="kinetics-controls">
        <label>
          Reaction
          <select
            aria-label="Kinetics reaction"
            value={reactionId}
            onChange={(event) => {
              setReactionId(event.target.value);
              setPlaying(false);
              setProgress(1);
            }}
          >
            {KINETICS_REACTIONS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Temp: <strong>{tempC} °C</strong>
          <input
            aria-label="Kinetics temperature"
            type="range"
            min="5"
            max="120"
            value={tempC}
            onChange={(event) => setTempC(Number(event.target.value))}
          />
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={catalyzed}
            onChange={(event) => setCatalyzed(event.target.checked)}
          />
          Catalyst (−{sim.rxn.catalystDeltaEa} kJ/mol)
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={microwave}
            onChange={(event) => setMicrowave(event.target.checked)}
          />
          Microwave assist
        </label>
        {onToggleKineticsMode && (
          <label className="check">
            <input
              type="checkbox"
              checked={kineticsMode === "timed"}
              onChange={(event) =>
                onToggleKineticsMode(event.target.checked ? "timed" : "instant")
              }
            />
            Real-time bench kinetics
          </label>
        )}
      </div>

      <div className="instrument-metrics">
        <div>
          <span>k(T) ({sim.rxn.order === 1 ? "s⁻¹" : "M⁻¹s⁻¹"})</span>
          <strong>{fmtRate(sim.k)}</strong>
        </div>
        <div>
          <span>Half-life t₁/₂</span>
          <strong>
            {sim.tHalf >= 3600
              ? `${(sim.tHalf / 3600).toFixed(2)} h`
              : sim.tHalf >= 120
                ? `${(sim.tHalf / 60).toFixed(1)} min`
                : `${sim.tHalf.toFixed(1)} s`}
          </strong>
        </div>
        <div>
          <span>Conversion ({sim.durationSec} s)</span>
          <strong>{sim.conversionPct.toFixed(1)}%</strong>
        </div>
      </div>

      <div className="instrument-plot">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Concentration versus time kinetics curve"
        >
          {yTicks.map((val) => {
            const y = mapY(val);
            return (
              <g key={`ky-${val}`}>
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
                  {val.toFixed(2)}
                </text>
              </g>
            );
          })}
          {xTicks.map((val) => (
            <text
              key={`kx-${val}`}
              x={mapX(val)}
              y={height - 18}
              textAnchor="middle"
              fontSize="10"
              fill="#6b6b88"
            >
              {val.toFixed(0)}
            </text>
          ))}
          <line
            x1={padL}
            y1={padT}
            x2={padL}
            y2={padT + innerH}
            stroke="#b9b5dc"
            strokeWidth="1"
          />
          <line
            x1={padL}
            y1={padT + innerH}
            x2={width - padR}
            y2={padT + innerH}
            stroke="#b9b5dc"
            strokeWidth="1"
          />
          {sim.series.map((s, index) => {
            const visible = s.points.filter((pt) => pt.t <= cursorT + 1e-6);
            const pts = visible
              .map((pt) => `${mapX(pt.t).toFixed(1)},${mapY(pt.c).toFixed(1)}`)
              .join(" ");
            return (
              <polyline
                key={s.name}
                fill="none"
                stroke={s.color}
                strokeWidth="2.2"
                strokeDasharray={
                  sim.series.length === 3 && index === 1 ? "6 4" : undefined
                }
                points={pts}
              />
            );
          })}
          <line
            x1={mapX(cursorT)}
            y1={padT}
            x2={mapX(cursorT)}
            y2={padT + innerH}
            stroke="#4c359d"
            strokeDasharray="3 3"
            strokeWidth="1"
          />
          <text
            x={padL + innerW / 2}
            y={height - 3}
            textAnchor="middle"
            fontSize="10.5"
            fill="#454563"
          >
            Time (s)
          </text>
          <text
            x={12}
            y={padT + innerH / 2}
            textAnchor="middle"
            fontSize="10.5"
            fill="#454563"
            transform={`rotate(-90 12 ${padT + innerH / 2})`}
          >
            [C] (mol/L)
          </text>
        </svg>
        <div className="kinetics-legend">
          {sim.series.map((s) => {
            const latest =
              s.points.filter((pt) => pt.t <= cursorT + 1e-6).at(-1) ??
              s.points[0];
            return (
              <span key={s.name}>
                <i style={{ background: s.color }} />
                {s.name}: {latest.c.toFixed(3)} M
              </span>
            );
          })}
        </div>
      </div>

      <div className="quick export-row">
        <button
          type="button"
          className="primary"
          style={{ width: "auto", margin: 0 }}
          onClick={() => {
            if (progress >= 0.99) setProgress(0);
            setPlaying((p) => !p);
          }}
        >
          {playing ? <Pause /> : <Play />}
          {playing ? "Pause clock" : "Run clock"}
        </button>
        <button
          type="button"
          onClick={() => {
            setPlaying(false);
            setProgress(0);
          }}
        >
          <RotateCcw />
          Reset t=0
        </button>
        {onApplyToVessel && (
          <button
            type="button"
            onClick={() =>
              onApplyToVessel({
                durationSec: sim.durationSec,
                catalyzed,
                microwave,
              })
            }
          >
            Apply to {selectedVessel.label}
          </button>
        )}
        <button
          type="button"
          onClick={() =>
            onRecord(
              `Kinetics (${sim.rxn.name}) at ${tempC} °C${catalyzed ? " + cat." : ""}${microwave ? " + MW" : ""} · k=${fmtRate(sim.k)}, t₁/₂=${sim.tHalf.toFixed(1)} s, conv=${sim.conversionPct.toFixed(1)}%`,
            )
          }
        >
          <NotebookPen />
          Record in notebook
        </button>
        <button type="button" onClick={exportCsv}>
          <Download />
          Export CSV
        </button>
        <button
          type="button"
          onClick={() =>
            downloadFile(
              `kinetics-${sim.rxn.id}.json`,
              JSON.stringify(sim, null, 2),
              "application/json",
            )
          }
        >
          <Download />
          Export JSON
        </button>
      </div>
    </section>
  );
}
