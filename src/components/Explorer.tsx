import dataset from "../pubchem.json" with { type: "json" };
import type { CompoundDraft } from "../compoundData.ts";
import React, { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Calculator,
  GitCompare,
  Network,
  Search,
} from "lucide-react";
import { KINETICS_REACTIONS } from "../kinetics.ts";
import {
  PURE_LIQUID_PROPS,
  ChemGraph as G,
  nameOf,
  records,
  type Entry,
} from "../graph.ts";
import { parseFormula } from "../formula.ts";
import type { Step } from "../engine.ts";
import { StructureView } from "./StructureView.tsx";

const normalizeSearch = (text: string) =>
  text.trim().normalize("NFKC").toLowerCase().replace(/−/g, "-");
const formatSig = (value: number) => Number(value.toPrecision(5));

const kineticsSpecies: Record<string, string[]> = {
  saponification: ["ref:CH3COOC2H5", "OH", "Ac", "ref:C2H5OH"],
  esterification: ["HAc", "ref:C2H5OH", "ref:CH3COOC2H5"],
  aspirin: ["ref:C7H6O3", "ref:C4H6O3", "ref:C9H8O4", "HAc"],
  h2o2_decomp: ["ref:H2O2"],
  zn_acid: ["Zn_s", "H", "Zn", "H2"],
};
function modelProperties(entry: Entry) {
  const props: Record<string, string> = {};
  const liquid = PURE_LIQUID_PROPS[entry.id];
  if (liquid)
    props["Liquid model"] =
      liquid.density + " g/mL · bp " + liquid.bp + " °C · log P " + liquid.logP;
  for (const r of KINETICS_REACTIONS)
    if (kineticsSpecies[r.id]?.includes(entry.id)) {
      props[r.name] =
        r.equation +
        " · Ea " +
        r.eaKj +
        " kJ/mol · A " +
        r.preExp.toExponential(2) +
        (r.order === 1 ? " s⁻¹" : " L mol⁻¹ s⁻¹") +
        " · illustrative Arrhenius model";
    }
  return props;
}
const buildProperties = (entry: Entry): Record<string, string> => ({
  Formula: entry.formula,
  "Molar mass": formatSig(entry.mass) + " g/mol",
  Charge: String(entry.charge),
  Composition: Object.entries(entry.counts)
    .map(([symbol, count]) => symbol + " × " + count)
    .join(" · "),
  ...entry.properties,
  ...modelProperties(entry),
});

function Compare({ first, second }: { first: Entry; second?: Entry }) {
  const leftProps = buildProperties(first);
  const rightProps = second ? buildProperties(second) : {};

  return (
    <div className="properties" data-two={Boolean(second)}>
      {second && (
        <div>
          <span>Property</span>
          <b>{first.name}</b>
          <b>{second.name}</b>
        </div>
      )}
      {[
        ...new Set([...Object.keys(leftProps), ...Object.keys(rightProps)]),
      ].map((key) => (
        <div key={key}>
          <span>{key}</span>
          <b>{leftProps[key] || "—"}</b>
          {second && <b>{rightProps[key] || "—"}</b>}
        </div>
      ))}
    </div>
  );
}

function CalculatorView({
  go,
  load,
}: {
  go: (id: string) => void;
  load: (d: CompoundDraft) => void;
}) {
  const [input, setInput] = useState("CuSO4·5H2O");
  let result: ReturnType<typeof parseFormula> | undefined;
  let errorMessage = "";
  try {
    result = parseFormula(input);
  } catch (error) {
    errorMessage = (error as Error).message;
  }
  const match = G.lookup(input);

  return (
    <section className="calc">
      <h3>Custom formula</h3>
      <p>
        Use parentheses, hydrate dots and explicit charges such as SO4^2−.
        Element symbols are case sensitive.
      </p>
      <input
        aria-label="Custom formula"
        value={input}
        onChange={(event) => setInput(event.target.value)}
        maxLength={150}
      />
      {result ? (
        <>
          <h2>{formatSig(result.mass)} g/mol</h2>
          <p>Net charge {result.charge}</p>
          {Object.entries(result.counts).map(([symbol, count]) => (
            <button key={symbol} onClick={() => go("element:" + symbol)}>
              {G.get("element:" + symbol).name} × {count} ·{" "}
              {formatSig(count * G.get("element:" + symbol).mass)} g/mol{" "}
              <ArrowRight />
            </button>
          ))}
          {match && (
            <button className="primary" onClick={() => go(match.id)}>
              Explore {match.name}
            </button>
          )}
          <button onClick={() => load({ name: input, formula: input })}>
            Create stock from formula
          </button>
          <p>
            A formula gives composition. Unknown reaction pathways stay
            unmodeled.
          </p>
        </>
      ) : (
        <p role="alert">{errorMessage}</p>
      )}
    </section>
  );
}

