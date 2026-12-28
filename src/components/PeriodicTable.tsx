import React, { useState } from "react";
import { elements } from "../formula.ts";

const ROW_BOUNDARIES = [2, 10, 18, 36, 54, 86, 118];
const ROW_OFFSETS = [0, 2, 10, 18, 36, 54, 86];
const GROUP_PALETTE = ["#e9e3ff", "#d4f3f0", "#ffead4", "#ffe1ee"];

export function PeriodicTable({ go }: { go: (id: string) => void }) {
  const [atomicNumber, setAtomicNumber] = useState(1);
  const selected = elements[atomicNumber - 1];

  return (
    <>
      <div className="scroll">
        <section className="periodic">
          {elements.map((element, index) => {
            const number = index + 1;
            let row =
              ROW_BOUNDARIES.findIndex((boundary) => boundary >= number) + 1;
            let col = number - ROW_OFFSETS[row - 1];
            if (row === 1 && number === 2) col = 18;
            if ((row === 2 || row === 3) && col > 2) col += 10;
            if (row >= 6 && col >= 3) {
              if (col <= 17) {
                row += 2;
              } else {
                col -= 14;
              }
            }
            return (
              <button
                key={number}
                style={{
                  gridRow: row,
                  gridColumn: col,
                  background:
                    atomicNumber === number
                      ? "#744cef"
                      : GROUP_PALETTE[col % 4],
                  color: atomicNumber === number ? "white" : "",
                }}
                onClick={() => setAtomicNumber(number)}
              >
                <small>{number}</small>
                {element.symbol}
              </button>
            );
          })}
        </section>
      </div>
      <h3>
        {atomicNumber} · {selected.name} ({selected.symbol})
      </h3>
      <p>
        Atomic mass {selected.atomicMass} u · {selected.groupBlock} ·{" "}
        {selected.standardState || "State unknown"}
      </p>
      <button
        className="molecule"
        onClick={() => go("element:" + selected.symbol)}
      >
        Explore in ChemGraph
      </button>
      <p>
        Electron configuration{" "}
        {selected.electronicConfiguration || "unavailable"}
      </p>
    </>
  );
}
