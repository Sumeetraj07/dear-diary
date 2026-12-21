import { Hono } from 'hono'
import { signJwt, verifyJwt } from '../crypto'
import { deleteMediaBlobs, getMediaBlob, putMediaBlob } from '../media_store'
import {
  ApiError,
  areFriends,
  canViewPage,
  canViewStory,
  countActiveShares,
  getMediaSecret,
  normalizeUsername,
  nowIso,
  readJsonBody,
  requireAuth,
  signMediaUrl,
  validateImageFile,
  type AppContext,
  type ProfileRow,
} from '../helpers'

export const uploadsRoutes = new Hono<AppContext>()
export const sharingRoutes = new Hono<AppContext>()
export const notificationsRoutes = new Hono<AppContext>()

// --- UPLOADS & LIVE-AUTHORIZED R2 STREAMING ---
uploadsRoutes.post('/avatar', requireAuth, async (c) => {
  const me = c.get('user')
  const form = await c.req.formData()
  const file = form.get('file')
  if (!(file instanceof File)) throw new ApiError(400, 'no_file', 'Select an image file.')
  const valid = await validateImageFile(file, c.env)
  const key = `${me.id}/avatars/${crypto.randomUUID().replace(/-/g, '')}${valid.ext}`
  await putMediaBlob(c.env.DB, key, valid.bytes, valid.mime)
  const oldKey = me.avatar_path
  await c.env.DB.prepare('UPDATE profiles SET avatar_path = ?, updated_at = ? WHERE id = ?')
    .bind(key, nowIso(), me.id)
    .run()
  if (oldKey && oldKey !== key) c.executionCtx.waitUntil(deleteMediaBlobs(c.env.DB, [oldKey]))

  return c.json({
    avatar_url: await signMediaUrl(c.env, {
      storagePath: key,
      viewerId: me.id,
      contentType: 'avatar',
      contentId: me.id,
    }),
  })
})

uploadsRoutes.get('/media', async (c) => {
  const token = c.req.query('token') || ''
  if (!token) throw new ApiError(401, 'unauthorized', 'Media token missing.')
  const payload = await verifyJwt(token, getMediaSecret(c.env), 'media')
  if (!payload) throw new ApiError(401, 'unauthorized', 'Invalid or expired media link.')

  const storagePath = String(payload.path || '')
  const viewerId = typeof payload.viewer === 'string' ? payload.viewer : null
  const ctype = String(payload.ctype || '')
  const cid = String(payload.cid || '')

  // Re-check LIVE D1 authorization so revoking a share immediately blocks R2 object reads!
  let mimeType: string | undefined
  if (ctype === 'page_image') {
    const page = await c.env.DB.prepare(
      'SELECT id, author_id, status, visibility FROM memory_pages WHERE id = ?',
    )
      .bind(cid)
      .first<{ id: string; author_id: string; status: string; visibility: string }>()
    if (!page || !(await canViewPage(c.env.DB, page, viewerId))) {
      throw new ApiError(404, 'not_found', 'Media not found.')
    }
    const img = await c.env.DB.prepare(
      'SELECT mime_type FROM page_images WHERE page_id = ? AND storage_path = ?',
    )
      .bind(cid, storagePath)
      .first<{ mime_type: string }>()
    if (!img) throw new ApiError(404, 'not_found', 'Media not found.')
    mimeType = img.mime_type
  } else if (ctype === 'story_cover') {
    const story = await c.env.DB.prepare(
      'SELECT id, author_id, status, visibility, cover_image FROM stories WHERE id = ?',
    )
      .bind(cid)
      .first<{ id: string; author_id: string; status: string; visibility: string; cover_image: string | null }>()
    if (!story || story.cover_image !== storagePath || !(await canViewStory(c.env.DB, story, viewerId))) {
      throw new ApiError(404, 'not_found', 'Media not found.')
    }
  } else if (ctype === 'note_image') {
    const img = await c.env.DB.prepare(
      'SELECT note_type, note_id, mime_type FROM note_images WHERE note_id = ? AND storage_path = ?',
    )
      .bind(cid, storagePath)
      .first<{ note_type: 'opinion' | 'weekly_thought'; note_id: string; mime_type: string }>()
    if (!img) throw new ApiError(404, 'not_found', 'Media not found.')
    const tbl = img.note_type === 'weekly_thought' ? 'weekly_thoughts' : 'opinions'
    const note = await c.env.DB.prepare(`SELECT id, author_id, status FROM ${tbl} WHERE id = ?`)
      .bind(img.note_id)
      .first<{ id: string; author_id: string; status: string }>()
    if (!note) throw new ApiError(404, 'not_found', 'Media not found.')
    const allowed =
      (viewerId && note.author_id === viewerId) ||
      (viewerId && note.status === 'published') ||
      (viewerId &&
        (await c.env.DB.prepare(
          'SELECT id FROM content_shares WHERE content_type = ? AND content_id = ? AND recipient_id = ? AND revoked_at IS NULL',
        )
          .bind(img.note_type, img.note_id, viewerId)
          .first()))
    if (!allowed) throw new ApiError(404, 'not_found', 'Media not found.')
    mimeType = img.mime_type
  } else if (ctype === 'avatar') {
    if (!viewerId) throw new ApiError(404, 'not_found', 'Media not found.')
    const prof = await c.env.DB.prepare('SELECT avatar_path FROM profiles WHERE id = ?')
      .bind(cid)
      .first<{ avatar_path: string | null }>()
    if (!prof || prof.avatar_path !== storagePath) {
      throw new ApiError(404, 'not_found', 'Media not found.')
    }
  } else {
    throw new ApiError(404, 'not_found', 'Media not found.')
  }

  const blob = await getMediaBlob(c.env.DB, storagePath)
  if (!blob) throw new ApiError(404, 'not_found', 'Media not found.')

  const headers = new Headers()
  headers.set('Content-Type', mimeType || blob.mimeType || 'application/octet-stream')
  headers.set('X-Content-Type-Options', 'nosniff')
  headers.set('Cache-Control', 'private, max-age=60')
  return new Response(blob.bytes, { status: 200, headers })
})

