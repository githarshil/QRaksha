/**
 * 2x supersampled CanvasTexture generator for the QRaksha Customer Pre-Pay Check UI.
 *
 * Resolution: 1024 x 2224 px (aspect ratio 1 : 2.172, matching 67.3 x 143.3 mm OLED).
 * Uses the project's Satoshi (grotesk sans) and Geist Mono fonts, awaiting
 * document.fonts.ready before drawing so typography never falls back to system fonts.
 *
 * Generates a real scannable QR code (white on near-black) via the `qrcode` package
 * with fictional demo UPI data only.
 */

import QRCode from "qrcode";
import * as THREE from "three";

import { DEMO_QR_PAYLOAD, REF_COLORS } from "./constants";

export const SCREEN_TEX_WIDTH = 1024;
export const SCREEN_TEX_HEIGHT = 2224;

export interface ScreenTextureOptions {
  /** If true, bakes the glowing orange scan line into the texture (for static GLB export). */
  bakeScanLine?: boolean;
  /** Vertical position of the baked scan line inside the QR box (0 = top, 1 = bottom). */
  scanLineProgress?: number;
  /** Maximum anisotropic filtering supported by the active WebGL renderer. */
  maxAnisotropy?: number;
}

/** Normalized viewfinder bounds (0..1 in screen UV space) for aligning the 3D scan line mesh. */
export const VIEWFINDER_UV_BOUNDS = {
  /** Horizontal span of the scan line across the QR area */
  leftU: 0.14,
  rightU: 0.86,
  /** Vertical span (in Canvas Y, 0 = top, 1 = bottom) of the QR scan zone */
  topYFrac: 0.25,
  bottomYFrac: 0.52,
  /** Default resting position (matches reference image) */
  defaultScanYFrac: 0.398,
} as const;

