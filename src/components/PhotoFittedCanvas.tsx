import { useEffect, useRef } from 'react';
import type { DetectedFaceLandmarks, MaskConfig } from '../types/mask';
import { computeFaceMaskTransform } from '../utils/faceFitMath';
import { composeWrapTextureCanvas } from '../utils/textureComposer';

interface PhotoFittedCanvasProps {
  photoUrl: string;
  landmarks: DetectedFaceLandmarks;
  config: MaskConfig;
  showLandmarks?: boolean;
  fitScale?: number;
  fitOffsetY?: number;
  alt: string;
  className?: string;
}

interface BalaclavaTemplateAssets {
  width: number;
  height: number;
  eyeCenterNormY: number;
  silhouetteMask: HTMLCanvasElement;
  shadingOverlay: HTMLCanvasElement;
}

let cachedBalaclavaAssetsPromise: Promise<BalaclavaTemplateAssets | null> | null = null;

/**
 * Loads /assets/aistudio/balaclava-product-DzZ0T8SE-removebg-preview_886dde67.png once
 * and extracts its tight RGBA silhouette mask, transparent eye-opening center, and
 * normalized fabric fold/seam shading overlay.
 */
function getBalaclavaTemplateAssets(): Promise<BalaclavaTemplateAssets | null> {
  if (cachedBalaclavaAssetsPromise) return cachedBalaclavaAssetsPromise;

  cachedBalaclavaAssetsPromise = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const probe = document.createElement('canvas');
        probe.width = img.width;
        probe.height = img.height;
        const pCtx = probe.getContext('2d');
        if (!pCtx) {
          resolve(null);
          return;
        }
        pCtx.drawImage(img, 0, 0);
        const raw = pCtx.getImageData(0, 0, img.width, img.height).data;

        let minX = img.width;
        let minY = img.height;
        let maxX = 0;
        let maxY = 0;
        for (let y = 0; y < img.height; y++) {
          for (let x = 0; x < img.width; x++) {
            const a = raw[(y * img.width + x) * 4 + 3];
            if (a > 16) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }

        const cropX = minX;
        const cropY = minY;
        const cropW = Math.max(1, maxX - minX + 1);
        const cropH = Math.max(1, maxY - minY + 1);

        // Locate exact vertical center of the transparent eye opening along midline
        const midX = Math.round((minX + maxX) * 0.5);
        let eyeTop = img.height;
        let eyeBot = 0;
        for (let y = Math.round(minY + cropH * 0.16); y <= Math.round(minY + cropH * 0.52); y++) {
          const a = raw[(y * img.width + midX) * 4 + 3];
          if (a < 24) {
            if (y < eyeTop) eyeTop = y;
            if (y > eyeBot) eyeBot = y;
          }
        }
        const eyeCenterNormY =
          eyeBot > eyeTop ? ((eyeTop + eyeBot) * 0.5 - minY) / cropH : 0.315;

        const w = 512;
        const h = Math.round((cropH / cropW) * w);

        const silhouetteMask = document.createElement('canvas');
        silhouetteMask.width = w;
        silhouetteMask.height = h;
        const mCtx = silhouetteMask.getContext('2d');

        const shadingOverlay = document.createElement('canvas');
        shadingOverlay.width = w;
        shadingOverlay.height = h;
        const sCtx = shadingOverlay.getContext('2d');

        if (!mCtx || !sCtx) {
          resolve(null);
          return;
        }

        mCtx.drawImage(img, cropX, cropY, cropW, cropH, 0, 0, w, h);
        const srcData = mCtx.getImageData(0, 0, w, h);
        const maskImg = mCtx.createImageData(w, h);
        const shadeImg = sCtx.createImageData(w, h);

        for (let i = 0; i < w * h; i++) {
          const idx = i * 4;
          const r = srcData.data[idx];
          const g = srcData.data[idx + 1];
          const b = srcData.data[idx + 2];
          const alpha = srcData.data[idx + 3];
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;

          maskImg.data[idx] = 255;
          maskImg.data[idx + 1] = 255;
          maskImg.data[idx + 2] = 255;
          maskImg.data[idx + 3] = alpha;

          // Map dark matte knit folds (~18..80 lum) into clean multiply shading range (162..255)
          const normalizedShade = Math.max(
            154,
            Math.min(255, Math.round(164 + ((lum - 20) / 60) * 90))
          );
          shadeImg.data[idx] = normalizedShade;
          shadeImg.data[idx + 1] = normalizedShade;
          shadeImg.data[idx + 2] = normalizedShade;
          shadeImg.data[idx + 3] = alpha;
        }

        mCtx.putImageData(maskImg, 0, 0);
        sCtx.putImageData(shadeImg, 0, 0);

        resolve({ width: w, height: h, eyeCenterNormY, silhouetteMask, shadingOverlay });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = '/assets/aistudio/balaclava-product-DzZ0T8SE-removebg-preview_886dde67.png';
  });

  return cachedBalaclavaAssetsPromise;
}

