import { research } from "./researchEquipment.ts";
export const EQUIPMENT_CATEGORIES = [
  "All",
  "Analytical Instruments",
  "Research Instruments",
  "Synthesis & Reaction",
  "Heating, Cooling & Mixing",
  "Measuring & Weighing",
  "Purification & Vacuum",
  "Glassware & Apparatus",
  "Safety & Storage",
] as const;

export type EquipmentCategory = (typeof EQUIPMENT_CATEGORIES)[number];

export type VesselSpec = {
  type: string;
  cap: number;
  footprint: number;
  labelOffset: number;
  detail: string;
  categories: readonly Exclude<EquipmentCategory, "All">[];
};

export const VESSEL_CATALOG: readonly VesselSpec[] = [
  {
    type: "Beaker",
    cap: 250,
    footprint: 1.09,
    labelOffset: 43,
    detail: "250 mL · Standard",
    categories: ["Glassware & Apparatus"],
  },
  {
    type: "Large beaker",
    cap: 500,
    footprint: 1.22,
    labelOffset: 46,
    detail: "500 mL · Wide",
    categories: ["Glassware & Apparatus"],
  },
  {
    type: "Flask",
    cap: 250,
    footprint: 1.09,
    labelOffset: 43,
    detail: "250 mL · Erlenmeyer",
    categories: ["Glassware & Apparatus"],
  },
  {
    type: "Round-bottom flask",
    cap: 250,
    footprint: 1.09,
    labelOffset: 43,
    detail: "250 mL · Spherical",
    categories: ["Glassware & Apparatus"],
  },
  {
    type: "Volumetric flask",
    cap: 250,
    footprint: 1.04,
    labelOffset: 41,
    detail: "250 mL · Calibrated",
    categories: ["Glassware & Apparatus", "Measuring & Weighing"],
  },
  {
    type: "Florence flask",
    cap: 500,
    footprint: 1.22,
    labelOffset: 46,
    detail: "500 mL · Boiling",
    categories: ["Glassware & Apparatus"],
  },
  {
    type: "Test tube",
    cap: 30,
    footprint: 0.48,
    labelOffset: 21,
    detail: "30 mL · Narrow",
    categories: ["Glassware & Apparatus"],
  },
  {
    type: "Cylinder",
    cap: 100,
    footprint: 0.48,
    labelOffset: 21,
    detail: "100 mL · Graduated",
    categories: ["Glassware & Apparatus", "Measuring & Weighing"],
  },
  {
    type: "Burette",
    cap: 50,
    footprint: 0.46,
    labelOffset: 20,
    detail: "50 mL · Titration",
    categories: ["Glassware & Apparatus", "Measuring & Weighing"],
  },
  {
    type: "Reagent bottle",
    cap: 500,
    footprint: 1.09,
    labelOffset: 43,
    detail: "500 mL · Storage",
    categories: ["Glassware & Apparatus", "Safety & Storage"],
  },
  {
    type: "Evaporating dish",
    cap: 100,
    footprint: 1.18,
    labelOffset: 36,
    detail: "100 mL · Shallow",
    categories: ["Glassware & Apparatus"],
  },
  {
    type: "Crucible",
    cap: 50,
    footprint: 0.78,
    labelOffset: 28,
    detail: "50 mL · High-heat",
    categories: ["Glassware & Apparatus"],
  },
  {
    type: "Büchner flask",
    cap: 250,
    footprint: 1.12,
    labelOffset: 43,
    detail: "250 mL · Vacuum filtering",
    categories: ["Glassware & Apparatus", "Purification & Vacuum"],
  },
  {
    type: "Schlenk flask",
    cap: 100,
    footprint: 0.92,
    labelOffset: 38,
    detail: "100 mL · Inert gas valve",
    categories: ["Glassware & Apparatus", "Synthesis & Reaction"],
  },
  {
    type: "Sample vial",
    cap: 20,
    footprint: 0.44,
    labelOffset: 20,
    detail: "20 mL · Small-scale",
    categories: ["Glassware & Apparatus"],
  },
  {
    type: "Separatory funnel",
    cap: 250,
    footprint: 0.96,
    labelOffset: 40,
    detail: "250 mL · Liquid extraction",
    categories: ["Glassware & Apparatus", "Purification & Vacuum"],
  },
  {
    type: "Chromatography column",
    cap: 100,
    footprint: 0.5,
    labelOffset: 22,
    detail: "100 mL · Manual separation",
    categories: ["Glassware & Apparatus", "Purification & Vacuum"],
  },
  {
    type: "Condenser setup",
    cap: 250,
    footprint: 1.1,
    labelOffset: 43,
    detail: "250 mL · Reflux / Liebig",
    categories: ["Glassware & Apparatus", "Synthesis & Reaction"],
  },
];

