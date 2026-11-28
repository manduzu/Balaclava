import type { DetectedFaceLandmarks, FabricFinish, MaskConfig } from '../types/mask';
import { clamp, computeCoverRect, eyeContourPy, MASK_EYE_SPEC, normalizeConfigPlacement } from './textureMath';

export interface SampleArtwork {
  id: string;
  name: string;
  subtitle: string;
  dataUrl: string | null;
}

export interface BalaclavaFabricAssets {
  foldOverlay: HTMLCanvasElement;
  baseFabricMap: HTMLCanvasElement;
  normalMap: HTMLCanvasElement;
  roughnessMap: HTMLCanvasElement;
  frontSilhouetteMask: HTMLCanvasElement;
  frontFoldShading: HTMLCanvasElement;
  frontEyeCenterNormY: number;
  frontAspect: number;
}

let cachedFabricAssetsPromise: Promise<BalaclavaFabricAssets | null> | null = null;
let cachedKnitPatternCanvas: HTMLCanvasElement | null = null;

function getKnitWeaveCanvas(): HTMLCanvasElement {
  if (cachedKnitPatternCanvas) return cachedKnitPatternCanvas;
  const c = document.createElement('canvas');
  c.width = 48;
  c.height = 48;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#F7F7F8';
    ctx.fillRect(0, 0, 48, 48);
    for (let y = 0; y < 48; y += 3) {
      for (let x = 0; x < 48; x += 3) {
        const rib = (x + (y % 6 === 0 ? 1 : 0)) % 2 === 0;
        const shade = rib ? 228 : 252;
        ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }
  cachedKnitPatternCanvas = c;
  return c;
}

/**
 * Loads /assets/aistudio/balaclava-product-DzZ0T8SE-removebg-preview_886dde67.png once and
 * builds two synchronized 512x512 seamless cylindrical textures:
 * 1. baseFabricMap: real photographic matte-black knit weave, crown seam, nose & neck pleats wrapped 360°
 * 2. foldOverlay: normalized shading multipliers (176..255) for custom colors and outer image prints
 */
export function loadBalaclavaFabricAssets(): Promise<BalaclavaFabricAssets | null> {
  if (cachedFabricAssetsPromise) return cachedFabricAssetsPromise;

  cachedFabricAssetsPromise = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.width;
        const h = img.height;
        const probe = document.createElement('canvas');
        probe.width = w;
        probe.height = h;
        const pCtx = probe.getContext('2d');
        if (!pCtx) {
          resolve(null);
          return;
        }
        pCtx.drawImage(img, 0, 0);
        const raw = pCtx.getImageData(0, 0, w, h).data;

        let minX = w;
        let minY = h;
        let maxX = 0;
        let maxY = 0;
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            if (raw[(y * w + x) * 4 + 3] > 20) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }

        if (maxX <= minX || maxY <= minY) {
          resolve(null);
          return;
        }

        const cropX = minX;
        const cropY = minY;
        const cropW = Math.max(1, maxX - minX + 1);
        const cropH = Math.max(1, maxY - minY + 1);
        const frontAspect = cropH / cropW;

        // Locate exact vertical center of the transparent eye opening along midline
        const midX = Math.round((minX + maxX) * 0.5);
        let eyeTop = h;
        let eyeBot = 0;
        for (let y = Math.round(minY + cropH * 0.16); y <= Math.round(minY + cropH * 0.52); y++) {
          const a = raw[(y * w + midX) * 4 + 3];
          if (a < 24) {
            if (y < eyeTop) eyeTop = y;
            if (y > eyeBot) eyeBot = y;
          }
        }
        const frontEyeCenterNormY =
          eyeBot > eyeTop ? ((eyeTop + eyeBot) * 0.5 - minY) / cropH : 0.315;

        const frontW = 512;
        const frontH = Math.max(64, Math.round(frontW * frontAspect));
        const frontSilhouetteMask = document.createElement('canvas');
        frontSilhouetteMask.width = frontW;
        frontSilhouetteMask.height = frontH;
        const fmCtx = frontSilhouetteMask.getContext('2d');

        const frontFoldShading = document.createElement('canvas');
        frontFoldShading.width = frontW;
        frontFoldShading.height = frontH;
        const ffCtx = frontFoldShading.getContext('2d');

        if (fmCtx && ffCtx) {
          fmCtx.drawImage(img, cropX, cropY, cropW, cropH, 0, 0, frontW, frontH);
          const frontRaw = fmCtx.getImageData(0, 0, frontW, frontH);
          const maskImg = fmCtx.createImageData(frontW, frontH);
          const shadeImg = ffCtx.createImageData(frontW, frontH);

          for (let i = 0; i < frontW * frontH; i++) {
            const idx = i * 4;
            const lum =
              0.299 * frontRaw.data[idx] +
              0.587 * frontRaw.data[idx + 1] +
              0.114 * frontRaw.data[idx + 2];
            const alpha = frontRaw.data[idx + 3];

            maskImg.data[idx] = 255;
            maskImg.data[idx + 1] = 255;
            maskImg.data[idx + 2] = 255;
            maskImg.data[idx + 3] = alpha;

            const normalizedShade = clamp(Math.round(166 + ((lum - 20) / 60) * 89), 156, 255);
            shadeImg.data[idx] = normalizedShade;
            shadeImg.data[idx + 1] = normalizedShade;
            shadeImg.data[idx + 2] = normalizedShade;
            shadeImg.data[idx + 3] = alpha;
          }
          fmCtx.putImageData(maskImg, 0, 0);
          ffCtx.putImageData(shadeImg, 0, 0);
        }

        // Build per-row silhouette metrics and bridge transparent eye/edge pixels cleanly
        interface RowData {
          pixels: Uint8ClampedArray;
          safeLeftX: number;
          safeRightX: number;
          avgR: number;
          avgG: number;
          avgB: number;
        }

        const rows = new Array<RowData | null>(h).fill(null);

        for (let y = minY; y <= maxY; y++) {
          const validFlags = new Uint8Array(w);
          let firstSafe = -1;
          let lastSafe = -1;
          let sumR = 0;
          let sumG = 0;
          let sumB = 0;
          let validCount = 0;

          for (let x = minX; x <= maxX; x++) {
            const a = raw[(y * w + x) * 4 + 3];
            if (a < 245) continue;
            // Erode 2px inward from alpha boundaries so no anti-aliased gray/white rim bleeds into fabric
            let edgeSafe = true;
            for (let dx = -2; dx <= 2 && edgeSafe; dx++) {
              const nx = clamp(x + dx, 0, w - 1);
              if (raw[(y * w + nx) * 4 + 3] < 220) edgeSafe = false;
            }
            for (let dy = -1; dy <= 1 && edgeSafe; dy++) {
              const ny = clamp(y + dy, 0, h - 1);
              if (raw[(ny * w + x) * 4 + 3] < 220) edgeSafe = false;
            }
            if (edgeSafe) {
              validFlags[x] = 1;
              if (firstSafe === -1) firstSafe = x;
              lastSafe = x;
              const idx = (y * w + x) * 4;
              sumR += raw[idx];
              sumG += raw[idx + 1];
              sumB += raw[idx + 2];
              validCount++;
            }
          }

          if (validCount < 4) continue;

          const rowPixels = new Uint8ClampedArray(w * 3);
          const avgR = Math.round(sumR / validCount);
          const avgG = Math.round(sumG / validCount);
          const avgB = Math.round(sumB / validCount);

          const leftNearest = new Int16Array(w).fill(-1);
          const rightNearest = new Int16Array(w).fill(-1);
          let lastIdx = -1;
          for (let x = 0; x < w; x++) {
            if (validFlags[x]) lastIdx = x;
            leftNearest[x] = lastIdx;
          }
          lastIdx = -1;
          for (let x = w - 1; x >= 0; x--) {
            if (validFlags[x]) lastIdx = x;
            rightNearest[x] = lastIdx;
          }

          for (let x = 0; x < w; x++) {
            const dst = x * 3;
            if (validFlags[x]) {
              const src = (y * w + x) * 4;
              rowPixels[dst] = raw[src];
              rowPixels[dst + 1] = raw[src + 1];
              rowPixels[dst + 2] = raw[src + 2];
            } else {
              const lx = leftNearest[x];
              const rx = rightNearest[x];
              if (lx !== -1 && rx !== -1 && rx > lx) {
                const f = (x - lx) / (rx - lx);
                const li = (y * w + lx) * 4;
                const ri = (y * w + rx) * 4;
                rowPixels[dst] = Math.round(raw[li] * (1 - f) + raw[ri] * f);
                rowPixels[dst + 1] = Math.round(raw[li + 1] * (1 - f) + raw[ri + 1] * f);
                rowPixels[dst + 2] = Math.round(raw[li + 2] * (1 - f) + raw[ri + 2] * f);
              } else {
                const pick = lx !== -1 ? lx : rx;
                if (pick !== -1) {
                  const pi = (y * w + pick) * 4;
                  rowPixels[dst] = raw[pi];
                  rowPixels[dst + 1] = raw[pi + 1];
                  rowPixels[dst + 2] = raw[pi + 2];
                } else {
                  rowPixels[dst] = avgR;
                  rowPixels[dst + 1] = avgG;
                  rowPixels[dst + 2] = avgB;
                }
              }
            }
          }

          rows[y] = {
            pixels: rowPixels,
            safeLeftX: firstSafe,
            safeRightX: lastSafe,
            avgR,
            avgG,
            avgB,
          };
        }

        for (let y = minY; y <= maxY; y++) {
          if (rows[y]) continue;
          for (let d = 1; d <= maxY - minY; d++) {
            if (y + d <= maxY && rows[y + d]) {
              rows[y] = rows[y + d];
              break;
            }
            if (y - d >= minY && rows[y - d]) {
              rows[y] = rows[y - d];
              break;
            }
          }
        }

        const smoothedAvg = rows.map((row) =>
          row ? [row.avgR, row.avgG, row.avgB] : [32, 33, 36]
        );
        for (let y = minY; y <= maxY; y++) {
          const row = rows[y];
          if (!row) continue;
          let sr = 0;
          let sg = 0;
          let sb = 0;
          let cnt = 0;
          for (let dy = -8; dy <= 8; dy++) {
            const ny = clamp(y + dy, minY, maxY);
            if (rows[ny]) {
              sr += smoothedAvg[ny][0];
              sg += smoothedAvg[ny][1];
              sb += smoothedAvg[ny][2];
              cnt++;
            }
          }
          if (cnt > 0) {
            row.avgR = Math.round(sr / cnt);
            row.avgG = Math.round(sg / cnt);
            row.avgB = Math.round(sb / cnt);
          }
        }

        const outSize = 512;
        const baseCanvas = document.createElement('canvas');
        baseCanvas.width = outSize;
        baseCanvas.height = outSize;
        const bCtx = baseCanvas.getContext('2d');

        const foldCanvas = document.createElement('canvas');
        foldCanvas.width = outSize;
        foldCanvas.height = outSize;
        const fCtx = foldCanvas.getContext('2d');

        const normalCanvas = document.createElement('canvas');
        normalCanvas.width = outSize;
        normalCanvas.height = outSize;
        const nCtx = normalCanvas.getContext('2d');

        const roughnessCanvas = document.createElement('canvas');
        roughnessCanvas.width = outSize;
        roughnessCanvas.height = outSize;
        const rCtx = roughnessCanvas.getContext('2d');

        if (!bCtx || !fCtx || !nCtx || !rCtx) {
          resolve(null);
          return;
        }

        const baseData = bCtx.createImageData(outSize, outSize);
        const foldData = fCtx.createImageData(outSize, outSize);
        const normalData = nCtx.createImageData(outSize, outSize);
        const roughData = rCtx.createImageData(outSize, outSize);
        const bd = baseData.data;
        const fd = foldData.data;
        const nd = normalData.data;
        const rd = roughData.data;
        const heightField = new Float32Array(outSize * outSize);

        const uvSpanY = MASK_EYE_SPEC.uvMaxY - MASK_EYE_SPEC.uvMinY;
        const bibMinY = -1.30;
        const bibSpanY = MASK_EYE_SPEC.uvMaxY - bibMinY;

        for (let oy = 0; oy < outSize; oy++) {
          const v = 1 - oy / (outSize - 1);
          const y3d = MASK_EYE_SPEC.uvMinY + v * uvSpanY;
          const tBib = clamp((y3d - bibMinY) / bibSpanY, 0, 1);
          const sy = Math.round(minY + (1 - tBib) * (maxY - minY));
          const row = rows[clamp(sy, minY, maxY)];
          if (!row) continue;

          const rowMidX = (row.safeLeftX + row.safeRightX) * 0.5;
          const rowHalfW = Math.max(4, (row.safeRightX - row.safeLeftX) * 0.5);

          for (let ox = 0; ox < outSize; ox++) {
            const u = ox / (outSize - 1);
            const theta = (u - 0.5) * Math.PI * 2;
            const sinT = Math.sin(theta);
            const cosT = Math.cos(theta);

            let r: number;
            let g: number;
            let b: number;

            if (cosT >= 0) {
              const srcX = clamp(Math.round(rowMidX + sinT * rowHalfW), row.safeLeftX, row.safeRightX);
              const si = srcX * 3;
              r = row.pixels[si];
              g = row.pixels[si + 1];
              b = row.pixels[si + 2];
            } else {
              const edgeX = theta >= 0 ? row.safeRightX : row.safeLeftX;
              const edgeI = edgeX * 3;
              const er = row.pixels[edgeI];
              const eg = row.pixels[edgeI + 1];
              const eb = row.pixels[edgeI + 2];

              const backBlend = clamp(-cosT / 0.42, 0, 1);
              const targetR = row.avgR * 0.92;
              const targetG = row.avgG * 0.92;
              const targetB = row.avgB * 0.92;
              r = Math.round(er * (1 - backBlend) + targetR * backBlend);
              g = Math.round(eg * (1 - backBlend) + targetG * backBlend);
              b = Math.round(eb * (1 - backBlend) + targetB * backBlend);

              const distFromBackCenter = Math.abs(Math.PI - Math.abs(theta));
              if (tBib > 0.56 && distFromBackCenter < 0.028) {
                r = Math.max(16, r - 6);
                g = Math.max(16, g - 6);
                b = Math.max(16, b - 6);
              }
            }

            const cell = oy * outSize + ox;
            const idx = cell * 4;
            bd[idx] = r;
            bd[idx + 1] = g;
            bd[idx + 2] = b;
            bd[idx + 3] = 255;

            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            const shade = clamp(Math.round(182 + ((lum - 20) / 56) * 73), 176, 255);
            const frontFade = Math.pow(clamp((cosT + 0.25) / 1.25, 0, 1), 0.72);

            fd[idx] = shade;
            fd[idx + 1] = shade;
            fd[idx + 2] = shade;
            fd[idx + 3] = Math.round(255 * frontFade);

            // Height field combining cloth fold relief + fine vertical micro-knit rib
            const knitRib = ((ox + (oy % 4)) % 2 === 0 ? 1 : -1) * 0.025;
            heightField[cell] = clamp((lum - 18) / 58, 0, 1) + knitRib;

            // Roughness map: higher roughness in recessed pleats, tighter sheen on raised ridges/seams
            const roughByte = clamp(Math.round(244 - clamp((lum - 22) / 52, 0, 1) * 32), 202, 250);
            rd[idx] = roughByte;
            rd[idx + 1] = roughByte;
            rd[idx + 2] = roughByte;
            rd[idx + 3] = 255;
          }
        }

        // Smooth heightField (2 seamless 3x3 Gaussian passes) so 8-bit photo luminance quantization never causes horizontal ripples
        const smoothBuf = new Float32Array(outSize * outSize);
        for (let pass = 0; pass < 2; pass++) {
          for (let oy = 0; oy < outSize; oy++) {
            const ym = Math.max(0, oy - 1);
            const yp = Math.min(outSize - 1, oy + 1);
            for (let ox = 0; ox < outSize; ox++) {
              const xm = (ox - 1 + outSize) % outSize;
              const xp = (ox + 1) % outSize;
              const sum =
                heightField[ym * outSize + xm] +
                2 * heightField[ym * outSize + ox] +
                heightField[ym * outSize + xp] +
                2 * heightField[oy * outSize + xm] +
                4 * heightField[oy * outSize + ox] +
                2 * heightField[oy * outSize + xp] +
                heightField[yp * outSize + xm] +
                2 * heightField[yp * outSize + ox] +
                heightField[yp * outSize + xp];
              smoothBuf[oy * outSize + ox] = sum / 16;
            }
          }
          heightField.set(smoothBuf);
        }

        // Convert smoothed cylindrical heightField to seamless OpenGL tangent-space Normal Map via Sobel gradient
        const strength = 1.25;
        for (let oy = 0; oy < outSize; oy++) {
          const ym = Math.max(0, oy - 1);
          const yp = Math.min(outSize - 1, oy + 1);
          for (let ox = 0; ox < outSize; ox++) {
            const xm = (ox - 1 + outSize) % outSize;
            const xp = (ox + 1) % outSize;

            const tl = heightField[ym * outSize + xm];
            const tc = heightField[ym * outSize + ox];
            const tr = heightField[ym * outSize + xp];
            const ml = heightField[oy * outSize + xm];
            const mr = heightField[oy * outSize + xp];
            const bl = heightField[yp * outSize + xm];
            const bc = heightField[yp * outSize + ox];
            const br = heightField[yp * outSize + xp];

            const dX = tr + 2 * mr + br - (tl + 2 * ml + bl);
            const dY = tl + 2 * tc + tr - (bl + 2 * bc + br);

            let nx = -dX * strength;
            let ny = dY * strength;
            let nz = 1.0;
            const invLen = 1 / Math.hypot(nx, ny, nz);
            nx *= invLen;
            ny *= invLen;
            nz *= invLen;

            const idx = (oy * outSize + ox) * 4;
            nd[idx] = Math.round((nx * 0.5 + 0.5) * 255);
            nd[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
            nd[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
            nd[idx + 3] = 255;
          }
        }

        bCtx.putImageData(baseData, 0, 0);
        fCtx.putImageData(foldData, 0, 0);
        nCtx.putImageData(normalData, 0, 0);
        rCtx.putImageData(roughData, 0, 0);
        resolve({
          foldOverlay: foldCanvas,
          baseFabricMap: baseCanvas,
          normalMap: normalCanvas,
          roughnessMap: roughnessCanvas,
          frontSilhouetteMask,
          frontFoldShading,
          frontEyeCenterNormY,
          frontAspect,
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = '/assets/aistudio/balaclava-product-DzZ0T8SE-removebg-preview_886dde67.png';
  });

  return cachedFabricAssetsPromise;
}

export function loadBalaclavaFabricFoldMap(): Promise<HTMLCanvasElement | null> {
  return loadBalaclavaFabricAssets().then((assets) => assets?.foldOverlay ?? null);
}

function softKeyStudioWhiteIfDetected(ctx: CanvasRenderingContext2D, size: number) {
  const imgData = ctx.getImageData(0, 0, size, size);
  const d = imgData.data;

  // Inspect 4 inset sample points to see if image is an opaque studio-white cutout
  const sampleCoords = [
    [16, 16],
    [size - 17, 16],
    [16, size - 17],
    [size - 17, size - 17],
  ];
  let whiteCorners = 0;
  for (const [sx, sy] of sampleCoords) {
    const idx = (sy * size + sx) * 4;
    const minC = Math.min(d[idx], d[idx + 1], d[idx + 2]);
    const maxC = Math.max(d[idx], d[idx + 1], d[idx + 2]);
    if (d[idx + 3] > 230 && minC > 238 && maxC - minC < 14) {
      whiteCorners++;
    }
  }
  if (whiteCorners < 3) return;

  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (a === 0) continue;
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const minC = Math.min(r, g, b);
    const maxC = Math.max(r, g, b);
    const sat = maxC - minC;
    if (sat < 18 && minC > 224) {
      // Smoothly dissolve pure white studio backdrop so underlying mask fabric shows cleanly
      const fade = Math.max(0, Math.min(1, (244 - minC) / 20));
      d[i + 3] = Math.round(a * fade);
    }
  }
  ctx.putImageData(imgData, 0, 0);
}

function drawTilePattern(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  flipX: boolean,
  flipY: boolean,
  rotationRad: number
) {
  ctx.save();
  ctx.translate(dx + dw / 2, dy + dh / 2);
  ctx.scale(flipX ? -1 : 1, flipY ? -1 : 1);
  if (rotationRad !== 0) {
    ctx.rotate(rotationRad);
  }
  ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();
}

function drawCustomMaskText(ctx: CanvasRenderingContext2D, config: MaskConfig, size: number) {
  const text = config.customText.trim();
  if (!text) return;

  const fontFamily =
    config.textFont === 'mono'
      ? '"JetBrains Mono", ui-monospace, monospace'
      : config.textFont === 'sans'
      ? '"Plus Jakarta Sans", system-ui, sans-serif'
      : '"Outfit", system-ui, sans-serif';

  const weight = config.textFont === 'athletic' ? '700' : '600';
  const fontSize = Math.max(20, Math.min(82, config.textSize));

  // Cylindrical UV coordinates: u = 0.5 is front (+Z), v = 0 is bottom (-1.28), v = 1 is crown (+1.16)
  // On canvas (top=0 -> v=1, bottom=size -> v=0):
  let tx = size * 0.5;
  let ty = size * 0.56; // mouth-front default below wide eye cutout
  let maxW = size * 0.32;

  if (config.textPlacement === 'forehead') {
    ty = size * 0.16;
    maxW = size * 0.30;
  } else if (config.textPlacement === 'cheek-left') {
    tx = size * 0.61;
    ty = size * 0.52;
    maxW = size * 0.22;
  } else if (config.textPlacement === 'neck-collar') {
    ty = size * 0.80;
    maxW = size * 0.36;
  }

  ctx.save();
  ctx.font = `${weight} ${fontSize}px ${fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Subtle fabric-ink outline for contrast on busy patterns
  ctx.lineWidth = Math.max(3, fontSize * 0.09);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.38)';
  ctx.lineJoin = 'round';
  ctx.strokeText(text, tx, ty, maxW);

  ctx.fillStyle = config.textColor || '#FFFFFF';
  ctx.fillText(text, tx, ty, maxW);
  ctx.restore();
}

function punchEyeSlitAlphaCutout(ctx: CanvasRenderingContext2D, size: number) {
  const { eyeHalfW, uvMinY, uvMaxY, eyeCurveRefRx } = MASK_EYE_SPEC;
  const ySpan = uvMaxY - uvMinY;

  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = '#000000';
  ctx.beginPath();
  const segs = 96;
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);
    const px = Math.sign(cosA) * Math.pow(Math.abs(cosA), 0.52) * eyeHalfW;
    const py = eyeContourPy(cosA, sinA);
    const theta = Math.asin(Math.max(-0.96, Math.min(0.96, px / eyeCurveRefRx)));
    const u = 0.5 + theta / (Math.PI * 2);
    const v = (py - uvMinY) / ySpan;
    const cx = u * size;
    const cy = (1 - v) * size;
    if (i === 0) ctx.moveTo(cx, cy);
    else ctx.lineTo(cx, cy);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Composes a 1024x1024 seamless 360-degree cylindrical wrap texture on the provided canvas.
 * Center (x = 512) corresponds to the front (+Z) of the face mask.
 * Left/Right edges (x = 0 and x = 1024) meet seamlessly at the back (-Z) of the head.
 */
export function composeWrapTextureCanvas(
  canvas: HTMLCanvasElement,
  config: MaskConfig,
  loadedImage: HTMLImageElement | null,
  fabricAssets: BalaclavaFabricAssets | HTMLCanvasElement | null = null
): void {
  const size = 1024;
  if (canvas.width !== size || canvas.height !== size) {
    canvas.width = size;
    canvas.height = size;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, size, size);

  const foldOverlay =
    fabricAssets && 'foldOverlay' in fabricAssets ? fabricAssets.foldOverlay : fabricAssets;
  const baseFabricMap =
    fabricAssets && 'baseFabricMap' in fabricAssets ? fabricAssets.baseFabricMap : null;

  const baseHexLower = (config.baseColor || '#161719').toLowerCase();
  const isDefaultMatteBlack = baseHexLower === '#161719' || baseHexLower === '#141517';
  const usePhotographicBase = !loadedImage && isDefaultMatteBlack && baseFabricMap !== null;

  // 1. Base mask fabric (photographic transparent balaclava base when Matte Black, else swatch fill)
  if (usePhotographicBase && baseFabricMap) {
    ctx.drawImage(baseFabricMap, 0, 0, size, size);
  } else {
    ctx.fillStyle = config.baseColor || '#161719';
    ctx.fillRect(0, 0, size, size);
  }

  // 2. Render artwork/uploaded outer mask image into an offscreen dye layer, then blend into fabric
  if (loadedImage && loadedImage.width > 0 && loadedImage.height > 0) {
    const artCanvas = document.createElement('canvas');
    artCanvas.width = size;
    artCanvas.height = size;
    const aCtx = artCanvas.getContext('2d');

    if (aCtx) {
      const placement = normalizeConfigPlacement(config, loadedImage.width, loadedImage.height);
      const baseW = size * 0.56 * placement.scale * placement.stretchX;
      const baseH = ((size * 0.56 * placement.scale) / placement.aspectRatio) * placement.stretchY;
      const centerX = size * (0.5 + placement.offsetX * 0.5);
      const centerY = size * (0.52 - placement.offsetY * 0.5);

      if (config.wrapMode === 'full-cover') {
        const rect = computeCoverRect(
          size,
          loadedImage.width,
          loadedImage.height,
          placement.scale,
          placement.offsetX,
          placement.offsetY,
          placement.stretchX,
          placement.stretchY
        );
        drawTilePattern(
          aCtx,
          loadedImage,
          rect.x,
          rect.y,
          rect.width,
          rect.height,
          false,
          false,
          placement.rotationRad
        );

        // Softly feather placed image borders when scaled down, stretched narrow, or shifted so edges melt into fabric
        if (
          placement.scale < 0.99 ||
          placement.stretchX < 0.99 ||
          placement.stretchY < 0.99 ||
          Math.abs(placement.offsetX) > 0.02 ||
          Math.abs(placement.offsetY) > 0.02
        ) {
          const feather = Math.max(18, Math.min(rect.width, rect.height) * 0.06);
          aCtx.save();
          aCtx.globalCompositeOperation = 'destination-in';
          const cx = rect.x + rect.width * 0.5;
          const cy = rect.y + rect.height * 0.5;
          const g = aCtx.createRadialGradient(
            cx,
            cy,
            Math.max(10, Math.min(rect.width, rect.height) * 0.42 - feather),
            cx,
            cy,
            Math.hypot(rect.width, rect.height) * 0.52
          );
          g.addColorStop(0, 'rgba(0,0,0,1)');
          g.addColorStop(0.84, 'rgba(0,0,0,0.96)');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          aCtx.fillStyle = g;
          aCtx.fillRect(0, 0, size, size);
          aCtx.restore();
        }
      } else if (config.wrapMode === 'mirror-360') {
        const tileW = baseW;
        const tileH = baseH;
        const cols = Math.ceil((size * 2) / Math.max(64, tileW)) + 2;
        const rows = Math.ceil((size * 1.5) / Math.max(64, tileH)) + 2;

        for (let r = -Math.floor(rows / 2); r <= Math.floor(rows / 2); r++) {
          for (let c = -Math.floor(cols / 2); c <= Math.floor(cols / 2); c++) {
            const x = centerX + c * tileW - tileW / 2;
            const y = centerY + r * tileH - tileH / 2;
            const flipX = Math.abs(c) % 2 === 1;
            const flipY = Math.abs(r) % 2 === 1;
            drawTilePattern(
              aCtx,
              loadedImage,
              x,
              y,
              tileW + 1,
              tileH + 1,
              flipX,
              flipY,
              placement.rotationRad
            );
          }
        }
      } else if (config.wrapMode === 'kaleidoscope-360') {
        const sliceCount = 6;
        const sliceW = size / sliceCount;
        for (let i = -1; i <= sliceCount; i++) {
          const x = i * sliceW + placement.offsetX * size * 0.25;
          const flipX = Math.abs(i) % 2 === 1;
          aCtx.save();
          aCtx.beginPath();
          aCtx.rect(x, 0, sliceW + 1, size);
          aCtx.clip();
          drawTilePattern(
            aCtx,
            loadedImage,
            x + sliceW / 2 - baseW / 2,
            centerY - baseH / 2,
            baseW,
            baseH,
            flipX,
            false,
            placement.rotationRad
          );
          aCtx.restore();
        }
      } else if (config.wrapMode === 'tile-repeat') {
        const tileW = baseW * 0.65;
        const tileH = baseH * 0.65;
        const cols = Math.ceil((size * 2) / Math.max(48, tileW)) + 2;
        const rows = Math.ceil((size * 2) / Math.max(48, tileH)) + 2;
        for (let r = -Math.floor(rows / 2); r <= Math.floor(rows / 2); r++) {
          for (let c = -Math.floor(cols / 2); c <= Math.floor(cols / 2); c++) {
            const x = centerX + c * tileW - tileW / 2;
            const y = centerY + r * tileH - tileH / 2;
            drawTilePattern(aCtx, loadedImage, x, y, tileW, tileH, false, false, placement.rotationRad);
          }
        }
      } else {
        const heroW = baseW * 1.05;
        const heroH = baseH * 1.05;
        drawTilePattern(
          aCtx,
          loadedImage,
          centerX - heroW / 2,
          centerY - heroH / 2,
          heroW,
          heroH,
          false,
          false,
          placement.rotationRad
        );
        // Smooth radial fade into mask fabric around front hero print
        aCtx.save();
        aCtx.globalCompositeOperation = 'destination-in';
        const grad = aCtx.createRadialGradient(
          centerX,
          centerY,
          Math.min(heroW, heroH) * 0.22,
          centerX,
          centerY,
          Math.max(heroW, heroH) * 0.60
        );
        grad.addColorStop(0, 'rgba(0,0,0,1)');
        grad.addColorStop(0.62, 'rgba(0,0,0,0.65)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        aCtx.fillStyle = grad;
        aCtx.fillRect(0, 0, size, size);
        aCtx.restore();
      }

      // If user uploaded an image with an opaque white studio backdrop, dissolve pure white into the fabric
      if (config.patternId === 'custom-upload') {
        softKeyStudioWhiteIfDetected(aCtx, size);
      }

      // Composite dye-sublimated image INTO the fabric base rather than sitting opaquely on top
      ctx.save();
      ctx.globalAlpha = config.patternId === 'custom-upload' ? 0.90 : 0.96;
      ctx.drawImage(artCanvas, 0, 0);
      ctx.restore();
    }

    // Subtle color-tint glaze on built-in patterns only; keep user's uploaded image colors faithful
    if (
      config.patternId !== 'custom-upload' &&
      config.baseColor &&
      config.baseColor.toLowerCase() !== '#141517' &&
      config.baseColor.toLowerCase() !== '#161719'
    ) {
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = config.baseColor;
      ctx.fillRect(0, 0, size, size);
      ctx.restore();
    }
  }

  // 3. Apply fabric lighting, nose contour highlight, balaclava folds & micro-knit weave OVER the print
  // so any uploaded image blends directly into the fabric texture and contours.
  if (!usePhotographicBase) {
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, 'rgba(255,255,255,0.06)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.02)');
    grad.addColorStop(1, 'rgba(0,0,0,0.14)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const noseGlow = ctx.createRadialGradient(
      size * 0.5,
      size * 0.49,
      14,
      size * 0.5,
      size * 0.52,
      size * 0.22
    );
    noseGlow.addColorStop(0, 'rgba(255,255,255,0.09)');
    noseGlow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = noseGlow;
    ctx.fillRect(0, 0, size, size);

    if (foldOverlay) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = loadedImage ? 0.72 : 0.84;
      ctx.drawImage(foldOverlay, 0, 0, size, size);
      ctx.restore();
    }
  }

  const weavePattern = ctx.createPattern(getKnitWeaveCanvas(), 'repeat');
  if (weavePattern) {
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = usePhotographicBase ? 0.24 : loadedImage ? 0.65 : 0.48;
    ctx.fillStyle = weavePattern;
    ctx.fillRect(0, 0, size, size);
    ctx.restore();
  }

  // 4. Flatlock seam stitching on top of the printed fabric
  if (config.showSeams) {
    ctx.save();
    ctx.strokeStyle = usePhotographicBase ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.09)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    if (!usePhotographicBase) {
      ctx.beginPath();
      ctx.moveTo(size * 0.5, 0);
      ctx.lineTo(size * 0.5, size * 0.25);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(size * 0.26, 0);
    ctx.lineTo(size * 0.28, size);
    ctx.moveTo(size * 0.74, 0);
    ctx.lineTo(size * 0.72, size);
    ctx.stroke();
    ctx.restore();
  }

  // 5. Render live Custom Text onto the mask texture
  drawCustomMaskText(ctx, config, size);

  // 6. Smooth 1024x1024 alpha eye cutout for full-balaclava & moto-hood (eliminates polygon stair-steps)
  if (config.shape === 'full-balaclava' || config.shape === 'moto-hood') {
    punchEyeSlitAlphaCutout(ctx, size);
  }
}

/**
 * Generates an anatomically aligned 3D Head & Face UV texture from an uploaded portrait photo
 * + AI-detected landmarks so the user's real eyes, brow, skin tone, and hair appear inside
 * the 3D balaclava eye slit or above the gaiter/half-mask from all 360-degree angles.
 */
export function composeSubjectHeadTextureCanvas(
  canvas: HTMLCanvasElement,
  faceImg: HTMLImageElement | null,
  landmarks: DetectedFaceLandmarks | null
): void {
  const size = 1024;
  if (canvas.width !== size || canvas.height !== size) {
    canvas.width = size;
    canvas.height = size;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  if (!faceImg || !landmarks || faceImg.width === 0) {
    // Clean light recessed studio backdrop matching the transparent balaclava eye opening
    const grad = ctx.createRadialGradient(
      size * 0.5,
      size * 0.49,
      size * 0.06,
      size * 0.5,
      size * 0.49,
      size * 0.46
    );
    grad.addColorStop(0, '#EAEAE6');
    grad.addColorStop(0.55, '#D8D9DC');
    grad.addColorStop(1, '#C2C4C8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    return;
  }

  const skin = landmarks.skinToneHex || '#B5ABA2';
  const hair = landmarks.hairToneHex || '#27272A';

  // Base fill in detected skin tone
  ctx.fillStyle = skin;
  ctx.fillRect(0, 0, size, size);

  // Soft hair cap & rear hair gradient (eliminates hard rectangular seams at 45°/90°/135°)
  const crownGrad = ctx.createLinearGradient(0, 0, 0, size * 0.34);
  crownGrad.addColorStop(0, hair);
  crownGrad.addColorStop(0.68, hair);
  crownGrad.addColorStop(1, hexToRgba(hair, 0));
  ctx.fillStyle = crownGrad;
  ctx.fillRect(0, 0, size, size * 0.34);

  const leftSideHair = ctx.createLinearGradient(0, 0, size * 0.30, 0);
  leftSideHair.addColorStop(0, hair);
  leftSideHair.addColorStop(0.55, hair);
  leftSideHair.addColorStop(1, hexToRgba(hair, 0));
  ctx.fillStyle = leftSideHair;
  ctx.fillRect(0, 0, size * 0.30, size * 0.72);

  const rightSideHair = ctx.createLinearGradient(size * 0.70, 0, size, 0);
  rightSideHair.addColorStop(0, hexToRgba(hair, 0));
  rightSideHair.addColorStop(0.45, hair);
  rightSideHair.addColorStop(1, hair);
  ctx.fillStyle = rightSideHair;
  ctx.fillRect(size * 0.70, 0, size * 0.30, size * 0.72);

  // Compute crop centered directly on eyeCy so eyes always align with EYE_CY on the 3D sphere
  const iw = faceImg.width;
  const ih = faceImg.height;
  const eyeCx = ((landmarks.leftEye.x + landmarks.rightEye.x) * 0.5) * iw;
  const eyeCy = ((landmarks.leftEye.y + landmarks.rightEye.y) * 0.5) * ih;
  const eyeDistPx = Math.max(
    18,
    Math.hypot(
      (landmarks.rightEye.x - landmarks.leftEye.x) * iw,
      (landmarks.rightEye.y - landmarks.leftEye.y) * ih
    )
  );
  const faceW = Math.max(eyeDistPx * 2.4, (landmarks.faceBox.xMax - landmarks.faceBox.xMin) * iw);
  const faceH = Math.max(eyeDistPx * 2.8, (landmarks.chin.y - landmarks.faceBox.yMin) * ih);

  const halfCropW = faceW * 0.58;
  const halfCropH = faceH * 0.56;
  const sx = Math.max(0, eyeCx - halfCropW);
  const sy = Math.max(0, eyeCy - halfCropH);
  const sw = Math.min(iw - sx, halfCropW * 2);
  const sh = Math.min(ih - sy, halfCropH * 2);

  // Draw face crop onto an offscreen canvas with smooth elliptical alpha falloff.
  // Because eyeCy sits at 50% of [sy..sy+sh], centering patchH at y = size * 0.49
  // places the subject's eyes cleanly at EYE_CY = 0.355 inside the 3D eye opening.
  const patchW = Math.round(size * 0.36);
  const patchH = Math.round(size * 0.44);
  const patchCanvas = document.createElement('canvas');
  patchCanvas.width = patchW;
  patchCanvas.height = patchH;
  const pCtx = patchCanvas.getContext('2d');
  if (pCtx) {
    pCtx.drawImage(faceImg, sx, sy, sw, sh, 0, 0, patchW, patchH);
    pCtx.globalCompositeOperation = 'destination-in';
    const alphaGrad = pCtx.createRadialGradient(
      patchW * 0.5,
      patchH * 0.5,
      patchW * 0.24,
      patchW * 0.5,
      patchH * 0.5,
      patchW * 0.5
    );
    alphaGrad.addColorStop(0, 'rgba(0,0,0,1)');
    alphaGrad.addColorStop(0.68, 'rgba(0,0,0,0.88)');
    alphaGrad.addColorStop(1, 'rgba(0,0,0,0)');
    pCtx.fillStyle = alphaGrad;
    pCtx.fillRect(0, 0, patchW, patchH);
    pCtx.globalCompositeOperation = 'source-over';

    ctx.drawImage(patchCanvas, size * 0.5 - patchW * 0.5, size * 0.49 - patchH * 0.5);
  }
}

export function generateFabricBumpCanvas(fabric: FabricFinish): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);

  if (fabric === 'perforated-mesh') {
    for (let y = 4; y < 256; y += 8) {
      for (let x = 4; x < 256; x += 8) {
        const offset = (y / 8) % 2 === 0 ? 0 : 4;
        ctx.fillStyle = '#383838';
        ctx.beginPath();
        ctx.arc((x + offset) % 256, y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (fabric === 'thermal-fleece') {
    for (let i = 0; i < 4500; i++) {
      const x = (i * 73) % 256;
      const y = (i * 137) % 256;
      const v = 90 + ((i * 29) % 85);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, 2, 3);
    }
  } else if (fabric === 'satin-tech') {
    for (let y = 0; y < 256; y += 2) {
      ctx.fillStyle = y % 4 === 0 ? '#949494' : '#747474';
      ctx.fillRect(0, y, 256, 1);
    }
  } else {
    for (let y = 0; y < 256; y += 3) {
      for (let x = 0; x < 256; x += 3) {
        const v = (x + y) % 2 === 0 ? 142 : 114;
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }

  return canvas;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(20, 21, 23, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Generates crisp procedural pattern presets including Solid Matte + 5 studio graphics.
 */
export function createSampleArtworks(): SampleArtwork[] {
  const makeCanvas = (draw: (ctx: CanvasRenderingContext2D, s: number) => void): string => {
    const c = document.createElement('canvas');
    c.width = 768;
    c.height = 768;
    const ctx = c.getContext('2d');
    if (ctx) draw(ctx, 768);
    return c.toDataURL('image/png');
  };

  return [
    {
      id: 'solid',
      name: 'Solid Matte',
      subtitle: 'Pure Base Color',
      dataUrl: null,
    },
    {
      id: 'alpine-topo',
      name: 'Alpine Topo',
      subtitle: 'Cobalt & Slate Contour',
      dataUrl: makeCanvas((ctx, s) => {
        const bg = ctx.createLinearGradient(0, 0, s, s);
        bg.addColorStop(0, '#0F172A');
        bg.addColorStop(1, '#1E293B');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, s, s);
        ctx.lineWidth = 3;
        for (let i = 0; i < 24; i++) {
          ctx.strokeStyle = i % 4 === 0 ? '#38BDF8' : 'rgba(148, 163, 184, 0.38)';
          ctx.beginPath();
          for (let x = 0; x <= s; x += 12) {
            const y =
              (i / 24) * s +
              Math.sin(x * 0.014 + i * 0.55) * 42 +
              Math.cos(x * 0.007 - i * 0.3) * 28;
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      }),
    },
    {
      id: 'kinetic-ridge',
      name: 'Kinetic Ridge',
      subtitle: 'Crimson & Charcoal Strata',
      dataUrl: makeCanvas((ctx, s) => {
        ctx.fillStyle = '#18181B';
        ctx.fillRect(0, 0, s, s);
        for (let y = 0; y < s; y += 26) {
          const offset = Math.sin(y * 0.035) * 80;
          ctx.fillStyle = (y / 26) % 4 === 0 ? '#DC2626' : '#27272A';
          ctx.fillRect(offset - 80, y, s + 160, 14);
        }
      }),
    },
    {
      id: 'olive-terrane',
      name: 'Olive Terrane',
      subtitle: 'Organic Matte Layers',
      dataUrl: makeCanvas((ctx, s) => {
        ctx.fillStyle = '#252E23';
        ctx.fillRect(0, 0, s, s);
        const colors = ['#3A4A35', '#556B47', '#1B2219', '#94A378'];
        for (let i = 0; i < 42; i++) {
          ctx.fillStyle = colors[i % colors.length];
          const cx = (i * 197) % s;
          const cy = (i * 283) % s;
          const rx = 60 + ((i * 37) % 110);
          const ry = 40 + ((i * 53) % 90);
          ctx.beginPath();
          ctx.ellipse(cx, cy, rx, ry, (i * 0.6) % Math.PI, 0, Math.PI * 2);
          ctx.fill();
        }
      }),
    },
    {
      id: 'solar-horizon',
      name: 'Solar Horizon',
      subtitle: 'Warm Ochre Gradient',
      dataUrl: makeCanvas((ctx, s) => {
        const grad = ctx.createLinearGradient(0, 0, 0, s);
        grad.addColorStop(0, '#1C1917');
        grad.addColorStop(0.45, '#B45309');
        grad.addColorStop(0.7, '#F59E0B');
        grad.addColorStop(1, '#292524');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, s, s);
        for (let r = 80; r < 420; r += 34) {
          ctx.strokeStyle = 'rgba(255, 251, 235, 0.25)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(s / 2, s * 0.55, r, 0, Math.PI * 2);
          ctx.stroke();
        }
      }),
    },
    {
      id: 'carbon-hex',
      name: 'Carbon Hex',
      subtitle: 'Geometric Aero Mesh',
      dataUrl: makeCanvas((ctx, s) => {
        ctx.fillStyle = '#111317';
        ctx.fillRect(0, 0, s, s);
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 2;
        const step = 48;
        for (let y = 0; y <= s + step; y += step * 0.86) {
          for (let x = 0; x <= s + step; x += step) {
            const ox = Math.round(y / (step * 0.86)) % 2 === 0 ? 0 : step * 0.5;
            ctx.beginPath();
            for (let k = 0; k < 6; k++) {
              const ang = (k / 6) * Math.PI * 2 + Math.PI / 6;
              const px = x + ox + Math.cos(ang) * 22;
              const py = y + Math.sin(ang) * 22;
              if (k === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.stroke();
          }
        }
      }),
    },
  ];
}
