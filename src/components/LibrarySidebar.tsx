import React, { useMemo, useState } from "react";
import {
  Activity,
  Beaker,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Flame,
  FlaskConical,
  FlaskRound,
  PanelLeftClose,
  Pipette,
  Plus,
  Scale,
  Search,
  TestTube,
  Thermometer,
  X,
} from "lucide-react";
import { library, vessel } from "../chemistry.ts";

export const VESSEL_TYPES = ["Beaker", "Flask", "Test tube", "Cylinder"];

const CATEGORIES = [
  "All",
  "Acids",
  "Bases",
  "Salts",
  "Metals",
  "Solids",
  "Oxides",
  "Organics",
  "Gases",
  "Elements",
  "Indicators",
  "Other",
];

const QUICK_CATEGORIES = ["All", "Acids", "Bases", "Salts"];

const INSTRUMENTS = [
  ["Dropper", Pipette],
  ["Digital balance", Scale],
  ["Thermometer", Thermometer],
  ["pH meter", Activity],
  ["Hot plate", Flame],
] as const;

const normalizeText = (text: string) => text.normalize("NFKC").toLowerCase();

const searchableReagents = library.map((entry, index) => ({
  entry,
  index,
  searchText: normalizeText(entry.slice(0, 3).join(" ")),
}));

export function Bottle({ color }: { color: string }) {
  return (
    <span className="bottle" style={{ color }}>
      <i />
      <b />
    </span>
  );
}

export function LibrarySidebar({
  isSmallScreen,
  onClose,
  onDispense,
  onAddEquipment,
  onSelectTool,
  onOpenGuide,
}: {
  isSmallScreen: boolean;
  onClose: () => void;
  onDispense: (reagentIndex: number) => void;
  onAddEquipment: (type: string) => void;
  onSelectTool: (toolName: string) => void;
  onOpenGuide: () => void;
}) {
  const [activeTab, setActiveTab] = useState(0);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");

  const normalizedQuery = normalizeText(query.trim());
  const visibleReagents = useMemo(
    () =>
      searchableReagents.filter(
        ({ entry, searchText }) =>
          (category === "All" || entry[2] === category) &&
          searchText.includes(normalizedQuery),
      ),
    [category, normalizedQuery],
  );

  return (
    <aside className="library">
      <div className="tabs">
        {["Chemicals", "Equipment"].map((label, index) => (
          <button
            key={label}
            className={activeTab === index ? "active" : ""}
            onClick={() => setActiveTab(index)}
          >
            {index ? <Beaker /> : <FlaskRound />}
            {label}
          </button>
        ))}
        <button title="Hide library" onClick={onClose}>
          {isSmallScreen ? <X /> : <PanelLeftClose />}
        </button>
      </div>
      {activeTab === 0 ? (
        <>
          <label className="search">
            <Search />
            <input
              placeholder="Search chemicals..."
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {query && (
              <button onClick={() => setQuery("")}>
                <X />
              </button>
            )}
          </label>
          <div className="categories">
            {QUICK_CATEGORIES.map((item) => (
              <button
                className={item === category ? "chosen" : ""}
                key={item}
                onClick={() => setCategory(item)}
              >
                {item}
              </button>
            ))}
            <label className="more">
              <ChevronDown />
              <select
                aria-label="All categories"
                value={category}
                onChange={(event) => setCategory(event.target.value)}
              >
                {CATEGORIES.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="list">
            {!QUICK_CATEGORIES.includes(category) && <h4>{category}</h4>}
            {visibleReagents.map(({ entry, index }) => (
              <button
                key={index}
                draggable
                onDragStart={(event) =>
                  event.dataTransfer.setData("chemical", String(index))
                }
                onClick={() => onDispense(index)}
              >
                <Bottle color={entry[4]} />
                <span>
                  <b>{entry[0]}</b>
                  <small>{entry[1]}</small>
                </span>
                <Plus />
              </button>
            ))}
            {!visibleReagents.length && (
              <p>
                No results.{" "}
                <button
                  onClick={() => {
                    setCategory("All");
                    setQuery("");
                  }}
                >
                  Clear filters
                </button>
              </p>
            )}
          </div>
          <div className="foot">
            <span>
              {visibleReagents.length} chemicals · {category}
            </span>
            <button title="Lab guide" onClick={onOpenGuide}>
              <CircleHelp />
            </button>
          </div>
        </>
      ) : (
        <div className="list">
          <h4>Glassware</h4>
          {VESSEL_TYPES.map((type, index) => (
            <button key={type} onClick={() => onAddEquipment(type)}>
              {index === 1 ? (
                <FlaskConical />
              ) : index > 1 ? (
                <TestTube />
              ) : (
                <Beaker />
              )}
              <span>
                {type}
                <small>{vessel(type, 0, 0, 0).cap} mL</small>
              </span>
              <Plus />
            </button>
          ))}
          <h4>Instruments</h4>
          {INSTRUMENTS.map(([label, Icon]) => (
            <button
              key={label}
              onClick={() =>
                onSelectTool(
                  label === "Hot plate"
                    ? "Heat"
                    : label === "Dropper"
                      ? "Pour"
                      : "Measure",
                )
              }
            >
              <Icon />
              {label}
              <ChevronRight />
            </button>
          ))}
        </div>
      )}
    </aside>
  );
}
