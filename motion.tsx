import { useRef, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as T from "three";
import type { Cue } from "./effects";

type Setup = {
  fx: Cue;
  h: number;
  r: number;
  level: number;
  surface: number;
  color: string;
  solid: string;
};
const tau = Math.PI * 2;
// One instanced draw per particle family, including suspended solids.
function Particles({
  setup,
  kind,
}: {
  setup: Setup;
  kind: "stream" | "bubbles" | "flakes" | "swirl";
}) {
  const { fx, level, h, surface, solid, color } = setup;
  const ref = useRef<T.InstancedMesh>(null),
    dummy = useMemo(() => new T.Object3D(), []);
  const count =
    kind === "stream"
      ? 23
      : kind === "flakes"
        ? 70
        : kind === "bubbles"
          ? Math.round(12 + 36 * Math.min(1, fx.gasAmount / 3))
          : 36;
  const powder = fx.action === "Solid";
  useFrame(() => {
    const t = (performance.now() - fx.id) / 1000;
    const mesh = ref.current;
    if (!mesh) return;
    for (let i = 0; i < count; i++) {
      const a = i * 2.39996,
        seed = (i * 0.618034) % 1,
        rad = surface * (0.22 + 0.64 * ((i * 0.413) % 1));
      let size = 0.04,
        elongation = 1;
      if (kind === "stream") {
        const phase = (t - i * 0.024) / 0.39;
        if (phase < 0 || phase > 1) size = 0;
        else size = powder ? 0.027 : 0.039;
        elongation = powder ? 1 : 2;
        const width = powder ? 0.075 : 0.014;
        dummy.position.set(
          width * Math.cos(a),
          h + 0.37 - (h + 0.37 - level) * phase * phase,
          width * Math.sin(a),
        );
      } else if (kind === "bubbles") {
        const phase = (t * 1.27 + seed) % 1;
        size =
          0.055 *
          (0.5 + seed) *
          Math.sin(phase * Math.PI) ** 0.4 *
          Math.min(1, Math.max(0, (fx.duration - t) * 3));
        dummy.position.set(
          rad * Math.cos(a) + 0.03 * Math.sin(8 * t + i),
          0.14 + phase * (level - 0.14),
          rad * Math.sin(a),
        );
      } else if (kind === "flakes") {
        const phase = T.MathUtils.clamp((t - 0.16 - seed * 0.56) / 1.33, 0, 1);
        size = (0.025 + 0.03 * seed) * Math.sin(phase * Math.PI) ** 0.45;
        dummy.position.set(
          rad * Math.cos(a + phase * 0.52),
          0.16 + (level - 0.16) * (1 - phase) * (0.6 + seed * 0.4),
          rad * Math.sin(a + phase * 0.52),
        );
      } else {
        const angle = a + t * 5;
        size =
          (0.012 + 0.022 * seed) *
          Math.min(1, Math.max(0, (fx.duration - t) * 2));
        dummy.position.set(
          rad * Math.cos(angle),
          level + 0.017 * Math.sin(angle * 3),
          rad * Math.sin(angle),
        );
      }
      dummy.scale.set(size, size * elongation, size);
      dummy.rotation.y = t + a;
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh
      args={[undefined, undefined, count]}
      ref={ref}
      frustumCulled={false}
      renderOrder={7}
    >
      {kind === "flakes" || (kind === "stream" && powder) ? (
        <octahedronGeometry />
      ) : (
        <sphereGeometry args={[1, 10, 8]} />
      )}
      <meshBasicMaterial
        transparent
        depthWrite={false}
        opacity={kind === "bubbles" ? 0.69 : 0.88}
        color={
          kind === "flakes"
            ? solid || "#fff"
            : kind === "stream"
              ? powder
                ? "#dde1ee"
                : color
              : "#ffffff"
        }
      />
    </instancedMesh>
  );
}
export function Motion(setup: Setup) {
  const { fx, r, level, surface } = setup;
  const adding = fx.action === "Pour" || fx.action === "Solid";
  const heat = fx.warm || fx.action === "Heat" || fx.action === "Cool";
  const rings = useRef<T.Group>(null);
  useFrame(() => {
    const t = (performance.now() - fx.id) / 1000;
    rings.current?.children.forEach((child, i) => {
      const p = (t * 1.34 + i / 3) % 1;
      const mesh = child as T.Mesh<T.TorusGeometry, T.MeshBasicMaterial>;
      mesh.scale.setScalar(
        heat ? r * (1 + p * 0.24) : surface * (0.08 + 0.9 * p),
      );
      mesh.material.opacity =
        (1 - p) * Math.min(1, Math.max(0, (fx.duration - t) * 3)) * 0.86;
    });
  });
  return (
    <>
      {adding && <Particles setup={setup} kind="stream" />}
      {fx.gas && <Particles setup={setup} kind="bubbles" />}
      {fx.settle && <Particles setup={setup} kind="flakes" />}
      {(fx.action === "Stir" || fx.dissolve) && (
        <Particles setup={setup} kind="swirl" />
      )}
      <group ref={rings} position-y={heat ? 0.056 : level + 0.022}>
        {[0, 1, 2].map((i) => (
          <mesh key={i} rotation-x={-tau / 4} renderOrder={6}>
            <torusGeometry args={[1, heat ? 0.043 : 0.018, 6, 64]} />
            <meshBasicMaterial
              color={
                heat ? (fx.action === "Cool" ? "#27bcff" : "#ff7827") : "white"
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
