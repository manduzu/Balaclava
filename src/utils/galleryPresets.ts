import type { ActiveSubjectFace, MaskConfig } from '../types/mask';
import mayaRunnerImg from '../assets/images/gallery_face_woman_runner_1794768512512.jpg';
import kenjiCyclistImg from '../assets/images/gallery_face_man_cyclist_1794768511424.jpg';
import camilaAlpineImg from '../assets/images/gallery_face_woman_alpine_1794768512103.jpg';
import henrikCommuterImg from '../assets/images/gallery_face_man_commuter_1794768511104.jpg';

export interface GalleryPresetExample {
  id: string;
  title: string;
  subtitle: string;
  subject: ActiveSubjectFace;
  maskPatch: Partial<MaskConfig>;
}

export const GALLERY_PRESETS: GalleryPresetExample[] = [
  {
    id: 'runner-apex',
    title: 'Maya · Aero Half-Mask',
    subtitle: 'Athletic Mask · Signal Cobalt · "PACE 01"',
    subject: {
      id: 'maya-runner',
      label: 'Maya (Runner)',
      photoUrl: mayaRunnerImg,
      landmarks: {
        faceDetected: true,
        faceBox: { xMin: 0.36, yMin: 0.14, xMax: 0.65, yMax: 0.49 },
        leftEye: { x: 0.435, y: 0.305 },
        rightEye: { x: 0.555, y: 0.305 },
        noseBridge: { x: 0.495, y: 0.335 },
        chin: { x: 0.495, y: 0.485 },
        headYawDeg: 0,
        headRollDeg: 0,
        skinToneHex: '#8D5B42',
        hairToneHex: '#1C1917',
        confidenceLabel: 'Detected front portrait',
        source: 'local',
      },
    },
    maskPatch: {
      shape: 'athletic-mask',
      patternId: 'alpine-topo',
      baseColor: '#1E293B',
      trimColor: '#2563EB',
      customText: 'PACE 01',
      textColor: '#F8FAFC',
      textFont: 'athletic',
      textPlacement: 'mouth-front',
      textSize: 48,
      fabric: 'perforated-mesh',
    },
  },
  {
    id: 'cyclist-balaclava',
    title: 'Kenji · Full Balaclava',
    subtitle: 'Full Balaclava · Crimson Ridge · "VELO"',
    subject: {
      id: 'kenji-cyclist',
      label: 'Kenji (Cyclist)',
      photoUrl: kenjiCyclistImg,
      landmarks: {
        faceDetected: true,
        faceBox: { xMin: 0.34, yMin: 0.15, xMax: 0.66, yMax: 0.53 },
        leftEye: { x: 0.43, y: 0.32 },
        rightEye: { x: 0.57, y: 0.32 },
        noseBridge: { x: 0.50, y: 0.345 },
        chin: { x: 0.50, y: 0.52 },
        headYawDeg: 0,
        headRollDeg: 0,
        skinToneHex: '#D8A98B',
        hairToneHex: '#171717',
        confidenceLabel: 'Detected front portrait',
        source: 'local',
      },
    },
    maskPatch: {
      shape: 'full-balaclava',
      patternId: 'kinetic-ridge',
      baseColor: '#141517',
      trimColor: '#DC2626',
      customText: 'VELO',
      textColor: '#FFFFFF',
      textFont: 'athletic',
      textPlacement: 'mouth-front',
      textSize: 52,
      fabric: 'upf50-lycra',
    },
  },
  {
    id: 'alpine-gaiter',
    title: 'Camila · Alpine Gaiter',
    subtitle: 'Neck Gaiter · Olive Terrane · "SUMMIT"',
    subject: {
      id: 'camila-alpine',
      label: 'Camila (Alpine)',
      photoUrl: camilaAlpineImg,
      landmarks: {
        faceDetected: true,
        faceBox: { xMin: 0.34, yMin: 0.13, xMax: 0.66, yMax: 0.51 },
        leftEye: { x: 0.425, y: 0.31 },
        rightEye: { x: 0.575, y: 0.31 },
        noseBridge: { x: 0.50, y: 0.34 },
        chin: { x: 0.50, y: 0.505 },
        headYawDeg: 0,
        headRollDeg: 0,
        skinToneHex: '#C28D6B',
        hairToneHex: '#1C1917',
        confidenceLabel: 'Detected front portrait',
        source: 'local',
      },
    },
    maskPatch: {
      shape: 'neck-gaiter',
      patternId: 'olive-terrane',
      baseColor: '#252E23',
      trimColor: '#D97706',
      customText: 'SUMMIT',
      textColor: '#FEF3C7',
      textFont: 'mono',
      textPlacement: 'neck-collar',
      textSize: 44,
      fabric: 'thermal-fleece',
    },
  },
  {
    id: 'commuter-moto',
    title: 'Henrik · Moto Shield',
    subtitle: 'Moto Hood · Carbon Hex · "NORD 24"',
    subject: {
      id: 'henrik-commuter',
      label: 'Henrik (Commuter)',
      photoUrl: henrikCommuterImg,
      landmarks: {
        faceDetected: true,
        faceBox: { xMin: 0.34, yMin: 0.14, xMax: 0.66, yMax: 0.52 },
        leftEye: { x: 0.43, y: 0.315 },
        rightEye: { x: 0.57, y: 0.315 },
        noseBridge: { x: 0.50, y: 0.345 },
        chin: { x: 0.50, y: 0.515 },
        headYawDeg: 0,
        headRollDeg: 0,
        skinToneHex: '#DFB297',
        hairToneHex: '#5C4838',
        confidenceLabel: 'Detected front portrait',
        source: 'local',
      },
    },
    maskPatch: {
      shape: 'moto-hood',
      patternId: 'carbon-hex',
      baseColor: '#141517',
      trimColor: '#F4F4F5',
      customText: 'NORD 24',
      textColor: '#E2E8F0',
      textFont: 'sans',
      textPlacement: 'mouth-front',
      textSize: 42,
      fabric: 'satin-tech',
    },
  },
];
