import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { Cue } from "../effects.ts";

type MotionSetup = {
  fx: Cue;
  h: number;
  r: number;
  level: number;
  surface: number;
  color: string;
  solid: string;
};

const TAU = Math.PI * 2;

// One instanced draw per particle family, including suspended solids.
function Particles({
  setup,
  kind,
}: {
  setup: MotionSetup;
  kind: "stream" | "bubbles" | "flakes" | "swirl" | "vapour";
}) {
  const { fx, level, h, surface, solid, color } = setup;
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const count =
    kind === "stream"
      ? 23
      : kind === "flakes"
        ? Math.round(16 + 54 * fx.particles)
        : kind === "bubbles"
          ? Math.round(12 + 36 * Math.min(1, fx.gasAmount / 3))
          : 36;
  const isPowder = fx.action === "Solid";

  useFrame(() => {
    const elapsed = (performance.now() - fx.id) / 1000;
    const mesh = meshRef.current;
    if (!mesh) return;

    for (let index = 0; index < count; index++) {
      const angle = index * 2.39996;
      const seed = (index * 0.618034) % 1;
      const radius = surface * (0.22 + 0.64 * ((index * 0.413) % 1));
      let size = 0.04;
      let elongation = 1;

      if (kind === "stream") {
        const phase = (elapsed - index * 0.024) / 0.39;
        size = phase < 0 || phase > 1 ? 0 : isPowder ? 0.027 : 0.039;
        elongation = isPowder ? 1 : 2;
        const spread = isPowder ? 0.075 : 0.014;
        dummy.position.set(
          spread * Math.cos(angle),
          h + 0.37 - (h + 0.37 - level) * phase * phase,
          spread * Math.sin(angle),
        );
      } else if (kind === "bubbles") {
        const phase = (elapsed * 1.27 + seed) % 1;
        size =
          0.055 *
          (0.5 + seed) *
          Math.sin(phase * Math.PI) ** 0.4 *
          Math.min(1, Math.max(0, (fx.duration - elapsed) * 3));
        dummy.position.set(
          radius * Math.cos(angle) + 0.03 * Math.sin(8 * elapsed + index),
          0.14 + phase * (level - 0.14),
          radius * Math.sin(angle),
        );
      } else if (kind === "vapour") {
        const phase = (elapsed * 0.76 + seed) % 1;
        size =
          0.1 *
          Math.sin(Math.PI * phase) *
          Math.max(0, Math.min(1, (fx.duration - elapsed) * 2));
        dummy.position.set(
          radius * Math.cos(angle) + 0.12 * Math.sin(4 * elapsed + index),
          Math.max(level, h) + phase * 0.88,
          radius * Math.sin(angle),
        );
      } else if (kind === "flakes") {
        const phase = THREE.MathUtils.clamp(
          (elapsed - 0.16 - seed * 0.56) / 1.33,
          0,
          1,
        );
        size = (0.025 + 0.03 * seed) * Math.sin(phase * Math.PI) ** 0.45;
        dummy.position.set(
          radius * Math.cos(angle + phase * 0.52),
          0.16 + (level - 0.16) * (1 - phase) * (0.6 + seed * 0.4),
          radius * Math.sin(angle + phase * 0.52),
        );
      } else {
        const swirlAngle = angle + elapsed * 5;
        size =
          (0.012 + 0.022 * seed) *
          Math.min(1, Math.max(0, (fx.duration - elapsed) * 2));
        dummy.position.set(
          radius * Math.cos(swirlAngle),
          level + 0.017 * Math.sin(swirlAngle * 3),
          radius * Math.sin(swirlAngle),
        );
      }

      dummy.scale.set(size, size * elongation, size);
      dummy.rotation.y = elapsed + angle;
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      args={[undefined, undefined, count]}
      ref={meshRef}
      frustumCulled={false}
      renderOrder={7}
    >
      {kind === "flakes" || (kind === "stream" && isPowder) ? (
        <octahedronGeometry />
      ) : (
        <sphereGeometry args={[1, 10, 8]} />
      )}
      <meshBasicMaterial
        transparent
        depthWrite={false}
        opacity={kind === "vapour" ? 0.13 : kind === "bubbles" ? 0.69 : 0.88}
        color={
          kind === "flakes"
            ? solid || "#fff"
            : kind === "stream"
              ? isPowder
                ? "#dde1ee"
                : color
              : "#ffffff"
        }
      />
    </instancedMesh>
  );
}

export function Motion(setup: MotionSetup) {
  const { fx, r, level, surface } = setup;
  const isAdding = fx.action === "Pour" || fx.action === "Solid";
  const isThermal = fx.warm || fx.action === "Heat" || fx.action === "Cool";
  const ringsRef = useRef<THREE.Group>(null);

  useFrame(() => {
    const elapsed = (performance.now() - fx.id) / 1000;
    ringsRef.current?.children.forEach((child, index) => {
      const progress = (elapsed * 1.34 + index / 3) % 1;
      const mesh = child as THREE.Mesh<
        THREE.TorusGeometry,
        THREE.MeshBasicMaterial
      >;
      mesh.scale.setScalar(
        isThermal
          ? r * (1 + progress * 0.24)
          : surface * (0.08 + 0.9 * progress),
      );
      mesh.material.opacity =
        (1 - progress) *
        Math.min(1, Math.max(0, (fx.duration - elapsed) * 3)) *
        0.86;
    });
  });

  return (
    <>
      {isAdding && <Particles setup={setup} kind="stream" />}
      {fx.boiling && <Particles setup={setup} kind="vapour" />}
      {fx.gas && <Particles setup={setup} kind="bubbles" />}
      {fx.settle && <Particles setup={setup} kind="flakes" />}
      {(fx.action === "Stir" || fx.dissolve) && (
        <Particles setup={setup} kind="swirl" />
      )}
      <group ref={ringsRef} position-y={isThermal ? 0.056 : level + 0.022}>
        {[0, 1, 2].map((index) => (
          <mesh key={index} rotation-x={-TAU / 4} renderOrder={6}>
            <torusGeometry args={[1, isThermal ? 0.043 : 0.018, 6, 64]} />
            <meshBasicMaterial
              color={
                isThermal
                  ? fx.action === "Cool"
                    ? "#27bcff"
                    : "#ff7827"
                  : "white"
              }
              transparent
              depthWrite={false}
            />
          </mesh>
        ))}
      </group>
    </>
  );
}
