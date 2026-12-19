import { useState } from 'react'
import { Images } from 'lucide-react'

interface PaperStackProps {
  label?: string
  count?: number
  onClick: () => void
  compact?: boolean
}

/**
 * Interactive stacked blue paper component faithfully matching Frame 3 ("Pages").
 * Built purely with HTML, CSS, and React — never static images.
 */
export function PaperStack({
  label = 'Click to add new pages to write your story ;)',
  count = 0,
  onClick,
  compact = false,
}: PaperStackProps) {
  const [hovered, setHovered] = useState(false)
  const backSheets = [7, 6, 5, 4, 3, 2, 1]

  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
      aria-label={label}
      className={`group relative block cursor-pointer focus:outline-none select-none ${
        compact
          ? 'w-[220px] h-[290px]'
          : 'w-[240px] h-[320px] sm:w-[270px] sm:h-[360px] lg:w-[295px] lg:h-[385px]'
      }`}
    >
      {/* Back cascading blue pages matching Frame 3 */}
      {backSheets.map((idx) => {
        const shiftX = hovered ? idx * 10.5 : idx * 7
        const shiftY = hovered ? idx * 9 : idx * 6.5
        const rotate = hovered ? -idx * 1.15 : 0
        return (
          <div
            key={idx}
            aria-hidden="true"
            className="absolute rounded-[5px] border-[1.5px] border-[#0B2559]/75 transition-all duration-300 ease-out"
            style={{
              width: '74%',
              height: '82%',
              right: `${shiftX}px`,
              bottom: `${shiftY}px`,
              backgroundColor: idx % 2 === 0 ? '#40A3FF' : '#3399FF',
              transform: `rotate(${rotate}deg)`,
              boxShadow: '2px 2px 0px rgba(11, 37, 89, 0.14)',
            }}
          />
        )
      })}

      {/* Top front interactive page */}
      <div
        className="absolute right-0 bottom-0 rounded-[5px] border-2 border-[#0B2559] bg-[#3FA2FF] px-5 py-7 flex flex-col items-center justify-center text-center transition-all duration-300 ease-out group-hover:-translate-y-2 group-hover:translate-x-1.5 group-hover:rotate-[1.8deg] group-active:scale-[0.97]"
        style={{
          width: '74%',
          height: '82%',
          boxShadow: hovered
            ? '8px 10px 0px rgba(11, 37, 89, 0.28)'
            : '4px 5px 0px rgba(11, 37, 89, 0.22)',
        }}
      >
        <div className="w-11 h-11 rounded-full bg-white/20 border-2 border-white/70 flex items-center justify-center mb-4">
          <Images className="w-5 h-5 text-white" />
        </div>
        <p className="text-white font-semibold text-base sm:text-lg leading-snug max-w-[175px]">
          {label}
        </p>
        {count > 0 && (
          <span className="mt-4 inline-flex items-center rounded-full bg-[#F7FE53] text-[#111827] border border-[#0B2559] px-3 py-0.5 text-xs font-bold">
            {count} {count === 1 ? 'page' : 'pages'} saved
          </span>
        )}
      </div>
    </button>
  )
}
