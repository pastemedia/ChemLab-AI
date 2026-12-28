import type { Lab } from "./data.ts";
import { checkIncompatibilities, getGhsProfile } from "./safety.ts";

export type OperatorProfile = {
  name: string;
  role: string;
  labName: string;
};

export type ElnEntry = {
  id: string;
  timestamp: string;
  author: string;
  action: string;
  vesselLabel: string;
  summary: string;
  prevHash: string;
  hash: string;
  signed?: boolean;
};

export type InventoryItem = {
  id: string;
  name: string;
  formula: string;
  lotNumber: string;
  supplier: string;
  quantity: number;
  unit: string;
  minThreshold: number;
  expiryDate: string;
  location: string;
  ghsSummary: string;
};

export const DEFAULT_OPERATOR: OperatorProfile = {
  name: "Analyst",
  role: "Chemist",
  labName: "Independent Lab",
};

export function defaultInventory(): InventoryItem[] {
  return [
    {
      id: "inv-hcl",
      name: "Hydrochloric acid (0.10 M)",
      formula: "HCl",
      lotNumber: "LOT-2026-A104",
      supplier: "LabStock",
      quantity: 500,
      unit: "mL",
      minThreshold: 100,
      expiryDate: "2028-06-30",
      location: "Corrosives cabinet B1",
      ghsSummary: "GHS05 Corrosive",
    },
    {
      id: "inv-naoh",
      name: "Sodium hydroxide (0.10 M)",
      formula: "NaOH",
      lotNumber: "LOT-2026-B212",
      supplier: "LabStock",
      quantity: 500,
      unit: "mL",
      minThreshold: 100,
      expiryDate: "2028-06-30",
      location: "Corrosives cabinet B2",
      ghsSummary: "GHS05 Corrosive",
    },
    {
      id: "inv-cuso4",
      name: "Copper(II) sulfate (0.10 M)",
      formula: "CuSO₄",
      lotNumber: "LOT-2026-C045",
      supplier: "LabStock",
      quantity: 250,
      unit: "mL",
      minThreshold: 50,
      expiryDate: "2029-01-31",
      location: "Shelf S2",
      ghsSummary: "GHS07/GHS09",
    },
    {
      id: "inv-etoh",
      name: "Ethanol (absolute)",
      formula: "C₂H₅OH",
      lotNumber: "LOT-2026-E889",
      supplier: "SolventCo",
      quantity: 1000,
      unit: "mL",
      minThreshold: 200,
      expiryDate: "2028-12-31",
      location: "Flammables cabinet Y1",
      ghsSummary: "GHS02 Flammable",
    },
    {
      id: "inv-hac",
      name: "Acetic acid (0.10 M)",
      formula: "CH₃COOH",
      lotNumber: "LOT-2026-A309",
      supplier: "LabStock",
      quantity: 250,
      unit: "mL",
      minThreshold: 50,
      expiryDate: "2028-09-15",
      location: "Corrosives cabinet B1",
      ghsSummary: "GHS02/GHS05",
    },
    {
      id: "inv-h2o2",
      name: "Hydrogen peroxide (0.10 M)",
      formula: "H₂O₂",
      lotNumber: "LOT-2026-O019",
      supplier: "OxideLab",
      quantity: 100,
      unit: "mL",
      minThreshold: 50,
      expiryDate: "2027-04-30",
      location: "Explosion-proof fridge",
      ghsSummary: "GHS03/GHS05",
    },
  ];
}

// Synchronous deterministic 64-bit hex digest (dual FNV-1a) for Node & browser audit chaining.
export function computeEntryHash(
  prevHash: string,
  payload: Omit<ElnEntry, "hash">,
): string {
  const input = JSON.stringify({
    prevHash,
    id: payload.id,
    timestamp: payload.timestamp,
    author: payload.author,
    action: payload.action,
    vesselLabel: payload.vesselLabel,
    summary: payload.summary,
    signed: Boolean(payload.signed),
  });
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + ((h1 << 5) | (h1 >>> 27));
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}

