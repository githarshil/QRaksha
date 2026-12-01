/**
 * Physical dimensions, pose/camera parameters, and sampled reference colours
 * for the QRaksha 3D PhoneHero asset.
 *
 * Coordinate scale: 1 scene unit = 10 mm (so 146.6 mm = 14.66 units).
 * This keeps near/far clip planes, shadows, and bloom thresholds well-behaved.
 */

export const MM = 0.1; // 1 mm in scene units

export const PHONE_DIMS = {
  /** Total height: 146.6 mm */
  height: 146.6 * MM,
  /** Total width: 70.6 mm */
  width: 70.6 * MM,
  /** Total thickness: 8.25 mm */
  depth: 8.25 * MM,
  /** Outer body corner radius: ~10.8 mm */
  cornerRadius: 10.8 * MM,
  /** Black bezel width around display: ~1.45 mm */
  bezelWidth: 1.45 * MM,
  /** Frame edge bevel size */
  bevelSize: 0.72 * MM,
  bevelThickness: 0.65 * MM,
  bevelSegments: 5,
  /** Screen dimensions (inset by bezel + frame lip) */
  screenWidth: (70.6 - 3.3) * MM,
  screenHeight: (146.6 - 3.3) * MM,
  screenCornerRadius: 9.15 * MM,
  /** Dynamic Island pill dimensions */
  islandWidth: 18.2 * MM,
  islandHeight: 5.2 * MM,
  islandTopOffset: 3.6 * MM,
  /** Camera plateau on back */
  cameraPlateSize: 35.5 * MM,
  cameraPlateRadius: 7.5 * MM,
  cameraPlateHeight: 2.2 * MM,
  lensOuterRadius: 7.2 * MM,
  lensHeight: 1.8 * MM,
} as const;

export interface PhonePoseConfig {
  /** Phone group position [x, y, z] in scene units */
  position: [number, number, number];
  /** Phone group Euler rotation [x, y, z] in degrees */
  rotationDeg: [number, number, number];
  /** Camera position [x, y, z] in scene units */
  cameraPosition: [number, number, number];
  /** Camera lookAt target [x, y, z] in scene units */
  cameraTarget: [number, number, number];
  /** Perspective FOV in degrees */
  fov: number;
}

/**
 * Hero pose calibrated against the 1092x755 reference image.
 * Refined iteratively during the /dev/phone-match comparison rounds.
 */
export const DEFAULT_POSE: PhonePoseConfig = {
  position: [0.88, -5.42, 0.0],
  rotationDeg: [-27.2, 20.8, 19.0],
  cameraPosition: [0.0, 0.15, 17.6],
  cameraTarget: [0.0, -0.35, 0.0],
  fov: 38.5,
};

export interface CardPlacement {
  position: [number, number, number];
  width: number;
  height: number;
  floatAmp: number;
  floatPeriod: number;
  floatPhase: number;
}

/**
 * Floating glass cards positioned in the phone's local space so they
 * naturally tilt into the phone's plane and sit 18-26 mm in front of the screen.
 */
export const FLOATING_CARDS: { vision: CardPlacement; context: CardPlacement } = {
  vision: {
    position: [-4.42, 2.38, 1.55],
    width: 2.54,
    height: 0.82,
    floatAmp: 0.28, // ~2.8 mm
    floatPeriod: 4.8,
    floatPhase: 0.0,
  },
  context: {
    position: [-4.26, 1.16, 1.85],
    width: 2.86,
    height: 0.82,
    floatAmp: 0.3, // ~3.0 mm
    floatPeriod: 5.6,
    floatPhase: 1.8,
  },
};

/**
 * Sampled reference palette (hex + RGB).
 * Updated from quantitative sampling of phone-reference.jpg.
 */
export const REF_COLORS = {
  // Background & glow
  bgTop: "#130604",
  bgMid: "#2b0c06",
  glowDeep: "#a82b0e",
  glowMid: "#e85426",
  glowHot: "#f7c2a3",
  // Titanium body
  titaniumBase: "#3c3a3f",
  titaniumDark: "#1c1b1e",
  antennaSeam: "#0e0d0f",
  backGlass: "#1e1c1f",
  // Screen UI
  screenBg: "#0d0908",
  screenCardBg: "#120c0a",
  textPrimary: "#f5f1ec",
  textSecondary: "#9b8e84",
  textCream: "#e6dcd2",
  accentOrange: "#eb5e28",
  accentOrangeBright: "#ff7235",
  accentOrangeDim: "#8f4324",
  accentGreen: "#2be077",
  accentGreenBg: "#0c2b1a",
  // Floating cards
  cardFill: "#1a100c",
  cardBorder: "#e8632b",
} as const;

/** Fictional demo UPI payload for the scannable QR code (no real VPAs or merchants). */
export const DEMO_QR_PAYLOAD = "upi://pay?pa=chai.demo@okaxis&pn=DemoChai";
