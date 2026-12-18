# ChemLab audit and optimisation

Baseline was GitHub commit `ab1077d`. Checks covered the deterministic simulation, graphics lifecycle, browser persistence, PubChem caching, the Python tool integration, and npm dependencies.

## Results

| Measurement | Original | Updated |
|---|---:|---:|
| Median time for 5,625 ordered reagent pairs | 868 ms | 207 ms |
| Main JavaScript chunk, minified | 1,306 kB | 361 kB |
| Separate 3D scene chunk, minified | Included in main | 947 kB |
| ChemMCP calls for an ethanol check followed by the same tutor question in one tab | 2 by code inspection | 1 observed |

Run `npm run benchmark` on Node 24. It warms up once, then times five sweeps. Each sweep adds 7 and 11 stock units to an empty beaker for each pair and calculates pH. The same benchmark was run against the original source in this workspace. Every pair retained the same reaction types and species amounts. The largest pH difference was below 2 × 10⁻¹⁵. These measurements describe computation on this machine, not frame rate or page load time.

## Fixes

- Limited acid now reacts with a solid carbonate according to available equivalents. The previous model could stop at the iteration limit with excess acid and carbonate still present. Regression tests cover strong and weak acids.
- Transfers preserve trace ions, clear warnings from emptied glassware and account for undissolved salt. Trace amounts are displayed with significant digits.
- The solver reuses stock compositions and reaction order, uses a stable quadratic for simple acid/base solutions, and stops bisection when further iterations cannot change a floating-point bound.
- The UI reuses scene components across unrelated edits, disposes replaced glass geometry and marking textures, keeps labels aligned during drag and bounds wheel zoom. Loading the scene separately lets controls render earlier. Total scene plus app JavaScript is essentially unchanged.
- Notebook edits survive ordinary undo. Reset and snapshot undo/redo restore the corresponding notebook. IndexedDB connections are reused, with autosave disabled if initial recovery fails.
- PubChem refreshes take precedence over bundled records and malformed cached records are filtered. Per-tab caches reuse successful structure analyses and ChemMCP responses. Failed calls can retry. Different molecules still start separate Python processes.

## Verification and remaining limits

The production build and 23 automated tests passed. Chromium checks covered the graph, tutor, ChemMCP, simulated offline structure loading, sounds, reactions, mobile layout and persistence. Run `node check-audit.mjs` with the lab running to exercise drag and notebook history. The npm advisory check reported zero known vulnerabilities. This was not a full security assessment of third-party Python packages or hosted services.

The 3D view still requires WebGL 2. RDKit loads a separate 7.49 MB WebAssembly asset on first structure analysis. Solid and acid equilibria remain sequential approximations. The Python middleware is intended for local development and preview. A public deployment needs a protected service with request limits and process isolation.
