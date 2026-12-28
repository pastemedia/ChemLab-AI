import React, { useMemo, useState } from "react";
import { Download, NotebookPen, Upload } from "lucide-react";
import {
  detectAndIntegratePeaks,
  fitCalibrationCurve,
  parseCsvTable,
  parseJcampDx,
  predictUnknownConcentration,
  SAMPLE_DATASETS,
} from "../../dataAnalysis.ts";

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function DataAnalysisModal({
  onRecord,
}: {
  onRecord: (summary: string) => void;
}) {
  const [tab, setTab] = useState<"calibration" | "spectrum">("calibration");
  const [calText, setCalText] = useState<string>(SAMPLE_DATASETS.kmno4_uvvis);
  const [calMode, setCalMode] = useState<"external" | "standard_addition">(
    "external",
  );
  const [unknownInput, setUnknownInput] = useState("0.50");

  const [specText, setSpecText] = useState<string>(
    SAMPLE_DATASETS.sample_jcamp,
  );
  const [invertSpec, setInvertSpec] = useState(true);
  const [thresholdPct, setThresholdPct] = useState(10);

  const calPoints = useMemo(() => parseCsvTable(calText), [calText]);
  const calFit = useMemo(() => {
    try {
      return {
        fit: fitCalibrationCurve(calPoints, { mode: calMode }),
        err: "",
      };
    } catch (error) {
      return { fit: null, err: (error as Error).message };
    }
  }, [calPoints, calMode]);

  const unknownPred = useMemo(() => {
    if (!calFit.fit) return null;
    const ys = unknownInput
      .split(/[,;\s]+/)
      .map(Number)
      .filter((v) => Number.isFinite(v));
    if (!ys.length) return null;
    try {
      return predictUnknownConcentration(calFit.fit, ys);
    } catch {
      return null;
    }
  }, [calFit.fit, unknownInput]);

  const parsedSpec = useMemo(() => {
    if (specText.includes("##XYDATA") || specText.includes("##XYPOINTS")) {
      return parseJcampDx(specText);
    }
    return {
      title: "CSV Trace",
      xUnits: "x",
      yUnits: "y",
      points: parseCsvTable(specText),
    };
  }, [specText]);

  const peaks = useMemo(
    () =>
      detectAndIntegratePeaks(parsedSpec.points, {
        thresholdPct,
        invert: invertSpec,
      }),
    [parsedSpec.points, thresholdPct, invertSpec],
  );

  function handleFileUpload(
    event: React.ChangeEvent<HTMLInputElement>,
    setter: (text: string) => void,
  ) {
    const file = event.target.files?.[0];
    if (!file) return;
    file
      .text()
      .then(setter)
      .catch(() => {});
  }

  return (
    <section className="lab-tool">
      <div className="tool-tabs">
        <button
          type="button"
          className={tab === "calibration" ? "active-tab" : ""}
          onClick={() => setTab("calibration")}
        >
          Calibration &amp; Quantification
        </button>
        <button
          type="button"
          className={tab === "spectrum" ? "active-tab" : ""}
          onClick={() => setTab("spectrum")}
        >
          Spectrum / Chromatogram (CSV / JCAMP-DX)
        </button>
      </div>

      {tab === "calibration" ? (
        <>
          <div className="quick export-row">
            <button
              type="button"
              onClick={() => setCalText(SAMPLE_DATASETS.kmno4_uvvis)}
            >
              Load KMnO₄ UV-Vis
            </button>
            <button
              type="button"
              onClick={() => setCalText(SAMPLE_DATASETS.caffeine_hplc)}
            >
              Load Caffeine HPLC
            </button>
            <label className="upload-btn">
              <Upload size={14} />
              Upload CSV
              <input
                type="file"
                accept=".csv,.txt,.tsv"
                onChange={(e) => handleFileUpload(e, setCalText)}
                hidden
              />
            </label>
            <select
              aria-label="Calibration mode"
              value={calMode}
              onChange={(event) =>
                setCalMode(
                  event.target.value as "external" | "standard_addition",
                )
              }
              style={{ width: "auto" }}
            >
              <option value="external">External standard</option>
              <option value="standard_addition">Standard addition</option>
            </select>
          </div>

          <textarea
            aria-label="Calibration CSV data"
            rows={5}
            value={calText}
            onChange={(event) => setCalText(event.target.value)}
            placeholder="x,y"
          />

          <div className="tool-grid" style={{ marginTop: 10 }}>
            <label>
              Unknown sample response (comma-sep replicates)
              <input
                aria-label="Unknown sample response"
                value={unknownInput}
                onChange={(event) => setUnknownInput(event.target.value)}
                placeholder="e.g. 0.495, 0.502, 0.498"
              />
            </label>
          </div>

          {calFit.err && <p className="grade-fail">{calFit.err}</p>}
          {calFit.fit && (
            <>
              <div className="instrument-metrics">
                <div>
                  <span>Slope (m)</span>
                  <strong>{calFit.fit.slope.toPrecision(4)}</strong>
                </div>
                <div>
                  <span>Intercept (b)</span>
                  <strong>{calFit.fit.intercept.toPrecision(4)}</strong>
                </div>
                <div>
                  <span>R²</span>
                  <strong>{calFit.fit.rSquared.toFixed(6)}</strong>
                </div>
                <div>
                  <span>LOD (3.3σ/m)</span>
                  <strong>{calFit.fit.lod.toPrecision(3)}</strong>
                </div>
                <div>
                  <span>LOQ (10σ/m)</span>
                  <strong>{calFit.fit.loq.toPrecision(3)}</strong>
                </div>
              </div>

              {unknownPred && (
                <div className="recipe-card">
                  <span>
                    <b>Predicted unknown:</b>{" "}
                    {unknownPred.concentration.toPrecision(4)} ±{" "}
                    {unknownPred.ci95.toPrecision(3)} (95% CI:{" "}
                    {unknownPred.lower95.toPrecision(4)}–
                    {unknownPred.upper95.toPrecision(4)}) · %RSD{" "}
                    {unknownPred.yRsdPct.toFixed(2)}%
                    {unknownPred.belowLod
                      ? " · < LOD"
                      : unknownPred.belowLoq
                        ? " · < LOQ"
                        : ""}
                  </span>
                </div>
              )}

              {calFit.fit.standardAdditionConc !== undefined && (
                <p>
                  <b>Standard addition extrapolated c₀:</b>{" "}
                  {calFit.fit.standardAdditionConc.toPrecision(4)} ±{" "}
                  {(calFit.fit.standardAdditionSe ?? 0).toPrecision(3)}
                </p>
              )}

              <CalibrationPlot points={calPoints} fit={calFit.fit} />

              <div className="quick export-row">
                <button
                  type="button"
                  onClick={() =>
                    onRecord(
                      `Calibration (${calMode}): y=${calFit.fit!.slope.toPrecision(4)}x+${calFit.fit!.intercept.toPrecision(3)}, R²=${calFit.fit!.rSquared.toFixed(5)}, LOD=${calFit.fit!.lod.toPrecision(3)}${unknownPred ? `, unknown=${unknownPred.concentration.toPrecision(4)}±${unknownPred.ci95.toPrecision(3)}` : ""}`,
                    )
                  }
                >
                  <NotebookPen size={15} />
                  Record in notebook
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadFile(
                      "calibration-fit.json",
                      JSON.stringify(
                        { fit: calFit.fit, unknown: unknownPred },
                        null,
                        2,
                      ),
                      "application/json",
                    )
                  }
                >
                  <Download size={15} />
                  Export JSON
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const csv = [
                      "x,y,predicted,residual",
                      ...calFit.fit!.residuals.map(
                        (r) =>
                          `${r.x},${r.y},${r.predicted.toFixed(6)},${r.residual.toFixed(6)}`,
                      ),
                    ].join("\n");
                    downloadFile(
                      "calibration-residuals.csv",
                      csv,
                      "text/csv;charset=utf-8",
                    );
                  }}
                >
                  <Download size={15} />
                  Export CSV
                </button>
              </div>
            </>
          )}
        </>
      ) : (
        <>
          <div className="quick export-row">
            <button
              type="button"
              onClick={() => {
                setSpecText(SAMPLE_DATASETS.sample_jcamp);
                setInvertSpec(true);
              }}
            >
              Load sample JCAMP-DX
            </button>
            <label className="upload-btn">
              <Upload size={14} />
              Upload .jdx / .csv
              <input
                type="file"
                accept=".jdx,.dx,.jcamp,.csv,.txt"
                onChange={(e) => handleFileUpload(e, setSpecText)}
                hidden
              />
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={invertSpec}
                onChange={(e) => setInvertSpec(e.target.checked)}
              />
              Invert (%T troughs)
            </label>
            <label className="check">
              Threshold %
              <input
                type="number"
                min="1"
                max="80"
                value={thresholdPct}
                onChange={(e) =>
                  setThresholdPct(Math.max(1, Number(e.target.value) || 8))
                }
                style={{ width: 64 }}
              />
            </label>
          </div>

          <textarea
            aria-label="Spectrum or chromatogram data"
            rows={5}
            value={specText}
            onChange={(event) => setSpecText(event.target.value)}
          />

          {parsedSpec.points.length > 0 && (
            <>
              <SpectrumPlot
                title={parsedSpec.title}
                xLabel={parsedSpec.xUnits}
                yLabel={parsedSpec.yUnits}
                points={parsedSpec.points}
                peaks={peaks}
              />

              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Peak x</th>
                      <th>Height</th>
                      <th>FWHM</th>
                      <th>Area</th>
                      <th>% Area</th>
                    </tr>
                  </thead>
                  <tbody>
                    {peaks.map((peak) => (
                      <tr key={peak.index}>
                        <td>{peak.index}</td>
                        <td>{peak.x.toFixed(2)}</td>
                        <td>{peak.height.toFixed(3)}</td>
                        <td>{peak.fwhm.toFixed(2)}</td>
                        <td>{peak.area.toFixed(2)}</td>
                        <td>{peak.relAreaPct.toFixed(1)}%</td>
                      </tr>
                    ))}
                    {!peaks.length && (
                      <tr>
                        <td colSpan={6}>No peaks above threshold.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="quick export-row">
                <button
                  type="button"
                  onClick={() =>
                    onRecord(
                      `Spectrum (${parsedSpec.title}): ${peaks.length} peak(s) detected${peaks[0] ? `, major at ${peaks[0].x.toFixed(1)} (${peaks[0].relAreaPct.toFixed(1)}%)` : ""}`,
                    )
                  }
                >
                  <NotebookPen size={15} />
                  Record in notebook
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const csv = [
                      "peak,x,height,fwhm,area,rel_area_pct",
                      ...peaks.map(
                        (p) =>
                          `${p.index},${p.x},${p.height.toFixed(4)},${p.fwhm.toFixed(4)},${p.area.toFixed(4)},${p.relAreaPct.toFixed(2)}`,
                      ),
                    ].join("\n");
                    downloadFile(
                      "integrated-peaks.csv",
                      csv,
                      "text/csv;charset=utf-8",
                    );
                  }}
                >
                  <Download size={15} />
                  Export CSV
                </button>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}

function CalibrationPlot({
  points,
  fit,
}: {
  points: { x: number; y: number }[];
  fit: { slope: number; intercept: number };
}) {
  const w = 560;
  const h = 190;
  const padL = 48;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(0, ...ys);
  const maxY = Math.max(1e-6, ...ys) * 1.1;
  const mx = (x: number) =>
    padL + ((x - minX) / Math.max(1e-9, maxX - minX)) * (w - padL - padR);
  const my = (y: number) =>
    padT +
    (h - padT - padB) -
    ((y - minY) / Math.max(1e-9, maxY - minY)) * (h - padT - padB);

  return (
    <div className="instrument-plot">
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Calibration curve">
        <line x1={padL} y1={padT} x2={padL} y2={h - padB} stroke="#b9b5dc" />
        <line
          x1={padL}
          y1={h - padB}
          x2={w - padR}
          y2={h - padB}
          stroke="#b9b5dc"
        />
        <line
          x1={mx(minX)}
          y1={my(fit.slope * minX + fit.intercept)}
          x2={mx(maxX)}
          y2={my(fit.slope * maxX + fit.intercept)}
          stroke="#7048ec"
          strokeWidth="2"
        />
        {points.map((p, i) => (
          <circle key={i} cx={mx(p.x)} cy={my(p.y)} r="4" fill="#10b981" />
        ))}
        <text
          x={w / 2}
          y={h - 6}
          textAnchor="middle"
          fontSize="10"
          fill="#454563"
        >
          Concentration (x)
        </text>
      </svg>
    </div>
  );
}

function SpectrumPlot({
  title,
  xLabel,
  yLabel,
  points,
  peaks,
}: {
  title: string;
  xLabel: string;
  yLabel: string;
  points: { x: number; y: number }[];
  peaks: { x: number; index: number }[];
}) {
  const w = 560;
  const h = 190;
  const padL = 48;
  const padR = 16;
  const padT = 18;
  const padB = 30;
  const sorted = [...points].sort((a, b) => a.x - b.x);
  const minX = sorted[0].x;
  const maxX = sorted[sorted.length - 1].x;
  const minY = Math.min(...sorted.map((p) => p.y));
  const maxY = Math.max(...sorted.map((p) => p.y));
  const spanY = Math.max(1e-6, maxY - minY);
  const mx = (x: number) =>
    padL + ((x - minX) / Math.max(1e-9, maxX - minX)) * (w - padL - padR);
  const my = (y: number) =>
    padT + (h - padT - padB) - ((y - minY) / spanY) * (h - padT - padB);
  const line = sorted
    .map((p) => `${mx(p.x).toFixed(1)},${my(p.y).toFixed(1)}`)
    .join(" ");

  return (
    <div className="instrument-plot">
      <svg
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`Spectrum: ${title}`}
      >
        <text x={padL} y="12" fontSize="10" fill="#454563">
          {title} ({yLabel})
        </text>
        <line x1={padL} y1={padT} x2={padL} y2={h - padB} stroke="#b9b5dc" />
        <line
          x1={padL}
          y1={h - padB}
          x2={w - padR}
          y2={h - padB}
          stroke="#b9b5dc"
        />
        <polyline fill="none" stroke="#7048ec" strokeWidth="2" points={line} />
        {peaks.map((pk) => {
          const match = sorted.find((pt) => pt.x === pk.x);
          if (!match) return null;
          return (
            <circle
              key={pk.index}
              cx={mx(pk.x)}
              cy={my(match.y)}
              r="3.5"
              fill="#e67700"
            />
          );
        })}
        <text
          x={w / 2}
          y={h - 6}
          textAnchor="middle"
          fontSize="10"
          fill="#454563"
        >
          {xLabel}
        </text>
      </svg>
    </div>
  );
}
