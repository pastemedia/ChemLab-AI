import { CalibrationPanel } from "../CalibrationPanel.tsx";
import {
  scales,
  readCalibration,
  calibrate,
  type Calibration,
} from "../../calibration.ts";
import { VESSEL_CATALOG } from "../../equipment.ts";
import React from "react";
import { ArrowRight, Network, Save } from "lucide-react";
import {
  add,
  bath,
  extractPhase,
  fmt,
  isBiphasic,
  library,
  solid,
  stockForm,
  transfer,
  usesMmol,
  vessel,
  type Vessel,
} from "../../chemistry.ts";
import { persist, start, type Lab } from "../../data.ts";
import { stockIds } from "../../graph.ts";
import type { Action } from "../../effects.ts";
import { ReactionResults, VesselStats } from "../InspectorPanel.tsx";
import { Bottle } from "../LibrarySidebar.tsx";

export type ActionModalsProps = {
  modal: string;
  lab: Lab;
  selectedId: number;
  selectedVessel: Vessel;
  selectedPh: number | null;
  sampleTint: string;
  reagentIndex: number;
  amountText: string;
  destinationId: number;
  meter: string;
  onClose: () => void;
  onCommit: (lab: Lab, replaceNotes?: boolean) => void;
  onEditLab: (
    updater: (targetVessel: Vessel, draftLab: Lab) => string,
    targetId?: number,
  ) => void;
  onRestoreLab: (lab: Lab) => void;
  onSelectVessel: (id: number) => void;
  onSetSelectedId: (id: number) => void;
  onSetAmountText: (value: string) => void;
  onSetDestinationId: (id: number) => void;
  onOpenGraph: (id: string) => void;
  onPlayEffect: (action: Action, sample?: Vessel) => void;
  onStopEffects: () => void;
  onShowToast: (message: string) => void;
  onResetView: () => void;
  onRecordAfter: (
    targetVessel: Vessel,
    draftLab: Lab,
    action: () => void,
    text: string,
    isSolidAdd: boolean,
  ) => string;
};

