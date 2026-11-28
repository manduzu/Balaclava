import { useRef, type ChangeEvent } from 'react';
import { Upload, RotateCcw, Sparkles, Check, ScanFace, Maximize2 } from 'lucide-react';
import type {
  ActiveSubjectFace,
  AiStyleAnalysis,
  FabricFinish,
  MaskConfig,
  MaskShape,
  MaskSize,
  PackOption,
  TextFontStyle,
  TextPlacement,
  WrapMode,
} from '../types/mask';
import type { SampleArtwork } from '../utils/textureComposer';
import { calculateUnitPrice, FABRIC_LABELS } from '../utils/pricing';

interface ConfiguratorPanelProps {
  config: MaskConfig;
  samples: SampleArtwork[];
  activeSubject: ActiveSubjectFace | null;
  detectingFace: boolean;
  faceDetectionError: string | null;
  analysis: AiStyleAnalysis | null;
  analyzing: boolean;
  analysisError: string | null;
  onUpdateConfig: (patch: Partial<MaskConfig>) => void;
  onUploadFacePhoto: (file: File) => void;
  onClearFacePhoto: () => void;
  onUploadArtworkFile: (file: File) => void;
  onClearCustomOuterImage: () => void;
  onUseFacePhotoAsOuterMask: () => void;
  onSelectSample: (sample: SampleArtwork) => void;
  onRunAiAnalysis: () => void;
  onResetPlacement: () => void;
  onOpenStretcherEditor: () => void;
  onAddToCart: () => void;
}

const MASK_SHAPES: Array<{ id: MaskShape; label: string; desc: string }> = [
  { id: 'full-balaclava', label: 'Full Balaclava', desc: 'Hood + eye slit' },
  { id: 'neck-gaiter', label: 'Neck Gaiter', desc: 'Nose to collar' },
  { id: 'athletic-mask', label: 'Athletic Mask', desc: 'Half-face contour' },
  { id: 'moto-hood', label: 'Moto Hood', desc: 'Reinforced muzzle' },
];

const WRAP_MODES: Array<{ id: WrapMode; label: string }> = [
  { id: 'full-cover', label: 'Full Cover' },
  { id: 'mirror-360', label: '360° Mirror' },
  { id: 'hero-fade', label: 'Front + Fade' },
  { id: 'kaleidoscope-360', label: 'Radial 6x' },
  { id: 'tile-repeat', label: 'Repeat Tile' },
];

const BASE_COLORS = [
  { hex: '#141517', name: 'Matte Black' },
  { hex: '#27272A', name: 'Charcoal Slate' },
  { hex: '#1E293B', name: 'Midnight Navy' },
  { hex: '#252E23', name: 'Alpine Olive' },
  { hex: '#7F1D1D', name: 'Deep Crimson' },
  { hex: '#E4E4E0', name: 'Chalk Stone' },
];

const TRIM_COLORS = [
  { hex: '#1B1D21', name: 'Obsidian' },
  { hex: '#F4F4F5', name: 'Optic White' },
  { hex: '#2563EB', name: 'Cobalt' },
  { hex: '#DC2626', name: 'Signal Red' },
  { hex: '#D97706', name: 'Amber' },
];

const TEXT_COLORS = ['#FFFFFF', '#141517', '#38BDF8', '#FACC15', '#EF4444'];

const TEXT_FONTS: Array<{ id: TextFontStyle; label: string }> = [
  { id: 'athletic', label: 'Athletic' },
  { id: 'sans', label: 'Modern' },
  { id: 'mono', label: 'Mono' },
];

const TEXT_PLACEMENTS: Array<{ id: TextPlacement; label: string }> = [
  { id: 'mouth-front', label: 'Front' },
  { id: 'cheek-left', label: 'Cheek' },
  { id: 'neck-collar', label: 'Collar' },
  { id: 'forehead', label: 'Crown' },
];

