import { Hono } from 'hono'
import { ApiError, nowIso, requireAuth, sanitizeYoutubeId, type AppContext } from '../helpers'

export const musicRoutes = new Hono<AppContext>()

interface ITunesResult {
  trackName?: string
  artistName?: string
  collectionName?: string
  artworkUrl100?: string
  previewUrl?: string
  trackViewUrl?: string
}

interface YouTubeSearchItem {
  id?: { videoId?: string }
  snippet?: {
    title?: string
    channelTitle?: string
    thumbnails?: {
      high?: { url?: string }
      medium?: { url?: string }
      default?: { url?: string }
    }
  }
}

const YOUTUBE_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000 // 7 days

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
}

// Authenticated music search supporting:
// - YouTube Data API v3 (full songs via official embed player, D1-cached for 7 days to save quota)
// - iTunes Search API (free no-key 30s audio preview fallback)
musicRoutes.get('/search', requireAuth, async (c) => {
  const youtubeKey = (c.env.YOUTUBE_API_KEY || '').trim()
  const youtubeConfigured = Boolean(youtubeKey)
  const requested = (c.req.query('source') || '').trim().toLowerCase()
  const source: 'youtube' | 'itunes' =
    requested === 'itunes' ? 'itunes' : requested === 'youtube' ? 'youtube' : youtubeConfigured ? 'youtube' : 'itunes'

  const q = (c.req.query('q') || '').trim().slice(0, 100)
  if (!q) {
    return c.json({ items: [], source, youtube_configured: youtubeConfigured })
  }

  if (source === 'youtube') {
    if (!youtubeConfigured) {
      return c.json({
        items: [],
        source: 'youtube',
        youtube_configured: false,
        message: 'YouTube search is not configured yet. Add YOUTUBE_API_KEY to enable full-song search.',
      })
    }

    const normalizedQ = q.toLowerCase().replace(/\s+/g, ' ').trim()
    const cacheKey = `youtube:${normalizedQ}`
    const now = nowIso()

    // 1. Check D1 cache first — 0 YouTube quota used on repeated searches.
    try {
      const cached = await c.env.DB.prepare(
        `SELECT results_json FROM music_search_cache WHERE cache_key = ? AND expires_at > ?`,
      )
        .bind(cacheKey, now)
        .first<{ results_json: string }>()
      if (cached?.results_json) {
        const items = JSON.parse(cached.results_json)
        if (Array.isArray(items)) {
          return c.json({ items, source: 'youtube', youtube_configured: true, cached: true })
        }
      }
    } catch {
      // Fall through cleanly to live YouTube search if cache read fails.
    }

    const ytUrl = new URL('https://www.googleapis.com/youtube/v3/search')
    ytUrl.searchParams.set('part', 'snippet')
    ytUrl.searchParams.set('type', 'video')
    ytUrl.searchParams.set('videoCategoryId', '10')
    ytUrl.searchParams.set('videoEmbeddable', 'true')
    ytUrl.searchParams.set('maxResults', '6')
    ytUrl.searchParams.set('q', normalizedQ)
    ytUrl.searchParams.set('key', youtubeKey)

    let data: { items?: YouTubeSearchItem[]; error?: { message?: string } }
    try {
      const res = await fetch(ytUrl.toString(), {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(7000),
      })
      data = (await res.json()) as { items?: YouTubeSearchItem[]; error?: { message?: string } }
      if (!res.ok) {
        const msg = data?.error?.message || 'Could not search YouTube right now.'
        throw new ApiError(502, 'youtube_search_failed', msg.slice(0, 180))
      }
    } catch (err) {
      if (err instanceof ApiError) throw err
      throw new ApiError(502, 'youtube_search_failed', 'Could not reach YouTube search service.')
    }

    const items = (data.items || [])
      .map((r) => {
        const videoId = sanitizeYoutubeId(r.id?.videoId)
        if (!videoId || !r.snippet?.title) return null
        const thumb =
          r.snippet.thumbnails?.high?.url ||
          r.snippet.thumbnails?.medium?.url ||
          r.snippet.thumbnails?.default?.url ||
          null
        return {
          title: decodeHtmlEntities(r.snippet.title).slice(0, 140),
          artist: decodeHtmlEntities(r.snippet.channelTitle || 'YouTube').slice(0, 140),
          album: 'YouTube',
          cover_url: thumb,
          preview_url: null,
          link_url: `https://www.youtube.com/watch?v=${videoId}`,
          youtube_id: videoId,
        }
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)

    // 2. Store results in D1 cache for 7 days and clean up expired rows opportunistically.
    if (items.length > 0) {
      const expiresAt = new Date(Date.now() + YOUTUBE_CACHE_TTL_MS).toISOString()
      try {
        await c.env.DB.prepare(
          `INSERT OR REPLACE INTO music_search_cache (cache_key, source, results_json, created_at, expires_at)
           VALUES (?, 'youtube', ?, ?, ?)`,
        )
          .bind(cacheKey, JSON.stringify(items), now, expiresAt)
          .run()
        await c.env.DB.prepare(`DELETE FROM music_search_cache WHERE expires_at <= ?`).bind(now).run()
      } catch {
        // Non-fatal: still return live search results.
      }
    }

    return c.json({ items, source: 'youtube', youtube_configured: true, cached: false })
  }

  const normalizedItunesQ = q.toLowerCase().replace(/\s+/g, ' ').trim()
  const itunesCacheKey = `itunes:${normalizedItunesQ}`
  const itunesNow = nowIso()

  try {
    const cached = await c.env.DB.prepare(
      `SELECT results_json FROM music_search_cache WHERE cache_key = ? AND expires_at > ?`,
    )
      .bind(itunesCacheKey, itunesNow)
      .first<{ results_json: string }>()
    if (cached?.results_json) {
      const items = JSON.parse(cached.results_json)
      if (Array.isArray(items)) {
        return c.json({ items, source: 'itunes', youtube_configured: youtubeConfigured, cached: true })
      }
    }
  } catch {
    // Fall through to live iTunes request.
  }

  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(normalizedItunesQ)}&media=music&entity=song&limit=6`
  let data: { results?: ITunesResult[] }
  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'DearDiary/1.0 (+https://dear-diary.rajsumeet32.workers.dev)',
      },
      signal: AbortSignal.timeout(6000),
    })
    if (!res.ok) {
      throw new ApiError(502, 'music_search_failed', 'Could not search songs right now.')
    }
    data = (await res.json()) as { results?: ITunesResult[] }
  } catch (err) {
    if (err instanceof ApiError) throw err
    throw new ApiError(502, 'music_search_failed', 'Could not reach song search service.')
  }

  const items = (data.results || [])
    .filter((r) => Boolean(r.trackName))
    .map((r) => ({
      title: (r.trackName || '').slice(0, 140),
      artist: (r.artistName || '').slice(0, 140),
      album: (r.collectionName || '').slice(0, 140),
      cover_url: r.artworkUrl100 ? r.artworkUrl100.replace('100x100bb', '300x300bb') : null,
      preview_url: r.previewUrl || null,
      link_url: r.trackViewUrl || null,
      youtube_id: null,
    }))

  if (items.length > 0) {
    const expiresAt = new Date(Date.now() + YOUTUBE_CACHE_TTL_MS).toISOString()
    try {
      await c.env.DB.prepare(
        `INSERT OR REPLACE INTO music_search_cache (cache_key, source, results_json, created_at, expires_at)
         VALUES (?, 'itunes', ?, ?, ?)`,
      )
        .bind(itunesCacheKey, JSON.stringify(items), itunesNow, expiresAt)
        .run()
    } catch {
      // Non-fatal
    }
  }

  return c.json({ items, source: 'itunes', youtube_configured: youtubeConfigured, cached: false })
})
