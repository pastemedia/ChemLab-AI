import { add, vessel } from "./chemistry.ts";
export function start(blank = false) {
  let a = vessel("Beaker", 0, -1.58, 1),
    b = vessel("Flask", 1, 1.49, 0.68);
  if (!blank) {
    add(a, 2, 150);
    add(b, 1, 99);
    add(b, 29, 1);
    a.status = b.status = "sample";
  }
  return {
    items: [a, b],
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
  };
}
export type Lab = ReturnType<typeof start>;
export function upgrade(d: Lab): Lab {
  const items = d.items.map((a) => ({
    ...vessel(a.type, a.id, a.x, a.z),
    ...a,
  }));
  return {
    ...d,
    items,
    selected: items.some((a) => a.id === d.selected) ? d.selected : items[0].id,
  };
}
let connection: Promise<IDBDatabase> | undefined;
function openDatabase() {
  if (!connection)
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
    }).catch((e) => {
      connection = undefined;
      throw e;
    });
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
