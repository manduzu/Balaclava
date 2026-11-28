export type MaskShape = 'full-balaclava' | 'neck-gaiter' | 'athletic-mask' | 'moto-hood';

export type WrapMode =
  | 'full-cover'
  | 'mirror-360'
  | 'hero-fade'
  | 'kaleidoscope-360'
  | 'tile-repeat';

export type FabricFinish = 'upf50-lycra' | 'thermal-fleece' | 'perforated-mesh' | 'satin-tech';

export type TextFontStyle = 'athletic' | 'sans' | 'mono';

export type TextPlacement = 'mouth-front' | 'cheek-left' | 'neck-collar' | 'forehead';

export type MaskSize = 'S/M' | 'L/XL';

export type PackOption = 'single' | 'three-pack';

export type CameraPresetId = 'front' | 'three-quarter' | 'left' | 'back' | 'right' | 'top';

export interface MaskConfig {
  shape: MaskShape;
  patternId: string;
  imageName: string;
  imageDataUrl: string | null;
  wrapMode: WrapMode;
  scale: number;
  stretchX: number;
  stretchY: number;
  offsetX: number;
  offsetY: number;
  rotationDeg: number;
  baseColor: string;
  trimColor: string;
  customText: string;
  textColor: string;
  textFont: TextFontStyle;
  textPlacement: TextPlacement;
  textSize: number; // 24 to 76
  fabric: FabricFinish;
  size: MaskSize;
  pack: PackOption;
  showSeams: boolean;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface DetectedFaceLandmarks {
  faceDetected: boolean;
  faceBox: {
    xMin: number;
    yMin: number;
    xMax: number;
    yMax: number;
  };
  leftEye: Point2D;
  rightEye: Point2D;
  noseBridge: Point2D;
  chin: Point2D;
  headYawDeg: number;
  headRollDeg: number;
  skinToneHex: string;
  hairToneHex: string;
  confidenceLabel: string;
  source: 'gemini' | 'local';
}

export interface ActiveSubjectFace {
  id: string;
  label: string;
  photoUrl: string;
  landmarks: DetectedFaceLandmarks;
}

export interface AiStyleAnalysis {
  themeTitle: string;
  palette: string[];
  recommendedWrapMode: WrapMode;
  recommendedTrimColor: string;
  printNotes: string;
  source: 'gemini' | 'local';
}

export interface AngleSnapshot {
  angleDeg: number;
  label: string;
  presetId?: CameraPresetId;
  dataUrl: string;
}

export interface CartItem {
  id: string;
  config: MaskConfig;
  previewDataUrl: string;
  unitPrice: number;
  quantity: number;
  analysisTitle?: string;
}

export interface CheckoutFormData {
  fullName: string;
  email: string;
  address: string;
  city: string;
  postalCode: string;
}

export interface OrderConfirmation {
  orderNumber: string;
  createdAt: string;
  customerName: string;
  email: string;
  shippingAddress: string;
  itemsCount: number;
  subtotal: number;
  shipping: number;
  total: number;
}
