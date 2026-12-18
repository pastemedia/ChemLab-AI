import { StructureView } from "./structure-view";
import React, { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  GitCompare,
  Network,
  Search,
  Calculator,
} from "lucide-react";
import { ChemGraph as G, records, type Entry } from "./graph";
import { parseFormula } from "./formula";
import type { Step } from "./engine";
import { nameOf } from "./graph";
const all = [...records.values()];
const normal = (s: string) =>
  s.trim().normalize("NFKC").toLowerCase().replace(/−/g, "-");
const fmt = (x: number) => Number(x.toPrecision(5));
const props = (e: Entry): Record<string, string> => ({
  Formula: e.formula,
  "Molar mass": fmt(e.mass) + " g/mol",
  Charge: String(e.charge),
  Composition: Object.entries(e.counts)
    .map(([s, n]) => s + " × " + n)
    .join(" · "),
  ...e.properties,
});
function Compare({ a, b }: { a: Entry; b?: Entry }) {
  const left = props(a),
    right = b ? props(b) : {};
  return (
    <div className="properties" data-two={!!b}>
      {b && (
        <div>
          <span>Property</span>
          <b>{a.name}</b>
          <b>{b.name}</b>
        </div>
      )}
      {[...new Set([...Object.keys(left), ...Object.keys(right)])].map((k) => (
        <div key={k}>
          <span>{k}</span>
          <b>{left[k] || "—"}</b>
          {b && <b>{right[k] || "—"}</b>}
        </div>
      ))}
    </div>
  );
}
function CalculatorView({ go }: { go: (id: string) => void }) {
  const [input, set] = useState("CuSO4·5H2O");
  let result,
    error = "";
  try {
    result = parseFormula(input);
  } catch (e) {
    error = (e as Error).message;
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
        onChange={(e) => set(e.target.value)}
        maxLength={150}
      />
      {result ? (
        <>
          <h2>{fmt(result.mass)} g/mol</h2>
          <p>Net charge {result.charge}</p>
          {Object.entries(result.counts).map(([s, n]) => (
            <button key={s} onClick={() => go("element:" + s)}>
              {G.get("element:" + s).name} × {n} ·{" "}
              {fmt(n * G.get("element:" + s).mass)} g/mol <ArrowRight />
            </button>
          ))}
          {match && (
            <button className="primary" onClick={() => go(match.id)}>
              Explore {match.name}
            </button>
          )}
          <p>
            A formula gives composition. Only verified lab stocks can be mixed.
          </p>
        </>
      ) : (
        <p role="alert">{error}</p>
      )}
    </section>
  );
}
export function Explorer({
  initial,
  dose,
}: {
  initial: string;
  dose: (i: number) => void;
}) {
  const [structure, view] = useState<string | null>(null);
  const [id, set] = useState(initial),
    [history, save] = useState<string[]>([]),
    [query, search] = useState(""),
    [page, pageTo] = useState(0),
    [compare, pair] = useState(""),
    [calc, show] = useState(false);
  const current = G.get(id) || G.get("stock:CuSO₄");
  function go(next: string) {
    view(null);
    if (next !== id) save([...history, id]);
    set(next);
    show(false);
    search("");
    pageTo(0);
    pair("");
  }
  const links = G.related(current.id).sort(
    (a, b) =>
      Number(a.label.startsWith("Contains")) -
      Number(b.label.startsWith("Contains")),
  );
  const shown = links.slice(page * 6, page * 6 + 6);
  const found = all
    .filter((e) => normal(e.name + " " + e.formula).includes(normal(query)))
    .sort(
      (a, b) =>
        Number(normal(b.formula) === normal(query)) -
        Number(normal(a.formula) === normal(query)),
    );
  if (structure !== null)
    return (
      <div className="graph">
        <button onClick={() => view(null)}>
          <ArrowLeft />
          Back to graph
        </button>
        <StructureView initial={structure} entry={current} go={go} />
      </div>
    );
  return (
    <div className="graph">
      <div className="graphbar">
        <button
          disabled={!history.length}
          title="Back one node"
          onClick={() => {
            set(history.at(-1)!);
            save(history.slice(0, -1));
            pageTo(0);
            search("");
            pair("");
            show(false);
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
            onChange={(e) => {
              search(e.target.value);
              show(false);
            }}
          />
        </label>
        <button
          className="molecule"
          onClick={() => {
            show(!calc);
            search("");
          }}
        >
          {calc ? <Network /> : <Calculator />}
          {calc ? "Explore" : "Formula"}
        </button>
      </div>
      {calc ? (
        <CalculatorView go={go} />
      ) : query ? (
        <section className="matches">
          <button onClick={() => view(query)}>
            Search PubChem for “{query}”
          </button>
          {found.map((e) => (
            <button key={e.id} onClick={() => go(e.id)}>
              <b>{e.formula}</b>
              {e.name}
              <small>{e.kind}</small>
            </button>
          ))}
          {!found.length && (
            <p>No reference record. Use Formula to calculate composition.</p>
          )}
        </section>
      ) : (
        <>
          <div className="graphhead">
            <div>
              <small>
                {current.kind} ·{" "}
                {current.stock === undefined ? "Reference only" : "Lab reagent"}
              </small>
              <h2>{current.name}</h2>
            </div>
            <button
              onClick={() =>
                pair(
                  compare ? "" : current.id === "H2O" ? "stock:CuSO₄" : "H2O",
                )
              }
            >
              <GitCompare />
              {compare ? "Graph" : "Compare"}
            </button>
            <button onClick={() => view(current.name)}>Structure</button>
            {current.stock !== undefined && (
              <button className="primary" onClick={() => dose(current.stock!)}>
                Add to lab
              </button>
            )}
          </div>
          {compare ? (
            <>
              <select
                aria-label="Compare with"
                value={compare}
                onChange={(e) => pair(e.target.value)}
              >
                {all
                  .filter((e) => e.id !== id)
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name} · {e.formula}
                    </option>
                  ))}
              </select>
              <Compare a={current} b={G.get(compare)} />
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
                    {shown.map((l, i) => (
                      <line
                        key={l.id}
                        x1="50"
                        y1="50"
                        x2={i % 2 ? 80 : 20}
                        y2={
                          shown.length <= 2 ? 50 : 16 + 34 * Math.floor(i / 2)
                        }
                        stroke="#baaef4"
                        strokeWidth=".4"
                      />
                    ))}
                  </svg>
                  <strong>{current.formula}</strong>
                  {shown.map((l, i) => (
                    <button
                      key={l.id}
                      title={l.entry.name}
                      style={{
                        left: i % 2 ? "80%" : "20%",
                        top:
                          (shown.length <= 2
                            ? 50
                            : 16 + 34 * Math.floor(i / 2)) + "%",
                      }}
                      onClick={() => go(l.id)}
                    >
                      <small>{l.label}</small>
                      <b>{l.entry.formula}</b>
                    </button>
                  ))}
                </div>
                <div className="between">
                  <button
                    title="Previous links"
                    disabled={!page}
                    onClick={() => pageTo(page - 1)}
                  >
                    <ArrowLeft />
                  </button>
                  <small>
                    {links.length
                      ? "Related records " +
                        (page * 6 + 1) +
                        "–" +
                        (page * 6 + shown.length) +
                        " of " +
                        links.length
                      : "No links in this library"}
                  </small>
                  <button
                    title="Next links"
                    disabled={(page + 1) * 6 >= links.length}
                    onClick={() => pageTo(page + 1)}
                  >
                    <ArrowRight />
                  </button>
                </div>
              </div>
              <Compare a={current} />
            </div>
          )}
          <details>
            <summary>Data sources and limits</summary>Element properties use
            periodic-table 0.0.8. Masses are calculated from the listed atomic
            weights, using isotope mass numbers where necessary. Rounded
            teaching values use 25 °C standard conditions unless indicated.
            Missing fields and uncertainties are unavailable. See{" "}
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
        Reaction extent {fmt(step.extent)} mmol. Divide each available amount by
        its coefficient. The smallest ratio limits the reaction unless
        saturation stops it first.
      </p>
      {step.inputs.map(
        (t) =>
          t.available !== undefined && (
            <p key={t.id}>
              {nameOf(t.id)} · {fmt(t.available)} ÷ {t.coefficient} ={" "}
              {fmt(t.available / t.coefficient)} mmol
            </p>
          ),
      )}
      {["Consumed", "Produced"].map((label, i) => (
        <div key={label}>
          <b>{label}</b>
          {(i ? step.outputs : step.inputs).map((t) => (
            <button key={t.id} onClick={() => go(t.id)}>
              <span>
                {nameOf(t.id)} · {t.coefficient} × {fmt(step.extent)} mmol
                <br />
                {fmt(t.grams)} g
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
