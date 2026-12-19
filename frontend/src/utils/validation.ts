export const NOTE_COLORS = [
  { label: 'Mint Aqua', hex: '#B8FFF7' },
  { label: 'Butter Yellow', hex: '#FFF4A3' },
  { label: 'Blush Rose', hex: '#FFD6E0' },
  { label: 'Soft Lime', hex: '#D9F99D' },
  { label: 'Periwinkle', hex: '#E0E7FF' },
  { label: 'Peach Cream', hex: '#FFE4B5' },
  { label: 'Crisp Paper', hex: '#FFFFFF' },
] as const

export const PAPER_COLORS = [
  { label: 'Sky Blue', hex: '#3FA2FF' },
  { label: 'Classic Blue', hex: '#227DFF' },
  { label: 'Horizon', hex: '#5CB4FF' },
  { label: 'Soft Mist', hex: '#7CC4FA' },
  { label: 'Warm Cream', hex: '#FFF9E6' },
  { label: 'Ice Paper', hex: '#E0F2FE' },
] as const

export function validateUsernameLocal(raw: string): string | null {
  const clean = raw.trim().replace(/^@+/, '').toLowerCase()
  if (clean.length < 3 || clean.length > 24) return 'Username must be 3–24 characters.'
  if (!/^[a-z0-9_]+$/.test(clean)) return 'Only lowercase letters, numbers, and underscores.'
  return null
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
