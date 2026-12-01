"use client";

/**
 * /dev/phone-match — Visual calibration & comparison harness for PhoneHero.
 *
 * Features:
 *  - Exact reference viewport (1092 x 755 px)
 *  - Reference overlay with opacity slider
 *  - Side-by-side comparison mode
 *  - Difference-blend mode (mix-blend-difference)
 *  - Orbit 360° inspection + camera presets (Hero, Back, Bottom, Left Edge, QR Close-up)
 *  - Clean capture mode via ?mode=render (and ?preset=back|bottom|left|closeup)
 */

import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";

import { DEFAULT_POSE, PhoneHero, type PhonePoseConfig } from "@/components/phone-hero";

type ViewMode = "overlay" | "side-by-side" | "difference";
type CameraPreset = "hero" | "back" | "bottom" | "left" | "closeup";

const REF_W = 1092;
const REF_H = 755;

const CAMERA_PRESETS: Record<CameraPreset, PhonePoseConfig> = {
  hero: DEFAULT_POSE,
  back: {
    position: [0, 0, 0],
    rotationDeg: [8, 155, -6],
    cameraPosition: [0, 0.5, 22],
    cameraTarget: [0, 0, 0],
    fov: 34,
  },
  bottom: {
    position: [0, 0.5, 0],
    rotationDeg: [-68, 12, 8],
    cameraPosition: [0, -2, 16],
    cameraTarget: [0, -4.5, 0],
    fov: 34,
  },
  left: {
    position: [0, 0, 0],
    rotationDeg: [-8, 76, 4],
    cameraPosition: [0, 0, 20],
    cameraTarget: [0, 0, 0],
    fov: 34,
  },
  closeup: {
    position: [0, -0.3, 0],
    rotationDeg: [-8, 10, 6],
    cameraPosition: [0, 0, 12.2],
    cameraTarget: [0, -0.4, 0],
    fov: 32,
  },
};

function PhoneMatchInner() {
  const searchParams = useSearchParams();
  const modeParam = searchParams.get("mode");
  const presetParam = (searchParams.get("preset") as CameraPreset | null) ?? "hero";
  const transparentParam = searchParams.get("transparent") === "1";

  const [viewMode, setViewMode] = useState<ViewMode>("overlay");
  const [overlayOpacity, setOverlayOpacity] = useState(0);
  const [orbit, setOrbit] = useState(false);
  const [preset, setPreset] = useState<CameraPreset>(
    presetParam in CAMERA_PRESETS ? presetParam : "hero",
  );
  const [showCards, setShowCards] = useState(true);
  const [liveMotion, setLiveMotion] = useState(false);

  const activePose = useMemo(() => CAMERA_PRESETS[preset] ?? DEFAULT_POSE, [preset]);

  // Clean 1092x755 capture mode for automated Playwright comparison & poster export
  if (modeParam === "render") {
    return (
      <div
        className="fixed inset-0 z-[9999] bg-black overflow-hidden"
        style={{ width: REF_W, height: REF_H }}
      >
        <PhoneHero
          autoRotate={false}
          interactive={false}
          reducedMotion={true}
          showCards={preset === "hero"}
          scanSpeed={1.0}
          matchMode={!transparentParam}
          staticFrame={true}
          orbitControls={false}
          pose={activePose}
          className="w-full h-full"
        />
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[9999] bg-[#090707] text-neutral-100 overflow-auto p-4 font-mono text-xs">
      {/* Control toolbar */}
      <div className="max-w-[2220px] mx-auto mb-4 flex flex-wrap items-center gap-3 bg-neutral-900/90 border border-neutral-800 rounded-lg px-4 py-2.5">
        <span className="font-bold text-orange-400 tracking-wide">
          PHONE-MATCH ({REF_W}×{REF_H})
        </span>

        <div className="flex items-center gap-1 bg-neutral-950 rounded p-0.5 border border-neutral-800">
          {(["overlay", "side-by-side", "difference"] as ViewMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setViewMode(m)}
              className={`px-2.5 py-1 rounded capitalize ${
                viewMode === m ? "bg-orange-600 text-white" : "text-neutral-400 hover:text-white"
              }`}
            >
              {m}
            </button>
          ))}
        </div>

        {viewMode === "overlay" && (
          <label className="flex items-center gap-2 text-neutral-300">
            <span>Ref Opacity: {Math.round(overlayOpacity * 100)}%</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={overlayOpacity}
              onChange={(e) => setOverlayOpacity(Number(e.target.value))}
              className="w-32 accent-orange-500"
            />
          </label>
        )}

        <div className="flex items-center gap-1 bg-neutral-950 rounded p-0.5 border border-neutral-800">
          {(Object.keys(CAMERA_PRESETS) as CameraPreset[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => {
                setPreset(p);
                setOrbit(false);
              }}
              className={`px-2 py-1 rounded capitalize ${
                preset === p ? "bg-neutral-700 text-white" : "text-neutral-400 hover:text-white"
              }`}
            >
              {p}
            </button>
          ))}
        </div>

        <label className="flex items-center gap-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={orbit}
            onChange={(e) => setOrbit(e.target.checked)}
            className="accent-orange-500"
          />
          <span>Orbit 360°</span>
        </label>

        <label className="flex items-center gap-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={showCards}
            onChange={(e) => setShowCards(e.target.checked)}
            className="accent-orange-500"
          />
          <span>Cards</span>
        </label>

        <label className="flex items-center gap-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={liveMotion}
            onChange={(e) => setLiveMotion(e.target.checked)}
            className="accent-orange-500"
          />
          <span>Live Motion</span>
        </label>
      </div>

      {/* Viewport stage */}
      <div className="flex flex-wrap gap-4 justify-center items-start">
        <div
          className="relative border border-neutral-800 bg-black overflow-hidden shrink-0"
          style={{ width: REF_W, height: REF_H }}
        >
          <PhoneHero
            autoRotate={liveMotion}
            interactive={liveMotion}
            reducedMotion={!liveMotion}
            showCards={showCards}
            scanSpeed={1.0}
            matchMode={true}
            staticFrame={!liveMotion}
            orbitControls={orbit}
            pose={activePose}
            className="w-full h-full"
          />

          {viewMode === "overlay" && overlayOpacity > 0 && (
            <img
              src="/dev/phone-reference.jpg"
              alt="Reference overlay"
              className="pointer-events-none absolute inset-0 w-full h-full object-cover"
              style={{ opacity: overlayOpacity }}
            />
          )}

          {viewMode === "difference" && (
            <img
              src="/dev/phone-reference.jpg"
              alt="Reference difference blend"
              className="pointer-events-none absolute inset-0 w-full h-full object-cover mix-blend-difference"
            />
          )}
        </div>

        {viewMode === "side-by-side" && (
          <div
            className="relative border border-neutral-800 bg-black overflow-hidden shrink-0"
            style={{ width: REF_W, height: REF_H }}
          >
            <img
              src="/dev/phone-reference.jpg"
              alt="Reference side-by-side"
              className="w-full h-full object-cover"
            />
          </div>
        )}
      </div>
    </div>
  );
}

export default function PhoneMatchPage() {
  return (
    <Suspense fallback={<div className="fixed inset-0 bg-black" />}>
      <PhoneMatchInner />
    </Suspense>
  );
}
