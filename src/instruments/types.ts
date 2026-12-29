export type InstrumentMetric = { label: string; value: string };
export type InstrumentRow = { name: string; detail: string; value: string };
export type InstrumentPlotPoint = { x: number; y: number; label?: string };
export type InstrumentPlot = {
  kind: "curve" | "sticks";
  xLabel: string;
  yLabel: string;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  reverseX?: boolean;
  points: InstrumentPlotPoint[];
};
export type InstrumentOptions = {
  settings?: [number, number];
  msMode?: "ESI+" | "ESI-";
  nmrNucleus?: "1H" | "13C";
};

export type InstrumentReport = {
  id: string;
  title: string;
  subtitle: string;
  metrics: InstrumentMetric[];
  rows: InstrumentRow[];
  notes: string[];
  logSummary: string;
  plot?: InstrumentPlot;
  calibrations?: {
    key: string;
    unit: string;
    date: string;
    referenceLow: number;
    referenceHigh: number;
    rawLow: number;
    rawHigh: number;
    gain: number;
    offset: number;
    check: number;
    checkError: number;
    tolerance: number;
    rawExample?: number;
  }[];
};
