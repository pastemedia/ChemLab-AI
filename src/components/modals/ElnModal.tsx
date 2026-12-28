import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  CloudUpload,
  Download,
  FileText,
  Plus,
  ShieldAlert,
  Trash2,
  Upload,
} from "lucide-react";
import { upgrade, type Lab } from "../../data.ts";
import {
  appendElnEntry,
  buildBatchSopHtml,
  buildBatchSopMarkdown,
  exportElnBundle,
  inventoryStatus,
  parseElnBundleRaw,
  verifyElnChain,
  type InventoryItem,
} from "../../eln.ts";

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ElnModal({
  lab,
  onSetLab,
  onCommit,
  onRestoreLab,
  onShowToast,
}: {
  lab: Lab;
  onSetLab: (lab: Lab) => void;
  onCommit: (lab: Lab, replaceNotes?: boolean) => void;
  onRestoreLab: (lab: Lab) => void;
  onShowToast: (msg: string) => void;
}) {
  const [tab, setTab] = useState<"audit" | "inventory" | "sop">("audit");
  const [signNote, setSignNote] = useState("");
  const [syncStatus, setSyncStatus] = useState("");

  const [invName, setInvName] = useState("");
  const [invFormula, setInvFormula] = useState("");
  const [invLot, setInvLot] = useState("");
  const [invQty, setInvQty] = useState("100");
  const [invUnit, setInvUnit] = useState("mL");
  const [invMin, setInvMin] = useState("25");
  const [invExpiry, setInvExpiry] = useState("2028-12-31");
  const [invLoc, setInvLoc] = useState("Shelf A1");

  const chain = useMemo(
    () => verifyElnChain(lab.elnEntries || []),
    [lab.elnEntries],
  );

  function handleSignEntry() {
    const nextEntries = appendElnEntry(lab.elnEntries || [], {
      author: lab.operator.name || "Analyst",
      action: "Sign-off",
      vesselLabel: "Bench",
      summary: signNote.trim() || "Electronic review and sign-off",
      signed: true,
    });
    onSetLab({
      ...lab,
      elnEntries: nextEntries,
      log: [`Signed ELN entry (${lab.operator.name || "Analyst"})`, ...lab.log],
    });
    setSignNote("");
    onShowToast("ELN entry signed & chained");
  }

  function handleAddInventory(event: React.FormEvent) {
    event.preventDefault();
    if (!invName.trim()) return;
    const item: InventoryItem = {
      id: `inv-${Date.now()}`,
      name: invName.trim(),
      formula: invFormula.trim() || "—",
      lotNumber: invLot.trim() || `LOT-${Date.now().toString().slice(-4)}`,
      supplier: "Custom",
      quantity: Math.max(0, Number(invQty) || 0),
      unit: invUnit,
      minThreshold: Math.max(0, Number(invMin) || 0),
      expiryDate: invExpiry,
      location: invLoc.trim() || "Lab",
      ghsSummary: "See SDS",
    };
    onSetLab({ ...lab, inventory: [item, ...(lab.inventory || [])] });
    setInvName("");
    setInvFormula("");
    setInvLot("");
    onShowToast(`Added lot ${item.lotNumber}`);
  }

  async function handleImportBundle(
    event: React.ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const raw = await file.text();
      const restored = upgrade(parseElnBundleRaw(raw));
      onCommit(restored);
      onRestoreLab(restored);
      onShowToast("ELN bundle imported");
    } catch (error) {
      onShowToast("Invalid ELN bundle: " + (error as Error).message);
    }
  }

  async function handleSyncPush() {
    const url = lab.syncEndpoint.trim();
    if (!url) {
      setSyncStatus("Enter a valid REST sync endpoint URL.");
      return;
    }
    setSyncStatus("Pushing snapshot…");
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: exportElnBundle(lab),
        signal: AbortSignal.timeout(8000),
      });
      setSyncStatus(
        res.ok
          ? `Synced (${res.status}) at ${new Date().toLocaleTimeString()}`
          : `Endpoint returned HTTP ${res.status}`,
      );
    } catch (error) {
      setSyncStatus(`Sync failed: ${(error as Error).message}`);
    }
  }

  return (
    <section className="lab-tool">
      <div className="tool-tabs">
        <button
          type="button"
          className={tab === "audit" ? "active-tab" : ""}
          onClick={() => setTab("audit")}
        >
          Audit Log &amp; Sign-Off
        </button>
        <button
          type="button"
          className={tab === "inventory" ? "active-tab" : ""}
          onClick={() => setTab("inventory")}
        >
          Reagent Inventory ({(lab.inventory || []).length})
        </button>
        <button
          type="button"
          className={tab === "sop" ? "active-tab" : ""}
          onClick={() => setTab("sop")}
        >
          Batch SOP &amp; Sync
        </button>
      </div>

      {tab === "audit" && (
        <>
          <div className="tool-grid">
            <label>
              Operator name
              <input
                aria-label="Operator name"
                value={lab.operator.name}
                onChange={(event) =>
                  onSetLab({
                    ...lab,
                    operator: { ...lab.operator, name: event.target.value },
                  })
                }
              />
            </label>
            <label>
              Role
              <input
                aria-label="Operator role"
                value={lab.operator.role}
                onChange={(event) =>
                  onSetLab({
                    ...lab,
                    operator: { ...lab.operator, role: event.target.value },
                  })
                }
              />
            </label>
            <label>
              Lab name
              <input
                aria-label="Lab name"
                value={lab.operator.labName}
                onChange={(event) =>
                  onSetLab({
                    ...lab,
                    operator: { ...lab.operator, labName: event.target.value },
                  })
                }
              />
            </label>
          </div>

          <div
            className={chain.valid ? "grade-pass" : "grade-fail"}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              marginTop: 10,
            }}
          >
            {chain.valid ? (
              <CheckCircle2 size={16} />
            ) : (
              <ShieldAlert size={16} />
            )}
            <span>
              {chain.valid
                ? `Chain integrity: Verified (${lab.elnEntries.length} entries)`
                : `Chain integrity: Tampered at entry #${chain.brokenIndex + 1}`}
            </span>
          </div>

          <div className="quick" style={{ marginTop: 10 }}>
            <input
              aria-label="ELN sign-off note"
              placeholder="Optional sign-off note..."
              value={signNote}
              onChange={(event) => setSignNote(event.target.value)}
            />
            <button
              type="button"
              className="primary"
              style={{ width: "auto", margin: 0 }}
              onClick={handleSignEntry}
            >
              Sign &amp; lock entry
            </button>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Author</th>
                  <th>Vessel</th>
                  <th>Summary</th>
                  <th>Hash</th>
                </tr>
              </thead>
              <tbody>
                {[...(lab.elnEntries || [])].reverse().map((entry) => (
                  <tr key={entry.id}>
                    <td>{entry.timestamp.slice(11, 19)}</td>
                    <td>{entry.author}</td>
                    <td>{entry.vesselLabel}</td>
                    <td>
                      {entry.summary} {entry.signed ? <b>(SIGNED)</b> : ""}
                    </td>
                    <td>
                      <code>{entry.hash.slice(0, 8)}</code>
                    </td>
                  </tr>
                ))}
                {!lab.elnEntries?.length && (
                  <tr>
                    <td colSpan={5}>
                      No audit entries yet. Actions and sign-offs are recorded
                      automatically.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === "inventory" && (
        <>
          <form className="tool-form" onSubmit={handleAddInventory}>
            <div className="tool-grid">
              <label>
                Reagent name
                <input
                  aria-label="Inventory reagent name"
                  placeholder="e.g. Sodium chloride"
                  value={invName}
                  onChange={(e) => setInvName(e.target.value)}
                  required
                />
              </label>
              <label>
                Formula
                <input
                  aria-label="Inventory formula"
                  placeholder="NaCl"
                  value={invFormula}
                  onChange={(e) => setInvFormula(e.target.value)}
                />
              </label>
              <label>
                Lot #
                <input
                  aria-label="Inventory lot"
                  placeholder="LOT-2026-X1"
                  value={invLot}
                  onChange={(e) => setInvLot(e.target.value)}
                />
              </label>
              <label>
                Quantity
                <input
                  aria-label="Inventory quantity"
                  type="number"
                  step="any"
                  min="0"
                  value={invQty}
                  onChange={(e) => setInvQty(e.target.value)}
                />
              </label>
              <label>
                Unit
                <input
                  aria-label="Inventory unit"
                  value={invUnit}
                  onChange={(e) => setInvUnit(e.target.value)}
                />
              </label>
              <label>
                Min threshold
                <input
                  aria-label="Inventory threshold"
                  type="number"
                  step="any"
                  min="0"
                  value={invMin}
                  onChange={(e) => setInvMin(e.target.value)}
                />
              </label>
              <label>
                Expiry date
                <input
                  aria-label="Inventory expiry"
                  type="date"
                  value={invExpiry}
                  onChange={(e) => setInvExpiry(e.target.value)}
                />
              </label>
              <label>
                Location
                <input
                  aria-label="Inventory location"
                  value={invLoc}
                  onChange={(e) => setInvLoc(e.target.value)}
                />
              </label>
            </div>
            <button className="primary" type="submit" style={{ width: "auto" }}>
              <Plus size={15} />
              Add lot
            </button>
          </form>

          <div className="tool-list">
            {(lab.inventory || []).map((item) => {
              const status = inventoryStatus(item);
              return (
                <article key={item.id} className="tool-row">
                  <div>
                    <b>
                      {item.name} ({item.formula}){" "}
                      <span className={`inv-pill ${status}`}>
                        {status === "expired"
                          ? "Expired"
                          : status === "low"
                            ? "Low stock"
                            : "OK"}
                      </span>
                    </b>
                    <p>
                      {item.lotNumber} · {item.quantity} {item.unit} (min{" "}
                      {item.minThreshold}) · exp {item.expiryDate} ·{" "}
                      {item.location}
                    </p>
                  </div>
                  <div className="quick" style={{ margin: 0 }}>
                    <button
                      type="button"
                      onClick={() =>
                        onSetLab({
                          ...lab,
                          inventory: lab.inventory.map((row) =>
                            row.id === item.id
                              ? {
                                  ...row,
                                  quantity: Math.max(0, row.quantity - 10),
                                }
                              : row,
                          ),
                        })
                      }
                    >
                      −10
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSetLab({
                          ...lab,
                          inventory: lab.inventory.map((row) =>
                            row.id === item.id
                              ? { ...row, quantity: row.quantity + 50 }
                              : row,
                          ),
                        })
                      }
                    >
                      +50
                    </button>
                    <button
                      type="button"
                      title={`Remove ${item.name}`}
                      onClick={() =>
                        onSetLab({
                          ...lab,
                          inventory: lab.inventory.filter(
                            (row) => row.id !== item.id,
                          ),
                        })
                      }
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      {tab === "sop" && (
        <>
          <p>
            Export tamper-evident batch records and lab SOPs (mystery unknowns
            are automatically redacted), or optionally push snapshots to your
            own REST server.
          </p>
          <div className="quick export-row">
            <button
              type="button"
              className="primary"
              style={{ width: "auto", margin: 0 }}
              onClick={() =>
                downloadFile(
                  "chemlab-batch-sop.md",
                  buildBatchSopMarkdown(lab),
                  "text/markdown;charset=utf-8",
                )
              }
            >
              <FileText size={15} />
              Batch SOP (.md)
            </button>
            <button
              type="button"
              onClick={() =>
                downloadFile(
                  "chemlab-batch-sheet.html",
                  buildBatchSopHtml(lab),
                  "text/html;charset=utf-8",
                )
              }
            >
              <Download size={15} />
              Printable Batch Sheet (.html)
            </button>
            <button
              type="button"
              onClick={() =>
                downloadFile(
                  "chemlab-eln-bundle.json",
                  exportElnBundle(lab),
                  "application/json",
                )
              }
            >
              <Download size={15} />
              Export ELN Bundle (.json)
            </button>
            <label className="upload-btn">
              <Upload size={14} />
              Import ELN Bundle
              <input
                type="file"
                accept=".json"
                onChange={handleImportBundle}
                hidden
              />
            </label>
          </div>

          <h3>Optional Remote Cloud Sync</h3>
          <div className="quick">
            <input
              aria-label="Remote sync endpoint URL"
              placeholder="https://your-lab-server.example/api/eln"
              value={lab.syncEndpoint}
              onChange={(event) =>
                onSetLab({ ...lab, syncEndpoint: event.target.value })
              }
            />
            <button
              type="button"
              onClick={handleSyncPush}
              style={{ width: "auto", margin: 0 }}
            >
              <CloudUpload size={15} />
              Push snapshot
            </button>
          </div>
          {syncStatus && <p className="muted">{syncStatus}</p>}
        </>
      )}
    </section>
  );
}
