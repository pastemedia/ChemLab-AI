import React, { useMemo, useState } from "react";
import {
  Activity,
  Beaker,
  Blend,
  Box,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  CupSoda,
  Cylinder,
  Droplets,
  Flame,
  FlaskConical,
  FlaskRound,
  Funnel,
  Gauge,
  Microscope,
  Milk,
  PanelLeftClose,
  Pipette,
  Plus,
  RefreshCw,
  Scale,
  Search,
  ShieldAlert,
  Snowflake,
  Sparkles,
  TestTube,
  Thermometer,
  Trash2,
  Waves,
  Wind,
  X,
} from "lucide-react";
import { library } from "../chemistry.ts";
import type { CustomReagent } from "../customReagents.ts";
import {
  EQUIPMENT_CATEGORIES,
  EQUIPMENT_ITEMS,
  VESSEL_CATALOG,
  VESSEL_TYPES,
  type EquipmentCategory,
  type EquipmentItem,
} from "../equipment.ts";

export { VESSEL_TYPES };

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

function VesselIcon({ type }: { type: string }) {
  if (
    type === "Flask" ||
    type === "Volumetric flask" ||
    type === "Büchner flask"
  ) {
    return <FlaskConical />;
  }
  if (
    type === "Round-bottom flask" ||
    type === "Florence flask" ||
    type === "Schlenk flask" ||
    type === "Condenser setup"
  ) {
    return <FlaskRound />;
  }
  if (
    type === "Test tube" ||
    type === "Burette" ||
    type === "Sample vial" ||
    type === "Chromatography column"
  ) {
    return <TestTube />;
  }
  if (type === "Separatory funnel") return <Funnel />;
  if (type === "Cylinder") return <Cylinder />;
  if (type === "Reagent bottle") return <Milk />;
  if (type === "Evaporating dish" || type === "Crucible") return <CupSoda />;
  return <Beaker />;
}

function EquipmentItemIcon({ item }: { item: EquipmentItem }) {
  if (item.category === "Research Instruments") return <Activity />;
  if (item.category === "Analytical Instruments") return <Microscope />;
  if (item.id === "waste") return <Trash2 />;
  if (item.id === "fume-hood") return <Wind />;
  if (
    item.id === "explosion-fridge" ||
    item.id === "chiller" ||
    item.id === "lyophilizer"
  ) {
    return <Snowflake />;
  }
  if (item.category === "Safety & Storage") return <ShieldAlert />;
  if (
    item.id === "hotplate-stirrer" ||
    item.id === "heating-mantle" ||
    item.id === "oven-furnace" ||
    item.id === "bunsen" ||
    item.id === "microwave" ||
    item.id === "autoclave"
  ) {
    return <Flame />;
  }
  if (item.id === "sonicator") return <Waves />;
  if (
    item.id === "vortex-shaker" ||
    item.id === "centrifuge" ||
    item.id === "rotavap"
  ) {
    return <RefreshCw />;
  }
  if (item.id === "balance") return <Scale />;
  if (item.id === "ph-conductivity") return <Activity />;
  if (item.id === "micropipette") return <Pipette />;
  if (item.id === "burette-pipette") return <Gauge />;
  if (item.id === "thermometer") return <Thermometer />;
  if (item.id === "milli-q" || item.id === "sps") return <Droplets />;
  if (item.id === "filter-funnel" || item.id === "vacuum-pump")
    return <Funnel />;
  if (item.id === "glovebox" || item.id === "desiccator" || item.id === "tlc") {
    return <Box />;
  }
  if (item.id === "mortar") return <Sparkles />;
  return <Blend />;
}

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

const matchRank = (
  primary: string,
  secondary: string,
  haystack: string,
  query: string,
): number => {
  if (!query) return 0;
  const p = normalizeText(primary);
  const s = normalizeText(secondary);
  if (p === query || s === query) return 0;
  if (p.startsWith(query) || s.startsWith(query)) return 1;
  if (
    s
      .split(/[\s\-(),/]+/)
      .some((word) => word.length > 0 && word.startsWith(query))
  ) {
    return 2;
  }
  return haystack.includes(query) ? 3 : -1;
};

