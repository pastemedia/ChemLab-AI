import React, { useState } from "react";
import { Canvas } from "@react-three/fiber";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { extend, type ThreeElement } from "@react-three/fiber";
import { supportsWebGL2 } from "./BenchFallback2D.tsx";
import { ErrorBoundary } from "./ErrorBoundary.tsx";

extend({ RoundedBoxGeometry });
declare module "@react-three/fiber" {
  interface ThreeElements {
    roundedBoxGeometry: ThreeElement<typeof RoundedBoxGeometry>;
  }
}

const enamel = "#edf3ff",
  steel = "#a8b8ce",
  ink = "#22334c",
  blue = "#4164ae",
  cyan = "#29d8cb";
function box(
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  c = enamel,
) {
  return (
    <mesh position={[x, y, z]}>
      <roundedBoxGeometry args={[w, h, d, 2, 0.055]} />
      <meshStandardMaterial color={c} roughness={0.4} />
    </mesh>
  );
}
function rod(
  x: number,
  y: number,
  z: number,
  r: number,
  h: number,
  c = steel,
  angle = 0,
) {
  return (
    <mesh position={[x, y, z]} rotation-z={angle}>
      <cylinderGeometry args={[r, r, h, 40]} />
      <meshStandardMaterial color={c} roughness={0.32} metalness={0.23} />
    </mesh>
  );
}
function Device({
  id,
  color,
  settings,
  active,
}: {
  id: string;
  color: string;
  settings: number[];
  active: boolean;
}) {
  const horizontal = Math.PI / 2;
  const lamp = active ? cyan : "#f4af50";
  return (
    <group position={[0, -1, 0]}>
      {box(0, 0.09, 0, 3.9, 0.18, 2.05, ink)}
      {box(0, 0.27, 0, 3.86, 0.24, 2, enamel)}
      {box(-1.5, 0.27, 1.01, 0.55, 0.06, 0.03, blue)}
      {[0, 1, 2].map((i) => (
        <group key={i}>
          {box(
            1.35 + i * 0.15,
            0.27,
            1.01,
            0.075,
            0.055,
            0.03,
            i === 0 ? lamp : steel,
          )}
        </group>
      ))}
      {box(-1.21, 0.95, 0, 1.13, 1.16, 1.54)}
      {box(-1.21, 1.14, 0.78, 0.97, 0.55, 0.05, ink)}
      {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
        <group key={i}>
          {box(
            -1.59 + i * 0.094,
            1.07,
            0.82,
            0.045,
            0.08 + 0.28 * Math.sin(i * 0.9 + settings[0]) ** 2,
            0.02,
            lamp,
          )}
        </group>
      ))}
      {[-1.54, -1.22, -0.9].map((x) => (
        <group key={x} rotation-x={horizontal}>
          {rod(x, 0.82, -0.64, 0.092, 0.1, steel)}
        </group>
      ))}
      {id === "raman" ? (
        <>
          {box(0.73, 1.11, -0.46, 0.47, 1.46, 0.55, blue)}
          {box(0.73, 1.88, 0, 0.76, 0.42, 1.45)}
          {rod(0.73, 1.51, 0.42, 0.21, 0.35, ink)}
          {rod(0.73, 1.32, 0.42, 0.14, 0.16)}
          {box(0.73, 0.81, 0.31, 1.44, 0.13, 1, ink)}
          {rod(0.73, 0.58, 0.25, 0.29, 0.37)}
          {rod(0.73, 0.92, 0.42, 0.25, 0.085, color)}
          {active &&
            rod(
              0.73,
              1.1,
              0.42,
              0.018,
              0.28,
              settings[0] < 500
                ? "#407dff"
                : settings[0] < 590
                  ? "#30ef73"
                  : "#ff354e",
            )}
          {box(1.43, 1.9, -0.23, 0.73, 0.26, 0.42, ink)}
        </>
      ) : id === "eds" || id === "xps" ? (
        <>
          {rod(0.62, 0.91, 0, 0.69, 1.04)}
          {rod(0.62, 1.43, 0, 0.76, 0.11, ink)}
          <group position={[0.62, 0.94, 0.64]} rotation-x={horizontal}>
            {rod(0, 0, 0, 0.36, 0.22, ink)}
            {rod(0, 0.125, 0, 0.28, 0.05, blue)}
            {rod(0, 0.16, 0, 0.13, 0.02, lamp)}
          </group>
          {id === "eds" ? (
            <>
              {rod(0.62, 1.81, 0, 0.28, 0.7, enamel)}
              {rod(0.62, 2.18, 0, 0.37, 0.15, blue)}
              {rod(0.62, 2.35, 0, 0.23, 0.25, ink)}
            </>
          ) : (
            <>
              {rod(0.08, 1.75, 0, 0.23, 0.92, blue, 0.72)}
              {rod(-0.22, 2.09, 0, 0.32, 0.18, steel, 0.72)}
            </>
          )}
          {rod(1.3, 1.65, 0, 0.21, 1.21, steel, -0.75)}
          {rod(1.7, 2.09, 0, 0.27, 0.35, ink, -0.75)}
        </>
      ) : id === "epr" ? (
        <>
          {box(0.61, 0.58, 0, 2.23, 0.34, 1.43, blue)}
          {[-1, 1].map((i) => (
            <group key={i}>
              {rod(0.61 + i * 0.77, 1.32, 0, 0.72, 0.42, blue, horizontal)}
              {rod(0.61 + i * 0.46, 1.32, 0, 0.55, 0.25, steel, horizontal)}
            </group>
          ))}
          {rod(0.61, 1.45, 0, 0.13, 1.26, ink)}
          {rod(0.61, 2.12, 0, 0.068, 0.27, color)}
        </>
      ) : id === "ce" ? (
        <>
          {box(0.61, 1.16, -0.24, 2.19, 1.58, 1)}
          {[0, 1, 2, 3].map((i) => (
            <mesh key={i} position={[0.61, 1.3, 0.32 + i * 0.036]}>
              <torusGeometry args={[0.51, 0.025, 8, 56]} />
              <meshStandardMaterial color="#d37e46" />
            </mesh>
          ))}
          {[-0.13, 1.35].map((x) => (
            <group key={x}>
              {rod(x, 0.66, 0.52, 0.22, 0.53, color)}
              {rod(x, 0.95, 0.52, 0.24, 0.13, ink)}
              {rod(x, 1.21, 0.52, 0.024, 0.42, steel)}
            </group>
          ))}
        </>
      ) : id === "dls" ? (
        <>
          {box(0.61, 0.73, 0, 2.25, 0.67, 1.6)}
          {rod(0.61, 1.09, 0, 0.68, 0.1, ink)}
          {box(0.61, 1.36, 0, 0.26, 0.47, 0.26, color)}
          {box(-0.19, 1.36, 0, 0.46, 0.33, 0.4, blue)}
          {active && rod(0.3, 1.35, 0, 0.02, 0.64, "#f2424f", horizontal)}
          <group
            position={[0.61, 1.35, 0]}
            rotation-y={(settings[1] * Math.PI) / 180}
          >
            {rod(0.67, 0, 0, 0.18, 0.4, steel, horizontal)}
            {rod(0.89, 0, 0, 0.21, 0.11, ink, horizontal)}
          </group>
        </>
      ) : (
        <>
          {rod(0.7, 0.45, 0.14, 0.69, 0.14, blue)}
          {rod(0.7, 0.84, 0.14, 0.47, 0.68, color)}
          {rod(0.7, 1.2, 0.14, 0.52, 0.1, ink)}
          {rod(1.48, 1.16, -0.44, 0.06, 1.56)}
          {box(1.08, 1.84, -0.12, 0.94, 0.13, 0.72, ink)}
          {[-1, 0, 1].map((i) => (
            <group key={i}>
              {rod(
                0.7 + i * 0.27,
                1.52,
                0.14,
                0.068,
                0.65,
                i === -1 ? "#bd4c52" : i === 1 ? ink : steel,
              )}
              {rod(0.7 + i * 0.27, 1.86, 0.14, 0.08, 0.1, lamp)}
            </group>
          ))}
          {id === "eis" && box(0.7, 0.8, 0.62, 0.15, 0.52, 0.06, steel)}
        </>
      )}
    </group>
  );
}
export default function ResearchModel(
  props: React.ComponentProps<typeof Device>,
) {
  const [enabled] = useState(supportsWebGL2);
  const [angle, turn] = useState(-0.35);
  const fallback = (
    <div className="scanFlat">
      Virtual instrument · 2D controls
      <br />
      {props.active ? "Acquired" : "Ready"}
    </div>
  );
  if (!enabled) return fallback;
  return (
    <ErrorBoundary fallback={() => fallback}>
      <div
        className="scanModel"
        role="group"
        aria-label="Rotate virtual instrument"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            turn((a) => a + (e.key === "ArrowLeft" ? -0.2 : 0.2));
          }
        }}
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            const dx = e.movementX;
            turn((a) => a + dx * 0.014);
          }
        }}
      >
        <Canvas
          frameloop="demand"
          dpr={[1, 1.5]}
          camera={{ position: [0, 2.35, 6.8], fov: 29 }}
        >
          <ambientLight intensity={1.45} />
          <directionalLight position={[3, 6, 5]} intensity={2.1} />
          <directionalLight position={[-3, 3, -3]} intensity={1.1} />
          <group rotation-y={angle}>
            <Device {...props} />
          </group>
        </Canvas>
        <small>Drag to rotate</small>
      </div>
    </ErrorBoundary>
  );
}
