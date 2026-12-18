# ChemLab

A browser-based high school chemistry sandbox. Requires WebGL 2 and a modern browser. Built and tested with Node 24.

## Run

Install dependencies with `npm ci`, then run `npm run dev` and visit http://localhost:3000. Use `npm run build` for the production files in dist. Serve that directory at the root of a static website over HTTP.

## Try it

Choose Pour, then transfer 25 mL from Beaker A to Flask B. Look for the blue solid and the net ionic equation in the inspector. Undo the transfer or reset to empty glassware. Select a vessel before adding reagents. Use Measure to record a reading, and Notebook to enter observations or print. The browser stores the current lab and one manual snapshot in IndexedDB. Clearing site data removes both.

## Model limits

Amounts are in mmol and mL. Aqueous reagents use 0.10 mol/L stocks unless marked as indicators or water. The simulator consumes limiting ions in a fixed rule order, with additive volumes and instant mixing. Pouring leaves solids behind. Colour, pH and temperature are illustrative. The model assumes a water-like density, ignores solvent volume changes, and omits many equilibria, redox pathways, gas hazards and reaction kinetics. Heating sets a target temperature. The particle diagram is schematic. Unsupported reactions are not evidence that chemicals can be safely combined. Use only for virtual exploration.

## Verification

Run `npm test` for chemistry tests. With the dev server running, use `node check.mjs` for the browser smoke test on a Linux machine with Chromium at /usr/bin/chromium. This creates desktop, reaction and phone screenshots.

## Sound and motion

The speaker button toggles locally synthesized sound effects. Sound starts with a lab action and the browser remembers mute separately from the lab snapshot. The operating system's reduced-motion preference disables transient 3D effects independently of sound. Heating and cooling use orange and blue rings. Fizzing is reserved for simulated gas production. Run `node check-effects.mjs` with the same browser setup as the smoke test to check audio cues, persistence and mobile layout.

## ChemGraph and Alchemist Engine

Open ChemGraph in the top bar, select a node, or search by name or formula. Compare records with Compare, and open the Formula calculator for composition and mass. Examples include Al2(SO4)3, CuSO4·5H2O, NH4+ and SO4^2-. Enter a caret or superscript for a multiple charge. Formula matches do not establish structure or create a new validated lab stock. Only entries marked as lab reagents can be added to the bench.

The graph contains 118 elements and 133 unique neutral, multi-element formulas, including reference records and reaction products. The 75 selectable stock entries also include metals, water and indicators. The chemical names and species IDs in saved vessels are unchanged. The additive save upgrade preserves legacy notebook entries and results without inferring missing historical calculations.

The TypeScript API runs locally. ChemGraph.lookup accepts names or formulas. ChemGraph.get and ChemGraph.related use record IDs, including element:Cu for elemental copper and Cu for aqueous copper(II). AlchemistEngine.evaluate accepts {ml,temp,q}, where temp is Celsius and q maps modeled species IDs to mmol. It returns a new composition, status, notes, and steps. Each step gives balanced inputs and outputs, consumed and produced mass, limiting species and the driving rule. AlchemistEngine.explain formats a step. The old serialized event format remains available for saved labs.

Precipitation compares the concentration product with a rounded Ksp and then approximates complete reaction. The model orders competing precipitates by supersaturation, uses standard potentials for selected metal displacement, and stops after eight passes. It does not solve coupled equilibria or predict reaction rates. Water and gas products appear in the step accounting, with water folded into the solvent and gas vented. The bath can freeze and melt pure water, using a fixed-volume approximation. Acetic acid and acetate use ideal dilute-solution approximations. Other salt pH values can be rough estimates. Hazard and incompatibility flags are incomplete.

The bundled periodic-table dataset supplies atomic data. For comparison of rounded constants see OpenStax Chemistry 2e appendices G (thermodynamic data), H (acid constants), J (solubility products), and L (standard potentials), at https://openstax.org/books/chemistry-2e/pages/1-introduction . Numeric reference fields are partial. Solid form, ionic strength, and temperature can change values.

Run `node check-graph.mjs` with the live dev server for navigation, calculator, comparison, reaction, persistence and narrow-screen checks.
