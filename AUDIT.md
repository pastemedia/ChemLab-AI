# ChemLab audit and optimisation

## Current review

The review covered the React lab and 3D renderer, ChemGraph and Alchemist, stock imports, saved experiments, the optional AI tools, Vite, and the Python ChemMCP worker. The existing uncommitted AI work was included in the build. The previous audit below used an older, smaller catalogue.

### Loading and simulation

The initial HTML used to preload the renderer through a shared React dependency. Separate vendor chunks now keep the renderer behind the 3D scene import. The reaction calculation view is also independent of the ChemGraph explorer. Opening a record skips catalogue search and sorting until a query or comparison needs them.

| JavaScript referenced directly by the entry HTML | Before vendor split | Final build |
|---|---:|---:|
| Minified bytes | 1,478,533 | 540,883 |
| Gzip bytes, level 6 | 406,052 | 163,011 |

These totals include the entry script and its module preloads. Both builds already had the standalone calculation view. The 2D test checks network requests for unexpected 3D and explorer downloads. The default 3D bench still requests its renderer on mount. Three.js is about 763 kB minified and the optional RDKit WebAssembly file is 7.49 MB. These numbers measure bundle size, not load time.

Solid stoichiometry and charges are parsed once. The coupled solver applies temperature corrections only to participating solids. Dispensing, reaction and equilibrium code now share the same water-volume calculation. User-defined reactions bypass the permanent coefficient cache because a stock identifier can be reused.

An independent comparison against Git commit `b1dfb84` checked all 69,696 ordered pairs of bundled stocks at the doses in `benchmark.mjs`. Species quantities, pH, temperature, step types and reaction extents matched exactly. This checks regression at those doses. Experimental accuracy still depends on the chemical model.

For a separate performance comparison, Node 24 ran the same 69,696-pair workload once per version to warm up, then alternated order across five paired measurements. Median process CPU time fell from 6,983 to 5,786 ms (17%). The ranges overlapped (6,230–7,723 and 4,779–7,599 ms respectively). This is a local estimate. The standard `npm run benchmark` reports elapsed time instead.

### Data integrity and explanations

- Saved stock definitions are rebuilt from their formulas and validated before registration. Decoding an experiment no longer writes to the active graph. Imports reject duplicate or inconsistent stock identifiers. Recovery of older local snapshots skips malformed stocks.
- The custom stock dialog suggests at most the available volume, displays the remaining capacity and blocks oversized doses. The regression test verifies that a 20 mL vial accepts 20 mL and rejects 25 mL.
- Removing a stock uses the shared cleanup path for both the graph and the weak-acid registry.
- The tutor reports net heat with the correct direction, including displacement reactions. The calculator recognises Unicode minus signs and requests clarification for comma-separated numbers.
- Private samples skip automatic on-device AI assistance. External provider tests use simulated responses and do not assess the answers of a live model.
- Vite checks the incoming byte count before decoding UTF-8. The proxy and service accept JSON media types with parameters and reject lookalikes. Worker sockets have a 15-second idle timeout.
- TypeScript now checks unused locals and parameters during builds.

### Verification

All 13 Chromium suites passed across the audit runs. The final change to the stock dialog was retested with the UX, import and calibration, online stock, and PubChem reaction suites. Other browser checks included effects, 3D interactions, instrument scans, graph navigation, offline recovery, notebook history and mobile layouts.

The production build, formatting, 85 Node tests and four Python tests passed. The Python run included the real RDKit analyser and emitted two dependency warnings from AnyIO and Pydantic settings. The npm advisory check reported zero known vulnerabilities. Python dependency advisories and the security of external services were outside this check.

A request to the local Vite proxy and Python worker returned HTTP 200 for ethanol, identifying the alcohol group. The RDKit/PubChem audit exercised 210 pairs of supported stocks in both orders. Of 73 records, 21 had supported models and 52 were explicitly unsupported. See [reaction accuracy and limitations](PUBCHEM_AUDIT.md).

---

## Historical audit

Baseline was GitHub commit `ab1077d`. Checks covered the deterministic simulation, graphics lifecycle, browser persistence, PubChem caching, the Python tool integration, and npm dependencies.

### Results

| Measurement | Original | Updated |
|---|---:|---:|
| Median time for 5,625 ordered reagent pairs | 868 ms | 207 ms |
| Main JavaScript chunk, minified | 1,306 kB | 361 kB |
| Separate 3D scene chunk, minified | Included in main | 947 kB |
| ChemMCP calls for an ethanol check followed by the same tutor question in one tab | 2 by code inspection | 1 observed |

Run `npm run benchmark` on Node 24. It warms up once, then times five sweeps. Each sweep adds 7 and 11 stock units to an empty beaker for each pair and calculates pH. The same benchmark was run against the original source in this workspace. Every pair retained the same reaction types and species amounts. The largest pH difference was below 2 × 10⁻¹⁵. These measurements describe computation on this machine, not frame rate or page load time.

### Fixes

- Limited acid now reacts with a solid carbonate according to available equivalents. The previous model could stop at the iteration limit with excess acid and carbonate still present. Regression tests cover strong and weak acids.
- Transfers preserve trace ions, clear warnings from emptied glassware and account for undissolved salt. Trace amounts are displayed with significant digits.
- The solver reuses stock compositions and reaction order, uses a stable quadratic for simple acid/base solutions, and stops bisection when further iterations cannot change a floating-point bound.
- The UI reuses scene components across unrelated edits, disposes replaced glass geometry and marking textures, keeps labels aligned during drag and bounds wheel zoom. Loading the scene separately lets controls render earlier. Total scene plus app JavaScript is essentially unchanged.
- Notebook edits survive ordinary undo. Reset and snapshot undo/redo restore the corresponding notebook. IndexedDB connections are reused, with autosave disabled if initial recovery fails.
- PubChem refreshes take precedence over bundled records and malformed cached records are filtered. Per-tab caches reuse successful structure analyses and ChemMCP responses. Failed calls can retry. Different molecules still start separate Python processes.

### Verification and remaining limits

The production build and 23 automated tests passed. Chromium checks covered the graph, tutor, ChemMCP, simulated offline structure loading, sounds, reactions, mobile layout and persistence. Run `node check-audit.mjs` with the lab running to exercise drag and notebook history. The npm advisory check reported zero known vulnerabilities. This was not a full security assessment of third-party Python packages or hosted services.

The 3D view still requires WebGL 2. RDKit loads a separate 7.49 MB WebAssembly asset on first structure analysis. Solid and acid equilibria remain sequential approximations. The Python middleware is intended for local development and preview. A public deployment needs a protected service with request limits and process isolation.
