import React, { useEffect, useRef, useState } from "react";
import { ArrowRight, Copy, Download, Network, Printer, Save, X } from "lucide-react";
import {
  add,
  bath,
  extractPhase,
  fmt,
  isBiphasic,
  library,
  nameOf,
  ph,
  solid,
  stockForm,
  transfer,
  usesMmol,
  vessel,
  type Vessel,
} from "../chemistry.ts";
import { persist, start, type Lab } from "../data.ts";
import { stockIds } from "../graph.ts";
import { EQUIPMENT_ITEMS } from "../equipment.ts";
import { createUnknownLab, gradeUnknown, type UnknownMode } from "../unknowns.ts";
import type { Action } from "../effects.ts";
import { Assistant } from "./Assistant.tsx";
import { Explorer } from "./Explorer.tsx";
import { InstrumentModal } from "./InstrumentModal.tsx";
import { KineticsModal } from "./KineticsModal.tsx";
import {
  LabLog,
  ReactionResults,
  VesselStats,
} from "./InspectorPanel.tsx";
import { MolecularView } from "./MolecularView.tsx";
import { PeriodicTable } from "./PeriodicTable.tsx";
import { Bottle } from "./LibrarySidebar.tsx";

const CHALLENGES = [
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
] as const;

const WIDE_MODALS = new Set([
  "Periodic Table",
  "ChemGraph",
  "Lab tutor",
  "Instrument",
  "Kinetics",
  "Challenges",
]);

