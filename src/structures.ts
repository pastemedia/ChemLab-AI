import { structureFormula } from "./compoundData.ts";
import seed from "./pubchem.json";
import wasm from "@rdkit/rdkit/RDKit_minimal.wasm?url";
import {
  type Compound,
  PUBCHEM_FIELDS as fields,
  isUsableCompound,
  matchesEntry as matches,
  createMemoTool,
} from "./structure-utils.ts";

export { type Compound, fields, matches };

const bundledCompounds: Compound[] = seed.PropertyTable.Properties;
const STORAGE_KEY = "chemlab.pubchem.v1";
const normalizeTerm = (text: string) => text.trim().toLowerCase();

function readCachedCompounds(): Compound[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(parsed)
      ? parsed.filter(isUsableCompound).slice(0, 50)
      : [];
  } catch {
    return [];
  }
}

export function moleculeChoices(): Compound[] {
  return Array.from(
    new Map<number, Compound>(
      [...bundledCompounds, ...readCachedCompounds()]
        .filter((item) => item.Title && item.SMILES)
        .map((item) => [item.CID, item]),
    ).values(),
  );
}

export function reference(query: string): Compound | undefined {
  const normalized = normalizeTerm(query).replace(/^distilled water$/, "water");
  return [...readCachedCompounds(), ...bundledCompounds].find((item) =>
    [item.Title, item.IUPACName, String(item.CID), item.alias].some(
      (label) => label && normalizeTerm(label) === normalized,
    ),
  );
}

let lastLookupAt = 0;

export async function lookup(
  query: string,
  refresh = false,
): Promise<Compound> {
  const term = query.trim();
  if (!term || term.length > 120) throw Error("Enter a name or PubChem CID.");

  const cached = reference(term);
  if (cached && !refresh) return cached;

  if (Date.now() - lastLookupAt < 300) {
    throw Error("Please wait a moment between searches.");
  }
  lastLookupAt = Date.now();

  const route = /^\d+$/.test(term) ? "cid" : "name";
  const endpoint =
    "https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/" +
    route +
    "/" +
    encodeURIComponent(term) +
    "/property/" +
    fields +
    "/JSON";

  const response = await fetch(endpoint, {
    signal: AbortSignal.timeout(8500),
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  if (!response.ok) {
    throw Error(
      response.status === 404
        ? "No match. Try a specific compound name or CID."
        : "PubChem is unavailable. Try a saved compound.",
    );
  }

  const item = (await response.json()).PropertyTable?.Properties?.[0];
  if (!isUsableCompound(item)) throw Error("No usable structure returned.");
  if (route === "cid" && item.CID !== Number(term))
    throw Error(
      "PubChem returned a different CID. Check the compound identifier.",
    );

  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(
        [
          { ...item, alias: term },
          ...readCachedCompounds().filter((entry) => entry.CID !== item.CID),
        ].slice(0, 50),
      ),
    );
  } catch {
    /* Local cache writes are optional when storage is unavailable or full. */
  }
  return item;
}

async function initializeRdkit() {
  const { default: init } = await import("@rdkit/rdkit");
  return init({ locateFile: () => wasm });
}

let rdkitPromise: ReturnType<typeof initializeRdkit> | undefined;

async function computeStructure(smiles: string) {
  if (!smiles || smiles.length > 512 || /\s/.test(smiles)) {
    throw Error("Enter one SMILES structure up to 512 characters.");
  }
  const rdkit = await (rdkitPromise ??= initializeRdkit().catch(() => {
    rdkitPromise = undefined;
    throw Error("RDKit could not start. Reload when online.");
  }));
  const mol = rdkit.get_mol(smiles);
  if (!mol) {
    throw Error(
      "RDKit could not read this structure. Check the SMILES notation.",
    );
  }
  try {
    const descriptors = JSON.parse(mol.get_descriptors());
    const query = rdkit.get_qmol("[CX3](=O)[OX2H1]");
    let carboxylGroups = 0;
    if (query) {
      try {
        const hits = JSON.parse(mol.get_substruct_matches(query));
        if (Array.isArray(hits)) carboxylGroups = hits.length;
      } finally {
        query.delete();
      }
    }
    return {
      carboxylGroups,
      canonical: mol.get_smiles(),
      formula: structureFormula(mol.get_json()),
      logP: descriptors.CrippenClogP as number,
      tpsa: descriptors.tpsa as number,
      rotors: descriptors.NumRotatableBonds as number,
      svg:
        "data:image/svg+xml;charset=utf-8," +
        encodeURIComponent(mol.get_svg(440, 210)),
      mass: descriptors.amw as number,
      exact: descriptors.exactmw as number,
      atoms: descriptors.NumAtoms,
      rings: descriptors.NumRings,
      donors: descriptors.NumHBD,
      acceptors: descriptors.NumHBA,
    };
  } finally {
    mol.delete();
  }
}

async function requestChemMcp(smiles: string) {
  const response = await fetch("/api/chemmcp", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ smiles }),
    signal: AbortSignal.timeout(15000),
  });
  if (
    !response.ok ||
    !response.headers.get("content-type")?.includes("application/json")
  ) {
    throw Error(
      "ChemMCP requires the Python service. Local RDKit analysis remains available.",
    );
  }
  return (await response.json()) as { mass: number; groups: string };
}

export const analyse = createMemoTool(computeStructure, 16);
export const chemmcp = createMemoTool(requestChemMcp, 48);
