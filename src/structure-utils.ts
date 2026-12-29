import type { Entry } from "./graph.ts";
import { parseFormula } from "./formula.ts";

export type Compound = {
  CID: number;
  Title: string;
  MolecularFormula: string;
  MolecularWeight: string | number;
  SMILES: string;
  InChIKey?: string;
  IUPACName?: string;
  alias?: string;
  XLogP?: number;
  TPSA?: number;
  Complexity?: number;
  ExactMass?: string;
  HBondDonorCount?: number;
  HBondAcceptorCount?: number;
  RotatableBondCount?: number;
  HeavyAtomCount?: number;
  Charge?: number;
  InChI?: string;
};

export const PUBCHEM_FIELDS =
  "Title,MolecularFormula,MolecularWeight,SMILES,InChIKey,IUPACName,XLogP,TPSA,Complexity,ExactMass,HBondDonorCount,HBondAcceptorCount,RotatableBondCount,HeavyAtomCount,Charge,InChI";

export function isUsableCompound(record: unknown): record is Compound {
  if (typeof record !== "object" || record === null) return false;
  const candidate = record as Record<string, unknown>;
  return (
    Number.isInteger(candidate.CID) &&
    (candidate.CID as number) > 0 &&
    typeof candidate.SMILES === "string" &&
    candidate.SMILES.length > 0 &&
    typeof candidate.MolecularFormula === "string" &&
    ["Title", "IUPACName", "alias", "InChIKey"].every(
      (key) =>
        candidate[key] === undefined || typeof candidate[key] === "string",
    ) &&
    ["string", "number"].includes(typeof candidate.MolecularWeight)
  );
}

export function matchesEntry(entry: Entry, compound: Compound) {
  try {
    const parsed = parseFormula(compound.MolecularFormula);
    return (
      entry.charge === parsed.charge &&
      Object.keys({ ...parsed.counts, ...entry.counts }).every(
        (symbol) => entry.counts[symbol] === parsed.counts[symbol],
      )
    );
  } catch {
    return false;
  }
}

// Bounded per-tab LRU cache that merges concurrent calls and evicts rejected promises so retries succeed.
export function createMemoTool<T>(
  compute: (key: string) => Promise<T>,
  limit: number,
) {
  const results = new Map<string, Promise<T>>();
  return (key: string) => {
    const cached = results.get(key);
    if (cached) {
      results.delete(key);
      results.set(key, cached);
      return cached;
    }
    const promise = compute(key).catch((error) => {
      if (results.get(key) === promise) results.delete(key);
      throw error;
    });
    results.set(key, promise);
    if (results.size > limit) {
      results.delete(results.keys().next().value!);
    }
    return promise;
  };
}
