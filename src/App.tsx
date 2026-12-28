import React, { useEffect, useRef, useState } from "react";
import type { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { add, bath, library } from "./chemistry.ts";
import { createUnknownLab, type UnknownMode } from "./unknowns.ts";
import { useLabState } from "./hooks/useLabState.ts";
import { useLatestHandler } from "./hooks/useLatestHandler.ts";
import { stepBenchKinetics } from "./kinetics.ts";
import { dispenseCustomReagent } from "./customReagents.ts";
import { BenchControls } from "./components/BenchControls.tsx";
import {
  BenchFallback2D,
  isFallback2DForced,
  supportsWebGL2,
} from "./components/BenchFallback2D.tsx";
import { ErrorBoundary } from "./components/ErrorBoundary.tsx";
import { Header } from "./components/Header.tsx";
import { InspectorPanel } from "./components/InspectorPanel.tsx";
import { LabModals } from "./components/LabModals.tsx";
import { LibrarySidebar } from "./components/LibrarySidebar.tsx";

const Scene = React.lazy(() => import("./components/Scene.tsx"));

const isMobileViewport = () => innerWidth < 970;

export function App() {
  const [graphNodeId, setGraphNodeId] = useState("stock:CuSO₄");
  const [modal, setModal] = useState("");
  const [activeInstrumentId, setActiveInstrumentId] = useState("");
  const [reagentIndex, setReagentIndex] = useState(0);
  const [amountText, setAmountText] = useState("25");
  const [destinationId, setDestinationId] = useState(1);
  const [forcedFallback] = useState(() => isFallback2DForced());
  const [use3D, setUse3D] = useState(() => supportsWebGL2());

  const [isSmallScreen, setIsSmallScreen] = useState(isMobileViewport);
  const [showLeftPanel, setShowLeftPanel] = useState(!isMobileViewport());
  const [showRightPanel, setShowRightPanel] = useState(!isMobileViewport());

  const controlsRef = useRef<OrbitControls | null>(null);
  const labelsRef = useRef<Record<number, HTMLButtonElement | null>>({});

  const labState = useLabState({
    isSmallScreen,
    onOpenModal: setModal,
    onCloseModal: () => setModal(""),
    onCloseSidebarsOnMobile: () => {
      setShowLeftPanel(false);
      setShowRightPanel(false);
    },
  });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const mode = params.get("unknown");
    if (mode === "titration" || mode === "cation" || mode === "organic") {
      const parsedSeed = Number(params.get("seed"));
      const seed =
        Number.isInteger(parsedSeed) && parsedSeed > 0 ? parsedSeed : undefined;
      const loaded = createUnknownLab(mode as UnknownMode, seed);
      labState.restoreLab(loaded);
      setModal("Challenges");
    }
    // Run once on mount to honour shareable instructor assignment URLs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const handleResize = () => {
      const small = isMobileViewport();
      if (small !== isSmallScreen) {
        setIsSmallScreen(small);
        setShowLeftPanel(!small);
        setShowRightPanel(!small);
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [isSmallScreen]);

  function openInGraph(id: string) {
    setGraphNodeId(id);
    setModal("ChemGraph");
  }

  function handleSelectTool(toolName: string) {
    const { selectedVessel } = labState;
    if (toolName.startsWith("Instrument:")) {
      setActiveInstrumentId(toolName.slice("Instrument:".length));
      setModal("Instrument");
      return;
    }
    if (toolName === "Kinetics") {
      setModal("Kinetics");
      return;
    }
    if (
      toolName === "CustomReagent" ||
      toolName === "DataAnalysis" ||
      toolName === "Safety" ||
      toolName === "ELN"
    ) {
      setModal(toolName);
      return;
    }
    if (toolName === "Select") {
      labState.showToast("Select a vessel or drag it across the bench.");
      return;
    }
    if (toolName === "Grind") {
      labState.playEffect("Solid", selectedVessel);
      labState.editLab(
        (targetVessel) =>
          "Ground solid sample in mortar & pestle for " + targetVessel.label,
      );
      return;
    }
    if (toolName === "Rinse") {
      if (selectedVessel.frozen) {
        labState.showToast("Melt the ice before adding a reagent.");
        return;
      }
      const volume = Math.min(25, selectedVessel.cap - selectedVessel.ml);
      if (volume <= 0) {
        labState.showToast("Not enough space in " + selectedVessel.label);
        return;
      }
      labState.editLab((targetVessel, draftLab) =>
        labState.recordAfter(
          targetVessel,
          draftLab,
          () =>
            add(targetVessel, 5, volume, {
              deferSlowKinetics: draftLab.kineticsMode === "timed",
            }),
          "Rinsed " + targetVessel.label + " with " + volume + " mL H₂O",
          false,
        ),
      );
      return;
    }
    if (
      [
        "Pour",
        "Dropper",
        "Titrate",
        "Filter",
        "Stir",
        "MagneticStir",
        "Sonicate",
        "Vortex",
        "Microwave",
        "Heat",
        "HotplateStir",
        "Mantle",
        "Furnace",
        "Bunsen",
        "IceBath",
      ].includes(toolName) &&
      !selectedVessel.ml
    ) {
      labState.showToast("Add a liquid first.");
      return;
    }
    if (
      ["Stir", "MagneticStir", "Sonicate", "Vortex"].includes(toolName) &&
      selectedVessel.frozen
    ) {
      labState.showToast("Melt the ice before stirring.");
      return;
    }
    if (["Stir", "MagneticStir", "Sonicate", "Vortex"].includes(toolName)) {
      labState.playEffect("Stir", selectedVessel);
      const label =
        toolName === "MagneticStir"
          ? "Magnetically stirred "
          : toolName === "Sonicate"
            ? "Sonicated "
            : toolName === "Vortex"
              ? "Vortex-mixed "
              : "Stirred ";
      labState.editLab(
        (targetVessel) =>
          label + targetVessel.label + " · solutions mix automatically",
      );
      return;
    }
    if (toolName === "Microwave") {
      labState.editLab((targetVessel, draftLab) => {
        bath(targetVessel, 85, false, {
          deferSlowKinetics: draftLab.kineticsMode === "timed",
        });
        labState.playEffect("Heat", targetVessel);
        return "Microwave heated " + targetVessel.label + " to 85 °C";
      });
      return;
    }
    if (
      toolName === "Pour" ||
      toolName === "Dropper" ||
      toolName === "Titrate" ||
      toolName === "Filter"
    ) {
      const target = labState.lab.items.find(
        (item) => item !== selectedVessel && item.ml < item.cap,
      );
      if (!target) {
        labState.showToast("Add another empty vessel first.");
        return;
      }
      setDestinationId(target.id);
      const preferred =
        toolName === "Dropper" ? 0.05 : toolName === "Titrate" ? 1 : 25;
      setAmountText(
        String(Math.min(preferred, selectedVessel.ml, target.cap - target.ml)),
      );
      setModal(toolName === "Filter" ? "Filter" : "Pour");
      return;
    }
    if (toolName === "Heat" || toolName === "HotplateStir") {
      setAmountText("60");
      setModal("Heat");
      return;
    }
    if (toolName === "Mantle") {
      setAmountText("80");
      setModal("Heat");
      return;
    }
    if (toolName === "Bunsen") {
      setAmountText("90");
      setModal("Heat");
      return;
    }
    if (toolName === "Furnace") {
      setAmountText("95");
      setModal("Heat");
      return;
    }
    if (toolName === "IceBath") {
      setAmountText(Object.keys(selectedVessel.q).length ? "2" : "-5");
      setModal("Heat");
      return;
    }
    setModal(toolName);
  }

  function handleZoom(factor: number) {
    const controls = controlsRef.current;
    if (!controls) return;
    const camera = controls.object as import("three").OrthographicCamera;
    camera.zoom = Math.max(0.54, Math.min(2.2, camera.zoom * factor));
    camera.updateProjectionMatrix();
    controls.dispatchEvent({ type: "change" });
  }

  const handleSelectVessel = useLatestHandler(labState.selectVessel);
  const handleMoveVessel = useLatestHandler(labState.moveVessel);

  return (
    <>
      <Header
        muted={labState.muted}
        onToggleMute={labState.toggleMute}
        onResetView={() => controlsRef.current?.reset()}
        onOpenModal={setModal}
      />
      <main>
        {showLeftPanel && (
          <LibrarySidebar
            isSmallScreen={isSmallScreen}
            customReagents={labState.lab.customReagents}
            onClose={() => setShowLeftPanel(false)}
            onDispense={(index) =>
              labState.openDispense(
                index,
                labState.selectedVessel.id,
                setReagentIndex,
                setAmountText,
              )
            }
            onDispenseCustom={(reagent) =>
              labState.editLab((targetVessel, draftLab) => {
                const amount = reagent.unit === "solid" ? 1 : 25;
                dispenseCustomReagent(targetVessel, reagent, amount, {
                  deferSlowKinetics: draftLab.kineticsMode === "timed",
                });
                const unitLabel = reagent.unit === "solid" ? "mmol" : "mL";
                labState.showToast(
                  `Added ${amount} ${unitLabel} ${reagent.name}`,
                );
                return `Added ${amount} ${unitLabel} custom ${reagent.name} (${reagent.formula}) to ${targetVessel.label}`;
              })
            }
            onOpenCustomReagent={() => setModal("CustomReagent")}
            onAddEquipment={labState.addEquipment}
            onSelectTool={handleSelectTool}
            onOpenGuide={() => setModal("Lab guide")}
          />
        )}
        <section
          className="bench"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            const rawIndex = event.dataTransfer.getData("chemical");
            if (!/^\d+$/.test(rawIndex) || !library[+rawIndex]) return;
            let closestId = labState.selectedVessel.id;
            let closestDist = 125;
            for (const item of labState.lab.items) {
              const rect = labelsRef.current[item.id]?.getBoundingClientRect();
              if (!rect) continue;
              const dist = Math.hypot(
                event.clientX - rect.x - rect.width / 2,
                event.clientY - rect.y + 80,
              );
              if (dist < closestDist) {
                closestId = item.id;
                closestDist = dist;
              }
            }
            labState.openDispense(
              +rawIndex,
              closestId,
              setReagentIndex,
              setAmountText,
            );
          }}
        >
          {use3D ? (
            <ErrorBoundary
              label="3D Bench"
              fallback={(_, reset) => (
                <BenchFallback2D
                  items={labState.lab.items}
                  selectedId={labState.selectedVessel.id}
                  labelsRef={labelsRef}
                  onSelectVessel={(id) => {
                    labState.selectVessel(id);
                    if (isSmallScreen) setShowRightPanel(true);
                  }}
                  onRetry3D={() => {
                    reset();
                    setUse3D(supportsWebGL2());
                  }}
                />
              )}
            >
              <React.Suspense
                fallback={<p role="status">Loading the 3D bench…</p>}
              >
                <Scene
                  items={labState.lab.items}
                  sel={labState.selectedVessel.id}
                  choose={handleSelectVessel}
                  move={handleMoveVessel}
                  fx={labState.activeCue}
                  controls={controlsRef}
                  labels={labelsRef}
                  mobile={isSmallScreen}
                />
              </React.Suspense>
            </ErrorBoundary>
          ) : (
            <BenchFallback2D
              items={labState.lab.items}
              selectedId={labState.selectedVessel.id}
              labelsRef={labelsRef}
              forced={forcedFallback}
              onSelectVessel={(id) => {
                labState.selectVessel(id);
                if (isSmallScreen) setShowRightPanel(true);
              }}
              onRetry3D={
                forcedFallback ? undefined : () => setUse3D(supportsWebGL2())
              }
            />
          )}
          <BenchControls
            lab={labState.lab}
            selectedVessel={labState.selectedVessel}
            labelsRef={labelsRef}
            showLeftButton={!showLeftPanel}
            showRightButton={!showRightPanel}
            canUndo={labState.canUndo}
            canRedo={labState.canRedo}
            activeCue={labState.activeCue}
            toast={labState.toast}
            modalOpen={Boolean(modal)}
            onSelectVessel={(id) => {
              labState.selectVessel(id);
              if (isSmallScreen) setShowRightPanel(true);
            }}
            onShowLeft={() => {
              setShowLeftPanel(true);
              if (isSmallScreen) setShowRightPanel(false);
            }}
            onShowRight={() => {
              setShowRightPanel(true);
              if (isSmallScreen) setShowLeftPanel(false);
            }}
            onUndo={labState.undo}
            onRedo={labState.redo}
            onOpenReset={() => setModal("Reset lab")}
            onZoom={handleZoom}
            onResetView={() => controlsRef.current?.reset()}
            onOpenChallenges={() => setModal("Challenges")}
            onSelectTool={handleSelectTool}
          />
        </section>
        {showRightPanel && (
          <InspectorPanel
            lab={labState.lab}
            selectedVessel={labState.selectedVessel}
            phValue={labState.selectedPh}
            sampleTint={labState.sampleTint}
            isSmallScreen={isSmallScreen}
            onClose={() => setShowRightPanel(false)}
            onSelectVessel={labState.selectVessel}
            onOpenGraph={openInGraph}
            onOpenMolecularView={() => setModal("Molecular view")}
            onOpenNotebook={() => setModal("Notebook")}
            onAdvanceKinetics={(dtSec) =>
              labState.editLab((targetVessel) => {
                const res = stepBenchKinetics(targetVessel, dtSec);
                if (!res.reactionsRun.length) {
                  return `No active kinetic reactants in ${targetVessel.label}`;
                }
                labState.showToast(
                  `Advanced ${targetVessel.label} by ${dtSec} s`,
                );
                return `Stepped kinetics +${dtSec} s on ${targetVessel.label} (${res.reactionsRun.join(", ")})`;
              })
            }
            onOpenSafety={() => setModal("Safety")}
          />
        )}
      </main>
      <LabModals
        modal={modal}
        activeInstrumentId={activeInstrumentId}
        lab={labState.lab}
        selectedId={labState.selectedId}
        selectedVessel={labState.selectedVessel}
        selectedPh={labState.selectedPh}
        sampleTint={labState.sampleTint}
        reagentIndex={reagentIndex}
        amountText={amountText}
        destinationId={destinationId}
        graphNodeId={graphNodeId}
        toast={labState.toast}
        onClose={() => setModal("")}
        onOpenModal={setModal}
        onSetLab={labState.setLab}
        onCommit={labState.commit}
        onEditLab={labState.editLab}
        onAddEquipment={labState.addEquipment}
        onRestoreLab={labState.restoreLab}
        onSelectVessel={labState.selectVessel}
        onSetSelectedId={labState.setSelectedId}
        onSetAmountText={setAmountText}
        onSetDestinationId={setDestinationId}
        onOpenGraph={openInGraph}
        onDispense={(index) =>
          labState.openDispense(
            index,
            labState.selectedVessel.id,
            setReagentIndex,
            setAmountText,
          )
        }
        onPlayEffect={labState.playEffect}
        onStopEffects={labState.stopEffects}
        onShowToast={labState.showToast}
        onResetView={() => controlsRef.current?.reset()}
        onRecordAfter={labState.recordAfter}
      />
    </>
  );
}
