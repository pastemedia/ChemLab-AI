import { add, library, vessel } from "./chemistry.ts";
import type { Lab } from "./data.ts";
import { DEFAULT_OPERATOR, defaultInventory } from "./eln.ts";

function unknownLabDefaults() {
  return {
    kineticsMode: "instant" as const,
    customReagents: [],
    operator: { ...DEFAULT_OPERATOR },
    elnEntries: [],
    inventory: defaultInventory(),
    syncEndpoint: "",
  };
}

export type UnknownMode = "titration" | "cation" | "organic";

export type UnknownAssignment = {
  mode: UnknownMode;
  seed: number;
  prompt: string;
  targetLabel: string;
  answer: string;
  unit?: string;
  tolerancePct?: number;
  choices?: string[];
  graded?: boolean;
  passed?: boolean;
  submitted?: string;
  feedback?: string;
};

// Deterministic LCG PRNG so shared instructor links regenerate the exact same unknown.
function nextRand(state: { value: number }) {
  state.value = (state.value * 1664525 + 1013904223) >>> 0;
  return state.value / 0x100000000;
}

const CATION_POOL: readonly { label: string; formula: string }[] = [
  { label: "Cu²⁺", formula: "CuSO₄" },
  { label: "Fe³⁺", formula: "FeCl₃" },
  { label: "Fe²⁺", formula: "FeSO₄" },
  { label: "Ag⁺", formula: "AgNO₃" },
  { label: "Ba²⁺", formula: "BaCl₂" },
  { label: "Ca²⁺", formula: "CaCl₂" },
  { label: "Zn²⁺", formula: "ZnSO₄" },
];

const ORGANIC_POOL: readonly { name: string; isPureLiquid: boolean }[] = [
  { name: "Ethanol", isPureLiquid: true },
  { name: "Acetone", isPureLiquid: true },
  { name: "Acetic acid", isPureLiquid: false },
  { name: "Benzene", isPureLiquid: true },
  { name: "Ethyl acetate", isPureLiquid: true },
  { name: "Caffeine", isPureLiquid: false },
  { name: "Aspirin", isPureLiquid: false },
  { name: "Glucose", isPureLiquid: false },
  { name: "Isopropanol", isPureLiquid: true },
];