export function Explorer({
  onlineQuery,
  initial,
  dose,
  load,
  custom,
}: {
  onlineQuery?: string;
  initial: string;
  dose: (index: number) => void;
  load: (d: CompoundDraft) => void;
  custom: (id: string) => void;
}) {
  const [structureQuery, setStructureQuery] = useState<string | null>(
    onlineQuery ?? null,
  );
  const [online, setOnline] = useState(onlineQuery !== undefined);
  const [currentId, setCurrentId] = useState(initial);
  const [history, setHistory] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [compareId, setCompareId] = useState("");
  const [showCalculator, setShowCalculator] = useState(false);

  const current = G.get(currentId) || G.get("stock:CuSO₄");

  function navigateTo(nextId: string) {
    setStructureQuery(null);
    if (nextId !== currentId) setHistory([...history, currentId]);
    setCurrentId(nextId);
    setShowCalculator(false);
    setQuery("");
    setPage(0);
    setCompareId("");
  }

  const links = G.related(current.id).sort(
    (first, second) =>
      Number(first.label.startsWith("Contains")) -
      Number(second.label.startsWith("Contains")),
  );
  const shownLinks = links.slice(page * 6, page * 6 + 6);
  const normalizedQuery = normalizeSearch(query);
  const allRecords = [...records.values()];
  const matches = allRecords
    .filter((entry) =>
      normalizeSearch(
        entry.name +
          " " +
          entry.formula +
          " " +
          (entry.properties["PubChem CID"] ?? "") +
          " " +
          (entry.properties.InChIKey ?? ""),
      ).includes(normalizedQuery),
    )
    .sort(
      (first, second) =>
        Number(normalizeSearch(second.formula) === normalizedQuery) -
        Number(normalizeSearch(first.formula) === normalizedQuery),
    );

  const bundledMatches = query
    ? dataset.PropertyTable.Properties.filter(
        (c) =>
          normalizeSearch(
            [c.Title, c.MolecularFormula, c.CID, c.InChIKey, c.IUPACName].join(
              " ",
            ),
          ).includes(normalizedQuery) &&
          !matches.some((e) => e.properties["PubChem CID"] === String(c.CID)),
      )
    : [];
  if (structureQuery !== null) {
    return (
      <div className="graph">
        <button onClick={() => setStructureQuery(null)}>
          <ArrowLeft />
          Back to graph
        </button>
        <StructureView
          online={online}
          key={structureQuery}
          load={load}
          initial={structureQuery}
          entry={current}
          go={navigateTo}
        />
      </div>
    );
  }

  return (
    <div className="graph">
      <div className="graphbar">
        <button
          disabled={!history.length}
          title="Back one node"
          onClick={() => {
            setCurrentId(history.at(-1)!);
            setHistory(history.slice(0, -1));
            setPage(0);
            setQuery("");
            setCompareId("");
            setShowCalculator(false);
          }}
        >
          <ArrowLeft />
        </button>
        <label className="search">
          <Search />
          <input
            aria-label="Search ChemGraph"
            value={query}
            placeholder="Search elements, ions and compounds"
            onChange={(event) => {
              setQuery(event.target.value);
              setShowCalculator(false);
            }}
          />
        </label>
        <button
          className="molecule"
          onClick={() => {
            setShowCalculator(!showCalculator);
            setQuery("");
          }}
        >
          {showCalculator ? <Network /> : <Calculator />}
          {showCalculator ? "Explore" : "Formula"}
        </button>
      </div>
      {showCalculator ? (
        <CalculatorView load={load} go={navigateTo} />
      ) : query ? (
        <section className="matches">
          <button
            onClick={() => {
              setOnline(true);
              setStructureQuery(query.trim());
            }}
          >
            Search PubChem for “{query}”
          </button>
          {matches.map((entry) => (
            <button key={entry.id} onClick={() => navigateTo(entry.id)}>
              <b>{entry.formula}</b>
              {entry.name}
              <small>{entry.kind}</small>
            </button>
          ))}
          {bundledMatches.map((c) => (
            <button
              key={c.CID}
              onClick={() => setStructureQuery(String(c.CID))}
            >
              <b>{c.MolecularFormula}</b>
              {c.Title}
              <small>PubChem · offline</small>
            </button>
          ))}
          {!matches.length && !bundledMatches.length && (
            <p>No reference record. Use Formula to calculate composition.</p>
          )}
        </section>
      ) : (
        <>
          <div className="graphhead">
            <div>
              <small>
                {current.kind} ·{" "}
                {current.id.startsWith("custom:")
                  ? "Custom stock"
                  : current.stock === undefined
                    ? "Reference only"
                    : "Lab reagent"}
              </small>
              <h2>{current.name}</h2>
            </div>
            <button
              onClick={() =>
                setCompareId(
                  compareId ? "" : current.id === "H2O" ? "stock:CuSO₄" : "H2O",
                )
              }
            >
              <GitCompare />
              {compareId ? "Graph" : "Compare"}
            </button>
            <button
              onClick={() => {
                setOnline(false);
                setStructureQuery(current.name);
              }}
            >
              Structure
            </button>
            {current.id.startsWith("custom:") && (
              <button className="primary" onClick={() => custom(current.id)}>
                Dispense stock
              </button>
            )}
            {current.stock !== undefined && (
              <button className="primary" onClick={() => dose(current.stock!)}>
                Add to lab
              </button>
            )}
          </div>
          {compareId ? (
            <>
              <select
                aria-label="Compare with"
                value={compareId}
                onChange={(event) => setCompareId(event.target.value)}
              >
                {allRecords
                  .filter((entry) => entry.id !== currentId)
                  .sort((first, second) =>
                    first.name.localeCompare(second.name),
                  )
                  .map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.name} · {entry.formula}
                    </option>
                  ))}
              </select>
              <Compare first={current} second={G.get(compareId)} />
            </>
          ) : (
            <div className="graphgrid">
              <div className="network">
                <div className="nodes">
                  <svg
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    {shownLinks.map((linkItem, index) => (
                      <line
                        key={linkItem.id}
                        x1="50"
                        y1="50"
                        x2={index % 2 ? 80 : 20}
                        y2={
                          shownLinks.length <= 2
                            ? 50
                            : 16 + 34 * Math.floor(index / 2)
                        }
                        stroke="#baaef4"
                        strokeWidth=".4"
                      />
                    ))}
                  </svg>
                  <strong>{current.formula}</strong>
                  {shownLinks.map((linkItem, index) => (
                    <button
                      key={linkItem.id}
                      title={linkItem.entry.name}
                      style={{
                        left: index % 2 ? "80%" : "20%",
                        top:
                          (shownLinks.length <= 2
                            ? 50
                            : 16 + 34 * Math.floor(index / 2)) + "%",
                      }}
                      onClick={() => navigateTo(linkItem.id)}
                    >
                      <small>{linkItem.label}</small>
                      <b>{linkItem.entry.formula}</b>
                    </button>
                  ))}
                </div>
                <div className="between">
                  <button
                    title="Previous links"
                    disabled={!page}
                    onClick={() => setPage(page - 1)}
                  >
                    <ArrowLeft />
                  </button>
                  <small>
                    {links.length
                      ? "Related records " +
                        (page * 6 + 1) +
                        "–" +
                        (page * 6 + shownLinks.length) +
                        " of " +
                        links.length
                      : "No links in this library"}
                  </small>
                  <button
                    title="Next links"
                    disabled={(page + 1) * 6 >= links.length}
                    onClick={() => setPage(page + 1)}
                  >
                    <ArrowRight />
                  </button>
                </div>
              </div>
              <Compare first={current} />
            </div>
          )}
          <details>
            <summary>Data sources and limits</summary>Element properties use
            periodic-table 0.0.8. Masses are calculated from the listed atomic
            weights, using isotope mass numbers where necessary. Rounded
            teaching values use 25 °C standard conditions unless indicated.
            Missing fields and uncertainties are unavailable. PubChem properties
            are selected source values. Check the CID for chemical form,
            conditions and references before using them. See{" "}
            <a
              href="https://openstax.org/books/chemistry-2e/pages/j-solubility-products"
              target="_blank"
              rel="noreferrer"
            >
              OpenStax Chemistry 2e, appendices
            </a>{" "}
            for reference tables. Lab forms and simplified models are specific
            to ChemLab. Safety information is incomplete.
          </details>
        </>
      )}
    </div>
  );
}

