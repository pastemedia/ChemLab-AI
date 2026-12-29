export type Dial = [
  label: string,
  min: number,
  max: number,
  step: number,
  initial: number,
];
export const research: Record<
  string,
  {
    name: string;
    detail: string;
    keywords: string;
    sample: string;
    dials: [Dial, Dial];
  }
> = {
  raman: {
    name: "Confocal Raman Microscope",
    detail: "Vibrational bands · laser excitation",
    keywords: "spectroscopy laser optical",
    sample:
      "Use a sample containing sulfate, nitrate, carbonate, ethanol or acetone.",
    dials: [
      ["Excitation (nm)", 450, 850, 1, 532],
      ["Band width σ (cm⁻¹)", 3, 30, 1, 8],
    ],
  },
  epr: {
    name: "EPR Spectrometer",
    detail: "Electron paramagnetic resonance",
    keywords: "esr spin magnet microwave",
    sample: "Select a sample with copper(II) or iron(III) ions.",
    dials: [
      ["Microwave frequency (GHz)", 8, 12, 0.1, 9.5],
      ["Line width σ (mT)", 1, 12, 0.5, 4],
    ],
  },
  eds: {
    name: "SEM–EDS Microanalyzer",
    detail: "Electron microscopy · X-ray spectrum",
    keywords: "sem edx elemental microscopy scanning electron microscope",
    sample:
      "Select solid material or a precipitate. Only the solid phase is analyzed.",
    dials: [
      ["Beam energy (keV)", 3, 25, 1, 15],
      ["Detector FWHM (eV)", 100, 250, 5, 130],
    ],
  },
  xps: {
    name: "XPS Surface Analyzer",
    detail: "X-ray photoelectron spectroscopy",
    keywords: "surface binding energy photoelectron",
    sample:
      "Select a solid phase. Its bulk composition stands in for the surface.",
    dials: [
      ["Charging shift (eV)", -5, 5, 0.1, 0],
      ["Peak FWHM (eV)", 1, 6, 0.25, 2],
    ],
  },
  chrono: {
    name: "Potentiostat",
    detail: "Chronoamperometry · diffusion current",
    keywords: "electrochemistry current electrode cottrell",
    sample: "Choose a solution of silver(I), copper(II) or iron(III).",
    dials: [
      ["Electrode area (cm²)", 0.01, 1, 0.01, 0.1],
      ["Acquisition (s)", 1, 60, 1, 10],
    ],
  },
  eis: {
    name: "Electrochemical Impedance Analyzer",
    detail: "EIS · frequency response",
    keywords: "eis impedance resistance conductivity bode",
    sample: "Choose an aqueous electrolyte.",
    dials: [
      ["Cell constant (cm⁻¹)", 0.1, 5, 0.1, 1],
      ["Double layer (µF)", 1, 100, 1, 20],
    ],
  },
  ce: {
    name: "Capillary Electrophoresis System",
    detail: "Ion mobility · separation time",
    keywords: "ce analytical separation migration",
    sample: "Select an aqueous sample with mobile ions.",
    dials: [
      ["Voltage (kV)", 5, 30, 1, 20],
      ["Capillary length (cm)", 20, 80, 1, 50],
    ],
  },
  dls: {
    name: "Dynamic Light Scattering Analyzer",
    detail: "DLS · particle diffusion",
    keywords: "dls nanoparticles size colloid laser",
    sample:
      "Use an aqueous suspension with a solid phase. Set an assumed particle size.",
    dials: [
      ["Diameter (nm)", 10, 1000, 5, 100],
      ["Detector angle (°)", 30, 170, 1, 90],
    ],
  },
};
export function researchSpec(id: string) {
  return Object.hasOwn(research, id) ? research[id] : undefined;
}
