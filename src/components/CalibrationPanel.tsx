import React, { useState } from "react";
import {
  calibrate,
  factory,
  saveCalibration,
  sensor,
  type Calibration,
  type Scale,
} from "../calibration.ts";
export function CalibrationPanel({
  scale: s,
  profile,
  onChange,
}: {
  scale: Scale;
  profile: Calibration;
  onChange: (c: Calibration) => void;
}) {
  const [low, setLow] = useState(String(profile.low)),
    [high, setHigh] = useState(String(profile.high)),
    [status, setStatus] = useState("");
  const fit = calibrate(s, profile);
  function apply(c: Calibration) {
    try {
      if (c.date !== "Factory" && (!low.trim() || !high.trim()))
        throw Error("Measure both standards first.");
      saveCalibration(s, c);
      onChange(c);
      setLow(String(c.low));
      setHigh(String(c.high));
      setStatus(
        c.date === "Factory"
          ? "Factory calibration restored."
          : "Calibration verified and saved on this device.",
      );
    } catch (e) {
      setStatus(
        e instanceof DOMException
          ? "Storage unavailable. Correction was not saved."
          : (e as Error).message,
      );
    }
  }
  return (
    <details className="cal-panel">
      <summary>
        Calibration · {s.unit} ·{" "}
        {profile.date === "Factory" ? "Factory" : "Verified"}
      </summary>
      <p>
        Two virtual standards set gain and offset. A separate check at {s.check}{" "}
        {s.unit} must pass within ±{s.tolerance} {s.unit}. These are simulated
        reference signals.
      </p>
      <div className="runFields">
        {[s.low, s.high].map((n, i) => (
          <label key={n}>
            Raw at {n} {s.unit}
            <input
              type="number"
              step="any"
              value={i ? high : low}
              onChange={(e) => {
                (i ? setHigh : setLow)(e.target.value);
                setStatus("");
              }}
            />
          </label>
        ))}
      </div>
      <div className="quick export-row">
        <button
          type="button"
          onClick={() => {
            setLow(String(sensor(s, s.low)));
            setHigh(String(sensor(s, s.high)));
            setStatus("Standards measured. Verify to save.");
          }}
        >
          Measure standards
        </button>
        <button
          type="button"
          onClick={() =>
            apply({
              low: Number(low),
              high: Number(high),
              date: new Date().toISOString(),
            })
          }
        >
          Verify & save
        </button>
        <button type="button" onClick={() => apply(factory(s))}>
          Reset calibration
        </button>
      </div>
      <p>
        Active correction · raw × {Number(fit.gain.toPrecision(7))}{" "}
        {fit.offset < 0 ? "−" : "+"}{" "}
        {Number(Math.abs(fit.offset).toPrecision(5))} · check{" "}
        {Number(sensor(s, s.check).toPrecision(7))} → {fit.measure(s.check)}{" "}
        {s.unit}
      </p>
      {status && <p role="status">{status}</p>}
    </details>
  );
}
