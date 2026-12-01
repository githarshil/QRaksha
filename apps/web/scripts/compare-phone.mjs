/**
 * Quantitative image comparison and reference measurement utility for PhoneHero.
 * Uses `sharp` to compute:
 *  - Downscaled greyscale SSIM (structural similarity) on the phone/hero region (y >= 230)
 *  - Downscaled greyscale MAE / pixel diff (%)
 *  - Silhouette edge overlap (IoU of dark phone + card foreground mask vs reference)
 *  - Sampled CIELAB Delta-E (dE76) for key colours (bg, glow, frame, orange, green)
 *  - Visual difference heatmap PNG for fast debugging
 *
 * Usage:
 *   node apps/web/scripts/compare-phone.mjs --analyze
 *   node apps/web/scripts/compare-phone.mjs --compare <render.png> [--out-diff <diff.png>]
 */

import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const REF_PATH = path.resolve("apps/web/public/dev/phone-reference.jpg");

// Region below the page-level headline ("Know the QR is real before you pay.")
// In the 1092x755 reference, the headline sits in y = [28..190].
const SCENE_TOP_Y = 215;

// --- Colour conversion helpers (sRGB -> XYZ -> CIELAB -> dE76) ---
function srgbToLinear(c) {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

function rgbToLab(r, g, b) {
  const rl = srgbToLinear(r);
  const gl = srgbToLinear(g);
  const bl = srgbToLinear(b);

  const x = (rl * 0.4124564 + gl * 0.3575761 + bl * 0.1804375) / 0.95047;
  const y = (rl * 0.2126729 + gl * 0.7151522 + bl * 0.072175) / 1.0;
  const z = (rl * 0.0193339 + gl * 0.119192 + bl * 0.9503041) / 1.08883;

  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);

  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function deltaE(rgb1, rgb2) {
  const [L1, a1, b1] = rgbToLab(rgb1[0], rgb1[1], rgb1[2]);
  const [L2, a2, b2] = rgbToLab(rgb2[0], rgb2[1], rgb2[2]);
  return Math.sqrt((L1 - L2) ** 2 + (a1 - a2) ** 2 + (b1 - b2) ** 2);
}

function rgbToHex(r, g, b) {
  return (
    "#" +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0"))
      .join("")
  );
}

function samplePatch(data, width, height, cx, cy, radius = 4) {
  let r = 0;
  let g = 0;
  let b = 0;
  let count = 0;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const x = Math.max(0, Math.min(width - 1, Math.round(cx + dx)));
      const y = Math.max(0, Math.min(height - 1, Math.round(cy + dy)));
      const idx = (y * width + x) * 3;
      r += data[idx];
      g += data[idx + 1];
      b += data[idx + 2];
      count++;
    }
  }
  return [r / count, g / count, b / count];
}

// Compute SSIM on two single-channel greyscale Float32Arrays
function computeSSIM(a, b, w, h) {
  const win = 8;
  const C1 = (0.01 * 255) ** 2;
  const C2 = (0.03 * 255) ** 2;
  let sum = 0;
  let blocks = 0;

  for (let y = 0; y <= h - win; y += 4) {
    for (let x = 0; x <= w - win; x += 4) {
      let muA = 0;
      let muB = 0;
      const n = win * win;
      for (let dy = 0; dy < win; dy++) {
        for (let dx = 0; dx < win; dx++) {
          const i = (y + dy) * w + (x + dx);
          muA += a[i];
          muB += b[i];
        }
      }
      muA /= n;
      muB /= n;

      let varA = 0;
      let varB = 0;
      let cov = 0;
      for (let dy = 0; dy < win; dy++) {
        for (let dx = 0; dx < win; dx++) {
          const i = (y + dy) * w + (x + dx);
          const da = a[i] - muA;
          const db = b[i] - muB;
          varA += da * da;
          varB += db * db;
          cov += da * db;
        }
      }
      varA /= n - 1;
      varB /= n - 1;
      cov /= n - 1;

      const ssim =
        ((2 * muA * muB + C1) * (2 * cov + C2)) /
        ((muA * muA + muB * muB + C1) * (varA + varB + C2));
      sum += ssim;
      blocks++;
    }
  }
  return sum / Math.max(1, blocks);
}

