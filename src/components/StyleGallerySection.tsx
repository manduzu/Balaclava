import type { MaskConfig } from '../types/mask';
import { GALLERY_PRESETS, type GalleryPresetExample } from '../utils/galleryPresets';
import type { SampleArtwork } from '../utils/textureComposer';
import { PhotoFittedCanvas } from './PhotoFittedCanvas';

interface StyleGallerySectionProps {
  baseConfig: MaskConfig;
  samples: SampleArtwork[];
  activePresetId: string | null;
  onSelectGalleryPreset: (preset: GalleryPresetExample) => void;
}

export function StyleGallerySection({
  baseConfig,
  samples,
  activePresetId,
  onSelectGalleryPreset,
}: StyleGallerySectionProps) {
  return (
    <section id="gallery" className="mx-auto max-w-[1360px] px-6 py-16 border-t border-black/8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-[#5A5D65]">
            Pre-Designed Style Gallery
          </p>
          <h2 className="mt-2 font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#141517] text-balance">
            Preview Styles on Diverse Faces Before Uploading
          </h2>
        </div>
        <p className="text-sm text-[#5A5D65] max-w-md">
          Each example fits a distinct mask shape, pattern, and custom text onto a different portrait. Click any style to load both the face and mask into the 360° 3D studio.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {GALLERY_PRESETS.map((preset) => {
          const sample = samples.find((s) => s.id === preset.maskPatch.patternId);
          const mergedConfig: MaskConfig = {
            ...baseConfig,
            ...preset.maskPatch,
            imageDataUrl: sample?.dataUrl ?? null,
            imageName: sample?.name ?? 'Solid Matte',
          };
          const isSelected = activePresetId === preset.id;

          return (
            <article
              key={preset.id}
              className={`group rounded-2xl overflow-hidden bg-white border transition-all flex flex-col ${
                isSelected
                  ? 'border-[#141517] ring-1 ring-[#141517]'
                  : 'border-black/8 hover:border-black/25 hover:-translate-y-0.5'
              }`}
            >
              <div className="aspect-square w-full overflow-hidden bg-[#ECECE8]">
                <PhotoFittedCanvas
                  photoUrl={preset.subject.photoUrl}
                  landmarks={preset.subject.landmarks}
                  config={mergedConfig}
                  alt={`${preset.title} wearing ${preset.subtitle}`}
                />
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-semibold text-[#141517]">
                    {preset.title}
                  </h3>
                  <p className="mt-0.5 text-xs text-[#5A5D65]">{preset.subtitle}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectGalleryPreset(preset)}
                  className={`w-full py-2 px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    isSelected
                      ? 'bg-[#141517] text-white'
                      : 'bg-[#F6F6F4] text-[#141517] hover:bg-[#141517] hover:text-white'
                  }`}
                >
                  {isSelected ? 'Loaded in 3D Studio' : 'Try Style & Face'}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
