import React from "react";
import {
  Activity,
  Atom,
  Beaker,
  ChevronDown,
  ChevronRight,
  Cylinder,
  Droplets,
  FlaskConical,
  FlaskRound,
  Funnel,
  History,
  Milk,
  PanelRightClose,
  TestTube,
  Thermometer,
  X,
} from "lucide-react";
import { AlchemistEngine } from "../engine.ts";
import { records } from "../graph.ts";
import { fmt, isBiphasic, nameOf, type Vessel } from "../chemistry.ts";
import { hasBenchKineticsReactants } from "../kinetics.ts";
import { checkIncompatibilities } from "../safety.ts";
import type { Lab } from "../data.ts";
import { Calculation } from "./Explorer.tsx";

export function VesselStats({
  vessel,
  phValue,
  sampleTint,
  kineticsMode,
  onAdvanceKinetics,
  onOpenSafety,
  onOpenGraph,
}: {
  vessel: Vessel;
  phValue: number | null;
  sampleTint: string;
  kineticsMode?: "instant" | "timed";
  onAdvanceKinetics?: (dtSec: number) => void;
  onOpenSafety?: () => void;
  onOpenGraph: (id: string) => void;
}) {
  const entries = Object.entries(vessel.q);
  const biphasic = isBiphasic(vessel);
  const showKineticsBadge =
    kineticsMode === "timed" || (vessel.elapsedSec || 0) > 0;
  const canStepKinetics =
    Boolean(onAdvanceKinetics) &&
    !vessel.frozen &&
    vessel.ml > 0 &&
    hasBenchKineticsReactants(vessel).length > 0;
  const severeAlerts = vessel.mystery
    ? []
    : checkIncompatibilities(Object.keys(vessel.q), vessel.ml > 0).filter(
        (a) => a.severity === "critical" || a.severity === "high",
      );
  return (
    <>
      <div className="stats">
        <div>
          <Droplets color="#4195fb" />
          Volume
          <strong>
            {fmt(vessel.ml)} <small>mL</small>
          </strong>
        </div>
        <div>
          <Thermometer color="#ff795c" />
          Temp.
          <strong>
            {vessel.temp.toFixed(1)} <small>°C</small>
          </strong>
        </div>
      </div>
      {(vessel.atmosphere !== "air" ||
        biphasic ||
        vessel.mystery ||
        showKineticsBadge) && (
        <div className="badge-meta">
          {vessel.mystery && <span>Mystery unknown</span>}
          {vessel.atmosphere !== "air" && (
            <span>{vessel.atmosphere === "N2" ? "N₂" : "Ar"} atmosphere</span>
          )}
          {biphasic && <span>Biphasic aq/org</span>}
          {showKineticsBadge && (
            <span>
              Timed kinetics · t = {Math.round(vessel.elapsedSec || 0)}s
            </span>
          )}
        </div>
      )}
      {severeAlerts.length > 0 && onOpenSafety && (
        <button type="button" className="hazard-pill" onClick={onOpenSafety}>
          ⚠ {severeAlerts.length} reactivity warning(s) · View GHS
        </button>
      )}
      {canStepKinetics && (
        <button
          type="button"
          className="line"
          onClick={() => onAdvanceKinetics?.(30)}
        >
          Advance reaction clock <small>+30 s</small>
        </button>
      )}
      <div className="between">
        <b>pH level</b>
        <strong>{phValue?.toFixed(1) ?? "—"}</strong>
      </div>
      <div className="rainbow">
        {phValue != null && (
          <i
            style={{
              left: Math.min(100, Math.max(0, (phValue / 14) * 100)) + "%",
            }}
          />
        )}
      </div>
      <div className="between muted">
        <span>0</span>
        <span>7</span>
        <span>14</span>
      </div>
      <h4>Contents</h4>
      {vessel.mystery ? (
        <p>
          Mystery sample — analyse with reagents, pH meter, NMR, FTIR, UV-Vis,
          or MS.
        </p>
      ) : (
        <>
          {vessel.ml > 0 && (
            <button className="line" onClick={() => onOpenGraph("H2O")}>
              <i style={{ background: "#aad9fd" }} />
              {vessel.frozen ? "Ice" : "Water"} <small>Solvent</small>
            </button>
          )}
          {entries.map(([id, amount]) => (
            <button
              className="line"
              title={
                vessel.ml && !id.endsWith("_s")
                  ? fmt(amount / vessel.ml) + " mol/L"
                  : nameOf(id)
              }
              key={id}
              disabled={!records.has(id)}
              onClick={() => onOpenGraph(id)}
            >
              <i style={{ background: sampleTint }} />
              {nameOf(id)} <small>{fmt(amount)} mmol</small>
            </button>
          ))}
          {!entries.length && !vessel.ml && <p>Empty vessel</p>}
        </>
      )}
    </>
  );
}

