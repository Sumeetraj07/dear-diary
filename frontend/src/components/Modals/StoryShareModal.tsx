import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Copy, Download, Instagram, Share2, X } from 'lucide-react'
import type { OpinionItem } from '../../types'
import { useToast } from '../../context/ToastContext'

type StoryTheme = 'blue' | 'yellow' | 'night'
type StoryFormat = 'story' | 'post' | 'square'

const FORMAT_META: Record<StoryFormat, { label: string; w: number; h: number; aspectClass: string }> = {
  story: { label: 'Story 9:16', w: 1080, h: 1920, aspectClass: 'aspect-[9/16]' },
  post: { label: 'Post 4:5', w: 1080, h: 1350, aspectClass: 'aspect-[4/5]' },
  square: { label: 'Square 1:1', w: 1080, h: 1080, aspectClass: 'aspect-square' },
}

interface StoryShareModalProps {
  open: boolean
  item: OpinionItem | null
  onClose: () => void
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const paragraphs = text.split(/\r?\n/)
  const lines: string[] = []
  for (const para of paragraphs) {
    if (!para.trim()) {
      if (lines.length > 0 && lines.length < maxLines) lines.push('')
      continue
    }
    const words = para.split(/\s+/)
    let current = ''
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate
      } else {
        if (current) {
          lines.push(current)
          if (lines.length >= maxLines) break
        }
        // Handle extremely long single words gracefully
        if (ctx.measureText(word).width > maxWidth) {
          let chunk = ''
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width <= maxWidth) chunk += ch
            else {
              lines.push(chunk)
              chunk = ch
              if (lines.length >= maxLines) break
            }
          }
          current = chunk
        } else {
          current = word
        }
      }
      if (lines.length >= maxLines) break
    }
    if (current && lines.length < maxLines) lines.push(current)
    if (lines.length >= maxLines) break
  }
  if (lines.length === maxLines && text.length > lines.join(' ').length) {
    lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*$/, '') + '…'
  }
  return lines
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  let trimmed = text
  while (trimmed.length > 0 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1)
  }
  return `${trimmed.trimEnd()}…`
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = url
  })
}

