/**
 * High-resolution 2x CanvasTexture generator for the two floating glass UI cards:
 *  1. CardVision:  Eye icon, "Vision Agent:" over "96% Surface Match"
 *  2. CardContext: Map-pin icon, "Context Agent:" over "0.004km (Within 25m)"
 */

import * as THREE from "three";

import { REF_COLORS } from "./constants";

export type FloatingCardKind = "vision" | "context";

function resolveMonoFont(): string {
  if (typeof window === "undefined") {
    return "'Geist Mono', ui-monospace, monospace";
  }
  const geistMono = getComputedStyle(document.documentElement)
    .getPropertyValue("--font-geist-mono")
    .trim();
  return geistMono
    ? `${geistMono}, 'Geist Mono', ui-monospace, monospace`
    : "'Geist Mono', ui-monospace, monospace";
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

function drawEyeIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  ctx.save();
  ctx.strokeStyle = "#f26b2e";
  ctx.fillStyle = "#f26b2e";
  ctx.lineWidth = 6.5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Almond eye outline
  ctx.beginPath();
  ctx.moveTo(cx - 30, cy);
  ctx.quadraticCurveTo(cx, cy - 26, cx + 30, cy);
  ctx.quadraticCurveTo(cx, cy + 26, cx - 30, cy);
  ctx.closePath();
  ctx.stroke();

  // Pupil
  ctx.beginPath();
  ctx.arc(cx, cy, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawMapPinIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  ctx.save();
  ctx.fillStyle = "#f26b2e";
  ctx.beginPath();
  ctx.arc(cx, cy - 7, 21, Math.PI * 0.85, Math.PI * 0.15, false);
  ctx.lineTo(cx, cy + 27);
  ctx.closePath();
  ctx.fill();

  // Inner dark dot
  ctx.fillStyle = "#26120a";
  ctx.beginPath();
  ctx.arc(cx, cy - 7, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export async function createFloatingCardTexture(
  kind: FloatingCardKind,
  maxAnisotropy = 16,
): Promise<THREE.CanvasTexture> {
  if (typeof document !== "undefined" && document.fonts) {
    await document.fonts.ready;
  }

  const mono = resolveMonoFont();
  const W = kind === "vision" ? 768 : 860;
  const H = 244;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;

  ctx.clearRect(0, 0, W, H);

  const inset = 6;
  const cardW = W - inset * 2;
  const cardH = H - inset * 2;
  const radius = 34;

  // Translucent dark warm glass backing with subtle diagonal frosted gradient
  drawRoundedRect(ctx, inset, inset, cardW, cardH, radius);
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, "rgba(38, 22, 16, 0.88)");
  bgGrad.addColorStop(0.55, "rgba(24, 14, 10, 0.84)");
  bgGrad.addColorStop(1, "rgba(32, 16, 11, 0.90)");
  ctx.fillStyle = bgGrad;
  ctx.fill();

  // Subtle warm inner glow along the perimeter
  ctx.save();
  drawRoundedRect(ctx, inset + 3, inset + 3, cardW - 6, cardH - 6, radius - 3);
  ctx.strokeStyle = "rgba(240, 102, 42, 0.22)";
  ctx.lineWidth = 10;
  ctx.stroke();
  ctx.restore();

  // Crisp 1px-equivalent glowing burnt-orange border
  ctx.save();
  drawRoundedRect(ctx, inset, inset, cardW, cardH, radius);
  ctx.strokeStyle = REF_COLORS.cardBorder;
  ctx.lineWidth = 4.5;
  ctx.shadowColor = "rgba(255, 110, 42, 0.7)";
  ctx.shadowBlur = 12;
  ctx.stroke();
  ctx.restore();

  // Left icon tile
  const iconBoxSize = 114;
  const iconBoxX = 36;
  const iconBoxY = Math.round((H - iconBoxSize) / 2);
  drawRoundedRect(ctx, iconBoxX, iconBoxY, iconBoxSize, iconBoxSize, 26);
  ctx.fillStyle = "rgba(240, 96, 36, 0.16)";
  ctx.fill();
  ctx.strokeStyle = "rgba(240, 96, 36, 0.35)";
  ctx.lineWidth = 2.5;
  ctx.stroke();

  const icx = iconBoxX + iconBoxSize / 2;
  const icy = iconBoxY + iconBoxSize / 2;
  if (kind === "vision") {
    drawEyeIcon(ctx, icx, icy);
  } else {
    drawMapPinIcon(ctx, icx, icy);
  }

  // Two-line mono copy
  const textX = iconBoxX + iconBoxSize + 32;
  const label = kind === "vision" ? "Vision Agent:" : "Context Agent:";
  const value = kind === "vision" ? "96% Surface Match" : "0.004km (Within 25m)";

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";

  ctx.fillStyle = REF_COLORS.textCream;
  ctx.font = `500 38px ${mono}`;
  ctx.fillText(label, textX, H * 0.36);

  ctx.fillStyle = REF_COLORS.accentGreen;
  ctx.font = `600 40px ${mono}`;
  ctx.fillText(value, textX, H * 0.68);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(16, maxAnisotropy);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;

  return texture;
}
