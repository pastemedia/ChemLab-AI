import React from "react";

export function LabGuideModal() {
  return (
    <>
      <p>
        Select glassware, then choose a chemical. Drag glassware to move it, or
        drag the bench to rotate. Use Pour to transfer a sample and Measure to
        log a reading.
      </p>
      <p>
        Try pouring Flask B into Beaker A to form a blue precipitate. Reset for
        empty glassware.
      </p>
      <p>
        Alchemist Engine uses net ionic equations with Davies activity
        corrections, van &apos;t Hoff Ksp(T), complexation, and a coupled
        equilibrium solver. See Show calculation for masses, then click a
        product to open ChemGraph. Enable Real-time bench kinetics in the
        Kinetics simulator to step slow organic/catalytic reactions over time.
        Bottle colours are category cues. No visible change does not establish
        safety.
      </p>
    </>
  );
}
