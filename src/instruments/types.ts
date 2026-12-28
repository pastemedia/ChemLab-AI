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
};
