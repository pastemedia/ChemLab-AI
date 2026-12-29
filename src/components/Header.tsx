import React from "react";
import {
  BookOpen,
  Box,
  FlaskConical,
  Grid2X2,
  MessagesSquare,
  Network,
  Save,
  ChartSpline,
  Target,
  Volume2,
  VolumeX,
} from "lucide-react";

const NAV_ITEMS = [
  [Box, "Free Lab"],
  [ChartSpline, "Experiment"],
  [Target, "Challenges"],
  [Grid2X2, "Periodic Table"],
  [Network, "ChemGraph"],
  [MessagesSquare, "Lab tutor"],
] as const;

export function Header({
  muted,
  onToggleMute,
  onResetView,
  onOpenModal,
}: {
  muted: boolean;
  onToggleMute: () => void;
  onResetView: () => void;
  onOpenModal: (modal: string) => void;
}) {
  return (
    <header>
      <div className="brand">
        <span>
          <FlaskConical size={24} />
        </span>
        ChemLab
      </div>
      <nav>
        {NAV_ITEMS.map(([Icon, label], index) => (
          <button
            title={label}
            className={index === 0 ? "active" : ""}
            key={label}
            onClick={() => (index ? onOpenModal(label) : onResetView())}
          >
            <Icon />
            <span>{label}</span>
          </button>
        ))}
      </nav>
      <div className="actions">
        <button
          className="audioToggle"
          aria-label="Sound effects"
          aria-pressed={!muted}
          title={muted ? "Enable sound" : "Mute sound"}
          onClick={onToggleMute}
        >
          {muted ? <VolumeX /> : <Volume2 />}
        </button>
        <button title="Notebook" onClick={() => onOpenModal("Notebook")}>
          <BookOpen />
          <span>Notebook</span>
        </button>
        <button
          className="primary"
          title="Save lab"
          onClick={() => onOpenModal("Save lab")}
        >
          <Save />
          <span>Save lab</span>
        </button>
      </div>
    </header>
  );
}