export function createUnknownLab(mode: UnknownMode, rawSeed?: number): Lab {
  const seed =
    Number.isInteger(rawSeed) && (rawSeed as number) > 0
      ? (rawSeed as number)
      : Math.floor(1000 + Math.random() * 89999);
  const rng = { value: seed >>> 0 };

  if (mode === "titration") {
    const acidChoice = nextRand(rng) < 0.5 ? "HCl" : "HNO₃";
    const molarity = Number((0.045 + nextRand(rng) * 0.14).toFixed(4));
    const unknown = vessel("Flask", 0, -1.7, 0.8);
    unknown.label = "Unknown Acid";
    unknown.ml = 50;
    unknown.q = {
      H: 50 * molarity,
      [acidChoice === "HCl" ? "Cl" : "NO3"]: 50 * molarity,
    };
    unknown.mystery = true;
    unknown.status = "sample";
    unknown.last = "Ready for titration";

    const burette = vessel("Burette", 1, 1.5, 0.6);
    const naohIdx = library.findIndex((row) => row[0] === "NaOH");
    add(burette, naohIdx, 50);
    burette.label = "Burette (0.10 M NaOH)";

    const empty = vessel("Beaker", 2, 0.0, -0.8);

    const assignment: UnknownAssignment = {
      mode,
      seed,
      targetLabel: unknown.label,
      prompt:
        "Determine the exact molarity (mol/L) of the monoprotic Unknown Acid (50.0 mL) using titration with 0.10 M NaOH from the burette (add an indicator such as PhPh or BTB). Accuracy required: ±3%.",
      answer: molarity.toFixed(4),
      unit: "mol/L",
      tolerancePct: 3,
    };

    return {
      items: [unknown, burette, empty],
      next: 3,
      selected: 0,
      log: [`Started Unknown Acid Titration (seed #${seed})`],
      notes: "",
      challenge: "Unknown Acid Titration",
      assignment,
      ...unknownLabDefaults(),
    };
  }

  if (mode === "cation") {
    const pick = CATION_POOL[Math.floor(nextRand(rng) * CATION_POOL.length)];
    const unknown = vessel("Beaker", 0, -1.5, 0.8);
    const stockIdx = library.findIndex((row) => row[0] === pick.formula);
    add(unknown, stockIdx, 80);
    unknown.label = "Unknown Sample";
    unknown.mystery = true;
    unknown.status = "sample";
    unknown.last = "Ready for qualitative tests";

    const tube = vessel("Test tube", 1, 1.4, 0.8);

    const assignment: UnknownAssignment = {
      mode,
      seed,
      targetLabel: unknown.label,
      prompt:
        "Identify the unknown metal cation in the Unknown Sample using precipitation, colour, NaOH/NH₃ complexation, or ICP-MS/AAS tests.",
      answer: pick.label,
      choices: CATION_POOL.map((item) => item.label),
    };

    return {
      items: [unknown, tube],
      next: 2,
      selected: 0,
      log: [`Started Qualitative Cation ID (seed #${seed})`],
      notes: "",
      challenge: "Qualitative Cation ID",
      assignment,
      ...unknownLabDefaults(),
    };
  }

  // mode === "organic"
  const pick = ORGANIC_POOL[Math.floor(nextRand(rng) * ORGANIC_POOL.length)];
  const unknown = vessel("Round-bottom flask", 0, -1.5, 0.8);
  const idx = library.findIndex((row) => row[1] === pick.name);
  if (pick.isPureLiquid) {
    add(unknown, idx, 25);
  } else {
    add(unknown, 5, 25); // 25 mL H2O solvent
    add(unknown, idx, pick.name === "Acetic acid" ? 25 : 5);
  }
  unknown.label = "Unknown Organic";
  unknown.mystery = true;
  unknown.status = "sample";
  unknown.last = "Ready for spectral identification";

  const vial = vessel("Sample vial", 1, 1.4, 0.8);

  const assignment: UnknownAssignment = {
    mode,
    seed,
    targetLabel: unknown.label,
    prompt:
      "Identify the Unknown Organic compound using ¹H/¹³C NMR, FTIR, Mass Spectrometry (ESI±), UV-Vis, TLC, and Polarimetry.",
    answer: pick.name,
    choices: ORGANIC_POOL.map((item) => item.name),
  };

  return {
    items: [unknown, vial],
    next: 2,
    selected: 0,
    log: [`Started Unknown Organic ID (seed #${seed})`],
    notes: "",
    challenge: "Unknown Organic ID",
    assignment,
    ...unknownLabDefaults(),
  };
}

export function gradeUnknown(
  assignment: UnknownAssignment,
  submission: string,
): UnknownAssignment {
  const trimmed = submission.trim();
  if (assignment.mode === "titration") {
    const val = Number(trimmed);
    const truth = Number(assignment.answer);
    const tol = assignment.tolerancePct ?? 3;
    if (!Number.isFinite(val) || val <= 0) {
      return {
        ...assignment,
        graded: true,
        passed: false,
        submitted: trimmed,
        feedback: "Enter a positive numeric molarity in mol/L.",
      };
    }
    const errPct = (Math.abs(val - truth) / truth) * 100;
    const passed = errPct <= tol;
    return {
      ...assignment,
      graded: true,
      passed,
      submitted: trimmed,
      feedback: passed
        ? `Correct! Your answer (${val.toFixed(4)} M) is within ${errPct.toFixed(2)}% of the true concentration (${truth.toFixed(4)} M).`
        : `Not quite — ${val.toFixed(4)} M is off by ${errPct.toFixed(1)}% (tolerance ±${tol}%). Check your equivalence point volume and retry.`,
    };
  }

  const passed = trimmed.toLowerCase() === assignment.answer.toLowerCase();
  return {
    ...assignment,
    graded: true,
    passed,
    submitted: trimmed,
    feedback: passed
      ? `Correct! The unknown was ${assignment.answer}.`
      : `Incorrect (${trimmed || "no selection"}). Run additional diagnostic tests and try again.`,
  };
}
