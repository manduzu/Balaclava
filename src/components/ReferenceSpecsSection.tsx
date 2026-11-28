interface ReferenceSpecsSectionProps {
  onLoadBlankReference: () => void;
}

export function ReferenceSpecsSection({ onLoadBlankReference }: ReferenceSpecsSectionProps) {
  return (
    <section id="reference" className="mx-auto max-w-[1360px] px-6 py-16 border-t border-black/8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
        <div className="lg:col-span-5 rounded-2xl overflow-hidden bg-white border border-black/8 flex flex-col">
          <div className="aspect-[4/3] w-full bg-[#F7F7F7] flex items-center justify-center p-4 overflow-hidden">
            <img
              src="/assets/aistudio/balaclava-product-DzZ0T8SE-removebg-preview_886dde67.png"
              alt="Reference UPF50+ contoured balaclava face mask silhouette"
              className="w-full h-full object-contain"
              referrerPolicy="no-referrer"
            />
          </div>
          <div className="px-5 py-4 border-t border-black/6 bg-[#FAF9F7] flex items-center justify-between gap-4">
            <div className="text-xs text-[#5A5D65]">
              <span className="font-semibold text-[#141517]">Base Pattern Reference</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>UPF50+ 3-Piece Silhouette</span>
            </div>
            <button
              type="button"
              onClick={onLoadBlankReference}
              className="px-3 py-1.5 rounded-lg bg-[#141517] text-white text-xs font-medium hover:bg-[#272A2E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Preview Matte Black Base
            </button>
          </div>
        </div>

        <div id="specs" className="lg:col-span-7 flex flex-col justify-center">
          <p className="text-xs font-medium uppercase tracking-wider text-[#5A5D65]">
            Pattern &amp; Print Engineering
          </p>
          <h2 className="mt-2 font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#141517] text-balance">
            Built From the UPF50+ Full-Head Balaclava Block
          </h2>
          <p className="mt-3 text-sm text-[#5A5D65] leading-relaxed max-w-2xl">
            Every custom upload is projected onto the exact contoured hood, eye-slit collar, and extended neck bib shown in the reference pattern. High-density sublimation ink bonds directly into the 4-way stretch fibers so your print never cracks or fades.
          </p>

          <dl className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-6 pt-6 border-t border-black/8">
            <div>
              <dt className="text-xs font-semibold text-[#141517]">UPF50+ UV &amp; Wind Shield</dt>
              <dd className="mt-1 text-xs text-[#5A5D65] leading-relaxed">
                Blocks 98% of UVA/UVB rays across crown, nose bridge, and clavicle drape for cycling, skiing, and moto wear.
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-[#141517]">Bound Eye-Slit Masking</dt>
              <dd className="mt-1 text-xs text-[#5A5D65] leading-relaxed">
                Reinforced elastic piping frames the rounded eye window cleanly without distorting uploaded portraits or graphics.
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-[#141517]">Flatlock Crown Seam</dt>
              <dd className="mt-1 text-xs text-[#5A5D65] leading-relaxed">
                Low-profile sagittal crown stitching sits comfortably underneath helmets and goggles with zero pressure points.
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-[#141517]">Single or 3-Piece Value Pack</dt>
              <dd className="mt-1 text-xs text-[#5A5D65] leading-relaxed">
                Order a single custom mask or lock in the 3-piece UPF50+ bundle with automatic free shipping over $75.
              </dd>
            </div>
          </dl>
        </div>
      </div>
    </section>
  );
}
