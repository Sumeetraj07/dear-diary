import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'

export interface YouTubeClipPlayerHandle {
  play: () => void
  pause: () => void
  seekTo: (sec: number) => void
}

interface YTPlayerInstance {
  destroy: () => void
  playVideo: () => void
  pauseVideo: () => void
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void
  getCurrentTime: () => number
  getDuration: () => number
  getPlayerState: () => number
}

interface YTGlobal {
  Player: new (
    el: HTMLElement | string,
    opts: {
      videoId: string
      width?: string | number
      height?: string | number
      playerVars?: Record<string, string | number>
      events?: {
        onReady?: (e: { target: YTPlayerInstance }) => void
        onStateChange?: (e: { data: number; target: YTPlayerInstance }) => void
      }
    },
  ) => YTPlayerInstance
  PlayerState: { PLAYING: number; PAUSED: number; ENDED: number }
}

declare global {
  interface Window {
    YT?: YTGlobal
    onYouTubeIframeAPIReady?: () => void
  }
}

let ytApiPromise: Promise<YTGlobal> | null = null

function loadYouTubeApi(): Promise<YTGlobal> {
  if (typeof window !== 'undefined' && window.YT?.Player) {
    return Promise.resolve(window.YT)
  }
  if (ytApiPromise) return ytApiPromise
  ytApiPromise = new Promise((resolve, reject) => {
    const prevReady = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      prevReady?.()
      if (window.YT?.Player) resolve(window.YT)
      else reject(new Error('YouTube API failed to load.'))
    }
    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]')
    if (!existing) {
      const s = document.createElement('script')
      s.src = 'https://www.youtube.com/iframe_api'
      s.async = true
      s.onerror = () => reject(new Error('Could not load YouTube player script.'))
      document.head.appendChild(s)
    }
  })
  return ytApiPromise
}

interface YouTubeClipPlayerProps {
  videoId: string
  startSec: number
  endSec: number | null
  loop?: boolean
  autoPlay?: boolean
  className?: string
  onDuration?: (durationSec: number) => void
  onTime?: (currentSec: number) => void
  onPlayingChange?: (playing: boolean) => void
  onClipEnded?: () => void
}

export const YouTubeClipPlayer = forwardRef<YouTubeClipPlayerHandle, YouTubeClipPlayerProps>(
  function YouTubeClipPlayer(
    {
      videoId,
      startSec,
      endSec,
      loop = false,
      autoPlay = false,
      className = '',
      onDuration,
      onTime,
      onPlayingChange,
      onClipEnded,
    },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement>(null)
    const playerRef = useRef<YTPlayerInstance | null>(null)
    const startRef = useRef(startSec)
    const endRef = useRef(endSec)
    const loopRef = useRef(loop)
    const onDurationRef = useRef(onDuration)
    const onTimeRef = useRef(onTime)
    const onPlayingRef = useRef(onPlayingChange)
    const onEndedRef = useRef(onClipEnded)

    useEffect(() => {
      startRef.current = startSec
    }, [startSec])
    useEffect(() => {
      endRef.current = endSec
    }, [endSec])
    useEffect(() => {
      loopRef.current = loop
    }, [loop])
    useEffect(() => {
      onDurationRef.current = onDuration
      onTimeRef.current = onTime
      onPlayingRef.current = onPlayingChange
      onEndedRef.current = onClipEnded
    }, [onDuration, onTime, onPlayingChange, onClipEnded])

    useImperativeHandle(ref, () => ({
      play: () => {
        const p = playerRef.current
        if (!p) return
        const t = p.getCurrentTime?.() || 0
        if (t < startRef.current || (endRef.current !== null && t >= endRef.current - 0.3)) {
          p.seekTo(startRef.current, true)
        }
        p.playVideo()
      },
      pause: () => playerRef.current?.pauseVideo(),
      seekTo: (sec: number) => playerRef.current?.seekTo(sec, true),
    }))

    useEffect(() => {
      let cancelled = false
      let pollId: number | null = null
      const mountHost = containerRef.current
      if (!mountHost) return

      // Recreate inner div for each videoId so YouTube's DOM replacement stays isolated inside React
      mountHost.innerHTML = ''
      const targetEl = document.createElement('div')
      mountHost.appendChild(targetEl)

      loadYouTubeApi()
        .then((YT) => {
          if (cancelled) return
          playerRef.current = new YT.Player(targetEl, {
            videoId,
            width: '100%',
            height: '100%',
            playerVars: {
              controls: 1,
              rel: 0,
              modestbranding: 1,
              playsinline: 1,
              start: Math.floor(startRef.current),
              autoplay: autoPlay ? 1 : 0,
            },
            events: {
              onReady: (e) => {
                if (cancelled) return
                const dur = e.target.getDuration?.()
                if (Number.isFinite(dur) && dur > 1) {
                  onDurationRef.current?.(Math.round(dur))
                }
                if (autoPlay) {
                  e.target.seekTo(startRef.current, true)
                  e.target.playVideo()
                }
              },
              onStateChange: (e) => {
                if (cancelled) return
                const isPlaying = e.data === YT.PlayerState.PLAYING
                onPlayingRef.current?.(isPlaying)
                if (isPlaying) {
                  const dur = e.target.getDuration?.()
                  if (Number.isFinite(dur) && dur > 1) {
                    onDurationRef.current?.(Math.round(dur))
                  }
                }
                if (e.data === YT.PlayerState.ENDED) {
                  if (loopRef.current) {
                    e.target.seekTo(startRef.current, true)
                    e.target.playVideo()
                  } else {
                    onEndedRef.current?.()
                  }
                }
              },
            },
          })

          pollId = window.setInterval(() => {
            const p = playerRef.current
            if (!p || cancelled) return
            const state = p.getPlayerState?.()
            if (state === 1) {
              const t = p.getCurrentTime?.()
              if (Number.isFinite(t)) {
                onTimeRef.current?.(t)
                const end = endRef.current
                if (end !== null && t >= end) {
                  if (loopRef.current) {
                    p.seekTo(startRef.current, true)
                  } else {
                    p.pauseVideo()
                    p.seekTo(startRef.current, true)
                    onPlayingRef.current?.(false)
                    onEndedRef.current?.()
                  }
                }
              }
            }
          }, 250)
        })
        .catch(() => {
          // ignore if offline or blocked
        })

      return () => {
        cancelled = true
        if (pollId !== null) window.clearInterval(pollId)
        try {
          playerRef.current?.destroy()
        } catch {
          // ignore
        }
        playerRef.current = null
      }
    }, [videoId, autoPlay])

    return (
      <div
        className={`relative w-full aspect-video rounded-md overflow-hidden bg-black border border-white/15 ${className}`}
      >
        <div ref={containerRef} className="w-full h-full" />
      </div>
    )
  },
)
