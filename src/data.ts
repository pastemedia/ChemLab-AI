import { add, vessel } from "./chemistry.ts";
import { createCustomReagent, type CustomReagent } from "./customReagents.ts";
import {
  DEFAULT_OPERATOR,
  defaultInventory,
  type ElnEntry,
  type InventoryItem,
  type OperatorProfile,
} from "./eln.ts";
import type { UnknownAssignment } from "./unknowns.ts";

export function start(blank = false) {
  const beaker = vessel("Beaker", 0, -1.58, 1);
  const flask = vessel("Flask", 1, 1.49, 0.68);
  if (!blank) {
    add(beaker, 2, 150);
    add(flask, 1, 99);
    add(flask, 29, 1);
    beaker.status = flask.status = "sample";
  }
  return {
    items: [beaker, flask],
    next: 2,
    selected: 0,
    log: blank
      ? ["Clean workbench"]
      : [
          "Added 150 mL CuSO₄ to Beaker A",
          "Added NaOH and indicator to Flask B",
        ],
    notes: "",
    challenge: "",
    assignment: null as UnknownAssignment | null,
    kineticsMode: "instant" as "instant" | "timed",
    customReagents: [] as CustomReagent[],
    operator: { ...DEFAULT_OPERATOR } as OperatorProfile,
    elnEntries: [] as ElnEntry[],
    inventory: defaultInventory() as InventoryItem[],
    syncEndpoint: "",
  };
}

export type Lab = ReturnType<typeof start>;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isValidQuantities(value: unknown): value is Record<string, number> {
  if (!isPlainRecord(value)) return false;
  return Object.values(value).every(
    (amount) =>
      typeof amount === "number" && Number.isFinite(amount) && amount >= 0,
  );
}

function isValidVessel(value: unknown): value is Lab["items"][number] {
  if (!isPlainRecord(value)) return false;
  return (
    typeof value.type === "string" &&
    value.type.length > 0 &&
    typeof value.id === "number" &&
    Number.isInteger(value.id) &&
    typeof value.x === "number" &&
    Number.isFinite(value.x) &&
    typeof value.z === "number" &&
    Number.isFinite(value.z) &&
    typeof value.ml === "number" &&
    Number.isFinite(value.ml) &&
    value.ml >= 0 &&
    typeof value.temp === "number" &&
    Number.isFinite(value.temp) &&
    isValidQuantities(value.q)
  );
}

export function upgrade(raw: unknown): Lab {
  if (
    !isPlainRecord(raw) ||
    !Array.isArray(raw.items) ||
    raw.items.length === 0
  ) {
    throw Error("Corrupted saved lab data");
  }

  const items = raw.items.map((item) => {
    if (!isValidVessel(item)) {
      throw Error("Corrupted saved lab data");
    }
    return {
      ...vessel(item.type, item.id, item.x, item.z),
      ...item,
    };
  });

  const maxId = Math.max(...items.map((item) => item.id));
  const selectedCandidate =
    typeof raw.selected === "number" && Number.isInteger(raw.selected)
      ? raw.selected
      : items[0].id;
  const selected = items.some((item) => item.id === selectedCandidate)
    ? selectedCandidate
    : items[0].id;

  const log = Array.isArray(raw.log)
    ? raw.log.filter((entry): entry is string => typeof entry === "string")
    : [];
  const next =
    typeof raw.next === "number" &&
    Number.isInteger(raw.next) &&
    raw.next > maxId
      ? raw.next
      : maxId + 1;

  const assignment =
    isPlainRecord(raw.assignment) &&
    typeof raw.assignment.mode === "string" &&
    typeof raw.assignment.answer === "string" &&
    typeof raw.assignment.seed === "number"
      ? (raw.assignment as UnknownAssignment)
      : null;

  // Keep decoding side-effect free. Only restoreLab commits a validated snapshot.
  const customReagents: CustomReagent[] = [];
  const ids = new Set<string>();
  if (Array.isArray(raw.customReagents)) {
    for (const item of raw.customReagents) {
      try {
        const reagent = createCustomReagent(item);
        if (reagent.id !== item.id || ids.has(reagent.id)) continue;
        ids.add(reagent.id);
        customReagents.push(reagent);
      } catch {
        // A malformed legacy stock should not prevent recovery of the other stocks.
      }
    }
  }

  const operator: OperatorProfile =
    isPlainRecord(raw.operator) && typeof raw.operator.name === "string"
      ? {
          name: raw.operator.name,
          role:
            typeof raw.operator.role === "string"
              ? raw.operator.role
              : DEFAULT_OPERATOR.role,
          labName:
            typeof raw.operator.labName === "string"
              ? raw.operator.labName
              : DEFAULT_OPERATOR.labName,
        }
      : { ...DEFAULT_OPERATOR };

  const elnEntries = Array.isArray(raw.elnEntries)
    ? raw.elnEntries.filter(
        (entry): entry is ElnEntry =>
          isPlainRecord(entry) &&
          typeof entry.id === "string" &&
          typeof entry.hash === "string" &&
          typeof entry.prevHash === "string",
      )
    : [];

  const inventory = Array.isArray(raw.inventory)
    ? raw.inventory.filter(
        (item): item is InventoryItem =>
          isPlainRecord(item) &&
          typeof item.id === "string" &&
          typeof item.name === "string" &&
          typeof item.quantity === "number",
      )
    : defaultInventory();

  return {
    items,
    next,
    selected,
    log,
    notes: typeof raw.notes === "string" ? raw.notes : "",
    challenge: typeof raw.challenge === "string" ? raw.challenge : "",
    assignment,
    kineticsMode: raw.kineticsMode === "timed" ? "timed" : "instant",
    customReagents,
    operator,
    elnEntries,
    inventory,
    syncEndpoint: typeof raw.syncEndpoint === "string" ? raw.syncEndpoint : "",
  };
}

let connection: Promise<IDBDatabase> | undefined;

function openDatabase() {
  if (!connection) {
    connection = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("chemlab", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("labs");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          connection = undefined;
          db.close();
        };
        db.onclose = () => {
          connection = undefined;
        };
        resolve(db);
      };
    }).catch((error) => {
      connection = undefined;
      throw error;
    });
  }
  return connection;
}

export async function persist(
  key: string,
  value?: Lab,
): Promise<Lab | undefined> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("labs", value ? "readwrite" : "readonly");
    const store = tx.objectStore("labs");
    const request = value ? store.put(value, key) : store.get(key);
    tx.onabort = () => reject(tx.error);
    tx.oncomplete = () => {
      try {
        resolve(
          value ?? (request.result ? upgrade(request.result) : undefined),
        );
      } catch (error) {
        reject(error);
      }
    };
  });
}
