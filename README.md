# ChemLab

A browser-based 3D virtual chemistry lab with **Alchemist Engine**, **ChemGraph**, **RDKit WASM**, **PubChem**, **predicted ¹H/¹³C NMR**, **Arrhenius RK4 kinetics**, **autograded unknown labs**, and optional **ChemMCP** integration. Requires a modern browser (WebGL 2 recommended; includes an automatic interactive **2D SVG compatibility mode** when WebGL 2 is unavailable or when `?fallback2d=1` is passed). Built and tested with Node 22.18+ / Node 24.

## Install the portable lab

Download the ZIP for your system from [GitHub Releases](https://github.com/pastemedia/ChemLab-AI/releases/latest). Extract it and open `ChemLab.exe` on Windows, `ChemLab.command` on macOS or `./ChemLab` on Linux. Keep the terminal window open. Press Ctrl+C to stop the lab.

The launcher serves the bundled app at [127.0.0.1:47325](http://127.0.0.1:47325/) in your browser. No Node or Python installation is needed. The builds are unsigned. A Web ZIP is available for managed devices and school servers. See [installation instructions](release/INSTALL.txt) for checksums, offline features, optional services and removal.

To build all archives from source, install Node 24, Python 3.12 and Go 1.24 or newer. Run `npm ci`, `npm run build`, then `python3 release/package.py`. The ZIP files and SHA-256 checksums are written to `artifacts/`.

## Run

Install dependencies with `npm ci`, then run `npm run dev` and visit http://localhost:3000. Use `npm run build` for the production bundle in `dist/`. Serve that directory at the root of a static website over HTTP.

## Open-ended experiments

Fresh sessions open with clean glassware. Shared assignment links autosave separately by challenge and seed in this browser. Return to the Free Lab URL without the assignment parameters to resume your personal bench. Choose a first vessel under **Reset lab**, add equipment from the library or use any sample already on the bench. The sample solutions and guided challenges are optional.

1. Choose **Experiment**. Select the receiving vessel and either observe it, dose a stock or custom reagent, or connect a second vessel as a liquid source. Quantities apply **per interval**. Set the duration to zero for a dose-only series.
2. Choose an initial temperature, or keep the current one. A blank receiving vessel takes its starting temperature after the first addition. Optionally compare two starting temperatures, or select a bath and stirrer speed. Runs execute in a dedicated Web Worker.
3. Inspect the simulated readings, pause playback, scrub to an interval and expand reaction equations. Pin a curve before changing a setting. Comparisons align by interval, so check each run's dose and duration. Overlay measured data with a two-column numeric CSV of interval and value in the selected units, without a header.
4. **Apply interval** transfers that state to the bench, including any remaining liquid in the source, records an observation and enables timed kinetics. Continue with the products or undo the transfer. Other vessels stay unchanged.
5. Save a versioned JSON setup to reproduce the starting bench and sensor settings. This file includes custom reagent definitions. It excludes notebook text, profile and inventory. Use Report for a text record of each interval or SVG for a scalable graph. CSV exports contain calculated values, the selected simulated sensor reading and comparison data. Opening a setup replaces the bench and can be undone.

### Reading the model

- Equilibrium calculations run on mixing. Supported slower pathways use finite time steps. Timed mode cannot recover reactants already consumed in instant mode. Use the Kinetics control before mixing on the main bench when following a slow reaction.
- The optional bath uses Newton cooling with illustrative conductance `0.35 + 0.025 √rpm` W/K, assuming a solution heat capacity of 4.184 J/(mL K). Stirring changes heat exchange. Liquid mixing remains instantaneous.
- Open vessels release gases. Meter pressure scales the ideal volume of evolved gas. Headspace is unused nominal capacity. Bulk species molarity uses total liquid volume, and density assumes additive volumes and water at 1 g/mL. Conductivity uses dilute-limit estimates. These models do not establish physical safety.
- Sensor noise is seeded, uniform and bounded. Offset and resolution affect the displayed sensor channel only. A missing reading appears as a dash. Custom chemical properties are user supplied. Unsupported reactions and missing constants limit predictions.

## Virtual research instruments

Open **Equipment → Research Instruments**. Select a sample, drag the model to rotate it or use the left and right arrow keys. Adjust the dials and choose **Run scan**. Changing a setting clears the previous result. Record the measurement in the notebook or export the simulated plot points as CSV or JSON. All scans leave the sample unchanged. The same controls work without WebGL.

| Instrument | What students can investigate |
| --- | --- |
| Confocal Raman microscope | How excitation wavelength and band width affect selected vibrational peaks |
| EPR spectrometer | How microwave frequency shifts the resonances of Cu²⁺ and Fe³⁺ |
| SEM–EDS microanalyzer | Which characteristic X-ray lines a beam can excite in the solid phase |
| XPS surface analyzer | Binding energy shifts and overlapping core lines in a solid |
| Potentiostat | Diffusion-limited current versus time and electrode area |
| Electrochemical impedance analyzer | Frequency response of an electrolyte and ideal blocking electrodes |
| Capillary electrophoresis system | How voltage and capillary length change ion migration times |
| Dynamic light scattering analyzer | Correlation decay for a suspension at an assumed particle diameter and scattering angle |

These educational models use selected reference lines, idealized transport equations and sample composition. SEM–EDS simulates the X-ray spectrum only. XPS uses bulk composition as a proxy for the surface. DLS requires a user-specified diameter. An unavailable signal indicates limited model coverage or an unsuitable sample.

## Optional AI in Lab tutor

Open **Lab tutor → Optional AI**. Calculations and local explanations continue to work without a connection.

- **Ollama** — Start Ollama on the same computer as the browser and install a chat model. Choose **Find local models**, select one, then **Load model**. ChemLab asks the server to preload it for five minutes. Ollama manages the weights. ChemLab does not upload model files.
- **OpenAI-compatible API** — Enter an HTTPS base URL ending in `/v1` or a full `/chat/completions` endpoint, the model ID and an optional bearer key. For a local server such as LM Studio, use its loopback URL, for example `http://127.0.0.1:1234/v1`. Choose **Use API**. The first explanation tests the connection.
- **Browser permissions** — The server must allow the exact ChemLab site origin. For Ollama, configure `OLLAMA_ORIGINS` for that origin and restart the service if needed. Some browsers also request local network access. Do not disable browser security. For a provider that blocks browser calls, use a trusted compatible gateway.

Ask a question, then choose **Explain with AI** on one answer. The selected server receives the model name, a tutor instruction, that question and its displayed answer, which may include sample details. Other messages, the notebook and assignment answers are excluded. Connected AI is unavailable in mystery samples and assignments. Generated text is shown separately and cannot change the experiment. Verify it against the engine.

For a numerical question, type it with units and choose **Calculate with AI** instead of submitting the question with Enter. Try “How many moles are in 25 mL of 0.20 M NaCl?” Leave **Include sample measurements** off to send only your typed question and quantities. Turn it on to preview and include the current sample volume, temperature, ideal hydrogen ion concentration when available and inventory amounts.

The model selects a formula, orders the inputs and returns its numerical answer. ChemLab recomputes it using a fixed set of operations for molarity, mass, volume, amount, dilution, molar mass, percent yield, ideal pH from [H⁺] and ideal gas pressure or volume. Results show the converted inputs and flag arithmetic discrepancies above 0.1%. Check that the model chose the right formula and quantities. The calculator does not execute model code or alter the bench.

### ChemGraph AI

Select **ChemGraph AI** on an element, compound or saved stock. Connect a model there or reuse the Lab tutor connection. Use **Compare** to ask about two records, or ask which properties explain a connection. **Preview shared properties and links** shows the data before **Ask ChemGraph** sends that data and your question. The preview includes up to 16 related entries per chemical. Custom stock names, lot numbers, notebook contents and vessel contents are excluded.

Answers must cite fields in the preview. Comparisons require references to both chemicals. Select a cited link to explore that record. The app displays the original values beside the model’s interpretation. A citation check verifies that a field exists, not that the model understood it. AI responses cannot modify ChemGraph or the simulation.

### AI reaction review

After connecting a model, open the Lab tutor with a sample or use **Predict** to test an addition on a copy. Expand **Preview what will be sent** and select **Review reaction with AI**. This sends only the listed species and their chemical properties, amounts, volume and temperature, plus the review instructions. The provider proposes one reaction using a single group of reactants.

Alchemist balances the proposed formulas, checks element counts and charge, then compares coefficients and composition with the recorded step. A match displays the engine calculation. Balanced proposals without a matching step are labeled **Unverified hypothesis** and have no predicted yield. Conservation alone cannot distinguish isomers, establish feasibility or verify an experimental result. The model cannot add substances or change the bench.

The connection lives in page memory. **Disconnect AI** or reload to clear it. Use only servers you trust and a restricted, short-lived key. Browser code can access a key entered on the page. For a shared classroom deployment, keep long-lived credentials on a managed gateway. Provider fees and retention policies may apply.

## Key Capabilities

- **3D Interactive Bench & Equipment**: 18 placeable 3D glassware/ceramic vessels (`Beaker`, `Flask`, `Round-bottom flask`, `Volumetric flask`, `Florence flask`, `Burette`, `Reagent bottle`, `Evaporating dish`, `Crucible`, `Büchner flask`, `Schlenk flask`, `Sample vial`, `Separatory funnel`, `Chromatography column`, `Condenser setup`, `Cylinder`, `Test tube`, `Large beaker`) and 8 equipment categories (45+ instruments and safety tools).
- **Chemical Library & ChemGraph**: 118 elements and 138+ unique neutral, multi-element formulas including aqueous acids, bases, salts, metals, precipitates, hydrated salts, metal oxides, organics, gases, and indicators. Includes a formula calculator, comparison view, **RDKit WASM** local SMILES analysis, and 73 bundled **PubChem PUG REST** records. 71 include selected experimental values from PubChem PUG View. Source units, conditions and reference numbers are preserved. Open the CID to review sources. Coverage varies by chemical.
- **Online compounds** — Type a compound name or CID in the bench search and select **Search PubChem online**. Typing alone stays local. Recent lookups (up to 50 structures) are cached when browser storage is available. Use **Refresh from PubChem** to update a cached record. Select **Fetch experimental properties** before saving a stock to include available source values.
- **Load a stock** through ChemGraph → Structure. Search PubChem by name or CID, or analyse local SMILES. Review the formula, choose Create bench stock, set form and concentration or density, then save and dispense. Formula-only stocks are available from the calculator. Isotopes and unspecified atoms are unsupported for structure import. A database match does not guarantee a supported reaction, hazard profile or spectrum.
- **Virtual calibration** covers 30 channels. In Measure, transfer controls or an instrument panel, expand Calibration, measure two simulated standards, then verify and save. Each sensor simulates a gain of 1.002 and an offset of twice its tolerance. The inverse correction must pass both endpoints and a third reference. Profiles are local to the browser. Report exports include the calibration parameters. Corrections affect readings only and may extrapolate outside the displayed standards. These checks do not validate physical equipment or the underlying chemistry model.
- **Alchemist Engine & Coupled Equilibrium**:
  - **PubChem predictions** in `src/importedChemistry.ts` use molecular structure and stock form. The stock builder previews the selected rule. For recognized soluble electrolytes the engine checks elemental and charge balance before dissociation and uses the resulting ions in the existing solubility, gas and proton-transfer rules. For example, imported potassium bromide and silver nitrate produce a silver bromide precipitate. CID, InChIKey and composition must all match for direct mapping to the ammonia, acetic acid, hydrogen peroxide or phosphoric acid models.
  - **Acid calculations** support simple monocarboxylic acids containing only C, H and two O atoms. RDKit detects the carboxyl group. Entered pKₐ takes precedence over an unambiguous PubChem value. Short, straight-chain alkanoic acids can use a labeled estimate. The engine tracks acid and conjugate base in both pH solvers. Stoichiometric proton transfer, complete dissociation and gas escape are teaching approximations. Unrecognized structures and unsupported phases remain uncertain.
  - Mass-balanced net ionic reactions across dissolution, neutralisation, proton transfer, gas evolution (`CO₂ ↑`, `H₂ ↑`), precipitation/redissolution, complexation (`[Cu(NH₃)₄]²⁺`, `[Zn(OH)₄]²⁻`, `[Ag(NH₃)₂]⁺`), metal displacement (`ΔG°`, `log₁₀ K`), and 6 organic synthesis pathways (Fischer esterification, aspirin acetylation, saponification, aspirin hydrolysis, peroxide alcohol oxidations).
  - Bracketed damped **Newton–Raphson** charge-balance solver (`aqueous()`) with temperature-dependent `pKw(T)`, polyprotic acids, metal hydrolysis, and **Davies activity coefficients** (`γ₁`, `γ₂`, `γ₃`, `activityPh`).
  - **Simultaneous coupled equilibrium solver** (`AlchemistEngine.solveCoupled()`) iterating acid–base speciation, ligand complexation, activity-corrected `IAP` vs van 't Hoff `Ksp(T)`, and ionic strength to self-consistency, surfacing saturation indices (`SI = log₁₀(IAP/Ksp)`) in **pH & Conductivity**.
  - True pure-liquid molar densities, volatile organic stripping (`evaporate()` / `lyophilize()`), freezing-point depression (`bath()` down to `−20 °C`, pressurised Autoclave up to `150 °C`), and biphasic liquid–liquid extraction (`extractPhase()`).
- **Instruments & Spectroscopy**: Deterministic live readouts with SVG plots and CSV/JSON exports across **¹H/¹³C NMR**, **LC-MS (`ESI+`/`ESI−` monoisotopic + `M+2` isotope clusters)**, **ATR-FTIR**, **UV-Vis (Beer–Lambert)**, **HPLC**, **GC**, **TLC**, **XRD**, **TGA/DSC**, **AAS/ICP-MS**, **Melting Point & Polarimeter**, **Analytical Balance**, **pH & Conductivity**, **Rotavap**, **Lyophilizer**, **SPS**, and dynamic periodic-table **Safety & Waste** classification.
- **Arrhenius RK4 Kinetics (Modal + Coupled Bench Mode)**: Standalone multi-series rate simulator with catalyst/microwave toggles, plus **Real-time bench kinetics** mode (`deferSlowKinetics`) and one-click `stepBenchKinetics()` integration directly on live vessels (`+30 s` in Inspector or `Apply to <vessel>` in the Kinetics modal).
- **Autograded Unknown Labs**: Deterministic seeded challenges (`Unknown Acid Titration`, `Qualitative Cation ID`, `Unknown Organic ID`) shareable via `?unknown=<mode>&seed=<n>` URLs, with mystery-sample masking across Inspector, Molecular View, analytical instruments, and Notebook exports.
- **Independent-Lab Tools**:
  - **Custom Reagent & Recipe Builder** (`src/customReagents.ts`): Enter any formula/SMILES, concentration (`M`, `mg/mL`, `wt%`, `solid`, `pure_liquid`), density, optional weak-acid `pKa`, `Ksp`, and lot # with live prep recipe math and direct bench dispensing (custom weak acids shift vessel pH quantitatively).
  - **Real Data Analysis & Calibration** (`src/dataAnalysis.ts`): Upload/paste CSV tables or **JCAMP-DX** spectra (`.jdx`/`.dx`); OLS calibration curves (`R²`, residuals, `LOD`, `LOQ`), external standard & standard-addition modes, unknown quantification with Student-t `95% CI` and `%RSD`, and trapezoidal peak area integration.
  - **GHS Safety & Reactivity Matrix** (`src/safety.ts`): Curated + dynamic periodic-table GHS profiles (pictograms, signal words, H/P-statements), pairwise incompatibility warnings (alkali + water, oxidizer + flammable organic, acid + carbonate/metal, peroxide + catalyst, acetic anhydride + water/base), and optional live **PubChem GHS** lookup with offline fallback.
  - **ELN, Reagent Inventory & Batch SOP** (`src/eln.ts`): Operator sign-off, tamper-evident hash-chained audit trail (`verifyElnChain`), lot/expiry/low-stock inventory tracker, mystery-redacted Batch SOP (`.md` / printable `.html`), ELN bundle JSON import/export, and optional REST sync endpoint.
- **Reliability & Offline UX**: React `ErrorBoundary` isolation, automatic 2D SVG fallback (`?fallback2d=1`), code-split lazy modals and vendor chunks (`three-vendor`, `r3f-vendor`, `icons-vendor`), IndexedDB autosave + manual snapshot, synthesized Web Audio cues with mute toggle, and reduced-motion support.

## Model Limits

While activity corrections, complexation, van 't Hoff `Ksp(T)`, coupled equilibrium speciation, and selectable bench-level kinetics are supported, users should note these remaining boundaries:

- Reaction coverage is a curated educational set rather than an exhaustive thermodynamic database; unsupported redox, organometallic, or radical pathways are flagged as partial/unknown.
- Pure-liquid volume mixing is assumed additive (excess molar volumes and vapour–liquid equilibria are omitted), and Davies activity coefficients are clamped to `I ≤ 0.5 M`.
- Autograded unknown lab seeding runs client-side in the browser; server-verified grading and cloud LMS sync are out of scope for static hosting.
- Instrument plots (NMR multiplets, FTIR bands, HPLC/GC retention times, TLC `Rf`, UV-Vis extinction coefficients) use deterministic literature approximations for teaching rather than quantum-chemical prediction.
- Simulation only — no visible change does not establish chemical safety. Never reproduce hazardous mixtures outside a supervised laboratory.

## Verification

See the [codebase audit](AUDIT.md) for performance measurements, regression coverage and remaining limitations.

- `npm run typecheck` — TypeScript check (`tsc --noEmit`)
- `npm run format:check` — Prettier formatting check
- `npm run test:pubchem` — Rebuild imported stocks using RDKit and check supported pairs in both orders. See the [reaction accuracy audit](PUBCHEM_AUDIT.md) for scope, calculations and limitations.
- `npm test` — Node unit test suite (`tests/unit.test.mjs`) covering stoichiometry, coupled equilibrium, kinetics, instruments, synthesis, NMR, and mystery masking
- `npm run build` — Production build with vendor and lazy-modal code splitting
- `npm run benchmark` — Pairwise bench evaluation performance benchmark
- `npm run test:py` — Python ChemMCP service tests (activate the virtual environment and install `pytest` with `python -m pip install pytest` first)
- `LAB_URL=http://localhost:3000 npm run test:e2e` — Runs the 13 Playwright E2E scripts (`check-tutor-model.mjs`, `check-pubchem-reaction.mjs`, `check-online-stock.mjs`, `check-import-calibration.mjs`, `check-student.mjs`, `check-instrument-data.mjs`, `check-experiment.mjs`, `check-research.mjs`, `check.mjs`, `check-effects.mjs`, `check-graph.mjs`, `check-audit.mjs`, `check-ux.mjs`) against a running dev or preview server and writes screenshots into a unique temporary directory. Auto-detects Chromium/Chrome (override via `CHROMIUM_PATH`).

## Running with the Python ChemMCP Integration

Use Node 22.18+ (or 24) and Python 3.12. From the source directory on Linux or macOS:

```sh
npm ci
python3 -m venv .venv
.venv/bin/python -m pip install -r server/requirements.txt
npm run dev
```

On Windows use `.venv/Scripts/python.exe` for `pip`. For a local production-build check run `npm run build` followed by `npm run preview` with the dev server stopped. The Vite middleware exposes `POST /api/chemmcp` (JSON `{ smiles }`) proxied to a single persistent `server/service.py` worker so RDKit loads once per session. Set `CHEMMCP_URL` to point at an external instance (`python server/service.py`, which also exposes `GET /health`), or `CHEMLAB_PYTHON` to override the Python executable. Static hosting alone supports the entire lab, browser RDKit WASM, bundled/online PubChem, and local tutor explanations, omitting only Python functional-group checks.

## Architecture

- `src/equilibrium.ts` — `aqueous()` Newton–Raphson solver, `daviesGamma()`, `kspAtTemp()`, `equilibrate()`, `solveCoupledEquilibrium()`
- `src/engine.ts` — `AlchemistEngine` rule evaluator and reaction step accounting
- `src/chemistry.ts` — Vessel state, dosing, transfer, evaporation, lyophilization, freezing-point depression, biphasic extraction
- `src/kinetics.ts` — Arrhenius RK4 modal simulator and coupled `stepBenchKinetics()` bench integrator
- `src/instruments/` — Modular analyzers split into `types.ts`, `helpers.ts`, `spectroscopy.ts`, `chromatography.ts`, `physical.ts`, and `safety.ts` (re-exported via `src/instruments.ts`)
- `src/components/scene/` — 3D geometry profiles/shaders (`glassGeometry.ts`), `VesselGlass.tsx`, `LabProps.tsx`, orchestrated by `src/components/Scene.tsx`
- `src/components/modals/` — `ActionModals.tsx`, `NotebookModal.tsx`, `ChallengesModal.tsx`, `LabGuideModal.tsx`, lazy-loaded via `src/components/LabModals.tsx`
- `src/components/ErrorBoundary.tsx` & `src/components/BenchFallback2D.tsx` — Crash isolation and interactive 2D SVG WebGL2 fallback
