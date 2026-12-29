import experimental from "./experimental.json" with { type: "json" };
import { elements, parseFormula } from "./formula.ts";
import type { Compound } from "./structure-utils.ts";

export type CompoundDraft = {
  name: string;
  formula: string;
  smiles?: string;
  properties?: Record<string, string>;
};
export type StructureData = {
  carboxylGroups?: number;
  canonical: string;
  formula: string;
  mass: number;
  exact: number;
  donors: number;
  acceptors: number;
  rings: number;
  logP: number;
  tpsa: number;
  rotors: number;
};

export function structureFormula(json: string) {
  const doc = JSON.parse(json);
  const atoms = doc.molecules[0].atoms;
  const counts = new Map<string, number>();
  let charge = 0;
  for (const atom of atoms) {
    const { z, impHs, chg, isotope } = { ...doc.defaults.atom, ...atom };
    const symbol = elements[z - 1]?.symbol;
    if (!symbol || isotope) return "";
    counts.set(symbol, (counts.get(symbol) ?? 0) + 1);
    if (impHs) counts.set("H", (counts.get("H") ?? 0) + impHs);
    charge += chg;
  }
  const priority = (symbol: string) =>
    counts.has("C") ? (symbol === "C" ? 0 : symbol === "H" ? 1 : 2) : 2;
  const symbols = [...counts.keys()].sort(
    (a, b) => priority(a) - priority(b) || a.localeCompare(b),
  );
  return (
    symbols
      .map((s) => s + (counts.get(s) === 1 ? "" : counts.get(s)))
      .join("") +
    (charge ? "^" + Math.abs(charge) + (charge > 0 ? "+" : "-") : "")
  );
}
export function bundledProperties(cid: number) {
  return (experimental as Record<string, Record<string, string>>)[cid] ?? {};
}
export function prepareImport(
  data: StructureData | undefined,
  c?: Compound,
): CompoundDraft {
  if (!c && !data?.formula)
    throw Error(
      "This structure needs a supported molecular formula. Isotopic and unspecified atoms cannot be imported.",
    );
  const formula = c?.MolecularFormula ?? data!.formula;
  const parsed = parseFormula(formula);
  const properties: Record<string, string> = {};
  if (c) {
    if (c.Charge !== undefined && c.Charge !== parsed.charge)
      throw Error(
        "PubChem charge differs from the molecular formula. Check the selected record.",
      );
    properties["PubChem stock SMILES"] = data?.canonical ?? c.SMILES;
    Object.assign(properties, bundledProperties(c.CID));
    properties["PubChem CID"] = String(c.CID);
    properties["PubChem molecular weight"] = c.MolecularWeight + " g/mol";
    if (c.InChIKey) properties.InChIKey = c.InChIKey;
    if (c.IUPACName) properties["IUPAC name"] = c.IUPACName;
    for (const key of [
      "XLogP",
      "TPSA",
      "Complexity",
      "ExactMass",
      "HBondDonorCount",
      "HBondAcceptorCount",
      "RotatableBondCount",
      "HeavyAtomCount",
      "Charge",
      "InChI",
    ] as const) {
      const value = c[key];
      if (typeof value === "number" || typeof value === "string")
        properties["PubChem " + key] = String(value);
    }
  }
  if (data) {
    if (!data.formula)
      throw Error(
        "This structure contains isotopic or unspecified atoms. Import a supported composition instead.",
      );
    const check = parseFormula(data.formula);
    if (
      check.charge !== parsed.charge ||
      Object.keys({ ...parsed.counts, ...check.counts }).some(
        (k) => parsed.counts[k] !== check.counts[k],
      )
    )
      throw Error(
        "Structure and formula differ. Check charge and chemical form before importing.",
      );
    if (data.carboxylGroups !== undefined)
      properties["RDKit carboxyl groups"] = String(data.carboxylGroups);
    properties["RDKit exact mass"] = data.exact + " Da";
    properties["RDKit H-bond donors / acceptors"] =
      data.donors + " / " + data.acceptors;
    properties["RDKit rings"] = String(data.rings);
    if (Number.isFinite(data.logP))
      properties["RDKit log P"] = String(data.logP);
    if (Number.isFinite(data.tpsa))
      properties["RDKit polar surface area"] = data.tpsa + " Å²";
    if (Number.isFinite(data.rotors))
      properties["RDKit rotatable bonds"] = String(data.rotors);
  }
  return {
    name: c?.Title || c?.IUPACName || (c ? "CID " + c.CID : data!.canonical),
    formula,
    smiles: data?.canonical ?? c?.SMILES,
    properties,
  };
}

export async function physicalProperties(cid: number) {
  const response = await fetch(
    "https://pubchem.ncbi.nlm.nih.gov/rest/pug_view/data/compound/" +
      cid +
      "/JSON?heading=Experimental%20Properties",
    {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!response.ok)
    throw Error(
      "No experimental property record available. You can still import structural data.",
    );
  return parseExperimental((await response.json()).Record, cid);
}
export function parseExperimental(
  record: { RecordNumber?: number; Section?: unknown[] },
  cid: number,
) {
  if (record?.RecordNumber !== cid) throw Error("Unexpected PubChem record.");
  type Section = {
    TOCHeading?: string;
    Section?: Section[];
    Information?: {
      Value?: {
        StringWithMarkup?: { String: string }[];
        Number?: number[];
        Unit?: string;
      };
      ReferenceNumber?: number;
    }[];
  };

  const result: Record<string, string> = {};
  function read(section: Section) {
    const heading = section.TOCHeading ?? "";
    if (
      /^(melting point|boiling point|solubility|density|vapor pressure|vapor density|viscosity|refractive index|physical description|color\/form|heat of combustion|heat of vaporization|dissociation constants|logP|flash point|surface tension|pH)$/i.test(
        heading,
      )
    ) {
      for (const info of section.Information ?? []) {
        const v = info.Value;
        const value =
          v?.StringWithMarkup?.map((t) => t.String).join(" ") ||
          (v?.Number?.length ? v.Number.join(", ") + " " + (v.Unit ?? "") : "");
        if (!value) continue;
        const key = "PubChem · " + heading;
        result[key] ??=
          value.slice(0, 500) +
          (info.ReferenceNumber ? " [ref " + info.ReferenceNumber + "]" : "");
        break;
      }
    }
    for (const child of section.Section ?? []) read(child);
  }
  if (record) read(record as Section);
  if (!Object.keys(result).length)
    throw Error("No supported experimental properties returned for this CID.");
  return result;
}
