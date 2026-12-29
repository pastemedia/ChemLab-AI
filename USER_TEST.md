# ChemLab student workflow test

This was an automated usability and functional review of the local working tree based on `501be37`. No students or teachers participated. The review used isolated browser profiles with synthetic observations, a production build, Chromium 156 on Linux and Node 24.22.3.

## What failed on the first run

| Priority | Reproduction and impact | Change and retest |
| --- | --- | --- |
| High | Record two samples and notes, open a shared titration link in the same browser, then return to the personal bench. The assignment overwrote the personal autosave. | Store linked assignments by mode and seed, separately from the personal bench. Verify both sets of notes after navigation and reload. Links without a seed receive a stable generated seed. |
| Medium | Write an observation containing commas, quotation marks and a line break. Export the notebook CSV. Vessel data and the action log appeared, but the observation was absent. | Include an escaped observations section and read the downloaded file back in the test. |
| Medium | Open Add chemical. The visible amount heading had no programmatic association with the number field. | Connect the field to its heading and find it by role and units. Also name the dialog, pour destination and notebook textarea. |

Autosave separation applies to assignment URLs. A manually saved snapshot is still a single shared slot. The change cannot reconstruct notes overwritten in a previous session.

## What was exercised

- **Independent experiment.** Start with clean glassware. Reject −5, 0 and 251 mL in a 250 mL vessel. With 10 mL in the source, attempt a 20 mL run, recover by reducing it to four 1 mL transfers, and verify 6 mL and 4 mL in the downloaded notebook. Undo returns the pair to 10 mL and 0 mL. Redo and reload restore the transfer and observation.
- **Playback and comparison.** Dose acid and base, seek to a chosen interval, pin a curve, adjust speed, reload a JSON setup, run a parallel temperature comparison, and overlay two measured CSV points. Check SVG, report and CSV download names.
- **Research instruments.** Transfer 25 mL of the simulated copper sulfate sample into the prepared flask. Scan the remaining solution with Raman, EPR, potentiostat, impedance and capillary electrophoresis. Scan the reacted flask with SEM–EDS, XPS and dynamic light scattering. For each instrument, inspect exported JSON for matching sample and instrument, numerical points, default settings and a changed trace after moving a dial. Verify stale results disappear and all eight notebook entries leave both vessel records unchanged.
- **Interaction and recovery.** Exercise 3D drag, 2D fallback, sound and mute, reduced motion, keyboard focus after Escape, sample switching, unsupported scans, assignment masking, ChemGraph navigation, RDKit and offline PubChem lookup. Check header and bench control centers at 320, 360, 390, 768, 1024 and 1440 CSS pixels wide. These viewport checks do not establish device or screen reader compatibility.

## Verification

The production build, formatting check, 59 JavaScript unit tests and four Python service tests passed. Seven existing Playwright suites ran against the initial production build. Two additional regression suites exercise the findings and instrument exports against the revised build. Run all nine with a local server and `LAB_URL=http://127.0.0.1:3000 npm run test:e2e`. Screenshots are isolated in a temporary directory.

## Questions for a live classroom pilot

Give students a blank virtual bench and ask them to investigate one variable of their choice, explain a signal using an appropriate instrument, save their evidence and resume their investigation after opening a shared challenge. Avoid naming interface controls in the task prompt.

Record first independent success, assistance required, wrong-vessel selections, recovery from an unavailable reading and whether each student can distinguish a simulated prediction from imported evidence. Collect observations separately for first-time and experienced students. Test on school hardware, including a touch device and keyboard-only navigation. No completion rates, learning outcomes or scientific validation can be inferred from the automated run.