export function appendElnEntry(
  entries: ElnEntry[],
  input: {
    author: string;
    action: string;
    vesselLabel: string;
    summary: string;
    signed?: boolean;
    timestamp?: string;
  },
): ElnEntry[] {
  const prevHash = entries.length
    ? entries[entries.length - 1].hash
    : "GENESIS";
  const id = `eln-${entries.length + 1}`;
  const base: Omit<ElnEntry, "hash"> = {
    id,
    timestamp: input.timestamp ?? new Date().toISOString(),
    author: input.author.trim() || "Analyst",
    action: input.action,
    vesselLabel: input.vesselLabel,
    summary: input.summary,
    prevHash,
    signed: Boolean(input.signed),
  };
  const hash = computeEntryHash(prevHash, base);
  return [...entries, { ...base, hash }];
}

export function verifyElnChain(entries: ElnEntry[]): {
  valid: boolean;
  brokenIndex: number;
} {
  let expectedPrev = "GENESIS";
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (entry.prevHash !== expectedPrev) {
      return { valid: false, brokenIndex: i };
    }
    const recomputed = computeEntryHash(entry.prevHash, {
      id: entry.id,
      timestamp: entry.timestamp,
      author: entry.author,
      action: entry.action,
      vesselLabel: entry.vesselLabel,
      summary: entry.summary,
      prevHash: entry.prevHash,
      signed: entry.signed,
    });
    if (entry.hash !== recomputed) {
      return { valid: false, brokenIndex: i };
    }
    expectedPrev = entry.hash;
  }
  return { valid: true, brokenIndex: -1 };
}

export function inventoryStatus(
  item: InventoryItem,
  todayIso = new Date().toISOString().slice(0, 10),
): "ok" | "low" | "expired" {
  if (item.expiryDate && item.expiryDate < todayIso) return "expired";
  if (item.quantity <= item.minThreshold) return "low";
  return "ok";
}

const norm = (s: string) => s.normalize("NFKC").toLowerCase().trim();

export function deductInventory(
  inventory: InventoryItem[],
  formulaOrName: string,
  amount: number,
): InventoryItem[] {
  if (!Number.isFinite(amount) || amount <= 0) return inventory;
  const target = norm(formulaOrName);
  let matched = false;
  return inventory.map((item) => {
    if (matched) return item;
    if (norm(item.formula) === target || norm(item.name).includes(target)) {
      matched = true;
      return {
        ...item,
        quantity: Math.max(0, Number((item.quantity - amount).toFixed(4))),
      };
    }
    return item;
  });
}

