import React, { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { isSolidPhase, sediment, tint, type Vessel } from "../../chemistry.ts";
import type { Cue } from "../../effects.ts";
import { Motion } from "../Motion.tsx";
import {
  FRAGMENT_SHADER,
  getGlassGeometry,
  interpolateRadius,
  VERTEX_SHADER,
  type Shape,
} from "./glassGeometry.ts";

export function Shell({
  path,
  color,
  order = 4,
}: {
  path: Shape;
  color?: string;
  order?: number;
}) {
  const pathKey = JSON.stringify(path);
  const geometry = useMemo(
    () =>
      new THREE.LatheGeometry(
        path.map(([radius, height]) => new THREE.Vector2(radius, height)),
        96,
      ),
    [pathKey],
  );
  const uniforms = useMemo(
    () => ({
      dye: { value: new THREE.Color(color || "white").convertLinearToSRGB() },
      liquid: { value: color ? 1 : 0 },
    }),
    [],
  );

  useLayoutEffect(() => {
    uniforms.dye.value.set(color || "white").convertLinearToSRGB();
    uniforms.liquid.value = color ? 1 : 0;
  }, [color, uniforms]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <mesh geometry={geometry} renderOrder={order}>
      <shaderMaterial
        transparent
        depthWrite={false}
        uniforms={uniforms}
        vertexShader={VERTEX_SHADER}
        fragmentShader={FRAGMENT_SHADER}
      />
    </mesh>
  );
}

export function Disc({
  r,
  y,
  c,
  opacity = 1,
}: {
  r: number;
  y: number;
  c: string;
  opacity?: number;
}) {
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={y} renderOrder={1}>
      <circleGeometry args={[r, 96]} />
      <meshBasicMaterial
        color={c}
        transparent
        opacity={opacity}
        depthWrite={false}
      />
    </mesh>
  );
}

export function Rim({
  r,
  y,
  w = 0.018,
  c = "white",
  o = 3,
}: {
  r: number;
  y: number;
  w?: number;
  c?: string;
  o?: number;
}) {
  return (
    <mesh position-y={y} rotation-x={Math.PI / 2} renderOrder={o}>
      <torusGeometry args={[r, w, 12, 96]} />
      <meshStandardMaterial
        color={c}
        transparent
        opacity={0.82}
        roughness={0.18}
        metalness={0.12}
      />
    </mesh>
  );
}

function createCanvasTexture(draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  draw(canvas.getContext("2d")!);
  const canvasTexture = new THREE.CanvasTexture(canvas);
  canvasTexture.colorSpace = THREE.SRGBColorSpace;
  return canvasTexture;
}

const shadowTexture = createCanvasTexture((ctx) => {
  const gradient = ctx.createRadialGradient(256, 256, 0, 256, 256, 256);
  gradient.addColorStop(0, "#352c68aa");
  gradient.addColorStop(0.54, "#43358653");
  gradient.addColorStop(1, "#43358600");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 512, 512);
});

export function Shadow({ r }: { r: number }) {
  return (
    <mesh position={[0.19 * r, 0.008, 0.1]} rotation-x={-Math.PI / 2}>
      <planeGeometry args={[3.7 * r, 3 * r]} />
      <meshBasicMaterial map={shadowTexture} transparent depthWrite={false} />
    </mesh>
  );
}

function Marks({ r, h, cap }: { r: number; h: number; cap: number }) {
  const map = useMemo(
    () =>
      createCanvasTexture((ctx) => {
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 36px Arial";
        ctx.shadowColor = "#395781";
        ctx.shadowBlur = 4;
        for (let step = 1; step <= 10; step++) {
          const y = 512 - step * 46;
          ctx.fillRect(80, y, step % 2 ? 50 : 95, 4);
          if (step % 2 === 0)
            ctx.fillText(String((step * cap) / 10), 190, y + 10);
        }
        ctx.fillText("mL", 320, 62);
      }),
    [cap],
  );
  useEffect(() => () => map.dispose(), [map]);

  return (
    <mesh position-y={h / 2 + 0.1} renderOrder={6}>
      <cylinderGeometry
        args={[r + 0.012, r + 0.012, h, 60, 1, true, -0.49, 1.5]}
      />
      <meshBasicMaterial map={map} transparent depthWrite={false} />
    </mesh>
  );
}