export function Calculation({
  step,
  go,
}: {
  step: Step;
  go: (id: string) => void;
}) {
  return (
    <details className="work">
      <summary>Show calculation</summary>
      {step.molecular && (
        <p>
          Molecular example
          <br />
          <b>{step.molecular}</b>
        </p>
      )}
      <p>
        Reaction extent {formatSig(step.extent)} mmol. Divide each available
        amount by its coefficient. The smallest ratio limits the reaction unless
        saturation stops it first.
      </p>
      {step.inputs.map(
        (term) =>
          term.available !== undefined && (
            <p key={term.id}>
              {nameOf(term.id)} · {formatSig(term.available)} ÷{" "}
              {term.coefficient} ={" "}
              {formatSig(term.available / term.coefficient)} mmol
            </p>
          ),
      )}
      {["Consumed", "Produced"].map((label, isOutput) => (
        <div key={label}>
          <b>{label}</b>
          {(isOutput ? step.outputs : step.inputs).map((term) => (
            <button key={term.id} onClick={() => go(term.id)}>
              <span>
                {nameOf(term.id)} · {term.coefficient} ×{" "}
                {formatSig(step.extent)} mmol
                <br />
                {formatSig(term.grams)} g
              </span>
              <ArrowRight />
            </button>
          ))}
        </div>
      ))}
      <small>Mass = mmol × molar mass ÷ 1,000</small>
    </details>
  );
}
