# Alchemist Engine · PubChem reaction audit

## Scope and reproduction

Run `npm run test:pubchem` to parse the bundled records with RDKit, prepare imports, and test aqueous stocks. Run `npm test` for numerical reference cases. To exercise the live interface, start the development server and run `LIVE_PUBCHEM=1 node tests/e2e/check-pubchem-reaction.mjs`. Omit the environment variable to use the recorded potassium bromide response.

The test uses 10 mL of each nominal 0.10 M stock at 22 °C. These virtual concentrations test the program and do not establish that each compound is soluble or stable at that concentration.

| Check | Result |
| --- | --- |
| Records parsed | 73 |
| Aqueous models selected | 14 electrolytes, 4 existing molecular models, 3 carboxylic acids |
| Records without an automatic aqueous model | 52 retained as unknown |
| Distinct supported pairs | 210 tested in both orders, 420 mixes |
| Live PubChem check | Potassium bromide (CID 253877) and silver nitrate (CID 24470) produced 0.999988 mmol of simulated AgBr from 1 mmol of each stock |

The audit checks atom and charge balance for every emitted step, final net charge, finite nonnegative inventories, pH, gas and inventory agreement between mixing orders. It checks coupled convergence and saturation of predicted solids above 10⁻⁷ mmol for each pair. These tests check consistency within the model. They do not establish experimental yields for the 210 pairs.

## Numerical findings

- **Sulfuric acid.** The old 0.10 M ideal pH was 0.699. Using the approximate second dissociation constant 0.012 from [PubChem CID 1118](https://pubchem.ncbi.nlm.nih.gov/compound/1118#section=Dissociation-Constants) (pKₐ₂ ≈ 1.92), the ideal pH is 0.959. For initial concentration C and free sulfate x, solve x² + (C + Kₐ₂)x − Kₐ₂C = 0. Hydrogen ion concentration equals C + x. The regression covers 0.001–0.20 M and checks suppression of calcium sulfate precipitation by acid.
- **Hydrogen peroxide.** [CID 784](https://pubchem.ncbi.nlm.nih.gov/compound/784#section=Dissociation-Constants) reports pKₐ 11.62. Including water ionization gives ideal pH ≈ 6.30 for 0.10 M at 25 °C. Commercial stabilizers are outside this model.
- **Carboxylic acids.** The detailed report now counts the parent and conjugate even at formal equivalence. The propionic acid test checks the activity ratio against pKₐ 4.874 from [CID 1032](https://pubchem.ncbi.nlm.nih.gov/compound/1032#section=Dissociation-Constants).
- **Competing solids.** Holding pH fixed during precipitation caused oscillations. Trial hydroxide and carbonate changes now rebalance charge. When a supported divalent metal carbonate and hydroxide coexist, the solver checks both solubility products together. Starting from dissolved Fe²⁺, sulfate and sodium carbonate, the 22 °C example converged in 31 iterations. The previous calculation failed to converge within 80. The pH instrument withholds unconverged coupled results.
- **Import integrity.** A conflicting charge blocks import. A changed saved structure cannot reuse its original reaction assignment. Dissociation alone no longer counts as a net reaction.

## Interpretation limits

The bench tracks analytical amounts and stoichiometric reactions. Its ideal pH uses dissolved family totals. The pH instrument also solves for activities, complexes and competing solids, so the two results can differ. The fast bench solubility calculation uses explicit strong-acid equivalents for sulfate protonation. The coupled calculation also considers other equilibria. Davies corrections are capped at 0.5 M ionic strength. Most acid constants are near-room-temperature approximations.

Unknown means insufficient model coverage. It does not imply inertness or safety. A supplied weak-acid pKₐ can inform pH without establishing a reaction pathway. Predictions do not cover arbitrary structures, phases, concentrated solutions or all competing reactions.
