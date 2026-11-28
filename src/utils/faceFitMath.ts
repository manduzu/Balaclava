import type { DetectedFaceLandmarks, MaskShape } from '../types/mask';
import { clamp } from './textureMath';

export interface PhotoMaskTransform {
  centerX: number;
  centerY: number;
  maskWidth: number;
  maskHeight: number;
  rollRad: number;
  eyeCenterX: number;
  eyeCenterY: number;
  eyeSlitWidth: number;
  eyeSlitHeight: number;
}

export function buildDefaultLandmarks(source: 'gemini' | 'local' = 'local'): DetectedFaceLandmarks {
  return {
    faceDetected: true,
    faceBox: { xMin: 0.31, yMin: 0.14, xMax: 0.69, yMax: 0.64 },
    leftEye: { x: 0.42, y: 0.35 },
    rightEye: { x: 0.58, y: 0.35 },
    noseBridge: { x: 0.50, y: 0.37 },
    chin: { x: 0.50, y: 0.62 },
    headYawDeg: 0,
    headRollDeg: 0,
    skinToneHex: '#C79B82',
    hairToneHex: '#231F20',
    confidenceLabel: 'Centered studio portrait framing',
    source,
  };
}

export function normalizeLandmarks(raw: Partial<DetectedFaceLandmarks>): DetectedFaceLandmarks {
  const fallback = buildDefaultLandmarks(raw.source ?? 'local');
  const box = raw.faceBox ?? fallback.faceBox;

  const xMin = clamp(Number(box.xMin ?? fallback.faceBox.xMin), 0.02, 0.85);
  const yMin = clamp(Number(box.yMin ?? fallback.faceBox.yMin), 0.02, 0.85);
  const xMax = clamp(Number(box.xMax ?? fallback.faceBox.xMax), xMin + 0.08, 0.98);
  const yMax = clamp(Number(box.yMax ?? fallback.faceBox.yMax), yMin + 0.10, 0.98);

  const boxW = xMax - xMin;
  const boxH = yMax - yMin;

  const leftEye = {
    x: clamp(Number(raw.leftEye?.x ?? xMin + boxW * 0.33), 0.03, 0.95),
    y: clamp(Number(raw.leftEye?.y ?? yMin + boxH * 0.42), 0.03, 0.95),
  };
  const rightEye = {
    x: clamp(Number(raw.rightEye?.x ?? xMin + boxW * 0.67), 0.05, 0.97),
    y: clamp(Number(raw.rightEye?.y ?? yMin + boxH * 0.42), 0.03, 0.95),
  };

  const rawConf = String(raw.confidenceLabel ?? '').trim().toLowerCase();
  const formattedConf =
    rawConf === 'high'
      ? 'High-precision AI face fit'
      : rawConf === 'medium'
      ? 'Standard AI face fit'
      : rawConf === 'low'
      ? 'Centered portrait fit'
      : raw.confidenceLabel || fallback.confidenceLabel;

  return {
    faceDetected: raw.faceDetected !== false,
    faceBox: { xMin, yMin, xMax, yMax },
    leftEye,
    rightEye,
    noseBridge: {
      x: clamp(Number(raw.noseBridge?.x ?? (leftEye.x + rightEye.x) / 2), 0.04, 0.96),
      y: clamp(Number(raw.noseBridge?.y ?? (leftEye.y + rightEye.y) / 2 + boxH * 0.06), 0.04, 0.96),
    },
    chin: {
      x: clamp(Number(raw.chin?.x ?? (xMin + xMax) / 2), 0.04, 0.96),
      y: clamp(Number(raw.chin?.y ?? yMax), 0.08, 0.99),
    },
    headYawDeg: clamp(Number(raw.headYawDeg ?? 0), -45, 45),
    headRollDeg: clamp(Number(raw.headRollDeg ?? 0), -35, 35),
    skinToneHex: /^#[0-9A-Fa-f]{6}$/.test(raw.skinToneHex ?? '') ? String(raw.skinToneHex) : fallback.skinToneHex,
    hairToneHex: /^#[0-9A-Fa-f]{6}$/.test(raw.hairToneHex ?? '') ? String(raw.hairToneHex) : fallback.hairToneHex,
    confidenceLabel: formattedConf,
    source: raw.source ?? 'local',
  };
}

