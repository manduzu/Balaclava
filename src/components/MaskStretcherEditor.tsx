import { useCallback, useEffect, useRef, useState } from 'react';
import { Move, RotateCw, Upload, Sparkles, Maximize2, Crosshair, RotateCcw } from 'lucide-react';
import type { MaskConfig } from '../types/mask';
import {
  composeWrapTextureCanvas,
  loadBalaclavaFabricAssets,
  type BalaclavaFabricAssets,
  type SampleArtwork,
} from '../utils/textureComposer';
import { clamp, computeCoverRect, normalizeConfigPlacement } from '../utils/textureMath';

interface MaskStretcherEditorProps {
  config: MaskConfig;
  samples: SampleArtwork[];
  onUpdateConfig: (patch: Partial<MaskConfig>) => void;
  onResetPlacement: () => void;
  onUploadArtworkFile: (file: File) => void;
  onSelectSample: (sample: SampleArtwork) => void;
  onBackTo3D: () => void;
}

type DragHandle =
  | 'move'
  | 'nw'
  | 'ne'
  | 'sw'
  | 'se'
  | 'n'
  | 's'
  | 'w'
  | 'e'
  | 'rotate';

interface BoxGeometry {
  maskLeft: number;
  maskTop: number;
  maskW: number;
  maskH: number;
  cx: number;
  cy: number;
  boxW: number;
  boxH: number;
  baseBoxW: number;
  baseBoxH: number;
  rotationDeg: number;
}