export function ActionModals({
  modal,
  lab,
  selectedId,
  selectedVessel,
  selectedPh,
  sampleTint,
  reagentIndex,
  amountText,
  destinationId,
  meter,
  onClose,
  onCommit,
  onEditLab,
  onRestoreLab,
  onSelectVessel,
  onSetSelectedId,
  onSetAmountText,
  onSetDestinationId,
  onOpenGraph,
  onPlayEffect,
  onStopEffects,
  onShowToast,
  onResetView,
  onRecordAfter,
}: ActionModalsProps) {
  const [profiles, update] = React.useState<Record<string, Calibration>>(() =>
    Object.fromEntries(
      ["ph", "temperature", "volume", "pipette", "burette"].map((k) => [
        k,
        readCalibration(scales[k]),
      ]),
    ),
  );
  function panel(key: string) {
    return (
      <CalibrationPanel
        key={key}
        scale={scales[key]}
        profile={profiles[key]}
        onChange={(c) => update({ ...profiles, [key]: c })}
      />
    );
  }
  const read = (key: string, n: number) =>
    calibrate(scales[key], profiles[key]).measure(n);
  const measurements =
    modal === "Measure"
      ? [
          read("volume", selectedVessel.ml) + " mL",
          read("temperature", selectedVessel.temp) + " °C",
          "pH " + (selectedPh === null ? "—" : fmt(read("ph", selectedPh))),
        ].join(" · ")
      : "";
  const [firstVessel, setFirst] = React.useState("Beaker");
  const selectedReagent = library[reagentIndex];
  const isSolidReagent = solid(reagentIndex);
  const isMmolReagent = usesMmol(reagentIndex);
  const unit = isMmolReagent ? "mmol" : "mL";
  const formLabel = stockForm(reagentIndex);
  const parsedAmount = Number(amountText);

  const quickPresets =
    modal === "Heat"
      ? [-5, 22, 60, 95]
      : modal === "Pour"
        ? [0.05, 1, 10, selectedVessel.ml]
        : isMmolReagent
          ? [1, 2, 5, 10]
          : [1, 10, 25, 50];

  const evalOpts = (draftLab: Lab) => ({
    deferSlowKinetics: draftLab.kineticsMode === "timed",
  });

  return (
    <>
      {modal === "Add chemical" && (
        <>
          <div className="dose">
            <Bottle color={selectedReagent[4]} />
            <div>
              <b>
                {selectedReagent[0]} · {selectedReagent[1]}
              </b>
              <p>
                {reagentIndex === 5
                  ? "Pure water"
                  : formLabel === "0.10 mol/L aqueous"
                    ? "0.10 mol/L solution"
                    : formLabel}
              </p>
            </div>
          </div>
          <p>
            <button
              type="button"
              onClick={() => onOpenGraph(stockIds[reagentIndex])}
            >
              <Network />
              Explore in ChemGraph
            </button>
            Into {selectedVessel.label} ·{" "}
            {fmt(selectedVessel.cap - selectedVessel.ml)} mL available
          </p>
          <p className="warn">
            Simulation only. Reagents can be corrosive or toxic. Never recreate
            mixtures outside a supervised lab.
          </p>
        </>
      )}

      {modal === "Pour" && (
        <>
          {panel(meter)}
          <p>
            {meter === "pipette"
              ? "Micropipette"
              : meter === "burette"
                ? "Burette"
                : "Volume"}{" "}
            reading · {fmt(read(meter, parsedAmount))} mL{" "}
            {parsedAmount > scales[meter].high
              ? "(outside calibrated range)"
              : ""}
          </p>
          <p>
            Transfer liquid from {selectedVessel.label}. Settled solids stay
            behind.
          </p>
          <select
            aria-label="Pour destination"
            value={destinationId}
            onChange={(event) => onSetDestinationId(Number(event.target.value))}
          >
            {lab.items
              .filter((item) => item !== selectedVessel)
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label} · {fmt(item.cap - item.ml)} mL free
                </option>
              ))}
          </select>
          {isBiphasic(selectedVessel) && (
            <div className="quick">
              {(["aqueous", "organic"] as const).map((phase) => (
                <button
                  key={phase}
                  type="button"
                  onClick={() =>
                    onEditLab((targetVessel, draftLab) => {
                      const destination = draftLab.items.find(
                        (item) => item.id === destinationId,
                      )!;
                      extractPhase(targetVessel, destination, phase);
                      onPlayEffect("Pour", destination);
                      onSetSelectedId(destination.id);
                      return `Extracted ${phase} layer from ${targetVessel.label} into ${destination.label}`;
                    })
                  }
                >
                  Extract {phase} layer
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {modal === "Filter" &&
        (() => {
          const dest = lab.items.find((item) => item.id === destinationId);
          const filtrateVolume = dest
            ? Math.min(selectedVessel.ml, dest.cap - dest.ml)
            : 0;
          return (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (!dest || filtrateVolume <= 0) return;
                onEditLab((targetVessel, draftLab) => {
                  const destination = draftLab.items.find(
                    (item) => item.id === destinationId,
                  )!;
                  const transferVolume = Math.min(
                    targetVessel.ml,
                    destination.cap - destination.ml,
                  );
                  const entryText = onRecordAfter(
                    destination,
                    draftLab,
                    () =>
                      transfer(
                        targetVessel,
                        destination,
                        transferVolume,
                        evalOpts(draftLab),
                      ),
                    "Filtered " +
                      fmt(transferVolume) +
                      " mL from " +
                      targetVessel.label +
                      " into " +
                      destination.label +
                      " (solids retained)",
                    false,
                  );
                  onSetSelectedId(destination.id);
                  return entryText;
                });
              }}
            >
              <p>
                Pass {selectedVessel.label} through filter paper to collect{" "}
                <strong>{fmt(filtrateVolume)} mL</strong> of liquid filtrate.
                Precipitates and insoluble solids stay behind in{" "}
                {selectedVessel.label}.
              </p>
              <select
                aria-label="Filtrate destination"
                value={destinationId}
                onChange={(event) =>
                  onSetDestinationId(Number(event.target.value))
                }
              >
                {lab.items
                  .filter((item) => item !== selectedVessel)
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label} · {fmt(item.cap - item.ml)} mL free
                    </option>
                  ))}
              </select>
              <button className="primary" disabled={filtrateVolume <= 0}>
                Filter into {dest?.label}
                <ArrowRight />
              </button>
            </form>
          );
        })()}

      {modal === "Heat" && (
        <p>
          Set the simulated bath temperature for {selectedVessel.label} (−20 to
          100 °C). Solutions exhibit freezing-point depression; use the
          Autoclave for pressurised heating up to 150 °C.
        </p>
      )}

      {["Pour", "Heat", "Add chemical"].includes(modal) && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onEditLab((targetVessel, draftLab) => {
              if (modal === "Add chemical") {
                return onRecordAfter(
                  targetVessel,
                  draftLab,
                  () =>
                    add(
                      targetVessel,
                      reagentIndex,
                      parsedAmount,
                      evalOpts(draftLab),
                    ),
                  "Added " +
                    parsedAmount +
                    " " +
                    unit +
                    " " +
                    selectedReagent[0] +
                    " to " +
                    targetVessel.label,
                  isSolidReagent,
                );
              }
              if (modal === "Heat") {
                const previousTemp = targetVessel.temp;
                bath(targetVessel, parsedAmount, false, evalOpts(draftLab));
                if (previousTemp !== parsedAmount) {
                  onPlayEffect(
                    parsedAmount > previousTemp ? "Heat" : "Cool",
                    targetVessel,
                  );
                } else {
                  onStopEffects();
                }
                return (
                  "Set " + targetVessel.label + " to " + parsedAmount + " °C"
                );
              }
              const destination = draftLab.items.find(
                (item) => item.id === destinationId,
              )!;
              const entryText = onRecordAfter(
                destination,
                draftLab,
                () =>
                  transfer(
                    targetVessel,
                    destination,
                    parsedAmount,
                    evalOpts(draftLab),
                  ),
                "Poured " +
                  parsedAmount +
                  " mL from " +
                  targetVessel.label +
                  " into " +
                  destination.label +
                  " · " +
                  meter +
                  " reading " +
                  fmt(read(meter, parsedAmount)) +
                  " mL",
                false,
              );
              onSetSelectedId(destination.id);
              return entryText;
            });
          }}
        >
          <h4 id="bench-amount-label">
            {modal === "Heat"
              ? "Temperature (°C)"
              : modal === "Pour"
                ? "Volume (mL)"
                : "Amount (" + unit + ")"}
          </h4>
          <input
            type="number"
            aria-labelledby="bench-amount-label"
            step="any"
            required
            min={modal === "Heat" ? -20 : 0.01}
            max={
              modal === "Heat"
                ? 100
                : modal === "Pour"
                  ? selectedVessel.ml
                  : isMmolReagent
                    ? 100
                    : selectedVessel.cap - selectedVessel.ml
            }
            value={amountText}
            onChange={(event) => onSetAmountText(event.target.value)}
          />
          <div className="quick">
            {quickPresets.map((preset, index) => (
              <button
                type="button"
                key={index}
                onClick={() => onSetAmountText(String(preset))}
              >
                {modal === "Pour" && index === 3 ? "All" : preset}
              </button>
            ))}
          </div>
          <button className="primary">
            {modal === "Pour"
              ? "Pour into " +
                lab.items.find((item) => item.id === destinationId)?.label
              : modal === "Heat"
                ? "Set temperature"
                : "Add to " + selectedVessel.label}
            <ArrowRight />
          </button>
        </form>
      )}

      {modal === "Measure" && (
        <>
          <h3>{selectedVessel.label}</h3>
          {["temperature", "volume", "ph"].map(panel)}
          <p>Calibrated readings · {measurements}</p>
          <VesselStats
            vessel={selectedVessel}
            phValue={selectedPh}
            sampleTint={sampleTint}
            kineticsMode={lab.kineticsMode}
            onOpenGraph={onOpenGraph}
          />
          <p>
            Approximate solution mass {fmt(selectedVessel.ml)} g at 1 g/mL,
            excluding solids.
          </p>
          <p>
            pH uses a Davies-corrected charge balance with temperature-dependent
            water ionisation. Acid and metal hydrolysis constants are
            approximate; coupled saturation indices appear in pH &amp;
            Conductivity.
          </p>
          <ReactionResults vessel={selectedVessel} onOpenGraph={onOpenGraph} />
          <button
            className="primary"
            onClick={() =>
              onEditLab(
                (targetVessel) =>
                  targetVessel.label +
                  " · " +
                  measurements +
                  " · virtual calibration " +
                  ["temperature", "volume", "ph"]
                    .map((k) => k + " " + profiles[k].date)
                    .join(", "),
              )
            }
          >
            Record in notebook
          </button>
        </>
      )}

      {modal === "Clear" && (
        <>
          <p>Clear the contents of {selectedVessel.label}?</p>
          <button
            className="primary"
            onClick={() =>
              onEditLab((targetVessel) => {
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
                return "Emptied " + targetVessel.label;
              })
            }
          >
            Empty vessel
          </button>
          {lab.items.length > 1 && (
            <button
              onClick={() =>
                onEditLab((targetVessel, draftLab) => {
                  draftLab.items = draftLab.items.filter(
                    (item) => item !== targetVessel,
                  );
                  onSelectVessel(draftLab.items[0].id);
                  return "Removed " + targetVessel.label;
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
            Replace the current bench and notebook. You can undo this action.
          </p>
          <label>
            First vessel
            <select
              value={firstVessel}
              onChange={(e) => setFirst(e.target.value)}
            >
              {VESSEL_CATALOG.map((v) => (
                <option key={v.type} value={v.type}>
                  {v.type} · {v.cap} mL
                </option>
              ))}
            </select>
          </label>
          <button
            className="primary"
            onClick={() => {
              const next = {
                ...start(true),
                items: [vessel(firstVessel, 0, 0, 0.75)],
                next: 1,
                customReagents: lab.customReagents,
              };
              onCommit(next);
              onStopEffects();
              onSelectVessel(0);
              onClose();
              onResetView();
            }}
          >
            Start with one vessel
          </button>
          {["Empty glassware", "Restore sample solutions"].map(
            (label, index) => (
              <button
                key={label}
                className=""
                onClick={() => {
                  const nextLab = {
                    ...start(!index),
                    customReagents: lab.customReagents,
                  };
                  onCommit(nextLab);
                  onStopEffects();
                  onSelectVessel(0);
                  onClose();
                  onResetView();
                }}
              >
                {label}
              </button>
            ),
          )}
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
              persist("snapshot", { ...lab, selected: selectedId })
                .then(() => {
                  onClose();
                  onShowToast("Lab saved");
                })
                .catch(() => onShowToast("Could not save"))
            }
          >
            <Save />
            Save snapshot
          </button>
          <button
            onClick={() =>
              persist("snapshot")
                .then((saved) => {
                  if (saved) {
                    onCommit(saved);
                    onRestoreLab(saved);
                    onClose();
                  } else {
                    onShowToast("No snapshot saved yet");
                  }
                })
                .catch(() => onShowToast("Unable to load"))
            }
          >
            Open saved snapshot
          </button>
        </>
      )}
    </>
  );
}
