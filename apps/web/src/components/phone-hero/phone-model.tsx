"use client";

/**
 * Photorealistic 3D smartphone assembly with named hierarchy:
 *   Body, Screen, Glass, DynamicIsland, Buttons, CameraPlate, CardVision, CardContext
 *
 * Supports live animation (idle float/rotation, mouse-parallax tilt, sweeping orange
 * laser scan line, independent floating glass cards, prefers-reduced-motion) as well
 * as static frame rendering for quantitative match comparison and GLB export.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

import {
  DEFAULT_POSE,
  FLOATING_CARDS,
  MM,
  PHONE_DIMS,
  REF_COLORS,
  type PhonePoseConfig,
} from "./constants";
import { createFloatingCardTexture } from "./card-texture";
import {
  createBrushedTitaniumMaps,
  createCameraPlateGeometry,
  createCapsuleButtonGeometry,
  createCurvedCoverGlassGeometry,
  createFrostedGlassRoughnessMap,
  createPillShape,
  createRoundedPlaneGeometry,
  createTitaniumBodyGeometry,
} from "./phone-geometry";
import { createScreenCanvasTexture, VIEWFINDER_UV_BOUNDS } from "./screen-texture";

export interface PhoneModelProps {
  autoRotate: boolean;
  interactive: boolean;
  reducedMotion: boolean;
  showCards: boolean;
  scanSpeed: number;
  staticFrame?: boolean;
  pose?: PhonePoseConfig;
  onReady?: () => void;
}

declare global {
  interface Window {
    __PHONE_HERO_READY__?: boolean;
    __PHONE_HERO_TRIANGLES__?: number;
    __EXPORT_PHONE_GLB__?: () => Promise<string>;
  }
}

const DEG2RAD = Math.PI / 180;

export function PhoneModel({
  autoRotate,
  interactive,
  reducedMotion,
  showCards,
  scanSpeed,
  staticFrame = false,
  pose = DEFAULT_POSE,
  onReady,
}: PhoneModelProps) {
  const { gl, pointer } = useThree();
  const rootRef = useRef<THREE.Group>(null);
  const scanLineRef = useRef<THREE.Group>(null);
  const cardVisionRef = useRef<THREE.Group>(null);
  const cardContextRef = useRef<THREE.Group>(null);
  const speakerInstancedRef = useRef<THREE.InstancedMesh>(null);

  const [screenTex, setScreenTex] = useState<THREE.CanvasTexture | null>(null);
  const [visionTex, setVisionTex] = useState<THREE.CanvasTexture | null>(null);
  const [contextTex, setContextTex] = useState<THREE.CanvasTexture | null>(null);

  // Build procedural geometries & material maps once and dispose cleanly on unmount
  const resources = useMemo(() => {
    const bodyGeo = createTitaniumBodyGeometry();
    const bezelGeo = createRoundedPlaneGeometry(
      PHONE_DIMS.width - 1.6 * MM,
      PHONE_DIMS.height - 1.6 * MM,
      PHONE_DIMS.cornerRadius - 0.8 * MM,
      28,
    );
    const screenGeo = createRoundedPlaneGeometry(
      PHONE_DIMS.screenWidth,
      PHONE_DIMS.screenHeight,
      PHONE_DIMS.screenCornerRadius,
      28,
    );
    const glassGeo = createCurvedCoverGlassGeometry(
      PHONE_DIMS.width - 1.3 * MM,
      PHONE_DIMS.height - 1.3 * MM,
      PHONE_DIMS.cornerRadius - 0.65 * MM,
    );
    const backGlassGeo = createRoundedPlaneGeometry(
      PHONE_DIMS.width - 1.9 * MM,
      PHONE_DIMS.height - 1.9 * MM,
      PHONE_DIMS.cornerRadius - 0.95 * MM,
      24,
    );
    const islandShape = createPillShape(PHONE_DIMS.islandWidth, PHONE_DIMS.islandHeight);
    const islandGeo = new THREE.ShapeGeometry(islandShape, 20);

    // Recessed capsule buttons (left: action, vol+, vol-; right: power)
    const actionBtnGeo = createCapsuleButtonGeometry(6.8 * MM, 2.2 * MM, 0.72 * MM);
    const volBtnGeo = createCapsuleButtonGeometry(11.6 * MM, 2.2 * MM, 0.72 * MM);
    const powerBtnGeo = createCapsuleButtonGeometry(16.0 * MM, 2.2 * MM, 0.72 * MM);

    // Bottom USB-C pill cutout + speaker/mic hole cylinder
    const usbcGeo = new THREE.ShapeGeometry(createPillShape(9.0 * MM, 3.1 * MM), 16);
    const speakerHoleGeo = new THREE.CylinderGeometry(0.45 * MM, 0.45 * MM, 0.35 * MM, 12);

    // Camera plateau & lenses (back)
    const cameraPlateGeo = createCameraPlateGeometry();
    const lensRingGeo = new THREE.CylinderGeometry(
      PHONE_DIMS.lensOuterRadius,
      PHONE_DIMS.lensOuterRadius * 1.03,
      PHONE_DIMS.lensHeight,
      36,
    );
    const lensGlassGeo = new THREE.CircleGeometry(PHONE_DIMS.lensOuterRadius * 0.82, 32);
    const lensCoreGeo = new THREE.CircleGeometry(PHONE_DIMS.lensOuterRadius * 0.36, 24);

    // Floating cards rounded geometry (layered glass: back frost + front crisp UI)
    const visionCardGeo = createRoundedPlaneGeometry(
      FLOATING_CARDS.vision.width,
      FLOATING_CARDS.vision.height,
      0.16,
      16,
    );
    const contextCardGeo = createRoundedPlaneGeometry(
      FLOATING_CARDS.context.width,
      FLOATING_CARDS.context.height,
      0.16,
      16,
    );

    const { roughnessMap: titaniumRoughMap, bumpMap: titaniumBumpMap } =
      createBrushedTitaniumMaps();
    const frostedRoughMap = createFrostedGlassRoughnessMap();

    return {
      bodyGeo,
      bezelGeo,
      screenGeo,
      glassGeo,
      backGlassGeo,
      islandGeo,
      actionBtnGeo,
      volBtnGeo,
      powerBtnGeo,
      usbcGeo,
      speakerHoleGeo,
      cameraPlateGeo,
      lensRingGeo,
      lensGlassGeo,
      lensCoreGeo,
      visionCardGeo,
      contextCardGeo,
      titaniumRoughMap,
      titaniumBumpMap,
      frostedRoughMap,
    };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(resources).forEach((res) => {
        if ("dispose" in res && typeof res.dispose === "function") {
          res.dispose();
        }
      });
    };
  }, [resources]);

  // Populate instanced speaker (6 right) and microphone (4 left) holes on bottom edge
  useEffect(() => {
    const inst = speakerInstancedRef.current;
    if (!inst) return;
    const dummy = new THREE.Object3D();
    const holeXs = [
      // Left mic array
      -17.5 * MM,
      -15.2 * MM,
      -12.9 * MM,
      -10.6 * MM,
      // Right speaker array
      10.6 * MM,
      12.9 * MM,
      15.2 * MM,
      17.5 * MM,
      19.8 * MM,
      22.1 * MM,
    ];
    holeXs.forEach((x, idx) => {
      dummy.position.set(x, -PHONE_DIMS.height / 2 + 0.05 * MM, 0);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
  }, []);

  // Generate 2x CanvasTextures after webfonts load
  useEffect(() => {
    let cancelled = false;
    const maxAniso = gl.capabilities.getMaxAnisotropy();

    Promise.all([
      createScreenCanvasTexture({
        bakeScanLine: false,
        maxAnisotropy: maxAniso,
      }),
      createFloatingCardTexture("vision", maxAniso),
      createFloatingCardTexture("context", maxAniso),
    ]).then(([sTex, vTex, cTex]) => {
      if (cancelled) {
        sTex.dispose();
        vTex.dispose();
        cTex.dispose();
        return;
      }
      setScreenTex(sTex);
      setVisionTex(vTex);
      setContextTex(cTex);
    });

    return () => {
      cancelled = true;
    };
  }, [gl]);

  // Dispose async CanvasTextures on unmount
  useEffect(() => {
    return () => {
      screenTex?.dispose();
    };
  }, [screenTex]);

  useEffect(() => {
    return () => {
      visionTex?.dispose();
    };
  }, [visionTex]);

  useEffect(() => {
    return () => {
      contextTex?.dispose();
    };
  }, [contextTex]);

  // Mark ready & expose GLB exporter + triangle counter for automated verification/export
  useEffect(() => {
    if (!screenTex || !visionTex || !contextTex || !rootRef.current) return;

    // Count scene triangles
    let tris = 0;
    rootRef.current.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const g = obj.geometry;
        const count = obj instanceof THREE.InstancedMesh ? obj.count : 1;
        if (g.index) tris += (g.index.count / 3) * count;
        else if (g.attributes.position) tris += (g.attributes.position.count / 3) * count;
      }
    });
    window.__PHONE_HERO_TRIANGLES__ = Math.round(tris);
    window.__PHONE_HERO_READY__ = true;
    onReady?.();

    // Register GLB exporter that bakes the still scan line into Screen texture before exporting
    window.__EXPORT_PHONE_GLB__ = async () => {
      const { GLTFExporter } = await import("three/examples/jsm/exporters/GLTFExporter.js");
      const root = rootRef.current;
      if (!root) throw new Error("Phone root not mounted");

      // Clone root at neutral origin pose for clean static asset export
      const bakedScreenTex = await createScreenCanvasTexture({
        bakeScanLine: true,
        scanLineProgress: 0.52,
        maxAnisotropy: 16,
      });

      const exportGroup = root.clone(true);
      exportGroup.position.set(0, 0, 0);
      exportGroup.rotation.set(0, 0, 0);
      exportGroup.scale.set(1, 1, 1);

      // Swap Screen material map to the baked scan line texture & remove dynamic scan overlay
      const scanOverlay = exportGroup.getObjectByName("ScanLineOverlay");
      if (scanOverlay && scanOverlay.parent) {
        scanOverlay.parent.remove(scanOverlay);
      }

      const screenNode = exportGroup.getObjectByName("Screen");
      if (screenNode instanceof THREE.Mesh) {
        const clonedMat = new THREE.MeshStandardMaterial({
          map: bakedScreenTex,
          emissive: new THREE.Color("#ffffff"),
          emissiveMap: bakedScreenTex,
          emissiveIntensity: 1.0,
          roughness: 0.25,
          metalness: 0.0,
        });
        screenNode.material = clonedMat;
      }

      const exporter = new GLTFExporter();
      const glbBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
        exporter.parse(
          exportGroup,
          (result) => {
            if (result instanceof ArrayBuffer) resolve(result);
            else reject(new Error("Expected binary GLB ArrayBuffer"));
          },
          (err) => reject(err),
          { binary: true },
        );
      });

      bakedScreenTex.dispose();

      // Convert ArrayBuffer to base64
      const bytes = new Uint8Array(glbBuffer);
      let binary = "";
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
      }
      return btoa(binary);
    };

    return () => {
      window.__PHONE_HERO_READY__ = false;
    };
  }, [screenTex, visionTex, contextTex, onReady]);

  // Live animation loop: idle float/rotation, mouse parallax, scan line sweep, floating cards
  useFrame((state) => {
    const t = state.clock.getElapsedTime();
    const root = rootRef.current;

    const baseRotX = pose.rotationDeg[0] * DEG2RAD;
    const baseRotY = pose.rotationDeg[1] * DEG2RAD;
    const baseRotZ = pose.rotationDeg[2] * DEG2RAD;

    if (root) {
      if (staticFrame || reducedMotion) {
        root.position.set(pose.position[0], pose.position[1], pose.position[2]);
        root.rotation.set(baseRotX, baseRotY, baseRotZ);
      } else {
        // Gentle idle float & +/-3 deg rotation
        const idleY = autoRotate ? Math.sin(t * 0.65) * 0.14 : 0;
        const idleRotY = autoRotate ? Math.sin(t * 0.45) * (3.0 * DEG2RAD) : 0;
        const idleRotX = autoRotate ? Math.cos(t * 0.38) * (1.8 * DEG2RAD) : 0;

        // Smooth mouse-parallax tilt when interactive
        const targetParallaxY = interactive ? pointer.x * (6.5 * DEG2RAD) : 0;
        const targetParallaxX = interactive ? -pointer.y * (4.5 * DEG2RAD) : 0;

        root.position.x = THREE.MathUtils.lerp(root.position.x, pose.position[0], 0.08);
        root.position.y = THREE.MathUtils.lerp(root.position.y, pose.position[1] + idleY, 0.08);
        root.position.z = THREE.MathUtils.lerp(root.position.z, pose.position[2], 0.08);

        root.rotation.x = THREE.MathUtils.lerp(
          root.rotation.x,
          baseRotX + idleRotX + targetParallaxX,
          0.07,
        );
        root.rotation.y = THREE.MathUtils.lerp(
          root.rotation.y,
          baseRotY + idleRotY + targetParallaxY,
          0.07,
        );
        root.rotation.z = THREE.MathUtils.lerp(root.rotation.z, baseRotZ, 0.07);
      }
    }

    // Sweeping orange laser scan line over the QR code
    if (scanLineRef.current) {
      const topY = PHONE_DIMS.screenHeight * (0.5 - VIEWFINDER_UV_BOUNDS.topYFrac);
      const bottomY = PHONE_DIMS.screenHeight * (0.5 - VIEWFINDER_UV_BOUNDS.bottomYFrac);
      const frac =
        staticFrame || reducedMotion
          ? (VIEWFINDER_UV_BOUNDS.defaultScanYFrac - VIEWFINDER_UV_BOUNDS.topYFrac) /
            (VIEWFINDER_UV_BOUNDS.bottomYFrac - VIEWFINDER_UV_BOUNDS.topYFrac)
          : 0.5 - 0.46 * Math.cos(t * scanSpeed * 1.45);
      scanLineRef.current.position.y = THREE.MathUtils.lerp(topY, bottomY, frac);
    }

    // Independent floating glass cards (+/-3 mm, 4-6 s period)
    if (cardVisionRef.current) {
      const cfg = FLOATING_CARDS.vision;
      const dz =
        staticFrame || reducedMotion
          ? 0
          : Math.sin((t * Math.PI * 2) / cfg.floatPeriod + cfg.floatPhase) * cfg.floatAmp;
      const dy =
        staticFrame || reducedMotion
          ? 0
          : Math.cos((t * Math.PI * 2) / cfg.floatPeriod + cfg.floatPhase) * (cfg.floatAmp * 0.45);
      cardVisionRef.current.position.set(
        cfg.position[0],
        cfg.position[1] + dy,
        cfg.position[2] + dz,
      );
    }
    if (cardContextRef.current) {
      const cfg = FLOATING_CARDS.context;
      const dz =
        staticFrame || reducedMotion
          ? 0
          : Math.sin((t * Math.PI * 2) / cfg.floatPeriod + cfg.floatPhase) * cfg.floatAmp;
      const dy =
        staticFrame || reducedMotion
          ? 0
          : Math.cos((t * Math.PI * 2) / cfg.floatPeriod + cfg.floatPhase) * (cfg.floatAmp * 0.45);
      cardContextRef.current.position.set(
        cfg.position[0],
        cfg.position[1] + dy,
        cfg.position[2] + dz,
      );
    }
  });

  const halfD = PHONE_DIMS.depth / 2;
  const halfW = PHONE_DIMS.width / 2;
  const halfH = PHONE_DIMS.height / 2;

  // Dynamic Island vertical center (aligned with status bar)
  const islandY =
    PHONE_DIMS.screenHeight / 2 - PHONE_DIMS.islandTopOffset - PHONE_DIMS.islandHeight / 2;
  const scanLineWidth =
    PHONE_DIMS.screenWidth * (VIEWFINDER_UV_BOUNDS.rightU - VIEWFINDER_UV_BOUNDS.leftU);

  // Camera lens triangle coordinates on back plateau
  const plateCenterX = halfW - PHONE_DIMS.cameraPlateSize / 2 - 4.2 * MM;
  const plateCenterY = halfH - PHONE_DIMS.cameraPlateSize / 2 - 4.2 * MM;
  const lensOffsets: [number, number][] = [
    [-7.8 * MM, 7.8 * MM],
    [-7.8 * MM, -7.8 * MM],
    [7.8 * MM, 0.0],
  ];

  return (
    <group
      ref={rootRef}
      name="PhoneRoot"
      position={pose.position}
      rotation={[
        pose.rotationDeg[0] * DEG2RAD,
        pose.rotationDeg[1] * DEG2RAD,
        pose.rotationDeg[2] * DEG2RAD,
      ]}
    >
      {/* ==================== BODY (Titanium frame + bezel + back + ports) ==================== */}
      <group name="Body">
        {/* Flat-sided brushed graphite-titanium chassis */}
        <mesh geometry={resources.bodyGeo} castShadow receiveShadow>
          <meshPhysicalMaterial
            color={REF_COLORS.titaniumBase}
            metalness={0.96}
            roughness={0.27}
            roughnessMap={resources.titaniumRoughMap}
            bumpMap={resources.titaniumBumpMap}
            bumpScale={0.008}
            anisotropy={0.55}
            anisotropyRotation={Math.PI / 2}
            clearcoat={0.35}
            clearcoatRoughness={0.25}
            envMapIntensity={2.15}
          />
        </mesh>

        {/* Fine matte antenna band seams on left & right titanium rails */}
        {[
          [-halfW - 0.01 * MM, halfH - 13.5 * MM],
          [-halfW - 0.01 * MM, -halfH + 14.5 * MM],
          [halfW + 0.01 * MM, halfH - 13.5 * MM],
          [halfW + 0.01 * MM, -halfH + 14.5 * MM],
        ].map(([x, y], idx) => (
          <mesh key={`seam-${idx}`} position={[x, y, 0]}>
            <boxGeometry args={[0.14 * MM, 1.5 * MM, PHONE_DIMS.depth - 1.3 * MM]} />
            <meshStandardMaterial color={REF_COLORS.antennaSeam} roughness={0.65} metalness={0.2} />
          </mesh>
        ))}

        {/* Matte-black display bezel ring */}
        <mesh geometry={resources.bezelGeo} position={[0, 0, halfD + 0.03 * MM]}>
          <meshStandardMaterial color="#050404" roughness={0.22} metalness={0.1} />
        </mesh>

        {/* Frosted matte back glass */}
        <mesh
          geometry={resources.backGlassGeo}
          position={[0, 0, -halfD - 0.03 * MM]}
          rotation={[0, Math.PI, 0]}
        >
          <meshPhysicalMaterial
            color={REF_COLORS.backGlass}
            metalness={0.15}
            roughness={0.58}
            roughnessMap={resources.frostedRoughMap}
            clearcoat={0.18}
            clearcoatRoughness={0.55}
            envMapIntensity={0.85}
          />
        </mesh>

        {/* Bottom USB-C recessed cutout + metallic inner rim */}
        <group position={[0, -halfH - 0.01 * MM, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <mesh geometry={resources.usbcGeo}>
            <meshStandardMaterial color="#050506" roughness={0.8} metalness={0.2} />
          </mesh>
          <mesh position={[0, 0, 0.06 * MM]}>
            <boxGeometry args={[5.8 * MM, 0.8 * MM, 0.25 * MM]} />
            <meshStandardMaterial color="#2a292d" roughness={0.4} metalness={0.85} />
          </mesh>
        </group>

        {/* Instanced bottom speaker & microphone hole arrays */}
        <instancedMesh ref={speakerInstancedRef} args={[resources.speakerHoleGeo, undefined, 10]}>
          <meshStandardMaterial color="#040405" roughness={0.9} metalness={0.1} />
        </instancedMesh>
      </group>

      {/* ==================== SCREEN (2x CanvasTexture OLED + animated scan line) ==================== */}
      <mesh name="Screen" geometry={resources.screenGeo} position={[0, 0, halfD + 0.09 * MM]}>
        {screenTex ? (
          <meshStandardMaterial
            key="screen-tex-ready"
            map={screenTex}
            emissive="#ffffff"
            emissiveMap={screenTex}
            emissiveIntensity={0.94}
            roughness={0.22}
            metalness={0.0}
            toneMapped={false}
          />
        ) : (
          <meshStandardMaterial key="screen-tex-loading" color="#0d0908" roughness={0.3} />
        )}
      </mesh>

      {/* Live glowing orange horizontal scan line sweeping across QR */}
      <group ref={scanLineRef} name="ScanLineOverlay" position={[0, -0.35, halfD + 0.14 * MM]}>
        {/* Wide soft orange bloom halo */}
        <mesh>
          <planeGeometry args={[scanLineWidth, 0.42]} />
          <meshBasicMaterial
            color="#ff5a18"
            transparent
            opacity={0.24}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
        {/* Inner glowing beam */}
        <mesh position={[0, 0, 0.01 * MM]}>
          <planeGeometry args={[scanLineWidth, 0.12]} />
          <meshBasicMaterial
            color="#ff7830"
            transparent
            opacity={0.58}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
        {/* Hot HDR laser core (triggers selective Bloom) */}
        <mesh position={[0, 0, 0.02 * MM]}>
          <planeGeometry args={[scanLineWidth * 0.96, 0.024]} />
          <meshBasicMaterial color={new THREE.Color(2.25, 0.72, 0.22)} toneMapped={false} />
        </mesh>
      </group>

      {/* ==================== DYNAMIC ISLAND (Pure black pill + right camera glint) ==================== */}
      <group name="DynamicIsland" position={[0, islandY, halfD + 0.16 * MM]}>
        <mesh geometry={resources.islandGeo}>
          <meshStandardMaterial color="#020202" roughness={0.18} metalness={0.1} />
        </mesh>
        {/* Front camera dark sapphire lens ring */}
        <mesh position={[PHONE_DIMS.islandWidth * 0.28, 0, 0.02 * MM]}>
          <circleGeometry args={[1.35 * MM, 20]} />
          <meshPhysicalMaterial
            color="#0b1324"
            metalness={0.3}
            roughness={0.08}
            clearcoat={1}
            envMapIntensity={2.0}
          />
        </mesh>
        {/* Tiny specular lens glint dot */}
        <mesh position={[PHONE_DIMS.islandWidth * 0.295, 0.32 * MM, 0.04 * MM]}>
          <circleGeometry args={[0.38 * MM, 12]} />
          <meshBasicMaterial color="#7aa8d8" transparent opacity={0.65} />
        </mesh>
      </group>

      {/* ==================== COVER GLASS (Curved edge-to-edge clearcoat) ==================== */}
      <mesh name="Glass" geometry={resources.glassGeo} position={[0, 0, halfD + 0.26 * MM]}>
        <meshPhysicalMaterial
          color="#100d0c"
          transparent
          opacity={0.028}
          roughness={0.05}
          metalness={0.0}
          clearcoat={1.0}
          clearcoatRoughness={0.05}
          reflectivity={0.65}
          envMapIntensity={0.7}
          depthWrite={false}
        />
      </mesh>

      {/* ==================== BUTTONS (Left: Action, Vol+, Vol- | Right: Power) ==================== */}
      <group name="Buttons">
        {/* Action button (left upper) */}
        <mesh
          geometry={resources.actionBtnGeo}
          position={[-halfW - 0.52 * MM, halfH - 33.0 * MM, 0]}
        >
          <meshPhysicalMaterial
            color="#2b292c"
            metalness={0.95}
            roughness={0.3}
            clearcoat={0.25}
            envMapIntensity={1.6}
          />
        </mesh>
        {/* Volume Up (left) */}
        <mesh geometry={resources.volBtnGeo} position={[-halfW - 0.52 * MM, halfH - 47.5 * MM, 0]}>
          <meshPhysicalMaterial
            color="#2b292c"
            metalness={0.95}
            roughness={0.3}
            clearcoat={0.25}
            envMapIntensity={1.6}
          />
        </mesh>
        {/* Volume Down (left) */}
        <mesh geometry={resources.volBtnGeo} position={[-halfW - 0.52 * MM, halfH - 62.5 * MM, 0]}>
          <meshPhysicalMaterial
            color="#2b292c"
            metalness={0.95}
            roughness={0.3}
            clearcoat={0.25}
            envMapIntensity={1.6}
          />
        </mesh>
        {/* Power / Side button (right) */}
        <mesh geometry={resources.powerBtnGeo} position={[halfW - 0.12 * MM, halfH - 49.0 * MM, 0]}>
          <meshPhysicalMaterial
            color="#2b292c"
            metalness={0.95}
            roughness={0.3}
            clearcoat={0.25}
            envMapIntensity={1.6}
          />
        </mesh>
      </group>

      {/* ==================== CAMERA PLATE (Back raised plateau + 3 lenses + flash + LiDAR) ==================== */}
      <group
        name="CameraPlate"
        position={[plateCenterX, plateCenterY, -halfD - PHONE_DIMS.cameraPlateHeight]}
      >
        <mesh geometry={resources.cameraPlateGeo}>
          <meshPhysicalMaterial
            color="#232126"
            metalness={0.25}
            roughness={0.28}
            clearcoat={0.85}
            clearcoatRoughness={0.12}
            envMapIntensity={1.2}
          />
        </mesh>

        {/* Three sapphire-ring lenses */}
        {lensOffsets.map(([lx, ly], idx) => (
          <group key={`lens-${idx}`} position={[lx, ly, -PHONE_DIMS.lensHeight * 0.45]}>
            {/* Titanium/sapphire outer bezel ring */}
            <mesh geometry={resources.lensRingGeo} rotation={[Math.PI / 2, 0, 0]}>
              <meshPhysicalMaterial
                color="#2c2a30"
                metalness={0.95}
                roughness={0.22}
                clearcoat={0.6}
                envMapIntensity={1.8}
              />
            </mesh>
            {/* Dark optical glass */}
            <mesh
              geometry={resources.lensGlassGeo}
              position={[0, 0, -PHONE_DIMS.lensHeight * 0.52]}
              rotation={[0, Math.PI, 0]}
            >
              <meshPhysicalMaterial
                color="#090c14"
                metalness={0.2}
                roughness={0.05}
                clearcoat={1.0}
                clearcoatRoughness={0.04}
                envMapIntensity={2.2}
              />
            </mesh>
            {/* Inner sapphire blue/violet aperture reflection */}
            <mesh
              geometry={resources.lensCoreGeo}
              position={[0, 0, -PHONE_DIMS.lensHeight * 0.55]}
              rotation={[0, Math.PI, 0]}
            >
              <meshPhysicalMaterial
                color="#142342"
                metalness={0.6}
                roughness={0.1}
                clearcoat={1.0}
                envMapIntensity={2.5}
              />
            </mesh>
          </group>
        ))}

        {/* Warm True-Tone LED Flash */}
        <mesh position={[7.8 * MM, 9.8 * MM, -0.05 * MM]} rotation={[0, Math.PI, 0]}>
          <circleGeometry args={[2.5 * MM, 20]} />
          <meshStandardMaterial
            color="#f5dfbe"
            emissive="#ffd9a8"
            emissiveIntensity={0.2}
            roughness={0.3}
          />
        </mesh>

        {/* LiDAR scanner dot */}
        <mesh position={[7.8 * MM, -9.8 * MM, -0.05 * MM]} rotation={[0, Math.PI, 0]}>
          <circleGeometry args={[2.3 * MM, 20]} />
          <meshStandardMaterial color="#0b0b0e" roughness={0.18} metalness={0.4} />
        </mesh>
      </group>

      {/* ==================== FLOATING GLASS CARDS ==================== */}
      {showCards && (
        <>
          <group ref={cardVisionRef} name="CardVision" position={FLOATING_CARDS.vision.position}>
            {/* Subtle layered frosted glass backing for parallax depth */}
            <mesh geometry={resources.visionCardGeo} position={[0, 0, -0.05]}>
              <meshPhysicalMaterial
                color="#1c0f0a"
                transparent
                opacity={0.42}
                roughness={0.28}
                metalness={0.05}
                clearcoat={0.7}
                depthWrite={false}
              />
            </mesh>
            {/* Crisp front glass card UI */}
            <mesh geometry={resources.visionCardGeo} renderOrder={20}>
              {visionTex ? (
                <meshBasicMaterial
                  key="vision-tex-ready"
                  map={visionTex}
                  transparent
                  opacity={0.97}
                  toneMapped={false}
                  depthWrite={false}
                />
              ) : (
                <meshBasicMaterial
                  key="vision-tex-loading"
                  color="#1a100c"
                  transparent
                  opacity={0.85}
                />
              )}
            </mesh>
          </group>

          <group ref={cardContextRef} name="CardContext" position={FLOATING_CARDS.context.position}>
            <mesh geometry={resources.contextCardGeo} position={[0, 0, -0.05]}>
              <meshPhysicalMaterial
                color="#1c0f0a"
                transparent
                opacity={0.42}
                roughness={0.28}
                metalness={0.05}
                clearcoat={0.7}
                depthWrite={false}
              />
            </mesh>
            <mesh geometry={resources.contextCardGeo} renderOrder={21}>
              {contextTex ? (
                <meshBasicMaterial
                  key="context-tex-ready"
                  map={contextTex}
                  transparent
                  opacity={0.97}
                  toneMapped={false}
                  depthWrite={false}
                />
              ) : (
                <meshBasicMaterial
                  key="context-tex-loading"
                  color="#1a100c"
                  transparent
                  opacity={0.85}
                />
              )}
            </mesh>
          </group>
        </>
      )}
    </group>
  );
}
