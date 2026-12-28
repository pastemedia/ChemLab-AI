# ChemLab

A browser-based 3D virtual chemistry lab with **Alchemist Engine**, **ChemGraph**, **RDKit WASM**, **PubChem**, **predicted ¹H/¹³C NMR**, **Arrhenius RK4 kinetics**, **autograded unknown labs**, and optional **ChemMCP** integration. Requires a modern browser (WebGL 2 recommended; includes an automatic interactive **2D SVG compatibility mode** when WebGL 2 is unavailable or when `?fallback2d=1` is passed). Built and tested with Node 22.18+ / Node 24.

## Run

Install dependencies with `npm ci`, then run `npm run dev` and visit http://localhost:3000. Use `npm run build` for the production bundle in `dist/`. Serve that directory at the root of a static website over HTTP.

## Key Capabilities

- **3D Interactive Bench & Equipment**: 18 placeable 3D glassware/ceramic vessels (`Beaker`, `Flask`, `Round-bottom flask`, `Volumetric flask`, `Florence flask`, `Burette`, `Reagent bottle`, `Evaporating dish`, `Crucible`, `Büchner flask`, `Schlenk flask`, `Sample vial`, `Separatory funnel`, `Chromatography column`, `Condenser setup`, `Cylinder`, `Test tube`, `Large beaker`) and 7 equipment categories (45+ instruments and safety tools).
- **Chemical Library & ChemGraph**: 118 elements and 138+ unique neutral, multi-element formulas including aqueous acids, bases, salts, metals, precipitates, hydrated salts, metal oxides, organics, gases, and indicators. Includes a formula calculator, comparison view, **RDKit WASM** local SMILES analysis, and 20 bundled + cached **PubChem PUG REST** records.
- **Alchemist Engine & Coupled Equilibrium**:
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

- `npm run typecheck` — TypeScript check (`tsc --noEmit`)
- `npm run format:check` — Prettier formatting check
- `npm test` — Node unit test suite (`tests/unit.test.mjs`) covering stoichiometry, coupled equilibrium, kinetics, instruments, synthesis, NMR, and mystery masking
- `npm run build` — Production build with vendor and lazy-modal code splitting
- `npm run benchmark` — Pairwise bench evaluation performance benchmark
- `npm run test:py` — Python ChemMCP service tests (`pytest server/test_analyze.py`)
- `LAB_URL=http://localhost:3000 npm run test:e2e` — Runs the 5 Playwright E2E scripts (`check.mjs`, `check-effects.mjs`, `check-graph.mjs`, `check-audit.mjs`, `check-ux.mjs`) against a running dev or preview server and cleans up temporary screenshots. Auto-detects Chromium/Chrome (override via `CHROMIUM_PATH`).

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
