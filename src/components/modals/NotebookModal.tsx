import React from "react";
import { Download, Printer } from "lucide-react";
import { fmt, nameOf, ph } from "../../chemistry.ts";
import type { Lab } from "../../data.ts";
import { LabLog, ReactionResults } from "../InspectorPanel.tsx";

export function NotebookModal({
  lab,
  onSetLab,
  onOpenGraph,
  onOpenEln,
}: {
  lab: Lab;
  onSetLab: (lab: Lab) => void;
  onOpenGraph: (id: string) => void;
  onOpenEln?: () => void;
}) {
  return (
    <>
      <textarea
        aria-label="Notebook observations"
        placeholder="Write your observations..."
        value={lab.notes}
        onChange={(event) => onSetLab({ ...lab, notes: event.target.value })}
      />
      <div className="print">{lab.notes}</div>
      <div className="quick export-row">
        <button className="primary" onClick={() => window.print()}>
          <Printer />
          Print report
        </button>
        {onOpenEln && (
          <button type="button" onClick={onOpenEln}>
            ELN, Inventory &amp; SOP
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            const hasMystery = lab.items.some((item) => item.mystery);
            const exportData = hasMystery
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
            const blob = new Blob([JSON.stringify(exportData, null, 2)], {
              type: "application/json",
            });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = "chemlab-notebook.json";
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          }}
        >
          <Download />
          Export JSON
        </button>
        <button
          type="button"
          onClick={() => {
            const esc = (s: string) => `"${String(s).replace(/"/g, '""')}"`;
            const rows = [
              "Vessel,Type,Volume_mL,Temp_C,pH,Atmosphere,Contents",
              ...lab.items.map((item) =>
                [
                  item.label,
                  item.type,
                  item.ml,
                  item.temp.toFixed(2),
                  ph(item)?.toFixed(3) ?? "",
                  item.atmosphere,
                  item.mystery
                    ? "Mystery sample"
                    : Object.entries(item.q)
                        .map(([id, n]) => `${nameOf(id)}:${fmt(n)}mmol`)
                        .join("; "),
                ]
                  .map((v) => esc(String(v)))
                  .join(","),
              ),
              "",
              "Observations",
              esc(lab.notes),
              "",
              "Log",
              ...lab.log.map((entry) => esc(entry)),
            ];
            const blob = new Blob([rows.join("\n")], {
              type: "text/csv;charset=utf-8",
            });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = "chemlab-notebook.csv";
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          }}
        >
          <Download />
          Export CSV
        </button>
      </div>
      {lab.items.map((item) => (
        <article key={item.id}>
          <b>
            {item.label} · {fmt(item.ml)} mL · {item.temp.toFixed(1)} °C · pH{" "}
            {ph(item)?.toFixed(1) ?? "—"}
          </b>
          <p>
            {item.mystery
              ? "Mystery sample (hidden until revealed)"
              : Object.entries(item.q)
                  .map(
                    ([id, amount]) => nameOf(id) + " " + fmt(amount) + " mmol",
                  )
                  .join(", ")}
          </p>
          <ReactionResults vessel={item} onOpenGraph={onOpenGraph} />
        </article>
      ))}
      <h3>Lab history</h3>
      <LabLog entries={lab.log} />
    </>
  );
}