/**
 * Computes pixel-space placement & roll rotation for fitting a mask silhouette realistically
 * onto AI-detected face landmarks inside a photo of dimensions (imgWidth x imgHeight).
 */
export function computeFaceMaskTransform(
  landmarks: DetectedFaceLandmarks,
  imgWidth: number,
  imgHeight: number,
  shape: MaskShape,
  fitScale = 1.0,
  fitOffsetY = 0
): PhotoMaskTransform {
  const safeW = Math.max(1, imgWidth);
  const safeH = Math.max(1, imgHeight);

  const lx = landmarks.leftEye.x * safeW;
  const ly = landmarks.leftEye.y * safeH;
  const rx = landmarks.rightEye.x * safeW;
  const ry = landmarks.rightEye.y * safeH;

  const eyeCenterX = (lx + rx) * 0.5;
  const eyeCenterY = (ly + ry) * 0.5;
  const eyeDist = Math.max(16, Math.hypot(rx - lx, ry - ly));
  const rollRad = Math.atan2(ry - ly, rx - lx);

  const faceW = Math.max(eyeDist * 2.35, (landmarks.faceBox.xMax - landmarks.faceBox.xMin) * safeW);
  const faceH = Math.max(
    (landmarks.chin.y - landmarks.faceBox.yMin) * safeH,
    (landmarks.faceBox.yMax - landmarks.faceBox.yMin) * safeH
  );

  const chinX = landmarks.chin.x * safeW;
  const chinY = landmarks.chin.y * safeH;
  const noseX = landmarks.noseBridge.x * safeW;
  const noseY = landmarks.noseBridge.y * safeH;

  const eyeSlitWidth = eyeDist * 2.15 * fitScale;
  const eyeSlitHeight = eyeDist * 0.68 * fitScale;

  if (shape === 'full-balaclava' || shape === 'moto-hood') {
    const maskWidth = faceW * 1.3 * fitScale;
    const maskHeight = faceH * 1.9 * fitScale;
    const centerX = (eyeCenterX + chinX) * 0.5;
    const centerY = eyeCenterY + faceH * 0.19 + fitOffsetY * safeH;
    return {
      centerX,
      centerY,
      maskWidth,
      maskHeight,
      rollRad,
      eyeCenterX,
      eyeCenterY,
      eyeSlitWidth,
      eyeSlitHeight,
    };
  }

  if (shape === 'neck-gaiter') {
    const topAnchorY = Math.max(noseY + eyeDist * 0.06, eyeCenterY + eyeDist * 0.25);
    const maskWidth = faceW * 1.08 * fitScale;
    const maskHeight = Math.max(faceH * 0.95, (chinY - topAnchorY) * 2.15) * fitScale;
    const centerX = (noseX + chinX) * 0.5;
    const centerY = topAnchorY + maskHeight * 0.45 + fitOffsetY * safeH;
    return {
      centerX,
      centerY,
      maskWidth,
      maskHeight,
      rollRad,
      eyeCenterX,
      eyeCenterY,
      eyeSlitWidth,
      eyeSlitHeight,
    };
  }

  // 'athletic-mask': fitted sculpted half-mask starting below the eyes across nasal bridge down to chin
  const topAnchorY = eyeCenterY + eyeDist * 0.28;
  const botAnchorY = Math.max(topAnchorY + eyeDist * 1.12, chinY + eyeDist * 0.22);
  const maskWidth = faceW * 1.02 * fitScale;
  const maskHeight = (botAnchorY - topAnchorY) * fitScale;
  const centerX = (noseX + chinX) * 0.5;
  const centerY = (topAnchorY + botAnchorY) * 0.5 + fitOffsetY * safeH;
  return {
    centerX,
    centerY,
    maskWidth,
    maskHeight,
    rollRad,
    eyeCenterX,
    eyeCenterY,
    eyeSlitWidth,
    eyeSlitHeight,
  };
}
