import React, { useMemo, useState } from "react";
import { Search, ShieldAlert } from "lucide-react";
import type { Vessel } from "../../chemistry.ts";
import type { Lab } from "../../data.ts";
import {
  checkIncompatibilities,
  fetchPubChemGhs,
  getGhsProfile,
  GHS_PICTOGRAM_META,
  type PubChemGhsResult,
} from "../../safety.ts";

export function SafetyModal({
  lab,
  selectedVessel,
}: {
  lab: Lab;
  selectedVessel: Vessel;
}) {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [pubchem, setPubchem] = useState<PubChemGhsResult | null>(null);
  const [lookupErr, setLookupErr] = useState("");

  const vesselIds = useMemo(
    () => (selectedVessel.mystery ? [] : Object.keys(selectedVessel.q)),
    [selectedVessel],
  );
  const benchIds = useMemo(
    () =>
      lab.items
        .filter((item) => !item.mystery)
        .flatMap((item) => Object.keys(item.q)),
    [lab.items],
  );

  const vesselAlerts = useMemo(
    () => checkIncompatibilities(vesselIds, selectedVessel.ml > 0),
    [vesselIds, selectedVessel.ml],
  );
  const benchAlerts = useMemo(
    () =>
      checkIncompatibilities(
        benchIds,
        lab.items.some((item) => !item.mystery && item.ml > 0),
      ),
    [benchIds, lab.items],
  );
  const profiles = useMemo(
    () =>
      [...new Set(vesselIds)].map((id) => ({ id, profile: getGhsProfile(id) })),
    [vesselIds],
  );

  async function handleLookup(event: React.FormEvent) {
    event.preventDefault();
    setLookupErr("");
    setLoading(true);
    try {
      setPubchem(await fetchPubChemGhs(query));
    } catch (error) {
      setLookupErr((error as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="lab-tool">
      <h3>Pairwise Incompatibility Matrix</h3>
      {selectedVessel.mystery ? (
        <p className="muted">
          Mystery sample contents are redacted during unknown labs. Reveal the
          sample in Challenges to view exact hazards.
        </p>
      ) : (
        <>
          {!vesselAlerts.length ? (
            <p className="grade-pass">
              No critical/high pairwise incompatibilities detected inside{" "}
              {selectedVessel.label}.
            </p>
          ) : (
            vesselAlerts.map((alert, idx) => (
              <article key={idx} className={`severity-card ${alert.severity}`}>
                <b>
                  <ShieldAlert size={15} /> {alert.severity.toUpperCase()} ·{" "}
                  {alert.pair[0]} + {alert.pair[1]}
                </b>
                <p>{alert.hazard}</p>
                <small>{alert.mitigation}</small>
              </article>
            ))
          )}
          {benchAlerts.length > vesselAlerts.length && (
            <p className="warn">
              Bench-wide scan found {benchAlerts.length} total incompatibility
              warning(s) across all non-mystery vessels. Segregate incompatible
              reagents in dedicated storage cabinets.
            </p>
          )}
        </>
      )}

      <h3>GHS Hazard Sheet — {selectedVessel.label}</h3>
      {selectedVessel.mystery ? (
        <p className="muted">Redacted for mystery sample.</p>
      ) : !profiles.length ? (
        <p className="muted">
          Empty vessel — add reagents to inspect GHS hazards.
        </p>
      ) : (
        <div className="tool-list">
          {profiles.map(({ id, profile }) => (
            <article key={id} className="ghs-card">
              <div className="between">
                <b>{profile.name}</b>
                <span className="signal-pill">{profile.signalWord}</span>
              </div>
              {profile.pictograms.length > 0 && (
                <div className="ghs-badges">
                  {profile.pictograms.map((code) => (
                    <span
                      key={code}
                      className="ghs-badge"
                      style={{
                        borderColor: GHS_PICTOGRAM_META[code].color,
                        color: GHS_PICTOGRAM_META[code].color,
                      }}
                      title={GHS_PICTOGRAM_META[code].label}
                    >
                      {code} · {GHS_PICTOGRAM_META[code].short}
                    </span>
                  ))}
                </div>
              )}
              <p>{profile.hStatements.join(" · ")}</p>
              <small>{profile.pStatements.join(" · ")}</small>
            </article>
          ))}
        </div>
      )}

      <h3>Live PubChem GHS Lookup</h3>
      <form className="quick" onSubmit={handleLookup}>
        <input
          aria-label="PubChem GHS compound query"
          placeholder="Search compound (e.g. acetone, sodium cyanide)"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <button
          className="primary"
          type="submit"
          disabled={loading}
          style={{ width: "auto", margin: 0 }}
        >
          <Search size={15} />
          {loading ? "Checking…" : "Look up GHS"}
        </button>
      </form>
      {lookupErr && <p className="grade-fail">{lookupErr}</p>}
      {pubchem && (
        <article className="ghs-card" style={{ marginTop: 10 }}>
          <div className="between">
            <b>
              {pubchem.name}{" "}
              <small>
                ({pubchem.source}
                {pubchem.cid ? ` CID ${pubchem.cid}` : ""})
              </small>
            </b>
            <span className="signal-pill">{pubchem.signalWord}</span>
          </div>
          {pubchem.pictograms.length > 0 && (
            <div className="ghs-badges">
              {pubchem.pictograms.map((code) => (
                <span
                  key={code}
                  className="ghs-badge"
                  style={{
                    borderColor: GHS_PICTOGRAM_META[code].color,
                    color: GHS_PICTOGRAM_META[code].color,
                  }}
                >
                  {code}
                </span>
              ))}
            </div>
          )}
          <p>{pubchem.hStatements.join(" · ")}</p>
          {pubchem.note && <small>{pubchem.note}</small>}
        </article>
      )}
    </section>
  );
}
