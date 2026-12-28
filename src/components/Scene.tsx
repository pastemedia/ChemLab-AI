import React, { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { isSolidPhase, tint, sediment, type Vessel } from "../chemistry.ts";
import { getVesselSpec } from "../equipment.ts";
import type { Cue } from "../effects.ts";
import { Motion } from "./Motion.tsx";

type Shape = [number, number][];

const VERTEX_SHADER =
  "varying vec3 N;varying float h;void main(){N=normalMatrix*normal;h=position.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}";

const FRAGMENT_SHADER = `
varying vec3 N;varying vec3 P; varying float h;
uniform vec3 dye;uniform float liquid;
void main(){
vec3 n=normalize(N);float x=n.x;float f=pow(1.-abs(n.z),2.);
float light=pow(max(0.,1.-abs(x+.61)*4.),2.)*.62+pow(max(0.,1.-abs(x+.34)*50.),2.)*.75+pow(max(0.,1.-abs(x-.78)*8.),2.)*.75;
float edge=smoothstep(.68,1.,f);
if(liquid>0.){
vec3 col=mix(dye,vec3(.96,1.,1.),.055+.054*cos(x*4.+1.)+.054*h);
col*=.83+.18*smoothstep(0.,.25,h)-.17*f;
col+=vec3(.09)*light;
gl_FragColor=vec4(col,.96);
}else{
vec3 col=mix(vec3(.91,.97,1.),vec3(.26,.38,.6),smoothstep(.10,.99,f));
gl_FragColor=vec4(mix(col,vec3(1.),light),.085+f*.75+light*.97);
}
}`;

const GROUND_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

function Shell({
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

function Disc({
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

function Rim({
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

function Shadow({ r }: { r: number }) {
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
          if (step % 2 === 0) ctx.fillText(String((step * cap) / 10), 190, y + 10);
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

type GlassGeometry = {
  path: Shape;
  radiusBase: number;
  neckRadius: number;
  height: number;
  levelFor: (fraction: number) => number;
  showMarks: boolean;
  isFlaskMarks: boolean;
  hasStopcock: boolean;
  stopcockY?: number;
  hasCalibrationMark: boolean;
  calibrationY?: number;
  hasBaseRing: boolean;
  hasSideArm?: boolean;
  hasSchlenkValve?: boolean;
  hasFrit?: boolean;
  hasCondenserJacket?: boolean;
  liquidBottomY?: number;
  isCeramic: boolean;
};

function interpolateRadius(path: Shape, y: number) {
  if (y <= path[0][1]) return Math.max(0.06, path[0][0] - 0.045);
  for (let i = 1; i < path.length; i++) {
    const [r0, y0] = path[i - 1];
    const [r1, y1] = path[i];
    if (y <= y1) {
      const t = y1 === y0 ? 0 : (y - y0) / (y1 - y0);
      return Math.max(0.06, r0 + (r1 - r0) * t - 0.045);
    }
  }
  return Math.max(0.06, path[path.length - 1][0] - 0.045);
}

function buildSphereBulb(
  centerY: number,
  radius: number,
  startAngle: number,
  endAngle: number,
  segments = 16,
): Shape {
  const points: Shape = [];
  for (let i = 0; i <= segments; i++) {
    const theta = startAngle + ((endAngle - startAngle) * i) / segments;
    points.push([
      Math.max(0.08, Math.sin(theta) * radius),
      centerY - Math.cos(theta) * radius,
    ]);
  }
  return points;
}

function getGlassGeometry(type: string, cap: number): GlassGeometry {
  if (type === "Flask") {
    const height = 3.25;
    return {
      path: [
        [0.84, 0.08],
        [0.98, 0.12],
        [1.05, 0.23],
        [1.045, 0.36],
        [1, 0.5],
        [0.42, 1.97],
        [0.37, 2.17],
        [0.37, height],
      ],
      radiusBase: 1.05,
      neckRadius: 0.37,
      height,
      levelFor: (fraction) =>
        0.14 + 1.91 * (1 - Math.pow(1 - fraction, 0.58)),
      showMarks: false,
      isFlaskMarks: true,
      hasStopcock: false,
      hasCalibrationMark: false,
      hasBaseRing: false,
      isCeramic: false,
    };
  }

  if (type === "Large beaker") {
    const radiusBase = 1.18;
    const height = 2.65;
    return {
      path: [
        [radiusBase - 0.13, 0.07],
        [radiusBase - 0.04, 0.11],
        [radiusBase, 0.2],
        [radiusBase, height - 0.05],
        [radiusBase + 0.03, height],
      ],
      radiusBase,
      neckRadius: radiusBase,
      height,
      levelFor: (fraction) => 0.14 + (height - 0.26) * 0.9 * fraction,
      showMarks: true,
      isFlaskMarks: false,
      hasStopcock: false,
      hasCalibrationMark: false,
      hasBaseRing: false,
      isCeramic: false,
    };
  }

  if (type === "Round-bottom flask") {
    const bulb = buildSphereBulb(1.06, 0.96, 0.36, 2.83, 18);
    const height = 3.15;
    return {
      path: [
        [0.34, 0.14],
        ...bulb.slice(1),
        [0.3, 2.04],
        [0.3, height - 0.04],
        [0.33, height],
      ],
      radiusBase: 0.98,
      neckRadius: 0.3,
      height,
      levelFor: (fraction) => 0.18 + 1.78 * fraction,
      showMarks: false,
      isFlaskMarks: false,
      hasStopcock: false,
      hasCalibrationMark: false,
      hasBaseRing: true,
      isCeramic: false,
    };
  }

  if (type === "Volumetric flask") {
    const height = 3.55;
    return {
      path: [
        [0.62, 0.08],
        [0.86, 0.14],
        [0.96, 0.34],
        [0.95, 0.62],
        [0.84, 0.96],
        [0.58, 1.38],
        [0.24, 1.84],
        [0.21, 2.05],
        [0.21, height - 0.04],
        [0.24, height],
      ],
      radiusBase: 0.96,
      neckRadius: 0.21,
      height,
      levelFor: (fraction) => 0.14 + 2.48 * Math.pow(fraction, 0.85),
      showMarks: false,
      isFlaskMarks: false,
      hasStopcock: false,
      hasCalibrationMark: true,
      calibrationY: 2.68,
      hasBaseRing: false,
      isCeramic: false,
    };
  }

  if (type === "Florence flask") {
    const bulb = buildSphereBulb(1.16, 1.12, 0.62, 2.81, 18);
    const height = 3.35;
    return {
      path: [
        [0.64, 0.08],
        [0.78, 0.14],
        ...bulb.slice(2),
        [0.36, 2.28],
        [0.36, height - 0.04],
        [0.39, height],
      ],
      radiusBase: 1.12,
      neckRadius: 0.36,
      height,
      levelFor: (fraction) => 0.15 + 2.05 * fraction,
      showMarks: false,
      isFlaskMarks: false,
      hasStopcock: false,
      hasCalibrationMark: false,
      hasBaseRing: false,
      isCeramic: false,
    };
  }

  if (type === "Burette") {
    const radiusBase = 0.24;
    const height = 3.65;
    return {
      path: [
        [0.12, 0.08],
        [0.24, 0.3],
        [radiusBase, 0.56],
        [radiusBase, height - 0.05],
        [radiusBase + 0.025, height],
      ],
      radiusBase,
      neckRadius: radiusBase,
      height,
      levelFor: (fraction) => 0.58 + (height - 0.72) * 0.9 * fraction,
      showMarks: true,
      isFlaskMarks: false,
      hasStopcock: true,
      hasCalibrationMark: false,
      hasBaseRing: false,
      isCeramic: false,
    };
  }

  if (type === "Reagent bottle") {
    const height = 2.68;
    return {
      path: [
        [0.88, 0.08],
        [0.98, 0.13],
        [1.02, 0.22],
        [1.02, 1.9],
        [0.94, 2.08],
        [0.68, 2.24],
        [0.42, 2.34],
        [0.42, height - 0.04],
        [0.45, height],
      ],
      radiusBase: 1.02,
      neckRadius: 0.42,
      height,
      levelFor: (fraction) => 0.14 + 1.95 * fraction,
      showMarks: false,
      isFlaskMarks: false,
      hasStopcock: false,
      hasCalibrationMark: false,
      hasBaseRing: false,
      isCeramic: false,
    };
  }

  if (type === "Evaporating dish") {
    const height = 0.92;
    return {
      path: [
        [0.54, 0.08],
        [0.72, 0.14],
        [0.9, 0.34],
        [1.04, 0.62],
        [1.12, height - 0.04],
        [1.16, height],
      ],
      radiusBase: 1.12,
      neckRadius: 1.12,
      height,
      levelFor: (fraction) => 0.14 + (height - 0.22) * 0.85 * fraction,
      showMarks: false,
      isFlaskMarks: false,
      hasStopcock: false,
      hasCalibrationMark: false,
      hasBaseRing: false,
      isCeramic: true,
    };
  }

  if (type === "Crucible") {
    const height = 1.18;
    return {
      path: [
        [0.38, 0.08],
        [0.44, 0.14],
        [0.54, 0.56],
        [0.64, 0.96],
        [0.68, height - 0.04],
        [0.71, height],
      ],
      radiusBase: 0.68,
      neckRadius: 0.68,
      height,
      levelFor: (fraction) => 0.14 + (height - 0.24) * 0.88 * fraction,
      showMarks: false,
      isFlaskMarks: false,
      hasStopcock: false,
      hasCalibrationMark: false,
      hasBaseRing: false,
      isCeramic: true,
    };
  }

  if (type === "Büchner flask") {
    const height = 3.2;
    return {
      path: [
        [0.86, 0.08],
        [1, 0.12],
        [1.06, 0.23],
        [1.05, 0.36],
        [1.01, 0.5],
        [0.44, 1.98],
        [0.39, 2.2],
        [0.39, height],
      ],
      radiusBase: 1.06,
      neckRadius: 0.39,
      height,
      levelFor: (fraction) => 0.14 + 1.9 * (1 - Math.pow(1 - fraction, 0.58)),
      showMarks: false,
      isFlaskMarks: true,
      hasStopcock: false,
      hasCalibrationMark: false,
      hasBaseRing: false,
      hasSideArm: true,
      isCeramic: false,
    };
  }

  if (type === "Schlenk flask") {
    const bulb = buildSphereBulb(0.95, 0.82, 0.4, 2.8, 16);
    const height = 3.05;
    return {
      path: [
        [0.32, 0.14],
        ...bulb.slice(1),
        [0.28, 1.82],
        [0.28, height - 0.04],
        [0.31, height],
      ],
      radiusBase: 0.84,
      neckRadius: 0.28,
      height,
      levelFor: (fraction) => 0.18 + 1.56 * fraction,
      showMarks: false,
      isFlaskMarks: false,
      hasStopcock: false,
      hasCalibrationMark: false,
      hasBaseRing: true,
      hasSchlenkValve: true,
      isCeramic: false,
    };
  }

  if (type === "Sample vial") {
    const radiusBase = 0.28;
    const height = 1.45;
    return {
      path: [
        [0.22, 0.07],
        [0.27, 0.1],
        [radiusBase, 0.16],
        [radiusBase, 1.12],
        [0.22, 1.24],
        [0.22, height - 0.04],
        [0.24, height],
      ],
      radiusBase,
      neckRadius: 0.22,
      height,
      levelFor: (fraction) => 0.14 + 0.96 * fraction,
      showMarks: false,
      isFlaskMarks: false,
      hasStopcock: false,
      hasCalibrationMark: false,
      hasBaseRing: false,
      isCeramic: false,
    };
  }

  if (type === "Separatory funnel") {
    const height = 3.15;
    return {
      path: [
        [0.12, 0.08],
        [0.12, 0.62],
        [0.24, 0.88],
        [0.64, 1.38],
        [0.88, 1.85],
        [0.84, 2.22],
        [0.58, 2.55],
        [0.28, 2.75],
        [0.28, height - 0.04],
        [0.31, height],
      ],
      radiusBase: 0.88,
      neckRadius: 0.28,
      height,
      levelFor: (fraction) => 0.68 + 1.82 * Math.pow(fraction, 0.72),
      showMarks: false,
      isFlaskMarks: false,
      hasStopcock: true,
      stopcockY: 0.48,
      hasCalibrationMark: false,
      hasBaseRing: false,
      liquidBottomY: 0.66,
      isCeramic: false,
    };
  }

  if (type === "Chromatography column") {
    const radiusBase = 0.3;
    const height = 3.5;
    return {
      path: [
        [0.12, 0.08],
        [0.3, 0.34],
        [radiusBase, 0.58],
        [radiusBase, height - 0.05],
        [radiusBase + 0.025, height],
      ],
      radiusBase,
      neckRadius: radiusBase,
      height,
      levelFor: (fraction) => 0.6 + (height - 0.75) * 0.9 * fraction,
      showMarks: true,
      isFlaskMarks: false,
      hasStopcock: true,
      stopcockY: 0.34,
      hasCalibrationMark: false,
      hasBaseRing: false,
      hasFrit: true,
      liquidBottomY: 0.56,
      isCeramic: false,
    };
  }

  if (type === "Condenser setup") {
    const bulb = buildSphereBulb(1.02, 0.94, 0.44, 2.82, 16);
    const height = 3.55;
    return {
      path: [
        [0.42, 0.12],
        ...bulb.slice(1),
        [0.28, 1.98],
        [0.28, height - 0.04],
        [0.31, height],
      ],
      radiusBase: 0.96,
      neckRadius: 0.28,
      height,
      levelFor: (fraction) => 0.16 + 1.66 * fraction,
      showMarks: false,
      isFlaskMarks: false,
      hasStopcock: false,
      hasCalibrationMark: false,
      hasBaseRing: true,
      hasCondenserJacket: true,
      isCeramic: false,
    };
  }

  // Standard Beaker, Test tube, and Graduated Cylinder
  const isThin = cap <= 100;
  const radiusBase = isThin ? 0.35 : 1;
  const height = isThin ? 2.92 : 2.22;
  return {
    path: [
      [radiusBase - 0.12, 0.07],
      [radiusBase - 0.04, 0.1],
      [radiusBase, 0.19],
      [radiusBase, height - 0.05],
      [radiusBase + 0.025, height],
    ],
    radiusBase,
    neckRadius: radiusBase,
    height,
    levelFor: (fraction) => 0.14 + (height - 0.24) * 0.9 * fraction,
    showMarks: true,
    isFlaskMarks: false,
    hasStopcock: false,
    hasCalibrationMark: false,
    hasBaseRing: false,
    isCeramic: false,
  };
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
    () => new THREE.Color(color).lerp(new THREE.Color("white"), 0.07).getStyle(),
    [color],
  );
  const solidColor = sediment(currentVessel);
  const stirRodRef = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    if (stirRodRef.current) stirRodRef.current.rotation.y = clock.elapsedTime * 6;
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
  const solidBottomRadius = Math.max(0.08, interpolateRadius(path, solidBottomY));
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
      {geom.hasBaseRing && (
        <Rim r={0.48} y={0.1} w={0.085} o={1} c="#b89872" />
      )}
      <Rim
        r={Math.max(0.1, geom.hasBaseRing ? 0.42 : path[0][0] + 0.03)}
        y={0.09}
        w={0.037}
        o={1}
        c={geom.isCeramic ? "#d4dce8" : "#acbedd"}
      />
      <Rim
        r={Math.max(0.1, path[0][0])}
        y={0.126}
        w={0.02}
        o={1}
      />
      {geom.isCeramic ? <CeramicShell path={path} /> : <Shell path={path} />}
      <Rim r={neckRadius + 0.02} y={height} w={0.042} c={rimColor} />
      <Rim r={neckRadius + 0.02} y={height + 0.026} w={0.022} />
      <Rim r={Math.max(0.08, neckRadius - 0.016)} y={height - 0.024} w={0.013} c="#8c9bb6" />
      {geom.hasCalibrationMark && geom.calibrationY && (
        <Rim r={neckRadius + 0.018} y={geom.calibrationY} w={0.012} o={6} c="#2563eb" />
      )}
      {geom.hasFrit && (
        <mesh position-y={0.58} renderOrder={5}>
          <cylinderGeometry args={[0.27, 0.27, 0.05, 32]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.65} />
        </mesh>
      )}
      {geom.hasSideArm && (
        <mesh position={[0.64, 2.55, 0]} rotation-z={Math.PI / 2} renderOrder={5}>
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
          <mesh position={[0.56, 2.26, 0]} rotation-z={Math.PI / 2} renderOrder={6}>
            <cylinderGeometry args={[0.055, 0.055, 0.28, 16]} />
            <meshStandardMaterial color="#60a5fa" roughness={0.3} />
          </mesh>
          <mesh position={[-0.56, 3.16, 0]} rotation-z={Math.PI / 2} renderOrder={6}>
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
        <mesh
          position-y={solidBottomY + sedimentThickness / 2}
          renderOrder={3}
        >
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

function Box({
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

const LabRack = React.memo(Rack);
const Bottles = React.memo(Props);
const VesselGlass = React.memo(Glass);

export type SceneProps = {
  items: Vessel[];
  sel: number;
  choose: (id: number) => void;
  move: (id: number, x: number, z: number) => void;
  fx: Cue | null;
  controls: React.MutableRefObject<OrbitControls | null>;
  labels: React.MutableRefObject<Record<number, HTMLButtonElement | null>>;
  mobile: boolean;
};

type DragState = {
  startX: number;
  startZ: number;
  id: number;
  object: THREE.Object3D;
};

function World({
  items,
  sel,
  choose,
  move,
  fx,
  controls,
  labels,
  mobile,
}: SceneProps) {
  const { camera, gl, size, invalidate } = useThree();
  const dragRef = useRef<DragState | null>(null);
  const projectedPoint = useMemo(() => new THREE.Vector3(), []);
  const hitPoint = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    const orbit = new OrbitControls(camera, gl.domElement);
    controls.current = orbit;
    orbit.addEventListener("change", () => invalidate());
    orbit.enablePan = false;
    orbit.minZoom = 0.54;
    orbit.maxZoom = 2.2;
    orbit.minPolarAngle = 0.38;
    orbit.maxPolarAngle = 1.35;
    orbit.target.set(0, 1.39, 0);
    orbit.update();
    orbit.saveState();
    invalidate();
    return () => orbit.dispose();
  }, [camera, gl, controls, invalidate]);

  useFrame(() => {
    controls.current?.update();
    for (const item of items) {
      const labelEl = labels.current[item.id];
      if (!labelEl) continue;
      const position =
        dragRef.current?.id === item.id ? dragRef.current.object.position : item;
      const projected = projectedPoint
        .set(position.x, 0, position.z)
        .project(camera);
      const left = ((1 + projected.x) * size.width) / 2 + "px";
      const top =
        ((1 - projected.y) * size.height) / 2 +
        getVesselSpec(item.type).labelOffset * camera.zoom +
        "px";
      if (labelEl.style.left !== left) labelEl.style.left = left;
      if (labelEl.style.top !== top) labelEl.style.top = top;
    }
  });

  const intersectGround = (event: ThreeEvent<PointerEvent>) =>
    event.ray.intersectPlane(GROUND_PLANE, hitPoint);

  const scale = Math.min(
    size.height / (mobile ? 7.8 : 8.25),
    size.width / 8.15,
  );

  return (
    <>
      <ambientLight intensity={1.8} />
      <directionalLight position={[-4, 7, 4]} intensity={2} />
      <gridHelper
        args={[60, 40, "white", "white"]}
        material-transparent={true}
        material-opacity={0.48}
      />
      <Box y={0.075} z={-5.8} w={40} d={1.72} h={0.16} c="#c2c6e3" />
      <LabRack />
      <Bottles />
      {items.map((item) => (
        <group
          key={item.id}
          position={[item.x, 0, item.z]}
          onPointerDown={(event) => {
            event.stopPropagation();
            if (!controls.current) return;
            const hit = intersectGround(event);
            if (!hit) return;
            controls.current.enabled = false;
            (event.target as Element)?.setPointerCapture?.(event.pointerId);
            dragRef.current = {
              startX: hit.x,
              startZ: hit.z,
              id: item.id,
              object: event.eventObject,
            };
            choose(item.id);
          }}
          onPointerMove={(event) => {
            const drag = dragRef.current;
            if (!drag || drag.id !== item.id) return;
            const hit = intersectGround(event);
            if (!hit) return;
            invalidate();
            event.eventObject.position.set(
              THREE.MathUtils.clamp(item.x + (hit.x - drag.startX), -3.45, 3.45),
              0,
              THREE.MathUtils.clamp(item.z + (hit.z - drag.startZ), -2, 3.25),
            );
          }}
          onPointerUp={(event) => {
            if (dragRef.current?.id !== item.id) return;
            invalidate();
            dragRef.current = null;
            controls.current!.enabled = true;
            const { x, z } = event.eventObject.position;
            event.eventObject.position.set(item.x, 0, item.z);
            (event.target as Element)?.releasePointerCapture?.(event.pointerId);
            if (Math.hypot(x - item.x, z - item.z) > 0.09) move(item.id, x, z);
          }}
          onPointerCancel={(event) => {
            if (dragRef.current?.id !== item.id) return;
            event.eventObject.position.set(item.x, 0, item.z);
            invalidate();
            dragRef.current = null;
            controls.current!.enabled = true;
          }}
        >
          <VesselGlass
            v={item}
            active={sel === item.id}
            fx={sel === item.id ? fx : null}
          />
        </group>
      ))}
      <Camera scale={scale} />
    </>
  );
}

function Camera({ scale }: { scale: number }) {
  const cam = useThree((state) => state.camera) as THREE.OrthographicCamera;
  const size = useThree((state) => state.size);
  useLayoutEffect(() => {
    cam.left = -size.width / (2 * scale);
    cam.right = -cam.left;
    cam.top = size.height / (2 * scale);
    cam.bottom = -cam.top;
    cam.updateProjectionMatrix();
  }, [scale, size, cam]);
  return null;
}

const Scene = React.memo(function Scene(props: SceneProps) {
  return (
    <Canvas
      frameloop={props.fx ? "always" : "demand"}
      orthographic
      camera={{ position: [0, 7.75, 15], near: 0.01, far: 100 }}
      dpr={[1, 1.75]}
      gl={{ antialias: true }}
    >
      <World {...props} />
    </Canvas>
  );
});

export default Scene;
