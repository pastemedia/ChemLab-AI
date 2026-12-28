# ChemLab

A browser-based high school chemistry sandbox. Requires WebGL 2 and a modern browser. Built and tested with Node 22.18+ / Node 24.

## Run

Install dependencies with `npm ci`, then run `npm run dev` and visit http://localhost:3000. Use `npm run build` for the production files in dist. Serve that directory at the root of a static website over HTTP.

## Try it

Choose Pour, then transfer 25 mL from Beaker A to Flask B. Look for the blue solid and the net ionic equation in the inspector. Undo the transfer or reset to empty glassware. Select a vessel before adding reagents. Use Measure to record a reading, and Notebook to enter observations or print. The browser stores the current lab and one manual snapshot in IndexedDB. Clearing site data removes both.

## Model limits

Amounts are in mmol and mL. Aqueous reagents use 0.10 mol/L stocks unless marked as indicators or water. The simulator applies reaction families in a defined order, with additive volumes and instant mixing. Pouring leaves solids behind. Colour, pH and temperature are illustrative. The model assumes a water-like density, ignores solvent volume changes, and omits many equilibria, redox pathways, gas hazards and reaction kinetics. Heating sets a target temperature. The particle diagram is schematic. Unsupported reactions are not evidence that chemicals can be safely combined. Use only for virtual exploration.

## Verification

Run `npm test` for chemistry and utility tests (`tests/unit.test.mjs`), `npm run typecheck` for TypeScript checks, and `npm run test:py` (`pytest server/test_analyze.py`) for Python service tests. With the dev or preview server running, use `node tests/e2e/check.mjs` for the browser smoke test (auto-detects Chromium/Chrome, or set `CHROMIUM_PATH` and `LAB_URL`). This creates desktop, reaction and phone screenshots.

## Sound and motion

The speaker button toggles locally synthesized sound effects. Sound starts with a lab action and the browser remembers mute separately from the lab snapshot. The operating system's reduced-motion preference disables transient 3D effects independently of sound. Heating and cooling use orange and blue rings. Fizzing is reserved for simulated gas production. Run `node tests/e2e/check-effects.mjs` with the same browser setup as the smoke test to check audio cues, persistence and mobile layout.

## ChemGraph and Alchemist Engine

Open ChemGraph in the top bar, select a node, or search by name or formula. Compare records with Compare, and open the Formula calculator for composition and mass. Examples include Al2(SO4)3, CuSO4·5H2O, NH4+ and SO4^2-. Enter a caret or superscript for a multiple charge. Formula matches do not establish structure or create a new validated lab stock. Only entries marked as lab reagents can be added to the bench.

The graph contains 118 elements and 138 unique neutral, multi-element formulas, including reference records, bundled PubChem compounds, and reaction products. All of them are selectable on the experiment bench (`library`), covering aqueous acids, bases, salts, metals, precipitates, hydrated salts, metal oxides, organics, gases, elements, water, and indicators. The chemical names and species IDs in saved vessels are unchanged. The additive save upgrade preserves legacy notebook entries and results without inferring missing historical calculations.

The TypeScript API runs locally. ChemGraph.lookup accepts names or formulas. ChemGraph.get and ChemGraph.related use record IDs, including element:Cu for elemental copper and Cu for aqueous copper(II). AlchemistEngine.evaluate accepts {ml,temp,q}, where temp is Celsius and q maps modeled species IDs to mmol. It returns a new composition, status, notes, and steps. Each step gives balanced inputs and outputs, consumed and produced mass, limiting species and the driving rule. AlchemistEngine.explain formats a step. The old serialized event format remains available for saved labs.

