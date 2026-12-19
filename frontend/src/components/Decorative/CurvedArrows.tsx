/**
 * Hand-drawn curved arrows faithful to the Dear Diary visual reference frames.
 * Only used to frame a section header + its blue container — never connecting frames.
 */
export function CurvedArrowLeft({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 180 260"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M172 18 C 30 -8, -18 148, 134 238"
        stroke="#374151"
        strokeWidth="2.2"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M121 224 L137 239 L116 244"
        stroke="#374151"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  )
}

export function CurvedArrowRight({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 180 220"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M8 28 C 148 -12, 198 122, 46 198"
        stroke="#374151"
        strokeWidth="2.2"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M62 185 L43 199 L65 206"
        stroke="#374151"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  )
}
