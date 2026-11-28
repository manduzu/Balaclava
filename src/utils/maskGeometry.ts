import * as THREE from 'three';
import type { MaskShape } from '../types/mask';
import { computeCylindricalUv, eyeContourPy, MASK_EYE_SPEC } from './textureMath';

export interface BalaclavaRig {
  root: THREE.Group;
  shellMaterial: THREE.MeshPhysicalMaterial;
  trimMaterial: THREE.MeshStandardMaterial;
  seamMaterial: THREE.MeshStandardMaterial;
  headFaceMaterial: THREE.MeshStandardMaterial;
  setShape: (shape: MaskShape) => void;
  setSubjectSkinTone: (skinHex: string | null) => void;
  setGeneratedPbrMaps: (normalMap: THREE.Texture | null, roughnessMap: THREE.Texture | null) => void;
  dispose: () => void;
}

const Y_MIN = MASK_EYE_SPEC.geomMinY;
const Y_SPAN = MASK_EYE_SPEC.geomSpanY;
const EYE_CY = MASK_EYE_SPEC.eyeCy;
const EYE_HALF_W = MASK_EYE_SPEC.eyeHalfW;
const EYE_HALF_H = MASK_EYE_SPEC.eyeHalfH;

// Measured row-by-row profile from balaclava-product-DzZ0T8SE-removebg-preview_886dde67.png
const PROFILE_STOPS: Array<[number, number, number]> = [
  [0.00, 0.595, 0.545],
  [0.08, 0.665, 0.590],
  [0.18, 0.708, 0.618], // widest shoulder bib flare
  [0.26, 0.598, 0.555],
  [0.34, 0.482, 0.498], // tailored neck waist
  [0.42, 0.496, 0.518],
  [0.50, 0.562, 0.580],
  [0.60, 0.635, 0.655], // cheek & ear-tab widest point
  [0.67, 0.622, 0.665], // eye corner
  [0.72, 0.594, 0.655], // subtle temple pinch above eye
  [0.79, 0.598, 0.660], // brow fullness
  [0.86, 0.558, 0.630],
  [0.93, 0.448, 0.520],
  [0.98, 0.275, 0.325],
  [1.00, 0.001, 0.001], // crown apex
];

function sampleProfileRadii(t: number): [number, number] {
  const clamped = Math.max(0, Math.min(1, t));
  for (let i = 0; i < PROFILE_STOPS.length - 1; i++) {
    const [t0, rx0, rz0] = PROFILE_STOPS[i];
    const [t1, rx1, rz1] = PROFILE_STOPS[i + 1];
    if (clamped >= t0 && clamped <= t1) {
      const f = (clamped - t0) / Math.max(1e-5, t1 - t0);
      const s = f * f * (3 - 2 * f);
      return [rx0 + (rx1 - rx0) * s, rz0 + (rz1 - rz0) * s];
    }
  }
  return [0.001, 0.001];
}

function eyeSlitNormalizedRadius(x: number, y: number, z: number): number {
  if (z <= 0.02) return 10;
  const nx = Math.min(1.5, Math.abs(x) / EYE_HALF_W);
  const cosApprox = Math.min(1, nx);
  const noseArch =
    y < EYE_CY ? Math.exp(-Math.pow((x * 1.0) / 0.18, 2)) * MASK_EYE_SPEC.noseSaddleLift : 0;
  const ny = Math.abs(y - (EYE_CY + noseArch * 0.5)) / Math.max(0.08, EYE_HALF_H - noseArch * 0.5);
  return Math.pow(cosApprox, 1 / 0.52) + Math.pow(ny, 1 / 0.58);
}