function CeramicShell({ path }: { path: Shape }) {
  const pathKey = JSON.stringify(path);
  const geometry = useMemo(
    () =>
      new THREE.LatheGeometry(
        path.map(([radius, height]) => new THREE.Vector2(radius, height)),
        96,
      ),
    [pathKey],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <mesh geometry={geometry} renderOrder={4}>
      <meshStandardMaterial
        color="#f1f4f9"
        roughness={0.28}
        metalness={0.04}
        transparent
        opacity={0.78}
        depthWrite={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

function Glass({
  v: currentVessel,
  active,
  fx,
}: {
  v: Vessel;
  active: boolean;
  fx: Cue | null;
}) {
  const geom = getGlassGeometry(currentVessel.type, currentVessel.cap);
  const { path, radiusBase, neckRadius, height } = geom;

  const sedimentAmount = Object.entries(currentVessel.q).reduce(
    (sum, [id, amount]) => sum + (isSolidPhase(id) ? amount : 0),
    0,
  );
  const sedimentThickness = 0.024 + Math.min(0.18, sedimentAmount * 0.024);
  const fillFraction = Math.max(
    0,
    Math.min(1, currentVessel.ml / Math.max(1, currentVessel.cap)),
  );
  const level = geom.levelFor(fillFraction);
  const radiusAt = (y: number) => interpolateRadius(path, y);

  const color = tint(currentVessel);
  const surfaceColor = useMemo(
    () =>
      new THREE.Color(color).lerp(new THREE.Color("white"), 0.07).getStyle(),
    [color],
  );
  const solidColor = sediment(currentVessel);
  const stirRodRef = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    if (stirRodRef.current)
      stirRodRef.current.rotation.y = clock.elapsedTime * 6;
  });

  const rimColor = geom.isCeramic ? "#cbd5e1" : "#abbcd8";
  const liquidStartY =
    geom.liquidBottomY ?? (currentVessel.type === "Burette" ? 0.54 : 0.13);
  const solidBottomY =
    geom.liquidBottomY !== undefined
      ? geom.liquidBottomY - 0.02
      : currentVessel.type === "Burette"
        ? 0.52
        : 0.13;
  const solidBottomRadius = Math.max(
    0.08,
    interpolateRadius(path, solidBottomY),
  );
  const solidTopRadius = Math.max(
    0.08,
    interpolateRadius(path, solidBottomY + sedimentThickness),
  );

  return (
    <>
      <Shadow r={radiusBase} />
      {fx && (
        <Motion
          key={fx.id}
          fx={fx}
          color={color}
          h={height}
          r={radiusBase}
          level={level}
          surface={radiusAt(level)}
          solid={solidColor}
        />
      )}
      {active && (
        <>
          <Disc r={radiusBase + 0.27} y={0.019} c="#a185ff" opacity={0.28} />
          <Rim r={radiusBase + 0.26} y={0.03} w={0.023} o={1} c="#8358ff" />
        </>
      )}
      {(fx?.action === "Heat" || fx?.action === "Cool" || fx?.warm) && (
        <Disc
          r={radiusBase + 0.12}
          y={0.04}
          c={fx.action === "Cool" ? "#57d4ff" : "#ff8845"}
        />
      )}
      {geom.hasBaseRing && <Rim r={0.48} y={0.1} w={0.085} o={1} c="#b89872" />}
      <Rim
        r={Math.max(0.1, geom.hasBaseRing ? 0.42 : path[0][0] + 0.03)}
        y={0.09}
        w={0.037}
        o={1}
        c={geom.isCeramic ? "#d4dce8" : "#acbedd"}
      />
      <Rim r={Math.max(0.1, path[0][0])} y={0.126} w={0.02} o={1} />
      {geom.isCeramic ? <CeramicShell path={path} /> : <Shell path={path} />}
      <Rim r={neckRadius + 0.02} y={height} w={0.042} c={rimColor} />
      <Rim r={neckRadius + 0.02} y={height + 0.026} w={0.022} />
      <Rim
        r={Math.max(0.08, neckRadius - 0.016)}
        y={height - 0.024}
        w={0.013}
        c="#8c9bb6"
      />
      {geom.hasCalibrationMark && geom.calibrationY && (
        <Rim
          r={neckRadius + 0.018}
          y={geom.calibrationY}
          w={0.012}
          o={6}
          c="#2563eb"
        />
      )}
      {geom.hasFrit && (
        <mesh position-y={0.58} renderOrder={5}>
          <cylinderGeometry args={[0.27, 0.27, 0.05, 32]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.65} />
        </mesh>
      )}
      {geom.hasSideArm && (
        <mesh
          position={[0.64, 2.55, 0]}
          rotation-z={Math.PI / 2}
          renderOrder={5}
        >
          <cylinderGeometry args={[0.075, 0.075, 0.52, 24]} />
          <meshStandardMaterial
            color="#d8e4f5"
            transparent
            opacity={0.78}
            roughness={0.2}
          />
        </mesh>
      )}
      {geom.hasSchlenkValve && (
        <group position={[0.42, 2.35, 0]} rotation-z={-0.38}>
          <mesh rotation-z={Math.PI / 2} renderOrder={5}>
            <cylinderGeometry args={[0.07, 0.07, 0.44, 20]} />
            <meshStandardMaterial color="#d8e4f5" transparent opacity={0.8} />
          </mesh>
          <mesh position={[0.26, 0, 0]} renderOrder={6}>
            <cylinderGeometry args={[0.085, 0.085, 0.22, 20]} />
            <meshStandardMaterial color="#0f766e" roughness={0.35} />
          </mesh>
        </group>
      )}
      {geom.hasCondenserJacket && (
        <group>
          <mesh position-y={2.72} renderOrder={5}>
            <cylinderGeometry args={[0.44, 0.44, 1.38, 40, 1, true]} />
            <meshStandardMaterial
              color="#cbe5ff"
              transparent
              opacity={0.42}
              roughness={0.12}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
          <Rim r={0.44} y={2.03} w={0.022} o={6} c="#93b4d9" />
          <Rim r={0.44} y={3.41} w={0.022} o={6} c="#93b4d9" />
          <mesh
            position={[0.56, 2.26, 0]}
            rotation-z={Math.PI / 2}
            renderOrder={6}
          >
            <cylinderGeometry args={[0.055, 0.055, 0.28, 16]} />
            <meshStandardMaterial color="#60a5fa" roughness={0.3} />
          </mesh>
          <mesh
            position={[-0.56, 3.16, 0]}
            rotation-z={Math.PI / 2}
            renderOrder={6}
          >
            <cylinderGeometry args={[0.055, 0.055, 0.28, 16]} />
            <meshStandardMaterial color="#f87171" roughness={0.3} />
          </mesh>
        </group>
      )}
      {geom.hasStopcock && (
        <group position-y={geom.stopcockY ?? 0.34}>
          <mesh rotation-z={Math.PI / 2} renderOrder={6}>
            <cylinderGeometry args={[0.055, 0.055, 0.56, 20]} />
            <meshStandardMaterial color="#0f766e" roughness={0.35} />
          </mesh>
          <mesh position={[0.28, 0, 0]} renderOrder={6}>
            <boxGeometry args={[0.06, 0.24, 0.09]} />
            <meshStandardMaterial color="#115e59" roughness={0.35} />
          </mesh>
        </group>
      )}
      {geom.showMarks && (
        <Marks
          r={radiusBase}
          h={
            currentVessel.type === "Burette" ||
            currentVessel.type === "Chromatography column"
              ? height - 0.72
              : height - 0.24
          }
          cap={currentVessel.cap}
        />
      )}
      {geom.isFlaskMarks &&
        [0.46, 0.66, 0.9, 1.19, 1.56].map((y, index) => (
          <mesh key={index} position-y={y} renderOrder={6}>
            <cylinderGeometry
              args={[
                radiusAt(y) + 0.041,
                radiusAt(y) + 0.051,
                0.023,
                32,
                1,
                true,
                -0.8,
                index % 2 ? 0.26 : 0.44,
              ]}
            />
            <meshBasicMaterial transparent />
          </mesh>
        ))}
      {currentVessel.ml > 0 && (
        <>
          <Shell
            path={[
              [
                Math.max(0.06, interpolateRadius(path, liquidStartY)),
                liquidStartY,
              ],
              ...path
                .filter(
                  (point) => point[1] > liquidStartY + 0.01 && point[1] < level,
                )
                .map(([radius, y]): [number, number] => [
                  Math.max(0.06, radius - 0.045),
                  y,
                ]),
              [radiusAt(level), level],
            ]}
            color={color}
            order={2}
          />
          <Disc r={radiusAt(level)} y={level} c={surfaceColor} />
          <Rim r={radiusAt(level)} y={level} w={0.014} c={color} />
        </>
      )}
      {solidColor && (
        <mesh position-y={solidBottomY + sedimentThickness / 2} renderOrder={3}>
          <cylinderGeometry
            args={[solidTopRadius, solidBottomRadius, sedimentThickness, 72]}
          />
          <meshBasicMaterial color={solidColor} transparent />
        </mesh>
      )}
      {fx?.action === "Stir" && (
        <group ref={stirRodRef}>
          <mesh
            position={[0.11, height * 0.73, 0]}
            rotation-z={0.12}
            renderOrder={5}
          >
            <cylinderGeometry args={[0.04, 0.04, height * 1.25]} />
            <meshStandardMaterial color="#dae3ed" transparent />
          </mesh>
        </group>
      )}
    </>
  );
}

export const VesselGlass = React.memo(Glass);
