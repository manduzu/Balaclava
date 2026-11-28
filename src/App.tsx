import { useCallback, useMemo, useState } from 'react';
import type {
  ActiveSubjectFace,
  AiStyleAnalysis,
  AngleSnapshot,
  CameraPresetId,
  CartItem,
  DetectedFaceLandmarks,
  MaskConfig,
} from './types/mask';
import { createSampleArtworks, type SampleArtwork } from './utils/textureComposer';
import { calculateUnitPrice } from './utils/pricing';
import { GALLERY_PRESETS, type GalleryPresetExample } from './utils/galleryPresets';
import { buildDefaultLandmarks, normalizeLandmarks } from './utils/faceFitMath';
import { MaskViewport3D } from './components/MaskViewport3D';
import { ConfiguratorPanel } from './components/ConfiguratorPanel';
import { StyleGallerySection } from './components/StyleGallerySection';
import { AngleGallerySection } from './components/AngleGallerySection';
import { ReferenceSpecsSection } from './components/ReferenceSpecsSection';
import { CartDrawer } from './components/CartDrawer';

export default function App() {
  const samples = useMemo(() => createSampleArtworks(), []);

  const [config, setConfig] = useState<MaskConfig>(() => ({
    shape: 'full-balaclava',
    patternId: 'solid',
    imageName: 'Matte Black UPF50+ Base',
    imageDataUrl: null,
    wrapMode: 'full-cover',
    scale: 1.0,
    stretchX: 1.0,
    stretchY: 1.0,
    offsetX: 0,
    offsetY: 0,
    rotationDeg: 0,
    baseColor: '#161719',
    trimColor: '#18191C',
    customText: '',
    textColor: '#FFFFFF',
    textFont: 'athletic',
    textPlacement: 'mouth-front',
    textSize: 52,
    fabric: 'upf50-lycra',
    size: 'L/XL',
    pack: 'single',
    showSeams: true,
  }));

  const [activeSubject, setActiveSubject] = useState<ActiveSubjectFace | null>(null);
  const [selectedGalleryId, setSelectedGalleryId] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<'3d' | 'stretch' | 'photo'>('3d');
  const [showLandmarks, setShowLandmarks] = useState(false);

  const [activePreset, setActivePreset] = useState<{
    id: CameraPresetId;
    azimuthDeg?: number;
    seq: number;
  }>({ id: 'front', seq: 0 });
  const [selectedAngleDeg, setSelectedAngleDeg] = useState<number | null>(0);
  const [autoRotate, setAutoRotate] = useState(false);

  const [snapshots, setSnapshots] = useState<AngleSnapshot[]>([]);
  const [unwrappedDataUrl, setUnwrappedDataUrl] = useState('');

  const [detectingFace, setDetectingFace] = useState(false);
  const [faceDetectionError, setFaceDetectionError] = useState<string | null>(null);

  const [analysis, setAnalysis] = useState<AiStyleAnalysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);

  const handleUpdateConfig = useCallback((patch: Partial<MaskConfig>) => {
    setSelectedGalleryId(null);
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleUploadFacePhoto = useCallback(async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setFaceDetectionError('Please upload a PNG, JPEG, or WebP face photo.');
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : null;
      if (!dataUrl) return;

      setDetectingFace(true);
      setFaceDetectionError(null);
      setSelectedGalleryId(null);

      try {
        const res = await fetch('/api/detect-face', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imageDataUrl: dataUrl }),
        });

        let landmarks: DetectedFaceLandmarks = buildDefaultLandmarks('local');
        if (res.ok) {
          const raw = (await res.json()) as Partial<DetectedFaceLandmarks>;
          landmarks = normalizeLandmarks(raw);
          if (!landmarks.faceDetected) {
            setFaceDetectionError(
              'No clear front face detected; applied centered portrait alignment.'
            );
          }
        }

        const rawStem = (file.name.replace(/\.[^.]+$/, '') || 'Uploaded Photo')
          .replace(/_\d{8,}$/, '')
          .replace(/[_-]+/g, ' ')
          .trim();
        const cleanName =
          rawStem.length > 0
            ? rawStem
                .split(/\s+/)
                .slice(0, 3)
                .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
                .join(' ')
            : 'Uploaded Portrait';
        setActiveSubject({
          id: `upload-${Date.now()}`,
          label: cleanName,
          photoUrl: dataUrl,
          landmarks,
        });
        setViewMode('photo');
      } catch {
        setActiveSubject({
          id: `upload-${Date.now()}`,
          label: 'Uploaded Portrait',
          photoUrl: dataUrl,
          landmarks: buildDefaultLandmarks('local'),
        });
      } finally {
        setDetectingFace(false);
      }
    };
    reader.readAsDataURL(file);
  }, []);

  const handleClearFacePhoto = useCallback(() => {
    setActiveSubject(null);
    setSelectedGalleryId(null);
    setViewMode('3d');
    setFaceDetectionError(null);
  }, []);

  const runAiAnalysis = useCallback(async (imageDataUrl: string, imageName: string) => {
    setAnalyzing(true);
    setAnalysisError(null);
    try {
      const res = await fetch('/api/analyze-photo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageDataUrl, imageName }),
      });
      if (!res.ok) {
        throw new Error('Could not analyze uploaded graphic.');
      }
      const data = (await res.json()) as AiStyleAnalysis;
      setAnalysis(data);
      setConfig((prev) => ({
        ...prev,
        // Keep full-cover when user uploaded an outer mask image so AI never shrinks it to hero-fade
        wrapMode: prev.patternId === 'custom-upload' ? prev.wrapMode : data.recommendedWrapMode,
        trimColor: data.recommendedTrimColor,
      }));
    } catch (err) {
      setAnalysisError(
        err instanceof Error ? err.message : 'Unable to reach AI style analyzer.'
      );
    } finally {
      setAnalyzing(false);
    }
  }, []);

  const handleUploadArtworkFile = useCallback(
    (file: File) => {
      if (!file.type.startsWith('image/')) {
        setAnalysisError('Please upload a PNG, JPEG, or WebP image file.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : null;
        if (!result) return;
        setAnalysisError(null);
        setAnalysis(null);
        setSelectedGalleryId(null);
        setConfig((prev) => ({
          ...prev,
          patternId: 'custom-upload',
          imageName: file.name,
          imageDataUrl: result,
          wrapMode: 'full-cover',
          scale: 1.0,
          stretchX: 1.0,
          stretchY: 1.0,
          offsetX: 0,
          offsetY: 0,
          rotationDeg: 0,
        }));
        void runAiAnalysis(result, file.name);
      };
      reader.readAsDataURL(file);
    },
    [runAiAnalysis]
  );

  const handleClearCustomOuterImage = useCallback(() => {
    const fallbackSample = samples[0];
    setAnalysis(null);
    setAnalysisError(null);
    setConfig((prev) => ({
      ...prev,
      patternId: fallbackSample?.id ?? 'solid',
      imageName: fallbackSample?.name ?? 'Matte Black UPF50+ Base',
      imageDataUrl: fallbackSample?.dataUrl ?? null,
      wrapMode: 'full-cover',
      scale: 1.0,
      stretchX: 1.0,
      stretchY: 1.0,
      offsetX: 0,
      offsetY: 0,
      rotationDeg: 0,
    }));
  }, [samples]);

  const handleUseFacePhotoAsOuterMask = useCallback(() => {
    if (!activeSubject) return;
    setAnalysis(null);
    setAnalysisError(null);
    setSelectedGalleryId(null);
    setConfig((prev) => ({
      ...prev,
      patternId: 'custom-upload',
      imageName: `${activeSubject.label} Outer Print`,
      imageDataUrl: activeSubject.photoUrl,
      wrapMode: 'full-cover',
      scale: 1.0,
      stretchX: 1.0,
      stretchY: 1.0,
      offsetX: 0,
      offsetY: 0,
      rotationDeg: 0,
    }));
  }, [activeSubject]);

  const handleSelectSample = useCallback((sample: SampleArtwork) => {
    setAnalysisError(null);
    setAnalysis(null);
    setSelectedGalleryId(null);
    setConfig((prev) => ({
      ...prev,
      patternId: sample.id,
      imageName: sample.name,
      imageDataUrl: sample.dataUrl,
      scale: 1.0,
      stretchX: 1.0,
      stretchY: 1.0,
      offsetX: 0,
      offsetY: 0,
      rotationDeg: 0,
    }));
  }, []);

  const handleSelectGalleryPreset = useCallback(
    (preset: GalleryPresetExample) => {
      const sample = samples.find((s) => s.id === preset.maskPatch.patternId);
      setAnalysis(null);
      setAnalysisError(null);
      setFaceDetectionError(null);
      setSelectedGalleryId(preset.id);
      setActiveSubject(preset.subject);
      setConfig((prev) => ({
        ...prev,
        ...preset.maskPatch,
        patternId: sample?.id ?? 'solid',
        imageName: sample?.name ?? 'Solid Matte',
        imageDataUrl: sample?.dataUrl ?? null,
        scale: 1.0,
        stretchX: 1.0,
        stretchY: 1.0,
        offsetX: 0,
        offsetY: 0,
        rotationDeg: 0,
      }));
      setActivePreset((prev) => ({ id: 'front', seq: prev.seq + 1 }));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [samples]
  );

  const handleResetPlacement = useCallback(() => {
    setConfig((prev) => ({
      ...prev,
      scale: 1.0,
      stretchX: 1.0,
      stretchY: 1.0,
      offsetX: 0,
      offsetY: 0,
      rotationDeg: 0,
    }));
  }, []);

  const handleLoadBlankReference = useCallback(() => {
    setAnalysis(null);
    setAnalysisError(null);
    setSelectedGalleryId(null);
    setActiveSubject(null);
    setViewMode('3d');
    setConfig((prev) => ({
      ...prev,
      shape: 'full-balaclava',
      patternId: 'solid',
      imageName: 'Matte Black UPF50+ Base',
      imageDataUrl: null,
      scale: 1.0,
      stretchX: 1.0,
      stretchY: 1.0,
      offsetX: 0,
      offsetY: 0,
      rotationDeg: 0,
      baseColor: '#161719',
      trimColor: '#18191C',
      customText: '',
    }));
    setActivePreset((prev) => ({ id: 'front', seq: prev.seq + 1 }));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleSelectPreset = useCallback((id: CameraPresetId) => {
    setAutoRotate(false);
    setSelectedAngleDeg(null);
    setActivePreset((prev) => ({ id, seq: prev.seq + 1 }));
  }, []);

  const handleInspectAngle = useCallback((angleDeg: number) => {
    setAutoRotate(false);
    setViewMode('3d');
    setSelectedAngleDeg(angleDeg);
    setActivePreset((prev) => ({ id: 'front', azimuthDeg: angleDeg, seq: prev.seq + 1 }));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleSnapshotsReady = useCallback(
    (newSnapshots: AngleSnapshot[], unwrapped: string) => {
      setSnapshots(newSnapshots);
      setUnwrappedDataUrl(unwrapped);
    },
    []
  );

  const handleAddToCart = useCallback(() => {
    const unitPrice = calculateUnitPrice(config.fabric, config.pack);
    const frontSnapshot = snapshots.find((s) => s.angleDeg === 0)?.dataUrl || unwrappedDataUrl;
    const item: CartItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      config: { ...config },
      previewDataUrl: frontSnapshot,
      unitPrice,
      quantity: 1,
      analysisTitle: config.customText
        ? `${config.imageName} · "${config.customText}"`
        : analysis?.themeTitle,
    };
    setCart((prev) => [...prev, item]);
    setCartOpen(true);
  }, [analysis?.themeTitle, config, snapshots, unwrappedDataUrl]);

  const handleUpdateQty = useCallback((id: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.id === id ? { ...item, quantity: item.quantity + delta } : item
        )
        .filter((item) => item.quantity > 0)
    );
  }, []);

  const handleRemoveItem = useCallback((id: string) => {
    setCart((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleClearCart = useCallback(() => {
    setCart([]);
  }, []);

  const totalBagCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F6F4] text-[#141517]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#F6F6F4] border-b border-black/8">
        <div className="mx-auto max-w-[1360px] px-6 py-4 flex items-center justify-between gap-8">
          <a
            href="#studio"
            className="font-display text-lg font-bold tracking-tight text-[#141517] whitespace-nowrap shrink-0"
          >
            VeloMask Studio
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#5A5D65]">
            <a href="#studio" className="hover:text-[#141517] transition-colors whitespace-nowrap shrink-0">
              3D Studio
            </a>
            <a href="#gallery" className="hover:text-[#141517] transition-colors whitespace-nowrap shrink-0">
              Style Gallery
            </a>
            <a href="#angles" className="hover:text-[#141517] transition-colors whitespace-nowrap shrink-0">
              360° Views
            </a>
            <a href="#reference" className="hover:text-[#141517] transition-colors whitespace-nowrap shrink-0">
              Reference
            </a>
          </nav>

          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="px-4 py-2 rounded-lg bg-[#141517] text-white text-xs font-medium hover:bg-[#272A2E] transition-colors whitespace-nowrap shrink-0 cursor-pointer font-mono-tabular"
          >
            Bag ({totalBagCount})
          </button>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Split: 3D/Photo Fitted Viewport + Customizer */}
        <section id="studio" className="mx-auto max-w-[1360px] px-6 py-8 lg:py-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
            <div className="lg:col-span-7 lg:sticky lg:top-24">
              <MaskViewport3D
                config={config}
                samples={samples}
                activeSubject={activeSubject}
                activePreset={activePreset}
                autoRotate={autoRotate}
                viewMode={viewMode}
                showLandmarks={showLandmarks}
                onChangeViewMode={setViewMode}
                onToggleLandmarks={() => setShowLandmarks((v) => !v)}
                onToggleAutoRotate={() => setAutoRotate((v) => !v)}
                onSelectPreset={handleSelectPreset}
                onUpdateConfig={handleUpdateConfig}
                onResetPlacement={handleResetPlacement}
                onUploadArtworkFile={handleUploadArtworkFile}
                onSelectSample={handleSelectSample}
                onSnapshotsReady={handleSnapshotsReady}
              />
            </div>

            <div className="lg:col-span-5">
              <ConfiguratorPanel
                config={config}
                samples={samples}
                activeSubject={activeSubject}
                detectingFace={detectingFace}
                faceDetectionError={faceDetectionError}
                analysis={analysis}
                analyzing={analyzing}
                analysisError={analysisError}
                onUpdateConfig={handleUpdateConfig}
                onUploadFacePhoto={handleUploadFacePhoto}
                onClearFacePhoto={handleClearFacePhoto}
                onUploadArtworkFile={handleUploadArtworkFile}
                onClearCustomOuterImage={handleClearCustomOuterImage}
                onUseFacePhotoAsOuterMask={handleUseFacePhotoAsOuterMask}
                onSelectSample={handleSelectSample}
                onRunAiAnalysis={() => {
                  if (config.imageDataUrl) {
                    void runAiAnalysis(config.imageDataUrl, config.imageName);
                  }
                }}
                onResetPlacement={handleResetPlacement}
                onOpenStretcherEditor={() => setViewMode('stretch')}
                onAddToCart={handleAddToCart}
              />
            </div>
          </div>
        </section>

        {/* Diverse Faces Pre-Designed Style Gallery */}
        <StyleGallerySection
          baseConfig={config}
          samples={samples}
          activePresetId={selectedGalleryId}
          onSelectGalleryPreset={handleSelectGalleryPreset}
        />

        {/* 360° Multi-Angle Inspection & Fitted Photo */}
        <AngleGallerySection
          snapshots={snapshots}
          unwrappedDataUrl={unwrappedDataUrl}
          config={config}
          activeSubject={activeSubject}
          selectedAngleDeg={selectedAngleDeg}
          onInspectAngle={handleInspectAngle}
        />

        {/* Reference Silhouette & UPF50+ Specs */}
        <ReferenceSpecsSection onLoadBlankReference={handleLoadBlankReference} />
      </main>

      <footer className="border-t border-black/8 bg-white">
        <div className="mx-auto max-w-[1360px] px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#5A5D65]">
          <p>VeloMask Studio · Custom UPF50+ 360° Sublimation Headwear</p>
          <div className="flex items-center gap-6">
            <a href="#studio" className="hover:text-[#141517]">
              3D Studio
            </a>
            <a href="#gallery" className="hover:text-[#141517]">
              Style Gallery
            </a>
            <a href="#angles" className="hover:text-[#141517]">
              360° Views
            </a>
            <a href="#reference" className="hover:text-[#141517]">
              Reference Fit
            </a>
          </div>
        </div>
      </footer>

      <CartDrawer
        open={cartOpen}
        items={cart}
        onClose={() => setCartOpen(false)}
        onUpdateQty={handleUpdateQty}
        onRemoveItem={handleRemoveItem}
        onClearCart={handleClearCart}
      />
    </div>
  );
}