// Sobel edge magnitude on greyscale array
function sobelEdges(grey, w, h) {
  const out = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const tl = grey[(y - 1) * w + (x - 1)];
      const t = grey[(y - 1) * w + x];
      const tr = grey[(y - 1) * w + (x + 1)];
      const l = grey[y * w + (x - 1)];
      const r = grey[y * w + (x + 1)];
      const bl = grey[(y + 1) * w + (x - 1)];
      const b = grey[(y + 1) * w + x];
      const br = grey[(y + 1) * w + (x + 1)];
      const gx = -tl + tr - 2 * l + 2 * r - bl + br;
      const gy = -tl - 2 * t - tr + bl + 2 * b + br;
      out[y * w + x] = Math.sqrt(gx * gx + gy * gy);
    }
  }
  return out;
}

// Dilate a binary mask by radius pixels for tolerant edge overlap
function dilateMask(mask, w, h, radius = 2) {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue;
      for (let dy = -radius; dy <= radius; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -radius; dx <= radius; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          out[ny * w + nx] = 1;
        }
      }
    }
  }
  return out;
}

// Foreground phone+cards mask: inside the lower half where the glow is bright orange/cream
// or top where dark, distinguish phone+cards from background using colour/luminance heuristic
// plus Sobel edge IoU.
function computePhoneSilhouetteMask(rgb, w, h) {
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 3;
      const r = rgb[idx];
      const g = rgb[idx + 1];
      const b = rgb[idx + 2];
      // Background glow is strongly warm red/orange/peach (r > 90 && r - b > 35),
      // while phone screen/body/cards are mostly dark neutral (r < 85) or white QR/text or green badge.
      // Upper background is very dark warm brown (r < 40, g < 18, b < 12).
      const isWarmGlowBg = r > 110 && r - b > 45 && g < r * 0.85;
      const isBrightPeachBg = r > 180 && g > 120 && b > 95 && r - b > 20;
      const isUpperDarkBg = y < Math.floor(h * 0.14) && r < 45 && g < 25 && b < 20;
      if (!isWarmGlowBg && !isBrightPeachBg && !isUpperDarkBg) {
        // Restrict to approximate phone + cards region x in [0.16..0.84]
        const nx = x / w;
        if (nx > 0.16 && nx < 0.85) {
          mask[y * w + x] = 1;
        }
      }
    }
  }
  return mask;
}

const SAMPLE_POINTS = [
  { name: "bg_top_left", x: 100, y: 240, r: 10 },
  { name: "glow_mid_left", x: 130, y: 520, r: 12 },
  { name: "glow_bottom_left", x: 140, y: 690, r: 12 },
  { name: "glow_mid_right", x: 960, y: 580, r: 12 },
  { name: "glow_bottom_right", x: 940, y: 695, r: 12 },
  { name: "screen_dark_bg", x: 560, y: 405, r: 8 },
  { name: "viewfinder_dark_bg", x: 430, y: 530, r: 6 },
  { name: "orange_cta_peek", x: 745, y: 696, r: 4 },
  { name: "green_badge_bg", x: 575, y: 676, r: 4 },
];