function sampleBalaclavaPoint(t: number, theta: number): THREE.Vector3 {
  let y = Y_MIN + t * Y_SPAN;
  const [rx, rz] = sampleProfileRadii(t);

  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);

  let x = rx * sinT;
  let z = rz * cosT;

  // Subtle ear / temple seam fullness beside the eye window
  if (t > 0.55 && t < 0.72) {
    const earBand = Math.exp(-Math.pow((t - 0.635) / 0.055, 2));
    const sideMask = Math.pow(Math.abs(sinT), 3.2);
    x += Math.sign(sinT) * earBand * sideMask * 0.026;
  }

  if (cosT > 0) {
    // Nose bridge and lower mouth/chin anatomical contour
    const noseGauss = Math.exp(-Math.pow((y - 0.21) / 0.12, 2)) * Math.pow(cosT, 6);
    z += noseGauss * 0.11;

    const mouthGauss = Math.exp(-Math.pow((y - 0.02) / 0.17, 2)) * Math.pow(cosT, 3.2);
    z += mouthGauss * 0.062;
  }

  // Soft natural clavicle drape pleats across the lower neck
  if (t < 0.36) {
    const drapeAmp = Math.pow(1 - t / 0.36, 1.15) * 0.028;
    const frontFactor = 0.35 + 0.65 * Math.max(0, cosT);
    const folds =
      Math.sin(theta * 5.2 + 0.55) * 0.6 +
      Math.cos(theta * 8.5 - 0.9) * 0.4 +
      Math.sin(theta * 2.4 + t * 4.0) * 0.35;
    z += folds * drapeAmp * frontFactor;
  }

  // Rounded U-shaped front chest bib matching balaclava-product-DzZ0T8SE-removebg-preview
  if (t < 0.24) {
    const hemProgress = 1 - t / 0.24;
    const sideAndBackLift =
      hemProgress *
      (0.24 * (1 - Math.max(0, cosT)) + 0.08 * Math.pow(Math.abs(sinT), 1.4));
    y += sideAndBackLift - hemProgress * 0.06 * Math.max(0, cosT);
  }

  return new THREE.Vector3(x, y, z);
}

function buildEyeSlitPerimeterPoints(segments = 96): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * Math.PI * 2;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const px = Math.sign(cosA) * Math.pow(Math.abs(cosA), 0.52) * EYE_HALF_W;
    const py = eyeContourPy(cosA, sinA);

    const theta = Math.asin(
      Math.max(-0.96, Math.min(0.96, px / MASK_EYE_SPEC.eyeCurveRefRx))
    );
    const t = (py - Y_MIN) / Y_SPAN;
    const surfacePt = sampleBalaclavaPoint(t, theta);
    const n = new THREE.Vector3(surfacePt.x, 0, surfacePt.z).normalize();
    surfacePt.addScaledVector(n, 0.006);
    pts.push(surfacePt);
  }
  return pts;
}

/**
 * Builds a shell geometry for a specific mask silhouette ('full-balaclava', 'neck-gaiter',
 * 'athletic-mask', or 'moto-hood') using shared cylindrical UV mapping.
 */
