import { removeCustomEntry, records } from "../graph.ts";
import { registerCustomWeakAcid } from "../equilibrium.ts";
import { useEffect, useMemo, useRef, useState } from "react";
import { createUnknownLab } from "../unknowns.ts";
import { pKw } from "../equilibrium.ts";
import {
  cue,
  mutedInitially,
  silence,
  sound,
  type Action,
  type Cue,
} from "../effects.ts";
import {
  library,
  ph,
  tint,
  usesMmol,
  vessel,
  type Vessel,
} from "../chemistry.ts";
import { persist, start, type Lab } from "../data.ts";
import { registerCustomReagent } from "../customReagents.ts";
import { appendElnEntry } from "../eln.ts";
import { getVesselSpec } from "../equipment.ts";

type HistoryItem = { state: Lab; replaceNotes: boolean };

function hasSpaceFor(lab: Lab, target: Vessel, x: number, z: number) {
  const targetRadius = getVesselSpec(target.type).footprint;
  return !lab.items.some(
    (other) =>
      target !== other &&
      Math.hypot(other.x - x, other.z - z) <
        targetRadius + getVesselSpec(other.type).footprint,
  );
}

export function useLabState({
  isSmallScreen,
  onOpenModal,
  onCloseModal,
  onCloseSidebarsOnMobile,
}: {
  isSmallScreen: boolean;
  onOpenModal: (modal: string) => void;
  onCloseModal: () => void;
  onCloseSidebarsOnMobile: () => void;
}) {
  const [session] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const mode = params.get("unknown");
    if (mode !== "titration" && mode !== "cation" && mode !== "organic")
      return { key: "current", initial: start(true) };
    const raw = Number(params.get("seed"));
    const seed = Number.isInteger(raw) && raw > 0 ? raw : undefined;
    const initial = createUnknownLab(mode, seed);
    return {
      key: "assignment:" + mode + ":" + initial.assignment!.seed,
      initial,
    };
  });
  const [lab, setLab] = useState(session.initial);
  useEffect(() => {
    const active = new Set(lab.customReagents.map((r) => r.id));
    for (const id of records.keys())
      if (id.startsWith("custom:") && !active.has(id)) {
        removeCustomEntry(id);
        registerCustomWeakAcid(id, []);
      }
    for (const reagent of lab.customReagents) {
      if (records.has(reagent.id)) continue;
      try {
        registerCustomReagent(reagent);
      } catch {
        // Legacy snapshots can contain incomplete reagent definitions.
      }
    }
  }, [lab.customReagents]);
  const [selectedId, setSelectedId] = useState(0);
  const [ready, setReady] = useState(false);
  const [toast, setToast] = useState("");
  const [activeCue, setActiveCue] = useState<Cue | null>(null);
  const [muted, setMuted] = useState(mutedInitially);

  const pastRef = useRef<HistoryItem[]>([]);
  const futureRef = useRef<HistoryItem[]>([]);
  const toastTimerRef = useRef(0);
  const effectTimerRef = useRef(0);

  const selectedVessel =
    lab.items.find((item) => item.id === selectedId) || lab.items[0];
  const selectedPh = useMemo(() => ph(selectedVessel), [selectedVessel]);
  const sampleTint = useMemo(() => tint(selectedVessel), [selectedVessel]);

  function showToast(message: string) {
    setToast(message);
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(""), 3200);
  }

  function stopEffects() {
    clearTimeout(effectTimerRef.current);
    silence();
    setActiveCue(null);
  }

  function playEffect(action: Action, sample?: Vessel) {
    stopEffects();
    const effectCue = cue(action, sample);
    if (!muted) sound(effectCue);
    if (action === "Scan") return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setActiveCue(effectCue);
    effectTimerRef.current = window.setTimeout(
      () => setActiveCue(null),
      effectCue.duration * 1000,
    );
  }

  function toggleMute() {
    const nextMuted = !muted;
    if (nextMuted) silence();
    setMuted(nextMuted);
    try {
      localStorage.setItem("chemLabMuted", String(nextMuted));
    } catch {
      /* Mute preference storage is optional. */
    }
  }

  useEffect(
    () => () => {
      silence();
      clearTimeout(effectTimerRef.current);
      clearTimeout(toastTimerRef.current);
    },
    [],
  );

  function restoreLab(snapshot: Lab) {
    for (const reagent of snapshot.customReagents || []) {
      try {
        registerCustomReagent(reagent);
      } catch {
        /* Ignore invalid custom reagent definition. */
      }
    }
    setLab(snapshot);
    setSelectedId(
      snapshot.items.some((item) => item.id === snapshot.selected)
        ? snapshot.selected
        : snapshot.items[0].id,
    );
    stopEffects();
  }

  useEffect(() => {
    if (session.initial.assignment) {
      // Make a randomly generated assignment resumable on refresh.
      const url = new URL(window.location.href);
      const seed = String(session.initial.assignment.seed);
      if (url.searchParams.get("seed") !== seed) {
        url.searchParams.set("seed", seed);
        window.history.replaceState(window.history.state, "", url);
      }
      onOpenModal("Challenges");
    }
    persist(session.key)
      .then((saved) => {
        if (!saved) return;
        const assignment = session.initial.assignment;
        if (
          !assignment ||
          (saved.assignment?.mode === assignment.mode &&
            saved.assignment.seed === assignment.seed)
        )
          restoreLab(saved);
      })
      .then(() => setReady(true))
      .catch(() => showToast("Local storage unavailable. Autosave disabled."));
  }, []);

  useEffect(() => {
    if (ready) {
      persist(session.key, { ...lab, selected: selectedId }).catch(() =>
        showToast("Could not autosave"),
      );
    }
  }, [ready, lab, selectedId]);

  function commit(nextLab: Lab, replaceNotes = true) {
    pastRef.current.push({
      state: { ...lab, selected: selectedId },
      replaceNotes,
    });
    if (pastRef.current.length > 60) pastRef.current.shift();
    futureRef.current = [];
    setLab(nextLab);
  }

  function editLab(
    updater: (targetVessel: Vessel, draftLab: Lab) => string,
    targetId = selectedVessel.id,
  ) {
    const draftLab = structuredClone(lab);
    const targetVessel = draftLab.items.find((item) => item.id === targetId)!;
    try {
      const logEntry = updater(targetVessel, draftLab);
      if (logEntry) {
        draftLab.log.unshift(logEntry);
        draftLab.elnEntries = appendElnEntry(draftLab.elnEntries || [], {
          author: draftLab.operator?.name || "Analyst",
          action: "Lab action",
          vesselLabel: targetVessel.label,
          summary: logEntry,
        });
      }
      commit(draftLab, false);
      onCloseModal();
      if (isSmallScreen) onCloseSidebarsOnMobile();
    } catch (error) {
      showToast((error as Error).message);
    }
  }

  function undo(isRedo = false) {
    const sourceStack = isRedo ? futureRef : pastRef;
    const targetStack = isRedo ? pastRef : futureRef;
    const entry = sourceStack.current.pop();
    if (!entry) return;
    setToast("");
    targetStack.current.push({
      state: { ...lab, selected: selectedId },
      replaceNotes: entry.replaceNotes,
    });
    restoreLab(
      entry.replaceNotes ? entry.state : { ...entry.state, notes: lab.notes },
    );
  }

  function selectVessel(id: number) {
    if (id !== selectedId) stopEffects();
    setSelectedId(id);
  }

  function moveVessel(id: number, x: number, z: number) {
    editLab((targetVessel, draftLab) => {
      if (!hasSpaceFor(draftLab, targetVessel, x, z)) {
        throw Error("Leave some space between vessels.");
      }
      targetVessel.x = x;
      targetVessel.z = z;
      return "";
    }, id);
  }

  function addEquipment(type: string) {
    editLab((_, draftLab) => {
      const newVessel = vessel(type, draftLab.next++, 0, 0);
      for (const z of [-1.48, 2.98, 0.75]) {
        for (const x of [0, -2.42, 2.42, -1.23, 1.23, 3.35, -3.35]) {
          if (hasSpaceFor(draftLab, newVessel, x, z)) {
            newVessel.x = x;
            newVessel.z = z;
            draftLab.items.push(newVessel);
            selectVessel(newVessel.id);
            return "Placed " + newVessel.label;
          }
        }
      }
      throw Error("Bench full. Remove a vessel using Clear.");
    });
  }

  function recordAction(
    targetVessel: Vessel,
    text: string,
    isSolidAdd: boolean,
  ) {
    playEffect(isSolidAdd ? "Solid" : "Pour", targetVessel);
    showToast(
      targetVessel.events.length
        ? targetVessel.last + " · See inspector"
        : text,
    );
    return [
      text,
      ...targetVessel.events.map((event) => event.split("|")[1]),
    ].join(" · ");
  }

  function recordAfter(
    targetVessel: Vessel,
    draftLab: Lab,
    action: () => void,
    text: string,
    isSolidAdd: boolean,
  ) {
    action();
    if (
      draftLab.challenge &&
      targetVessel.events.some((event) =>
        event.startsWith(draftLab.challenge),
      ) &&
      (draftLab.challenge !== "Neutralisation" ||
        Math.abs((ph(targetVessel) ?? -10) - pKw(targetVessel.temp) / 2) < 0.05)
    ) {
      draftLab.log.unshift("✓ " + draftLab.challenge);
    }
    return recordAction(targetVessel, text, isSolidAdd);
  }

  function computeDefaultAmount(reagentIndex: number, targetId: number) {
    const target = lab.items.find((item) => item.id === targetId);
    if (!target) return 25;
    if (usesMmol(reagentIndex) || library[reagentIndex][2] === "Indicators") {
      return 1;
    }
    return Math.min(25, target.cap - target.ml);
  }

  function openDispense(
    reagentIndex: number,
    targetId: number,
    setReagentIndex: (index: number) => void,
    setAmountText: (value: string) => void,
  ) {
    if (!library[reagentIndex]) return;
    setToast("");
    selectVessel(targetId);
    setReagentIndex(reagentIndex);
    setAmountText(String(computeDefaultAmount(reagentIndex, targetId)));
    onOpenModal("Add chemical");
  }

  return {
    lab,
    setLab,
    selectedId,
    setSelectedId,
    selectedVessel,
    selectedPh,
    sampleTint,
    toast,
    setToast,
    showToast,
    activeCue,
    muted,
    toggleMute,
    canUndo: pastRef.current.length > 0,
    canRedo: futureRef.current.length > 0,
    commit,
    editLab,
    undo: () => undo(false),
    redo: () => undo(true),
    restoreLab,
    selectVessel,
    playEffect,
    stopEffects,
    moveVessel,
    addEquipment,
    recordAfter,
    openDispense,
  };
}
