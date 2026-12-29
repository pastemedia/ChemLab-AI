import React from "react";
import {
  Blend,
  Flame,
  Minus,
  MousePointer2,
  PanelLeftOpen,
  PanelRightOpen,
  Pipette,
  Plus,
  Redo2,
  RotateCw,
  RotateCcw,
  Scale,
  Scan,
  Trash2,
  Undo2,
} from "lucide-react";
import type { Cue } from "../effects.ts";
import type { Lab } from "../data.ts";
import type { Vessel } from "../chemistry.ts";

const BENCH_TOOLS = [
  [MousePointer2, "Select"],
  [Pipette, "Pour"],
  [Blend, "Stir"],
  [Flame, "Heat"],
  [Scale, "Measure"],
  [Trash2, "Clear"],
] as const;

export function BenchControls({
  lab,
  selectedVessel,
  labelsRef,
  showLeftButton,
  showRightButton,
  canUndo,
  canRedo,
  activeCue,
  toast,
  modalOpen,
  onSelectVessel,
  onShowLeft,
  onShowRight,
  onUndo,
  onRedo,
  onOpenReset,
  onZoom,
  onResetView,
  onOpenChallenges,
  onSelectTool,
}: {
  lab: Lab;
  selectedVessel: Vessel;
  labelsRef: React.MutableRefObject<Record<number, HTMLButtonElement | null>>;
  showLeftButton: boolean;
  showRightButton: boolean;
  canUndo: boolean;
  canRedo: boolean;
  activeCue: Cue | null;
  toast: string;
  modalOpen: boolean;
  onSelectVessel: (id: number) => void;
  onShowLeft: () => void;
  onShowRight: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onOpenReset: () => void;
  onZoom: (factor: number) => void;
  onResetView: () => void;
  onOpenChallenges: () => void;
  onSelectTool: (tool: string) => void;
}) {
  const activeTool =
    activeCue?.action === "Cool" ? "Heat" : activeCue?.action || "Select";

  return (
    <>
      {lab.items.map((item) => (
        <button
          key={item.id}
          ref={(el) => {
            labelsRef.current[item.id] = el;
          }}
          data-vessel={item.id}
          className={"tag " + (selectedVessel === item ? "selected" : "")}
          onClick={() => onSelectVessel(item.id)}
        >
          {item.label}
        </button>
      ))}
      <div className="top">
        <div className="tools">
          {showLeftButton && (
            <button title="Show library" onClick={onShowLeft}>
              <PanelLeftOpen />
            </button>
          )}
          <button title="Undo" disabled={!canUndo} onClick={onUndo}>
            <Undo2 />
          </button>
          <button title="Redo" disabled={!canRedo} onClick={onRedo}>
            <Redo2 />
          </button>
          <button title="Reset lab" onClick={onOpenReset}>
            <RotateCcw />
          </button>
        </div>
        <div className="tools">
          <button title="Rotate vessel" onClick={() => onSelectTool("Rotate")}>
            <RotateCw />
          </button>
          <button title="Zoom out" onClick={() => onZoom(0.85)}>
            <Minus />
          </button>
          <button title="Zoom in" onClick={() => onZoom(1.18)}>
            <Plus />
          </button>
          <button title="Reset view" onClick={onResetView}>
            <Scan />
          </button>
          {showRightButton && (
            <button title="Inspector" onClick={onShowRight}>
              <PanelRightOpen />
            </button>
          )}
        </div>
      </div>
      {lab.challenge && (
        <button className="challenge" onClick={onOpenChallenges}>
          {lab.log.some((entry) => entry.includes("✓ " + lab.challenge))
            ? "✓ "
            : ""}
          {lab.challenge}
        </button>
      )}
      {toast && !modalOpen && <output>{toast}</output>}
      <div className="bar">
        {BENCH_TOOLS.map(([Icon, label]) => (
          <button
            key={label}
            className={activeTool === label ? "chosen" : ""}
            onClick={() => onSelectTool(label)}
          >
            <Icon />
            {label}
          </button>
        ))}
      </div>
    </>
  );
}
