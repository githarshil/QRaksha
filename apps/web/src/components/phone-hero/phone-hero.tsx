"use client";

/**
 * Production PhoneHero component.
 *
 * Props:
 *  - autoRotate: slow idle float/rotation (+/-3 deg)
 *  - interactive: mouse-parallax tilt
 *  - reducedMotion: respects OS prefers-reduced-motion or explicit override
 *  - showCards: toggle the two floating glass AI agent cards
 *  - scanSpeed: multiplier for the glowing orange QR scan-line sweep
 *  - matchMode: renders the procedural burnt-orange + grain reference background
 *  - staticFrame: locks animations at the reference frame (for /dev/phone-match)
 *  - orbitControls: enables full 360-degree OrbitControls inspection
 *  - pose: optional pose/camera override
 */

import { Suspense, useEffect, useState } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { Environment, Lightformer, OrbitControls } from "@react-three/drei";
import { Bloom, EffectComposer, SMAA, ToneMapping } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import * as THREE from "three";

import { DEFAULT_POSE, type PhonePoseConfig } from "./constants";
import { MatchBackground } from "./match-background";
import { PhoneModel } from "./phone-model";

export interface PhoneHeroProps {
  autoRotate?: boolean;
  interactive?: boolean;
  reducedMotion?: boolean;
  showCards?: boolean;
  scanSpeed?: number;
  /** Recreates the reference background (near-black, burnt-orange glow, procedural grain). */
  matchMode?: boolean;
  /** Locks motion & scan line at the reference still frame. */
  staticFrame?: boolean;
  /** Enables interactive 360-degree camera orbit (for QA / inspection). */
  orbitControls?: boolean;
  /** Optional pose & camera overrides. */
  pose?: PhonePoseConfig;
  /** Optional className for outer container. */
  className?: string;
  /** Match-mode background tuning. */
  glowIntensity?: number;
  grainStrength?: number;
  /** Fallback poster image path for no-WebGL environments. */
  posterSrc?: string;
  onReady?: () => void;
}

function CameraRig({ pose, orbitControls }: { pose: PhonePoseConfig; orbitControls: boolean }) {
  const { camera } = useThree();

  useEffect(() => {
    if (orbitControls) return;
    camera.position.set(pose.cameraPosition[0], pose.cameraPosition[1], pose.cameraPosition[2]);
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = pose.fov;
      camera.updateProjectionMatrix();
    }
    camera.lookAt(pose.cameraTarget[0], pose.cameraTarget[1], pose.cameraTarget[2]);
  }, [camera, pose, orbitControls]);

  return null;
}

function detectWebGL(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext && (canvas.getContext("webgl2") || canvas.getContext("webgl")),
    );
  } catch {
    return false;
  }
}

export function PhoneHero({
  autoRotate = true,
  interactive = true,
  reducedMotion: reducedMotionProp,
  showCards = true,
  scanSpeed = 1.0,
  matchMode = false,
  staticFrame = false,
  orbitControls = false,
  pose = DEFAULT_POSE,
  className = "w-full h-full",
  glowIntensity = 1.0,
  grainStrength = 1.0,
  posterSrc = "/images/qraksha-phone-poster.png",
  onReady,
}: PhoneHeroProps) {
  const [prefersReduced, setPrefersReduced] = useState(false);
  const [webglAvailable, setWebglAvailable] = useState(true);

  useEffect(() => {
    setWebglAvailable(detectWebGL());
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPrefersReduced(mq.matches);
    const handler = (e: MediaQueryListEvent) => setPrefersReduced(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  const reducedMotion = reducedMotionProp ?? prefersReduced;

  if (!webglAvailable) {
    return (
      <div className={`relative flex items-center justify-center overflow-hidden ${className}`}>
        <img
          src={posterSrc}
          alt="QRaksha 3D smartphone showing Customer Pre-Pay Check QR scanner"
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden ${className}`}>
      <Canvas
        dpr={[1, 2]}
        gl={{
          alpha: !matchMode,
          antialias: false, // Handled by SMAA in EffectComposer
          powerPreference: "high-performance",
          preserveDrawingBuffer: true,
        }}
        camera={{
          fov: pose.fov,
          near: 0.1,
          far: 120,
          position: pose.cameraPosition,
        }}
        style={{ background: "transparent" }}
      >
        <CameraRig pose={pose} orbitControls={orbitControls} />

        {matchMode && (
          <MatchBackground glowIntensity={glowIntensity} grainStrength={grainStrength} />
        )}

        {/* Custom studio lighting: cooler soft key top-left + warm burnt-orange rim/under-light */}
        <ambientLight intensity={0.24} color="#fff2ea" />

        {/* Cool crisp key light from top-left for the signature titanium corner highlight */}
        <directionalLight position={[-12, 11, 10]} intensity={3.2} color="#eef4ff" />

        {/* Warm burnt-orange rim & under-light matching the bottom radial glow */}
        <pointLight
          position={[-8, -7, 6]}
          intensity={55}
          distance={34}
          decay={1.8}
          color="#ff5d24"
        />
        <pointLight
          position={[9, -6, 5]}
          intensity={45}
          distance={32}
          decay={1.8}
          color="#ff6a2e"
        />
        <directionalLight position={[6, -9, -4]} intensity={1.35} color="#ff581f" />

        {/* Custom procedural Environment with Lightformers (no stock HDRI colour cast) */}
        <Environment resolution={256} frames={1}>
          {/* Top-left bright cool studio strip for the sharp metallic corner glint */}
          <Lightformer
            form="rect"
            intensity={8.5}
            color="#f5f8ff"
            position={[-8.5, 6.2, 6.8]}
            rotation={[0.25, 0.85, 0.25]}
            scale={[5.5, 13, 1]}
          />
          {/* Subtle top edge sheen */}
          <Lightformer
            form="rect"
            intensity={2.2}
            color="#fff6f0"
            position={[0, 10, 4]}
            rotation={[Math.PI / 2.2, 0, 0]}
            scale={[14, 3, 1]}
          />
          {/* Warm burnt-orange bottom bounce lightformer */}
          <Lightformer
            form="ring"
            intensity={3.4}
            color="#ff5e24"
            position={[-3, -8, 5]}
            rotation={[-Math.PI / 2.5, 0, 0]}
            scale={14}
          />
          {/* Right warm-neutral fill for back camera rings when orbiting */}
          <Lightformer
            form="rect"
            intensity={1.8}
            color="#ffd9c4"
            position={[10, 2, -6]}
            rotation={[0, -Math.PI * 0.75, 0]}
            scale={[8, 12, 1]}
          />
        </Environment>

        <Suspense fallback={null}>
          <PhoneModel
            autoRotate={autoRotate}
            interactive={interactive}
            reducedMotion={reducedMotion}
            showCards={showCards}
            scanSpeed={scanSpeed}
            staticFrame={staticFrame}
            pose={pose}
            onReady={onReady}
          />
        </Suspense>

        {orbitControls && (
          <OrbitControls
            makeDefault
            target={pose.cameraTarget}
            enableDamping
            dampingFactor={0.07}
            minDistance={9}
            maxDistance={42}
          />
        )}

        {/* Post-processing: selective Bloom for scan line & borders, SMAA, ACES Filmic */}
        <EffectComposer multisampling={0}>
          <Bloom
            mipmapBlur
            luminanceThreshold={0.92}
            luminanceSmoothing={0.22}
            intensity={0.55}
            radius={0.62}
          />
          <SMAA />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        </EffectComposer>
      </Canvas>
    </div>
  );
}

export default PhoneHero;
