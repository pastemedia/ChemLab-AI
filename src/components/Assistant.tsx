import React, { useState } from "react";
import { Atom, FlaskConical, Send } from "lucide-react";
import { library, ph, solid, type Vessel } from "../chemistry.ts";
import { classify, explainSample, predict } from "../tutor.ts";
import {
  analyse,
  chemmcp,
  moleculeChoices,
  reference,
} from "../structures.ts";
import { Calculation } from "./Explorer.tsx";

type TutorMessage = { question: string; answer: string; source: string };

const PRESET_QUESTIONS = [
  "Explain reaction",
  "Why this pH?",
  "Mass and yield",
  "Heat released",
  "Functional groups",
];

export function Assistant({
  v: currentVessel,
  go,
}: {
  v: Vessel;
  go: (id: string) => void;
}) {
  const [trialVessel, setTrialVessel] = useState<Vessel | null>(null);
  const [reagentIndex, setReagentIndex] = useState(currentVessel.q.Cu ? 1 : 2);
  const [amountText, setAmountText] = useState("25");
  const [errorMessage, setErrorMessage] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [questionInput, setQuestionInput] = useState("");
  const [messages, setMessages] = useState<TutorMessage[]>([]);
  const [selectedMolecule, setSelectedMolecule] = useState("Ethanol");

  const sample = trialVessel ?? currentVessel;

  function clearPrediction() {
    setTrialVessel(null);
    setErrorMessage("");
    setMessages([]);
  }

  async function askQuestion(question: string) {
    if (!question.trim() || isBusy) return;
    setIsBusy(true);
    setQuestionInput("");
    const intent = classify(question);
    let answer = explainSample(sample, intent);
    let source = "Local tutor · Alchemist Engine";

    try {
      if (intent === "structure") {
        const choices = moleculeChoices();
        const item =
          choices
            .sort((first, second) => second.Title.length - first.Title.length)
            .find((candidate) =>
              question.toLowerCase().includes(candidate.Title.toLowerCase()),
            ) ??
          reference(selectedMolecule) ??
          choices[0];

        if (!item) {
          answer =
            "Selected reference molecule is no longer cached. Choose another molecule from the list.";
          source = "Local tutor";
        } else {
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
        }
      } else if (intent !== "unknown") {
        // Use a local browser language model only if already installed. Calculations stay authoritative.
        const model = (window as unknown as {
          LanguageModel?: {
            availability: () => Promise<string>;
            create: () => Promise<{
              prompt: (
                prompt: string,
                options: { signal: AbortSignal },
              ) => Promise<string>;
              destroy: () => void;
            }>;
          };
        }).LanguageModel;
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
      if (intent === "structure") {
        answer = "Structure analysis unavailable. Open ChemGraph to retry.";
      }
    }

    setMessages((previous) =>
      [{ question, answer, source }, ...previous].slice(0, 10),
    );
    setIsBusy(false);
  }

  return (
    <div className="tutor">
      <section>
        <h3>
          <FlaskConical /> {currentVessel.label} · Predict a change
        </h3>
        <p>
          Try adding a reagent to a copy of this vessel. Your bench stays
          unchanged.
        </p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            clearPrediction();
            try {
              setTrialVessel(
                predict(currentVessel, reagentIndex, Number(amountText)),
              );
            } catch (error) {
              setErrorMessage((error as Error).message);
            }
          }}
        >
          <select
            disabled={isBusy}
            aria-label="Trial reagent"
            value={reagentIndex}
            onChange={(event) => {
              const nextIndex = Number(event.target.value);
              setReagentIndex(nextIndex);
              setAmountText(solid(nextIndex) ? "1" : "25");
              clearPrediction();
            }}
          >
            {library.map(([formula, name], index) => (
              <option key={index} value={index}>
                {formula} · {name}
              </option>
            ))}
          </select>
          <div className="trial">
            <input
              disabled={isBusy}
              aria-label="Trial amount"
              type="number"
              value={amountText}
              min=".01"
              max={solid(reagentIndex) ? 100 : currentVessel.cap - currentVessel.ml}
              required
              step="any"
              onChange={(event) => {
                setAmountText(event.target.value);
                clearPrediction();
              }}
            />
            {solid(reagentIndex) ? "mmol" : "mL"}
            <button className="primary" disabled={isBusy}>
              Predict
            </button>
          </div>
        </form>
        {errorMessage && <p role="alert">{errorMessage}</p>}
        <article>
          <b>{trialVessel ? "Predicted result" : "Current vessel"}</b>
          <p>
            {Number(sample.ml.toFixed(3))} mL · pH{" "}
            {ph(sample)?.toFixed(2) ?? "—"} · {sample.temp.toFixed(2)} °C
          </p>
          <strong>{sample.last}</strong>
          {sample.steps.map((step, index) => (
            <div key={index}>
              <p>{step.equation}</p>
              <Calculation step={step} go={go} />
            </div>
          ))}
          {sample.notes.map((note) => (
            <p key={note}>{note}</p>
          ))}
          {sample.warning && <p className="warn">{sample.warning}</p>}
          {trialVessel && (
            <button disabled={isBusy} onClick={clearPrediction}>
              Return to current vessel
            </button>
          )}
        </article>
      </section>
      <section>
        <h3>
          <Atom /> Ask about {trialVessel ? "the prediction" : currentVessel.label}
        </h3>
        <p>
          The local tutor matches questions to lab calculations. ChemMCP checks
          the selected reference molecule.
        </p>
        <select
          disabled={isBusy}
          aria-label="Reference molecule"
          value={selectedMolecule}
          onChange={(event) => setSelectedMolecule(event.target.value)}
        >
          {moleculeChoices().map((choice) => (
            <option key={choice.CID}>{choice.Title}</option>
          ))}
        </select>
        <div className="examples">
          {PRESET_QUESTIONS.map((question) => (
            <button
              disabled={isBusy}
              key={question}
              onClick={() => void askQuestion(question)}
            >
              {question}
            </button>
          ))}
        </div>
        <form
          className="ask"
          onSubmit={(event) => {
            event.preventDefault();
            void askQuestion(questionInput);
          }}
        >
          <input
            maxLength={220}
            value={questionInput}
            onChange={(event) => setQuestionInput(event.target.value)}
            placeholder="Why did a solid form?"
            aria-label="Chemistry question"
          />
          <button disabled={isBusy} className="primary" aria-label="Ask">
            <Send />
          </button>
        </form>
        <div aria-live="polite">
          {isBusy && <p>Checking…</p>}
          {messages.map((message, index) => (
            <article key={index}>
              <b>{message.question}</b>
              <p>{message.answer}</p>
              <small>{message.source}</small>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
