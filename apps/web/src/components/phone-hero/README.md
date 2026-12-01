# QRaksha 3D Smartphone Hero (`PhoneHero`)

Production real-time 3D smartphone asset, interactive hero scene, static optimized GLB (`qraksha-phone.glb`), poster PNG fallback, and `/dev/phone-match` visual calibration harness.

## Stack & Architecture

- **Renderer:** React Three Fiber v9 (`@react-three/fiber`), `@react-three/drei` v10, `three` (React 19 / Next.js 15 App Router)
- **Post-Processing:** `@react-three/postprocessing` + `postprocessing` (`Bloom` with selective HDR threshold `0.92`, `SMAA`, `ACES_FILMIC` tone mapping, triangular dithering in the match shader)
- **QR Generation:** `qrcode` generating a real scannable QR code (white on near-black) with fictional demo UPI data (`upi://pay?pa=chai.demo@okaxis&pn=DemoChai`)
- **Typography:** Self-hosted `Satoshi` (`--font-satoshi`) for titles and `Geist Mono` (`--font-geist-mono`) for technical labels, awaited via `document.fonts.ready` before 2× supersampled CanvasTexture rasterization (`1024 × 2224`, max anisotropy, sRGB)
- **Asset Optimization:** `GLTFExporter` + `@gltf-transform/core`, `@gltf-transform/extensions`, `@gltf-transform/functions`, `meshoptimizer` (`EXT_meshopt_compression`), and `sharp` (WebP texture compression)
- **Performance:** DPR capped at `[1, 2]`, live scene **17,902 triangles** (budget < 150k), lazy-loaded via `next/dynamic({ ssr: false })`, automatic WebGL fallback to `/images/qraksha-phone-poster.png`, full GPU geometry/material/texture disposal on unmount

## Usage

```tsx
import { PhoneHero } from "@/components/phone-hero";

export function HeroSection() {
  return (
    <div className="w-full h-[755px]">
      <PhoneHero autoRotate interactive showCards scanSpeed={1.0} />
    </div>
  );
}
```

### Props (`PhoneHeroProps`)

| Prop            | Type              | Default        | Description                                                                           |
| --------------- | ----------------- | -------------- | ------------------------------------------------------------------------------------- |
| `autoRotate`    | `boolean`         | `true`         | Slow idle float & ±3° rotation                                                        |
| `interactive`   | `boolean`         | `true`         | Smooth mouse-parallax tilt                                                            |
| `reducedMotion` | `boolean`         | OS preference  | Disables idle motion, parallax, float, and scan sweep                                 |
| `showCards`     | `boolean`         | `true`         | Renders floating `CardVision` & `CardContext` glass cards                             |
| `scanSpeed`     | `number`          | `1.0`          | Multiplier for the glowing orange QR scan-line loop                                   |
| `matchMode`     | `boolean`         | `false`        | Renders procedural burnt-orange glow + film grain background (transparent by default) |
| `staticFrame`   | `boolean`         | `false`        | Locks all animation at the reference calibration frame                                |
| `orbitControls` | `boolean`         | `false`        | Enables full 360° camera orbit inspection                                             |
| `pose`          | `PhonePoseConfig` | `DEFAULT_POSE` | Override phone position/rotation, camera position/target, and FOV                     |

## Tweaking Pose & Colours

All physical dimensions (`PHONE_DIMS`), hero camera/pose (`DEFAULT_POSE`), floating card placements (`FLOATING_CARDS`), and sampled colour tokens (`REF_COLORS`) live in:

- `apps/web/src/components/phone-hero/constants.ts`
- `apps/web/src/components/phone-hero/match-background.tsx` (GLSL glow lobe centers & colour ramp)
- `apps/web/src/components/phone-hero/screen-texture.ts` (2× supersampled UI layout)

## Re-running Visual Comparison & GLB Export

Start the web dev server (`npm run dev --workspace=apps/web` on port `3001`), then:

1. **Interactive match UI:** Open `http://localhost:3001/dev/phone-match` (supports reference opacity slider, side-by-side, `mix-blend-difference`, orbit 360°, and `Hero`/`Back`/`Bottom`/`Left`/`Closeup` presets).
2. **Automated screenshot + quantitative metrics:**
   ```bash
   node apps/web/scripts/capture-phone.mjs --out tmp/render.png --width 1092 --height 755 --fps
   node apps/web/scripts/compare-phone.mjs --compare tmp/render.png --out-diff tmp/diff.png
   ```
3. **Re-export & optimize `qraksha-phone.glb`:**
   ```bash
   node apps/web/scripts/capture-phone.mjs --url "http://localhost:3001/dev/phone-match?mode=render" --export-glb tmp/raw.glb
   node apps/web/scripts/optimize-glb.mjs tmp/raw.glb apps/web/public/models/qraksha-phone.glb
   ```

