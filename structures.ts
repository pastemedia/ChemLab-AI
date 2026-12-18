import seed from "./pubchem.json";
import type { Entry } from "./graph";
import { parseFormula } from "./formula";
import wasm from "@rdkit/rdkit/RDKit_minimal.wasm?url";
export type Compound = (typeof seed.PropertyTable.Properties)[number] & {
  alias?: string;
};
const saved: Compound[] = seed.PropertyTable.Properties;
const localKey = "chemlab.pubchem.v1";
const simplify = (s: string) => s.trim().toLowerCase();
function usable(r: any): r is Compound {
  return (
    Number.isInteger(r?.CID) &&
    r.CID > 0 &&
    typeof r.SMILES === "string" &&
    r.SMILES.length > 0 &&
    typeof r.MolecularFormula === "string" &&
    ["Title", "IUPACName", "alias", "InChIKey"].every(
      (k) => r[k] === undefined || typeof r[k] === "string",
    ) &&
    ["string", "number"].includes(typeof r.MolecularWeight)
  );
}
const cache = () => {
  try {
    const a = JSON.parse(localStorage.getItem(localKey) || "[]");
    return Array.isArray(a) ? a.filter(usable).slice(0, 50) : [];
  } catch {
    return [];
  }
};
export function moleculeChoices(): Compound[] {
  return Array.from(
    new Map<number, Compound>(
      [...saved, ...cache()]
        .filter((x) => x.Title && x.SMILES)
        .map((x) => [x.CID, x]),
    ).values(),
  );
}
export function reference(query: string): Compound | undefined {
  const name = simplify(query).replace(/^distilled water$/, "water");
  return [...cache(), ...saved].find((r) =>
    [r.Title, r.IUPACName, String(r.CID), r.alias].some(
      (t) => t && simplify(t) === name,
    ),
  );
}
export const fields =
  "Title,MolecularFormula,MolecularWeight,SMILES,InChIKey,IUPACName";
let last = 0;
export async function lookup(
  query: string,
  refresh = false,
): Promise<Compound> {
  const term = query.trim();
  if (!term || term.length > 120) throw Error("Enter a name or PubChem CID.");
  const cached = reference(term);
  if (cached && !refresh) return cached;
  if (Date.now() - last < 300)
    throw Error("Please wait a moment between searches.");
  last = Date.now();
  const route = /^\d+$/.test(term) ? "cid" : "name";
  const endpoint =
    "https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/" +
    route +
    "/" +
    encodeURIComponent(term) +
    "/property/" +
    fields +
    "/JSON";
  const res = await fetch(endpoint, {
    signal: AbortSignal.timeout(8500),
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  if (!res.ok)
    throw Error(
      res.status === 404
        ? "No match. Try a specific compound name or CID."
        : "PubChem is unavailable. Try a saved compound.",
    );
  const item = (await res.json()).PropertyTable?.Properties?.[0];
  if (!usable(item)) throw Error("No usable structure returned.");
  try {
    localStorage.setItem(
      localKey,
      JSON.stringify(
        [
          { ...item, alias: term },
          ...cache().filter((r) => r.CID !== item.CID),
        ].slice(0, 50),
      ),
    );
  } catch {}
  return item;
}
export function matches(e: Entry, r: Compound) {
  try {
    const a = parseFormula(r.MolecularFormula);
    return (
      e.charge === a.charge &&
      Object.keys({ ...a.counts, ...e.counts }).every(
        (k) => e.counts[k] === a.counts[k],
      )
    );
  } catch {
    return false;
  }
}
async function initialize() {
  const { default: init } = await import("@rdkit/rdkit");
  return init({ locateFile: () => wasm });
}
let loading: ReturnType<typeof initialize> | undefined;
async function computeStructure(smiles: string) {
  if (!smiles || smiles.length > 512 || /\s/.test(smiles))
    throw Error("Enter one SMILES structure up to 512 characters.");
  const rd = await (loading ??= initialize().catch(() => {
    loading = undefined;
    throw Error("RDKit could not start. Reload when online.");
  }));
  const mol = rd.get_mol(smiles);
  if (!mol)
    throw Error(
      "RDKit could not read this structure. Check the SMILES notation.",
    );
  try {
    const d = JSON.parse(mol.get_descriptors());
    return {
      canonical: mol.get_smiles(),
      svg:
        "data:image/svg+xml;charset=utf-8," +
        encodeURIComponent(mol.get_svg(440, 210)),
      mass: d.amw as number,
      exact: d.exactmw as number,
      atoms: d.NumAtoms,
      rings: d.NumRings,
      donors: d.NumHBD,
      acceptors: d.NumHBA,
    };
  } finally {
    mol.delete();
  }
}
async function requestTools(smiles: string) {
  const res = await fetch("/api/chemmcp", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ smiles }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok || !res.headers.get("content-type")?.includes("application/json"))
    throw Error(
      "ChemMCP requires the Python service. Local RDKit analysis remains available.",
    );
  return (await res.json()) as { mass: number; groups: string };
}

// Bounded per-tab reuse keeps structural queries private and merges concurrent requests.
// Failed requests must be retried after transient service or WASM errors.
function memoTool<T>(compute: (smiles: string) => Promise<T>, limit: number) {
  const results = new Map<string, Promise<T>>();
  return (key: string) => {
    const cached = results.get(key);
    if (cached) {
      results.delete(key);
      results.set(key, cached);
      return cached;
    }
    const promise = compute(key).catch((err) => {
      if (results.get(key) === promise) results.delete(key);
      throw err;
    });
    results.set(key, promise);
    if (results.size > limit) results.delete(results.keys().next().value!);
    return promise;
  };
}
export const analyse = memoTool(computeStructure, 16);
export const chemmcp = memoTool(requestTools, 48);
