import type { Context, Next } from 'hono'
import { signJwt, verifyJwt } from './crypto'

export interface WorkerBindings extends Env {
  JWT_SECRET?: string
  MEDIA_SIGNING_SECRET?: string
  FRONTEND_URL?: string
}

export interface ProfileRow {
  id: string
  username: string
  display_name: string
  email: string | null
  avatar_path: string | null
  bio: string
  friends_only_sharing: number
  created_at: string
  updated_at: string
}

export type AppContext = {
  Bindings: WorkerBindings
  Variables: {
    user: ProfileRow
  }
}

export class ApiError extends Error {
  status: number
  code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

export const nowIso = (): string => new Date().toISOString()

export const USERNAME_RE = /^[a-z0-9_]{3,24}$/
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const RESERVED_USERNAMES = new Set([
  'admin', 'administrator', 'anonymous', 'api', 'auth', 'dashboard', 'deardiary',
  'explore', 'feed', 'friends', 'help', 'invite', 'login', 'logout', 'me',
  'notifications', 'opinions', 'pages', 'privacy', 'profile', 'register',
  'root', 'settings', 'shared', 'stories', 'story', 'support', 'system',
  'terms', 'weekly',
])

export const ALLOWED_NOTE_COLORS = new Set([
  '#B8FFF7', '#C4FFF9', '#FFF4A3', '#FFD6E0', '#D9F99D', '#E0E7FF', '#FFE4B5', '#FFFFFF',
])

export const ALLOWED_PAPER_COLORS = new Set([
  '#3FA2FF', '#227DFF', '#5CB4FF', '#7CC4FA', '#FFF9E6', '#E0F2FE',
])

export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase()
}

export function validateUsernameFormat(raw: string): { ok: boolean; username: string; reason: string | null } {
  const username = normalizeUsername(raw)
  if (username.length < 3 || username.length > 24) {
    return { ok: false, username, reason: 'Username must be between 3 and 24 characters.' }
  }
  if (!USERNAME_RE.test(username)) {
    return {
      ok: false,
      username,
      reason: 'Username can only contain lowercase letters, numbers, and underscores.',
    }
  }
  if (RESERVED_USERNAMES.has(username)) {
    return { ok: false, username, reason: 'This username is reserved.' }
  }
  return { ok: true, username, reason: null }
}

export function validateEmailFormat(raw: string): string | null {
  const clean = raw.trim().toLowerCase()
  if (!EMAIL_RE.test(clean)) return null
  const domain = clean.split('@')[1] || ''
  if (domain.endsWith('.local') || domain.endsWith('.localhost') || !domain.includes('.')) {
    return null
  }
  return clean
}

export function getJwtSecret(env: WorkerBindings): string {
  if (!env.JWT_SECRET) {
    throw new ApiError(
      500,
      'missing_secret',
      'JWT_SECRET is not configured. Set it via `npx wrangler secret put JWT_SECRET`.',
    )
  }
  return env.JWT_SECRET
}

export function getMediaSecret(env: WorkerBindings): string {
  return env.MEDIA_SIGNING_SECRET || `${getJwtSecret(env)}:media`
}

export function mediaTtlSeconds(env: WorkerBindings): number {
  const n = Number(env.MEDIA_URL_TTL_SECONDS || '300')
  return Number.isFinite(n) && n > 0 ? Math.min(n, 3600) : 300
}

export function maxUploadBytes(env: WorkerBindings): number {
  const mb = Number(env.MAX_UPLOAD_SIZE_MB || '10')
  return (Number.isFinite(mb) && mb > 0 ? mb : 10) * 1024 * 1024
}

export function detectImageType(bytes: Uint8Array): { ext: string; mime: string } | null {
  if (bytes.length < 12) return null
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: '.jpg', mime: 'image/jpeg' }
  }
  if (
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return { ext: '.png', mime: 'image/png' }
  }
  if (
    bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 &&
    bytes[3] === 0x38 && (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61
  ) {
    return { ext: '.gif', mime: 'image/gif' }
  }
  if (
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return { ext: '.webp', mime: 'image/webp' }
  }
  return null
}

export async function validateImageFile(
  file: File,
  env: WorkerBindings,
): Promise<{ bytes: Uint8Array; ext: string; mime: string; originalFilename: string }> {
  const maxBytes = maxUploadBytes(env)
  if (file.size <= 0) throw new ApiError(400, 'empty_file', 'Uploaded file is empty.')
  if (file.size > maxBytes) {
    throw new ApiError(
      400,
      'file_too_large',
      `Image exceeds maximum allowed size of ${env.MAX_UPLOAD_SIZE_MB || '10'} MB.`,
    )
  }
  const bytes = new Uint8Array(await file.arrayBuffer())
  const detected = detectImageType(bytes)
  if (!detected) {
    throw new ApiError(400, 'invalid_image_type', 'Only valid JPEG, PNG, WebP, or GIF images are allowed.')
  }
  if (file.type && file.type !== 'application/octet-stream') {
    const norm = file.type === 'image/jpg' ? 'image/jpeg' : file.type
    if (norm !== detected.mime) {
      throw new ApiError(400, 'mime_mismatch', 'Image content does not match the declared file type.')
    }
  }
  return {
    bytes,
    ext: detected.ext,
    mime: detected.mime,
    originalFilename: (file.name || 'image').slice(0, 200),
  }
}