async function analyzeReference() {
  const meta = await sharp(REF_PATH).metadata();
  const { data, info } = await sharp(REF_PATH).raw().toBuffer({ resolveWithObject: true });

  console.log(`Reference dimensions: ${info.width} x ${info.height} (channels: ${info.channels})`);
  console.log("\nSampled colours from reference:");
  for (const pt of SAMPLE_POINTS) {
    const rgb = samplePatch(data, info.width, info.height, pt.x, pt.y, pt.r);
    console.log(
      `  ${pt.name.padEnd(22)} (${pt.x},${pt.y}): rgb(${rgb.map((v) => Math.round(v)).join(", ")})  ${rgbToHex(...rgb)}`
    );
  }

  // Find phone top-left, top-right, left-edge, right-edge coordinates by scanning rows
  console.log("\nHorizontal edge scan of phone silhouette (y from 250 to 740):");
  for (let y = 260; y <= 740; y += 30) {
    let minX = -1;
    let maxX = -1;
    for (let x = 220; x < 920; x++) {
      const idx = (y * info.width + x) * 3;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      // Look for metallic/screen pixels that break away from warm dark or warm orange background
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const isBgDark = r < 45 && g < 16 && b < 10;
      const isBgOrange = r > 115 && r - b > 45;
      if (!isBgDark && !isBgOrange && lum > 10) {
        if (minX === -1) minX = x;
        maxX = x;
      }
    }
    console.log(`  y=${String(y).padStart(3)}: x=[${minX}, ${maxX}] (width=${maxX - minX})`);
  }
}

