import { records, type Entry } from "./graph.ts";
import { parseFormula } from "./formula.ts";
import type { CustomReagent } from "./customReagents.ts";

export type ImportedModel =
  | { kind: "electrolyte"; products: string[]; reason: string }
  | { kind: "known"; species: string; reason: string }
  | { kind: "acid"; pKa: number; reason: string }
  | { kind: "unsupported"; reason: string; manualAcid?: boolean };

// Only discrete, recognized SMILES fragments. Do not infer connectivity from a formula.
const fragments = new Map(
  Object.entries({
    "[Na+]": "Na",
    "[Li+]": "Li",
    "[K+]": "K",
    "[NH4+]": "NH4",
    "[Ag+]": "Ag",
    "[Cu+2]": "Cu",
    "[Fe+2]": "Fe",
    "[Fe+3]": "Fe3",
    "[Zn+2]": "Zn",
    "[Mg+2]": "Mg",
    "[Ca+2]": "Ca",
    "[Sr+2]": "Sr",
    "[Ba+2]": "Ba",
    "[Cl-]": "Cl",
    "[Br-]": "Br",
    "[I-]": "I",
    "[OH-]": "OH",
    "O=[N+]([O-])[O-]": "NO3",
    "[N+](=O)([O-])[O-]": "NO3",
    "O=S(=O)([O-])[O-]": "SO4",
    "[O-]S(=O)(=O)[O-]": "SO4",
    "O=C([O-])[O-]": "CO3",
    "C(=O)([O-])[O-]": "CO3",
    "O=C([O-])O": "HCO3",
    "C(=O)(O)[O-]": "HCO3",
    "CC(=O)[O-]": "Ac",
  }),
);
const strong = new Map(
  Object.entries({
    Cl: ["H", "Cl"],
    Br: ["H", "Br"],
    I: ["H", "I"],
    "O=[N+]([O-])O": ["H", "NO3"],
    "O=S(=O)(O)O": ["H", "H", "SO4"],
    "OS(=O)(=O)O": ["H", "H", "SO4"],
  }),
);
function soluble(c: string, a: string) {
  if (["Na", "K", "Li", "NH4"].includes(c))
    return !(c === "Li" && a === "CO3") && !(c === "NH4" && a === "OH");
  if (a === "NO3") return true;
  if (["Cl", "Br", "I"].includes(a))
    return c !== "Ag" && !(a === "I" && ["Cu", "Fe3"].includes(c));
  return a === "SO4" && !["Ba", "Sr", "Ca", "Ag"].includes(c);
}
function matches(counts: Record<string, number>, parts: string[]) {
  let charge = 0;
  const remaining = { ...counts };
  for (const id of parts) {
    const ion = records.get(id)!;
    charge += ion.charge;
    for (const [s, n] of Object.entries(ion.counts))
      remaining[s] = (remaining[s] ?? 0) - n;
  }
  return !charge && Object.values(remaining).every((n) => n === 0);
}