async function renderStoryCanvas(
  canvas: HTMLCanvasElement,
  item: OpinionItem,
  theme: StoryTheme,
  format: StoryFormat,
): Promise<void> {
  const { w: W, h: H } = FORMAT_META[format]
  const isCompact = format !== 'story'
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  if (document.fonts?.ready) {
    await document.fonts.ready
  }

  // 1. Background
  if (theme === 'blue') {
    const grad = ctx.createLinearGradient(0, 0, W, H)
    grad.addColorStop(0, '#227DFF')
    grad.addColorStop(1, '#0D4299')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, W, H)
    ctx.fillStyle = 'rgba(247, 254, 83, 0.14)'
    for (let x = 40; x < W; x += 64) {
      for (let y = 40; y < H; y += 64) {
        ctx.beginPath()
        ctx.arc(x, y, 2.6, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  } else if (theme === 'yellow') {
    ctx.fillStyle = '#F7FE53'
    ctx.fillRect(0, 0, W, H)
    ctx.fillStyle = 'rgba(17, 24, 39, 0.08)'
    for (let x = 36; x < W; x += 56) {
      for (let y = 36; y < H; y += 56) {
        ctx.beginPath()
        ctx.arc(x, y, 2.5, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  } else {
    const grad = ctx.createLinearGradient(0, 0, W, H)
    grad.addColorStop(0, '#0B2559')
    grad.addColorStop(1, '#111827')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, W, H)
    ctx.fillStyle = 'rgba(184, 255, 247, 0.12)'
    for (let x = 44; x < W; x += 72) {
      for (let y = 44; y < H; y += 72) {
        ctx.beginPath()
        ctx.arc(x, y, 2.2, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }

  // 2. Top pill header
  const pillW = isCompact ? 380 : 460
  const pillH = isCompact ? 70 : 92
  const pillX = (W - pillW) / 2
  const pillY = format === 'square' ? 38 : format === 'post' ? 68 : 185
  ctx.fillStyle = theme === 'yellow' ? '#227DFF' : '#F7FE53'
  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, isCompact ? 20 : 24)
  ctx.fill()
  ctx.lineWidth = 5
  ctx.strokeStyle = '#0B2559'
  ctx.stroke()

  ctx.fillStyle = theme === 'yellow' ? '#F7FE53' : '#0B2559'
  ctx.font = `700 ${isCompact ? 38 : 44}px "Caveat", cursive`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(
    item.content_type === 'weekly_thought' ? 'Weekly Thought' : 'Opinion Wall',
    W / 2,
    pillY + pillH / 2 + 2,
  )

  // 3. Measure & layout sticky note card
  const firstImgUrl = item.images && item.images.length > 0 ? item.images[0].url : null
  const hasSong = Boolean(item.song && item.song.title)
  const [attachedImg, songCoverImg] = await Promise.all([
    firstImgUrl ? loadImage(firstImgUrl) : Promise.resolve(null),
    hasSong && item.song?.cover_url ? loadImage(item.song.cover_url) : Promise.resolve(null),
  ])

  const cardW = format === 'square' ? 920 : 880
  const cardX = (W - cardW) / 2
  const padX = isCompact ? 56 : 72
  const innerW = cardW - padX * 2

  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  const titleFontSize = format === 'square' ? 60 : 72
  const titleLineH = format === 'square' ? 68 : 80
  ctx.font = `700 ${titleFontSize}px "Caveat", cursive`
  const titleLines = wrapText(ctx, item.title, innerW, format === 'square' ? 2 : 3)

  const bodyFontSize =
    format === 'square'
      ? item.content.length > 260 ? 28 : 34
      : item.content.length > 360 ? 32 : item.content.length > 180 ? 36 : 42
  const bodyLineH = Math.round(bodyFontSize * 1.42)
  ctx.font = `500 ${bodyFontSize}px "Plus Jakarta Sans", sans-serif`
  const maxBodyLines =
    format === 'square'
      ? attachedImg && hasSong ? 3 : attachedImg ? 4 : hasSong ? 5 : 7
      : format === 'post'
        ? attachedImg && hasSong ? 4 : attachedImg ? 6 : hasSong ? 8 : 10
        : attachedImg && hasSong ? 6 : attachedImg ? 8 : hasSong ? 11 : 13
  const bodyLines = wrapText(ctx, item.content, innerW, maxBodyLines)

  const imgBoxH = attachedImg ? (format === 'square' ? 240 : format === 'post' ? 300 : 380) : 0
  const songPillH = hasSong ? (format === 'square' ? 104 : 118) : 0
  const extraCount = item.images && item.images.length > 1 ? item.images.length - 1 : 0
  const titleBlockH = titleLines.length * titleLineH
  const bodyBlockH = bodyLines.length * bodyLineH
  const footerSpace = format === 'square' ? 115 : format === 'post' ? 150 : 255
  const topAreaBottom = pillY + pillH + (isCompact ? 34 : 50)
  const maxCardH = H - topAreaBottom - footerSpace
  const cardH = Math.min(
    maxCardH,
    Math.max(
      format === 'square' ? 480 : 560,
      90 +
        titleBlockH +
        24 +
        bodyBlockH +
        (attachedImg ? imgBoxH + 34 : 0) +
        (hasSong ? songPillH + 32 : 0) +
        118,
    ),
  )
  const availH = H - topAreaBottom - footerSpace
  const cardY = Math.round(topAreaBottom + (availH - cardH) / 2)

  // Hard offset shadow
  ctx.fillStyle = theme === 'yellow' ? 'rgba(11, 37, 89, 0.28)' : 'rgba(0, 0, 0, 0.32)'
  drawRoundedRect(ctx, cardX + 20, cardY + 20, cardW, cardH, 24)
  ctx.fill()

  // Sticky note surface
  ctx.fillStyle = item.note_color || '#B8FFF7'
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 24)
  ctx.fill()
  ctx.lineWidth = 6
  ctx.strokeStyle = '#0B2559'
  ctx.stroke()

  // Rotated tape strip on top
  ctx.save()
  ctx.translate(W / 2, cardY)
  ctx.rotate(-0.03)
  ctx.fillStyle = 'rgba(250, 249, 138, 0.92)'
  drawRoundedRect(ctx, -110, -24, 220, 48, 6)
  ctx.fill()
  ctx.lineWidth = 3
  ctx.strokeStyle = 'rgba(11, 37, 89, 0.35)'
  ctx.stroke()
  ctx.restore()

  // Heading
  let cursorY = cardY + 84
  ctx.fillStyle = '#111827'
  ctx.font = '700 72px "Caveat", cursive'
  for (const line of titleLines) {
    ctx.fillText(line, cardX + padX, cursorY)
    cursorY += 80
  }

  // Body
  cursorY += 24
  ctx.fillStyle = '#1F2937'
  ctx.font = `500 ${bodyFontSize}px "Plus Jakarta Sans", sans-serif`
  for (const line of bodyLines) {
    ctx.fillText(line, cardX + padX, cursorY)
    cursorY += bodyLineH
  }

  // First attached image cleanly framed (cover crop)
  if (attachedImg) {
    cursorY += 32
    const imgX = cardX + padX
    const imgY = cursorY
    const imgW = innerW
    const ratio = attachedImg.width / attachedImg.height
    const boxRatio = imgW / imgBoxH
    let sx = 0
    let sy = 0
    let sw = attachedImg.width
    let sh = attachedImg.height
    if (ratio > boxRatio) {
      sw = attachedImg.height * boxRatio
      sx = (attachedImg.width - sw) / 2
    } else {
      sh = attachedImg.width / boxRatio
      sy = (attachedImg.height - sh) / 2
    }
    ctx.save()
    drawRoundedRect(ctx, imgX, imgY, imgW, imgBoxH, 16)
    ctx.clip()
    ctx.drawImage(attachedImg, sx, sy, sw, sh, imgX, imgY, imgW, imgBoxH)
    ctx.restore()
    ctx.lineWidth = 4
    ctx.strokeStyle = 'rgba(11, 37, 89, 0.35)'
    drawRoundedRect(ctx, imgX, imgY, imgW, imgBoxH, 16)
    ctx.stroke()

    if (extraCount > 0) {
      ctx.fillStyle = 'rgba(11, 37, 89, 0.85)'
      drawRoundedRect(ctx, imgX + imgW - 108, imgY + imgBoxH - 54, 94, 40, 20)
      ctx.fill()
      ctx.fillStyle = '#FFFFFF'
      ctx.font = '700 24px "Plus Jakarta Sans", sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(`+${extraCount}`, imgX + imgW - 61, imgY + imgBoxH - 34)
      ctx.textAlign = 'left'
      ctx.textBaseline = 'top'
    }
    cursorY += imgBoxH
  }

  // Divider + Attribution strictly matching viewer's authorized label
  const footY = cardY + cardH - 94

  // Spotify / Instagram-style Music Sticker Pill
  if (hasSong && item.song) {
    const pillMarginTop = attachedImg ? 26 : 30
    const maxPillY = footY - songPillH - 22
    const spX = cardX + padX
    const spY = Math.min(cursorY + pillMarginTop, maxPillY)
    const spW = innerW
    const spH = songPillH

    // Pill container
    ctx.save()
    ctx.fillStyle = '#111827'
    drawRoundedRect(ctx, spX, spY, spW, spH, 20)
    ctx.fill()
    ctx.lineWidth = 3
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)'
    ctx.stroke()

    // Album art square (or clean vector fallback so canvas never taints)
    const artSize = 82
    const artX = spX + 18
    const artY = spY + Math.round((spH - artSize) / 2)
    if (songCoverImg) {
      ctx.save()
      drawRoundedRect(ctx, artX, artY, artSize, artSize, 12)
      ctx.clip()
      const aRatio = songCoverImg.width / songCoverImg.height
      let asx = 0
      let asy = 0
      let asw = songCoverImg.width
      let ash = songCoverImg.height
      if (aRatio > 1) {
        asw = songCoverImg.height
        asx = (songCoverImg.width - asw) / 2
      } else {
        ash = songCoverImg.width
        asy = (songCoverImg.height - ash) / 2
      }
      ctx.drawImage(songCoverImg, asx, asy, asw, ash, artX, artY, artSize, artSize)
      ctx.restore()
    } else {
      ctx.fillStyle = '#227DFF'
      drawRoundedRect(ctx, artX, artY, artSize, artSize, 12)
      ctx.fill()
      ctx.fillStyle = '#F7FE53'
      ctx.font = '700 44px "Plus Jakarta Sans", sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('♪', artX + artSize / 2, artY + artSize / 2 + 2)
    }

    // Track title & artist
    const textX = artX + artSize + 22
    const textMaxW = spW - (artSize + 18 + 22 + 78)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'

    ctx.fillStyle = '#FFFFFF'
    ctx.font = '700 28px "Plus Jakarta Sans", sans-serif'
    const safeTitle = truncateText(ctx, item.song.title, textMaxW)
    const hasArtist = Boolean(item.song.artist && item.song.artist.trim())
    ctx.fillText(safeTitle, textX, hasArtist ? spY + spH / 2 - 15 : spY + spH / 2)

    if (hasArtist) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)'
      ctx.font = '500 22px "Plus Jakarta Sans", sans-serif'
      const safeArtist = truncateText(ctx, item.song.artist!.trim(), textMaxW)
      ctx.fillText(safeArtist, textX, spY + spH / 2 + 19)
    }

    // 3 subtle #F7FE53 equalizer bars on the right
    const eqBaseX = spX + spW - 52
    const eqCenterY = spY + spH / 2
    const barHeights = [20, 34, 24]
    ctx.fillStyle = '#F7FE53'
    barHeights.forEach((bh, idx) => {
      const bx = eqBaseX + idx * 12
      const by = eqCenterY - bh / 2
      drawRoundedRect(ctx, bx, by, 7, bh, 3.5)
      ctx.fill()
    })

    ctx.restore()
  }

  ctx.strokeStyle = 'rgba(11, 37, 89, 0.2)'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(cardX + padX, footY)
  ctx.lineTo(cardX + cardW - padX, footY)
  ctx.stroke()

  const authorLabel =
    item.author_status === 'anonymous' || item.completely_anonymous
      ? 'Anonymous'
      : item.author_status === 'friend'
        ? `${item.author_display} · Friend`
        : item.author_display

  ctx.fillStyle = '#0B2559'
  ctx.font = '700 32px "Plus Jakarta Sans", sans-serif'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(authorLabel, cardX + padX, footY + 46)

  if (item.week_label) {
    ctx.fillStyle = '#374151'
    ctx.font = '600 28px "Plus Jakarta Sans", sans-serif'
    ctx.textAlign = 'right'
    ctx.fillText(item.week_label, cardX + cardW - padX, footY + 46)
  }

  // 4. Dear Diary Branding Footer
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = theme === 'yellow' ? '#227DFF' : '#F7FE53'
  if (format === 'square') {
    ctx.font = '700 50px "Caveat", cursive'
    ctx.fillText('Dear Diary', W / 2, H - 62)
    ctx.fillStyle = theme === 'yellow' ? '#9A2B00' : 'rgba(255, 255, 255, 0.85)'
    ctx.font = '600 24px "Caveat", cursive'
    ctx.fillText('Prima che diventi un ricordo.', W / 2, H - 24)
  } else if (format === 'post') {
    ctx.font = '700 56px "Caveat", cursive'
    ctx.fillText('Dear Diary', W / 2, H - 96)
    ctx.fillStyle = theme === 'yellow' ? '#9A2B00' : 'rgba(255, 255, 255, 0.9)'
    ctx.font = '600 28px "Caveat", cursive'
    ctx.fillText('Prima che diventi un ricordo.', W / 2, H - 46)
  } else {
    ctx.font = '700 68px "Caveat", cursive'
    ctx.fillText('Dear Diary', W / 2, H - 205)

    ctx.fillStyle = theme === 'yellow' ? '#9A2B00' : 'rgba(255, 255, 255, 0.92)'
    ctx.font = '600 34px "Caveat", cursive'
    ctx.fillText('Prima che diventi un ricordo.', W / 2, H - 140)

    ctx.fillStyle = theme === 'yellow' ? 'rgba(17, 24, 39, 0.7)' : 'rgba(255, 255, 255, 0.65)'
    ctx.font = '500 24px "Plus Jakarta Sans", sans-serif'
    ctx.fillText(window.location.host || 'dear-diary', W / 2, H - 88)
  }
}

export function StoryShareModal({ open, item, onClose }: StoryShareModalProps) {
  const { showToast } = useToast()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [theme, setTheme] = useState<StoryTheme>('blue')
  const [format, setFormat] = useState<StoryFormat>('story')
  const [rendering, setRendering] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!open || !item || !canvasRef.current) return
    let cancelled = false
    setRendering(true)
    renderStoryCanvas(canvasRef.current, item, theme, format)
      .catch(() => {
        // ignore rendering errors
      })
      .finally(() => {
        if (!cancelled) setRendering(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, item, theme, format])

  useEffect(() => {
    if (!open) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prevOverflow
    }
  }, [open])

  if (!open || !item) return null

  const getPngFile = async (): Promise<File | null> => {
    if (!canvasRef.current) return null
    return new Promise((resolve) => {
      canvasRef.current!.toBlob((blob) => {
        if (!blob) return resolve(null)
        const slug = item.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 32)
        resolve(new File([blob], `dear-diary-${slug || 'story'}.png`, { type: 'image/png' }))
      }, 'image/png')
    })
  }

  const handleDownload = async () => {
    const file = await getPngFile()
    if (!file) return
    const url = URL.createObjectURL(file)
    const a = document.createElement('a')
    a.href = url
    a.download = file.name
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
    showToast('Story image downloaded — upload it straight to Instagram Stories!', 'success')
  }

  const handleNativeShare = async () => {
    const file = await getPngFile()
    if (!file) return
    const shareText = `"${item.title}" — ${item.content}\n\nvia Dear Diary · ${window.location.origin}/opinions/feed`
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: item.title,
          text: shareText,
        })
        return
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return
      }
    }
    await handleDownload()
    showToast('Browser does not support direct Story sharing — PNG downloaded instead!', 'info')
  }

  const handleCopyText = async () => {
    const authorLabel =
      item.author_status === 'anonymous' || item.completely_anonymous
        ? 'Anonymous'
        : item.author_display
    const text = `"${item.title}"\n${item.content}\n— ${authorLabel} on Dear Diary\n${window.location.origin}/opinions/feed`
    await navigator.clipboard.writeText(text)
    setCopied(true)
    showToast('Copied text & link!', 'success')
    window.setTimeout(() => setCopied(false), 2000)
  }

  const activeFormat = FORMAT_META[format]

  return createPortal(
    <div
      className="fixed inset-0 z-[85] h-[100dvh] w-screen flex items-center justify-center p-2.5 sm:p-4 bg-[#0B2559]/70 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Share to Instagram Story"
      onClick={onClose}
    >
      <div
        className="animate-dd-paper dd-paper-card w-full max-w-2xl p-4 sm:p-6 max-h-[92dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 mb-3 sm:mb-4">
          <div>
            <p className="text-[11px] sm:text-xs font-bold uppercase tracking-wide text-[#227DFF] flex items-center gap-1.5">
              <Instagram className="w-3.5 h-3.5" /> Social Share Card ({activeFormat.label})
            </p>
            <h3 className="font-hand text-2xl sm:text-4xl font-bold text-[#111827] leading-none mt-0.5 sm:mt-1">
              Share this note
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share card modal"
            className="rounded-lg border-2 border-[#111827] p-1 hover:bg-[#F3F4F6] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 sm:gap-5 items-center">
          {/* Responsive live preview — scales smoothly to fit phone view */}
          <div className="sm:col-span-6 flex justify-center">
            <div
              className={`relative rounded-xl overflow-hidden border-2 border-[#0B2559] shadow-[5px_5px_0px_rgba(11,37,89,0.22)] bg-[#227DFF] ${activeFormat.aspectClass} ${
                format === 'story'
                  ? 'h-[34svh] sm:h-auto sm:w-[260px]'
                  : format === 'post'
                    ? 'h-[32svh] sm:h-auto sm:w-[270px]'
                    : 'h-[28svh] sm:h-auto sm:w-[270px]'
              } max-w-full w-auto`}
            >
              <canvas ref={canvasRef} className="w-full h-full block object-contain" />
              {rendering && (
                <div className="absolute inset-0 bg-[#0B2559]/35 flex items-center justify-center text-xs font-bold text-white">
                  Rendering card...
                </div>
              )}
            </div>
          </div>

          {/* Controls */}
          <div className="sm:col-span-6 space-y-3 sm:space-y-4">
            <div>
              <p className="text-[11px] sm:text-xs font-bold uppercase tracking-wide text-[#374151] mb-1.5">
                Card size
              </p>
              <div className="flex gap-1.5">
                {(['story', 'post', 'square'] as const).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFormat(key)}
                    className={`flex-1 rounded-lg border-2 py-1.5 text-[11px] font-bold cursor-pointer transition-colors ${
                      format === key
                        ? 'bg-[#0B2559] text-[#F7FE53] border-[#0B2559]'
                        : 'bg-white text-[#111827] border-[#0B2559]/30 hover:bg-[#E0F2FE]'
                    }`}
                  >
                    {FORMAT_META[key].label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="text-[11px] sm:text-xs font-bold uppercase tracking-wide text-[#374151] mb-1.5">
                Background
              </p>
              <div className="flex gap-2">
                {[
                  { key: 'blue' as const, label: 'Blue', cls: 'bg-[#227DFF] text-white' },
                  { key: 'yellow' as const, label: 'Yellow', cls: 'bg-[#F7FE53] text-[#111827]' },
                  { key: 'night' as const, label: 'Night', cls: 'bg-[#0B2559] text-white' },
                ].map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setTheme(opt.key)}
                    className={`flex-1 rounded-lg border-2 py-1.5 sm:py-2 text-xs font-bold cursor-pointer transition-transform ${opt.cls} ${
                      theme === opt.key
                        ? 'border-[#111827] scale-[1.04] shadow-[2px_2px_0px_#111827]'
                        : 'border-[#0B2559]/40 opacity-85 hover:opacity-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-lg bg-[#E0F2FE] border border-[#0B2559]/30 p-2.5 sm:p-3 text-[11px] sm:text-xs text-[#1F2937] leading-relaxed">
              Exported as a crisp{' '}
              <strong>
                {activeFormat.w} × {activeFormat.h} PNG
              </strong>
              .
              {item.author_status === 'anonymous' || item.completely_anonymous
                ? ' Author stays strictly Anonymous.'
                : ` Shows ${item.author_display} as visible to you.`}
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => void handleNativeShare()}
                className="dd-btn-primary w-full py-2 sm:py-2.5 text-sm"
              >
                <Share2 className="w-4 h-4" /> Share to Story / Apps
              </button>
              <button
                type="button"
                onClick={() => void handleDownload()}
                className="dd-btn-yellow w-full py-2 sm:py-2.5 text-sm"
              >
                <Download className="w-4 h-4" /> Download PNG
              </button>
              <button
                type="button"
                onClick={() => void handleCopyText()}
                className="dd-btn-secondary w-full py-2 sm:py-2.5 text-sm"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copied ? 'Copied!' : 'Copy Text & Link'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
