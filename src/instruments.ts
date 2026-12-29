import { analyzeResearch } from "./instruments/research.ts";
import { researchSpec } from "./researchEquipment.ts";
import type { Vessel } from "./chemistry.ts";
import {
  analyzeGc,
  analyzeHplc,
  analyzeTlc,
} from "./instruments/chromatography.ts";
import { createInstrumentContext } from "./instruments/helpers.ts";
import {
  analyzeBalance,
  analyzeLyophilizer,
  analyzeMeltingPolarimeter,
  analyzePhConductivity,
  analyzeRotavap,
  analyzeSps,
  analyzeTgaDsc,
} from "./instruments/physical.ts";
import {
  analyzeGeneralEquipment,
  analyzeSafetyEquipment,
} from "./instruments/safety.ts";
import {
  analyzeAasIcpMs,
  analyzeFtir,
  analyzeMs,
  analyzeNmr,
  analyzeUvVis,
  analyzeXrd,
} from "./instruments/spectroscopy.ts";
import type {
  InstrumentMetric,
  InstrumentOptions,
  InstrumentPlot,
  InstrumentPlotPoint,
  InstrumentReport,
  InstrumentRow,
} from "./instruments/types.ts";

export type {
  InstrumentMetric,
  InstrumentOptions,
  InstrumentPlot,
  InstrumentPlotPoint,
  InstrumentReport,
  InstrumentRow,
};

const GENERAL_EQUIPMENT = new Set([
  "schlenk-line",
  "glovebox",
  "autoclave",
  "desiccator",
  "retort-stand",
]);

export function analyzeWithInstrument(
  instrumentId: string,
  vessel: Vessel,
  allVessels: Vessel[],
  options: InstrumentOptions = {},
): InstrumentReport {
  const ctx = createInstrumentContext(
    instrumentId,
    vessel,
    allVessels,
    options,
  );

  const spec = researchSpec(instrumentId);
  if (spec) return analyzeResearch(ctx, spec);
  switch (instrumentId) {
    case "ms":
      return analyzeMs(ctx);
    case "nmr":
      return analyzeNmr(ctx);
    case "hplc":
      return analyzeHplc(ctx);
    case "gc":
      return analyzeGc(ctx);
    case "ftir":
      return analyzeFtir(ctx);
    case "uvvis":
      return analyzeUvVis(ctx);
    case "xrd":
      return analyzeXrd(ctx);
    case "tga-dsc":
      return analyzeTgaDsc(ctx);
    case "aas-icpms":
      return analyzeAasIcpMs(ctx);
    case "melting-polarimeter":
      return analyzeMeltingPolarimeter(ctx);
    case "balance":
      return analyzeBalance(ctx);
    case "ph-conductivity":
      return analyzePhConductivity(ctx);
    case "rotavap":
      return analyzeRotavap(ctx);
    case "lyophilizer":
      return analyzeLyophilizer(ctx);
    case "sps":
      return analyzeSps(ctx);
    case "tlc":
      return analyzeTlc(ctx);
    default:
      return GENERAL_EQUIPMENT.has(instrumentId)
        ? analyzeGeneralEquipment(instrumentId, ctx)
        : analyzeSafetyEquipment(instrumentId, ctx);
  }
}
