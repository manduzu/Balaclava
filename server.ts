import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.DEFAULT_APP_PORT) || 3000;

let cachedGenAiModule: typeof import('@google/genai') | null = null;

async function getAiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  if (!cachedGenAiModule) {
    cachedGenAiModule = await import('@google/genai');
  }
  const { GoogleGenAI, Type } = cachedGenAiModule;
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return { ai, Type };
}

interface OrderRecord {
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

const orders: OrderRecord[] = [];

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, aiReady: Boolean(process.env.GEMINI_API_KEY) });
  });

  app.post('/api/analyze-photo', async (req, res) => {
    const { imageDataUrl, imageName } = req.body as {
      imageDataUrl?: string;
      imageName?: string;
    };

    if (!imageDataUrl || typeof imageDataUrl !== 'string') {
      return res.status(400).json({ error: 'Uploaded image data is required.' });
    }

    const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (!match) {
      return res.status(400).json({ error: 'Invalid base64 image data URL.' });
    }

    const [, mimeType, base64Data] = match;

    const client = await getAiClient().catch(() => null);
    if (!client) {
      return res.json({
        themeTitle: imageName ? imageName.replace(/\.[^.]+$/, '') : 'Custom Studio Print',
        palette: ['#18181B', '#E5E7EB', '#2563EB'],
        recommendedWrapMode: 'mirror-360',
        recommendedTrimColor: '#18181B',
        printNotes:
          'Balanced 360-degree mirrored wrap preserves front focal detail while blending edges cleanly across the crown and neck drape.',
        source: 'local',
      });
    }

    const { ai, Type } = client;
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: base64Data,
              },
            },
            {
              text: 'Analyze this uploaded artwork/photo for full-coverage 360-degree dye-sublimation printing on an athletic UPF50+ balaclava face mask with an open eye slit. Return JSON with a concise themeTitle (2-4 words), palette (3 hex colors sampled from the image), recommendedWrapMode (one of: "mirror-360", "hero-fade", "kaleidoscope-360", "tile-repeat"), recommendedTrimColor (1 hex color for the stitched eye-slit binding), and printNotes (1 concise sentence explaining how the 360-degree wrap masks cleanly around the eye opening and seams).',
            },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              themeTitle: { type: Type.STRING },
              palette: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              recommendedWrapMode: { type: Type.STRING },
              recommendedTrimColor: { type: Type.STRING },
              printNotes: { type: Type.STRING },
            },
            required: [
              'themeTitle',
              'palette',
              'recommendedWrapMode',
              'recommendedTrimColor',
              'printNotes',
            ],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      const allowedModes = ['mirror-360', 'hero-fade', 'kaleidoscope-360', 'tile-repeat'];
      const recommendedWrapMode = allowedModes.includes(parsed.recommendedWrapMode)
        ? parsed.recommendedWrapMode
        : 'mirror-360';

      return res.json({
        themeTitle: parsed.themeTitle || 'Custom Studio Print',
        palette:
          Array.isArray(parsed.palette) && parsed.palette.length >= 3
            ? parsed.palette.slice(0, 3)
            : ['#18181B', '#D4D4D8', '#2563EB'],
        recommendedWrapMode,
        recommendedTrimColor: parsed.recommendedTrimColor || '#18181B',
        printNotes:
          parsed.printNotes ||
          '360-degree seamless wrap aligned to the nose bridge and crown seam.',
        source: 'gemini',
      });
    } catch (error) {
      console.error('Gemini photo analysis error:', error);
      return res.json({
        themeTitle: imageName ? imageName.replace(/\.[^.]+$/, '') : 'Custom Studio Print',
        palette: ['#18181B', '#E5E7EB', '#2563EB'],
        recommendedWrapMode: 'mirror-360',
        recommendedTrimColor: '#18181B',
        printNotes:
          'Seamless 360-degree mirrored wrap calibrated for UPF50+ stretch sublimation.',
        source: 'local',
      });
    }
  });

  app.post('/api/detect-face', async (req, res) => {
    const { imageDataUrl } = req.body as { imageDataUrl?: string };

    if (!imageDataUrl || typeof imageDataUrl !== 'string') {
      return res.status(400).json({ error: 'Uploaded photo data is required.' });
    }

    const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (!match) {
      return res.status(400).json({ error: 'Invalid base64 image data URL.' });
    }

    const [, mimeType, base64Data] = match;

    const fallbackResponse = {
      faceDetected: true,
      faceBox: { xMin: 0.31, yMin: 0.14, xMax: 0.69, yMax: 0.64 },
      leftEye: { x: 0.42, y: 0.35 },
      rightEye: { x: 0.58, y: 0.35 },
      noseBridge: { x: 0.5, y: 0.37 },
      chin: { x: 0.5, y: 0.62 },
      headYawDeg: 0,
      headRollDeg: 0,
      skinToneHex: '#C79B82',
      hairToneHex: '#231F20',
      confidenceLabel: 'Studio portrait alignment ready',
      source: 'local',
    };

    const client = await getAiClient().catch(() => null);
    if (!client) {
      return res.json(fallbackResponse);
    }

    const { ai, Type } = client;
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: base64Data,
              },
            },
            {
              text: 'Detect the primary human face in this image for fitting a 3D face mask. Return normalized coordinates between 0.0 and 1.0 (origin top-left) for faceBox (xMin, yMin, xMax, yMax), leftEye (viewer left eye center x, y), rightEye (viewer right eye center x, y), noseBridge (bridge between eyes x, y), chin (bottom center of chin x, y), estimated headYawDeg (-45 to 45), headRollDeg (-35 to 35), sampled skinToneHex (#RRGGBB), sampled hairToneHex (#RRGGBB), and a short confidenceLabel.',
            },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              faceDetected: { type: Type.BOOLEAN },
              faceBox: {
                type: Type.OBJECT,
                properties: {
                  xMin: { type: Type.NUMBER },
                  yMin: { type: Type.NUMBER },
                  xMax: { type: Type.NUMBER },
                  yMax: { type: Type.NUMBER },
                },
                required: ['xMin', 'yMin', 'xMax', 'yMax'],
              },
              leftEye: {
                type: Type.OBJECT,
                properties: { x: { type: Type.NUMBER }, y: { type: Type.NUMBER } },
                required: ['x', 'y'],
              },
              rightEye: {
                type: Type.OBJECT,
                properties: { x: { type: Type.NUMBER }, y: { type: Type.NUMBER } },
                required: ['x', 'y'],
              },
              noseBridge: {
                type: Type.OBJECT,
                properties: { x: { type: Type.NUMBER }, y: { type: Type.NUMBER } },
                required: ['x', 'y'],
              },
              chin: {
                type: Type.OBJECT,
                properties: { x: { type: Type.NUMBER }, y: { type: Type.NUMBER } },
                required: ['x', 'y'],
              },
              headYawDeg: { type: Type.NUMBER },
              headRollDeg: { type: Type.NUMBER },
              skinToneHex: { type: Type.STRING },
              hairToneHex: { type: Type.STRING },
              confidenceLabel: { type: Type.STRING },
            },
            required: [
              'faceDetected',
              'faceBox',
              'leftEye',
              'rightEye',
              'noseBridge',
              'chin',
              'headYawDeg',
              'headRollDeg',
              'skinToneHex',
              'hairToneHex',
              'confidenceLabel',
            ],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      return res.json({
        ...fallbackResponse,
        ...parsed,
        source: 'gemini',
      });
    } catch (error) {
      console.error('Gemini face detection error:', error);
      return res.json(fallbackResponse);
    }
  });

  app.post('/api/orders', (req, res) => {
    const { customerName, email, shippingAddress, itemsCount, subtotal, shipping, total } =
      req.body as Partial<OrderRecord>;

    if (!customerName || !email || !shippingAddress || !itemsCount || itemsCount < 1) {
      return res.status(400).json({ error: 'Incomplete order details.' });
    }

    const orderNumber = `VM-${1040 + orders.length + 1}`;
    const record: OrderRecord = {
      orderNumber,
      createdAt: new Date().toISOString(),
      customerName,
      email,
      shippingAddress,
      itemsCount,
      subtotal: Number(subtotal ?? 0),
      shipping: Number(shipping ?? 0),
      total: Number(total ?? 0),
    };
    orders.push(record);
    return res.status(201).json(record);
  });

  if (process.env.NODE_ENV !== 'production') {
    let viteMiddleware: express.RequestHandler | null = null;
    let viteError: unknown = null;
    const disableHmr =
      process.env.DISABLE_HMR === 'true' || Boolean(process.env.CONTROL_PLANE_PORT);

    const viteReady = import('vite')
      .then(({ createServer: createViteServer }) =>
        createViteServer({
          server: {
            middlewareMode: true,
            hmr: disableHmr ? false : undefined,
            ws: disableHmr ? false : undefined,
          },
          appType: 'spa',
        })
      )
      .then((vite) => {
        viteMiddleware = vite.middlewares;
      })
      .catch((err) => {
        viteError = err;
        console.error('Failed to initialize Vite dev middleware:', err);
      });

    app.use(async (req, res, next) => {
      if (!viteMiddleware && !viteError) {
        await viteReady;
      }
      if (viteError) {
        return next(viteError);
      }
      if (viteMiddleware) {
        return viteMiddleware(req, res, next);
      }
      return next();
    });
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VeloMask Studio server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
