import React, { useState } from "react";
import { Atom, FlaskConical, Send } from "lucide-react";
import { type Vessel, library, solid, ph } from "./chemistry";
import { classify, explainSample, predict } from "./tutor";
import { chemmcp, reference, analyse, moleculeChoices } from "./structures";
import { Calculation } from "./explorer";

type Message = { question: string; answer: string; source: string };
export function Assistant({ v, go }: { v: Vessel; go: (id: string) => void }) {
  const [trial, preview] = useState<Vessel | null>(null),
    [i, choose] = useState(v.q.Cu ? 1 : 2),
    [amount, qty] = useState("25"),
    [error, fail] = useState(""),
    [busy, setBusy] = useState(false),
    [input, type] = useState(""),
    [messages, record] = useState<Message[]>([]),
    [molecule, pick] = useState("Ethanol");
  const sample = trial ?? v;
  function clear() {
    preview(null);
    fail("");
    record([]);
  }
  async function ask(question: string) {
    if (!question.trim() || busy) return;
    setBusy(true);
    type("");
    const intent = classify(question);
    let answer = explainSample(sample, intent),
      source = "Local tutor · Alchemist Engine";
    try {
      if (intent === "structure") {
        const item =
          moleculeChoices()
            .sort((a, b) => b.Title.length - a.Title.length)
            .find((x) =>
              question.toLowerCase().includes(x.Title.toLowerCase()),
            ) ?? reference(molecule)!;
        const data = await analyse(item.SMILES);
        source = "RDKit · PubChem " + item.CID;
        answer =
          item.Title +
          " · " +
          data.rings +
          " rings, " +
          data.donors +
          " H-bond donors and " +
          data.acceptors +
          " acceptors. Exact mass " +
          data.exact.toFixed(5) +
          " Da.";
        try {
          const groups = await chemmcp(data.canonical);
          source += " · ChemMCP";
          answer +=
            " " + groups.groups + " Group matches are structural hints.";
        } catch {
          answer +=
            " ChemMCP unavailable. Group matching requires the Python service.";
        }
      } else if (intent !== "unknown") {
        // Use a local browser language model only if already installed. Calculations stay authoritative.
        const model = (window as any).LanguageModel;
        if (model && (await model.availability()) === "available") {
          const session = await model.create();
          try {
            const summary = await session.prompt(
              "Provide a single conceptual sentence for a high school student about " +
                intent +
                ". Use only the supplied observation. No numbers, procedure, safety advice or further predictions. Observation: " +
                answer,
              { signal: AbortSignal.timeout(7500) },
            );
            if (summary && summary.length < 450) {
              answer +=
                "\n\nAI explanation (check against the calculation) · " +
                summary;
              source += " · On-device AI";
            }
          } finally {
            session.destroy();
          }
        }
      }
    } catch {
      if (intent === "structure")
        answer = "Structure analysis unavailable. Open ChemGraph to retry.";
    }
    record((old) => [{ question, answer, source }, ...old].slice(0, 10));
    setBusy(false);
  }
  return (
    <div className="tutor">
      <section>
        <h3>
          <FlaskConical /> {v.label} · Predict a change
        </h3>
        <p>
          Try adding a reagent to a copy of this vessel. Your bench stays
          unchanged.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            clear();
            try {
              preview(predict(v, i, +amount));
            } catch (e) {
              fail((e as Error).message);
            }
          }}
        >
          <select
            disabled={busy}
            aria-label="Trial reagent"
            value={i}
            onChange={(e) => {
              choose(+e.target.value);
              qty(solid(+e.target.value) ? "1" : "25");
              clear();
            }}
          >
            {library.map(([f, n], j) => (
              <option key={j} value={j}>
                {f} · {n}
              </option>
            ))}
          </select>
          <div className="trial">
            <input
              disabled={busy}
              aria-label="Trial amount"
              type="number"
              value={amount}
              min=".01"
              max={solid(i) ? 100 : v.cap - v.ml}
              required
              step="any"
              onChange={(e) => {
                qty(e.target.value);
                clear();
              }}
            />
            {solid(i) ? "mmol" : "mL"}
            <button className="primary" disabled={busy}>
              Predict
            </button>
          </div>
        </form>
        {error && <p role="alert">{error}</p>}
        <article>
          <b>{trial ? "Predicted result" : "Current vessel"}</b>
          <p>
            {Number(sample.ml.toFixed(3))} mL · pH{" "}
            {ph(sample)?.toFixed(2) ?? "—"} · {sample.temp.toFixed(2)} °C
          </p>
          <strong>{sample.last}</strong>
          {sample.steps.map((s, j) => (
            <div key={j}>
              <p>{s.equation}</p>
              <Calculation step={s} go={go} />
            </div>
          ))}
          {sample.notes.map((n) => (
            <p key={n}>{n}</p>
          ))}
          {sample.warning && <p className="warn">{sample.warning}</p>}
          {trial && (
            <button disabled={busy} onClick={clear}>
              Return to current vessel
            </button>
          )}
        </article>
      </section>
      <section>
        <h3>
          <Atom /> Ask about {trial ? "the prediction" : v.label}
        </h3>
        <p>
          The local tutor matches questions to lab calculations. ChemMCP checks
          the selected reference molecule.
        </p>
        <select
          disabled={busy}
          aria-label="Reference molecule"
          value={molecule}
          onChange={(e) => pick(e.target.value)}
        >
          {moleculeChoices().map((x) => (
            <option key={x.CID}>{x.Title}</option>
          ))}
        </select>
        <div className="examples">
          {[
            "Explain reaction",
            "Why this pH?",
            "Mass and yield",
            "Heat released",
            "Functional groups",
          ].map((q) => (
            <button disabled={busy} key={q} onClick={() => ask(q)}>
              {q}
            </button>
          ))}
        </div>
        <form
          className="ask"
          onSubmit={(e) => {
            e.preventDefault();
            void ask(input);
          }}
        >
          <input
            maxLength={220}
            value={input}
            onChange={(e) => type(e.target.value)}
            placeholder="Why did a solid form?"
            aria-label="Chemistry question"
          />
          <button disabled={busy} className="primary" aria-label="Ask">
            <Send />
          </button>
        </form>
        <div aria-live="polite">
          {busy && <p>Checking…</p>}
          {messages.map((m, j) => (
            <article key={j}>
              <b>{m.question}</b>
              <p>{m.answer}</p>
              <small>{m.source}</small>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