export async function signMediaUrl(
  env: WorkerBindings,
  params: { storagePath: string; viewerId: string | null; contentType: string; contentId: string },
): Promise<string> {
  const { token } = await signJwt(
    {
      path: params.storagePath,
      viewer: params.viewerId,
      ctype: params.contentType,
      cid: params.contentId,
      type: 'media',
    },
    getMediaSecret(env),
    mediaTtlSeconds(env),
  )
  return `/api/v1/uploads/media?token=${encodeURIComponent(token)}`
}

export async function requireAuth(c: Context<AppContext>, next: Next) {
  const auth = c.req.header('Authorization') || ''
  if (!auth.toLowerCase().startsWith('bearer ')) {
    throw new ApiError(401, 'unauthorized', 'Authentication token missing.')
  }
  const token = auth.slice(7).trim()
  if (!token) throw new ApiError(401, 'unauthorized', 'Authentication token missing.')

  const payload = await verifyJwt(token, getJwtSecret(c.env), 'access')
  if (!payload || typeof payload.sub !== 'string') {
    throw new ApiError(401, 'unauthorized', 'Invalid or expired authentication token.')
  }
  const user = await c.env.DB.prepare('SELECT * FROM profiles WHERE id = ?')
    .bind(payload.sub)
    .first<ProfileRow>()
  if (!user) throw new ApiError(401, 'unauthorized', 'Account not found.')

  c.set('user', user)
  await next()
}

export async function serializeMe(env: WorkerBindings, user: ProfileRow) {
  const avatar_url = user.avatar_path
    ? await signMediaUrl(env, {
        storagePath: user.avatar_path,
        viewerId: user.id,
        contentType: 'avatar',
        contentId: user.id,
      })
    : null
  return {
    id: user.id,
    username: user.username,
    display_name: user.display_name,
    email: user.email,
    avatar_url,
    bio: user.bio,
    friends_only_sharing: Boolean(user.friends_only_sharing),
    created_at: user.created_at,
  }
}

export async function getFriendIds(db: D1Database, userId: string): Promise<Set<string>> {
  const rows = await db
    .prepare('SELECT friend_id FROM friendships WHERE user_id = ?')
    .bind(userId)
    .all<{ friend_id: string }>()
  return new Set(rows.results.map((r) => r.friend_id))
}

export async function areFriends(db: D1Database, a: string, b: string): Promise<boolean> {
  if (a === b) return false
  const row = await db
    .prepare('SELECT id FROM friendships WHERE user_id = ? AND friend_id = ?')
    .bind(a, b)
    .first<{ id: string }>()
  return row !== null
}

export async function hasActiveShare(
  db: D1Database,
  contentType: string,
  contentId: string,
  userId: string | null,
): Promise<boolean> {
  if (!userId) return false
  const row = await db
    .prepare(
      'SELECT id FROM content_shares WHERE content_type = ? AND content_id = ? AND recipient_id = ? AND revoked_at IS NULL',
    )
    .bind(contentType, contentId, userId)
    .first<{ id: string }>()
  return row !== null
}

export async function countActiveShares(
  db: D1Database,
  contentType: string,
  contentId: string,
): Promise<number> {
  const row = await db
    .prepare(
      'SELECT COUNT(*) AS cnt FROM content_shares WHERE content_type = ? AND content_id = ? AND revoked_at IS NULL',
    )
    .bind(contentType, contentId)
    .first<{ cnt: number }>()
  return Number(row?.cnt || 0)
}

export async function canViewStory(
  db: D1Database,
  story: { id: string; author_id: string; status: string; visibility: string },
  viewerId: string | null,
): Promise<boolean> {
  if (viewerId && story.author_id === viewerId) return true
  if (story.status === 'published' && story.visibility === 'public') return true
  return hasActiveShare(db, 'story', story.id, viewerId)
}

export async function canViewPage(
  db: D1Database,
  page: { id: string; author_id: string; status: string; visibility: string },
  viewerId: string | null,
): Promise<boolean> {
  if (viewerId && page.author_id === viewerId) return true
  if (page.status === 'published' && page.visibility === 'public') return true
  return hasActiveShare(db, 'page', page.id, viewerId)
}

