import React from "react";
import { nameOf, type Vessel } from "../chemistry.ts";
import { ReactionResults } from "./InspectorPanel.tsx";

const PARTICLE_COLORS = ["#cec2ff", "#abe6ff", "#ffd3ac", "#95f1d4"];

export function MolecularView({
  vessel,
  onOpenGraph,
}: {
  vessel: Vessel;
  onOpenGraph: (id: string) => void;
}) {
  const entries = Object.entries(vessel.q);
  const totalAmount = entries.reduce((sum, [, amount]) => sum + amount, 0);

  if (vessel.mystery) {
    return (
      <>
        <p>{vessel.label} · Mystery sample</p>
        <p>
          Particle identities are hidden while this unknown lab is active. Use
          analytical instruments or wet-lab tests, then reveal the sample in
          Challenges.
        </p>
      </>
    );
  }

  return (
    <>
      <p>{vessel.label} · Schematic particle view</p>
      <div className="particles">
        {entries.flatMap(([id, amount], speciesIndex) => {
          const count = Math.max(1, Math.round((amount * 20) / totalAmount));
          return Array.from({ length: count }, (_, copyIndex) => (
            <b
              key={id + copyIndex}
              style={{
                background:
                  PARTICLE_COLORS[speciesIndex % PARTICLE_COLORS.length],
                animationDelay: -copyIndex * 0.28 + "s",
                order: (copyIndex * 7 + speciesIndex * 3) % 13,
              }}
            >
              {nameOf(id)}
            </b>
          ));
        })}
        {!entries.length && (vessel.ml ? "H₂O" : "Empty")}
      </div>
      <p>
        Approximate proportions. Water is hidden when solutes are present. Trace
        species are enlarged.
      </p>
      <ReactionResults vessel={vessel} onOpenGraph={onOpenGraph} />
    </>
  );
}
