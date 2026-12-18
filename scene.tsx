import { Motion } from "./motion";
import type { Cue } from "./effects";
import React, { useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { tint, sediment, type Vessel } from "./chemistry";
type Shape = [number, number][];
const frag = `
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
function Shell({
  path,
  color,
  order = 4,
}: {
  path: Shape;
  color?: string;
  order?: number;
}) {
  const geom = useMemo(
    () =>
      new T.LatheGeometry(
        path.map(([r, y]) => new T.Vector2(r, y)),
        96,
      ),
    [JSON.stringify(path)],
  );
  React.useEffect(() => () => geom.dispose(), [geom]);
  return (
    <mesh geometry={geom} renderOrder={order}>
      <shaderMaterial
        transparent
        depthWrite={false}
        uniforms={{
          dye: { value: new T.Color(color || "white").convertLinearToSRGB() },
          liquid: { value: color ? 1 : 0 },
        }}
        vertexShader="varying vec3 N;varying float h;void main(){N=normalMatrix*normal;h=position.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}"
        fragmentShader={frag}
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
function texture(draw: (c: CanvasRenderingContext2D) => void) {
  let a = document.createElement("canvas");
  a.width = a.height = 512;
  draw(a.getContext("2d")!);
  let tex = new T.CanvasTexture(a);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}
const shadow = texture((c) => {
  let g = c.createRadialGradient(256, 256, 0, 256, 256, 256);
  g.addColorStop(0, "#352c68aa");
  g.addColorStop(0.54, "#43358653");
  g.addColorStop(1, "#43358600");
  c.fillStyle = g;
  c.fillRect(0, 0, 512, 512);
});
function Shadow({ r }: { r: number }) {
  return (
    <mesh position={[0.19 * r, 0.008, 0.1]} rotation-x={-Math.PI / 2}>
      <planeGeometry args={[3.7 * r, 3 * r]} />
      <meshBasicMaterial map={shadow} transparent depthWrite={false} />
    </mesh>
  );
}
function Marks({ r, h, cap }: { r: number; h: number; cap: number }) {
  const map = useMemo(
    () =>
      texture((c) => {
        c.fillStyle = "#ffffff";
        c.font = "bold 36px Arial";
        c.shadowColor = "#395781";
        c.shadowBlur = 4;
        for (let i = 1; i <= 10; i++) {
          let y = 512 - i * 46;
          c.fillRect(80, y, i % 2 ? 50 : 95, 4);
          if (i % 2 === 0) c.fillText(String((i * cap) / 10), 190, y + 10);
        }
        c.fillText("mL", 320, 62);
      }),
    [cap],
  );
  React.useEffect(() => () => map.dispose(), [map]);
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
  v,
  active,
  fx,
}: {
  v: Vessel;
  active: boolean;
  fx: Cue | null;
}) {
  const flask = v.type === "Flask",
    thin = v.cap <= 100,
    r = flask ? 1.05 : thin ? 0.35 : 1,
    h = flask ? 3.25 : thin ? 2.92 : 2.22,
    neck = flask ? 0.37 : r;
  const path: Shape = flask
    ? [
        [0.84, 0.08],
        [0.98, 0.12],
        [1.05, 0.23],
        [1.045, 0.36],
        [1, 0.5],
        [0.42, 1.97],
        [0.37, 2.17],
        [0.37, h],
      ]
    : [
        [r - 0.12, 0.07],
        [r - 0.04, 0.1],
        [r, 0.19],
        [r, h - 0.05],
        [r + 0.025, h],
      ];
  const thickness =
    0.024 +
    Math.min(
      0.18,
      Object.entries(v.q).reduce(
        (sum, [id, n]) => sum + (id.endsWith("_s") ? n : 0),
        0,
      ) * 0.024,
    );
  const level =
    0.14 +
    (flask
      ? 1.91 * (1 - Math.pow(1 - v.ml / v.cap, 0.58))
      : ((h - 0.24) * 0.9 * v.ml) / v.cap);
  const radius = (y: number) =>
    flask ? Math.min(1, 0.96 - Math.max(0, y - 0.5) * 0.395) : r - 0.045;
  const color = tint(v),
    s = sediment(v),
    rod = useRef<T.Group>(null);
  useFrame(({ clock }) => {
    let t = clock.elapsedTime;
    if (rod.current) rod.current.rotation.y = t * 6;
  });
  return (
    <>
      <Shadow r={r} />
      {fx && (
        <Motion
          key={fx.id}
          fx={fx}
          color={color}
          h={h}
          r={r}
          level={level}
          surface={radius(level)}
          solid={s}
        />
      )}
      {active && (
        <>
          <Disc r={r + 0.27} y={0.019} c="#a185ff" opacity={0.28} />
          <Rim r={r + 0.26} y={0.03} w={0.023} o={1} c="#8358ff" />
        </>
      )}
      {(fx?.action === "Heat" || fx?.action === "Cool" || fx?.warm) && (
        <Disc
          r={r + 0.12}
          y={0.04}
          c={fx.action === "Cool" ? "#57d4ff" : "#ff8845"}
        />
      )}
      <Rim r={r - 0.055} y={0.09} w={0.037} o={1} c="#acbedd" />
      <Rim r={r - 0.04} y={0.126} w={0.02} o={1} />
      <Shell path={path} />
      <Rim r={neck + 0.02} y={h} w={0.042} c="#abbcd8" />
      <Rim r={neck + 0.02} y={h + 0.026} w={0.022} />
      <Rim r={neck - 0.016} y={h - 0.024} w={0.013} c="#8c9bb6" />
      {!flask && <Marks r={r} h={h - 0.24} cap={v.cap} />}
      {flask &&
        [0.46, 0.66, 0.9, 1.19, 1.56].map((y, i) => (
          <mesh key={i} position-y={y} renderOrder={6}>
            <cylinderGeometry
              args={[
                radius(y) + 0.041,
                radius(y) + 0.051,
                0.023,
                32,
                1,
                true,
                -0.8,
                i % 2 ? 0.26 : 0.44,
              ]}
            />
            <meshBasicMaterial transparent />
          </mesh>
        ))}
      {v.ml > 0 && (
        <>
          <Shell
            path={[
              [r - 0.1, 0.13],
              ...path
                .filter((a) => a[1] > 0.14 && a[1] < level)
                .map(([x, y]): [number, number] => [x - 0.045, y]),
              [radius(level), level],
            ]}
            color={color}
            order={2}
          />
          <Disc
            r={radius(level)}
            y={level}
            c={new T.Color(color).lerp(new T.Color("white"), 0.07).getStyle()}
          />
          <Rim r={radius(level)} y={level} w={0.014} c={color} />
        </>
      )}
      {s && (
        <mesh position-y={0.13 + thickness / 2} renderOrder={3}>
          <cylinderGeometry args={[r - 0.06, r - 0.12, thickness, 72]} />
          <meshBasicMaterial color={s} transparent />
        </mesh>
      )}
      {fx?.action === "Stir" && (
        <group ref={rod}>
          <mesh
            position={[0.11, h * 0.73, 0]}
            rotation-z={0.12}
            renderOrder={5}
          >
            <cylinderGeometry args={[0.04, 0.04, h * 1.25]} />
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
      {["#9057ed", "#22c8cd", "#ffc341", "#ff6b95", "#588cff"].map((c, i) => (
        <group key={i} position={[(i - 2) * 0.49, 0, 0]}>
          <Shell
            path={[
              [0.08, 0.17],
              [0.17, 0.29],
              [0.17, 1.77],
            ]}
          />
          <Rim r={0.18} y={1.77} c="#a4b3ce" />
          <mesh position-y={0.73}>
            <cylinderGeometry args={[0.154, 0.154, 1 + (i % 3) * 0.14, 32]} />
            <meshStandardMaterial color={c} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
function Props() {
  return (
    <group position={[2.76, 0.17, -6.18]} scale={0.8}>
      {["#975232", "#eaeafb", "#b57535"].map((c, i) => (
        <group
          key={i}
          position={[(i - 1) * 0.91, 0, (i % 2) * 0.23]}
          scale-y={i === 1 ? 1.23 : 1}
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
                ].map((a) => new T.Vector2(...a)),
                48,
              ]}
            />
            <meshStandardMaterial color={c} roughness={0.24} />
          </mesh>
          {[0.7, 1.49, 0.87].map((y, j) => (
            <mesh key={y} position-y={y}>
              <cylinderGeometry
                args={
                  j === 1
                    ? [0.24, 0.24, 0.26, 40]
                    : [
                        j === 2 ? 0.399 : 0.394,
                        j === 2 ? 0.399 : 0.394,
                        j ? 0.085 : 0.61,
                        48,
                      ]
                }
              />
              <meshStandardMaterial
                color={["white", "#444365", "#9992d4"][j]}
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
export type Props3D = {
  items: Vessel[];
  sel: number;
  choose: (id: number) => void;
  move: (id: number, x: number, z: number) => void;
  fx: Cue | null;
  controls: React.MutableRefObject<OrbitControls | null>;
  labels: React.MutableRefObject<Record<number, HTMLButtonElement | null>>;
  mobile: boolean;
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
}: Props3D) {
  const { camera, gl, size, invalidate } = useThree();
  const drag = useRef<any>(null);
  React.useEffect(() => {
    const o = new OrbitControls(camera, gl.domElement);
    controls.current = o;
    o.addEventListener("change", () => invalidate());
    o.enablePan = false;
    o.minZoom = 0.54;
    o.maxZoom = 2.2;
    o.minPolarAngle = 0.38;
    o.maxPolarAngle = 1.35;
    o.target.set(0, 1.39, 0);
    o.update();
    o.saveState();
    invalidate();
    return () => o.dispose();
  }, [camera]);
  const point = useMemo(() => new T.Vector3(), []);
  useFrame(() => {
    controls.current?.update();
    for (let v of items) {
      let el = labels.current[v.id];
      if (!el) continue;
      const position =
        drag.current?.id === v.id ? drag.current.object.position : v;
      const p = point.set(position.x, 0, position.z).project(camera);
      const left = ((1 + p.x) * size.width) / 2 + "px";
      const top =
        ((1 - p.y) * size.height) / 2 +
        (v.cap <= 100 ? 21 : 43) * camera.zoom +
        "px";
      if (el.style.left !== left) el.style.left = left;
      if (el.style.top !== top) el.style.top = top;
    }
  });
  const plane = new T.Plane(new T.Vector3(0, 1, 0), 0);
  const pos = (e: any) => e.ray.intersectPlane(plane, new T.Vector3());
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
      {items.map((v) => (
        <group
          key={v.id}
          position={[v.x, 0, v.z]}
          onPointerDown={(e) => {
            e.stopPropagation();
            if (!controls.current) return;
            controls.current.enabled = false;
            (e.target as Element)?.setPointerCapture?.(e.pointerId);
            drag.current = { p: pos(e), id: v.id, object: e.eventObject };
            choose(v.id);
          }}
          onPointerMove={(e) => {
            let d = drag.current;
            if (!d || d.id !== v.id) return;
            invalidate();
            let delta = pos(e).sub(d.p);
            e.eventObject.position.set(
              T.MathUtils.clamp(v.x + delta.x, -3.45, 3.45),
              0,
              T.MathUtils.clamp(v.z + delta.z, -2, 3.25),
            );
          }}
          onPointerUp={(e) => {
            if (drag.current?.id !== v.id) return;
            invalidate();
            drag.current = null;
            controls.current!.enabled = true;
            let { x, z } = e.eventObject.position;
            e.eventObject.position.set(v.x, 0, v.z);
            (e.target as Element)?.releasePointerCapture?.(e.pointerId);
            if (Math.hypot(x - v.x, z - v.z) > 0.09) move(v.id, x, z);
          }}
          onPointerCancel={(e) => {
            if (drag.current?.id !== v.id) return;
            e.eventObject.position.set(v.x, 0, v.z);
            invalidate();
            drag.current = null;
            controls.current!.enabled = true;
          }}
        >
          <VesselGlass
            v={v}
            active={sel === v.id}
            fx={sel === v.id ? fx : null}
          />
        </group>
      ))}
      <Camera scale={scale} />
    </>
  );
}
function Camera({ scale }: { scale: number }) {
  const cam = useThree((s) => s.camera) as T.OrthographicCamera;
  const size = useThree((s) => s.size);
  React.useLayoutEffect(() => {
    cam.left = -size.width / (2 * scale);
    cam.right = -cam.left;
    cam.top = size.height / (2 * scale);
    cam.bottom = -cam.top;
    cam.updateProjectionMatrix();
  }, [scale, size, cam]);
  return null;
}
const Scene = React.memo(function Scene(props: Props3D) {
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
