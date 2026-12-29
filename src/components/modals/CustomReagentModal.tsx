import type { CompoundDraft } from "../../compoundData.ts";
import { inferImportedModel } from "../../importedChemistry.ts";
import React, { useMemo, useState } from "react";
import { FlaskConical, Plus, Trash2 } from "lucide-react";
import type { Vessel } from "../../chemistry.ts";
import {
  computeCustomMolarity,
  computePrepRecipe,
  createCustomReagent,
  dispenseCustomReagent,
  registerCustomReagent,
  type ConcentrationUnit,
  type CustomReagent,
} from "../../customReagents.ts";
import type { Lab } from "../../data.ts";
import { parseFormula } from "../../formula.ts";

export function CustomReagentModal({
  lab,
  draft,
  stockId,
  graph,
  selectedVessel,
  onSetLab,
  onEditLab,
  onShowToast,
}: {
  lab: Lab;
  draft?: CompoundDraft;
  stockId: string;
  graph: (id: string) => void;
  selectedVessel: Vessel;
  onSetLab: (lab: Lab) => void;
  onEditLab: (
    updater: (targetVessel: Vessel, draftLab: Lab) => string,
    targetId?: number,
  ) => void;
  onShowToast: (msg: string) => void;
}) {
  const [name, setName] = useState(draft?.name ?? "");
  const [formula, setFormula] = useState(draft?.formula ?? "");
  const [smiles, setSmiles] = useState(draft?.smiles ?? "");
  const [unit, setUnit] = useState<ConcentrationUnit>("M");
  const [concentration, setConcentration] = useState("0.10");
  const [density, setDensity] = useState("1.00");
  const [pkaText, setPkaText] = useState("");
  const [kspText, setKspText] = useState("");
  const [lotNumber, setLotNumber] = useState("");
  const [color, setColor] = useState("#7048ec");
  const [targetVol, setTargetVol] = useState("100");
  const [dispenseAmounts, setDispenseAmounts] = useState<
    Record<string, string>
  >({});
  const [error, setError] = useState("");

  const previewMass = useMemo(() => {
    if (!formula.trim()) return null;
    try {
      const parsed = parseFormula(formula);
      return `${parsed.mass.toFixed(3)} g/mol${parsed.charge ? ` (z=${parsed.charge > 0 ? "+" : ""}${parsed.charge})` : ""}`;
    } catch {
      return "Invalid formula";
    }
  }, [formula]);

  const previewRecipe = useMemo(() => {
    if (!name.trim() || !formula.trim()) return null;
    try {
      const pka = pkaText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .map(Number);
      const stock = createCustomReagent({
        properties:
          draft?.formula === formula && (draft.smiles ?? "") === smiles
            ? draft.properties
            : undefined,
        name,
        formula,
        smiles,
        unit,
        concentration: Number(concentration),
        density: Number(density),
        pka: pka.length ? pka : undefined,
        ksp: kspText.trim() ? Number(kspText) : undefined,
        color,
        lotNumber,
      });
      return {
        ...computePrepRecipe(stock, Math.max(0.1, Number(targetVol) || 100)),
        prediction: inferImportedModel(stock)?.reason,
      };
    } catch {
      return null;
    }
  }, [
    draft,
    name,
    formula,
    smiles,
    unit,
    concentration,
    density,
    pkaText,
    kspText,
    color,
    lotNumber,
    targetVol,
  ]);

  function handleSave(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    try {
      const pka = pkaText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .map(Number);
      const reagent = createCustomReagent({
        properties:
          draft?.formula === formula && (draft.smiles ?? "") === smiles
            ? draft.properties
            : undefined,
        name,
        formula,
        smiles,
        unit,
        concentration: Number(concentration),
        density: Number(density),
        pka: pka.length ? pka : undefined,
        ksp: kspText.trim() ? Number(kspText) : undefined,
        color,
        lotNumber,
      });
      if (lab.customReagents.some((r) => r.id === reagent.id))
        throw Error(
          "That stock already exists. Choose a distinct name or dispense the saved stock.",
        );
      registerCustomReagent(reagent);
      const next = [
        ...lab.customReagents.filter((item) => item.id !== reagent.id),
        reagent,
      ];
      onSetLab({
        ...lab,
        customReagents: next,
        log: [
          `Saved custom reagent: ${reagent.name} (${reagent.formula})`,
          ...lab.log,
        ],
      });
      if (draft) {
        graph(reagent.id);
        return;
      }
      setName("");
      setFormula("");
      setSmiles("");
      setPkaText("");
      setKspText("");
      setLotNumber("");
      onShowToast(`Saved ${reagent.name}`);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const freeMl = Math.max(0, selectedVessel.cap - selectedVessel.ml);
  const defaultMl = Math.min(25, Math.floor((freeMl + 1e-9) * 100) / 100);
  function handleDispense(reagent: CustomReagent, amount: number) {
    onEditLab((targetVessel, draftLab) => {
      dispenseCustomReagent(targetVessel, reagent, amount, {
        deferSlowKinetics: draftLab.kineticsMode === "timed",
      });
      const unitLabel = reagent.unit === "solid" ? "mmol" : "mL";
      return `Added ${amount} ${unitLabel} custom ${reagent.name} (${reagent.formula}) to ${targetVessel.label}`;
    });
  }

  return (
    <section className="lab-tool">
      <p>
        Build custom stocks with exact formula molar mass, concentration (M,
        mg/mL, wt%, solid, or pure liquid), optional weak-acid pKₐ values, and
        bench prep recipes.
      </p>

      {draft && (
        <p>
          Review the imported identity. The concentration and density below are
          editable stock assumptions. Changing formula or SMILES detaches the
          imported properties.
        </p>
      )}
      {previewRecipe?.prediction && (
        <p>
          <strong>Alchemist prediction</strong> · {previewRecipe.prediction}
        </p>
      )}
      {!stockId && (
        <form className="tool-form" onSubmit={handleSave}>
          <div className="tool-grid">
            <label>
              Reagent name
              <input
                aria-label="Custom reagent name"
                placeholder="e.g. Formic acid"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
              />
            </label>
            <label>
              Formula {previewMass && <small>({previewMass})</small>}
              <input
                aria-label="Custom reagent formula"
                placeholder="e.g. HCOOH"
                value={formula}
                onChange={(event) => setFormula(event.target.value)}
                required
              />
            </label>
            <label>
              Stock unit
              <select
                aria-label="Custom reagent unit"
                value={unit}
                onChange={(event) =>
                  setUnit(event.target.value as ConcentrationUnit)
                }
              >
                <option value="M">Molarity (mol/L)</option>
                <option value="mg/mL">mg/mL</option>
                <option value="wt%">wt% aqueous</option>
                <option value="solid">Solid (mmol)</option>
                <option value="pure_liquid">Pure liquid (neat)</option>
              </select>
            </label>
            {unit !== "solid" && unit !== "pure_liquid" && (
              <label>
                Concentration ({unit})
                <input
                  aria-label="Custom reagent concentration"
                  type="number"
                  step="any"
                  min="0.0001"
                  value={concentration}
                  onChange={(event) => setConcentration(event.target.value)}
                  required
                />
              </label>
            )}
            <label>
              Density (g/mL)
              <input
                aria-label="Custom reagent density"
                type="number"
                step="any"
                min="0.05"
                value={density}
                onChange={(event) => setDensity(event.target.value)}
              />
            </label>
            <label>
              pKₐ (optional, comma-sep)
              <input
                aria-label="Custom reagent pKa"
                placeholder="e.g. 3.75"
                value={pkaText}
                onChange={(event) => setPkaText(event.target.value)}
              />
            </label>
            <label>
              Ksp (optional)
              <input
                aria-label="Custom reagent Ksp"
                placeholder="e.g. 1.8e-10"
                value={kspText}
                onChange={(event) => setKspText(event.target.value)}
              />
            </label>
            <label>
              SMILES (optional)
              <input
                aria-label="Custom reagent SMILES"
                placeholder="e.g. O=CO"
                value={smiles}
                onChange={(event) => setSmiles(event.target.value)}
              />
            </label>
            <label>
              Lot # (optional)
              <input
                aria-label="Custom reagent lot"
                placeholder="LOT-2026-001"
                value={lotNumber}
                onChange={(event) => setLotNumber(event.target.value)}
              />
            </label>
            <label>
              Prep target volume (mL)
              <input
                aria-label="Prep target volume"
                type="number"
                step="any"
                min="0.1"
                value={targetVol}
                onChange={(event) => setTargetVol(event.target.value)}
              />
            </label>
            <label>
              Bottle color
              <input
                type="color"
                value={color}
                onChange={(event) => setColor(event.target.value)}
                style={{ height: 38, padding: 2 }}
              />
            </label>
          </div>

          {previewRecipe && (
            <div className="recipe-card">
              <FlaskConical size={16} />
              <span>{previewRecipe.summary}</span>
            </div>
          )}
          {error && <p className="grade-fail">{error}</p>}

          <button className="primary" type="submit" style={{ width: "auto" }}>
            <Plus size={16} />
            Save custom reagent
          </button>
        </form>
      )}

      <h3>Saved custom reagents ({lab.customReagents.length})</h3>
      {!lab.customReagents.length ? (
        <p className="muted">
          No custom reagents saved yet. Create one above to compute its prep
          recipe and dispense it into {selectedVessel.label}.
        </p>
      ) : (
        <div className="tool-list">
          {lab.customReagents
            .filter((r) => !stockId || r.id === stockId)
            .map((reagent) => {
              const molarity = computeCustomMolarity(reagent);
              const amtUnit = reagent.unit === "solid" ? "mmol" : "mL";
              const dose = Number(
                dispenseAmounts[reagent.id] ||
                  (reagent.unit === "solid" ? 1 : defaultMl),
              );
              const overflow = reagent.unit !== "solid" && dose > freeMl + 1e-7;
              return (
                <article key={reagent.id} className="tool-row">
                  <div>
                    <b>
                      <span
                        className="swatch-dot"
                        style={{ background: reagent.color }}
                      />
                      {reagent.name} · {reagent.formula}
                    </b>
                    <p>
                      {reagent.molarMass.toFixed(3)} g/mol ·{" "}
                      {reagent.unit === "solid"
                        ? "Solid stock"
                        : `${molarity.toFixed(4)} M`}
                      {reagent.pka?.length
                        ? ` · pKₐ ${reagent.pka.join(", ")}`
                        : ""}
                      {reagent.lotNumber ? ` · ${reagent.lotNumber}` : ""}
                    </p>
                  </div>
                  <div className="quick" style={{ margin: 0 }}>
                    <input
                      aria-label={`Dispense amount for ${reagent.name}`}
                      type="number"
                      step="any"
                      min="0.01"
                      max={reagent.unit === "solid" ? undefined : freeMl}
                      placeholder={
                        reagent.unit === "solid" ? "1" : String(defaultMl)
                      }
                      value={dispenseAmounts[reagent.id] ?? ""}
                      onChange={(event) =>
                        setDispenseAmounts((prev) => ({
                          ...prev,
                          [reagent.id]: event.target.value,
                        }))
                      }
                      style={{ width: 80 }}
                    />
                    <button
                      type="button"
                      className="primary"
                      style={{ width: "auto", margin: 0 }}
                      disabled={overflow || !(dose > 0)}
                      onClick={() => handleDispense(reagent, dose)}
                    >
                      Dispense ({amtUnit})
                    </button>
                    {reagent.unit !== "solid" && (
                      <small role="status">
                        {overflow ? "Dose exceeds capacity. " : ""}
                        {freeMl.toFixed(2)} mL available in{" "}
                        {selectedVessel.label}
                      </small>
                    )}
                    <button type="button" onClick={() => graph(reagent.id)}>
                      ChemGraph
                    </button>
                    <button
                      type="button"
                      disabled={
                        lab.items.some(
                          (v) =>
                            v.q[reagent.id] > 0 ||
                            v.q["conjugate:" + reagent.id] > 0,
                        ) || !!stockId
                      }
                      title={`Delete ${reagent.name}`}
                      onClick={() => {
                        onSetLab({
                          ...lab,
                          customReagents: lab.customReagents.filter(
                            (item) => item.id !== reagent.id,
                          ),
                        });
                      }}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </article>
              );
            })}
        </div>
      )}
    </section>
  );
}
