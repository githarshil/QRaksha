"use client";

import dynamic from "next/dynamic";

import type { PhoneHeroProps } from "./phone-hero";

export type { PhoneHeroProps } from "./phone-hero";
export { DEFAULT_POSE, FLOATING_CARDS, PHONE_DIMS, REF_COLORS } from "./constants";
export type { PhonePoseConfig } from "./constants";

/**
 * Lazy-loaded PhoneHero component (SSR disabled, WebGL loaded on demand).
 * Displays the rendered poster PNG fallback while the 3D bundle initializes.
 */
export const PhoneHero = dynamic<PhoneHeroProps>(
  () => import("./phone-hero").then((mod) => mod.PhoneHero),
  {
    ssr: false,
    loading: () => (
      <div className="relative w-full h-full flex items-center justify-center overflow-hidden">
        <img
          src="/images/qraksha-phone-poster.png"
          alt="QRaksha 3D smartphone preview"
          className="w-full h-full object-cover opacity-90"
        />
      </div>
    ),
  },
);

export default PhoneHero;