export function LibrarySidebar({
  isSmallScreen,
  customReagents = [],
  onClose,
  onDispense,
  onDispenseCustom,
  onPubChem,
  onOpenCustomReagent,
  onAddEquipment,
  onSelectTool,
  onOpenGuide,
}: {
  isSmallScreen: boolean;
  customReagents?: CustomReagent[];
  onClose: () => void;
  onDispense: (reagentIndex: number) => void;
  onDispenseCustom?: (reagent: CustomReagent) => void;
  onPubChem: (term: string) => void;
  onOpenCustomReagent?: () => void;
  onAddEquipment: (type: string) => void;
  onSelectTool: (toolName: string) => void;
  onOpenGuide: () => void;
}) {
  const [activeTab, setActiveTab] = useState(0);
  const [query, setQuery] = useState("");
  const [equipmentQuery, setEquipmentQuery] = useState("");
  const [equipmentCategory, setEquipmentCategory] =
    useState<EquipmentCategory>("All");
  const [category, setCategory] = useState("All");

  const normalizedQuery = normalizeText(query.trim());
  const visibleCustom = customReagents.filter((r) =>
    normalizeText(
      r.name + " " + r.formula + " " + (r.properties?.["PubChem CID"] ?? ""),
    ).includes(normalizedQuery),
  );
  const visibleReagents = useMemo(() => {
    const scored = searchableReagents
      .filter(({ entry }) => category === "All" || entry[2] === category)
      .map((item) => ({
        item,
        rank: matchRank(
          item.entry[0],
          item.entry[1],
          item.searchText,
          normalizedQuery,
        ),
      }))
      .filter(({ rank }) => rank >= 0);
    if (normalizedQuery) {
      scored.sort((a, b) => a.rank - b.rank || a.item.index - b.item.index);
    }
    return scored.map(({ item }) => item);
  }, [category, normalizedQuery]);

  const normalizedEquipQuery = normalizeText(equipmentQuery.trim());
  const visibleVessels = useMemo(() => {
    const scored = VESSEL_CATALOG.filter(
      (spec) =>
        equipmentCategory === "All" ||
        spec.categories.includes(equipmentCategory),
    )
      .map((spec, idx) => ({
        spec,
        idx,
        rank: matchRank(
          spec.type,
          spec.detail,
          normalizeText(
            spec.type + " " + spec.detail + " " + spec.categories.join(" "),
          ),
          normalizedEquipQuery,
        ),
      }))
      .filter(({ rank }) => rank >= 0);
    if (normalizedEquipQuery) {
      scored.sort((a, b) => a.rank - b.rank || a.idx - b.idx);
    }
    return scored.map(({ spec }) => spec);
  }, [equipmentCategory, normalizedEquipQuery]);

  const visibleItemsByCategory = useMemo(() => {
    const groups = new Map<
      string,
      { item: EquipmentItem; rank: number; idx: number }[]
    >();
    EQUIPMENT_ITEMS.forEach((item, idx) => {
      const matchesCat =
        equipmentCategory === "All" || item.category === equipmentCategory;
      if (!matchesCat) return;
      const rank = matchRank(
        item.name,
        item.detail,
        normalizeText(
          item.name +
            " " +
            item.detail +
            " " +
            item.category +
            " " +
            item.keywords,
        ),
        normalizedEquipQuery,
      );
      if (rank < 0) return;
      const list = groups.get(item.category) ?? [];
      list.push({ item, rank, idx });
      groups.set(item.category, list);
    });
    return [...groups.entries()].map(([cat, list]) => {
      if (normalizedEquipQuery) {
        list.sort((a, b) => a.rank - b.rank || a.idx - b.idx);
      }
      return [cat, list.map((entry) => entry.item)] as const;
    });
  }, [equipmentCategory, normalizedEquipQuery]);

  const totalEquipmentShown =
    visibleVessels.length +
    visibleItemsByCategory.reduce((sum, [, list]) => sum + list.length, 0);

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
          <button
            type="button"
            onClick={() => onPubChem(query.trim())}
            title="Search by compound name or CID. Unsaved queries are sent to PubChem."
          >
            <Search size={15} /> Search PubChem online
          </button>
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
            {visibleCustom.length > 0 && (
              <>
                <h4>Custom reagents</h4>
                {visibleCustom.map((reagent) => (
                  <button
                    key={reagent.id}
                    type="button"
                    onClick={() => onDispenseCustom?.(reagent)}
                  >
                    <Bottle color={reagent.color} />
                    <span>
                      <b>{reagent.formula}</b>
                      <small>{reagent.name}</small>
                    </span>
                    <Plus />
                  </button>
                ))}
              </>
            )}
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
            {!visibleReagents.length && !visibleCustom.length && (
              <p>
                No local matches. Try PubChem by name or CID.{" "}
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
              {visibleReagents.length + visibleCustom.length} chemicals ·{" "}
              {category}
            </span>
            <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
              {onOpenCustomReagent && (
                <button
                  type="button"
                  className="mini-custom-btn"
                  title="Custom Reagent & Recipe Builder"
                  onClick={onOpenCustomReagent}
                >
                  + Custom
                </button>
              )}
              <button title="Lab guide" onClick={onOpenGuide}>
                <CircleHelp />
              </button>
            </div>
          </div>
        </>
      ) : (
        <>
          <label className="search">
            <Search />
            <input
              placeholder="Search equipment..."
              value={equipmentQuery}
              onChange={(event) => setEquipmentQuery(event.target.value)}
            />
            {equipmentQuery && (
              <button onClick={() => setEquipmentQuery("")}>
                <X />
              </button>
            )}
          </label>
          <div className="equip-filter">
            <select
              aria-label="Equipment categories"
              value={equipmentCategory}
              onChange={(event) =>
                setEquipmentCategory(event.target.value as EquipmentCategory)
              }
            >
              {EQUIPMENT_CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>
          <div className="list">
            {visibleVessels.length > 0 && <h4>Glassware &amp; vessels</h4>}
            {visibleVessels.map((spec) => (
              <button key={spec.type} onClick={() => onAddEquipment(spec.type)}>
                <VesselIcon type={spec.type} />
                <span>
                  <b>{spec.type}</b>
                  <small>{spec.detail}</small>
                </span>
                <Plus />
              </button>
            ))}
            {visibleItemsByCategory.map(([groupName, items]) => (
              <React.Fragment key={groupName}>
                <h4>{groupName}</h4>
                {items.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => onSelectTool(item.action)}
                  >
                    <EquipmentItemIcon item={item} />
                    <span>
                      <b>{item.name}</b>
                      <small>{item.detail}</small>
                    </span>
                    <ChevronRight />
                  </button>
                ))}
              </React.Fragment>
            ))}
            {!totalEquipmentShown && (
              <p>
                No results.{" "}
                <button
                  onClick={() => {
                    setEquipmentQuery("");
                    setEquipmentCategory("All");
                  }}
                >
                  Clear filters
                </button>
              </p>
            )}
          </div>
          <div className="foot">
            <span>
              {totalEquipmentShown} items · {visibleVessels.length} vessels
            </span>
            <button title="Lab guide" onClick={onOpenGuide}>
              <CircleHelp />
            </button>
          </div>
        </>
      )}
    </aside>
  );
}