export type EquipmentItem = {
  id: string;
  name: string;
  category: Exclude<EquipmentCategory, "All">;
  detail: string;
  keywords: string;
  action: string;
};

export const EQUIPMENT_ITEMS: readonly EquipmentItem[] = [
  // 1. Analytical Instruments
  {
    id: "nmr",
    name: "NMR Spectrometer",
    category: "Analytical Instruments",
    detail: "Nuclear Magnetic Resonance · structure",
    keywords: "nmr proton carbon 1h 13c spectroscopy",
    action: "Instrument:nmr",
  },
  {
    id: "ms",
    name: "Mass Spectrometer (MS)",
    category: "Analytical Instruments",
    detail: "m/z peaks · GC-MS / LC-MS",
    keywords: "mass spec ms gc-ms lc-ms molecular weight",
    action: "Instrument:ms",
  },
  {
    id: "hplc",
    name: "HPLC",
    category: "Analytical Instruments",
    detail: "High-Performance Liquid Chromatography",
    keywords: "hplc liquid chromatography separation",
    action: "Instrument:hplc",
  },
  {
    id: "gc",
    name: "Gas Chromatograph (GC)",
    category: "Analytical Instruments",
    detail: "Volatile compound separation",
    keywords: "gc gas chromatography volatile",
    action: "Instrument:gc",
  },
  {
    id: "ftir",
    name: "FTIR Spectrometer",
    category: "Analytical Instruments",
    detail: "Infrared bond & functional groups",
    keywords: "ftir ir infrared wavenumber functional groups",
    action: "Instrument:ftir",
  },
  {
    id: "uvvis",
    name: "UV-Vis Spectrophotometer",
    category: "Analytical Instruments",
    detail: "Absorbance & Beer-Lambert spectrum",
    keywords: "uv vis spectrophotometer absorbance wavelength",
    action: "Instrument:uvvis",
  },
  {
    id: "xrd",
    name: "X-Ray Diffractometer (XRD)",
    category: "Analytical Instruments",
    detail: "Single-crystal & powder diffraction",
    keywords: "xrd xray crystal powder diffraction lattice",
    action: "Instrument:xrd",
  },
  {
    id: "tga-dsc",
    name: "TGA / DSC",
    category: "Analytical Instruments",
    detail: "Thermal stability & heat flow",
    keywords: "tga dsc thermogravimetric calorimetry enthalpy",
    action: "Instrument:tga-dsc",
  },
  {
    id: "aas-icpms",
    name: "AAS / ICP-MS",
    category: "Analytical Instruments",
    detail: "Trace elemental & metal ppm/ppb",
    keywords: "aas icp ms atomic absorption trace metals ppm ppb",
    action: "Instrument:aas-icpms",
  },
  {
    id: "melting-polarimeter",
    name: "Melting Point & Polarimeter",
    category: "Analytical Instruments",
    detail: "Purity, melting point & chirality",
    keywords: "melting point polarimeter optical activity chiral",
    action: "Instrument:melting-polarimeter",
  },
  {
    id: "kinetics",
    name: "Kinetics & Rate Simulator",
    category: "Analytical Instruments",
    detail: "Arrhenius k(T), half-life & [C](t) clock",
    keywords:
      "kinetics rate law arrhenius half life catalyst microwave time concentration",
    action: "Kinetics",
  },

  ...Object.entries(research).map(([id, { name, detail, keywords }]) => ({
    id,
    name,
    detail,
    keywords,
    category: "Research Instruments" as const,
    action: "Instrument:" + id,
  })),
  // 2. Synthesis & Reaction Equipment
  {
    id: "rotavap",
    name: "Rotary Evaporator (Rotavap)",
    category: "Synthesis & Reaction",
    detail: "Concentrate by solvent evaporation",
    keywords: "rotavap rotary evaporator vacuum solvent",
    action: "Instrument:rotavap",
  },
  {
    id: "schlenk-line",
    name: "Schlenk Line",
    category: "Synthesis & Reaction",
    detail: "Vacuum / N₂ / Ar gas manifold",
    keywords: "schlenk vacuum gas manifold nitrogen argon inert",
    action: "Instrument:schlenk-line",
  },
  {
    id: "glovebox",
    name: "Glovebox",
    category: "Synthesis & Reaction",
    detail: "Sealed inert-atmosphere chamber",
    keywords: "glovebox inert argon nitrogen air-sensitive",
    action: "Instrument:glovebox",
  },
  {
    id: "autoclave",
    name: "Autoclave & Pressure Reactor",
    category: "Synthesis & Reaction",
    detail: "High-temp hydrothermal reactor",
    keywords: "autoclave pressure hydrothermal reactor",
    action: "Instrument:autoclave",
  },
  {
    id: "microwave",
    name: "Microwave Synthesizer",
    category: "Synthesis & Reaction",
    detail: "Rapid dielectric heating & mix",
    keywords: "microwave synthesizer fast heating",
    action: "Microwave",
  },
  {
    id: "flash-chrom",
    name: "Flash Chromatography System",
    category: "Synthesis & Reaction",
    detail: "Automated mixture purification",
    keywords: "flash chromatography automated purification",
    action: "Instrument:hplc",
  },

  // 3. Heating, Cooling & Mixing Equipment
  {
    id: "hotplate-stirrer",
    name: "Magnetic Stirrer with Hotplate",
    category: "Heating, Cooling & Mixing",
    detail: "Heat 60 °C & stir simultaneously",
    keywords: "magnetic stirrer hot plate hotplate heat stir",
    action: "HotplateStir",
  },
  {
    id: "heating-mantle",
    name: "Heating Mantle / Oil & Sand Bath",
    category: "Heating, Cooling & Mixing",
    detail: "Uniform heating · 80 °C preset",
    keywords: "heating mantle oil bath sand bath uniform heat",
    action: "Mantle",
  },
  {
    id: "oven-furnace",
    name: "Lab Oven & Muffle Furnace",
    category: "Heating, Cooling & Mixing",
    detail: "Drying & calcination · 95 °C max",
    keywords: "oven muffle furnace drying calcination sintering",
    action: "Furnace",
  },
  {
    id: "sonicator",
    name: "Ultrasonic Bath (Sonicator)",
    category: "Heating, Cooling & Mixing",
    detail: "Agitate solids & degas solvent",
    keywords: "sonicator ultrasonic bath degas dissolve",
    action: "Sonicate",
  },
  {
    id: "centrifuge",
    name: "Centrifuge",
    category: "Heating, Cooling & Mixing",
    detail: "Spin down precipitate & decant",
    keywords: "centrifuge spin separate precipitate",
    action: "Filter",
  },
  {
    id: "vortex-shaker",
    name: "Vortex Mixer & Orbital Shaker",
    category: "Heating, Cooling & Mixing",
    detail: "Rapid vial & flask agitation",
    keywords: "vortex mixer orbital shaker agitate",
    action: "Vortex",
  },
  {
    id: "chiller",
    name: "Recirculating Chiller / Cryostat",
    category: "Heating, Cooling & Mixing",
    detail: "Sub-zero & condenser cooling",
    keywords: "chiller cryostat ice bath cooling cold",
    action: "IceBath",
  },
  {
    id: "lyophilizer",
    name: "Lyophilizer (Freeze Dryer)",
    category: "Heating, Cooling & Mixing",
    detail: "Remove solvent by sublimation",
    keywords: "lyophilizer freeze dryer sublimation dry",
    action: "Instrument:lyophilizer",
  },

  // 4. Measuring & Weighing Equipment
  {
    id: "balance",
    name: "Analytical Balance & Microbalance",
    category: "Measuring & Weighing",
    detail: "Precision mass to 0.1 mg / µg",
    keywords: "analytical balance microbalance scale weight mass",
    action: "Instrument:balance",
  },
  {
    id: "ph-conductivity",
    name: "pH Meter & Conductivity Meter",
    category: "Measuring & Weighing",
    detail: "pH, ionic strength & mS/cm",
    keywords: "ph meter conductivity ionic strength acidity",
    action: "Instrument:ph-conductivity",
  },
  {
    id: "micropipette",
    name: "Micropipette (0.1 µL – 10 mL)",
    category: "Measuring & Weighing",
    detail: "Precision drop transfer · 0.05 mL",
    keywords: "micropipette dropper pipette small volume",
    action: "Dropper",
  },
  {
    id: "burette-pipette",
    name: "Burette & Volumetric Pipette",
    category: "Measuring & Weighing",
    detail: "Titration delivery · 1 mL step",
    keywords: "burette volumetric pipette titration",
    action: "Titrate",
  },
  {
    id: "thermometer",
    name: "Thermometer",
    category: "Measuring & Weighing",
    detail: "Inspect & log temperature",
    keywords: "thermometer temperature celsius",
    action: "Measure",
  },
  {
    id: "bunsen",
    name: "Bunsen Burner",
    category: "Measuring & Weighing",
    detail: "High direct heat · 90 °C preset",
    keywords: "bunsen burner flame heat",
    action: "Bunsen",
  },

  // 5. Purification & Vacuum Systems
  {
    id: "milli-q",
    name: "Water Purification (Milli-Q)",
    category: "Purification & Vacuum",
    detail: "Dispense 25 mL ultrapure H₂O",
    keywords: "milli-q deionized ultrapure water wash bottle rinse",
    action: "Rinse",
  },
  {
    id: "vacuum-pump",
    name: "Vacuum Pump",
    category: "Purification & Vacuum",
    detail: "Suction filtration · Diaphragm / Vane",
    keywords:
      "vacuum pump diaphragm rotary vane oil-free suction filter funnel",
    action: "Filter",
  },
  {
    id: "sps",
    name: "Solvent Purification System (SPS)",
    category: "Purification & Vacuum",
    detail: "Dry degassed organic solvents",
    keywords: "sps solvent purification dry degassed ethanol acetone",
    action: "Instrument:sps",
  },
  {
    id: "desiccator",
    name: "Desiccator",
    category: "Purification & Vacuum",
    detail: "Moisture-free drying enclosure",
    keywords: "desiccator dry moisture silica gel",
    action: "Instrument:desiccator",
  },
  {
    id: "filter-funnel",
    name: "Filter Funnel",
    category: "Purification & Vacuum",
    detail: "Separate filtrate from solids",
    keywords: "filter funnel buchner filtration filtrate",
    action: "Filter",
  },

  // 6. Standard Glassware & Apparatus (non-vessel tools)
  {
    id: "tlc",
    name: "TLC Chamber",
    category: "Glassware & Apparatus",
    detail: "Thin-Layer Chromatography monitor",
    keywords: "tlc thin layer chromatography plate rf",
    action: "Instrument:tlc",
  },
  {
    id: "mortar",
    name: "Mortar and Pestle",
    category: "Glassware & Apparatus",
    detail: "Grind solids into fine powder",
    keywords: "mortar pestle grind crush powder solid",
    action: "Grind",
  },
  {
    id: "retort-stand",
    name: "Retort Stand, Clamps & Bossheads",
    category: "Glassware & Apparatus",
    detail: "Support glassware & reflux setups",
    keywords: "retort stand clamp bosshead support setup",
    action: "Instrument:retort-stand",
  },

  // 7. Safety & Storage Equipment
  {
    id: "fume-hood",
    name: "Chemical Fume Hood",
    category: "Safety & Storage",
    detail: "Volatile fume & gas extraction check",
    keywords: "fume hood ventilation exhaust vapor gas safety",
    action: "Instrument:fume-hood",
  },
  {
    id: "safety-cabinets",
    name: "Safety Storage Cabinets",
    category: "Safety & Storage",
    detail: "Flammables, corrosives & toxics",
    keywords: "cabinet storage flammable corrosive acid toxic fireproof",
    action: "Instrument:safety-cabinets",
  },
  {
    id: "explosion-fridge",
    name: "Explosion-Proof Fridge & Freezer",
    category: "Safety & Storage",
    detail: "Safe cold storage · chill to 4 °C",
    keywords: "explosion proof fridge freezer cold storage volatile",
    action: "Instrument:explosion-fridge",
  },
  {
    id: "emergency",
    name: "Emergency Equipment",
    category: "Safety & Storage",
    detail: "Shower, eyewash, Class B/C/D, spill kit",
    keywords: "emergency shower eyewash fire extinguisher blanket spill kit",
    action: "Instrument:emergency",
  },
  {
    id: "ppe",
    name: "Personal Protective Equipment (PPE)",
    category: "Safety & Storage",
    detail: "Goggles, coat, gloves & respirator",
    keywords:
      "ppe lab coat goggles face shield gloves nitrile neoprene respirator",
    action: "Instrument:ppe",
  },
  {
    id: "waste",
    name: "Hazardous Waste Containers",
    category: "Safety & Storage",
    detail: "Segregated disposal carboys & bins",
    keywords:
      "hazardous waste carboy disposal halogenated heavy metals sharps glass",
    action: "Instrument:waste",
  },
  {
    id: "data-analysis",
    name: "Data Analysis & Calibration",
    category: "Analytical Instruments",
    detail: "CSV / JCAMP-DX, R², LOD/LOQ, 95% CI",
    keywords:
      "data analysis calibration curve csv jcamp dx spectrum peak area r2 lod loq standard addition",
    action: "DataAnalysis",
  },
  {
    id: "custom-reagent",
    name: "Custom Reagent & Recipe Builder",
    category: "Measuring & Weighing",
    detail: "Custom M / mg/mL / wt%, pKa & prep recipe",
    keywords:
      "custom reagent recipe builder molarity concentration pka ksp dilution prep",
    action: "CustomReagent",
  },
  {
    id: "ghs-safety",
    name: "GHS Safety & Reactivity Matrix",
    category: "Safety & Storage",
    detail: "GHS H-statements, PubChem & incompatibilities",
    keywords:
      "ghs sds safety hazard pictogram h-statement pubchem incompatibility reactivity matrix",
    action: "Safety",
  },
  {
    id: "eln-inventory",
    name: "ELN, Inventory & Batch SOP",
    category: "Safety & Storage",
    detail: "Hash-chained audit log, lots & SOP export",
    keywords:
      "eln electronic lab notebook inventory lot audit trail hash sop batch export sync",
    action: "ELN",
  },
];

export const VESSEL_TYPES = VESSEL_CATALOG.map((spec) => spec.type);

export const VESSEL_CAPACITIES: Record<string, number> = Object.fromEntries(
  VESSEL_CATALOG.map((spec) => [spec.type, spec.cap]),
);

const VESSEL_BY_TYPE = new Map(VESSEL_CATALOG.map((spec) => [spec.type, spec]));

export function getVesselSpec(type: string): VesselSpec {
  return VESSEL_BY_TYPE.get(type) ?? VESSEL_CATALOG[0];
}
