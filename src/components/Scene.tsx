import React, { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { tint, sediment, type Vessel } from "../chemistry.ts";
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

function Glass({
  v: currentVessel,
  active,
  fx,
}: {
  v: Vessel;
  active: boolean;
  fx: Cue | null;
}) {
  const isFlask = currentVessel.type === "Flask";
  const isThin = currentVessel.cap <= 100;
  const radiusBase = isFlask ? 1.05 : isThin ? 0.35 : 1;
  const height = isFlask ? 3.25 : isThin ? 2.92 : 2.22;
  const neckRadius = isFlask ? 0.37 : radiusBase;

  const path: Shape = isFlask
    ? [
        [0.84, 0.08],
        [0.98, 0.12],
        [1.05, 0.23],
        [1.045, 0.36],
        [1, 0.5],
        [0.42, 1.97],
        [0.37, 2.17],
        [0.37, height],
      ]
    : [
        [radiusBase - 0.12, 0.07],
        [radiusBase - 0.04, 0.1],
        [radiusBase, 0.19],
        [radiusBase, height - 0.05],
        [radiusBase + 0.025, height],
      ];

  const sedimentThickness =
    0.024 +
    Math.min(
      0.18,
      Object.entries(currentVessel.q).reduce(
        (sum, [id, amount]) => sum + (id.endsWith("_s") ? amount : 0),
        0,
      ) * 0.024,
    );

  const level =
    0.14 +
    (isFlask
      ? 1.91 * (1 - Math.pow(1 - currentVessel.ml / currentVessel.cap, 0.58))
      : ((height - 0.24) * 0.9 * currentVessel.ml) / currentVessel.cap);

  const radiusAt = (y: number) =>
    isFlask
      ? Math.min(1, 0.96 - Math.max(0, y - 0.5) * 0.395)
      : radiusBase - 0.045;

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
      <Rim r={radiusBase - 0.055} y={0.09} w={0.037} o={1} c="#acbedd" />
      <Rim r={radiusBase - 0.04} y={0.126} w={0.02} o={1} />
      <Shell path={path} />
      <Rim r={neckRadius + 0.02} y={height} w={0.042} c="#abbcd8" />
      <Rim r={neckRadius + 0.02} y={height + 0.026} w={0.022} />
      <Rim r={neckRadius - 0.016} y={height - 0.024} w={0.013} c="#8c9bb6" />
      {!isFlask && (
        <Marks r={radiusBase} h={height - 0.24} cap={currentVessel.cap} />
      )}
      {isFlask &&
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
              [radiusBase - 0.1, 0.13],
              ...path
                .filter((point) => point[1] > 0.14 && point[1] < level)
                .map(([radius, y]): [number, number] => [radius - 0.045, y]),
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
        <mesh position-y={0.13 + sedimentThickness / 2} renderOrder={3}>
          <cylinderGeometry
            args={[radiusBase - 0.06, radiusBase - 0.12, sedimentThickness, 72]}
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
        (item.cap <= 100 ? 21 : 43) * camera.zoom +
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