export function ConfiguratorPanel({
  config,
  samples,
  activeSubject,
  detectingFace,
  faceDetectionError,
  analysis,
  analyzing,
  analysisError,
  onUpdateConfig,
  onUploadFacePhoto,
  onClearFacePhoto,
  onUploadArtworkFile,
  onClearCustomOuterImage,
  onUseFacePhotoAsOuterMask,
  onSelectSample,
  onRunAiAnalysis,
  onResetPlacement,
  onOpenStretcherEditor,
  onAddToCart,
}: ConfiguratorPanelProps) {
  const faceInputRef = useRef<HTMLInputElement | null>(null);
  const artInputRef = useRef<HTMLInputElement | null>(null);

  const unitPrice = calculateUnitPrice(config.fabric, config.pack);
  const singlePrice = calculateUnitPrice(config.fabric, 'single');
  const threePackPrice = calculateUnitPrice(config.fabric, 'three-pack');

  const handleFaceFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onUploadFacePhoto(file);
    e.target.value = '';
  };

  const handleArtFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onUploadArtworkFile(file);
    e.target.value = '';
  };

  return (
    <aside className="flex flex-col gap-6" aria-label="Custom mask studio configurator">
      <div>
        <div className="flex items-center gap-2 text-xs text-[#5A5D65]">
          <span>UPF50+ Custom Mask Studio</span>
          <span aria-hidden="true">·</span>
          <span>AI Face Fit + 360° Preview</span>
        </div>
        <h1 className="mt-2 font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#141517] text-balance">
          Design Your 360° Fitted Face Mask
        </h1>
        <p className="mt-2 text-sm text-[#5A5D65] leading-relaxed">
          Upload a face photo for AI landmark fitting across 360° previews, or customize mask shape, colors, patterns, and custom lettering in real time.
        </p>
      </div>

      {/* 01. Upload Outer Mask Image & Model Face Photo */}
      <div className="pt-5 border-t border-black/8">
        <div className="flex items-center justify-between gap-4 mb-3">
          <h2 className="text-sm font-semibold text-[#141517]">01. Upload Mask Image &amp; Face</h2>
          {activeSubject && (
            <button
              type="button"
              onClick={onClearFacePhoto}
              className="text-xs text-[#5A5D65] hover:text-[#141517] cursor-pointer whitespace-nowrap"
            >
              Use Studio Mannequin
            </button>
          )}
        </div>

        <input
          ref={artInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={handleArtFileChange}
          className="sr-only"
          id="mask-photo-upload"
        />
        <input
          ref={faceInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={handleFaceFileChange}
          className="sr-only"
          id="face-photo-upload"
        />

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => artInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#141517] text-white text-xs font-medium hover:bg-[#272A2E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            Upload Outer Mask Image
          </button>

          <button
            type="button"
            onClick={() => faceInputRef.current?.click()}
            disabled={detectingFace}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-white border border-black/15 text-[#141517] text-xs font-medium hover:border-black/35 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ScanFace className="w-3.5 h-3.5" aria-hidden="true" />
            {detectingFace ? 'Detecting Face...' : 'Upload Face Photo'}
          </button>
        </div>

        {config.patternId === 'custom-upload' && config.imageDataUrl && (
          <div className="mt-3 flex items-center justify-between gap-3 p-2.5 rounded-lg bg-white border border-black/10">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={config.imageDataUrl}
                alt={`Uploaded outer mask layer: ${config.imageName}`}
                className="w-10 h-10 rounded-md object-cover border border-black/10 shrink-0"
                referrerPolicy="no-referrer"
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#141517] truncate">{config.imageName}</p>
                <p className="text-[11px] text-[#5A5D65]">Covering outer mask layer (360°)</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClearCustomOuterImage}
              className="text-xs text-[#5A5D65] hover:text-[#141517] cursor-pointer whitespace-nowrap shrink-0"
            >
              Remove
            </button>
          </div>
        )}

        {activeSubject && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#3B3E45]">
            <span>
              Model Face: <strong className="font-semibold text-[#141517]">{activeSubject.label}</strong>
              {' · '}
              <span className="text-[#5A5D65]">
                {activeSubject.landmarks.source === 'gemini' ? 'AI Landmarks Fitted' : 'Portrait Fitted'}
              </span>
            </span>
            {activeSubject.id.startsWith('upload-') && config.patternId !== 'custom-upload' && (
              <button
                type="button"
                onClick={onUseFacePhotoAsOuterMask}
                className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer whitespace-nowrap"
              >
                Use Photo on Outer Mask
              </button>
            )}
          </div>
        )}

        {faceDetectionError && (
          <p className="mt-2 text-xs text-[#B91C1C]" role="alert">
            {faceDetectionError}
          </p>
        )}
      </div>

      {/* 02. Mask Shape, Base Color & Pattern Library */}
      <div className="pt-5 border-t border-black/8">
        <h2 className="text-sm font-semibold text-[#141517] mb-3">02. Mask Shape, Color &amp; Pattern</h2>

        {/* 4 Mask Shapes */}
        <div className="grid grid-cols-2 gap-2 mb-4" role="group" aria-label="Mask shape selection">
          {MASK_SHAPES.map((shape) => {
            const active = config.shape === shape.id;
            return (
              <button
                key={shape.id}
                type="button"
                onClick={() => onUpdateConfig({ shape: shape.id })}
                className={`text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
                  active
                    ? 'bg-white border-[#141517] ring-1 ring-[#141517]'
                    : 'bg-white/60 border-black/10 hover:border-black/25'
                }`}
              >
                <span className="block text-xs font-semibold text-[#141517] truncate">
                  {shape.label}
                </span>
                <span className="block text-[11px] text-[#5A5D65] truncate">{shape.desc}</span>
              </button>
            );
          })}
        </div>

        {/* Base Color Swatches + Custom Color Picker */}
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div>
            <span className="block text-xs font-medium text-[#3B3E45] mb-1.5">Mask Color</span>
            <div className="flex items-center gap-2">
              {BASE_COLORS.map((c) => {
                const active = config.baseColor.toLowerCase() === c.hex.toLowerCase();
                return (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() => onUpdateConfig({ baseColor: c.hex })}
                    aria-label={`Mask color ${c.name}`}
                    className={`w-6 h-6 rounded-full border flex items-center justify-center cursor-pointer transition-transform ${
                      active
                        ? 'border-[#141517] scale-110 ring-2 ring-[#141517]/20'
                        : 'border-black/20 hover:scale-105'
                    }`}
                    style={{ backgroundColor: c.hex }}
                  >
                    {active && (
                      <Check
                        className={`w-3 h-3 ${
                          c.hex === '#E4E4E0' ? 'text-[#141517]' : 'text-white'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
              <label
                className="w-6 h-6 rounded-full border border-black/20 overflow-hidden cursor-pointer relative"
                title="Custom mask color"
              >
                <input
                  type="color"
                  aria-label="Custom mask color picker"
                  value={config.baseColor}
                  onChange={(e) => onUpdateConfig({ baseColor: e.target.value })}
                  className="absolute inset-0 w-10 h-10 -translate-x-2 -translate-y-2 cursor-pointer"
                />
              </label>
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-[#3B3E45] mb-1.5">Edge Binding</span>
            <div className="flex items-center gap-2">
              {TRIM_COLORS.map((c) => {
                const active = config.trimColor.toLowerCase() === c.hex.toLowerCase();
                return (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() => onUpdateConfig({ trimColor: c.hex })}
                    aria-label={`Edge binding ${c.name}`}
                    className={`w-6 h-6 rounded-full border flex items-center justify-center cursor-pointer transition-transform ${
                      active
                        ? 'border-[#141517] scale-110 ring-2 ring-[#141517]/20'
                        : 'border-black/20 hover:scale-105'
                    }`}
                    style={{ backgroundColor: c.hex }}
                  >
                    {active && (
                      <Check
                        className={`w-3 h-3 ${
                          c.hex === '#F4F4F5' ? 'text-[#141517]' : 'text-white'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Pattern Library + Custom Print Upload */}
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="text-xs font-medium text-[#3B3E45]">Pattern Library</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => artInputRef.current?.click()}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#141517] hover:underline cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3 h-3" aria-hidden="true" />
              Upload Outer Image
            </button>
            {config.imageDataUrl && (
              <button
                type="button"
                onClick={onRunAiAnalysis}
                disabled={analyzing}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3 h-3" aria-hidden="true" />
                {analyzing ? 'Fitting...' : 'AI Auto-Fit'}
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
          {samples.map((sample) => {
            const active = config.patternId === sample.id;
            return (
              <button
                key={sample.id}
                type="button"
                onClick={() => onSelectSample(sample)}
                aria-label={`Select pattern ${sample.name}`}
                className={`text-left rounded-lg overflow-hidden border transition-all cursor-pointer ${
                  active
                    ? 'border-[#141517] ring-1 ring-[#141517]'
                    : 'border-black/10 hover:border-black/30'
                }`}
              >
                {sample.dataUrl ? (
                  <img
                    src={sample.dataUrl}
                    alt={sample.name}
                    className="w-full h-10 object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div
                    className="w-full h-10"
                    style={{ backgroundColor: config.baseColor }}
                  />
                )}
                <span className="block px-1.5 py-1 text-[10px] font-medium text-[#141517] truncate bg-white">
                  {sample.name}
                </span>
              </button>
            );
          })}
        </div>

        {analysisError && (
          <p className="mt-2 text-xs text-[#B91C1C]" role="alert">
            {analysisError}
          </p>
        )}
        {analysis && (
          <p className="mt-2 text-xs text-[#5A5D65]">
            <strong className="text-[#141517]">{analysis.themeTitle}:</strong> {analysis.printNotes}
          </p>
        )}
      </div>

      {/* 03. Custom Text Studio */}
      <div className="pt-5 border-t border-black/8">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="text-sm font-semibold text-[#141517]">03. Custom Text &amp; Lettering</h2>
          {config.customText && (
            <button
              type="button"
              onClick={() => onUpdateConfig({ customText: '' })}
              className="text-xs text-[#5A5D65] hover:text-[#141517] cursor-pointer"
            >
              Clear Text
            </button>
          )}
        </div>

        <div className="space-y-3">
          <div className="flex gap-2">
            <label htmlFor="custom-mask-text" className="sr-only">
              Custom mask text
            </label>
            <input
              id="custom-mask-text"
              type="text"
              maxLength={18}
              value={config.customText}
              onChange={(e) => onUpdateConfig({ customText: e.target.value })}
              placeholder="Add custom text (e.g. APEX 01)"
              className="flex-1 px-3 py-2 rounded-lg bg-white border border-black/15 text-xs text-[#141517] focus:outline-none focus:border-[#2563EB]"
            />
            <div className="flex items-center gap-1.5">
              {TEXT_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => onUpdateConfig({ textColor: hex })}
                  aria-label={`Text color ${hex}`}
                  className={`w-6 h-6 rounded-full border cursor-pointer ${
                    config.textColor === hex
                      ? 'border-[#2563EB] ring-2 ring-[#2563EB]/25'
                      : 'border-black/20'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#E9E9E4]">
              {TEXT_FONTS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => onUpdateConfig({ textFont: f.id })}
                  className={`flex-1 py-1 text-[11px] font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    config.textFont === f.id
                      ? 'bg-white text-[#141517] shadow-sm'
                      : 'text-[#5A5D65] hover:text-[#141517]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#E9E9E4]">
              {TEXT_PLACEMENTS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onUpdateConfig({ textPlacement: p.id })}
                  className={`flex-1 py-1 text-[11px] font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    config.textPlacement === p.id
                      ? 'bg-white text-[#141517] shadow-sm'
                      : 'text-[#5A5D65] hover:text-[#141517]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="text-size-slider" className="text-[#3B3E45] font-medium">
                Lettering Size
              </label>
              <span className="font-mono-tabular text-[#5A5D65]">{config.textSize}px</span>
            </div>
            <input
              id="text-size-slider"
              type="range"
              min={24}
              max={76}
              step={2}
              value={config.textSize}
              onChange={(e) => onUpdateConfig({ textSize: parseInt(e.target.value, 10) })}
              className="studio-slider w-full"
            />
          </div>
        </div>
      </div>

      {/* 04. 360° Wrap Alignment & Fabric */}
      <div className="pt-5 border-t border-black/8">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="text-sm font-semibold text-[#141517]">04. Wrap Placement &amp; Fabric</h2>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onOpenStretcherEditor}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline cursor-pointer whitespace-nowrap"
            >
              <Maximize2 className="w-3 h-3" aria-hidden="true" />
              Stretch &amp; Align
            </button>
            <button
              type="button"
              onClick={onResetPlacement}
              className="inline-flex items-center gap-1 text-xs text-[#5A5D65] hover:text-[#141517] cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              Reset
            </button>
          </div>
        </div>

        <div className="grid grid-cols-5 gap-1 p-1 rounded-lg bg-[#E9E9E4] mb-3" role="group" aria-label="360 wrap mode">
          {WRAP_MODES.map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => onUpdateConfig({ wrapMode: mode.id })}
              className={`px-1.5 py-1.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap truncate cursor-pointer ${
                config.wrapMode === mode.id
                  ? 'bg-white text-[#141517] shadow-sm'
                  : 'text-[#5A5D65] hover:text-[#141517]'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>

        <div className="space-y-3 mb-4">
          <div>
            <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
              <label htmlFor="scale-slider" className="text-[#3B3E45] font-medium">
                Outer Image Size
              </label>
              <div className="flex items-center gap-1.5">
                <div
                  className="flex items-center gap-0.5 p-0.5 rounded-md bg-[#E9E9E4]"
                  role="group"
                  aria-label="Quick outer image size presets"
                >
                  {[0.65, 1.0, 1.4, 1.85].map((presetScale) => {
                    const isPresetActive = Math.abs(config.scale - presetScale) < 0.03;
                    return (
                      <button
                        key={presetScale}
                        type="button"
                        onClick={() => onUpdateConfig({ scale: presetScale })}
                        className={`px-1.5 py-0.5 text-[10px] font-medium font-mono-tabular rounded cursor-pointer transition-colors ${
                          isPresetActive
                            ? 'bg-white text-[#141517] shadow-sm'
                            : 'text-[#5A5D65] hover:text-[#141517]'
                        }`}
                      >
                        {Math.round(presetScale * 100)}%
                      </button>
                    );
                  })}
                </div>
                <span className="font-mono-tabular text-[#5A5D65] w-11 text-right">
                  {config.scale.toFixed(2)}x
                </span>
              </div>
            </div>
            <input
              id="scale-slider"
              type="range"
              min={0.4}
              max={2.6}
              step={0.05}
              value={config.scale}
              onChange={(e) => onUpdateConfig({ scale: parseFloat(e.target.value) })}
              className="studio-slider w-full"
            />
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="offsetx-slider" className="text-[#3B3E45] font-medium">
                  Horizontal Shift
                </label>
                <span className="font-mono-tabular text-[#5A5D65]">
                  {config.offsetX > 0 ? '+' : ''}
                  {Math.round(config.offsetX * 100)}%
                </span>
              </div>
              <input
                id="offsetx-slider"
                type="range"
                min={-0.5}
                max={0.5}
                step={0.02}
                value={config.offsetX}
                onChange={(e) => onUpdateConfig({ offsetX: parseFloat(e.target.value) })}
                className="studio-slider w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="offsety-slider" className="text-[#3B3E45] font-medium">
                  Vertical Shift
                </label>
                <span className="font-mono-tabular text-[#5A5D65]">
                  {config.offsetY > 0 ? '+' : ''}
                  {Math.round(config.offsetY * 100)}%
                </span>
              </div>
              <input
                id="offsety-slider"
                type="range"
                min={-0.5}
                max={0.5}
                step={0.02}
                value={config.offsetY}
                onChange={(e) => onUpdateConfig({ offsetY: parseFloat(e.target.value) })}
                className="studio-slider w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="stretchx-slider" className="text-[#3B3E45] font-medium">
                  Width Stretch
                </label>
                <span className="font-mono-tabular text-[#5A5D65]">
                  {config.stretchX.toFixed(2)}x
                </span>
              </div>
              <input
                id="stretchx-slider"
                type="range"
                min={0.4}
                max={2.4}
                step={0.02}
                value={config.stretchX}
                onChange={(e) => onUpdateConfig({ stretchX: parseFloat(e.target.value) })}
                className="studio-slider w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="stretchy-slider" className="text-[#3B3E45] font-medium">
                  Height Stretch
                </label>
                <span className="font-mono-tabular text-[#5A5D65]">
                  {config.stretchY.toFixed(2)}x
                </span>
              </div>
              <input
                id="stretchy-slider"
                type="range"
                min={0.4}
                max={2.4}
                step={0.02}
                value={config.stretchY}
                onChange={(e) => onUpdateConfig({ stretchY: parseFloat(e.target.value) })}
                className="studio-slider w-full"
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="rotation-slider" className="text-[#3B3E45] font-medium">
                Angle Rotation
              </label>
              <span className="font-mono-tabular text-[#5A5D65]">
                {config.rotationDeg > 0 ? '+' : ''}
                {config.rotationDeg}°
              </span>
            </div>
            <input
              id="rotation-slider"
              type="range"
              min={-180}
              max={180}
              step={1}
              value={config.rotationDeg}
              onChange={(e) => onUpdateConfig({ rotationDeg: parseInt(e.target.value, 10) })}
              className="studio-slider w-full"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(FABRIC_LABELS) as FabricFinish[]).map((fabricId) => {
            const active = config.fabric === fabricId;
            const info = FABRIC_LABELS[fabricId];
            return (
              <button
                key={fabricId}
                type="button"
                onClick={() => onUpdateConfig({ fabric: fabricId })}
                className={`text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
                  active
                    ? 'bg-white border-[#141517] ring-1 ring-[#141517]'
                    : 'bg-white/60 border-black/10 hover:border-black/25'
                }`}
              >
                <span className="block text-xs font-semibold text-[#141517] truncate">
                  {info.name}
                </span>
                <span className="block text-[10px] text-[#5A5D65] truncate mt-0.5">
                  {info.spec}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 05. Size, Pack & Purchase */}
      <div className="pt-5 border-t border-black/8">
        <div className="grid grid-cols-2 gap-3 mb-4">
          <div>
            <span className="block text-xs font-medium text-[#3B3E45] mb-1.5">Fit Size</span>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#E9E9E4]">
              {(['S/M', 'L/XL'] as MaskSize[]).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => onUpdateConfig({ size: sz })}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    config.size === sz
                      ? 'bg-white text-[#141517] shadow-sm'
                      : 'text-[#5A5D65] hover:text-[#141517]'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-[#3B3E45] mb-1.5">Pack Option</span>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#E9E9E4]">
              {(
                [
                  { id: 'single', label: `1 pc ($${singlePrice})` },
                  { id: 'three-pack', label: `3 pcs ($${threePackPrice})` },
                ] as Array<{ id: PackOption; label: string }>
              ).map((pk) => (
                <button
                  key={pk.id}
                  type="button"
                  onClick={() => onUpdateConfig({ pack: pk.id })}
                  className={`py-1.5 px-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap font-mono-tabular ${
                    config.pack === pk.id
                      ? 'bg-white text-[#141517] shadow-sm'
                      : 'text-[#5A5D65] hover:text-[#141517]'
                  }`}
                >
                  {pk.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 pt-2">
          <div>
            <span className="block text-xs text-[#5A5D65]">
              {config.pack === 'three-pack' ? '3-Piece UPF50+ Bundle' : 'Single Custom Mask'}
            </span>
            <span className="font-mono-tabular text-2xl font-semibold text-[#141517]">
              ${unitPrice.toFixed(2)}
            </span>
          </div>

          <button
            type="button"
            onClick={onAddToCart}
            className="px-6 py-3 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
          >
            Add Custom Mask to Bag
          </button>
        </div>
      </div>
    </aside>
  );
}
