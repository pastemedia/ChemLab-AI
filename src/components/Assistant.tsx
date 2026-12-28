import React, { useEffect, useRef, useState } from "react";
import { Atom, FlaskConical, Send } from "lucide-react";
import { library, ph, usesMmol, type Vessel } from "../chemistry.ts";
import { classify, explainSample, predict } from "../tutor.ts";
import { analyse, chemmcp, moleculeChoices, reference } from "../structures.ts";
import { Calculation } from "./Explorer.tsx";

type TutorMessage = {
  id: number;
  question: string;
  answer: string;
  source: string;
};

type OnDeviceSession = {
  prompt: (prompt: string, options: { signal: AbortSignal }) => Promise<string>;
  destroy: () => void;
};

type OnDeviceLanguageModel = {
  availability: () => Promise<string>;
  create: () => Promise<OnDeviceSession>;
};

const PRESET_QUESTIONS = [
  "Explain reaction",
  "Why this pH?",
  "Mass and yield",
  "Heat released",
  "Functional groups",
];

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(
      () => reject(new Error("Timed out")),
      timeoutMs,
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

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

  const nextMessageIdRef = useRef(1);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const sample = trialVessel ?? currentVessel;

  function clearPrediction() {
    setTrialVessel(null);
    setErrorMessage("");
    setMessages([]);
  }

  async function enhanceWithOnDeviceAi(
    messageId: number,
    intent: string,
    baseAnswer: string,
  ) {
    // Use a local browser language model only if already installed and responsive.
    // Calculations stay authoritative and the deterministic answer is already shown.
    const model = (
      window as unknown as { LanguageModel?: OnDeviceLanguageModel }
    ).LanguageModel;
    if (!model) return;

    try {
      const availability = await withTimeout(model.availability(), 1500);
      if (availability !== "available" || !mountedRef.current) return;

      const session = await withTimeout(model.create(), 3000);
      try {
        const summary = await withTimeout(
          session.prompt(
            "Provide a single conceptual sentence for a high school student about " +
              intent +
              ". Use only the supplied observation. No numbers, procedure, safety advice or further predictions. Observation: " +
              baseAnswer,
            { signal: AbortSignal.timeout(7500) },
          ),
          8000,
        );
        if (summary && summary.length < 450 && mountedRef.current) {
          setMessages((previous) =>
            previous.map((message) =>
              message.id === messageId
                ? {
                    ...message,
                    answer:
                      message.answer +
                      "\n\nAI explanation (check against the calculation) · " +
                      summary,
                    source: message.source + " · On-device AI",
                  }
                : message,
            ),
          );
        }
      } finally {
        session.destroy();
      }
    } catch {
      /* On-device AI enhancement is optional; keep the deterministic answer. */
    }
  }

  async function askQuestion(question: string) {
    if (!question.trim() || isBusy) return;
    setQuestionInput("");
    const intent = classify(question);
    const messageId = nextMessageIdRef.current++;

    if (intent !== "structure") {
      const answer = explainSample(sample, intent);
      const source = "Local tutor · Alchemist Engine";
      setMessages((previous) =>
        [{ id: messageId, question, answer, source }, ...previous].slice(0, 10),
      );
      if (intent !== "unknown") {
        void enhanceWithOnDeviceAi(messageId, intent, answer);
      }
      return;
    }

    setIsBusy(true);
    let answer = explainSample(sample, intent);
    let source = "Local tutor · Alchemist Engine";
    try {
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
    } catch {
      answer = "Structure analysis unavailable. Open ChemGraph to retry.";
    } finally {
      if (mountedRef.current) {
        setMessages((previous) =>
          [{ id: messageId, question, answer, source }, ...previous].slice(
            0,
            10,
          ),
        );
        setIsBusy(false);
      }
    }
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
              setAmountText(usesMmol(nextIndex) ? "1" : "25");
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
              max={
                usesMmol(reagentIndex)
                  ? 100
                  : currentVessel.cap - currentVessel.ml
              }
              required
              step="any"
              onChange={(event) => {
                setAmountText(event.target.value);
                clearPrediction();
              }}
            />
            {usesMmol(reagentIndex) ? "mmol" : "mL"}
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
          <Atom /> Ask about{" "}
          {trialVessel ? "the prediction" : currentVessel.label}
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
          {messages.map((message) => (
            <article key={message.id}>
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