// --- SHARING ---
const TYPE_META = {
  story: { table: 'stories', notif: 'story_shared', label: 'story' },
  page: { table: 'memory_pages', notif: 'page_shared', label: 'memory page' },
  opinion: { table: 'opinions', notif: 'opinion_shared', label: 'opinion' },
  weekly_thought: { table: 'weekly_thoughts', notif: 'weekly_thought_shared', label: 'weekly thought' },
} as const

type ShareType = keyof typeof TYPE_META

async function loadSummary(db: D1Database, contentType: ShareType, contentId: string) {
  if (contentType === 'story') {
    const r = await db
      .prepare(
        `SELECT s.title, s.description, s.status, s.visibility,
                (SELECT COUNT(*) FROM chapters c WHERE c.story_id = s.id) AS cnt
         FROM stories s WHERE s.id = ?`,
      )
      .bind(contentId)
      .first<{ title: string; description: string; status: string; visibility: string; cnt: number }>()
    if (!r) return null
    return {
      title: r.title,
      preview: (r.description || '').slice(0, 160),
      status: r.status,
      visibility: r.visibility,
      meta: `${r.cnt} chapter${r.cnt === 1 ? '' : 's'}`,
    }
  }
  if (contentType === 'page') {
    const r = await db
      .prepare(
        `SELECT mp.title, mp.description, mp.status, mp.visibility,
                (SELECT COUNT(*) FROM page_images i WHERE i.page_id = mp.id) AS cnt
         FROM memory_pages mp WHERE mp.id = ?`,
      )
      .bind(contentId)
      .first<{ title: string; description: string; status: string; visibility: string; cnt: number }>()
    if (!r) return null
    return {
      title: r.title,
      preview: (r.description || '').slice(0, 160),
      status: r.status,
      visibility: r.visibility,
      meta: `${r.cnt} photo${r.cnt === 1 ? '' : 's'}`,
    }
  }
  const tbl = TYPE_META[contentType].table
  const r = await db
    .prepare(`SELECT title, content, status, visibility FROM ${tbl} WHERE id = ?`)
    .bind(contentId)
    .first<{ title: string; content: string; status: string; visibility: string }>()
  if (!r) return null
  return {
    title: r.title,
    preview: (r.content || '').slice(0, 160),
    status: r.status,
    visibility: r.visibility,
    meta: 'sticky note',
  }
}

