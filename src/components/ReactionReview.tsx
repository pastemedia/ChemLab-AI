import { useEffect, useRef, useState } from "react";
import type { Vessel } from "../chemistry.ts";
import { AlchemistEngine } from "../engine.ts";
import { reactionPrompt } from "../reactionReview.ts";
import { requestModel, type TutorConnection } from "../tutorModel.ts";
import { Calculation } from "./Calculation.tsx";

export function ReactionReview({
  sample,
  connection,
  go,
}: {
  sample: Vessel;
  connection: TutorConnection;
  go: (id: string) => void;
}) {
  const [answer, setAnswer] =
    useState<ReturnType<typeof AlchemistEngine.reviewReaction>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  let data;
  try {
    data = AlchemistEngine.reactionContext(sample);
  } catch (e) {
    return <p>{(e as Error).message}</p>;
  }
  const payload = data;
  async function run() {
    const controller = new AbortController();
    active.current = controller;
    setAnswer(undefined);
    setBusy(true);
    setError("");
    try {
      const reply = await requestModel(
        connection,
        reactionPrompt,
        payload,
        controller.signal,
      );
      if (!controller.signal.aborted)
        setAnswer(AlchemistEngine.reviewReaction(sample, reply));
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
      <strong>Alchemist Engine · AI review</strong>
      <p>
        Ask {connection.model} to propose a reaction. The engine checks atom and
        charge balance and compares it with the simulation. Your bench stays
        unchanged.
      </p>
      <details>
        <summary>Preview what will be sent</summary>
        <pre>{JSON.stringify(payload, null, 2)}</pre>
      </details>
      <p>
        Shares the listed species, amounts, properties, temperature and volume
        with the selected model.
      </p>
      <button
        type="button"
        className="primary"
        onClick={() => {
          if (busy) {
            active.current?.abort();
            active.current = null;
            setBusy(false);
          } else void run();
        }}
      >
        {busy ? "Cancel reaction review" : "Review reaction with AI"}
      </button>
      {error && <p role="alert">{error}</p>}
      {answer && (
        <article aria-live="polite">
          <b>
            {answer.status === "matched"
              ? "Matches engine stoichiometry"
              : answer.status === "hypothesis"
                ? "Unverified hypothesis"
                : "Insufficient evidence"}
          </b>
          {answer.equation && <p>{answer.equation}</p>}
          <p>{answer.detail}</p>
          {answer.step && <Calculation step={answer.step} go={go} />}
        </article>
      )}
    </div>
  );
}
