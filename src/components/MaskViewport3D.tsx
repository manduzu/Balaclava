import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type {
  ActiveSubjectFace,
  AngleSnapshot,
  CameraPresetId,
  MaskConfig,
} from '../types/mask';
import { createBalaclavaRig, type BalaclavaRig } from '../utils/maskGeometry';
import {
  composeSubjectHeadTextureCanvas,
  composeWrapTextureCanvas,
  generateFabricBumpCanvas,
  loadBalaclavaFabricAssets,
  type BalaclavaFabricAssets,
  type SampleArtwork,
} from '../utils/textureComposer';
import { PhotoFittedCanvas } from './PhotoFittedCanvas';
import { MaskStretcherEditor } from './MaskStretcherEditor';

interface MaskViewport3DProps {
  config: MaskConfig;
  samples: SampleArtwork[];
  activeSubject: ActiveSubjectFace | null;
  activePreset: { id: CameraPresetId; azimuthDeg?: number; seq: number };
  autoRotate: boolean;
  viewMode: '3d' | 'stretch' | 'photo';
  showLandmarks: boolean;
  onChangeViewMode: (mode: '3d' | 'stretch' | 'photo') => void;
  onToggleLandmarks: () => void;
  onToggleAutoRotate: () => void;
  onSelectPreset: (id: CameraPresetId) => void;
  onUpdateConfig: (patch: Partial<MaskConfig>) => void;
  onResetPlacement: () => void;
  onUploadArtworkFile: (file: File) => void;
  onSelectSample: (sample: SampleArtwork) => void;
  onSnapshotsReady: (snapshots: AngleSnapshot[], unwrappedDataUrl: string) => void;
}

const PRESET_VIEWS: Record<CameraPresetId, { pos: [number, number, number]; target: [number, number, number] }> = {
  front: { pos: [0, 0.04, 5.30], target: [0, -0.22, 0] },
  'three-quarter': { pos: [3.35, 0.48, 4.00], target: [0, -0.22, 0] },
  left: { pos: [-5.30, 0.06, 0.05], target: [0, -0.22, 0] },
  back: { pos: [0, 0.12, -5.30], target: [0, -0.22, 0] },
  right: { pos: [5.30, 0.06, 0.05], target: [0, -0.22, 0] },
  top: { pos: [0, 4.15, 2.45], target: [0, -0.04, 0] },
};

const ANGLE_DESCRIPTORS = [
  { angleDeg: 0, label: '0° Front Face', presetId: 'front' as CameraPresetId },
  { angleDeg: 45, label: '45° Front-Right', presetId: 'three-quarter' as CameraPresetId },
  { angleDeg: 90, label: '90° Right Profile', presetId: 'right' as CameraPresetId },
  { angleDeg: 135, label: '135° Back-Right' },
  { angleDeg: 180, label: '180° Rear Crown', presetId: 'back' as CameraPresetId },
  { angleDeg: 225, label: '225° Back-Left' },
  { angleDeg: 270, label: '270° Left Profile', presetId: 'left' as CameraPresetId },
  { angleDeg: 315, label: '315° Front-Left' },
];