function buildShellGeometryForShape(shape: MaskShape): THREE.BufferGeometry {
  const uSegs = 128;
  const vSegs = 96;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const gridCols = uSegs + 1;
  const gridPts: THREE.Vector3[] = [];

  for (let iv = 0; iv <= vSegs; iv++) {
    const t = iv / vSegs;
    for (let iu = 0; iu <= uSegs; iu++) {
      const theta = -Math.PI + (iu / uSegs) * Math.PI * 2;
      const p = sampleBalaclavaPoint(t, theta);
      if (shape === 'athletic-mask' && Math.cos(theta) > 0) {
        p.z += 0.015;
      }
      gridPts.push(p);
      positions.push(p.x, p.y, p.z);

      const [, v] = computeCylindricalUv(
        p.x,
        p.y,
        p.z,
        MASK_EYE_SPEC.uvMinY,
        MASK_EYE_SPEC.uvMaxY
      );
      uvs.push(iu / uSegs, v);
    }
  }

  for (let iv = 0; iv < vSegs; iv++) {
    for (let iu = 0; iu < uSegs; iu++) {
      const a = iv * gridCols + iu;
      const b = a + 1;
      const c = (iv + 1) * gridCols + iu;
      const d = c + 1;

      const pA = gridPts[a];
      const pB = gridPts[b];
      const pC = gridPts[c];
      const pD = gridPts[d];
      const midX = (pA.x + pB.x + pC.x + pD.x) * 0.25;
      const midY = (pA.y + pB.y + pC.y + pD.y) * 0.25;
      const midZ = (pA.z + pB.z + pC.z + pD.z) * 0.25;

      if (shape === 'full-balaclava' || shape === 'moto-hood') {
        // Coarse quad skip strictly inside the eye opening; exact smooth rim is cut via 1024px alphaTest
        if (eyeSlitNormalizedRadius(midX, midY, midZ) < 0.78) {
          continue;
        }
      } else if (shape === 'neck-gaiter') {
        const maxNoseY = 0.26 - (1 - Math.max(0, midZ / 0.72)) * 0.14;
        if (midY > maxNoseY) {
          continue;
        }
      } else if (shape === 'athletic-mask') {
        const frontFactor = Math.max(0, midZ / 0.72);
        const topEdge = 0.26 - (1 - frontFactor) * 0.16;
        const botEdge = -0.34 + (1 - frontFactor) * 0.12;
        if (midY > topEdge || midY < botEdge) {
          continue;
        }
      }

      indices.push(a, b, d);
      indices.push(a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createBalaclavaRig(
  initialMap: THREE.Texture,
  bumpMap: THREE.Texture,
  headFaceMap: THREE.Texture
): BalaclavaRig {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const shellMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: initialMap,
    bumpMap,
    bumpScale: 0.008,
    alphaTest: 0.5,
    roughness: 0.88,
    metalness: 0.01,
    sheen: 0.10,
    sheenRoughness: 0.85,
    sheenColor: new THREE.Color(0xd1d5db),
    side: THREE.DoubleSide,
  });

  const trimMaterial = new THREE.MeshStandardMaterial({
    color: 0x18191c,
    roughness: 0.76,
    metalness: 0.04,
  });

  const seamMaterial = new THREE.MeshStandardMaterial({
    color: 0x222429,
    roughness: 0.72,
    metalness: 0.05,
  });
  disposables.push(shellMaterial, trimMaterial, seamMaterial);

  const shapeGroups = new Map<MaskShape, THREE.Group>();
  const shapes: MaskShape[] = ['full-balaclava', 'neck-gaiter', 'athletic-mask', 'moto-hood'];

  // Crisp, thin stitched eye-slit binding (matched to balaclava-product-DzZ0T8SE.png)
  const eyePts = buildEyeSlitPerimeterPoints(96);
  const eyeTrimGeo = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(eyePts, true),
    108,
    0.017,
    12,
    true
  );

  // Thin stitched hem binding along the curved U-bib collar
  const hemPts: THREE.Vector3[] = [];
  for (let i = 0; i < 72; i++) {
    const theta = -Math.PI + (i / 72) * Math.PI * 2;
    hemPts.push(sampleBalaclavaPoint(0.004, theta));
  }
  const hemGeo = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(hemPts, true),
    84,
    0.013,
    10,
    true
  );

  // Gaiter / Half-mask top nose-bridge elastic binding
  const gaiterTopPts: THREE.Vector3[] = [];
  for (let i = 0; i < 64; i++) {
    const theta = -Math.PI + (i / 64) * Math.PI * 2;
    const zApprox = Math.cos(theta);
    const maxY = 0.26 - (1 - Math.max(0, zApprox)) * 0.14;
    const t = (maxY - Y_MIN) / Y_SPAN;
    gaiterTopPts.push(sampleBalaclavaPoint(t, theta));
  }
  const gaiterTopGeo = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(gaiterTopPts, true),
    72,
    0.014,
    10,
    true
  );

  // Flatlock sagittal crown seam running cleanly from the top of the eye rim over the crown
  const crownPts: THREE.Vector3[] = [];
  const eyeTopT = (EYE_CY + EYE_HALF_H - Y_MIN) / Y_SPAN;
  for (let i = 0; i <= 22; i++) {
    const t = eyeTopT + (i / 22) * (0.996 - eyeTopT);
    const pt = sampleBalaclavaPoint(t, 0);
    pt.y += 0.002;
    pt.z += 0.002;
    crownPts.push(pt);
  }
  const crownBackPts: THREE.Vector3[] = [];
  for (let i = 1; i <= 18; i++) {
    const t = 0.996 - (i / 18) * 0.45;
    const pt = sampleBalaclavaPoint(t, Math.PI);
    pt.y += 0.002;
    pt.z -= 0.002;
    crownBackPts.push(pt);
  }
  const crownSeamGeo = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3([...crownPts, ...crownBackPts], false),
    60,
    0.005,
    8,
    false
  );

  // Subtle contoured chin-panel stitch for moto-hood (replaces thick horizontal bar)
  const motoChinPts: THREE.Vector3[] = [];
  for (let i = -14; i <= 14; i++) {
    const theta = (i / 14) * 0.85;
    const t = 0.40 + Math.abs(i / 14) * 0.12;
    const pt = sampleBalaclavaPoint(t, theta);
    pt.z += 0.003;
    motoChinPts.push(pt);
  }
  const motoStitchGeo = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(motoChinPts, false),
    32,
    0.005,
    8,
    false
  );

  disposables.push(eyeTrimGeo, hemGeo, gaiterTopGeo, crownSeamGeo, motoStitchGeo);

  for (const s of shapes) {
    const grp = new THREE.Group();
    const shellGeo = buildShellGeometryForShape(s);
    disposables.push(shellGeo);

    const mesh = new THREE.Mesh(shellGeo, shellMaterial);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    grp.add(mesh);

    if (s === 'full-balaclava' || s === 'moto-hood') {
      const eyeTrim = new THREE.Mesh(eyeTrimGeo, trimMaterial);
      eyeTrim.castShadow = true;
      grp.add(eyeTrim);
      grp.add(new THREE.Mesh(crownSeamGeo, seamMaterial));
      grp.add(new THREE.Mesh(hemGeo, trimMaterial));
      if (s === 'moto-hood') {
        grp.add(new THREE.Mesh(motoStitchGeo, seamMaterial));
      }
    } else if (s === 'neck-gaiter') {
      grp.add(new THREE.Mesh(gaiterTopGeo, trimMaterial));
      grp.add(new THREE.Mesh(hemGeo, trimMaterial));
    } else if (s === 'athletic-mask') {
      grp.add(new THREE.Mesh(gaiterTopGeo, trimMaterial));
    }

    grp.visible = s === 'full-balaclava';
    shapeGroups.set(s, grp);
    root.add(grp);
  }

  // Interior Sculpted Studio Head Form aligned precisely to EYE_CY = 0.355
  const mannequinGroup = new THREE.Group();
  const headFaceMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: headFaceMap,
    roughness: 0.72,
    metalness: 0.03,
  });
  const mannequinNeckMat = new THREE.MeshStandardMaterial({
    color: 0xb5aba2,
    roughness: 0.74,
    metalness: 0.03,
  });
  disposables.push(headFaceMaterial, mannequinNeckMat);

  // Rotate sphere -PI/2 around Y so UV u=0.5 faces +Z front cleanly
  const innerHeadGeo = new THREE.SphereGeometry(0.51, 44, 32);
  innerHeadGeo.rotateY(-Math.PI / 2);
  innerHeadGeo.scale(1.06, 1.24, 1.12);
  disposables.push(innerHeadGeo);
  const innerHead = new THREE.Mesh(innerHeadGeo, headFaceMaterial);
  innerHead.position.set(0, EYE_CY - 0.015, -0.02);
  mannequinGroup.add(innerHead);

  const innerNeckGeo = new THREE.CylinderGeometry(0.35, 0.36, 0.86, 28);
  disposables.push(innerNeckGeo);
  const innerNeck = new THREE.Mesh(innerNeckGeo, mannequinNeckMat);
  innerNeck.position.set(0, -0.42, -0.02);
  mannequinGroup.add(innerNeck);

  root.add(mannequinGroup);

  // Grounded studio contact shadow directly under the U-shaped bib hem (no turntable plinth)
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 256;
  shadowCanvas.height = 256;
  const sCtx = shadowCanvas.getContext('2d');
  if (sCtx) {
    const g = sCtx.createRadialGradient(128, 128, 18, 128, 128, 124);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.24)');
    g.addColorStop(0.6, 'rgba(0, 0, 0, 0.08)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    sCtx.fillStyle = g;
    sCtx.fillRect(0, 0, 256, 256);
  }
  const shadowTex = new THREE.CanvasTexture(shadowCanvas);
  const shadowGeo = new THREE.CircleGeometry(1.35, 48);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.75,
  });
  disposables.push(shadowTex, shadowGeo, shadowMat);
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.set(0, -1.318, 0);
  root.add(contactShadow);

  const floorGeo = new THREE.CircleGeometry(8.0, 48);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xf4f4f2,
    roughness: 0.94,
    metalness: 0.01,
  });
  disposables.push(floorGeo, floorMat);
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.set(0, -1.325, 0);
  floorMesh.receiveShadow = true;
  root.add(floorMesh);

  return {
    root,
    shellMaterial,
    trimMaterial,
    seamMaterial,
    headFaceMaterial,
    setShape: (shape: MaskShape) => {
      shapeGroups.forEach((grp, key) => {
        grp.visible = key === shape;
      });
    },
    setSubjectSkinTone: (skinHex: string | null) => {
      mannequinNeckMat.color.set(skinHex || '#b5aba2');
    },
    setGeneratedPbrMaps: (normalMap: THREE.Texture | null, roughnessMap: THREE.Texture | null) => {
      shellMaterial.normalMap = normalMap;
      if (normalMap) {
        shellMaterial.normalScale.set(0.45, 0.45);
      }
      shellMaterial.roughnessMap = roughnessMap;
      shellMaterial.needsUpdate = true;
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