async function compareRender(renderPath, diffOutPath) {
  const refMeta = await sharp(REF_PATH).metadata();
  const W = refMeta.width;
  const H = refMeta.height;
  const sceneH = H - SCENE_TOP_Y;

  // Load full-size RGB buffers for both (cropped to scene region y >= SCENE_TOP_Y)
  const refFull = await sharp(REF_PATH).resize(W, H).removeAlpha().raw().toBuffer();
  const renFull = await sharp(renderPath).resize(W, H).removeAlpha().raw().toBuffer();

  // Downscaled greyscale (quarter resolution) for SSIM & pixel diff on scene region
  const dw = Math.round(W / 2);
  const dh = Math.round(sceneH / 2);

  const refCropGreyBuf = await sharp(REF_PATH)
    .extract({ left: 0, top: SCENE_TOP_Y, width: W, height: sceneH })
    .resize(dw, dh)
    .greyscale()
    .raw()
    .toBuffer();

  const renCropGreyBuf = await sharp(renFull, { raw: { width: W, height: H, channels: 3 } })
    .extract({ left: 0, top: SCENE_TOP_Y, width: W, height: sceneH })
    .resize(dw, dh)
    .greyscale()
    .raw()
    .toBuffer();

  const refGrey = Float32Array.from(refCropGreyBuf);
  const renGrey = Float32Array.from(renCropGreyBuf);

  const ssim = computeSSIM(refGrey, renGrey, dw, dh);

  let absDiffSum = 0;
  for (let i = 0; i < refGrey.length; i++) {
    absDiffSum += Math.abs(refGrey[i] - renGrey[i]);
  }
  const pixelDiffPct = (absDiffSum / (refGrey.length * 255)) * 100;

  // Edge overlap (Sobel edges thresholded, dilated by 3px at half-res = 6px tolerance)
  const refEdges = sobelEdges(refGrey, dw, dh);
  const renEdges = sobelEdges(renGrey, dw, dh);
  const refEdgeBin = new Uint8Array(dw * dh);
  const renEdgeBin = new Uint8Array(dw * dh);
  const EDGE_THRESH = 65;
  for (let i = 0; i < dw * dh; i++) {
    if (refEdges[i] > EDGE_THRESH) refEdgeBin[i] = 1;
    if (renEdges[i] > EDGE_THRESH) renEdgeBin[i] = 1;
  }
  const refDil = dilateMask(refEdgeBin, dw, dh, 3);
  const renDil = dilateMask(renEdgeBin, dw, dh, 3);
  let refEdgeMatched = 0;
  let refEdgeTotal = 0;
  let renEdgeMatched = 0;
  let renEdgeTotal = 0;
  for (let i = 0; i < dw * dh; i++) {
    if (refEdgeBin[i]) {
      refEdgeTotal++;
      if (renDil[i]) refEdgeMatched++;
    }
    if (renEdgeBin[i]) {
      renEdgeTotal++;
      if (refDil[i]) renEdgeMatched++;
    }
  }
  const edgePrecision = renEdgeMatched / Math.max(1, renEdgeTotal);
  const edgeRecall = refEdgeMatched / Math.max(1, refEdgeTotal);
  const edgeF1 = (2 * edgePrecision * edgeRecall) / Math.max(1e-6, edgePrecision + edgeRecall);

  // Silhouette IoU on scene region (downscaled RGB)
  const refCropRgb = await sharp(REF_PATH)
    .extract({ left: 0, top: SCENE_TOP_Y, width: W, height: sceneH })
    .resize(dw, dh)
    .removeAlpha()
    .raw()
    .toBuffer();
  const renCropRgb = await sharp(renFull, { raw: { width: W, height: H, channels: 3 } })
    .extract({ left: 0, top: SCENE_TOP_Y, width: W, height: sceneH })
    .resize(dw, dh)
    .removeAlpha()
    .raw()
    .toBuffer();

  const refSil = computePhoneSilhouetteMask(refCropRgb, dw, dh);
  const renSil = computePhoneSilhouetteMask(renCropRgb, dw, dh);
  let inter = 0;
  let union = 0;
  for (let i = 0; i < dw * dh; i++) {
    if (refSil[i] && renSil[i]) inter++;
    if (refSil[i] || renSil[i]) union++;
  }
  const silhouetteIoU = inter / Math.max(1, union);

  // Colour Delta-E at sample points
  const colorReport = [];
  let sumDE = 0;
  for (const pt of SAMPLE_POINTS) {
    const cRef = samplePatch(refFull, W, H, pt.x, pt.y, pt.r);
    const cRen = samplePatch(renFull, W, H, pt.x, pt.y, pt.r);
    const dE = deltaE(cRef, cRen);
    sumDE += dE;
    colorReport.push({
      name: pt.name,
      refHex: rgbToHex(...cRef),
      renHex: rgbToHex(...cRen),
      dE: Number(dE.toFixed(2)),
    });
  }
  const avgDE = sumDE / SAMPLE_POINTS.length;

  // Optionally write difference visualization PNG
  if (diffOutPath) {
    const diffBuf = Buffer.alloc(W * H * 3);
    for (let i = 0; i < W * H * 3; i += 3) {
      diffBuf[i] = Math.min(255, Math.abs(refFull[i] - renFull[i]) * 2);
      diffBuf[i + 1] = Math.min(255, Math.abs(refFull[i + 1] - renFull[i + 1]) * 2);
      diffBuf[i + 2] = Math.min(255, Math.abs(refFull[i + 2] - renFull[i + 2]) * 2);
    }
    await sharp(diffBuf, { raw: { width: W, height: H, channels: 3 } })
      .png()
      .toFile(diffOutPath);
  }

  const result = {
    ssim: Number(ssim.toFixed(4)),
    pixelDiffPct: Number(pixelDiffPct.toFixed(2)),
    silhouetteIoU: Number((silhouetteIoU * 100).toFixed(2)),
    edgeF1: Number((edgeF1 * 100).toFixed(2)),
    edgePrecision: Number((edgePrecision * 100).toFixed(2)),
    edgeRecall: Number((edgeRecall * 100).toFixed(2)),
    avgDeltaE: Number(avgDE.toFixed(2)),
    colors: colorReport,
  };

  console.log(JSON.stringify(result, null, 2));
}

const args = process.argv.slice(2);
if (args.includes("--analyze")) {
  await analyzeReference();
} else if (args.includes("--compare")) {
  const idx = args.indexOf("--compare");
  const renderPath = args[idx + 1];
  const diffIdx = args.indexOf("--out-diff");
  const diffPath = diffIdx !== -1 ? args[diffIdx + 1] : null;
  if (!renderPath || !fs.existsSync(renderPath)) {
    console.error("Render file not found:", renderPath);
    process.exit(1);
  }
  await compareRender(renderPath, diffPath);
} else {
  console.log("Usage: --analyze | --compare <render.png> [--out-diff <diff.png>]");
}