/**
 * Renders a realistic 2D photo composite with the customized mask design (shape, color,
 * pattern, custom text, and trim) fitted directly onto the AI-detected face landmarks.
 * Full-balaclava & moto-hood shapes use the transparent balaclava-product-DzZ0T8SE silhouette & pleats.
 */
export function PhotoFittedCanvas({
  photoUrl,
  landmarks,
  config,
  showLandmarks = false,
  fitScale = 1.0,
  fitOffsetY = 0,
  alt,
  className = '',
}: PhotoFittedCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;

    const loadImg = (src: string): Promise<HTMLImageElement> =>
      new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = src;
      });

    const renderComposite = async () => {
      try {
        const [photo, templateAssets] = await Promise.all([
          loadImg(photoUrl),
          config.shape === 'full-balaclava' || config.shape === 'moto-hood'
            ? getBalaclavaTemplateAssets()
            : Promise.resolve(null),
        ]);
        if (cancelled) return;

        let patternImg: HTMLImageElement | null = null;
        if (config.imageDataUrl) {
          patternImg = await loadImg(config.imageDataUrl).catch(() => null);
          if (cancelled) return;
        }

        const outSize = 640;
        canvas.width = outSize;
        canvas.height = outSize;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        // Draw center-cropped square photo
        const side = Math.min(photo.width, photo.height);
        const sx = (photo.width - side) * 0.5;
        const sy = (photo.height - side) * 0.5;
        ctx.clearRect(0, 0, outSize, outSize);
        ctx.drawImage(photo, sx, sy, side, side, 0, 0, outSize, outSize);

        // Prepare live mask texture canvas (with color, pattern, seams, custom text)
        const texCanvas = document.createElement('canvas');
        composeWrapTextureCanvas(texCanvas, config, patternImg);

        const tr = computeFaceMaskTransform(
          landmarks,
          outSize,
          outSize,
          config.shape,
          fitScale,
          fitOffsetY
        );

        const w = tr.maskWidth;
        const h = tr.maskHeight;

        if (
          (config.shape === 'full-balaclava' || config.shape === 'moto-hood') &&
          templateAssets
        ) {
          // Composite custom outer texture inside the exact balaclava-product-DzZ0T8SE silhouette
          const tw = templateAssets.width;
          const th = templateAssets.height;
          const comp = document.createElement('canvas');
          comp.width = tw;
          comp.height = th;
          const cCtx = comp.getContext('2d');
          if (cCtx) {
            cCtx.drawImage(
              texCanvas,
              texCanvas.width * 0.25,
              texCanvas.height * 0.02,
              texCanvas.width * 0.50,
              texCanvas.height * 0.96,
              0,
              0,
              tw,
              th
            );
            // Multiply normalized fabric folds, flatlock seam, and neck pleats
            cCtx.globalCompositeOperation = 'multiply';
            cCtx.globalAlpha = 0.88;
            cCtx.drawImage(templateAssets.shadingOverlay, 0, 0, tw, th);
            cCtx.globalAlpha = 1;

            // Clip cleanly to extracted transparent PNG alpha mask
            cCtx.globalCompositeOperation = 'destination-in';
            cCtx.drawImage(templateAssets.silhouetteMask, 0, 0, tw, th);
            cCtx.globalCompositeOperation = 'source-over';

            // Lock template eye opening center onto subject's detected eyes
            ctx.save();
            ctx.translate(tr.eyeCenterX, tr.eyeCenterY);
            ctx.rotate(tr.rollRad);
            const drawW = w * 1.18;
            const drawH = drawW * (th / tw);
            ctx.drawImage(
              comp,
              -drawW * 0.5,
              -drawH * templateAssets.eyeCenterNormY,
              drawW,
              drawH
            );

            // Optional colored eye-slit binding accent when trimColor isn't dark obsidian
            if (
              config.trimColor &&
              config.trimColor.toLowerCase() !== '#1b1d21' &&
              config.trimColor.toLowerCase() !== '#18191c'
            ) {
              ctx.strokeStyle = config.trimColor;
              ctx.lineWidth = Math.max(3, outSize * 0.0075);
              const slitW = drawW * 0.67;
              const slitH = drawH * 0.16;
              ctx.beginPath();
              ctx.roundRect(-slitW * 0.5, -slitH * 0.5, slitW, slitH, slitH * 0.42);
              ctx.stroke();
            }
            ctx.restore();
          }
        } else {
          // Vector anatomical fitting for neck-gaiter & athletic-mask (or fallback)
          ctx.save();
          ctx.translate(tr.centerX, tr.centerY);
          ctx.rotate(tr.rollRad);

          if (config.shape === 'athletic-mask') {
            ctx.save();
            ctx.strokeStyle = config.trimColor || '#1B1D21';
            ctx.lineWidth = Math.max(3, outSize * 0.008);
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(-w * 0.47, -h * 0.16);
            ctx.bezierCurveTo(-w * 0.64, -h * 0.28, -w * 0.66, h * 0.10, -w * 0.42, h * 0.14);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(w * 0.47, -h * 0.16);
            ctx.bezierCurveTo(w * 0.64, -h * 0.28, w * 0.66, h * 0.10, w * 0.42, h * 0.14);
            ctx.stroke();
            ctx.restore();
          }

          ctx.beginPath();
          if (config.shape === 'neck-gaiter') {
            ctx.moveTo(0, -h * 0.46);
            ctx.quadraticCurveTo(w * 0.34, -h * 0.44, w * 0.49, -h * 0.34);
            ctx.bezierCurveTo(w * 0.50, 0, w * 0.58, h * 0.35, w * 0.62, h * 0.52);
            ctx.quadraticCurveTo(0, h * 0.58, -w * 0.62, h * 0.52);
            ctx.bezierCurveTo(-w * 0.58, h * 0.35, -w * 0.50, 0, -w * 0.49, -h * 0.34);
            ctx.quadraticCurveTo(-w * 0.34, -h * 0.44, 0, -h * 0.46);
            ctx.closePath();
            ctx.clip();
          } else {
            ctx.moveTo(0, -h * 0.52);
            ctx.bezierCurveTo(w * 0.24, -h * 0.50, w * 0.48, -h * 0.34, w * 0.52, -h * 0.14);
            ctx.bezierCurveTo(w * 0.50, h * 0.16, w * 0.32, h * 0.46, 0, h * 0.52);
            ctx.bezierCurveTo(-w * 0.32, h * 0.46, -w * 0.50, h * 0.16, -w * 0.52, -h * 0.14);
            ctx.bezierCurveTo(-w * 0.48, -h * 0.34, -w * 0.24, -h * 0.50, 0, -h * 0.52);
            ctx.closePath();
            ctx.clip();
          }

          const srcCropX = texCanvas.width * 0.27;
          const srcCropW = texCanvas.width * 0.46;
          const srcCropY =
            config.shape === 'neck-gaiter' ? texCanvas.height * 0.36 : texCanvas.height * 0.42;
          const srcCropH =
            config.shape === 'neck-gaiter' ? texCanvas.height * 0.60 : texCanvas.height * 0.30;

          ctx.drawImage(
            texCanvas,
            srcCropX,
            srcCropY,
            srcCropW,
            srcCropH,
            -w * 0.62,
            -h * 0.56,
            w * 1.24,
            h * 1.14
          );

          const shadeGrad = ctx.createLinearGradient(-w * 0.55, 0, w * 0.55, 0);
          shadeGrad.addColorStop(0, 'rgba(0, 0, 0, 0.34)');
          shadeGrad.addColorStop(0.28, 'rgba(0, 0, 0, 0.08)');
          shadeGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.10)');
          shadeGrad.addColorStop(0.72, 'rgba(0, 0, 0, 0.08)');
          shadeGrad.addColorStop(1, 'rgba(0, 0, 0, 0.36)');
          ctx.fillStyle = shadeGrad;
          ctx.fillRect(-w, -h, w * 2, h * 2);

          const chinGrad = ctx.createLinearGradient(0, -h * 0.4, 0, h * 0.55);
          chinGrad.addColorStop(0, 'rgba(0,0,0,0)');
          chinGrad.addColorStop(0.75, 'rgba(0,0,0,0.16)');
          chinGrad.addColorStop(1, 'rgba(0,0,0,0.32)');
          ctx.fillStyle = chinGrad;
          ctx.fillRect(-w, -h, w * 2, h * 2);

          ctx.restore();

          ctx.save();
          ctx.translate(tr.centerX, tr.centerY);
          ctx.rotate(tr.rollRad);
          ctx.strokeStyle = config.trimColor || '#1B1D21';
          ctx.lineWidth = Math.max(4, outSize * 0.011);

          if (config.shape === 'neck-gaiter') {
            ctx.beginPath();
            ctx.moveTo(-w * 0.48, -h * 0.34);
            ctx.quadraticCurveTo(0, -h * 0.52, w * 0.48, -h * 0.34);
            ctx.stroke();
          } else {
            ctx.beginPath();
            ctx.moveTo(0, -h * 0.52);
            ctx.bezierCurveTo(w * 0.24, -h * 0.50, w * 0.48, -h * 0.34, w * 0.52, -h * 0.14);
            ctx.bezierCurveTo(w * 0.50, h * 0.16, w * 0.32, h * 0.46, 0, h * 0.52);
            ctx.bezierCurveTo(-w * 0.32, h * 0.46, -w * 0.50, h * 0.16, -w * 0.52, -h * 0.14);
            ctx.bezierCurveTo(-w * 0.48, -h * 0.34, -w * 0.24, -h * 0.50, 0, -h * 0.52);
            ctx.stroke();
          }
          ctx.restore();
        }

        // Optional AI Face Detection Landmark Overlay
        if (showLandmarks) {
          ctx.save();
          const bx = landmarks.faceBox.xMin * outSize;
          const by = landmarks.faceBox.yMin * outSize;
          const bw = (landmarks.faceBox.xMax - landmarks.faceBox.xMin) * outSize;
          const bh = (landmarks.faceBox.yMax - landmarks.faceBox.yMin) * outSize;
          ctx.strokeStyle = '#38BDF8';
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 4]);
          ctx.strokeRect(bx, by, bw, bh);
          ctx.setLineDash([]);

          const pts = [landmarks.leftEye, landmarks.rightEye, landmarks.noseBridge, landmarks.chin];
          pts.forEach((pt) => {
            ctx.fillStyle = '#2563EB';
            ctx.beginPath();
            ctx.arc(pt.x * outSize, pt.y * outSize, 5, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 1.5;
            ctx.stroke();
          });
          ctx.restore();
        }
      } catch {
        // Ignore transient image load abort
      }
    };

    void renderComposite();
    return () => {
      cancelled = true;
    };
  }, [photoUrl, landmarks, config, showLandmarks, fitScale, fitOffsetY]);

  return (
    <canvas
      ref={canvasRef}
      aria-label={alt}
      className={`block w-full h-full object-cover ${className}`}
    />
  );
}
