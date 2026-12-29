import {
  bundledProperties,
  prepareImport,
  physicalProperties,
  type CompoundDraft,
} from "../compoundData.ts";
import React, { useEffect, useState } from "react";
import {
  analyse,
  chemmcp,
  lookup,
  matches,
  reference,
  type Compound,
} from "../structures.ts";
import { ChemGraph, type Entry } from "../graph.ts";
import { parseFormula } from "../formula.ts";

export function StructureView({
  online,
  entry,
  initial,
  go,
  load,
}: {
  online: boolean;
  entry: Entry;
  initial: string;
  go: (id: string) => void;
  load: (data: CompoundDraft) => void;
}) {
  const [isCustomSmiles, setIsCustomSmiles] = useState(false);
  const [queryInput, setQueryInput] = useState(initial);
  const [analysis, setAnalysis] =
    useState<Awaited<ReturnType<typeof analyse>>>();
  const [compound, setCompound] = useState<Compound>();
  const [errorMessage, setErrorMessage] = useState("");
  const [experimental, setExperimental] = useState<Record<string, string>>({});
  const [source, setSource] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [chemMcpReport, setChemMcpReport] = useState("");

  async function runLookup(refresh = false) {
    setIsBusy(true);
    setErrorMessage("");
    setChemMcpReport("");
    setAnalysis(undefined);
    setCompound(undefined);
    setExperimental({});
    try {
      const local = !refresh && reference(queryInput);
      const data = isCustomSmiles
        ? undefined
        : await lookup(queryInput, refresh);
      if (data)
        setSource(
          local
            ? "Loaded from this device"
            : reference(String(data.CID))
              ? "Downloaded from PubChem · cached on this device"
              : "Downloaded from PubChem · cache unavailable",
        );
      setCompound(data);
      if (data) setExperimental(bundledProperties(data.CID));
      setAnalysis(await analyse(data?.SMILES || queryInput.trim()));
    } catch (error) {
      setErrorMessage(
        error instanceof TypeError || error instanceof DOMException
          ? "PubChem is unreachable. Try a saved example or local SMILES."
          : (error as Error).message,
      );
    } finally {
      setIsBusy(false);
    }
  }

  useEffect(() => {
    if (initial && (online || reference(initial))) void runLookup();
  }, [initial, online]);

  function handleInputChange(nextValue: string) {
    setQueryInput(nextValue);
    setErrorMessage("");
    setChemMcpReport("");
    setAnalysis(undefined);
    setCompound(undefined);
    setExperimental({});
  }

  const linkedRecord = compound
    ? ChemGraph.lookup(compound.Title || "")
    : undefined;
  let elementSymbols: string[] = [];
  if (compound) {
    try {
      elementSymbols = Object.keys(
        parseFormula(compound.MolecularFormula).counts,
      );
    } catch {
      /* Ignore unparseable external molecular formulas. */
    }
  }

  return (
    <section className="structure">
      <div className="quick">
        {["PubChem", "Local SMILES"].map((label, index) => (
          <button
            key={label}
            disabled={isBusy}
            aria-pressed={isCustomSmiles === Boolean(index)}
            onClick={() => {
              setIsCustomSmiles(Boolean(index));
              handleInputChange(index ? "CCO" : initial);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void runLookup();
        }}
      >
        <input
          disabled={isBusy}
          required
          aria-label="Structure query"
          placeholder={isCustomSmiles ? "CCO" : "Compound name or CID"}
          value={queryInput}
          onChange={(event) => handleInputChange(event.target.value)}
        />
        <button disabled={isBusy} className="primary">
          {isBusy ? "Loading…" : isCustomSmiles ? "Analyse" : "Look up"}
        </button>
      </form>
      <small>
        {isCustomSmiles
          ? "RDKit analyses this structure on your device."
          : "Unsaved names and CIDs are sent to PubChem. Try ethanol, caffeine or aspirin offline."}
      </small>
      {(compound || analysis) && (
        <button
          className="primary"
          disabled={isBusy}
          onClick={() => {
            try {
              const draft = prepareImport(analysis, compound);
              load({
                ...draft,
                properties: { ...draft.properties, ...experimental },
              });
            } catch (e) {
              setErrorMessage((e as Error).message);
            }
          }}
        >
          Create bench stock
        </button>
      )}
      {errorMessage && <p role="alert">{errorMessage}</p>}
      {compound && (
        <>
          <p role="status">{source}</p>
          <h3>
            {compound.Title} · {compound.MolecularFormula} ·{" "}
            {compound.MolecularWeight} g/mol
          </h3>
          <a
            href={"https://pubchem.ncbi.nlm.nih.gov/compound/" + compound.CID}
            target="_blank"
            rel="noreferrer"
          >
            PubChem CID {compound.CID}
          </a>{" "}
          · {compound.InChIKey}
          <div className="quick">
            <button disabled={isBusy} onClick={() => void runLookup(true)}>
              Refresh from PubChem
            </button>
            {linkedRecord && matches(linkedRecord, compound) && (
              <button onClick={() => go(linkedRecord.id)}>
                View in ChemGraph
              </button>
            )}
          </div>
          {entry.name === initial && !matches(entry, compound) && (
            <p className="warn">
              This record differs from the selected composition. Check charge,
              hydrate and chemical form.
            </p>
          )}
          <button
            disabled={isBusy}
            onClick={async () => {
              setIsBusy(true);
              setErrorMessage("");
              try {
                setExperimental({
                  ...experimental,
                  ...(await physicalProperties(compound.CID)),
                });
              } catch (e) {
                setErrorMessage((e as Error).message);
              } finally {
                setIsBusy(false);
              }
            }}
          >
            Fetch experimental properties
          </button>
          <details>
            <summary>
              Experimental properties ({Object.keys(experimental).length})
            </summary>
            <p>
              Selected values from PubChem. Reference numbers refer to the CID
              record. Missing values are unavailable.
            </p>
            {Object.entries(experimental).map(([k, v]) => (
              <p key={k}>
                <b>{k}</b> {v}
              </p>
            ))}
          </details>
          <div className="quick">
            {elementSymbols.map((symbol) => (
              <button key={symbol} onClick={() => go("element:" + symbol)}>
                {symbol}
              </button>
            ))}
          </div>
        </>
      )}
      {analysis && (
        <>
          <div className="structuregrid">
            <img alt="RDKit molecular structure" src={analysis.svg} />
            <div>
              <h3>RDKit analysis</h3>
              <p>
                {analysis.formula} · {analysis.canonical}
              </p>
              <p>
                {analysis.mass.toFixed(3)} g/mol · {analysis.atoms} atoms ·{" "}
                {analysis.rings} rings
              </p>
              <p>
                H-bond donors {analysis.donors} · Acceptors {analysis.acceptors}
              </p>
              <p>Exact mass {analysis.exact.toFixed(5)} Da</p>
            </div>
          </div>
          <button
            disabled={isBusy}
            className="molecule"
            onClick={async () => {
              setIsBusy(true);
              try {
                const data = await chemmcp(analysis.canonical);
                setChemMcpReport(
                  "ChemMCP · Exact mass " +
                    data.mass.toFixed(5) +
                    " Da. " +
                    data.groups,
                );
              } catch {
                setChemMcpReport(
                  "ChemMCP service unavailable. Local RDKit results are shown above.",
                );
              } finally {
                setIsBusy(false);
              }
            }}
          >
            Check functional groups with ChemMCP
          </button>
          <p role="status">{chemMcpReport}</p>
        </>
      )}
      <p>
        Create a bench stock to preview the Alchemist prediction. Aqueous rules
        use supported ion fragments, molecular identities and acid constants. A
        formula alone cannot distinguish isomers.
      </p>
    </section>
  );
}
