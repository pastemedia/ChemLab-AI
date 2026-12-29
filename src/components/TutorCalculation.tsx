import { useEffect, useRef, useState } from "react";
import {
  calculationPrompt,
  checkCalculation,
  questionValues,
  type Quantity,
} from "../aiCalculation.ts";
import { requestModel, type TutorConnection } from "../tutorModel.ts";
import { nameOf, type Vessel } from "../chemistry.ts";
import { aqueous } from "../equilibrium.ts";

export function TutorCalculation({
  sample,
  connection,
  question,
  example,
}: {
  sample: Vessel;
  connection: TutorConnection;
  question: string;
  example: () => void;
}) {
  const [share, setShare] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [answer, setAnswer] = useState<
    ReturnType<typeof checkCalculation> & { question: string }
  >();
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const measurements: Quantity[] = [
    { label: "Sample volume", value: sample.ml / 1000, unit: "L" },
    { label: "Sample temperature", value: sample.temp + 273.15, unit: "K" },
  ];
  const eq = !sample.frozen && aqueous(sample);
  if (eq)
    measurements.push({ label: "Ideal [H⁺]", value: eq.hydrogen, unit: "M" });
  for (const [id, n] of Object.entries(sample.q))
    if (n > 0)
      measurements.push({
        label: "Inventory " + nameOf(id),
        value: n / 1000,
        unit: "mol",
      });
  async function calculate() {
    const controller = new AbortController();
    active.current = controller;
    setError("");
    setBusy(true);
    setAnswer(undefined);
    try {
      const quantities = questionValues(question);
      if (share) quantities.push(...measurements);
      const reply = await requestModel(
        connection,
        calculationPrompt,
        {
          question,
          quantities: quantities.map((q, index) => ({ index, ...q })),
        },
        controller.signal,
      );
      if (!controller.signal.aborted)
        setAnswer({
          ...checkCalculation(reply, question, quantities),
          question,
        });
    } catch (e) {
      if (!controller.signal.aborted) setError((e as Error).message);
    } finally {
      if (active.current === controller) {
        active.current = null;
        setBusy(false);
      }
    }
  }
  return (
    <div className="model-settings">
      <button
        type="button"
        onClick={() => {
          if (busy) {
            active.current?.abort();
            active.current = null;
            setBusy(false);
          } else void calculate();
        }}
        disabled={!busy && !question.trim()}
      >
        {busy ? "Cancel calculation" : "Calculate with AI"}
      </button>{" "}
      <button type="button" onClick={example} disabled={busy}>
        Try example
      </button>
      <p>
        Enter a calculation above with units. The model receives your question.
        ChemLab checks the arithmetic.
      </p>
      <label className="share-sample">
        <input
          type="checkbox"
          checked={share}
          disabled={busy}
          onChange={(e) => setShare(e.target.checked)}
        />
        Include sample measurements
      </label>
      {share && (
        <small>
          {measurements
            .map((q) => q.label + " " + q.value + " " + q.unit)
            .join(" · ")}
        </small>
      )}
      {error && <p role="alert">{error}</p>}
      {answer && (
        <article aria-live="polite">
          <b>{answer.question}</b>
          <p>
            {answer.equation}
            {"\n"}
            {answer.inputs}
          </p>
          <strong>Calculated result · {answer.result}</strong>
          <p>{answer.note}</p>
          <small>
            {connection.model} · Check the selected formula and inputs.
          </small>
        </article>
      )}
    </div>
  );
}