sharingRoutes.get('/shared-with-me', requireAuth, async (c) => {
  const me = c.get('user')
  const ct = c.req.query('content_type')
  const validCt = ct && ct in TYPE_META ? (ct as ShareType) : null

  const rows = await c.env.DB.prepare(
    validCt
      ? `SELECT cs.id AS share_id, cs.content_type, cs.content_id, cs.created_at AS shared_at,
                p.username AS owner_username, p.display_name AS owner_display_name
         FROM content_shares cs JOIN profiles p ON p.id = cs.owner_id
         WHERE cs.recipient_id = ? AND cs.revoked_at IS NULL AND cs.content_type = ?
         ORDER BY cs.created_at DESC`
      : `SELECT cs.id AS share_id, cs.content_type, cs.content_id, cs.created_at AS shared_at,
                p.username AS owner_username, p.display_name AS owner_display_name
         FROM content_shares cs JOIN profiles p ON p.id = cs.owner_id
         WHERE cs.recipient_id = ? AND cs.revoked_at IS NULL
         ORDER BY cs.created_at DESC`,
  )
    .bind(...(validCt ? [me.id, validCt] : [me.id]))
    .all<{
      share_id: string; content_type: ShareType; content_id: string
      shared_at: string; owner_username: string; owner_display_name: string
    }>()

  const items = (
    await Promise.all(
      rows.results.map(async (r) => {
        const sum = await loadSummary(c.env.DB, r.content_type, r.content_id)
        return sum ? { ...r, ...sum } : null
      }),
    )
  ).filter((x): x is NonNullable<typeof x> => x !== null)
  return c.json({ items, total: items.length })
})

sharingRoutes.get('/my-shares', requireAuth, async (c) => {
  const me = c.get('user')
  const ct = c.req.query('content_type')
  const cid = c.req.query('content_id')
  const parts = ['cs.owner_id = ?', 'cs.revoked_at IS NULL']
  const args: unknown[] = [me.id]
  if (ct && ct in TYPE_META) {
    parts.push('cs.content_type = ?')
    args.push(ct)
  }
  if (cid) {
    parts.push('cs.content_id = ?')
    args.push(cid)
  }

  const rows = await c.env.DB.prepare(
    `SELECT cs.id AS share_id, cs.content_type, cs.content_id, cs.created_at AS shared_at,
            p.id AS recipient_id, p.username AS recipient_username, p.display_name AS recipient_display_name
     FROM content_shares cs JOIN profiles p ON p.id = cs.recipient_id
     WHERE ${parts.join(' AND ')} ORDER BY cs.created_at DESC`,
  )
    .bind(...args)
    .all<{
      share_id: string; content_type: ShareType; content_id: string; shared_at: string
      recipient_id: string; recipient_username: string; recipient_display_name: string
    }>()

  const items = (
    await Promise.all(
      rows.results.map(async (r) => {
        const sum = await loadSummary(c.env.DB, r.content_type, r.content_id)
        return sum
          ? {
              ...r,
              title: sum.title,
              meta: sum.meta,
              status: sum.status,
            }
          : null
      }),
    )
  ).filter((x): x is NonNullable<typeof x> => x !== null)
  return c.json({ items, total: items.length })
})

