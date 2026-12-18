import React, { useState, useEffect } from "react";
import {
  analyse,
  lookup,
  reference,
  matches,
  chemmcp,
  type Compound,
} from "./structures";
import type { Entry } from "./graph";
import { ChemGraph } from "./graph";
import { parseFormula } from "./formula";
export function StructureView({
  entry,
  initial,
  go,
}: {
  entry: Entry;
  initial: string;
  go: (id: string) => void;
}) {
  const [custom, mode] = useState(false),
    [input, set] = useState(initial),
    [result, show] = useState<Awaited<ReturnType<typeof analyse>>>(),
    [compound, record] = useState<Compound>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [report, answer] = useState("");
  const run = async (refresh = false) => {
    wait(true);
    fail("");
    answer("");
    show(undefined);
    record(undefined);
    try {
      const data = custom ? undefined : await lookup(input, refresh);
      record(data);
      show(await analyse(data?.SMILES || input.trim()));
    } catch (e) {
      fail(
        e instanceof TypeError || e instanceof DOMException
          ? "PubChem is unreachable. Try a saved example or local SMILES."
          : (e as Error).message,
      );
    } finally {
      wait(false);
    }
  };
  useEffect(() => {
    if (reference(initial)) void run();
  }, []);
  function change(s: string) {
    set(s);
    fail("");
    answer("");
    show(undefined);
    record(undefined);
  }
  const linked = compound ? ChemGraph.lookup(compound.Title || "") : undefined;
  let atoms: string[] = [];
  if (compound)
    try {
      atoms = Object.keys(parseFormula(compound.MolecularFormula).counts);
    } catch {}
  return (
    <section className="structure">
      <div className="quick">
        {["PubChem", "Local SMILES"].map((label, i) => (
          <button
            key={label}
            disabled={busy}
            aria-pressed={custom === !!i}
            onClick={() => {
              mode(!!i);
              change(i ? "CCO" : initial);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
      >
        <input
          disabled={busy}
          required
          aria-label="Structure query"
          placeholder={custom ? "CCO" : "Compound name or CID"}
          value={input}
          onChange={(e) => change(e.target.value)}
        />
        <button disabled={busy} className="primary">
          {busy ? "Loading…" : custom ? "Analyse" : "Look up"}
        </button>
      </form>
      <small>
        {custom
          ? "RDKit analyses this structure on your device."
          : "Unsaved names and CIDs are sent to PubChem. Try ethanol, caffeine or aspirin offline."}
      </small>
      {error && <p role="alert">{error}</p>}
      {compound && (
        <>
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
            <button disabled={busy} onClick={() => run(true)}>
              Refresh from PubChem
            </button>
            {linked && matches(linked, compound) && (
              <button onClick={() => go(linked.id)}>View in ChemGraph</button>
            )}
          </div>
          {entry.name === initial && !matches(entry, compound) && (
            <p className="warn">
              This record differs from the selected composition. Check charge,
              hydrate and chemical form.
            </p>
          )}
          <div className="quick">
            {atoms.map((k) => (
              <button key={k} onClick={() => go("element:" + k)}>
                {k}
              </button>
            ))}
          </div>
        </>
      )}
      {result && (
        <>
          <div className="structuregrid">
            <img alt="RDKit molecular structure" src={result.svg} />
            <div>
              <h3>RDKit analysis</h3>
              <p>{result.canonical}</p>
              <p>
                {result.mass.toFixed(3)} g/mol · {result.atoms} atoms ·{" "}
                {result.rings} rings
              </p>
              <p>
                H-bond donors {result.donors} · Acceptors {result.acceptors}
              </p>
              <p>Exact mass {result.exact.toFixed(5)} Da</p>
            </div>
          </div>
          <button
            disabled={busy}
            className="molecule"
            onClick={async () => {
              wait(true);
              try {
                const data = await chemmcp(result.canonical);
                answer(
                  "ChemMCP · Exact mass " +
                    data.mass.toFixed(5) +
                    " Da. " +
                    data.groups,
                );
              } catch {
                answer(
                  "ChemMCP service unavailable. Local RDKit results are shown above.",
                );
              } finally {
                wait(false);
              }
            }}
          >
            Check functional groups with ChemMCP
          </button>
          <p role="status">{report}</p>
        </>
      )}
      <p>
        Structure records are for reference only. Formula matches cannot
        distinguish isomers.
      </p>
    </section>
  );
}
