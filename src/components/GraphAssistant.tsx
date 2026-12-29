import { useEffect, useState, useRef } from "react";
import {
  graphContext,
  graphInstructions,
  readGraphAnswer,
} from "../graphAssistant.ts";
import { requestModel, type TutorConnection } from "../tutorModel.ts";
import { TutorSettings } from "./TutorSettings.tsx";
import type { Entry } from "../graph.ts";

export function GraphAssistant({
  entries,
  properties,
  go,
  connection,
  onConnection,
}: {
  entries: Entry[];
  properties: (entry: Entry) => Record<string, string>;
  go: (id: string) => void;
  connection?: TutorConnection;
  onConnection: (value?: TutorConnection) => void;
}) {
  const compare = entries.length === 2;
  const [question, setQuestion] = useState(
    compare
      ? "How do these chemicals differ?"
      : "What do these properties tell me about this chemical?",
  );
  const [reply, setReply] = useState<ReturnType<typeof readGraphAnswer>>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const context = graphContext(entries, properties);
  function stop() {
    active.current?.abort();
    active.current = null;
    setBusy(false);
    setError("");
    setReply(undefined);
  }
  async function ask() {
    if (!connection || !question.trim() || busy) return;
    const controller = new AbortController();
    active.current = controller;
    setReply(undefined);
    setError("");
    setBusy(true);
    try {
      const answer = await requestModel(
        connection,
        graphInstructions,
        { question: question.trim(), records: context.data },
        controller.signal,
      );
      if (!controller.signal.aborted)
        setReply(readGraphAnswer(answer, context));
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
    <section className="graph-ai" aria-label="ChemGraph AI">
      <strong>
        {compare ? "Compare records with AI" : "Explore this record with AI"}
      </strong>
      {!connection && (
        <>
          <p>
            Connect a model here or in Lab tutor. Both tools share this tab’s
            connection.
          </p>
          <TutorSettings onChange={onConnection} />
        </>
      )}
      {connection && (
        <>
          <p>
            Send your question and {compare ? "both records" : "this record"} to{" "}
            <b>{connection.model}</b>. Provider fees may apply.
          </p>
          <details>
            <summary>Preview shared properties and links</summary>
            <pre>{JSON.stringify(context.data, null, 2)}</pre>
          </details>
          <div className="examples">
            {[
              compare
                ? "Which differences matter most?"
                : "Explain the key properties",
              "What do the graph links mean?",
              "Which data are uncertain?",
            ].map((q) => (
              <button
                disabled={busy}
                key={q}
                onClick={() => {
                  stop();
                  setQuestion(q);
                }}
              >
                {q}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void ask();
            }}
          >
            <input
              aria-label="ChemGraph question"
              maxLength={300}
              value={question}
              onChange={(e) => {
                stop();
                setQuestion(e.target.value);
              }}
              disabled={busy}
            />
            {busy ? (
              <button type="button" onClick={stop}>
                Cancel question
              </button>
            ) : (
              <button className="primary" disabled={!question.trim()}>
                Ask ChemGraph
              </button>
            )}
          </form>
          <button
            type="button"
            onClick={() => {
              stop();
              onConnection(undefined);
            }}
          >
            Disconnect AI
          </button>
          {error && <p role="alert">{error}</p>}
          {reply && (
            <article aria-live="polite">
              <strong>AI interpretation</strong>
              <p>{reply.answer}</p>
              {reply.facts.length > 0 && (
                <>
                  <strong>Check against ChemGraph</strong>
                  {reply.facts.map((f) => (
                    <p key={f.ref}>
                      <b>
                        {f.ref} · {f.record} · {f.property}
                      </b>{" "}
                      {f.target ? (
                        <button onClick={() => go(f.target!)}>
                          {f.value} ↗
                        </button>
                      ) : (
                        f.value
                      )}
                    </p>
                  ))}
                  <small>
                    Citations point to real fields. Verify the model’s
                    interpretation.
                  </small>
                </>
              )}
            </article>
          )}
        </>
      )}
    </section>
  );
}
