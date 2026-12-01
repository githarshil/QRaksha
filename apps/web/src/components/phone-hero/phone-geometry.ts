/**
 * Procedural 3D geometry & PBR texture builders for the generic flagship smartphone.
 *
 * Uses pure Three.js so both the live React Three Fiber scene and the static GLB
 * exporter share identical geometry, smooth normals, and node naming:
 *   Body, Screen, Glass, DynamicIsland, Buttons, CameraPlate
 */

import * as THREE from "three";

import { MM, PHONE_DIMS } from "./constants";

/** Creates a 2D rounded rectangle Shape centered at (0, 0). */
export function createRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const hw = width / 2;
  const hh = height / 2;
  const r = Math.min(radius, hw, hh);
  const shape = new THREE.Shape();

  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.absarc(hw - r, -hh + r, r, -Math.PI / 2, 0, false);
  shape.lineTo(hw, hh - r);
  shape.absarc(hw - r, hh - r, r, 0, Math.PI / 2, false);
  shape.lineTo(-hw + r, hh);
  shape.absarc(-hw + r, hh - r, r, Math.PI / 2, Math.PI, false);
  shape.lineTo(-hw, -hh + r);
  shape.absarc(-hw + r, -hh + r, r, Math.PI, (3 * Math.PI) / 2, false);
  shape.closePath();

  return shape;
}

/** Creates a 2D pill (stadium) Shape centered at (0, 0). */
export function createPillShape(width: number, height: number): THREE.Shape {
  return createRoundedRectShape(width, height, Math.min(width, height) / 2);
}

/**
 * Generates a rounded-rectangle flat plane with clean normalized [0..1] UVs
 * so CanvasTextures map 1:1 with zero distortion.
 */
export function createRoundedPlaneGeometry(
  width: number,
  height: number,
  radius: number,
  curveSegments = 24,
): THREE.ShapeGeometry {
  const shape = createRoundedRectShape(width, height, radius);
  const geo = new THREE.ShapeGeometry(shape, curveSegments);

  const pos = geo.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    uv[i * 2] = (x + width / 2) / width;
    uv[i * 2 + 1] = (y + height / 2) / height;
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a slightly curved edge-to-edge cover glass mesh (subtle 2.5D edge drop-off)
 * over the rounded screen/bezel perimeter.
 */
export function createCurvedCoverGlassGeometry(
  width: number,
  height: number,
  radius: number,
): THREE.BufferGeometry {
  const geo = createRoundedPlaneGeometry(width, height, radius, 28);
  const pos = geo.attributes.position;
  const hw = width / 2;
  const hh = height / 2;
  const edgeZone = 2.6 * MM;
  const drop = 0.22 * MM;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const dx = Math.max(0, Math.abs(x) - (hw - edgeZone)) / edgeZone;
    const dy = Math.max(0, Math.abs(y) - (hh - edgeZone)) / edgeZone;
    const t = Math.min(1, Math.hypot(dx, dy));
    // Smooth edge roll-off toward the titanium frame
    const z = -drop * t * t;
    pos.setZ(i, z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates the flat-sided titanium chassis extrusion centered at z = 0,
 * with softly rounded bevels (>= 5 segments) and smooth normals.
 */
export function createTitaniumBodyGeometry(): THREE.ExtrudeGeometry {
  const { width, height, depth, cornerRadius, bevelSize, bevelThickness, bevelSegments } =
    PHONE_DIMS;

  const innerW = width - bevelSize * 2;
  const innerH = height - bevelSize * 2;
  const innerR = Math.max(0.5 * MM, cornerRadius - bevelSize);
  const extrudeDepth = depth - bevelThickness * 2;

  const shape = createRoundedRectShape(innerW, innerH, innerR);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeDepth,
    bevelEnabled: true,
    bevelThickness,
    bevelSize,
    bevelOffset: 0,
    bevelSegments,
    curveSegments: 28,
  });

  // Center extrusion around z = 0
  geo.translate(0, 0, -extrudeDepth / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a procedural brushed-titanium roughness variation map on an offscreen canvas.
 * Gives the frame realistic horizontal brushed grain without external image assets.
 */
export function createBrushedTitaniumMaps(): {
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const w = 512;
  const h = 512;

  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rCtx = roughCanvas.getContext("2d")!;

  // Base mid-grey roughness (~0.34 when multiplied by material.roughness)
  rCtx.fillStyle = "rgb(205, 205, 205)";
  rCtx.fillRect(0, 0, w, h);

  // Deterministic pseudo-random brushed streaks
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let y = 0; y < h; y++) {
    const shade = Math.round(188 + rand() * 34);
    rCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
    rCtx.fillRect(0, y, w, 1);
  }
  // Subtle micro-scratches / variation patches
  for (let i = 0; i < 650; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const len = 30 + rand() * 140;
    const alpha = 0.04 + rand() * 0.08;
    rCtx.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(110,110,110,${alpha})`;
    rCtx.fillRect(x, y, len, 1);
  }

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3, 3);
  roughnessMap.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(roughCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 3);
  bumpMap.needsUpdate = true;

  return { roughnessMap, bumpMap };
}

/**
 * Creates a procedural frosted matte glass roughness map for the back glass.
 */
export function createFrostedGlassRoughnessMap(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(size, size);

  let seed = 4242;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.round(212 + rand() * 30);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 12);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a recessed capsule button geometry oriented vertically along Y,
 * protruding outward along X.
 */
export function createCapsuleButtonGeometry(
  length: number,
  thickness: number,
  protrusion: number,
): THREE.ExtrudeGeometry {
  const bevel = 0.25 * MM;
  const shape = createPillShape(
    Math.max(0.2 * MM, thickness - bevel * 2),
    Math.max(0.2 * MM, length - bevel * 2),
  );
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.2 * MM, protrusion),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 12,
  });
  // Rotate so extrusion protrudes along +X and pill length is along Y
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates the raised camera plateau on the back of the phone.
 */
export function createCameraPlateGeometry(): THREE.ExtrudeGeometry {
  const { cameraPlateSize, cameraPlateRadius, cameraPlateHeight } = PHONE_DIMS;
  const bevel = 0.55 * MM;
  const shape = createRoundedRectShape(
    cameraPlateSize - bevel * 2,
    cameraPlateSize - bevel * 2,
    cameraPlateRadius - bevel,
  );
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: cameraPlateHeight - bevel,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 4,
    curveSegments: 20,
  });
  geo.computeVertexNormals();
  return geo;
}
