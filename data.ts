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
export function persist(key: string, value?: Lab): Promise<Lab | undefined> {
  return new Promise((resolve, reject) => {
    let req = indexedDB.open("chemlab", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("labs");
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      let db = req.result,
        tx = db.transaction("labs", value ? "readwrite" : "readonly"),
        s = tx.objectStore("labs"),
        r = value ? s.put(value, key) : s.get(key);
      tx.oncomplete = () => {
        db.close();
        resolve(value || (r.result ? upgrade(r.result) : undefined));
      };
      tx.onabort = () => reject(tx.error);
    };
  });
}
