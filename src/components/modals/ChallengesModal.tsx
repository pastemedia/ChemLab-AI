import React, { useEffect, useState } from "react";
import { Copy } from "lucide-react";
import type { Lab } from "../../data.ts";
import {
  createUnknownLab,
  gradeUnknown,
  type UnknownMode,
} from "../../unknowns.ts";

const CHALLENGES = [
  [
    "Neutralisation",
    "Bring an acidic sample to neutral pH at its temperature.",
    "Use equal volumes of HCl and NaOH.",
  ],
  [
    "Precipitation",
    "Make a visible solid from two solutions.",
    "Try copper sulfate and sodium hydroxide.",
  ],
  [
    "Gas evolution",
    "Release carbon dioxide.",
    "Combine bicarbonate and hydrochloric acid.",
  ],
  [
    "Displacement",
    "Deposit a new metal on a sample.",
    "Add zinc to copper sulfate solution.",
  ],
] as const;

export function ChallengesModal({
  lab,
  onSetLab,
  onCommit,
  onRestoreLab,
  onClose,
  onShowToast,
}: {
  lab: Lab;
  onSetLab: (lab: Lab) => void;
  onCommit: (lab: Lab, replaceNotes?: boolean) => void;
  onRestoreLab: (lab: Lab) => void;
  onClose: () => void;
  onShowToast: (message: string) => void;
}) {
  const [unknownAnswer, setUnknownAnswer] = useState("");
  const [unknownSeedInput, setUnknownSeedInput] = useState("");

  useEffect(() => {
    setUnknownAnswer(lab.assignment?.choices?.[0] ?? "");
  }, [lab.assignment?.mode, lab.assignment?.seed]);

  return (
    <>
      <section className="unknown-panel">
        <h3>Autograded Unknown Labs</h3>
        <p>
          Launch a deterministic randomised mystery lab. Share the link so every
          student receives the exact same unknown seed.
        </p>
        <div className="quick export-row">
          {(
            [
              ["titration", "Unknown Acid Titration"],
              ["cation", "Qualitative Cation ID"],
              ["organic", "Unknown Organic ID"],
            ] as [UnknownMode, string][]
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              className={lab.assignment?.mode === mode ? "active-mode" : ""}
              onClick={() => {
                const parsed = Number(unknownSeedInput.trim());
                const seed =
                  Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
                const nextLab = createUnknownLab(mode, seed);
                onCommit(nextLab);
                onRestoreLab(nextLab);
                onShowToast(
                  `Started ${label} (seed #${nextLab.assignment?.seed})`,
                );
              }}
            >
              {label}
            </button>
          ))}
          <input
            aria-label="Optional seed"
            placeholder="Seed (optional)"
            value={unknownSeedInput}
            onChange={(event) => setUnknownSeedInput(event.target.value)}
            style={{ maxWidth: 140 }}
          />
        </div>

        {lab.assignment &&
          (() => {
            const assignment = lab.assignment;
            const shareUrl = `${window.location.origin}${window.location.pathname}?unknown=${assignment.mode}&seed=${assignment.seed}`;
            return (
              <div className="unknown-active">
                <p>
                  <b>Active:</b> {assignment.prompt}
                </p>
                <form
                  className="unknown-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const graded = gradeUnknown(assignment, unknownAnswer);
                    onSetLab({
                      ...lab,
                      assignment: graded,
                      log: [
                        `${graded.passed ? "✓" : "✗"} ${lab.challenge} (${graded.submitted})`,
                        ...lab.log,
                      ],
                    });
                  }}
                >
                  {assignment.mode === "titration" ? (
                    <input
                      aria-label="Submitted molarity (mol/L)"
                      type="number"
                      step="any"
                      min="0.001"
                      placeholder="Enter mol/L (e.g. 0.1120)"
                      value={unknownAnswer}
                      onChange={(event) => setUnknownAnswer(event.target.value)}
                      required
                    />
                  ) : (
                    <select
                      aria-label="Identify unknown"
                      value={unknownAnswer}
                      onChange={(event) => setUnknownAnswer(event.target.value)}
                    >
                      {(assignment.choices ?? []).map((choice) => (
                        <option key={choice} value={choice}>
                          {choice}
                        </option>
                      ))}
                    </select>
                  )}
                  <button className="primary" type="submit">
                    Submit answer
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSetLab({
                        ...lab,
                        items: lab.items.map((item) => ({
                          ...item,
                          mystery: false,
                        })),
                      });
                      onShowToast(
                        `Revealed: ${assignment.answer}${assignment.unit ? " " + assignment.unit : ""}`,
                      );
                    }}
                  >
                    Reveal sample
                  </button>
                </form>
                {assignment.graded && assignment.feedback && (
                  <p
                    className={assignment.passed ? "grade-pass" : "grade-fail"}
                  >
                    {assignment.feedback}
                  </p>
                )}
                <div className="share-url">
                  <code>{shareUrl}</code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(shareUrl).catch(() => {});
                      onShowToast("Assignment link copied");
                    }}
                  >
                    <Copy size={14} />
                    Copy link
                  </button>
                </div>
              </div>
            );
          })()}
      </section>

      <h3>Guided Sandbox Challenges</h3>
      <p>Pick an optional goal. Your current bench stays in place.</p>
      {CHALLENGES.map(([title, description, hint]) => (
        <article key={title}>
          <b>{title}</b>
          <p>{description}</p>
          <details>
            <summary>Hint</summary>
            {hint}
          </details>
          <button
            className="primary"
            onClick={() => {
              onSetLab({
                ...lab,
                challenge: lab.challenge === title ? "" : title,
              });
              onClose();
            }}
          >
            {lab.challenge === title ? "End challenge" : "Try challenge"}
          </button>
        </article>
      ))}
    </>
  );
}
