import { ArrowRight } from "lucide-react";
import { nameOf } from "../graph.ts";
import type { Step } from "../engine.ts";

const formatSig = (value: number) => Number(value.toPrecision(5));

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