export function MaskStretcherEditor({
  config,
  samples,
  onUpdateConfig,
  onResetPlacement,
  onUploadArtworkFile,
  onSelectSample,
  onBackTo3D,
}: MaskStretcherEditorProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [stageSize, setStageSize] = useState({ width: 640, height: 560 });
  const [fabricAssets, setFabricAssets] = useState<BalaclavaFabricAssets | null>(null);
  const [loadedImg, setLoadedImg] = useState<HTMLImageElement | null>(null);
  const [activeDrag, setActiveDrag] = useState<DragHandle | null>(null);

  const configRef = useRef(config);
  configRef.current = config;
  const onUpdateRef = useRef(onUpdateConfig);
  onUpdateRef.current = onUpdateConfig;

  // Track stage container size cleanly
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const w = Math.max(320, el.clientWidth);
      const h = Math.max(320, el.clientHeight);
      setStageSize({ width: w, height: h });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Load photographic balaclava mask silhouette & fold shading
  useEffect(() => {
    let cancelled = false;
    void loadBalaclavaFabricAssets().then((assets) => {
      if (!cancelled && assets) setFabricAssets(assets);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Load active outer mask image
  useEffect(() => {
    if (!config.imageDataUrl) {
      setLoadedImg(null);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!cancelled) setLoadedImg(img);
    };
    img.src = config.imageDataUrl;
    return () => {
      cancelled = true;
    };
  }, [config.imageDataUrl]);

  // Compute exact 1:1 stage geometry mapping between UV texture and front balaclava mask silhouette
  const computeBoxGeometry = useCallback((): BoxGeometry => {
    const { width, height } = stageSize;
    const aspect = fabricAssets?.frontAspect ?? 1.24;
    const padY = 72;
    const maxMaskH = Math.max(200, height - padY * 2);
    const maxMaskW = Math.max(180, width - 96);
    let maskH = maxMaskH;
    let maskW = maskH / aspect;
    if (maskW > maxMaskW) {
      maskW = maxMaskW;
      maskH = maskW * aspect;
    }

    const maskLeft = (width - maskW) * 0.5;
    const maskTop = (height - maskH) * 0.5 - 2;

    const imgW = loadedImg?.width || 768;
    const imgH = loadedImg?.height || 768;
    const placement = normalizeConfigPlacement(config, imgW, imgH);
    const texSize = 1024;
    const frontUvSpanW = texSize * 0.5;

    let rectWuv: number;
    let rectHuv: number;
    let cxNormY: number;

    if (config.wrapMode === 'full-cover') {
      const rect = computeCoverRect(
        texSize,
        imgW,
        imgH,
        placement.scale,
        placement.offsetX,
        placement.offsetY,
        placement.stretchX,
        placement.stretchY
      );
      rectWuv = rect.width;
      rectHuv = rect.height;
      cxNormY = 0.5 - placement.offsetY * 0.5;
    } else {
      rectWuv = texSize * 0.56 * placement.scale * placement.stretchX;
      rectHuv = ((texSize * 0.56 * placement.scale) / placement.aspectRatio) * placement.stretchY;
      cxNormY = 0.52 - placement.offsetY * 0.5;
    }

    const boxW = (rectWuv / frontUvSpanW) * maskW;
    const boxH = (rectHuv / texSize) * maskH;
    const baseBoxW = boxW / Math.max(0.1, placement.stretchX);
    const baseBoxH = boxH / Math.max(0.1, placement.stretchY);

    const cx = maskLeft + (0.5 + placement.offsetX) * maskW;
    const cy = maskTop + cxNormY * maskH;

    return {
      maskLeft,
      maskTop,
      maskW,
      maskH,
      cx,
      cy,
      boxW,
      boxH,
      baseBoxW,
      baseBoxH,
      rotationDeg: config.rotationDeg,
    };
  }, [config, fabricAssets, loadedImg, stageSize]);

  const geom = computeBoxGeometry();

  // Render live fabric-masked preview + translucent outer bleed guide onto 2D stage canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { width, height } = stageSize;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    // Subtle studio alignment grid
    ctx.strokeStyle = 'rgba(20, 21, 23, 0.045)';
    ctx.lineWidth = 1;
    const gridStep = 32;
    for (let x = geom.maskLeft % gridStep; x < width; x += gridStep) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = geom.maskTop % gridStep; y < height; y += gridStep) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Center symmetry vertical & eye-level alignment guides
    ctx.save();
    ctx.strokeStyle = 'rgba(37, 99, 235, 0.16)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(geom.maskLeft + geom.maskW * 0.5, 24);
    ctx.lineTo(geom.maskLeft + geom.maskW * 0.5, height - 40);
    const eyeY =
      geom.maskTop + (fabricAssets?.frontEyeCenterNormY ?? 0.315) * geom.maskH;
    ctx.moveTo(24, eyeY);
    ctx.lineTo(width - 24, eyeY);
    ctx.stroke();
    ctx.restore();

    // 1. Draw translucent overhang bleed of the placed artwork outside the mask so user sees full image bounds
    if (loadedImg) {
      ctx.save();
      ctx.translate(geom.cx, geom.cy);
      ctx.rotate((geom.rotationDeg * Math.PI) / 180);
      ctx.globalAlpha = 0.24;
      ctx.drawImage(loadedImg, -geom.boxW * 0.5, -geom.boxH * 0.5, geom.boxW, geom.boxH);
      ctx.restore();
    }

    // 2. Render live 1024px cylindrical texture and mask it tightly to the balaclava front silhouette + cloth folds
    const texCanvas = document.createElement('canvas');
    composeWrapTextureCanvas(texCanvas, config, loadedImg, fabricAssets);

    if (fabricAssets) {
      const tw = fabricAssets.frontSilhouetteMask.width;
      const th = fabricAssets.frontSilhouetteMask.height;
      const comp = document.createElement('canvas');
      comp.width = tw;
      comp.height = th;
      const cCtx = comp.getContext('2d');
      if (cCtx) {
        cCtx.drawImage(
          texCanvas,
          texCanvas.width * 0.25,
          texCanvas.height * 0.015,
          texCanvas.width * 0.5,
          texCanvas.height * 0.97,
          0,
          0,
          tw,
          th
        );

        // Multiply real balaclava crease shading onto the print
        cCtx.globalCompositeOperation = 'multiply';
        cCtx.globalAlpha = loadedImg ? 0.86 : 0.45;
        cCtx.drawImage(fabricAssets.frontFoldShading, 0, 0, tw, th);
        cCtx.globalAlpha = 1;

        // Mask cleanly to the uploaded transparent balaclava silhouette (including eye slit cutout)
        cCtx.globalCompositeOperation = 'destination-in';
        cCtx.drawImage(fabricAssets.frontSilhouetteMask, 0, 0, tw, th);
        cCtx.globalCompositeOperation = 'source-over';

        // Crisp subtle drop shadow + sharp masked balaclava composite
        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.14)';
        ctx.shadowBlur = 18;
        ctx.shadowOffsetY = 8;
        ctx.drawImage(comp, geom.maskLeft, geom.maskTop, geom.maskW, geom.maskH);
        ctx.restore();
      }
    }

    ctx.restore();
  }, [config, fabricAssets, geom, loadedImg, stageSize]);

  const dragStateRef = useRef<{
    handle: DragHandle;
    startX: number;
    startY: number;
    startConfig: MaskConfig;
    startGeom: BoxGeometry;
    startAngleRad: number;
  } | null>(null);

  const startHandleDrag = (handle: DragHandle, clientX: number, clientY: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    const startAngleRad = Math.atan2(localY - geom.cy, localX - geom.cx);

    dragStateRef.current = {
      handle,
      startX: clientX,
      startY: clientY,
      startConfig: { ...configRef.current },
      startGeom: { ...geom },
      startAngleRad,
    };
    setActiveDrag(handle);
  };

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const drag = dragStateRef.current;
      if (!drag) return;

      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      const { startConfig, startGeom, handle } = drag;

      if (handle === 'move') {
        const nextOffsetX = clamp(
          Number((startConfig.offsetX + dx / Math.max(120, startGeom.maskW)).toFixed(3)),
          -0.5,
          0.5
        );
        const nextOffsetY = clamp(
          Number((startConfig.offsetY - (2 * dy) / Math.max(160, startGeom.maskH)).toFixed(3)),
          -0.5,
          0.5
        );
        onUpdateRef.current({ offsetX: nextOffsetX, offsetY: nextOffsetY });
        return;
      }

      if (handle === 'rotate') {
        const rect = stageRef.current?.getBoundingClientRect();
        if (!rect) return;
        const localX = e.clientX - rect.left;
        const localY = e.clientY - rect.top;
        const curAngleRad = Math.atan2(localY - startGeom.cy, localX - startGeom.cx);
        let deltaDeg = ((curAngleRad - drag.startAngleRad) * 180) / Math.PI;
        if (deltaDeg > 180) deltaDeg -= 360;
        if (deltaDeg < -180) deltaDeg += 360;
        let nextDeg = Math.round(startConfig.rotationDeg + deltaDeg);
        if (nextDeg > 180) nextDeg -= 360;
        if (nextDeg < -180) nextDeg += 360;
        onUpdateRef.current({ rotationDeg: clamp(nextDeg, -180, 180) });
        return;
      }

      // Project pointer delta into the rotated artwork box's local coordinate frame
      const rad = (startConfig.rotationDeg * Math.PI) / 180;
      const cosR = Math.cos(rad);
      const sinR = Math.sin(rad);
      const localDx = dx * cosR + dy * sinR;
      const localDy = -dx * sinR + dy * cosR;

      if (handle === 'w' || handle === 'e') {
        const sign = handle === 'e' ? 1 : -1;
        const nextBoxW = Math.max(40, startGeom.boxW + sign * 2 * localDx);
        const nextStretchX = clamp(
          Number((nextBoxW / Math.max(1, startGeom.baseBoxW)).toFixed(2)),
          0.4,
          2.4
        );
        onUpdateRef.current({ stretchX: nextStretchX });
        return;
      }

      if (handle === 'n' || handle === 's') {
        const sign = handle === 's' ? 1 : -1;
        const nextBoxH = Math.max(40, startGeom.boxH + sign * 2 * localDy);
        const nextStretchY = clamp(
          Number((nextBoxH / Math.max(1, startGeom.baseBoxH)).toFixed(2)),
          0.4,
          2.4
        );
        onUpdateRef.current({ stretchY: nextStretchY });
        return;
      }

      // Corner handle: proportional uniform resize (`scale`)
      const signX = handle.includes('e') ? 1 : -1;
      const signY = handle.includes('s') ? 1 : -1;
      const projDelta =
        (signX * localDx * startGeom.boxW + signY * localDy * startGeom.boxH) /
        Math.max(1, Math.hypot(startGeom.boxW, startGeom.boxH));
      const diagStart = Math.hypot(startGeom.boxW, startGeom.boxH) * 0.5;
      const ratio = Math.max(0.25, (diagStart + projDelta) / Math.max(1, diagStart));
      const nextScale = clamp(Number((startConfig.scale * ratio).toFixed(2)), 0.4, 2.6);
      onUpdateRef.current({ scale: nextScale });
    };

    const handlePointerUp = () => {
      if (dragStateRef.current) {
        dragStateRef.current = null;
        setActiveDrag(null);
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, []);

  const handleQuickSample = () => {
    const sample = samples.find((s) => s.id === 'kinetic-ridge') ?? samples[1] ?? samples[0];
    if (sample) onSelectSample(sample);
  };

  const hasArtwork = Boolean(config.imageDataUrl);
  const clampedBoxW = Math.max(44, geom.boxW);
  const clampedBoxH = Math.max(44, geom.boxH);

  return (
    <div
      ref={stageRef}
      data-testid="mask-stretcher-editor"
      className="relative w-full h-full select-none overflow-hidden bg-[#ECECE8]"
    >
      <canvas ref={canvasRef} className="block w-full h-full" />

      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onUploadArtworkFile(f);
          e.target.value = '';
        }}
      />

      {/* Interactive 9-Handle Free-Transform Stretcher Grab Box */}
      {hasArtwork && (
        <div
          data-testid="stretcher-box"
          data-dragging={activeDrag ?? ''}
          style={{
            left: `${geom.cx}px`,
            top: `${geom.cy}px`,
            width: `${clampedBoxW}px`,
            height: `${clampedBoxH}px`,
            transform: `translate(-50%, -50%) rotate(${geom.rotationDeg}deg)`,
          }}
          className="absolute pointer-events-none"
        >
          {/* Draggable interior alignment region */}
          <button
            type="button"
            data-handle="move"
            aria-label="Drag artwork to align on mask"
            onPointerDown={(e) => {
              e.preventDefault();
              startHandleDrag('move', e.clientX, e.clientY);
            }}
            className="pointer-events-auto absolute inset-0 border-[1.5px] border-[#2563EB] bg-[#2563EB]/[0.03] hover:bg-[#2563EB]/[0.07] cursor-move focus:outline-none"
          >
            {/* Center Crosshair */}
            <span
              className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-white/95 border border-[#2563EB] flex items-center justify-center shadow-sm"
              aria-hidden="true"
            >
              <Move className="w-2.5 h-2.5 text-[#2563EB]" />
            </span>
          </button>

          {/* Rotation stem + knob */}
          <div
            className="pointer-events-none absolute left-1/2 -top-7 -translate-x-1/2 w-px h-7 bg-[#2563EB]"
            aria-hidden="true"
          />
          <button
            type="button"
            data-handle="rotate"
            aria-label="Rotate outer mask artwork"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              startHandleDrag('rotate', e.clientX, e.clientY);
            }}
            className="pointer-events-auto absolute left-1/2 -top-10 -translate-x-1/2 w-6 h-6 rounded-full bg-white border-[1.5px] border-[#2563EB] shadow-sm flex items-center justify-center text-[#2563EB] hover:bg-[#2563EB] hover:text-white transition-colors cursor-grab active:cursor-grabbing"
          >
            <RotateCw className="w-3 h-3" />
          </button>

          {/* 4 Edge Stretch Handles (Width = w/e, Height = n/s) */}
          <button
            type="button"
            data-handle="n"
            aria-label="Stretch artwork vertically from top edge"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              startHandleDrag('n', e.clientX, e.clientY);
            }}
            className="pointer-events-auto absolute left-1/2 -top-1.5 -translate-x-1/2 w-7 h-3 rounded-full bg-white border-[1.5px] border-[#2563EB] shadow-sm cursor-ns-resize hover:bg-[#2563EB]"
          />
          <button
            type="button"
            data-handle="s"
            aria-label="Stretch artwork vertically from bottom edge"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              startHandleDrag('s', e.clientX, e.clientY);
            }}
            className="pointer-events-auto absolute left-1/2 -bottom-1.5 -translate-x-1/2 w-7 h-3 rounded-full bg-white border-[1.5px] border-[#2563EB] shadow-sm cursor-ns-resize hover:bg-[#2563EB]"
          />
          <button
            type="button"
            data-handle="w"
            aria-label="Stretch artwork horizontally from left edge"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              startHandleDrag('w', e.clientX, e.clientY);
            }}
            className="pointer-events-auto absolute -left-1.5 top-1/2 -translate-y-1/2 w-3 h-7 rounded-full bg-white border-[1.5px] border-[#2563EB] shadow-sm cursor-ew-resize hover:bg-[#2563EB]"
          />
          <button
            type="button"
            data-handle="e"
            aria-label="Stretch artwork horizontally from right edge"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              startHandleDrag('e', e.clientX, e.clientY);
            }}
            className="pointer-events-auto absolute -right-1.5 top-1/2 -translate-y-1/2 w-3 h-7 rounded-full bg-white border-[1.5px] border-[#2563EB] shadow-sm cursor-ew-resize hover:bg-[#2563EB]"
          />

          {/* 4 Corner Proportional Scale Handles */}
          <button
            type="button"
            data-handle="nw"
            aria-label="Scale artwork from top-left corner"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              startHandleDrag('nw', e.clientX, e.clientY);
            }}
            className="pointer-events-auto absolute -left-1.5 -top-1.5 w-3.5 h-3.5 rounded-sm bg-white border-[1.5px] border-[#2563EB] shadow-sm cursor-nwse-resize hover:bg-[#2563EB]"
          />
          <button
            type="button"
            data-handle="ne"
            aria-label="Scale artwork from top-right corner"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              startHandleDrag('ne', e.clientX, e.clientY);
            }}
            className="pointer-events-auto absolute -right-1.5 -top-1.5 w-3.5 h-3.5 rounded-sm bg-white border-[1.5px] border-[#2563EB] shadow-sm cursor-nesw-resize hover:bg-[#2563EB]"
          />
          <button
            type="button"
            data-handle="sw"
            aria-label="Scale artwork from bottom-left corner"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              startHandleDrag('sw', e.clientX, e.clientY);
            }}
            className="pointer-events-auto absolute -left-1.5 -bottom-1.5 w-3.5 h-3.5 rounded-sm bg-white border-[1.5px] border-[#2563EB] shadow-sm cursor-nesw-resize hover:bg-[#2563EB]"
          />
          <button
            type="button"
            data-handle="se"
            aria-label="Scale artwork from bottom-right corner"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              startHandleDrag('se', e.clientX, e.clientY);
            }}
            className="pointer-events-auto absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 rounded-sm bg-white border-[1.5px] border-[#2563EB] shadow-sm cursor-nwse-resize hover:bg-[#2563EB]"
          />
        </div>
      )}

      {/* Empty State Prompt if Solid Matte is selected with no image */}
      {!hasArtwork && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="pointer-events-auto max-w-xs rounded-xl bg-white/95 border border-black/10 p-4 text-center shadow-sm">
            <p className="text-xs font-semibold text-[#141517]">
              No Outer Mask Image Selected
            </p>
            <p className="mt-1 text-[11px] text-[#5A5D65]">
              Upload your image or load a pattern to grab, stretch, and fit it cleanly onto the mask fabric.
            </p>
            <div className="mt-3 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#141517] text-white text-xs font-medium hover:bg-[#272A2E] cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3 h-3" aria-hidden="true" />
                Upload Image
              </button>
              <button
                type="button"
                onClick={handleQuickSample}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-black/15 text-[#141517] text-xs font-medium hover:border-black/35 cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3 h-3" aria-hidden="true" />
                Try Pattern
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Quick-Fit & Alignment Dock */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-1 rounded-xl bg-white/95 border border-black/10 px-2 py-1.5 shadow-sm overflow-x-auto max-w-[95%]">
        <button
          type="button"
          onClick={() =>
            onUpdateConfig({
              wrapMode: 'full-cover',
              scale: 1.0,
              stretchX: 1.0,
              stretchY: 1.0,
              offsetX: 0,
              offsetY: 0,
              rotationDeg: 0,
            })
          }
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg text-[#3B3E45] hover:text-[#141517] hover:bg-black/5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Maximize2 className="w-3 h-3" aria-hidden="true" />
          Fit Full Mask
        </button>
        <button
          type="button"
          onClick={() =>
            onUpdateConfig({
              scale: 0.72,
              stretchX: 0.92,
              stretchY: 0.85,
              offsetX: 0,
              offsetY: -0.06,
              rotationDeg: 0,
            })
          }
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg text-[#3B3E45] hover:text-[#141517] hover:bg-black/5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Fit Nose &amp; Chin
        </button>
        <button
          type="button"
          onClick={() => onUpdateConfig({ offsetX: 0, offsetY: 0 })}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg text-[#3B3E45] hover:text-[#141517] hover:bg-black/5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Crosshair className="w-3 h-3" aria-hidden="true" />
          Center
        </button>
        <button
          type="button"
          onClick={onResetPlacement}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg text-[#3B3E45] hover:text-[#141517] hover:bg-black/5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" aria-hidden="true" />
          Reset
        </button>
        <span className="h-4 w-px bg-black/10 mx-1 shrink-0" aria-hidden="true" />
        <button
          type="button"
          onClick={onBackTo3D}
          className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[#141517] text-white hover:bg-[#272A2E] whitespace-nowrap shrink-0 cursor-pointer"
        >
          Done (3D 360°)
        </button>
      </div>
    </div>
  );
}
