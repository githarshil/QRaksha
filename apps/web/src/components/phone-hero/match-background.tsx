"use client";

/**
 * Procedural WebGL background for Match Mode.
 * Recreates the reference's near-black warm base, burnt-orange radial glow rising
 * from the bottom, heavy film/risograph grain, and triangular dithering (no banding,
 * zero external image assets).
 */

import { useEffect, useMemo } from "react";
import * as THREE from "three";

export interface MatchBgParams {
  glowIntensity?: number;
  grainStrength?: number;
}

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.9999, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec2 vUv;
  uniform vec2 uResolution;
  uniform float uGlowIntensity;
  uniform float uGrainStrength;

  // High-frequency hash for crisp film/risograph grain
  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float hash12b(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031 + vec3(0.47, 0.29, 0.71));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  void main() {
    vec2 uv = vUv;
    vec2 px = uv * uResolution;

    // Aspect-corrected radial distances for the burnt-orange bottom glow
    float aspect = uResolution.x / max(1.0, uResolution.y);
    vec2 p = vec2((uv.x - 0.5) * aspect, uv.y);

    // Primary lower-left hot glow lobe + lower-right lobe + broad bottom-center wash
    vec2 leftCenter = vec2(-0.56, -0.15);
    vec2 rightCenter = vec2(0.66, -0.20);
    vec2 midCenter = vec2(0.02, -0.33);

    float dLeft = length((p - leftCenter) * vec2(0.90, 1.40));
    float dRight = length((p - rightCenter) * vec2(0.95, 1.54));
    float dMid = length((p - midCenter) * vec2(0.78, 1.40));

    float gLeft = exp(-dLeft * dLeft * 2.48);
    float gRight = exp(-dRight * dRight * 2.45);
    float gMid = exp(-dMid * dMid * 2.2) * 0.50;

    float glow = clamp((gLeft * 1.16 + gRight * 0.90 + gMid) * uGlowIntensity, 0.0, 1.38);

    // Reference colour ramp (linear space for ACES Filmic tone mapping)
    // Calibrated to reference coral-orange (#f8805f / #f16e4d) & warm peach (#f5c8bc)
    vec3 colDark = vec3(0.024, 0.0018, 0.0015);     // Near-black warm mahogany top (#1f0706)
    vec3 colEmber = vec3(0.30, 0.017, 0.010);       // Deep burnt ember red-orange
    vec3 colOrange = vec3(1.10, 0.165, 0.088);      // Vibrant coral-burnt-orange (#f8805f)
    vec3 colPeach = vec3(1.36, 0.62, 0.51);         // Hot bottom peach-rose-cream (#f5c8bc)

    vec3 col = mix(colDark, colEmber, smoothstep(0.03, 0.27, glow));
    col = mix(col, colOrange, smoothstep(0.19, 0.62, glow));
    col = mix(col, colPeach, smoothstep(0.64, 1.10, glow));

    // Subtle upper dark vignette so top band stays rich warm near-black
    float topFade = smoothstep(0.55, 0.92, uv.y);
    col = mix(col, colDark * 0.85, topFade * 0.85);

    // Crisp procedural film / risograph grain (matches heavy tactile speckles in reference)
    float n1 = hash12(floor(px));
    float n2 = hash12b(floor(px));
    float triNoise = (n1 + n2 - 1.0); // [-1, 1] triangular distribution

    // Bright warm speckles in dark regions + dark/warm speckles in bright glow
    float darkSpeckle = step(0.955, n1) * (0.045 + 0.06 * (1.0 - topFade));
    float brightSpeckle = triNoise * uGrainStrength * (0.045 + 0.24 * clamp(glow, 0.0, 1.0));
    col += vec3(brightSpeckle * 1.05, brightSpeckle * 0.72, brightSpeckle * 0.58);
    col += vec3(darkSpeckle * 1.1, darkSpeckle * 0.45, darkSpeckle * 0.28);

    // Subtle 8-bit triangular dithering to eliminate gradient banding
    col += (triNoise / 255.0);

    gl_FragColor = vec4(max(col, 0.0), 1.0);
  }
`;

export function MatchBackground({ glowIntensity = 1.0, grainStrength = 1.0 }: MatchBgParams) {
  const material = useMemo(() => {
    return new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms: {
        uResolution: { value: new THREE.Vector2(1092, 755) },
        uGlowIntensity: { value: glowIntensity },
        uGrainStrength: { value: grainStrength },
      },
      depthWrite: false,
      depthTest: false,
      toneMapped: true,
    });
  }, []);

  useEffect(() => {
    material.uniforms.uGlowIntensity.value = glowIntensity;
    material.uniforms.uGrainStrength.value = grainStrength;
  }, [material, glowIntensity, grainStrength]);

  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  return (
    <mesh renderOrder={-1000} frustumCulled={false}>
      <planeGeometry args={[2, 2]} />
      <primitive object={material} attach="material" />
    </mesh>
  );
}