const _camGoal = new THREE.Vector3();
const _targetGoal = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function MaskViewport3D({
  config,
  samples,
  activeSubject,
  activePreset,
  autoRotate,
  viewMode,
  showLandmarks,
  onChangeViewMode,
  onToggleLandmarks,
  onToggleAutoRotate,
  onSelectPreset,
  onUpdateConfig,
  onResetPlacement,
  onUploadArtworkFile,
  onSelectSample,
  onSnapshotsReady,
}: MaskViewport3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [currentAzimuthLabel, setCurrentAzimuthLabel] = useState('0° Front');

  const configRef = useRef(config);
  configRef.current = config;
  const subjectRef = useRef(activeSubject);
  subjectRef.current = activeSubject;
  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;
  const onSnapshotsRef = useRef(onSnapshotsReady);
  onSnapshotsRef.current = onSnapshotsReady;

  const sceneRefs = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    rig: BalaclavaRig;
    texCanvas: HTMLCanvasElement;
    colorTexture: THREE.CanvasTexture;
    headTexCanvas: HTMLCanvasElement;
    headFaceTexture: THREE.CanvasTexture;
    bumpTextures: Map<string, THREE.CanvasTexture>;
    pbrNormalTex: THREE.CanvasTexture | null;
    pbrRoughnessTex: THREE.CanvasTexture | null;
    loadedImg: HTMLImageElement | null;
    loadedImgUrl: string | null;
    loadedFaceImg: HTMLImageElement | null;
    loadedFaceUrl: string | null;
    fabricAssets: BalaclavaFabricAssets | null;
    isSoftwareGl: boolean;
    transitionActive: boolean;
    requestRender: () => void;
    captureAllAngles: () => void;
  } | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = Math.max(300, container.clientWidth);
    const height = Math.max(300, container.clientHeight);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvasEl = renderer.domElement;
    canvasEl.style.width = '100%';
    canvasEl.style.height = '100%';
    canvasEl.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(canvasEl);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleContextRestored = () => {
      setContextLost(false);
      requestRender();
    };
    canvasEl.addEventListener('webglcontextlost', handleContextLost);
    canvasEl.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf4f4f2);
    scene.fog = new THREE.Fog(0xf4f4f2, 9.0, 19);

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 50);
    camera.position.set(0, 0.04, 5.30);

    const controls = new OrbitControls(camera, canvasEl);
    controls.target.set(0, -0.22, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 2.6;
    controls.maxDistance = 6.5;
    controls.minPolarAngle = 0.22;
    controls.maxPolarAngle = Math.PI * 0.56;
    controls.autoRotate = false;
    controls.autoRotateSpeed = 1.8;

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.55;
    pmremGenerator.dispose();

    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x78716c, 0.58);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.38);
    keyLight.position.set(2.8, 3.6, 3.2);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -2.2;
      keyLight.shadow.camera.right = 2.2;
      keyLight.shadow.camera.top = 2.2;
      keyLight.shadow.camera.bottom = -2.2;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe0f2fe, 0.65);
    rimLight.position.set(-2.6, 1.8, -2.8);
    scene.add(rimLight);

    const texCanvas = document.createElement('canvas');
    texCanvas.width = 1024;
    texCanvas.height = 1024;
    composeWrapTextureCanvas(texCanvas, configRef.current, null);

    const colorTexture = new THREE.CanvasTexture(texCanvas);
    colorTexture.colorSpace = THREE.SRGBColorSpace;
    colorTexture.wrapS = THREE.RepeatWrapping;
    colorTexture.wrapT = THREE.ClampToEdgeWrapping;
    colorTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();

    const headTexCanvas = document.createElement('canvas');
    headTexCanvas.width = 1024;
    headTexCanvas.height = 1024;
    composeSubjectHeadTextureCanvas(headTexCanvas, null, null);
    const headFaceTexture = new THREE.CanvasTexture(headTexCanvas);
    headFaceTexture.colorSpace = THREE.SRGBColorSpace;
    headFaceTexture.minFilter = THREE.LinearFilter;
    headFaceTexture.magFilter = THREE.LinearFilter;
    headFaceTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();

    const bumpCanvas = generateFabricBumpCanvas(configRef.current.fabric);
    const bumpTex = new THREE.CanvasTexture(bumpCanvas);
    bumpTex.wrapS = THREE.RepeatWrapping;
    bumpTex.wrapT = THREE.RepeatWrapping;
    bumpTex.repeat.set(8, 8);
    const bumpTextures = new Map<string, THREE.CanvasTexture>([[configRef.current.fabric, bumpTex]]);

    const rig = createBalaclavaRig(colorTexture, bumpTex, headFaceTexture);
    rig.setShape(configRef.current.shape);
    scene.add(rig.root);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const snapSize = 256;
    const snapTarget = new THREE.WebGLRenderTarget(snapSize, snapSize, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
    });
    const snapCamera = new THREE.PerspectiveCamera(38, 1, 0.1, 50);
    const snapCanvas = document.createElement('canvas');
    snapCanvas.width = snapSize;
    snapCanvas.height = snapSize;
    const snapCtx = snapCanvas.getContext('2d');
    const pixelBuf = new Uint8Array(snapSize * snapSize * 4);

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let transitionActive = false;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    }

    function updateAzimuthReadout() {
      const dx = camera.position.x - controls.target.x;
      const dz = camera.position.z - controls.target.z;
      let deg = Math.round((Math.atan2(dx, dz) * 180) / Math.PI);
      if (deg < 0) deg += 360;
      const cardinal =
        deg < 23 || deg >= 338
          ? 'Front'
          : deg < 68
          ? 'Front-Right'
          : deg < 113
          ? 'Right'
          : deg < 158
          ? 'Back-Right'
          : deg < 203
          ? 'Back'
          : deg < 248
          ? 'Back-Left'
          : deg < 293
          ? 'Left'
          : 'Front-Left';
      setCurrentAzimuthLabel(`${deg}° ${cardinal}`);
    }

    function requestRender() {
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame((now) => {
        renderDirty = false;
        const delta = Math.min(0.1, (now - lastTime) / 1000);
        lastTime = now;

        if (transitionActive) {
          const alpha = 1 - Math.exp(-8 * delta);
          camera.position.lerp(_camGoal, alpha);
          controls.target.lerp(_targetGoal, alpha);
          if (camera.position.distanceTo(_camGoal) < 0.015) {
            camera.position.copy(_camGoal);
            controls.target.copy(_targetGoal);
            transitionActive = false;
          }
        }

        controls.autoRotate = Boolean(autoRotateRef.current && !isSoftwareGl);
        controls.update();
        renderer.render(scene, camera);
        updateAzimuthReadout();

        const done = () => {
          renderBusy = false;
          if (renderDirty || transitionActive || (autoRotateRef.current && !isSoftwareGl)) {
            requestRender();
          }
        };

        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    function captureAllAngles() {
      if (!snapCtx) return;
      const prevTarget = renderer.getRenderTarget();
      const prevOutputColorSpace = renderer.outputColorSpace;

      const radius = 4.55;
      const snapshots: AngleSnapshot[] = [];

      renderer.setRenderTarget(snapTarget);
      for (const desc of ANGLE_DESCRIPTORS) {
        const rad = (desc.angleDeg * Math.PI) / 180;
        snapCamera.position.set(Math.sin(rad) * radius, 0.02, Math.cos(rad) * radius);
        snapCamera.lookAt(0, -0.08, 0);
        renderer.render(scene, snapCamera);
        renderer.readRenderTargetPixels(snapTarget, 0, 0, snapSize, snapSize, pixelBuf);

        const imgData = snapCtx.createImageData(snapSize, snapSize);
        for (let y = 0; y < snapSize; y++) {
          const srcRow = (snapSize - 1 - y) * snapSize * 4;
          const dstRow = y * snapSize * 4;
          for (let x = 0; x < snapSize * 4; x += 4) {
            imgData.data[dstRow + x] = Math.round(Math.pow(pixelBuf[srcRow + x] / 255, 1 / 2.2) * 255);
            imgData.data[dstRow + x + 1] = Math.round(Math.pow(pixelBuf[srcRow + x + 1] / 255, 1 / 2.2) * 255);
            imgData.data[dstRow + x + 2] = Math.round(Math.pow(pixelBuf[srcRow + x + 2] / 255, 1 / 2.2) * 255);
            imgData.data[dstRow + x + 3] = 255;
          }
        }
        snapCtx.putImageData(imgData, 0, 0);
        snapshots.push({
          angleDeg: desc.angleDeg,
          label: desc.label,
          presetId: desc.presetId,
          dataUrl: snapCanvas.toDataURL('image/png'),
        });
      }

      renderer.setRenderTarget(prevTarget);
      renderer.outputColorSpace = prevOutputColorSpace;

      const unwrappedDataUrl = texCanvas.toDataURL('image/png');
      onSnapshotsRef.current(snapshots, unwrappedDataUrl);
    }

    const handleControlStart = () => {
      transitionActive = false;
    };
    const handleControlChange = () => {
      requestRender();
    };
    controls.addEventListener('start', handleControlStart);
    controls.addEventListener('change', handleControlChange);

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(260, container.clientWidth);
      const h = Math.max(260, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(container);

    sceneRefs.current = {
      renderer,
      scene,
      camera,
      controls,
      rig,
      texCanvas,
      colorTexture,
      headTexCanvas,
      headFaceTexture,
      bumpTextures,
      pbrNormalTex: null,
      pbrRoughnessTex: null,
      loadedImg: null,
      loadedImgUrl: null,
      loadedFaceImg: null,
      loadedFaceUrl: null,
      fabricAssets: null,
      isSoftwareGl,
      transitionActive,
      requestRender,
      captureAllAngles,
    };

    let disposed = false;
    void loadBalaclavaFabricAssets().then((assets) => {
      if (disposed || !sceneRefs.current || !assets) return;
      sceneRefs.current.fabricAssets = assets;

      const normalTex = new THREE.CanvasTexture(assets.normalMap);
      normalTex.colorSpace = THREE.NoColorSpace;
      normalTex.wrapS = THREE.RepeatWrapping;
      normalTex.wrapT = THREE.ClampToEdgeWrapping;
      normalTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

      const roughTex = new THREE.CanvasTexture(assets.roughnessMap);
      roughTex.colorSpace = THREE.NoColorSpace;
      roughTex.wrapS = THREE.RepeatWrapping;
      roughTex.wrapT = THREE.ClampToEdgeWrapping;
      roughTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

      sceneRefs.current.pbrNormalTex = normalTex;
      sceneRefs.current.pbrRoughnessTex = roughTex;
      sceneRefs.current.rig.setGeneratedPbrMaps(normalTex, roughTex);

      composeWrapTextureCanvas(
        sceneRefs.current.texCanvas,
        configRef.current,
        sceneRefs.current.loadedImg,
        assets
      );
      sceneRefs.current.colorTexture.needsUpdate = true;
      sceneRefs.current.requestRender();
      sceneRefs.current.captureAllAngles();
    });

    requestRender();
    const initTimer = window.setTimeout(() => {
      captureAllAngles();
    }, 120);

    return () => {
      disposed = true;
      window.clearTimeout(initTimer);
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', handleControlStart);
      controls.removeEventListener('change', handleControlChange);
      canvasEl.removeEventListener('webglcontextlost', handleContextLost);
      canvasEl.removeEventListener('webglcontextrestored', handleContextRestored);
      controls.dispose();
      snapTarget.dispose();
      colorTexture.dispose();
      headFaceTexture.dispose();
      sceneRefs.current?.pbrNormalTex?.dispose();
      sceneRefs.current?.pbrRoughnessTex?.dispose();
      bumpTextures.forEach((t) => t.dispose());
      rig.dispose();
      renderer.dispose();
      sceneRefs.current = null;
    };
  }, []);

  // Update 3D Mask Shape, Texture, Custom Text, and Material Finishes
  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs) return;

    const applyTextureAndMaterials = (img: HTMLImageElement | null) => {
      refs.rig.setShape(config.shape);
      composeWrapTextureCanvas(refs.texCanvas, config, img, refs.fabricAssets);
      refs.colorTexture.needsUpdate = true;

      let bumpTex = refs.bumpTextures.get(config.fabric);
      if (!bumpTex) {
        const bCanvas = generateFabricBumpCanvas(config.fabric);
        bumpTex = new THREE.CanvasTexture(bCanvas);
        bumpTex.wrapS = THREE.RepeatWrapping;
        bumpTex.wrapT = THREE.RepeatWrapping;
        bumpTex.repeat.set(8, 8);
        refs.bumpTextures.set(config.fabric, bumpTex);
      }
      refs.rig.shellMaterial.bumpMap = bumpTex;

      if (config.fabric === 'satin-tech') {
        refs.rig.shellMaterial.roughness = 0.45;
        refs.rig.shellMaterial.sheen = 0.28;
        refs.rig.shellMaterial.bumpScale = 0.004;
      } else if (config.fabric === 'thermal-fleece') {
        refs.rig.shellMaterial.roughness = 0.94;
        refs.rig.shellMaterial.sheen = 0.18;
        refs.rig.shellMaterial.bumpScale = 0.015;
      } else if (config.fabric === 'perforated-mesh') {
        refs.rig.shellMaterial.roughness = 0.78;
        refs.rig.shellMaterial.sheen = 0.08;
        refs.rig.shellMaterial.bumpScale = 0.018;
      } else {
        refs.rig.shellMaterial.roughness = 0.85;
        refs.rig.shellMaterial.sheen = 0.12;
        refs.rig.shellMaterial.bumpScale = 0.008;
      }

      refs.rig.trimMaterial.color.set(config.trimColor);
      refs.rig.seamMaterial.color.set(config.trimColor).multiplyScalar(0.85);
      refs.rig.shellMaterial.needsUpdate = true;
      refs.requestRender();
      refs.captureAllAngles();
    };

    if (!config.imageDataUrl) {
      refs.loadedImg = null;
      refs.loadedImgUrl = null;
      applyTextureAndMaterials(null);
      return;
    }

    if (refs.loadedImgUrl === config.imageDataUrl && refs.loadedImg) {
      applyTextureAndMaterials(refs.loadedImg);
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled || !sceneRefs.current) return;
      sceneRefs.current.loadedImg = img;
      sceneRefs.current.loadedImgUrl = config.imageDataUrl;
      applyTextureAndMaterials(img);
    };
    img.src = config.imageDataUrl;

    return () => {
      cancelled = true;
    };
  }, [config]);

  // Project Active Subject Face Photo & AI Landmarks onto the 3D Head Form
  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs) return;

    if (!activeSubject) {
      refs.loadedFaceImg = null;
      refs.loadedFaceUrl = null;
      refs.rig.setSubjectSkinTone(null);
      composeSubjectHeadTextureCanvas(refs.headTexCanvas, null, null);
      refs.headFaceTexture.needsUpdate = true;
      refs.requestRender();
      refs.captureAllAngles();
      return;
    }

    refs.rig.setSubjectSkinTone(activeSubject.landmarks.skinToneHex);

    if (refs.loadedFaceUrl === activeSubject.photoUrl && refs.loadedFaceImg) {
      composeSubjectHeadTextureCanvas(
        refs.headTexCanvas,
        refs.loadedFaceImg,
        activeSubject.landmarks
      );
      refs.headFaceTexture.needsUpdate = true;
      refs.requestRender();
      refs.captureAllAngles();
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled || !sceneRefs.current) return;
      sceneRefs.current.loadedFaceImg = img;
      sceneRefs.current.loadedFaceUrl = activeSubject.photoUrl;
      composeSubjectHeadTextureCanvas(
        sceneRefs.current.headTexCanvas,
        img,
        activeSubject.landmarks
      );
      sceneRefs.current.headFaceTexture.needsUpdate = true;
      sceneRefs.current.requestRender();
      sceneRefs.current.captureAllAngles();
    };
    img.src = activeSubject.photoUrl;

    return () => {
      cancelled = true;
    };
  }, [activeSubject]);

  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs || activePreset.seq === 0) return;

    if (typeof activePreset.azimuthDeg === 'number') {
      const rad = (activePreset.azimuthDeg * Math.PI) / 180;
      const radius = 4.95;
      _camGoal.set(Math.sin(rad) * radius, 0.06, Math.cos(rad) * radius);
      _targetGoal.set(0, -0.22, 0);
    } else {
      const preset = PRESET_VIEWS[activePreset.id];
      _camGoal.set(...preset.pos);
      _targetGoal.set(...preset.target);
    }

    if (refs.isSoftwareGl) {
      refs.camera.position.copy(_camGoal);
      refs.controls.target.copy(_targetGoal);
      refs.controls.update();
      refs.transitionActive = false;
    } else {
      refs.transitionActive = true;
    }
    refs.requestRender();
  }, [activePreset]);

  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs) return;
    refs.requestRender();
  }, [autoRotate, viewMode]);

  const presetButtons: Array<{ id: CameraPresetId; label: string }> = [
    { id: 'front', label: 'Front' },
    { id: 'three-quarter', label: '3/4 View' },
    { id: 'left', label: 'Left' },
    { id: 'back', label: 'Back' },
    { id: 'right', label: 'Right' },
    { id: 'top', label: 'Crown' },
  ];

  return (
    <div className="relative w-full h-[460px] sm:h-[540px] lg:h-[640px] rounded-2xl overflow-hidden bg-[#ECECE8] border border-black/8">
      {/* WebGL Canvas (always keep layout size intact so switching tabs never collapses or clears the buffer) */}
      <div
        ref={mountRef}
        data-testid="mask-3d-viewport"
        data-angle={currentAzimuthLabel}
        className={`w-full h-full cursor-grab active:cursor-grabbing ${
          viewMode === '3d' ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        aria-label="Interactive 360-degree 3D custom printed balaclava mask preview"
      />

      {/* Interactive Stretcher Grab & Fabric Alignment Editor */}
      {viewMode === 'stretch' && (
        <div className="absolute inset-0 z-10">
          <MaskStretcherEditor
            config={config}
            samples={samples}
            onUpdateConfig={onUpdateConfig}
            onResetPlacement={onResetPlacement}
            onUploadArtworkFile={onUploadArtworkFile}
            onSelectSample={onSelectSample}
            onBackTo3D={() => onChangeViewMode('3d')}
          />
        </div>
      )}

      {/* 2D AI Face-Fitted Photo Composite View */}
      {viewMode === 'photo' && activeSubject && (
        <div
          className="absolute inset-0 z-10 w-full h-full flex items-center justify-center bg-[#E4E4E0] p-4"
          data-testid="photo-fitted-viewport"
        >
          <div className="relative h-full max-w-full aspect-square rounded-xl overflow-hidden border border-black/10 bg-[#ECECE8]">
            <PhotoFittedCanvas
              photoUrl={activeSubject.photoUrl}
              landmarks={activeSubject.landmarks}
              config={config}
              showLandmarks={showLandmarks}
              alt={`AI face-fitted mask preview on ${activeSubject.label}`}
            />
          </div>
        </div>
      )}

      {contextLost && viewMode === '3d' && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#ECECE8] text-[#141517] p-6 text-center">
          <p className="font-display text-lg font-semibold">3D Preview Context Paused</p>
          <p className="mt-1 text-sm text-[#5A5D65]">
            Your browser temporarily suspended WebGL rendering. Reload the page to restore live 360° orbit.
          </p>
        </div>
      )}

      {/* Top Row: Subject/Angle Unboxed Readout + Mode Switch */}
      <div className="absolute top-4 left-5 right-5 z-20 flex items-center justify-between gap-4 pointer-events-none">
        <div className="flex items-center gap-2 text-xs font-medium text-[#3B3E45]">
          <span>{activeSubject ? `Face: ${activeSubject.label}` : '360° Live Mask'}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular text-[#141517]">
            {viewMode === 'photo'
              ? 'AI Photo Fit'
              : viewMode === 'stretch'
              ? `Stretch & Align · ${config.scale.toFixed(2)}x · W ${config.stretchX.toFixed(2)}x · H ${config.stretchY.toFixed(2)}x`
              : currentAzimuthLabel}
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-1 p-1 rounded-lg bg-white/95 border border-black/10 shadow-sm">
          <button
            type="button"
            onClick={() => onChangeViewMode('3d')}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              viewMode === '3d' ? 'bg-[#141517] text-white' : 'text-[#5A5D65] hover:text-[#141517]'
            }`}
          >
            3D 360°
          </button>
          <button
            type="button"
            onClick={() => onChangeViewMode('stretch')}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              viewMode === 'stretch'
                ? 'bg-[#141517] text-white'
                : 'text-[#5A5D65] hover:text-[#141517]'
            }`}
          >
            Stretch &amp; Align
          </button>
          {activeSubject && (
            <button
              type="button"
              onClick={() => onChangeViewMode('photo')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'photo'
                  ? 'bg-[#141517] text-white'
                  : 'text-[#5A5D65] hover:text-[#141517]'
              }`}
            >
              Photo Fit
            </button>
          )}
        </div>
      </div>

      {/* Bottom Controls Bar */}
      {viewMode === '3d' && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center justify-center gap-1 rounded-xl bg-white/95 border border-black/10 px-2 py-1.5 shadow-sm overflow-x-auto max-w-[95%]">
          {presetButtons.map((btn) => {
            const isActive = activePreset.id === btn.id && activePreset.azimuthDeg === undefined;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => onSelectPreset(btn.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-[#141517] text-white'
                    : 'text-[#3B3E45] hover:text-[#141517] hover:bg-black/5'
                }`}
              >
                {btn.label}
              </button>
            );
          })}
          <span className="h-4 w-px bg-black/10 mx-1 shrink-0" aria-hidden="true" />
          <button
            type="button"
            onClick={onToggleAutoRotate}
            aria-pressed={autoRotate}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              autoRotate
                ? 'bg-[#2563EB] text-white'
                : 'text-[#3B3E45] hover:text-[#141517] hover:bg-black/5'
            }`}
          >
            {autoRotate ? 'Stop Spin' : '360° Spin'}
          </button>
        </div>
      )}

      {viewMode === 'photo' && activeSubject && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-2 rounded-xl bg-white/95 border border-black/10 px-3 py-1.5 shadow-sm">
          <span className="text-xs text-[#5A5D65] whitespace-nowrap">
            {activeSubject.landmarks.confidenceLabel || 'Face fitted'}
          </span>
          <span className="h-4 w-px bg-black/10" aria-hidden="true" />
          <button
            type="button"
            onClick={onToggleLandmarks}
            aria-pressed={showLandmarks}
            className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              showLandmarks
                ? 'bg-[#2563EB] text-white'
                : 'text-[#3B3E45] hover:text-[#141517] hover:bg-black/5'
            }`}
          >
            {showLandmarks ? 'Hide Landmarks' : 'Show Landmarks'}
          </button>
        </div>
      )}
    </div>
  );
}