export function ReactionResults({
  vessel,
  onOpenGraph,
}: {
  vessel: Vessel;
  onOpenGraph: (id: string) => void;
}) {
  return (
    <>
      {vessel.events.length ? (
        vessel.events.map((event, index) => {
          const step = vessel.steps?.[index];
          const [title, equation, explanation] = step
            ? [step.kind, step.equation, AlchemistEngine.explain(step)]
            : event.split("|");
          return (
            <article key={index}>
              <b>{title}</b>
              <h3>{equation}</h3>
              {explanation}
              {!vessel.mystery && vessel.steps?.[index] && (
                <Calculation step={vessel.steps[index]} go={onOpenGraph} />
              )}
            </article>
          );
        })
      ) : (
        <p>{vessel.last}</p>
      )}
      {vessel.notes?.map((note) => (
        <p key={note}>{note}</p>
      ))}
      {vessel.warning && <p className="warn">{vessel.warning}</p>}
    </>
  );
}

export function LabLog({ entries }: { entries: string[] }) {
  return (
    <>
      {entries.map((entry, index) => (
        <div className="entry" key={index}>
          <i />
          {entry}
        </div>
      ))}
    </>
  );
}

export function InspectorPanel({
  lab,
  selectedVessel,
  phValue,
  sampleTint,
  isSmallScreen,
  onClose,
  onSelectVessel,
  onOpenGraph,
  onOpenMolecularView,
  onOpenNotebook,
  onAdvanceKinetics,
  onOpenSafety,
}: {
  lab: Lab;
  selectedVessel: Vessel;
  phValue: number | null;
  sampleTint: string;
  isSmallScreen: boolean;
  onClose: () => void;
  onSelectVessel: (id: number) => void;
  onOpenGraph: (id: string) => void;
  onOpenMolecularView: () => void;
  onOpenNotebook: () => void;
  onAdvanceKinetics?: (dtSec: number) => void;
  onOpenSafety?: () => void;
}) {
  const showResults =
    selectedVessel.events.length > 0 ||
    selectedVessel.status === "unknown" ||
    (selectedVessel.status === "unchanged" &&
      selectedVessel.last !== "Ready for a reagent");

  return (
    <aside className="right">
      <section className="panel">
        <div className="heading">
          <Activity />
          Inspector
          <button title="Close inspector" onClick={onClose}>
            {isSmallScreen ? <X /> : <PanelRightClose />}
          </button>
        </div>
        <label className="vessel">
          {selectedVessel.type === "Flask" ||
          selectedVessel.type === "Volumetric flask" ||
          selectedVessel.type === "Büchner flask" ? (
            <FlaskConical />
          ) : selectedVessel.type === "Round-bottom flask" ||
            selectedVessel.type === "Florence flask" ||
            selectedVessel.type === "Schlenk flask" ||
            selectedVessel.type === "Condenser setup" ? (
            <FlaskRound />
          ) : selectedVessel.type === "Separatory funnel" ? (
            <Funnel />
          ) : selectedVessel.type === "Test tube" ||
            selectedVessel.type === "Burette" ||
            selectedVessel.type === "Sample vial" ||
            selectedVessel.type === "Chromatography column" ? (
            <TestTube />
          ) : selectedVessel.type === "Cylinder" ? (
            <Cylinder />
          ) : selectedVessel.type === "Reagent bottle" ? (
            <Milk />
          ) : (
            <Beaker />
          )}
          {selectedVessel.label}
          <ChevronDown />
          <select
            aria-label="Selected vessel"
            value={selectedVessel.id}
            onChange={(event) => onSelectVessel(+event.target.value)}
          >
            {lab.items.map((item) => (
              <option value={item.id} key={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        {showResults && (
          <>
            <h4>Alchemist Engine</h4>
            <ReactionResults
              vessel={selectedVessel}
              onOpenGraph={onOpenGraph}
            />
          </>
        )}
        <VesselStats
          vessel={selectedVessel}
          phValue={phValue}
          sampleTint={sampleTint}
          kineticsMode={lab.kineticsMode}
          onAdvanceKinetics={onAdvanceKinetics}
          onOpenSafety={onOpenSafety}
          onOpenGraph={onOpenGraph}
        />
        <button className="molecule" onClick={onOpenMolecularView}>
          <Atom />
          Molecular view
          <ChevronRight />
        </button>
        {!selectedVessel.events.length &&
          selectedVessel.status !== "unknown" &&
          selectedVessel.status !== "unchanged" &&
          selectedVessel.warning && (
            <p className="warn">{selectedVessel.warning}</p>
          )}
      </section>
      <section className="panel history">
        <div className="heading">
          <History />
          Lab history
          <button title="Full history" onClick={onOpenNotebook}>
            <ChevronRight />
          </button>
        </div>
        <LabLog entries={lab.log} />
      </section>
    </aside>
  );
}