export async function getReactionSummaries(
  db: D1Database,
  contentType: 'opinion' | 'weekly_thought',
  contentIds: string[],
  viewerId: string,
): Promise<Map<string, { counts: { resonate: number; insightful: number; heart: number }; my_reactions: string[] }>> {
  const map = new Map<
    string,
    { counts: { resonate: number; insightful: number; heart: number }; my_reactions: string[] }
  >()
  for (const cid of contentIds) {
    map.set(cid, { counts: { resonate: 0, insightful: 0, heart: 0 }, my_reactions: [] })
  }
  if (contentIds.length === 0) return map

  const placeholders = contentIds.map(() => '?').join(',')
  const rows = await db
    .prepare(
      `SELECT content_id, reaction, user_id FROM content_reactions WHERE content_type = ? AND content_id IN (${placeholders})`,
    )
    .bind(contentType, ...contentIds)
    .all<{ content_id: string; reaction: 'resonate' | 'insightful' | 'heart'; user_id: string }>()

  for (const row of rows.results) {
    const entry = map.get(row.content_id)
    if (!entry) continue
    if (row.reaction in entry.counts) entry.counts[row.reaction] += 1
    if (row.user_id === viewerId && !entry.my_reactions.includes(row.reaction)) {
      entry.my_reactions.push(row.reaction)
    }
  }
  return map
}

export async function serializeNote(params: {
  env: WorkerBindings
  item: {
    id: string
    author_id: string
    title: string
    content: string
    note_color: string
    week_label?: string | null
    status: string
    visibility: string
    published_at: string | null
    created_at: string
    updated_at: string
  }
  contentType: 'opinion' | 'weekly_thought'
  author: { id: string; username: string; display_name: string; avatar_path: string | null }
  viewerId: string
  friendIds: Set<string>
  sharedDirectly?: boolean
  shareCount?: number
  reactions?: { counts: { resonate: number; insightful: number; heart: number }; my_reactions: string[] }
}) {
  const { env, item, contentType, author, viewerId, friendIds, sharedDirectly = false, shareCount = 0 } = params
  const isOwner = item.author_id === viewerId
  const isFriend = !isOwner && friendIds.has(item.author_id)
  const reveal = isOwner || isFriend || (sharedDirectly && item.status !== 'published')

  const authorStatus = isOwner
    ? 'you'
    : isFriend
      ? 'friend'
      : sharedDirectly && item.status !== 'published'
        ? 'shared_by'
        : 'anonymous'

  const base: Record<string, unknown> = {
    id: item.id,
    content_type: contentType,
    title: item.title,
    content: item.content,
    note_color: item.note_color,
    status: item.status,
    visibility: item.visibility,
    published_at: item.published_at,
    created_at: item.created_at,
    updated_at: item.updated_at,
    is_owner: isOwner,
    author_status: authorStatus,
    author_display: reveal ? `@${author.username}` : 'Anonymous',
    author_username: reveal ? author.username : null,
    author_display_name: reveal ? author.display_name : null,
    author_avatar_url:
      reveal && author.avatar_path
        ? await signMediaUrl(env, {
            storagePath: author.avatar_path,
            viewerId,
            contentType: 'avatar',
            contentId: author.id,
          })
        : null,
    reactions: params.reactions || {
      counts: { resonate: 0, insightful: 0, heart: 0 },
      my_reactions: [],
    },
  }
  if (isOwner) base.share_count = shareCount
  if (contentType === 'weekly_thought') base.week_label = item.week_label ?? null
  return base
}

export async function readJsonBody<T extends Record<string, unknown>>(c: Context): Promise<T> {
  try {
    const parsed = await c.req.json<T>()
    if (!parsed || typeof parsed !== 'object') {
      throw new ApiError(400, 'invalid_json', 'Request body must be a JSON object.')
    }
    return parsed
  } catch (err) {
    if (err instanceof ApiError) throw err
    throw new ApiError(400, 'invalid_json', 'Invalid JSON body.')
  }
}

export function cleanTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const out: string[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const t = item.trim().replace(/^#+/, '').toLowerCase().slice(0, 30)
    if (t && !seen.has(t)) {
      seen.add(t)
      out.push(t)
      if (out.length >= 12) break
    }
  }
  return out
}

export function safeJsonParseTags(raw: string | null): string[] {
  if (!raw) return []
  try {
    const v = JSON.parse(raw)
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

export function isoWeekLabel(d = new Date()): string {
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
  const dayNum = date.getUTCDay() || 7
  date.setUTCDate(date.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1))
  const weekNo = Math.ceil((((date.getTime() - yearStart.getTime()) / 86400000) + 1) / 7)
  return `Week ${weekNo}, ${date.getUTCFullYear()}`
}
