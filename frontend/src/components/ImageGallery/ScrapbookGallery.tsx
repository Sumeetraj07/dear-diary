import { useState } from 'react'
import { X, ChevronLeft, ChevronRight } from 'lucide-react'
import type { PageImageItem } from '../../types'

/**
 * Polaroid-style personal scrapbook gallery with lightbox viewer.
 */
export function ScrapbookGallery({ images }: { images: PageImageItem[] }) {
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null)

  if (images.length === 0) {
    return (
      <div className="rounded-xl border-2 border-dashed border-[#0B2559]/40 bg-white/70 p-8 text-center text-sm text-[#4B5563]">
        No photographs attached to this page yet.
      </div>
    )
  }

  const rotations = ['-rotate-1', 'rotate-1', '-rotate-[0.6deg]', 'rotate-[1.2deg]']

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
        {images.map((img, idx) => (
          <figure
            key={img.id}
            className={`bg-white border-2 border-[#0B2559] rounded-md p-3 pb-5 shadow-[6px_6px_0px_rgba(11,37,89,0.2)] transition-transform duration-200 hover:rotate-0 hover:-translate-y-1 ${
              rotations[idx % rotations.length]
            }`}
          >
            <button
              type="button"
              onClick={() => setLightboxIdx(idx)}
              className="block w-full aspect-[4/3] overflow-hidden rounded-[3px] border border-[#0B2559]/25 bg-[#F3F4F6] cursor-zoom-in"
            >
              <img
                src={img.url}
                alt={img.caption || `Memory photograph ${idx + 1}`}
                className="w-full h-full object-cover"
              />
            </button>
            <figcaption className="mt-3 px-1">
              {img.caption ? (
                <p className="font-note text-lg leading-snug text-[#111827]">{img.caption}</p>
              ) : (
                <p className="text-xs text-[#6B7280] italic">Photo {idx + 1}</p>
              )}
            </figcaption>
          </figure>
        ))}
      </div>

      {lightboxIdx !== null && images[lightboxIdx] && (
        <div
          className="fixed inset-0 z-[90] bg-[#0B2559]/90 flex flex-col items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxIdx(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxIdx(null)}
            aria-label="Close photo viewer"
            className="absolute top-4 right-4 rounded-full bg-white border-2 border-[#0B2559] p-2 cursor-pointer"
          >
            <X className="w-5 h-5 text-[#111827]" />
          </button>

          <div
            className="relative max-w-5xl w-full flex items-center justify-center gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            {images.length > 1 && (
              <button
                type="button"
                aria-label="Previous photo"
                onClick={() =>
                  setLightboxIdx((lightboxIdx - 1 + images.length) % images.length)
                }
                className="rounded-full bg-[#F7FE53] border-2 border-[#0B2559] p-2 cursor-pointer shrink-0"
              >
                <ChevronLeft className="w-5 h-5 text-[#111827]" />
              </button>
            )}

            <figure className="bg-white border-2 border-[#0B2559] rounded-lg p-3 max-w-4xl w-full shadow-[8px_8px_0px_rgba(0,0,0,0.3)]">
              <img
                src={images[lightboxIdx].url}
                alt={images[lightboxIdx].caption || 'Memory photo'}
                className="max-h-[72vh] w-full object-contain rounded bg-[#111827]/5"
              />
              {images[lightboxIdx].caption && (
                <figcaption className="mt-3 text-center font-note text-xl text-[#111827]">
                  {images[lightboxIdx].caption}
                </figcaption>
              )}
            </figure>

            {images.length > 1 && (
              <button
                type="button"
                aria-label="Next photo"
                onClick={() => setLightboxIdx((lightboxIdx + 1) % images.length)}
                className="rounded-full bg-[#F7FE53] border-2 border-[#0B2559] p-2 cursor-pointer shrink-0"
              >
                <ChevronRight className="w-5 h-5 text-[#111827]" />
              </button>
            )}
          </div>
        </div>
      )}
    </>
  )
}
