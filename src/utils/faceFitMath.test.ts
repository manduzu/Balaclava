import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDefaultLandmarks,
  computeFaceMaskTransform,
  normalizeLandmarks,
} from './faceFitMath';

test('normalizeLandmarks clamps out-of-range coordinates and preserves valid hex skin tone', () => {
  const normalized = normalizeLandmarks({
    faceDetected: true,
    faceBox: { xMin: -0.2, yMin: 0.1, xMax: 1.4, yMax: 0.7 },
    leftEye: { x: 0.4, y: 0.35 },
    rightEye: { x: 0.6, y: 0.35 },
    skinToneHex: '#A67B5B',
    hairToneHex: 'invalid',
    confidenceLabel: 'high',
  });

  assert.equal(normalized.faceBox.xMin >= 0.02, true);
  assert.equal(normalized.faceBox.xMax <= 0.98, true);
  assert.equal(normalized.skinToneHex, '#A67B5B');
  assert.equal(normalized.hairToneHex, '#231F20');
  assert.equal(normalized.confidenceLabel, 'High-precision AI face fit');
});

test('computeFaceMaskTransform derives eye roll angle and anchors masks by shape', () => {
  const landmarks = buildDefaultLandmarks('local');
  landmarks.leftEye = { x: 0.4, y: 0.34 };
  landmarks.rightEye = { x: 0.6, y: 0.38 }; // slight head tilt

  const balaclava = computeFaceMaskTransform(landmarks, 1000, 1000, 'full-balaclava');
  const halfMask = computeFaceMaskTransform(landmarks, 1000, 1000, 'athletic-mask');
  const gaiter = computeFaceMaskTransform(landmarks, 1000, 1000, 'neck-gaiter');

  assert.ok(balaclava.rollRad > 0.1 && balaclava.rollRad < 0.3);
  assert.ok(balaclava.maskHeight > gaiter.maskHeight);
  assert.ok(gaiter.maskHeight > halfMask.maskHeight);
  assert.ok(halfMask.centerY - halfMask.maskHeight * 0.5 > halfMask.eyeCenterY);
});
