import React, { useState } from "react";
import { Network, NotebookPen, Trash2 } from "lucide-react";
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
import { analyzeWithInstrument } from "../instruments.ts";
import type { Lab } from "../data.ts";
import type { Action } from "../effects.ts";

const DRY_SOLVENTS = ["Ethanol", "Methanol", "Acetone", "Benzene"];

export function InstrumentModal({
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

  const report = analyzeWithInstrument(instrumentId, selectedVessel, lab.items);

  return (
    <section className="instrument">
      <p>{report.subtitle}</p>
      <div className="instrument-metrics">
        {report.metrics.map((metric) => (
          <div key={metric.label}>
            <span>{metric.label}</span>
            <strong>{metric.value}</strong>
          </div>
        ))}
      </div>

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
              const index = library.findIndex((row) => row[1] === solventName);
              if (index < 0) {
                onShowToast("Solvent unavailable.");
                return;
              }
              const volume = Math.min(25, selectedVessel.cap - selectedVessel.ml);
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
                onPlayEffect("Stir", targetVessel);
                return `${report.title}: purged ${targetVessel.label} with Ar`;
              })
            }
          >
            Purge with Ar
          </button>
          <button type="button" onClick={() => onAddEquipment("Schlenk flask")}>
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
              bath(targetVessel, 95);
              onPlayEffect("Heat", targetVessel);
              return `Autoclave heated ${targetVessel.label} to 95 °C`;
            })
          }
        >
          Run at 95 °C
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
          disabled={selectedVessel.ml <= 0 && !Object.keys(selectedVessel.q).length}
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

      <div className="quick">
        <button
          type="button"
          onClick={() =>
            onEditLab(() => report.logSummary)
          }
        >
          <NotebookPen />
          Record in notebook
        </button>
        {["nmr", "ftir", "ms"].includes(instrumentId) && (
          <button
            type="button"
            onClick={() => onOpenGraph("stock:CuSO₄")}
          >
            <Network />
            Open ChemGraph
          </button>
        )}
      </div>
    </section>
  );
}