export function LabModals({
  modal,
  activeInstrumentId,
  lab,
  selectedId,
  selectedVessel,
  selectedPh,
  sampleTint,
  reagentIndex,
  amountText,
  destinationId,
  graphNodeId,
  toast,
  onClose,
  onSetLab,
  onCommit,
  onEditLab,
  onAddEquipment,
  onRestoreLab,
  onSelectVessel,
  onSetSelectedId,
  onSetAmountText,
  onSetDestinationId,
  onOpenGraph,
  onDispense,
  onPlayEffect,
  onStopEffects,
  onShowToast,
  onResetView,
  onRecordAfter,
}: {
  modal: string;
  activeInstrumentId: string;
  lab: Lab;
  selectedId: number;
  selectedVessel: Vessel;
  selectedPh: number | null;
  sampleTint: string;
  reagentIndex: number;
  amountText: string;
  destinationId: number;
  graphNodeId: string;
  toast: string;
  onClose: () => void;
  onSetLab: (lab: Lab) => void;
  onCommit: (lab: Lab, replaceNotes?: boolean) => void;
  onEditLab: (
    updater: (targetVessel: Vessel, draftLab: Lab) => string,
    targetId?: number,
  ) => void;
  onAddEquipment: (type: string) => void;
  onRestoreLab: (lab: Lab) => void;
  onSelectVessel: (id: number) => void;
  onSetSelectedId: (id: number) => void;
  onSetAmountText: (value: string) => void;
  onSetDestinationId: (id: number) => void;
  onOpenGraph: (id: string) => void;
  onDispense: (reagentIndex: number) => void;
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
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [unknownAnswer, setUnknownAnswer] = useState("");
  const [unknownSeedInput, setUnknownSeedInput] = useState("");

  useEffect(() => {
    if (modal) dialogRef.current?.showModal();
    else dialogRef.current?.close();
  }, [modal]);

  useEffect(() => {
    setUnknownAnswer(lab.assignment?.choices?.[0] ?? "");
  }, [lab.assignment?.mode, lab.assignment?.seed]);

  const selectedReagent = library[reagentIndex];
  const isSolidReagent = solid(reagentIndex);
  const isMmolReagent = usesMmol(reagentIndex);
  const unit = isMmolReagent ? "mmol" : "mL";
  const formLabel = stockForm(reagentIndex);
  const parsedAmount = Number(amountText);
  const dialogHeading =
    modal === "Instrument"
      ? (EQUIPMENT_ITEMS.find((item) => item.id === activeInstrumentId)?.name ??
        "Instrument")
      : modal === "Kinetics"
        ? "Kinetics & Rate Simulator"
        : modal;

  const quickPresets =
    modal === "Heat"
      ? [-5, 22, 60, 95]
      : modal === "Pour"
        ? [0.05, 1, 10, selectedVessel.ml]
        : isMmolReagent
          ? [1, 2, 5, 10]
          : [1, 10, 25, 50];

  return (
    <dialog
      ref={dialogRef}
      className={WIDE_MODALS.has(modal) ? "wide" : ""}
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
    >
      <div className="inside">
        <div className="between">
          <h2>{dialogHeading}</h2>
          <button aria-label="Close" onClick={onClose}>
            <X />
          </button>
        </div>

        {modal === "Instrument" && (
          <InstrumentModal
            key={activeInstrumentId + ":" + selectedVessel.id}
            instrumentId={activeInstrumentId}
            lab={lab}
            selectedVessel={selectedVessel}
            onEditLab={onEditLab}
            onAddEquipment={onAddEquipment}
            onOpenGraph={onOpenGraph}
            onPlayEffect={onPlayEffect}
            onStopEffects={onStopEffects}
            onShowToast={onShowToast}
          />
        )}

        {modal === "Kinetics" && (
          <KineticsModal
            key={selectedVessel.id}
            selectedVessel={selectedVessel}
            onRecord={(summary) => onEditLab(() => summary)}
          />
        )}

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
              Simulation only. Reagents can be corrosive or toxic. Never
              recreate mixtures outside a supervised lab.
            </p>
          </>
        )}

        {modal === "Pour" && (
          <>
            <p>
              Transfer liquid from {selectedVessel.label}. Settled solids stay
              behind.
            </p>
            <select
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

        {modal === "Filter" && (() => {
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
                    () => transfer(targetVessel, destination, transferVolume),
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
            Set the simulated bath temperature for {selectedVessel.label} (−20
            to 100 °C). Solutions exhibit freezing-point depression; use the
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
                    () => add(targetVessel, reagentIndex, parsedAmount),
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
                  bath(targetVessel, parsedAmount);
                  if (previousTemp !== parsedAmount) {
                    onPlayEffect(
                      parsedAmount > previousTemp ? "Heat" : "Cool",
                      targetVessel,
                    );
                  } else {
                    onStopEffects();
                  }
                  return "Set " + targetVessel.label + " to " + parsedAmount + " °C";
                }
                const destination = draftLab.items.find(
                  (item) => item.id === destinationId,
                )!;
                const entryText = onRecordAfter(
                  destination,
                  draftLab,
                  () => transfer(targetVessel, destination, parsedAmount),
                  "Poured " +
                    parsedAmount +
                    " mL from " +
                    targetVessel.label +
                    " into " +
                    destination.label,
                  false,
                );
                onSetSelectedId(destination.id);
                return entryText;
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
            <VesselStats
              vessel={selectedVessel}
              phValue={selectedPh}
              sampleTint={sampleTint}
              onOpenGraph={onOpenGraph}
            />
            <p>
              Approximate solution mass {fmt(selectedVessel.ml)} g at 1 g/mL,
              excluding solids.
            </p>
            <p>
              pH uses an ideal charge balance with temperature-dependent water
              ionisation. Acid and metal constants are approximate. Solid
              equilibria are calculated separately.
            </p>
            <ReactionResults
              vessel={selectedVessel}
              onOpenGraph={onOpenGraph}
            />
            <button
              className="primary"
              onClick={() =>
                onEditLab(
                  (targetVessel) =>
                    targetVessel.label +
                    " · " +
                    fmt(targetVessel.ml) +
                    " mL · " +
                    targetVessel.temp.toFixed(1) +
                    " °C · pH " +
                    (selectedPh?.toFixed(1) ?? "—"),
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
            {["Empty glassware", "Restore sample solutions"].map(
              (label, index) => (
                <button
                  key={label}
                  className={index ? "" : "primary"}
                  onClick={() => {
                    const nextLab = start(!index);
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

        {modal === "Periodic Table" && <PeriodicTable go={onOpenGraph} />}
        {modal === "ChemGraph" && (
          <Explorer initial={graphNodeId} dose={onDispense} />
        )}
        {modal === "Lab tutor" && (
          <Assistant
            key={selectedVessel.id}
            v={selectedVessel}
            go={onOpenGraph}
          />
        )}

        {modal === "Notebook" && (
          <>
            <textarea
              placeholder="Write your observations..."
              value={lab.notes}
              onChange={(event) =>
                onSetLab({ ...lab, notes: event.target.value })
              }
            />
            <div className="print">{lab.notes}</div>
            <div className="quick export-row">
              <button className="primary" onClick={() => window.print()}>
                <Printer />
                Print report
              </button>
              <button
                type="button"
                onClick={() => {
                  const hasMystery = lab.items.some((item) => item.mystery);
                  const exportData = hasMystery
                    ? {
                        ...lab,
                        assignment: lab.assignment
                          ? { ...lab.assignment, answer: "[hidden]" }
                          : null,
                        items: lab.items.map((item) =>
                          item.mystery ? { ...item, q: {}, steps: [] } : item,
                        ),
                      }
                    : lab;
                  const blob = new Blob([JSON.stringify(exportData, null, 2)], {
                    type: "application/json",
                  });
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement("a");
                  link.href = url;
                  link.download = "chemlab-notebook.json";
                  link.click();
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                }}
              >
                <Download />
                Export JSON
              </button>
              <button
                type="button"
                onClick={() => {
                  const esc = (s: string) => `"${String(s).replace(/"/g, '""')}"`;
                  const rows = [
                    "Vessel,Type,Volume_mL,Temp_C,pH,Atmosphere,Contents",
                    ...lab.items.map((item) =>
                      [
                        item.label,
                        item.type,
                        item.ml,
                        item.temp.toFixed(2),
                        ph(item)?.toFixed(3) ?? "",
                        item.atmosphere,
                        item.mystery
                          ? "Mystery sample"
                          : Object.entries(item.q)
                              .map(([id, n]) => `${nameOf(id)}:${fmt(n)}mmol`)
                              .join("; "),
                      ]
                        .map((v) => esc(String(v)))
                        .join(","),
                    ),
                    "",
                    "Log",
                    ...lab.log.map((entry) => esc(entry)),
                  ];
                  const blob = new Blob([rows.join("\n")], {
                    type: "text/csv;charset=utf-8",
                  });
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement("a");
                  link.href = url;
                  link.download = "chemlab-notebook.csv";
                  link.click();
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                }}
              >
                <Download />
                Export CSV
              </button>
            </div>
            {lab.items.map((item) => (
              <article key={item.id}>
                <b>
                  {item.label} · {fmt(item.ml)} mL · {item.temp.toFixed(1)} °C ·
                  pH {ph(item)?.toFixed(1) ?? "—"}
                </b>
                <p>
                  {item.mystery
                    ? "Mystery sample (hidden until revealed)"
                    : Object.entries(item.q)
                        .map(([id, amount]) => nameOf(id) + " " + fmt(amount) + " mmol")
                        .join(", ")}
                </p>
                <ReactionResults vessel={item} onOpenGraph={onOpenGraph} />
              </article>
            ))}
            <h3>Lab history</h3>
            <LabLog entries={lab.log} />
          </>
        )}

        {modal === "Challenges" && (
          <>
            <section className="unknown-panel">
              <h3>Autograded Unknown Labs</h3>
              <p>
                Launch a deterministic randomised mystery lab. Share the link so
                every student receives the exact same unknown seed.
              </p>
              <div className="quick export-row">
                {(
                  [
                    ["titration", "Unknown Acid Titration"],
                    ["cation", "Qualitative Cation ID"],
                    ["organic", "Unknown Organic ID"],
                  ] as [UnknownMode, string][]
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    className={lab.assignment?.mode === mode ? "active-mode" : ""}
                    onClick={() => {
                      const parsed = Number(unknownSeedInput.trim());
                      const seed =
                        Number.isInteger(parsed) && parsed > 0
                          ? parsed
                          : undefined;
                      const nextLab = createUnknownLab(mode, seed);
                      onCommit(nextLab);
                      onRestoreLab(nextLab);
                      onShowToast(`Started ${label} (seed #${nextLab.assignment?.seed})`);
                    }}
                  >
                    {label}
                  </button>
                ))}
                <input
                  aria-label="Optional seed"
                  placeholder="Seed (optional)"
                  value={unknownSeedInput}
                  onChange={(event) => setUnknownSeedInput(event.target.value)}
                  style={{ maxWidth: 140 }}
                />
              </div>

              {lab.assignment && (() => {
                const assignment = lab.assignment;
                const shareUrl = `${window.location.origin}${window.location.pathname}?unknown=${assignment.mode}&seed=${assignment.seed}`;
                return (
                  <div className="unknown-active">
                    <p>
                      <b>Active:</b> {assignment.prompt}
                    </p>
                    <form
                      className="unknown-form"
                      onSubmit={(event) => {
                        event.preventDefault();
                        const graded = gradeUnknown(assignment, unknownAnswer);
                        onSetLab({
                          ...lab,
                          assignment: graded,
                          log: [
                            `${graded.passed ? "✓" : "✗"} ${lab.challenge} (${graded.submitted})`,
                            ...lab.log,
                          ],
                        });
                      }}
                    >
                      {assignment.mode === "titration" ? (
                        <input
                          aria-label="Submitted molarity (mol/L)"
                          type="number"
                          step="any"
                          min="0.001"
                          placeholder="Enter mol/L (e.g. 0.1120)"
                          value={unknownAnswer}
                          onChange={(event) => setUnknownAnswer(event.target.value)}
                          required
                        />
                      ) : (
                        <select
                          aria-label="Identify unknown"
                          value={unknownAnswer}
                          onChange={(event) => setUnknownAnswer(event.target.value)}
                        >
                          {(assignment.choices ?? []).map((choice) => (
                            <option key={choice} value={choice}>
                              {choice}
                            </option>
                          ))}
                        </select>
                      )}
                      <button className="primary" type="submit">
                        Submit answer
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onSetLab({
                            ...lab,
                            items: lab.items.map((item) => ({
                              ...item,
                              mystery: false,
                            })),
                          });
                          onShowToast(`Revealed: ${assignment.answer}${assignment.unit ? " " + assignment.unit : ""}`);
                        }}
                      >
                        Reveal sample
                      </button>
                    </form>
                    {assignment.graded && assignment.feedback && (
                      <p className={assignment.passed ? "grade-pass" : "grade-fail"}>
                        {assignment.feedback}
                      </p>
                    )}
                    <div className="share-url">
                      <code>{shareUrl}</code>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(shareUrl).catch(() => {});
                          onShowToast("Assignment link copied");
                        }}
                      >
                        <Copy size={14} />
                        Copy link
                      </button>
                    </div>
                  </div>
                );
              })()}
            </section>

            <h3>Guided Sandbox Challenges</h3>
            <p>Pick an optional goal. Your current bench stays in place.</p>
            {CHALLENGES.map(([title, description, hint]) => (
              <article key={title}>
                <b>{title}</b>
                <p>{description}</p>
                <details>
                  <summary>Hint</summary>
                  {hint}
                </details>
                <button
                  className="primary"
                  onClick={() => {
                    onSetLab({
                      ...lab,
                      challenge: lab.challenge === title ? "" : title,
                    });
                    onClose();
                  }}
                >
                  {lab.challenge === title ? "End challenge" : "Try challenge"}
                </button>
              </article>
            ))}
          </>
        )}

        {modal === "Molecular view" && (
          <MolecularView vessel={selectedVessel} onOpenGraph={onOpenGraph} />
        )}

        {modal === "Lab guide" && (
          <>
            <p>
              Select glassware, then choose a chemical. Drag glassware to move
              it, or drag the bench to rotate. Use Pour to transfer a sample and
              Measure to log a reading.
            </p>
            <p>
              Try pouring Flask B into Beaker A to form a blue precipitate.
              Reset for empty glassware.
            </p>
            <p>
              Alchemist Engine uses net ionic equations. See Show calculation
              for masses, then click a product to open ChemGraph. Solutions mix
              instantly. Salt hydrolysis, complex formation, slow reactions, gas
              pressure and many redox reactions are omitted or approximated.
              Bottle colours are category cues. No visible change does not
              establish safety.
            </p>
          </>
        )}

        {toast && <p role="status">{toast}</p>}
      </div>
    </dialog>
  );
}
