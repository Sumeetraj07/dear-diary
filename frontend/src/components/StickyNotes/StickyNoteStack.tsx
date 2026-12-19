import { useState } from 'react'
import { Plus } from 'lucide-react'

interface StickyNoteStackProps {
  label?: string
  count?: number
  onClick: () => void
  baseColor?: string
  compact?: boolean
}

/**
 * Interactive layered sticky-note stack faithfully matching Frame 2 ("Weekly thought").
 * Built purely with HTML, CSS, and React — never static images.
 */
export function StickyNoteStack({
  label = 'Click on this to write your thoughts :)',
  count = 0,
  onClick,
  baseColor = '#B8FFF7',
  compact = false,
}: StickyNoteStackProps) {
  const [hovered, setHovered] = useState(false)
  const layers = [6, 5, 4, 3, 2, 1]

  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
      aria-label={label}
      className={`group relative block text-left cursor-pointer focus:outline-none select-none ${
        compact ? 'w-[220px] h-[220px] sm:w-[240px] sm:h-[240px]' : 'w-[250px] h-[250px] sm:w-[300px] sm:h-[300px] lg:w-[330px] lg:h-[320px]'
      }`}
    >
      {/* Back stacked sheets */}
      {layers.map((idx) => {
        const offsetX = hovered ? idx * 14 : idx * 10
        const offsetY = hovered ? idx * 11 : idx * 8
        const rotate = hovered ? -idx * 1.4 : -idx * 0.45
        const opacity = Math.max(0.72, 1 - idx * 0.04)
        return (
          <div
            key={idx}
            aria-hidden="true"
            className="absolute rounded-[4px] border border-[#0B2559]/20 transition-all duration-300 ease-out"
            style={{
              width: compact ? '76%' : '76%',
              height: compact ? '76%' : '78%',
              right: `${offsetX}px`,
              bottom: `${offsetY}px`,
              backgroundColor: baseColor,
              opacity,
              transform: `rotate(${rotate}deg)`,
              boxShadow: '2px 3px 8px rgba(11, 37, 89, 0.16)',
            }}
          />
        )
      })}

      {/* Top interactive sticky note */}
      <div
        className="absolute right-0 bottom-0 rounded-[4px] border-2 border-[#0B2559]/35 p-5 sm:p-6 flex flex-col justify-between transition-all duration-300 ease-out group-hover:-translate-y-2 group-hover:translate-x-1 group-hover:rotate-[1.5deg] group-active:scale-[0.97]"
        style={{
          width: '76%',
          height: '78%',
          backgroundColor: baseColor,
          boxShadow: hovered
            ? '8px 10px 20px rgba(11, 37, 89, 0.28)'
            : '4px 6px 12px rgba(11, 37, 89, 0.22)',
        }}
      >
        <div className="space-y-3">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#0B2559]/10 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-[#0B2559]">
            <Plus className="w-3.5 h-3.5" /> New Note
          </div>
          <p className="font-note text-lg sm:text-xl leading-snug text-[#111827]">
            {label}
          </p>
        </div>

        <div className="flex items-center justify-between text-xs font-semibold text-[#0B2559]/75 pt-2 border-t border-[#0B2559]/15">
          <span>{count > 0 ? `${count} saved` : 'Private by default'}</span>
          <span className="group-hover:translate-x-0.5 transition-transform">Open →</span>
        </div>
      </div>
    </button>
  )
}
