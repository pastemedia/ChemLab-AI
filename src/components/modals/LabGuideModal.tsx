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
        Start with clean glassware or use Reset lab to choose your first vessel.
        Open Experiment to add a reagent at regular intervals, transfer from a
        second vessel or observe an existing mixture. Pin a curve and change one
        setting to compare outcomes. Pause or rewind, then apply a point to
        continue working with the products.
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