export function inferImportedModel(
  r: CustomReagent,
): ImportedModel | undefined {
  const cid = r.properties?.["PubChem CID"];
  if (!cid) return;
  const unsupported = (reason: string): ImportedModel => ({
    kind: "unsupported",
    reason,
  });
  if (r.unit === "solid" || r.unit === "pure_liquid")
    return unsupported("This prediction requires a dissolved aqueous stock.");
  const { counts, charge } = parseFormula(r.formula);
  const smiles = r.smiles ?? "";
  const source = r.properties?.["PubChem stock SMILES"];
  const formalCharge = r.properties?.["PubChem Charge"];
  if (
    (source && source !== smiles) ||
    (formalCharge !== undefined && Number(formalCharge) !== charge)
  )
    return unsupported(
      "The saved structure or charge differs from the PubChem record. Reimport the compound.",
    );
  if (charge || !smiles)
    return unsupported(
      "A supported neutral structure with its counterions is required.",
    );
  const origin = "PubChem CID " + cid + " · ";
  // Keep unique molecular identities. Formula matching alone would conflate isomers.
  if (!r.pka?.length && r.properties?.InChIKey) {
    for (const species of ["ref:NH3", "ref:H2O2", "ref:H3PO4", "HAc"]) {
      const known = records.get(species);
      if (
        known &&
        known.properties["PubChem CID"] === cid &&
        known.properties.InChIKey === r.properties.InChIKey &&
        matches(counts, [species])
      ) {
        return {
          kind: "known",
          species,
          reason:
            origin +
            "CID, InChIKey and composition match the aqueous " +
            known.name +
            " model.",
        };
      }
    }
  }
  const acid = strong.get(smiles);
  const parts = acid ?? smiles.split(".").map((s) => fragments.get(s) ?? "");
  if (parts.every(Boolean) && matches(counts, parts)) {
    const products = [...new Set(parts)];
    const c = products.find((id) => records.get(id)!.charge > 0);
    const a = products.find((id) => records.get(id)!.charge < 0);
    if (products.length === 2 && c && a && (acid || soluble(c, a))) {
      const sulfateAcid = acid && a === "SO4";
      return {
        kind: "electrolyte",
        products,
        reason:
          origin +
          (sulfateAcid
            ? "First proton dissociates fully. The pH calculation partitions sulfate and bisulfate using Ka₂ ≈ " +
              records.get("HSO4")!.properties.Ka +
              ". Formal acid equivalents are "
            : (acid
                ? "Strong acid model."
                : "Charged fragments match a soluble salt or base.") +
              " Assume complete aqueous dissociation into ") +
          parts.map((id) => records.get(id)!.formula).join(" + ") +
          ". Atom counts and charge match.",
      };
    }
  }
  // Restrict single-site estimates to simple, unbranched alkanoic acids.
  const simple = /^C{1,5}C\(=O\)O$/.test(smiles) || smiles === "O=CO";
  const carboxyl = r.properties?.["RDKit carboxyl groups"] === "1";
  if (
    !smiles.includes(".") &&
    counts.C &&
    counts.H &&
    counts.O === 2 &&
    Object.keys(counts).length === 3 &&
    (simple || carboxyl)
  ) {
    const raw = r.properties?.["PubChem · Dissociation Constants"] ?? "";
    const reported =
      /^(?:pKa\s*=?\s*)?(\d+(?:\.\d+)?)\s*(?:\(at 25 °C\)\s*)?(?:\[ref \d+\])?$/i.exec(
        raw.trim(),
      );
    const value =
      r.pka?.[0] ??
      (reported
        ? Number(reported[1])
        : simple
          ? smiles === "O=CO"
            ? 3.75
            : 4.8
          : NaN);
    if ((r.pka?.length ?? 0) <= 1 && value >= 0 && value <= 7) {
      const source = r.pka?.length
        ? "user input"
        : reported
          ? "PubChem dissociation constant"
          : "approximate alkanoic acid estimate";
      return {
        kind: "acid",
        pKa: value,
        reason:
          origin +
          "One carboxyl group. pKₐ ≈ " +
          value +
          " (" +
          source +
          "). Model one transferable proton per molecule.",
      };
    }
  }
  // Preserve the explicit weak-acid option for neutral molecular stocks.
  // Do not invent structures for the deprotonated forms.
  if (
    r.pka?.length &&
    r.pka.length <= 3 &&
    r.pka.length <= (counts.H ?? 0) &&
    !smiles.includes(".") &&
    r.pka.every((p, i) => i === 0 || p > r.pka![i - 1])
  ) {
    return {
      kind: "unsupported",
      manualAcid: true,
      reason:
        "User-supplied weak-acid pKₐ values affect pH only. No validated reaction pathway for this structure.",
    };
  }
  return unsupported(
    "No validated aqueous rule for this structure and its available constants. Reactivity is unknown.",
  );
}

export function conjugateEntry(parent: Entry): Entry {
  const counts = { ...parent.counts, H: parent.counts.H - 1 };
  const formula =
    Object.entries(counts)
      .filter(([, n]) => n > 0)
      .map(([s, n]) => s + (n === 1 ? "" : n))
      .join("") + "⁻";
  return {
    ...parseFormula(formula),
    id: "conjugate:" + parent.id,
    name: parent.name + " conjugate base",
    formula,
    kind: "Ion",
    properties: {
      Source: "Alchemist · one proton removed from " + parent.name,
    },
    links: [{ id: parent.id, label: "Conjugate acid" }],
  };
}