## Refinement Loop Scores (10 Rounds)

Measured on the 3D hero region (`y >= 215`, below the page-level headline) at `1092 × 755`:

| Round  |       SSIM | Pixel Diff (%) | Silhouette IoU (%) | Edge F1 (%) | Avg Colour ΔE | Key Changes                                                                                      |
| ------ | ---------: | -------------: | -----------------: | ----------: | ------------: | ------------------------------------------------------------------------------------------------ |
| 1      |     0.1851 |         34.28% |             67.90% |      45.75% |         20.27 | Initial build; discovered R3F material-key texture recompile bug                                 |
| 2      |     0.2448 |         14.12% |             71.91% |      76.56% |         17.05 | Fixed Screen/Card texture binding, lowered phone, shifted glow coral-orange                      |
| 3      |     0.2405 |         14.34% |             73.43% |      75.94% |         17.39 | Adjusted FOV/camera distance, moved cards up/left, tightened UI + QR density                     |
| 4      |     0.2162 |         18.41% |             64.43% |      74.69% |         27.99 | Locked top edge (~5 px); left glow lobe overshot upward                                          |
| 5      |     0.2540 |         14.41% |             78.15% |      78.12% |         23.93 | Pulled left glow down, brought camera closer (`z=18.2`), aligned right edge                      |
| 6      |     0.2433 |         15.51% |             75.79% |      78.57% |         26.16 | Locked phone perimeter (< 5 px), refined scan-line core & titanium rim                           |
| 7      |     0.2520 |         13.78% |         **78.68%** |  **81.34%** |         24.37 | Midpoint UI alignment, cards overlapping left bezel, peak edge precision 88.57%                  |
| 8      |     0.2527 |         14.91% |             76.18% |      76.69% |         19.60 | Calibrated background (`bg_top_left` ΔE 1.89), verified 17,902 triangles                         |
| 9      |     0.2481 |         14.31% |             73.84% |      76.05% |          7.50 | Tightened viewfinder height for orange CTA peek, deepened OLED blacks (`screen_dark_bg` ΔE 1.80) |
| **10** | **0.2492** |     **13.77%** |         **75.17%** |  **76.97%** |      **6.18** | Final `#f34f0b` CTA orange, `#032608` badge green, right glow & `CardContext` polish             |

### Final Colour ΔE Breakdown (Round 10)

- `screen_dark_bg`: **1.80** (`#27211e` vs `#241d1b`)
- `bg_top_left`: **2.07** (`#1f0706` vs `#1d0a08`)
- `viewfinder_dark_bg`: **4.37** (`#1c0d0a` vs `#1b1513`)
- `glow_mid_left`: **4.49** (`#f8805f` vs `#f5855d`)
- `glow_bottom_right`: **5.14** (`#f1d0c7` vs `#eec5b8`)
- `green_badge_bg`: **5.28** (`#032608` vs `#032007`)
- `glow_bottom_left`: **7.15** (`#f2c6ba` vs `#eed1c8`)
- `glow_mid_right`: **8.47** (`#f16e4d` vs `#f27f58`)

## Known Remaining Differences

1. **Uncorrelated stochastic grain:** The match-mode shader generates procedural high-frequency film grain in real time rather than copying the reference JPEG's static grain pattern, which places a natural floor on pixel-level SSIM (~0.25) and greyscale pixel diff (~13.8%) even when macro luminance and colour match within ΔE ~2–5.
2. **Real scannable fictional QR pattern:** The QR code is generated live from `DEMO_QR_PAYLOAD` (`upi://pay?pa=chai.demo@okaxis&pn=DemoChai`) rather than replicating the reference's exact QR bitmap module-for-module, contributing minor local pixel differences inside the QR square.
3. **Orange CTA button highlight:** Under `ACES_FILMIC` tone mapping + selective Bloom, the bottom orange CTA button lifts slightly warmer (`#ef6f28` vs `#f34f0b`) near the cropped bottom edge.

## Deliverables

- **Component:** `apps/web/src/components/phone-hero/index.tsx` (`PhoneHero`)
- **Match Harness:** `apps/web/src/app/dev/phone-match/page.tsx` (`/dev/phone-match`)
- **Static GLB:** `apps/web/public/models/qraksha-phone.glb` (named nodes: `Body`, `Screen`, `Glass`, `DynamicIsland`, `Buttons`, `CameraPlate`, `CardVision`, `CardContext`)
- **Poster PNG:** `apps/web/public/images/qraksha-phone-poster.png`