function resolveFontFamilies(): { sans: string; mono: string } {
  if (typeof window === "undefined") {
    return {
      sans: "'Satoshi', system-ui, -apple-system, sans-serif",
      mono: "'Geist Mono', ui-monospace, monospace",
    };
  }
  const style = getComputedStyle(document.documentElement);
  const satoshi = style.getPropertyValue("--font-satoshi").trim();
  const geistMono = style.getPropertyValue("--font-geist-mono").trim();
  return {
    sans: satoshi
      ? `${satoshi}, 'Satoshi', system-ui, sans-serif`
      : "'Satoshi', system-ui, sans-serif",
    mono: geistMono
      ? `${geistMono}, 'Geist Mono', ui-monospace, monospace`
      : "'Geist Mono', ui-monospace, monospace",
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export async function createScreenCanvasTexture(
  options: ScreenTextureOptions = {},
): Promise<THREE.CanvasTexture> {
  const { bakeScanLine = false, scanLineProgress = 0.52, maxAnisotropy = 16 } = options;

  // Ensure Satoshi & Geist Mono webfonts are fully loaded before rasterizing
  if (typeof document !== "undefined" && document.fonts) {
    await document.fonts.ready;
    const { sans, mono } = resolveFontFamilies();
    await Promise.allSettled([
      document.fonts.load(`700 44px ${sans}`),
      document.fonts.load(`500 28px ${mono}`),
    ]);
  }

  const { sans, mono } = resolveFontFamilies();
  const canvas = document.createElement("canvas");
  canvas.width = SCREEN_TEX_WIDTH;
  canvas.height = SCREEN_TEX_HEIGHT;
  const ctx = canvas.getContext("2d")!;

  const W = SCREEN_TEX_WIDTH;
  const H = SCREEN_TEX_HEIGHT;

  // 1. Base warm near-black screen background with subtle radial ember depth
  ctx.fillStyle = REF_COLORS.screenBg;
  ctx.fillRect(0, 0, W, H);

  const bgGrad = ctx.createRadialGradient(W * 0.5, H * 0.52, 60, W * 0.5, H * 0.52, W * 0.85);
  bgGrad.addColorStop(0, "rgba(42, 18, 10, 0.32)");
  bgGrad.addColorStop(0.65, "rgba(18, 10, 8, 0.12)");
  bgGrad.addColorStop(1, "rgba(10, 7, 6, 0)");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // 2. Status bar (y ~ 74px, aligned with Dynamic Island center)
  const statusY = 74;
  ctx.fillStyle = "#f4f0eb";
  ctx.font = `700 40px ${sans}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText("6:28", 82, statusY);

  // Signal bars (4 ascending rounded bars)
  const sigX = 768;
  const barW = 8;
  const barGap = 5;
  const barHeights = [12, 18, 24, 30];
  ctx.fillStyle = "#f4f0eb";
  barHeights.forEach((bh, idx) => {
    drawRoundedRect(ctx, sigX + idx * (barW + barGap), statusY + 14 - bh, barW, bh, 3);
    ctx.fill();
  });

  // Wi-Fi icon
  const wifiCx = 842;
  const wifiCy = statusY + 11;
  ctx.strokeStyle = "#f4f0eb";
  ctx.lineWidth = 4.2;
  ctx.lineCap = "round";
  [21, 14, 7].forEach((r) => {
    ctx.beginPath();
    ctx.arc(wifiCx, wifiCy, r, -Math.PI * 0.76, -Math.PI * 0.24);
    ctx.stroke();
  });
  ctx.fillStyle = "#f4f0eb";
  ctx.beginPath();
  ctx.arc(wifiCx, wifiCy - 1, 3.2, 0, Math.PI * 2);
  ctx.fill();

  // Battery icon
  const batX = 876;
  const batY = statusY - 13;
  const batW = 54;
  const batH = 26;
  ctx.strokeStyle = "rgba(244, 240, 235, 0.7)";
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, batX, batY, batW, batH, 7);
  ctx.stroke();
  ctx.fillStyle = "#f4f0eb";
  drawRoundedRect(ctx, batX + 4, batY + 4, batW - 8, batH - 8, 4);
  ctx.fill();
  // Battery terminal nub
  drawRoundedRect(ctx, batX + batW + 3, batY + 8, 4, 10, 2);
  ctx.fill();

  // 3. Header row (y ~ 128..214)
  const padX = 56;
  const headerY = 128;

  // Rounded-square back button with orange outline
  const backSize = 86;
  drawRoundedRect(ctx, padX, headerY, backSize, backSize, 20);
  ctx.fillStyle = "rgba(48, 22, 12, 0.45)";
  ctx.fill();
  ctx.strokeStyle = "rgba(235, 94, 40, 0.55)";
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Left arrow inside back button
  ctx.strokeStyle = "#e8c4b0";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const acx = padX + backSize / 2;
  const acy = headerY + backSize / 2;
  ctx.beginPath();
  ctx.moveTo(acx + 14, acy);
  ctx.lineTo(acx - 14, acy);
  ctx.moveTo(acx - 4, acy - 10);
  ctx.lineTo(acx - 14, acy);
  ctx.lineTo(acx - 4, acy + 10);
  ctx.stroke();

  // Title & subtitle
  const titleX = padX + backSize + 24;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = REF_COLORS.textPrimary;
  ctx.font = `700 40px ${sans}`;
  ctx.fillText("Customer Pre-Pay Check", titleX, headerY + 4);

  ctx.fillStyle = REF_COLORS.textSecondary;
  ctx.font = `400 23px ${mono}`;
  ctx.fillText("Verify any physical UPI sticker", titleX, headerY + 52);

  // "NO LOGIN REQ" orange outlined pill at right
  const pillW = 192;
  const pillH = 52;
  const pillX = W - padX - pillW;
  const pillY = headerY + 16;
  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 12);
  ctx.fillStyle = "rgba(235, 94, 40, 0.08)";
  ctx.fill();
  ctx.strokeStyle = "rgba(235, 94, 40, 0.65)";
  ctx.lineWidth = 2.2;
  ctx.stroke();

  ctx.fillStyle = "#e86b35";
  ctx.font = `600 20px ${mono}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("NO LOGIN REQ", pillX + pillW / 2, pillY + pillH / 2 + 1);

  // Subtle horizontal divider under header
  const divY = 230;
  ctx.strokeStyle = "rgba(220, 95, 40, 0.28)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX, divY);
  ctx.lineTo(W - padX, divY);
  ctx.stroke();

  // 4. Section header ("Scan Merchant QR" + caption)
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#faf7f4";
  ctx.font = `700 54px ${sans}`;
  ctx.fillText("Scan Merchant QR", padX, 260);

  ctx.fillStyle = "#a3958b";
  ctx.font = `400 25px ${mono}`;
  ctx.fillText("Point your camera at the merchant's UPI QR sticker", padX, 322);

  // 5. Viewfinder outer card
  const vfX = padX;
  const vfY = 376;
  const vfW = W - padX * 2;
  const vfH = 918;
  drawRoundedRect(ctx, vfX, vfY, vfW, vfH, 24);
  ctx.fillStyle = "#110b09";
  ctx.fill();
  ctx.strokeStyle = "rgba(235, 94, 40, 0.42)";
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Viewfinder top metadata labels
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#e0642e";
  ctx.font = `600 24px ${mono}`;
  ctx.fillText("FRAME  ▸  ALIGN QR", vfX + 36, vfY + 46);

  ctx.textAlign = "right";
  ctx.fillStyle = "#a86d52";
  ctx.font = `500 24px ${mono}`;
  ctx.fillText("FIG. 01", vfX + vfW - 36, vfY + 46);

  // Inner camera viewfinder hairline frame (matching subtle white/grey box in reference)
  const innerX = vfX + 44;
  const innerY = vfY + 90;
  const innerW = vfW - 88;
  const innerH = vfH - 126;
  ctx.strokeStyle = "rgba(235, 225, 218, 0.55)";
  ctx.lineWidth = 3;
  ctx.strokeRect(innerX, innerY, innerW, innerH);

  // Subtle dark radial vignette inside viewfinder
  const vfGrad = ctx.createRadialGradient(
    innerX + innerW / 2,
    innerY + innerH / 2,
    80,
    innerX + innerW / 2,
    innerY + innerH / 2,
    innerW * 0.72,
  );
  vfGrad.addColorStop(0, "rgba(28, 20, 17, 0.55)");
  vfGrad.addColorStop(1, "rgba(8, 5, 4, 0.85)");
  ctx.fillStyle = vfGrad;
  ctx.fillRect(innerX + 2, innerY + 2, innerW - 4, innerH - 4);

  // 6. Real scannable QR code (white modules on near-black)
  const qrSize = 442;
  const qrX = Math.round((W - qrSize) / 2);
  const qrY = innerY + 88;

  const qrMatrix = QRCode.create(DEMO_QR_PAYLOAD, { errorCorrectionLevel: "M" });
  const modules = qrMatrix.modules;
  const count = modules.size;
  const cellSize = qrSize / count;

  // Draw crisp white modules on near-black
  ctx.fillStyle = "#0e0a09";
  ctx.fillRect(qrX - 18, qrY - 18, qrSize + 36, qrSize + 36);

  ctx.fillStyle = "#f4f1ee";
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (modules.get(row, col)) {
        const rx = qrX + col * cellSize;
        const ry = qrY + row * cellSize;
        // Slight +0.4px overlap prevents subpixel dark hairlines between adjacent modules
        ctx.fillRect(rx, ry, cellSize + 0.45, cellSize + 0.45);
      }
    }
  }

  // 7. Four glowing orange corner brackets around the QR
  const bPad = 42;
  const bx1 = qrX - bPad;
  const by1 = qrY - bPad;
  const bx2 = qrX + qrSize + bPad;
  const by2 = qrY + qrSize + bPad;
  const bLen = 58;

  ctx.save();
  ctx.strokeStyle = "#ff6829";
  ctx.lineWidth = 7;
  ctx.lineCap = "square";
  ctx.shadowColor = "rgba(255, 102, 36, 0.9)";
  ctx.shadowBlur = 18;

  // Top-left
  ctx.beginPath();
  ctx.moveTo(bx1, by1 + bLen);
  ctx.lineTo(bx1, by1);
  ctx.lineTo(bx1 + bLen, by1);
  ctx.stroke();

  // Top-right
  ctx.beginPath();
  ctx.moveTo(bx2 - bLen, by1);
  ctx.lineTo(bx2, by1);
  ctx.lineTo(bx2, by1 + bLen);
  ctx.stroke();

  // Bottom-left
  ctx.beginPath();
  ctx.moveTo(bx1, by2 - bLen);
  ctx.lineTo(bx1, by2);
  ctx.lineTo(bx1 + bLen, by2);
  ctx.stroke();

  // Bottom-right
  ctx.beginPath();
  ctx.moveTo(bx2 - bLen, by2);
  ctx.lineTo(bx2, by2);
  ctx.lineTo(bx2, by2 - bLen);
  ctx.stroke();
  ctx.restore();

  // Optional baked scan line (for static GLB export or static frame)
  if (bakeScanLine) {
    const scanY = qrY + qrSize * scanLineProgress;
    const scanX1 = innerX + 34;
    const scanX2 = innerX + innerW - 34;

    // Wide soft orange glow halo
    const haloGrad = ctx.createLinearGradient(0, scanY - 58, 0, scanY + 58);
    haloGrad.addColorStop(0, "rgba(255, 90, 24, 0)");
    haloGrad.addColorStop(0.35, "rgba(255, 95, 28, 0.25)");
    haloGrad.addColorStop(0.5, "rgba(255, 125, 50, 0.72)");
    haloGrad.addColorStop(0.65, "rgba(255, 95, 28, 0.25)");
    haloGrad.addColorStop(1, "rgba(255, 90, 24, 0)");
    ctx.fillStyle = haloGrad;
    ctx.fillRect(scanX1, scanY - 58, scanX2 - scanX1, 116);

    // Hot laser core
    ctx.save();
    ctx.strokeStyle = "#ffb17a";
    ctx.lineWidth = 6;
    ctx.shadowColor = "#ff5c1a";
    ctx.shadowBlur = 24;
    ctx.beginPath();
    ctx.moveTo(scanX1, scanY);
    ctx.lineTo(scanX2, scanY);
    ctx.stroke();
    ctx.restore();
  }

  // 8. Green badge: "AUTHENTIC PHYSICAL PATINA" with check icon
  const badgeW = 636;
  const badgeH = 92;
  const badgeX = Math.round((W - badgeW) / 2);
  const badgeY = innerY + innerH - 122;

  ctx.save();
  drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 20);
  ctx.fillStyle = "rgba(3, 38, 8, 0.90)";
  ctx.fill();
  ctx.strokeStyle = "#2be077";
  ctx.lineWidth = 3;
  ctx.shadowColor = "rgba(43, 224, 119, 0.45)";
  ctx.shadowBlur = 14;
  ctx.stroke();
  ctx.restore();

  // Green check circle icon
  const chkX = badgeX + 54;
  const chkY = badgeY + badgeH / 2;
  ctx.fillStyle = "#2be077";
  ctx.beginPath();
  ctx.arc(chkX, chkY, 22, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "#0b2415";
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(chkX - 9, chkY + 1);
  ctx.lineTo(chkX - 2, chkY + 8);
  ctx.lineTo(chkX + 10, chkY - 7);
  ctx.stroke();

  ctx.fillStyle = "#42eb87";
  ctx.font = `600 28px ${mono}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("AUTHENTIC PHYSICAL PATINA", chkX + 38, chkY + 1);

  // 9. Bottom peeking orange primary CTA button
  const btnX = padX;
  const btnY = 1326;
  const btnW = W - padX * 2;
  const btnH = 148;
  drawRoundedRect(ctx, btnX, btnY, btnW, btnH, 30);
  const btnGrad = ctx.createLinearGradient(btnX, btnY, btnX + btnW, btnY + btnH);
  btnGrad.addColorStop(0, "#f34f0b");
  btnGrad.addColorStop(1, "#e24308");
  ctx.fillStyle = btnGrad;
  ctx.fill();

  ctx.fillStyle = "#fff8f4";
  ctx.font = `700 38px ${sans}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("Verify Sticker Now", btnX + btnW / 2, btnY + btnH / 2);

  // Build Three.js CanvasTexture (sRGB, max anisotropy, crisp filtering)
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(16, maxAnisotropy);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;

  return texture;
}