sharingRoutes.post('', requireAuth, async (c) => {
  const me = c.get('user')
  const body = await readJsonBody<{
    content_type?: string
    content_id?: string
    recipient_username?: string
  }>(c)
  const ct = body.content_type as ShareType
  if (!ct || !(ct in TYPE_META)) {
    throw new ApiError(400, 'invalid_content_type', 'Unsupported content type.')
  }
  const meta = TYPE_META[ct]
  const contentId = typeof body.content_id === 'string' ? body.content_id.trim() : ''
  const item = await c.env.DB.prepare(
    `SELECT id, author_id, title, visibility FROM ${meta.table} WHERE id = ?`,
  )
    .bind(contentId)
    .first<{ id: string; author_id: string; title: string; visibility: string }>()
  if (!item || item.author_id !== me.id) {
    throw new ApiError(404, 'not_found', `${meta.label} not found.`)
  }

  const recipientName = normalizeUsername(
    typeof body.recipient_username === 'string' ? body.recipient_username : '',
  )
  const recipient = await c.env.DB.prepare('SELECT * FROM profiles WHERE lower(username) = ?')
    .bind(recipientName)
    .first<ProfileRow>()
  if (!recipient) throw new ApiError(404, 'not_found', 'Recipient username not found.')
  if (recipient.id === me.id) {
    throw new ApiError(400, 'self_share', 'You cannot share content with yourself.')
  }

  if (me.friends_only_sharing && !(await areFriends(c.env.DB, me.id, recipient.id))) {
    throw new ApiError(
      403,
      'forbidden',
      'You have enabled friends-only sharing in your privacy settings. Add this user as a friend first.',
    )
  }

  const dup = await c.env.DB.prepare(
    'SELECT id FROM content_shares WHERE content_type = ? AND content_id = ? AND recipient_id = ? AND revoked_at IS NULL',
  )
    .bind(ct, contentId, recipient.id)
    .first()
  if (dup) throw new ApiError(409, 'already_shared', `Already shared with @${recipient.username}.`)

  const shareId = crypto.randomUUID()
  const now = nowIso()
  const stmts = [
    c.env.DB.prepare(
      'INSERT INTO content_shares (id, owner_id, recipient_id, content_type, content_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).bind(shareId, me.id, recipient.id, ct, contentId, now),
    c.env.DB.prepare(
      `INSERT INTO notifications (id, recipient_id, sender_id, notification_type, title, message, related_content_type, related_content_id, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    ).bind(
      crypto.randomUUID(),
      recipient.id,
      me.id,
      meta.notif,
      `@${me.username} shared a ${meta.label} with you`,
      `"${item.title}"`,
      ct,
      contentId,
      now,
    ),
  ]
  if (item.visibility === 'private') {
    stmts.push(
      c.env.DB.prepare(`UPDATE ${meta.table} SET visibility = 'shared' WHERE id = ?`).bind(contentId),
    )
  }
  await c.env.DB.batch(stmts)

  return c.json(
    {
      share_id: shareId,
      content_type: ct,
      content_id: contentId,
      recipient_id: recipient.id,
      recipient_username: recipient.username,
      recipient_display_name: recipient.display_name,
      shared_at: now,
    },
    201,
  )
})

sharingRoutes.delete('/:shareId', requireAuth, async (c) => {
  const me = c.get('user')
  const shareId = c.req.param('shareId')
  const share = await c.env.DB.prepare('SELECT * FROM content_shares WHERE id = ?')
    .bind(shareId)
    .first<{ id: string; owner_id: string; content_type: ShareType; content_id: string; revoked_at: string | null }>()
  if (!share || share.owner_id !== me.id) {
    throw new ApiError(404, 'not_found', 'Share permission not found.')
  }
  if (share.revoked_at) return c.json({ message: 'Access was already revoked.' })

  await c.env.DB.prepare('UPDATE content_shares SET revoked_at = ? WHERE id = ?')
    .bind(nowIso(), shareId)
    .run()

  const remaining = await countActiveShares(c.env.DB, share.content_type, share.content_id)
  if (remaining === 0 && share.content_type in TYPE_META) {
    const tbl = TYPE_META[share.content_type].table
    await c.env.DB.prepare(
      `UPDATE ${tbl} SET visibility = 'private' WHERE id = ? AND status <> 'published' AND visibility = 'shared'`,
    )
      .bind(share.content_id)
      .run()
  }
  return c.json({ message: 'Access revoked immediately.' })
})

// --- NOTIFICATIONS ---
notificationsRoutes.get('', requireAuth, async (c) => {
  const me = c.get('user')
  const unreadOnly = c.req.query('unread_only') === 'true'
  const limit = Math.min(Math.max(Number(c.req.query('limit') || '40'), 1), 100)
  const offset = Math.max(Number(c.req.query('offset') || '0'), 0)

  const where = unreadOnly ? 'n.recipient_id = ? AND n.is_read = 0' : 'n.recipient_id = ?'
  const [totalRow, unreadRow, rows] = await Promise.all([
    c.env.DB.prepare(`SELECT COUNT(*) AS cnt FROM notifications n WHERE ${where}`)
      .bind(me.id)
      .first<{ cnt: number }>(),
    c.env.DB.prepare('SELECT COUNT(*) AS cnt FROM notifications WHERE recipient_id = ? AND is_read = 0')
      .bind(me.id)
      .first<{ cnt: number }>(),
    c.env.DB.prepare(
      `SELECT n.*, p.username AS sender_username, p.display_name AS sender_display_name
       FROM notifications n LEFT JOIN profiles p ON p.id = n.sender_id
       WHERE ${where} ORDER BY n.created_at DESC LIMIT ? OFFSET ?`,
    )
      .bind(me.id, limit, offset)
      .all<Record<string, unknown>>(),
  ])

  const items = rows.results.map((r) => ({ ...r, is_read: Boolean(r.is_read) }))
  return c.json({
    items,
    total: Number(totalRow?.cnt || 0),
    unread_count: Number(unreadRow?.cnt || 0),
    limit,
    offset,
  })
})

notificationsRoutes.post('/read-all', requireAuth, async (c) => {
  const me = c.get('user')
  await c.env.DB.prepare('UPDATE notifications SET is_read = 1 WHERE recipient_id = ? AND is_read = 0')
    .bind(me.id)
    .run()
  return c.json({ message: 'All notifications marked as read.' })
})

notificationsRoutes.post('/:notificationId/read', requireAuth, async (c) => {
  const me = c.get('user')
  const id = c.req.param('notificationId')
  const res = await c.env.DB.prepare(
    'UPDATE notifications SET is_read = 1 WHERE id = ? AND recipient_id = ?',
  )
    .bind(id, me.id)
    .run()
  if ((res.meta?.changes || 0) === 0) throw new ApiError(404, 'not_found', 'Notification not found.')
  return c.json({ message: 'Notification marked as read.' })
})

notificationsRoutes.post('/stream-token', requireAuth, async (c) => {
  const me = c.get('user')
  const { token } = await signJwt(
    { sub: me.id, type: 'sse' },
    getMediaSecret(c.env),
    15 * 60,
  )
  return c.json({ token })
})

// Globally consistent D1-backed SSE notifications stream (works across all Cloudflare edge POPs)
notificationsRoutes.get('/stream', async (c) => {
  const token = c.req.query('token') || ''
  const payload = await verifyJwt(token, getMediaSecret(c.env), 'sse')
  if (!payload || typeof payload.sub !== 'string') {
    throw new ApiError(401, 'unauthorized', 'Invalid notification stream token.')
  }
  const userId = payload.sub
  const db = c.env.DB
  const encoder = new TextEncoder()

  const { readable, writable } = new TransformStream()
  const writer = writable.getWriter()

  c.executionCtx.waitUntil(
    (async () => {
      try {
        await writer.write(encoder.encode('event: connected\ndata: {}\n\n'))
        let lastSeen = nowIso()
        for (let tick = 0; tick < 3; tick++) {
          await new Promise((resolve) => setTimeout(resolve, 6000))
          const fresh = await db
            .prepare(
              `SELECT n.id, n.notification_type, n.title, n.message, p.username AS sender_username, n.created_at
               FROM notifications n LEFT JOIN profiles p ON p.id = n.sender_id
               WHERE n.recipient_id = ? AND n.created_at > ? ORDER BY n.created_at ASC`,
            )
            .bind(userId, lastSeen)
            .all<{ id: string; notification_type: string; title: string; message: string; sender_username: string | null; created_at: string }>()
          if (fresh.results.length > 0) {
            for (const item of fresh.results) {
              lastSeen = item.created_at
              await writer.write(
                encoder.encode(`event: notification\ndata: ${JSON.stringify(item)}\n\n`),
              )
            }
          } else {
            await writer.write(encoder.encode(': keepalive\n\n'))
          }
        }
      } catch {
        // client disconnected early
      } finally {
        try {
          await writer.close()
        } catch {
          // ignore already closed
        }
      }
    })(),
  )

  return new Response(readable, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  })
})
