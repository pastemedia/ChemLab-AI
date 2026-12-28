import React from "react";
import * as THREE from "three";
import { Rim, Shadow, Shell } from "./VesselGlass.tsx";

export function Box({
  x = 0,
  y,
  z = 0,
  w,
  h,
  d,
  c,
}: {
  x?: number;
  y: number;
  z?: number;
  w: number;
  h: number;
  d: number;
  c: string;
}) {
  return (
    <mesh position={[x, y, z]}>
      <boxGeometry args={[w, h, d]} />
      <meshStandardMaterial color={c} />
    </mesh>
  );
}

function Rack() {
  return (
    <group position={[-2.44, 0.17, -5.47]} scale={0.84}>
      <Shadow r={1.24} />
      {[-1.26, 1.26].map((x) => (
        <Box key={x} x={x} y={0.5} w={0.1} h={1} d={0.64} c="#9094bd" />
      ))}
      {[0.1, 0.88].map((y) => (
        <Box key={y} y={y} w={2.82} h={0.13} d={0.78} c="#aaaed0" />
      ))}
      {["#9057ed", "#22c8cd", "#ffc341", "#ff6b95", "#588cff"].map(
        (color, index) => (
          <group key={index} position={[(index - 2) * 0.49, 0, 0]}>
            <Shell
              path={[
                [0.08, 0.17],
                [0.17, 0.29],
                [0.17, 1.77],
              ]}
            />
            <Rim r={0.18} y={1.77} c="#a4b3ce" />
            <mesh position-y={0.73}>
              <cylinderGeometry
                args={[0.154, 0.154, 1 + (index % 3) * 0.14, 32]}
              />
              <meshStandardMaterial color={color} />
            </mesh>
          </group>
        ),
      )}
    </group>
  );
}

function Props() {
  return (
    <group position={[2.76, 0.17, -6.18]} scale={0.8}>
      {["#975232", "#eaeafb", "#b57535"].map((color, index) => (
        <group
          key={index}
          position={[(index - 1) * 0.91, 0, (index % 2) * 0.23]}
          scale-y={index === 1 ? 1.23 : 1}
        >
          <Shadow r={0.49} />
          <mesh>
            <latheGeometry
              args={[
                [
                  [0, 0],
                  [0.36, 0],
                  [0.39, 0.07],
                  [0.39, 1.12],
                  [0.33, 1.21],
                  [0.2, 1.28],
                  [0.2, 1.5],
                  [0, 1.5],
                ].map((pair) => new THREE.Vector2(...pair)),
                48,
              ]}
            />
            <meshStandardMaterial color={color} roughness={0.24} />
          </mesh>
          {[0.7, 1.49, 0.87].map((y, partIndex) => (
            <mesh key={y} position-y={y}>
              <cylinderGeometry
                args={
                  partIndex === 1
                    ? [0.24, 0.24, 0.26, 40]
                    : [
                        partIndex === 2 ? 0.399 : 0.394,
                        partIndex === 2 ? 0.399 : 0.394,
                        partIndex ? 0.085 : 0.61,
                        48,
                      ]
                }
              />
              <meshStandardMaterial
                color={["white", "#444365", "#9992d4"][partIndex]}
              />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

export const LabRack = React.memo(Rack);
export const Bottles = React.memo(Props);
