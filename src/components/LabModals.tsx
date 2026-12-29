import type { TutorConnection } from "../tutorModel.ts";
import type { CompoundDraft } from "../compoundData.ts";
import React, { useEffect, useRef } from "react";
import { X } from "lucide-react";
import type { Vessel } from "../chemistry.ts";
import type { Lab } from "../data.ts";
import { EQUIPMENT_ITEMS } from "../equipment.ts";
import type { Action } from "../effects.ts";
import { stepBenchKinetics } from "../kinetics.ts";
import { ActionModals } from "./modals/ActionModals.tsx";
import { ChallengesModal } from "./modals/ChallengesModal.tsx";
import { LabGuideModal } from "./modals/LabGuideModal.tsx";
import { NotebookModal } from "./modals/NotebookModal.tsx";

const Assistant = React.lazy(() =>
  import("./Assistant.tsx").then((m) => ({ default: m.Assistant })),
);
const Explorer = React.lazy(() =>
  import("./Explorer.tsx").then((m) => ({ default: m.Explorer })),
);
const InstrumentModal = React.lazy(() =>
  import("./InstrumentModal.tsx").then((m) => ({ default: m.InstrumentModal })),
);
const KineticsModal = React.lazy(() =>
  import("./KineticsModal.tsx").then((m) => ({ default: m.KineticsModal })),
);
const MolecularView = React.lazy(() =>
  import("./MolecularView.tsx").then((m) => ({ default: m.MolecularView })),
);
const PeriodicTable = React.lazy(() =>
  import("./PeriodicTable.tsx").then((m) => ({ default: m.PeriodicTable })),
);
const CustomReagentModal = React.lazy(() =>
  import("./modals/CustomReagentModal.tsx").then((m) => ({
    default: m.CustomReagentModal,
  })),
);
const DataAnalysisModal = React.lazy(() =>
  import("./modals/DataAnalysisModal.tsx").then((m) => ({
    default: m.DataAnalysisModal,
  })),
);
const SafetyModal = React.lazy(() =>
  import("./modals/SafetyModal.tsx").then((m) => ({ default: m.SafetyModal })),
);
const ElnModal = React.lazy(() =>
  import("./modals/ElnModal.tsx").then((m) => ({ default: m.ElnModal })),
);

const Experiment = React.lazy(() => import("./Experiment.tsx"));
const WIDE_MODALS = new Set([
  "Experiment",
  "Periodic Table",
  "ChemGraph",
  "PubChem",
  "Lab tutor",
  "Instrument",
  "Kinetics",
  "Challenges",
  "CustomReagent",
  "DataAnalysis",
  "Safety",
  "ELN",
]);