export function buildBatchSopMarkdown(lab: Lab): string {
  const chain = verifyElnChain(lab.elnEntries || []);
  const op = lab.operator ?? DEFAULT_OPERATOR;
  const lines: string[] = [
    `# Batch Record & Lab SOP — ${op.labName}`,
    "",
    `- **Operator:** ${op.name} (${op.role})`,
    `- **Exported:** ${new Date().toISOString()}`,
    `- **Audit Chain Integrity:** ${chain.valid ? "VERIFIED" : `BROKEN at entry #${chain.brokenIndex + 1}`} (${(lab.elnEntries || []).length} entries)`,
    "",
    "## Vessels & Composition",
    "",
    "| Vessel | Type | Volume (mL) | Temp (°C) | Atmosphere | Contents |",
    "| :--- | :--- | ---: | ---: | :--- | :--- |",
  ];

  for (const item of lab.items) {
    const contents = item.mystery
      ? "[Mystery sample redacted]"
      : Object.entries(item.q)
          .map(([id, n]) => `${id}: ${n.toFixed(3)} mmol`)
          .join("; ") || "Empty";
    lines.push(
      `| ${item.label} | ${item.type} | ${item.ml.toFixed(2)} | ${item.temp.toFixed(1)} | ${item.atmosphere} | ${contents} |`,
    );
  }

  lines.push("", "## Safety & Incompatibility Summary", "");
  const nonMysteryIds = lab.items
    .filter((item) => !item.mystery)
    .flatMap((item) => Object.keys(item.q));
  const alerts = checkIncompatibilities(
    nonMysteryIds,
    lab.items.some((i) => !i.mystery && i.ml > 0),
  );
  if (!alerts.length) {
    lines.push(
      "- No critical/high pairwise incompatibilities detected on non-mystery vessels.",
    );
  } else {
    for (const alert of alerts) {
      lines.push(
        `- **${alert.severity.toUpperCase()}**: ${alert.pair[0]} + ${alert.pair[1]} — ${alert.hazard} (${alert.mitigation})`,
      );
    }
  }
  const uniqueGhs = [...new Set(nonMysteryIds)]
    .slice(0, 12)
    .map((id) => getGhsProfile(id))
    .filter((p) => p.pictograms.length > 0);
  if (uniqueGhs.length) {
    lines.push("", "### Active GHS Profiles", "");
    for (const p of uniqueGhs) {
      lines.push(
        `- **${p.name}** (${p.signalWord}): ${p.pictograms.join(", ")} — ${p.hStatements.join("; ")}`,
      );
    }
  }

  lines.push(
    "",
    "## Reagent Inventory & Lot Traceability",
    "",
    "| Reagent | Formula | Lot # | Qty | Expiry | Status | Location |",
    "| :--- | :--- | :--- | ---: | :--- | :--- | :--- |",
  );
  for (const inv of lab.inventory || []) {
    lines.push(
      `| ${inv.name} | ${inv.formula} | ${inv.lotNumber} | ${inv.quantity} ${inv.unit} | ${inv.expiryDate} | ${inventoryStatus(inv).toUpperCase()} | ${inv.location} |`,
    );
  }

  lines.push("", "## Signed Audit Trail", "");
  for (const entry of lab.elnEntries || []) {
    lines.push(
      `- \`${entry.timestamp}\` · **${entry.author}** · [${entry.vesselLabel}] ${entry.summary}${entry.signed ? " *(SIGNED)*" : ""} · hash \`${entry.hash}\``,
    );
  }

  if (lab.notes.trim()) {
    lines.push("", "## Observations & Notes", "", lab.notes.trim());
  }

  return lines.join("\n");
}

function escapeHtml(text: string) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildBatchSopHtml(lab: Lab): string {
  const md = buildBatchSopMarkdown(lab);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>ChemLab Batch Record &amp; SOP</title>
<style>
  body { font-family: system-ui, sans-serif; max-width: 900px; margin: 32px auto; padding: 0 20px; color: #20233a; line-height: 1.5; }
  pre { white-space: pre-wrap; font-family: inherit; background: #f8f7fc; border: 1px solid #e2e0f0; border-radius: 12px; padding: 20px; }
  @media print { body { margin: 0; } pre { border: none; background: white; } }
</style>
</head>
<body>
<pre>${escapeHtml(md)}</pre>
</body>
</html>`;
}

export function exportElnBundle(lab: Lab): string {
  const hasMystery = lab.items.some((item) => item.mystery);
  const redactedLab = hasMystery
    ? {
        ...lab,
        assignment: lab.assignment
          ? { ...lab.assignment, answer: "[hidden]" }
          : null,
        items: lab.items.map((item) =>
          item.mystery ? { ...item, q: {}, steps: [] } : item,
        ),
      }
    : lab;
  const chain = verifyElnChain(lab.elnEntries || []);
  return JSON.stringify(
    {
      schema: "chemlab-eln-v1",
      exportedAt: new Date().toISOString(),
      chainValid: chain.valid,
      lab: redactedLab,
    },
    null,
    2,
  );
}

export function parseElnBundleRaw(raw: string): unknown {
  const parsed = JSON.parse(raw) as { schema?: string; lab?: unknown };
  if (parsed && typeof parsed === "object" && parsed.lab) {
    return parsed.lab;
  }
  return parsed;
}
