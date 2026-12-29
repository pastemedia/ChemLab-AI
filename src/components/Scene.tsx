import React, { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import {
  Canvas,
  useFrame,
  useThree,
  type ThreeEvent,
} from "@react-three/fiber";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { Vessel } from "../chemistry.ts";
import { getVesselSpec } from "../equipment.ts";
import type { Cue } from "../effects.ts";
import { Bottles, Box, LabRack } from "./scene/LabProps.tsx";
import { VesselGlass } from "./scene/VesselGlass.tsx";

const GROUND_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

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
        dragRef.current?.id === item.id
          ? dragRef.current.object.position
          : item;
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
          rotation={[0, item.rotation || 0, 0]}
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
              THREE.MathUtils.clamp(
                item.x + (hit.x - drag.startX),
                -3.45,
                3.45,
              ),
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
