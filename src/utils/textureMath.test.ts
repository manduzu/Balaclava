import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clamp,
  normalizeConfigPlacement,
  computeCylindricalUv,
  isInsideEyeSlit,
  computeCoverRect,
  eyeContourPy,
  MASK_EYE_SPEC,
} from './textureMath';

test('clamp constrains values within bounds', () => {
  assert.equal(clamp(5, 0, 3), 3);
  assert.equal(clamp(-2, 0, 3), 0);
  assert.equal(clamp(1.5, 0, 3), 1.5);
});

test('normalizeConfigPlacement clamps transform and stretch ranges and computes aspect ratio', () => {
  const result = normalizeConfigPlacement(
    { scale: 10, stretchX: 4, stretchY: 0.1, offsetX: -2, offsetY: 0.25, rotationDeg: 270 },
    1600,
    800
  );
  assert.equal(result.scale, 3.0);
  assert.equal(result.stretchX, 2.4);
  assert.equal(result.stretchY, 0.4);
  assert.equal(result.offsetX, -0.5);
  assert.equal(result.offsetY, 0.25);
  assert.equal(result.rotationRad, Math.PI);
  assert.equal(result.aspectRatio, 2);
});

test('computeCylindricalUv centers +Z front face at u = 0.5', () => {
  const [uFront, vMid] = computeCylindricalUv(0, 0, 1, -1, 1);
  assert.ok(Math.abs(uFront - 0.5) < 1e-6);
  assert.ok(Math.abs(vMid - 0.5) < 1e-6);

  const [uRight] = computeCylindricalUv(1, 0, 0, -1, 1);
  assert.ok(Math.abs(uRight - 0.75) < 1e-6);

  const [uLeft] = computeCylindricalUv(-1, 0, 0, -1, 1);
  assert.ok(Math.abs(uLeft - 0.25) < 1e-6);
});

test('isInsideEyeSlit masks front eye opening and preserves back of hood', () => {
  assert.equal(isInsideEyeSlit(0, 0.3, 0.8), true);
  assert.equal(isInsideEyeSlit(0, 0.3, -0.8), false); // back of head is covered
  assert.equal(isInsideEyeSlit(0, -0.2, 0.8), false); // mouth/nose covered
  assert.equal(isInsideEyeSlit(0, 0.75, 0.8), false); // forehead covered
});

test('computeCoverRect supports resize, independent stretchX/stretchY, and offset shifting', () => {
  const landscape = computeCoverRect(1024, 1920, 1080, 1.0, 0, 0);
  assert.ok(landscape.width >= 1024);
  assert.ok(landscape.height >= 1024);
  assert.ok(landscape.x <= 0 && landscape.x + landscape.width >= 1024);
  assert.ok(landscape.y <= 0 && landscape.y + landscape.height >= 1024);

  const stretched = computeCoverRect(1024, 1024, 1024, 1.0, 0, 0, 1.5, 0.75);
  assert.equal(stretched.width, 1536);
  assert.equal(stretched.height, 768);

  const resizedSmaller = computeCoverRect(1024, 1024, 1024, 0.5, 0, 0);
  assert.equal(resizedSmaller.width, 512);
  assert.equal(resizedSmaller.height, 512);

  const shiftedRight = computeCoverRect(1024, 1024, 1024, 1.0, 0.5, 0);
  assert.ok(shiftedRight.x > 0);

  const shiftedLeft = computeCoverRect(1024, 1024, 1024, 1.0, -0.5, 0);
  assert.ok(shiftedLeft.x < shiftedRight.x);
});

test('eyeContourPy adds subtle nose-bridge saddle lift below center', () => {
  const bottomCenter = eyeContourPy(0, -1);
  const bottomCorner = eyeContourPy(0.85, -0.52);
  assert.ok(bottomCenter > MASK_EYE_SPEC.eyeCy - MASK_EYE_SPEC.eyeHalfH);
  assert.ok(bottomCenter > bottomCorner - MASK_EYE_SPEC.eyeHalfH * 0.4);
});