Precipitation and redissolution use the ion product and tabulated Ksp. A scalar mass balance resolves competing solids sharing one ion. More general systems use bounded coordinate iteration. The reaction loop stops after eight passes and flags nonconvergence. Standard reduction potentials drive selected metal exchanges. It does not solve coupled equilibria or predict reaction rates. Water and gas products appear in the step accounting, with water folded into the solvent and gas vented. The bath can freeze and melt pure water, using a fixed-volume approximation. An ideal dilute charge balance estimates pH including acetate, carbonate, temperature-dependent water ionisation and selected first metal hydrolysis reactions. The acid and solid models are sequential, with analytical ion totals for the solid calculation. The simulation does not solve all phases and acid speciation simultaneously. Activity coefficients, complex ions, kinetics and temperature dependence of most constants are omitted. Displacement steps show ΔG° and log10 K using E° treated as constant over the bath range. Hazard and incompatibility flags are incomplete.

The bundled periodic-table dataset supplies atomic data. For comparison of rounded constants see OpenStax Chemistry 2e appendices G (thermodynamic data), H (acid constants), J (solubility products), and L (standard potentials), at https://openstax.org/books/chemistry-2e/pages/1-introduction . Numeric reference fields are partial. Solid form, ionic strength, and temperature can change values.

Run `node tests/e2e/check-graph.mjs` with the live server for navigation, calculator, comparison, reaction, persistence and narrow-screen checks, and `node tests/e2e/check-audit.mjs` for 3D drag and notebook undo/redo checks.

## Structure analysis and PubChem

Choose **ChemGraph → Structure** on a record, or search in ChemGraph and choose the PubChem result. Twenty records from [PubChem PUG REST](https://pubchem.ncbi.nlm.nih.gov/docs/pug-rest) ship in `src/pubchem.json`. Queries for other names and CIDs and explicit refreshes send only the lookup term to PubChem. The last 50 successful online records are cached locally. Check the CID, formula and charge before interpreting a result. PubChem records are references and cannot introduce unverified reagents.

Local SMILES runs RDKit MinimalLib in the browser. The structure viewer loads its WebAssembly file on first use. To work disconnected, keep the app running and open Structure once before disconnecting, or serve the built files locally. The RDKit license is bundled with the website. RDKit structural descriptors refer to the returned representation, which may differ from the species in solution.

## Lab tutor and predictions

**Lab tutor → Predict** evaluates a fresh copy of the selected vessel. It leaves the current experiment, history and saved notes intact. Questions about pH, product mass, heat, solubility and other supported topics are routed by a local nearest-example classifier to quantitative explanations. With an installed, available browser LanguageModel the tutor may additionally display a labelled AI explanation. No cloud AI key is required. The default tutor is limited to the supported question families. A prediction is educational and does not imply safety.

Select the molecule separately for structure questions. Functional group checks use two [ChemMCP](https://github.com/OSU-NLP-Group/ChemMCP) tools through the Python interface, with attribution and pinned upstream revision in `server/vendor`. Only the molecular SMILES is sent to the same-origin Python service when these checks are requested. Functional group patterns can overlap or miss groups. They are not used to decide reaction products.

## Running with the Python integration

Use Node 22.18+ (or 24) and Python 3.12. From the source directory on Linux or macOS run

```sh
npm ci
python3 -m venv .venv
.venv/bin/python -m pip install -r server/requirements.txt
npm run dev
```

On Windows use `.venv/Scripts/python.exe` for pip. For a local production-build check run `npm run build` followed by `npm run preview` with the dev server stopped. Both commands serve port 3000. The Vite middleware exposes only `POST /api/chemmcp` with a JSON object containing `smiles`, proxying to a single persistent `server/service.py` worker so RDKit loads once per session. Set `CHEMMCP_URL` to point at an already-running external instance (`python server/service.py`, which also exposes `GET /health`), or `CHEMLAB_PYTHON` to override the Python executable. Production hosting needs its own protected Python endpoint with the same contract. Static hosting alone supports the lab, browser RDKit, PubChem and local explanations, but omits Python functional group checks.

With the server running, use `node tests/e2e/check-upgrade.mjs` for structure, tutor and Python integration checks. The optional `node tests/e2e/check-pubchem.mjs` performs an actual glycerol lookup against PubChem from the development build and requires internet access.