const ACTION_MODALS = new Set([
  "Add chemical",
  "Pour",
  "Filter",
  "Heat",
  "Measure",
  "Clear",
  "Reset lab",
  "Save lab",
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
  meter,
  pubChemQuery,
  graphNodeId,
  toast,
  onClose,
  onOpenModal,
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
  meter: string;
  pubChemQuery: string;
  graphNodeId: string;
  toast: string;
  onClose: () => void;
  onOpenModal?: (modal: string) => void;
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
  const [connection, setConnection] = React.useState<TutorConnection>();
  const [draft, setDraft] = React.useState<CompoundDraft>();
  const [stockId, setStockId] = React.useState("");
  useEffect(() => {
    if (modal !== "CustomReagent") {
      setDraft(undefined);
      setStockId("");
    }
  }, [modal]);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (modal) dialogRef.current?.showModal();
    else dialogRef.current?.close();
  }, [modal]);

  const dialogHeading =
    modal === "Instrument"
      ? (EQUIPMENT_ITEMS.find((item) => item.id === activeInstrumentId)?.name ??
        "Instrument")
      : modal === "Kinetics"
        ? "Kinetics & Rate Simulator"
        : modal === "CustomReagent"
          ? "Custom Reagent & Recipe Builder"
          : modal === "DataAnalysis"
            ? "Data Analysis & Calibration"
            : modal === "Safety"
              ? "GHS Safety & Reactivity Matrix"
              : modal === "ELN"
                ? "ELN, Inventory & Batch SOP"
                : modal;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="lab-modal-title"
      className={WIDE_MODALS.has(modal) ? "wide" : ""}
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
    >
      <div className="inside">
        <div className="between">
          <h2 id="lab-modal-title">{dialogHeading}</h2>
          <button aria-label="Close" onClick={onClose}>
            <X />
          </button>
        </div>

        <React.Suspense fallback={<p role="status">Loading tool…</p>}>
          {modal === "Experiment" && (
            <Experiment
              choose={onSelectVessel}
              lab={lab}
              selected={selectedVessel}
              edit={onEditLab}
              play={onPlayEffect}
              restore={(next) => {
                onCommit(next);
                onRestoreLab(next);
              }}
            />
          )}
          {modal === "Instrument" && (
            <InstrumentModal
              key={activeInstrumentId + ":" + selectedVessel.id}
              onSelectVessel={onSelectVessel}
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
              kineticsMode={lab.kineticsMode}
              onToggleKineticsMode={(nextMode) => {
                onSetLab({ ...lab, kineticsMode: nextMode });
                onShowToast(
                  nextMode === "timed"
                    ? "Real-time bench kinetics enabled"
                    : "Instant equilibrium mode enabled",
                );
              }}
              onApplyToVessel={({ durationSec, catalyzed, microwave }) =>
                onEditLab((targetVessel) => {
                  const res = stepBenchKinetics(targetVessel, durationSec, {
                    catalyzed,
                    microwave,
                  });
                  if (!res.reactionsRun.length) {
                    return `No active kinetic reactants in ${targetVessel.label}`;
                  }
                  onShowToast(
                    `Advanced ${targetVessel.label} by ${durationSec} s`,
                  );
                  return `Stepped kinetics +${durationSec} s on ${targetVessel.label} (${res.reactionsRun.join(", ")})`;
                })
              }
              onRecord={(summary) => onEditLab(() => summary)}
            />
          )}

          {ACTION_MODALS.has(modal) && (
            <ActionModals
              modal={modal}
              lab={lab}
              selectedId={selectedId}
              selectedVessel={selectedVessel}
              selectedPh={selectedPh}
              sampleTint={sampleTint}
              reagentIndex={reagentIndex}
              amountText={amountText}
              destinationId={destinationId}
              meter={meter}
              onClose={onClose}
              onCommit={onCommit}
              onEditLab={onEditLab}
              onRestoreLab={onRestoreLab}
              onSelectVessel={onSelectVessel}
              onSetSelectedId={onSetSelectedId}
              onSetAmountText={onSetAmountText}
              onSetDestinationId={onSetDestinationId}
              onOpenGraph={onOpenGraph}
              onPlayEffect={onPlayEffect}
              onStopEffects={onStopEffects}
              onShowToast={onShowToast}
              onResetView={onResetView}
              onRecordAfter={onRecordAfter}
            />
          )}

          {modal === "Periodic Table" && <PeriodicTable go={onOpenGraph} />}
          {(modal === "ChemGraph" || modal === "PubChem") && (
            <Explorer
              connection={connection}
              onConnection={setConnection}
              privateSample={!!lab.assignment || !!selectedVessel.mystery}
              onlineQuery={modal === "PubChem" ? pubChemQuery : undefined}
              initial={graphNodeId}
              dose={onDispense}
              load={(data) => {
                setDraft(data);
                onOpenModal?.("CustomReagent");
              }}
              custom={(id) => {
                setStockId(id);
                onOpenModal?.("CustomReagent");
              }}
            />
          )}
          {modal === "Lab tutor" && (
            <Assistant
              connection={connection}
              onConnection={setConnection}
              privateSample={!!lab.assignment || !!selectedVessel.mystery}
              key={selectedVessel.id}
              v={selectedVessel}
              go={onOpenGraph}
            />
          )}

          {modal === "Notebook" && (
            <NotebookModal
              lab={lab}
              onSetLab={onSetLab}
              onOpenGraph={onOpenGraph}
              onOpenEln={onOpenModal ? () => onOpenModal("ELN") : undefined}
            />
          )}

          {modal === "CustomReagent" && (
            <CustomReagentModal
              draft={draft}
              stockId={stockId}
              graph={onOpenGraph}
              lab={lab}
              selectedVessel={selectedVessel}
              onSetLab={onSetLab}
              onEditLab={onEditLab}
              onShowToast={onShowToast}
            />
          )}

          {modal === "DataAnalysis" && (
            <DataAnalysisModal
              onRecord={(summary) => onEditLab(() => summary)}
            />
          )}

          {modal === "Safety" && (
            <SafetyModal lab={lab} selectedVessel={selectedVessel} />
          )}

          {modal === "ELN" && (
            <ElnModal
              lab={lab}
              onSetLab={onSetLab}
              onCommit={onCommit}
              onRestoreLab={onRestoreLab}
              onShowToast={onShowToast}
            />
          )}

          {modal === "Challenges" && (
            <ChallengesModal
              lab={lab}
              onSetLab={onSetLab}
              onCommit={onCommit}
              onRestoreLab={onRestoreLab}
              onClose={onClose}
              onShowToast={onShowToast}
            />
          )}

          {modal === "Molecular view" && (
            <MolecularView vessel={selectedVessel} onOpenGraph={onOpenGraph} />
          )}

          {modal === "Lab guide" && <LabGuideModal />}
        </React.Suspense>

        {toast && <p role="status">{toast}</p>}
      </div>
    </dialog>
  );
}
