import { useEffect, useState } from 'react';
import type { ActiveSubjectFace, AngleSnapshot, MaskConfig } from '../types/mask';
import { PhotoFittedCanvas } from './PhotoFittedCanvas';

interface AngleGallerySectionProps {
  snapshots: AngleSnapshot[];
  unwrappedDataUrl: string;
  config: MaskConfig;
  activeSubject: ActiveSubjectFace | null;
  selectedAngleDeg: number | null;
  onInspectAngle: (angleDeg: number) => void;
}

export function AngleGallerySection({
  snapshots,
  unwrappedDataUrl,
  config,
  activeSubject,
  selectedAngleDeg,
  onInspectAngle,
}: AngleGallerySectionProps) {
  const [rightTab, setRightTab] = useState<'fitted' | 'pattern'>(
    activeSubject ? 'fitted' : 'pattern'
  );
  const [showLandmarks, setShowLandmarks] = useState(false);

  useEffect(() => {
    setRightTab(activeSubject ? 'fitted' : 'pattern');
  }, [activeSubject?.id]);

  const showingFitted = rightTab === 'fitted' && Boolean(activeSubject);

  return (
    <section id="angles" className="mx-auto max-w-[1360px] px-6 py-16 border-t border-black/8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-[#5A5D65]">
            360° Multi-Angle Inspection
          </p>
          <h2 className="mt-2 font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#141517] text-balance">
            {activeSubject
              ? `360° Fitted Previews · ${activeSubject.label}`
              : 'Every Angle Masked Before Production'}
          </h2>
        </div>
        <p className="text-sm text-[#5A5D65] max-w-md">
          Inspect all 8 synchronized 360° views with your mask shape, custom text, and pattern fitted cleanly. Click any angle card to orbit the live 3D mask.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* 8-Angle 360° Rendered Studio Grid */}
        <div className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-4 gap-4" data-testid="angle-snapshot-grid">
          {snapshots.length === 0
            ? Array.from({ length: 8 }).map((_, idx) => (
                <div
                  key={idx}
                  className="aspect-square rounded-xl bg-[#EAEAE6] border border-black/6 animate-pulse"
                />
              ))
            : snapshots.map((snap) => {
                const isSelected = selectedAngleDeg === snap.angleDeg;
                return (
                  <button
                    key={snap.angleDeg}
                    type="button"
                    onClick={() => onInspectAngle(snap.angleDeg)}
                    className={`group text-left rounded-xl overflow-hidden bg-[#ECECE8] border transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${
                      isSelected
                        ? 'border-[#141517] ring-1 ring-[#141517]'
                        : 'border-black/8 hover:border-black/25 hover:-translate-y-0.5'
                    }`}
                  >
                    <div className="aspect-square w-full overflow-hidden bg-[#ECECE8]">
                      <img
                        src={snap.dataUrl}
                        alt={`${snap.label} preview of custom fitted face mask`}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    </div>
                    <div className="px-3 py-2.5 bg-white border-t border-black/6 flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#141517] truncate">
                        {snap.label}
                      </span>
                      <span className="font-mono-tabular text-[11px] text-[#5A5D65] shrink-0">
                        {snap.angleDeg}°
                      </span>
                    </div>
                  </button>
                );
              })}
        </div>

        {/* Right Panel: AI Face-Fitted Photo Composite / Unwrapped 360° Pattern */}
        <div className="lg:col-span-4 rounded-xl bg-white border border-black/8 overflow-hidden">
          <div className="p-4 border-b border-black/6 flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#141517]">
                {showingFitted ? 'AI Face-Fitted Photo' : '360° Cut Pattern'}
              </h3>
              <p className="text-[11px] text-[#5A5D65]">
                {showingFitted
                  ? activeSubject?.landmarks.confidenceLabel
                  : `Artwork: ${config.imageName}`}
              </p>
            </div>
            {activeSubject && (
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#E9E9E4]">
                <button
                  type="button"
                  onClick={() => setRightTab('fitted')}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                    showingFitted ? 'bg-white text-[#141517] shadow-sm' : 'text-[#5A5D65]'
                  }`}
                >
                  Photo Fit
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab('pattern')}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                    !showingFitted ? 'bg-white text-[#141517] shadow-sm' : 'text-[#5A5D65]'
                  }`}
                >
                  Pattern
                </button>
              </div>
            )}
          </div>

          <div className="p-4 bg-[#F6F6F4]">
            {showingFitted && activeSubject ? (
              <>
                <div className="aspect-square w-full rounded-lg overflow-hidden border border-black/8 bg-[#ECECE8]">
                  <PhotoFittedCanvas
                    photoUrl={activeSubject.photoUrl}
                    landmarks={activeSubject.landmarks}
                    config={config}
                    showLandmarks={showLandmarks}
                    alt={`Face-fitted composite preview on ${activeSubject.label}`}
                  />
                </div>
                <div className="mt-3 flex items-center justify-between text-[11px] text-[#5A5D65]">
                  <span>
                    Yaw {activeSubject.landmarks.headYawDeg}° · Roll{' '}
                    {activeSubject.landmarks.headRollDeg}°
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowLandmarks((v) => !v)}
                    className="font-medium text-[#2563EB] hover:underline cursor-pointer"
                  >
                    {showLandmarks ? 'Hide Landmarks' : 'Show Landmarks'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="aspect-square w-full rounded-lg overflow-hidden border border-black/8 bg-[#141517] relative">
                  {unwrappedDataUrl ? (
                    <img
                      src={unwrappedDataUrl}
                      alt="Unwrapped 360-degree texture map applied to the mask"
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-xs text-white/60">
                      Rendering wrap map...
                    </div>
                  )}
                  {(config.shape === 'full-balaclava' || config.shape === 'moto-hood') && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute left-1/2 top-[31%] -translate-x-1/2 w-[26%] h-[13%] rounded-full border-2 border-white/80 bg-[#141517]/75 flex items-center justify-center"
                    >
                      <span className="text-[10px] font-medium text-white/90 tracking-wide">
                        Eye Cutout
                      </span>
                    </div>
                  )}
                </div>
                <div className="mt-3 flex items-center justify-between text-[11px] text-[#5A5D65] font-mono-tabular">
                  <span>-180° Rear</span>
                  <span>0° Front Center</span>
                  <span>+180° Rear</span>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
