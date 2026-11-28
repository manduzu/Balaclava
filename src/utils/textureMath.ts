import type { MaskConfig } from '../types/mask';

export interface WrapPlacement {
  scale: number;
  stretchX: number;
  stretchY: number;
  offsetX: number;
  offsetY: number;
  rotationRad: number;
  aspectRatio: number;
}

export const MASK_EYE_SPEC = {
  uvMinY: -1.32,
  uvMaxY: 1.22,
  geomMinY: -1.24,
  geomSpanY: 2.46, // -1.24 up to +1.22
  eyeCy: 0.43,
  eyeHalfW: 0.495,
  eyeHalfH: 0.155,
  eyeCurveRefRx: 0.615,
  noseSaddleLift: 0.022,
} as const;

export function eyeContourPy(cosA: number, sinA: number): number {
  const basePy =
    MASK_EYE_SPEC.eyeCy + Math.sign(sinA) * Math.pow(Math.abs(sinA), 0.58) * MASK_EYE_SPEC.eyeHalfH;
  if (sinA >= 0) return basePy;
  // Subtle upward saddle lift directly over the nose bridge matching the uploaded mask
  const centerWeight = Math.exp(-Math.pow((cosA * MASK_EYE_SPEC.eyeHalfW) / 0.18, 2));
  return basePy + centerWeight * (-sinA) * MASK_EYE_SPEC.noseSaddleLift;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function normalizeConfigPlacement(
  config: Pick<MaskConfig, 'scale' | 'offsetX' | 'offsetY' | 'rotationDeg'> &
    Partial<Pick<MaskConfig, 'stretchX' | 'stretchY'>>,
  imgWidth: number,
  imgHeight: number
): WrapPlacement {
  const safeW = Math.max(1, imgWidth);
  const safeH = Math.max(1, imgHeight);
  return {
    scale: clamp(config.scale, 0.4, 3.0),
    stretchX: clamp(config.stretchX ?? 1.0, 0.4, 2.4),
    stretchY: clamp(config.stretchY ?? 1.0, 0.4, 2.4),
    offsetX: clamp(config.offsetX, -0.5, 0.5),
    offsetY: clamp(config.offsetY, -0.5, 0.5),
    rotationRad: (clamp(config.rotationDeg, -180, 180) * Math.PI) / 180,
    aspectRatio: safeW / safeH,
  };
}

/**
 * Computes cylindrical UV coordinates (u, v) for a vertex on the 3D balaclava shell.
 * Front (+Z) maps cleanly to u = 0.5 so uploaded portraits/graphics center on the face,
 * while u = 0 and u = 1 meet seamlessly at the back (-Z).
 */
export function computeCylindricalUv(
  x: number,
  y: number,
  z: number,
  minY: number,
  maxY: number
): [number, number] {
  const azimuth = Math.atan2(x, z);
  const u = 0.5 + azimuth / (2 * Math.PI);
  const span = Math.max(0.001, maxY - minY);
  const v = clamp((y - minY) / span, 0, 1);
  return [u, v];
}

/**
 * Checks if a normalized head coordinate falls inside the rounded-rectangle eye slit window.
 */
export function isInsideEyeSlit(x: number, y: number, z: number): boolean {
  if (z <= 0.02) return false;
  const cx = 0;
  const cy = 0.295;
  const halfW = 0.415;
  const halfH = 0.132;
  const cornerR = 0.085;

  const dx = Math.max(0, Math.abs(x - cx) - (halfW - cornerR));
  const dy = Math.max(0, Math.abs(y - cy) - (halfH - cornerR));
  return dx * dx + dy * dy <= cornerR * cornerR;
}

export interface CoverRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Computes aspect-fill cover dimensions with independent horizontal/vertical stretching
 * and center-relative offset so users can stretch, grab, and align outer artwork on the mask.
 */
export function computeCoverRect(
  canvasSize: number,
  imgWidth: number,
  imgHeight: number,
  scale: number,
  offsetX: number,
  offsetY: number,
  stretchX = 1.0,
  stretchY = 1.0
): CoverRect {
  const safeSize = Math.max(1, canvasSize);
  const safeW = Math.max(1, imgWidth);
  const safeH = Math.max(1, imgHeight);
  const effectiveScale = clamp(scale, 0.4, 3.0);
  const effectiveStretchX = clamp(stretchX, 0.4, 2.4);
  const effectiveStretchY = clamp(stretchY, 0.4, 2.4);
  const coverRatio = Math.max(safeSize / safeW, safeSize / safeH) * effectiveScale;

  const width = safeW * coverRatio * effectiveStretchX;
  const height = safeH * coverRatio * effectiveStretchY;
  const x = safeSize * (0.5 + clamp(offsetX, -0.5, 0.5) * 0.5) - width * 0.5;
  const y = safeSize * (0.5 - clamp(offsetY, -0.5, 0.5) * 0.5) - height * 0.5;

  return { x, y, width, height };
}
