import { Hono } from 'hono'
import { deleteMediaBlobs, putMediaBlob } from '../media_store'
import {
  ALLOWED_NOTE_COLORS,
  ApiError,
  countActiveShares,
  getFriendIds,
  getNoteImagesMap,
  getReactionSummaries,
  hasActiveShare,
  isoWeekLabel,
  nowIso,
  parseNoteSongInput,
  readJsonBody,
  requireAuth,
  serializeNote,
  signMediaUrl,
  validateImageFile,
  type AppContext,
} from '../helpers'

interface NoteJoinedRow {
  id: string
  author_id: string
  title: string
  content: string
  note_color: string
  week_label?: string | null
  song_title?: string | null
  song_artist?: string | null
  song_cover_url?: string | null
  song_preview_url?: string | null
  song_link_url?: string | null
  song_youtube_id?: string | null
  song_start_sec?: number | null
  song_end_sec?: number | null
  status: string
  visibility: string
  published_at: string | null
  created_at: string
  updated_at: string
  p_id: string
  p_username: string
  p_display_name: string
  p_avatar_path: string | null
}

function buildNotesRouter(config: {
  table: 'opinions' | 'weekly_thoughts'
  contentType: 'opinion' | 'weekly_thought'
  label: string
  defaultColor: string
}) {
  const { table, contentType, label, defaultColor } = config
  const router = new Hono<AppContext>()
  const hasWeek = table === 'weekly_thoughts'

  router.get('/mine', requireAuth, async (c) => {
    const me = c.get('user')
    const status = c.req.query('status')
    const limit = Math.min(Math.max(Number(c.req.query('limit') || '50'), 1), 100)
    const offset = Math.max(Number(c.req.query('offset') || '0'), 0)

    const validStatus = status === 'draft' || status === 'published' ? status : null
    const where = validStatus ? 'author_id = ? AND status = ?' : 'author_id = ?'
    const args = validStatus ? [me.id, validStatus] : [me.id]

    const [totalRow, rows] = await Promise.all([
      c.env.DB.prepare(`SELECT COUNT(*) AS cnt FROM ${table} WHERE ${where}`)
        .bind(...args)
        .first<{ cnt: number }>(),
      c.env.DB.prepare(
        `SELECT * FROM ${table} WHERE ${where} ORDER BY updated_at DESC, created_at DESC LIMIT ? OFFSET ?`,
      )
        .bind(...args, limit, offset)
        .all<NoteJoinedRow>(),
    ])

    const ids = rows.results.map((r) => r.id)
    const [rxMap, imgMap] = await Promise.all([
      getReactionSummaries(c.env.DB, contentType, ids, me.id),
      getNoteImagesMap(c.env, contentType, ids, me.id),
    ])
    const items = await Promise.all(
      rows.results.map(async (row) =>
        serializeNote({
          env: c.env,
          item: row,
          contentType,
          author: me,
          viewerId: me.id,
          friendIds: new Set(),
          shareCount: await countActiveShares(c.env.DB, contentType, row.id),
          reactions: rxMap.get(row.id),
          images: imgMap.get(row.id) || [],
        }),
      ),
    )
    return c.json({ items, total: Number(totalRow?.cnt || 0), limit, offset })
  })

  router.get('/feed', requireAuth, async (c) => {
    const me = c.get('user')
    const scope = c.req.query('scope') || 'all'
    const q = (c.req.query('q') || '').trim().toLowerCase()
    const limit = Math.min(Math.max(Number(c.req.query('limit') || '30'), 1), 100)
    const offset = Math.max(Number(c.req.query('offset') || '0'), 0)

    const friendIds = await getFriendIds(c.env.DB, me.id)
    const whereParts = ["n.status = 'published'"]
    const args: unknown[] = []

    if (scope === 'mine') {
      whereParts.push('n.author_id = ?')
      args.push(me.id)
    } else if (scope === 'friends') {
      if (friendIds.size === 0) return c.json({ items: [], total: 0, limit, offset })
      const fList = Array.from(friendIds)
      whereParts.push(`n.author_id IN (${fList.map(() => '?').join(',')})`)
      args.push(...fList)
    }

    // Anti-oracle search: ONLY searches title and content, NEVER anonymous authors' usernames.
    if (q) {
      whereParts.push('(lower(n.title) LIKE ? OR lower(n.content) LIKE ?)')
      const pat = `%${q}%`
      args.push(pat, pat)
    }

    const whereSql = whereParts.join(' AND ')
    const [totalRow, rows] = await Promise.all([
      c.env.DB.prepare(`SELECT COUNT(*) AS cnt FROM ${table} n WHERE ${whereSql}`)
        .bind(...args)
        .first<{ cnt: number }>(),
      c.env.DB.prepare(
        `SELECT n.*, p.id AS p_id, p.username AS p_username, p.display_name AS p_display_name, p.avatar_path AS p_avatar_path
         FROM ${table} n JOIN profiles p ON p.id = n.author_id
         WHERE ${whereSql}
         ORDER BY COALESCE(n.published_at, n.created_at) DESC
         LIMIT 300`,
      )
        .bind(...args)
        .all<NoteJoinedRow>(),
    ])

    const allIds = rows.results.map((r) => r.id)
    const rxMap = await getReactionSummaries(c.env.DB, contentType, allIds, me.id)

    // Trending blend: keeps recent opinions near the top while lifting the most liked/resonated ones up.
    const nowMs = Date.now()
    const scoreRow = (row: NoteJoinedRow) => {
      const counts = rxMap.get(row.id)?.counts
      const weighted =
        (counts?.heart || 0) * 1.5 +
        (counts?.resonate || 0) * 1.5 +
        (counts?.insightful || 0) * 1.2
      const ts = Date.parse(row.published_at || row.created_at)
      const ageHours = Number.isFinite(ts) ? Math.max(0, (nowMs - ts) / 3_600_000) : 0
      return (1 + weighted) / Math.pow(ageHours + 2, 1.15)
    }

    const ranked = [...rows.results].sort((a, b) => {
      const diff = scoreRow(b) - scoreRow(a)
      if (Math.abs(diff) > 1e-9) return diff
      const ta = Date.parse(a.published_at || a.created_at) || 0
      const tb = Date.parse(b.published_at || b.created_at) || 0
      return tb - ta
    })

    const pageRows = ranked.slice(offset, offset + limit)
    const pageImgMap = await getNoteImagesMap(
      c.env,
      contentType,
      pageRows.map((r) => r.id),
      me.id,
    )
    const items = await Promise.all(
      pageRows.map(async (row) =>
        serializeNote({
          env: c.env,
          item: row,
          contentType,
          author: {
            id: row.p_id,
            username: row.p_username,
            display_name: row.p_display_name,
            avatar_path: row.p_avatar_path,
          },
          viewerId: me.id,
          friendIds,
          shareCount:
            row.author_id === me.id ? await countActiveShares(c.env.DB, contentType, row.id) : 0,
          reactions: rxMap.get(row.id),
          images: pageImgMap.get(row.id) || [],
        }),
      ),
    )
    return c.json({ items, total: Number(totalRow?.cnt || 0), limit, offset })
  })

  router.get('/:id', requireAuth, async (c) => {
    const me = c.get('user')
    const id = c.req.param('id')
    const row = await c.env.DB.prepare(
      `SELECT n.*, p.id AS p_id, p.username AS p_username, p.display_name AS p_display_name, p.avatar_path AS p_avatar_path
       FROM ${table} n JOIN profiles p ON p.id = n.author_id WHERE n.id = ?`,
    )
      .bind(id)
      .first<NoteJoinedRow>()
    if (!row) throw new ApiError(404, 'not_found', `${label} not found.`)

    const isOwner = row.author_id === me.id
    const direct = !isOwner && (await hasActiveShare(c.env.DB, contentType, row.id, me.id))
    if (!isOwner && row.status !== 'published' && !direct) {
      throw new ApiError(404, 'not_found', `${label} not found.`)
    }
    const [friendIds, rxMap, imgMap] = await Promise.all([
      getFriendIds(c.env.DB, me.id),
      getReactionSummaries(c.env.DB, contentType, [row.id], me.id),
      getNoteImagesMap(c.env, contentType, [row.id], me.id),
    ])
    return c.json(
      await serializeNote({
        env: c.env,
        item: row,
        contentType,
        author: {
          id: row.p_id,
          username: row.p_username,
          display_name: row.p_display_name,
          avatar_path: row.p_avatar_path,
        },
        viewerId: me.id,
        friendIds,
        sharedDirectly: direct,
        shareCount: isOwner ? await countActiveShares(c.env.DB, contentType, row.id) : 0,
        reactions: rxMap.get(row.id),
        images: imgMap.get(row.id) || [],
      }),
    )
  })

  router.post('', requireAuth, async (c) => {
    const me = c.get('user')
    const body = await readJsonBody<{
      title?: string
      content?: string
      note_color?: string
      week_label?: string
      song?: unknown
    }>(c)
    const title = typeof body.title === 'string' ? body.title.trim() : ''
    const content = typeof body.content === 'string' ? body.content.trim() : ''
    if (!title || title.length > 140) {
      throw new ApiError(422, 'invalid_title', 'Heading must be 1–140 characters.')
    }
    if (!content || content.length > 5000) {
      throw new ApiError(422, 'invalid_content', 'Content must be 1–5000 characters.')
    }
    const rawColor = typeof body.note_color === 'string' ? body.note_color.toUpperCase() : defaultColor
    const color = ALLOWED_NOTE_COLORS.has(rawColor) ? rawColor : defaultColor
    const song = parseNoteSongInput(body.song)

    const id = crypto.randomUUID()
    const now = nowIso()

    if (hasWeek) {
      const weekLabel =
        typeof body.week_label === 'string' && body.week_label.trim()
          ? body.week_label.trim().slice(0, 40)
          : isoWeekLabel()
      await c.env.DB.prepare(
        `INSERT INTO weekly_thoughts (id, author_id, title, content, note_color, week_label, song_title, song_artist, song_cover_url, song_preview_url, song_link_url, song_youtube_id, song_start_sec, song_end_sec, status, visibility, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', 'private', ?, ?)`,
      )
        .bind(
          id,
          me.id,
          title,
          content,
          color,
          weekLabel,
          song?.title ?? null,
          song?.artist ?? null,
          song?.cover_url ?? null,
          song?.preview_url ?? null,
          song?.link_url ?? null,
          song?.youtube_id ?? null,
          song?.start_sec ?? null,
          song?.end_sec ?? null,
          now,
          now,
        )
        .run()
    } else {
      await c.env.DB.prepare(
        `INSERT INTO opinions (id, author_id, title, content, note_color, song_title, song_artist, song_cover_url, song_preview_url, song_link_url, song_youtube_id, song_start_sec, song_end_sec, status, visibility, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', 'private', ?, ?)`,
      )
        .bind(
          id,
          me.id,
          title,
          content,
          color,
          song?.title ?? null,
          song?.artist ?? null,
          song?.cover_url ?? null,
          song?.preview_url ?? null,
          song?.link_url ?? null,
          song?.youtube_id ?? null,
          song?.start_sec ?? null,
          song?.end_sec ?? null,
          now,
          now,
        )
        .run()
    }

    const row = (await c.env.DB.prepare(`SELECT * FROM ${table} WHERE id = ?`)
      .bind(id)
      .first<NoteJoinedRow>())!
    return c.json(
      await serializeNote({
        env: c.env,
        item: row,
        contentType,
        author: me,
        viewerId: me.id,
        friendIds: new Set(),
        shareCount: 0,
      }),
      201,
    )
  })

  router.patch('/:id', requireAuth, async (c) => {
    const me = c.get('user')
    const id = c.req.param('id') ?? ''
    const row = await c.env.DB.prepare(`SELECT * FROM ${table} WHERE id = ?`)
      .bind(id)
      .first<NoteJoinedRow>()
    if (!row || row.author_id !== me.id) throw new ApiError(404, 'not_found', `${label} not found.`)

    const body = await readJsonBody<{
      title?: string
      content?: string
      note_color?: string
      week_label?: string
      song?: unknown
    }>(c)
    const title = body.title !== undefined ? String(body.title).trim() : row.title
    const content = body.content !== undefined ? String(body.content).trim() : row.content
    if (!title || title.length > 140) throw new ApiError(422, 'invalid_title', 'Invalid heading.')
    if (!content || content.length > 5000) throw new ApiError(422, 'invalid_content', 'Invalid content.')
    const rawColor = body.note_color !== undefined ? String(body.note_color).toUpperCase() : row.note_color
    const color = ALLOWED_NOTE_COLORS.has(rawColor) ? rawColor : row.note_color
    const hasSongUpdate = 'song' in body
    const song = hasSongUpdate ? parseNoteSongInput(body.song) : null
    const songTitle = hasSongUpdate ? (song?.title ?? null) : (row.song_title ?? null)
    const songArtist = hasSongUpdate ? (song?.artist ?? null) : (row.song_artist ?? null)
    const songCover = hasSongUpdate ? (song?.cover_url ?? null) : (row.song_cover_url ?? null)
    const songPreview = hasSongUpdate ? (song?.preview_url ?? null) : (row.song_preview_url ?? null)
    const songLink = hasSongUpdate ? (song?.link_url ?? null) : (row.song_link_url ?? null)
    const songYoutubeId = hasSongUpdate ? (song?.youtube_id ?? null) : (row.song_youtube_id ?? null)
    const songStart = hasSongUpdate ? (song?.start_sec ?? null) : (row.song_start_sec ?? null)
    const songEnd = hasSongUpdate ? (song?.end_sec ?? null) : (row.song_end_sec ?? null)
    const now = nowIso()

    if (hasWeek) {
      const weekLabel =
        body.week_label !== undefined
          ? String(body.week_label || '').trim().slice(0, 40) || null
          : row.week_label ?? null
      await c.env.DB.prepare(
        `UPDATE weekly_thoughts SET title = ?, content = ?, note_color = ?, week_label = ?, song_title = ?, song_artist = ?, song_cover_url = ?, song_preview_url = ?, song_link_url = ?, song_youtube_id = ?, song_start_sec = ?, song_end_sec = ?, updated_at = ? WHERE id = ?`,
      )
        .bind(title, content, color, weekLabel, songTitle, songArtist, songCover, songPreview, songLink, songYoutubeId, songStart, songEnd, now, id)
        .run()
    } else {
      await c.env.DB.prepare(
        `UPDATE opinions SET title = ?, content = ?, note_color = ?, song_title = ?, song_artist = ?, song_cover_url = ?, song_preview_url = ?, song_link_url = ?, song_youtube_id = ?, song_start_sec = ?, song_end_sec = ?, updated_at = ? WHERE id = ?`,
      )
        .bind(title, content, color, songTitle, songArtist, songCover, songPreview, songLink, songYoutubeId, songStart, songEnd, now, id)
        .run()
    }

    const updated = (await c.env.DB.prepare(`SELECT * FROM ${table} WHERE id = ?`)
      .bind(id)
      .first<NoteJoinedRow>())!
    const [rxMap, imgMap] = await Promise.all([
      getReactionSummaries(c.env.DB, contentType, [id], me.id),
      getNoteImagesMap(c.env, contentType, [id], me.id),
    ])
    return c.json(
      await serializeNote({
        env: c.env,
        item: updated,
        contentType,
        author: me,
        viewerId: me.id,
        friendIds: new Set(),
        shareCount: await countActiveShares(c.env.DB, contentType, id),
        reactions: rxMap.get(id),
        images: imgMap.get(id) || [],
      }),
    )
  })

  router.post('/:id/publish', requireAuth, async (c) => {
    const me = c.get('user')
    const id = c.req.param('id') ?? ''
    const row = await c.env.DB.prepare(`SELECT * FROM ${table} WHERE id = ?`)
      .bind(id)
      .first<NoteJoinedRow>()
    if (!row || row.author_id !== me.id) throw new ApiError(404, 'not_found', `${label} not found.`)

    const now = nowIso()
    await c.env.DB.prepare(
      `UPDATE ${table} SET status = 'published', visibility = 'public', published_at = COALESCE(published_at, ?), updated_at = ? WHERE id = ?`,
    )
      .bind(now, now, id)
      .run()
    const updated = (await c.env.DB.prepare(`SELECT * FROM ${table} WHERE id = ?`)
      .bind(id)
      .first<NoteJoinedRow>())!
    const [rxMap, imgMap] = await Promise.all([
      getReactionSummaries(c.env.DB, contentType, [id], me.id),
      getNoteImagesMap(c.env, contentType, [id], me.id),
    ])
    return c.json(
      await serializeNote({
        env: c.env,
        item: updated,
        contentType,
        author: me,
        viewerId: me.id,
        friendIds: new Set(),
        shareCount: await countActiveShares(c.env.DB, contentType, id),
        reactions: rxMap.get(id),
        images: imgMap.get(id) || [],
      }),
    )
  })

  router.post('/:id/unpublish', requireAuth, async (c) => {
    const me = c.get('user')
    const id = c.req.param('id') ?? ''
    const row = await c.env.DB.prepare(`SELECT * FROM ${table} WHERE id = ?`)
      .bind(id)
      .first<NoteJoinedRow>()
    if (!row || row.author_id !== me.id) throw new ApiError(404, 'not_found', `${label} not found.`)

    const shareCount = await countActiveShares(c.env.DB, contentType, id)
    const visibility = shareCount > 0 ? 'shared' : 'private'
    await c.env.DB.prepare(
      `UPDATE ${table} SET status = 'draft', visibility = ?, updated_at = ? WHERE id = ?`,
    )
      .bind(visibility, nowIso(), id)
      .run()
    const updated = (await c.env.DB.prepare(`SELECT * FROM ${table} WHERE id = ?`)
      .bind(id)
      .first<NoteJoinedRow>())!
    const [rxMap, imgMap] = await Promise.all([
      getReactionSummaries(c.env.DB, contentType, [id], me.id),
      getNoteImagesMap(c.env, contentType, [id], me.id),
    ])
    return c.json(
      await serializeNote({
        env: c.env,
        item: updated,
        contentType,
        author: me,
        viewerId: me.id,
        friendIds: new Set(),
        shareCount,
        reactions: rxMap.get(id),
        images: imgMap.get(id) || [],
      }),
    )
  })

  router.delete('/:id', requireAuth, async (c) => {
    const me = c.get('user')
    const id = c.req.param('id') ?? ''
    const row = await c.env.DB.prepare(`SELECT author_id FROM ${table} WHERE id = ?`)
      .bind(id)
      .first<{ author_id: string }>()
    if (!row || row.author_id !== me.id) throw new ApiError(404, 'not_found', `${label} not found.`)

    const imgs = await c.env.DB.prepare(
      'SELECT storage_path FROM note_images WHERE note_type = ? AND note_id = ?',
    )
      .bind(contentType, id)
      .all<{ storage_path: string }>()

    await c.env.DB.batch([
      c.env.DB.prepare('DELETE FROM note_images WHERE note_type = ? AND note_id = ?').bind(
        contentType,
        id,
      ),
      c.env.DB.prepare('DELETE FROM content_shares WHERE content_type = ? AND content_id = ?').bind(
        contentType,
        id,
      ),
      c.env.DB.prepare('DELETE FROM content_reactions WHERE content_type = ? AND content_id = ?').bind(
        contentType,
        id,
      ),
      c.env.DB.prepare(`DELETE FROM ${table} WHERE id = ?`).bind(id),
    ])
    if (imgs.results.length > 0) {
      c.executionCtx.waitUntil(
        deleteMediaBlobs(
          c.env.DB,
          imgs.results.map((i) => i.storage_path),
        ),
      )
    }
    return c.json({ message: `${label} deleted.` })
  })

  // Multiple image attachments (stored privately in D1 binary BLOB chunks, never base64)
  router.post('/:id/images', requireAuth, async (c) => {
    const me = c.get('user')
    const id = c.req.param('id') ?? ''
    const note = await c.env.DB.prepare(`SELECT author_id FROM ${table} WHERE id = ?`)
      .bind(id)
      .first<{ author_id: string }>()
    if (!note || note.author_id !== me.id) throw new ApiError(404, 'not_found', `${label} not found.`)

    const form = await c.req.formData()
    const files = form.getAll('files').filter((f): f is File => f instanceof File)
    if (files.length === 0) throw new ApiError(400, 'no_files', 'Select at least one image to upload.')

    const countRow = await c.env.DB.prepare(
      'SELECT COUNT(*) AS cnt, COALESCE(MAX(image_order), -1) AS max_ord FROM note_images WHERE note_type = ? AND note_id = ?',
    )
      .bind(contentType, id)
      .first<{ cnt: number; max_ord: number }>()
    const existingCount = Number(countRow?.cnt || 0)
    if (existingCount + files.length > 10) {
      throw new ApiError(400, 'too_many_files', 'You can attach up to 10 images per sticky note.')
    }

    const validated = await Promise.all(files.map((f) => validateImageFile(f, c.env)))
    const baseOrder = Number(countRow?.max_ord ?? -1) + 1
    const now = nowIso()

    const storedPaths: string[] = []
    const rowsToInsert: Array<{
      id: string
      storage_path: string
      original_filename: string
      mime_type: string
      file_size: number
      image_order: number
    }> = []

    try {
      for (let i = 0; i < validated.length; i++) {
        const v = validated[i]
        // Do NOT include author_id in storage path so anonymous notes carry zero identity hints
        const key = `notes/${contentType}/${id}/${crypto.randomUUID().replace(/-/g, '')}${v.ext}`
        await putMediaBlob(c.env.DB, key, v.bytes, v.mime)
        storedPaths.push(key)
        rowsToInsert.push({
          id: crypto.randomUUID(),
          storage_path: key,
          original_filename: v.originalFilename,
          mime_type: v.mime,
          file_size: v.bytes.byteLength,
          image_order: baseOrder + i,
        })
      }
      await c.env.DB.batch([
        ...rowsToInsert.map((r) =>
          c.env.DB.prepare(
            `INSERT INTO note_images (id, note_type, note_id, storage_path, original_filename, mime_type, file_size, image_order, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          ).bind(
            r.id,
            contentType,
            id,
            r.storage_path,
            r.original_filename,
            r.mime_type,
            r.file_size,
            r.image_order,
            now,
          ),
        ),
        c.env.DB.prepare(`UPDATE ${table} SET updated_at = ? WHERE id = ?`).bind(now, id),
      ])
    } catch (err) {
      if (storedPaths.length > 0) c.executionCtx.waitUntil(deleteMediaBlobs(c.env.DB, storedPaths))
      throw err
    }

    const out = await Promise.all(
      rowsToInsert.map(async (r) => ({
        id: r.id,
        url: await signMediaUrl(c.env, {
          storagePath: r.storage_path,
          viewerId: me.id,
          contentType: 'note_image',
          contentId: id,
        }),
        original_filename: r.original_filename,
        mime_type: r.mime_type,
        file_size: r.file_size,
        image_order: r.image_order,
        created_at: now,
      })),
    )
    return c.json(out, 201)
  })

  router.delete('/:id/images/:imageId', requireAuth, async (c) => {
    const me = c.get('user')
    const id = c.req.param('id') ?? ''
    const imageId = c.req.param('imageId') ?? ''
    const note = await c.env.DB.prepare(`SELECT author_id FROM ${table} WHERE id = ?`)
      .bind(id)
      .first<{ author_id: string }>()
    if (!note || note.author_id !== me.id) throw new ApiError(404, 'not_found', `${label} not found.`)

    const img = await c.env.DB.prepare(
      'SELECT id, storage_path FROM note_images WHERE id = ? AND note_type = ? AND note_id = ?',
    )
      .bind(imageId, contentType, id)
      .first<{ id: string; storage_path: string }>()
    if (!img) throw new ApiError(404, 'not_found', 'Image not found.')

    await c.env.DB.prepare('DELETE FROM note_images WHERE id = ?').bind(imageId).run()
    const remaining = await c.env.DB.prepare(
      'SELECT id FROM note_images WHERE note_type = ? AND note_id = ? ORDER BY image_order ASC, created_at ASC',
    )
      .bind(contentType, id)
      .all<{ id: string }>()
    await c.env.DB.batch([
      ...remaining.results.map((r, idx) =>
        c.env.DB.prepare('UPDATE note_images SET image_order = ? WHERE id = ?').bind(idx, r.id),
      ),
      c.env.DB.prepare(`UPDATE ${table} SET updated_at = ? WHERE id = ?`).bind(nowIso(), id),
    ])
    c.executionCtx.waitUntil(deleteMediaBlobs(c.env.DB, [img.storage_path]))
    return c.json({ message: 'Image removed.' })
  })

  router.post('/:id/reactions', requireAuth, async (c) => {
    const me = c.get('user')
    const id = c.req.param('id') ?? ''
    const row = await c.env.DB.prepare(`SELECT id, author_id, status FROM ${table} WHERE id = ?`)
      .bind(id)
      .first<{ id: string; author_id: string; status: string }>()
    if (!row) throw new ApiError(404, 'not_found', `${label} not found.`)
    const canView =
      row.author_id === me.id ||
      row.status === 'published' ||
      (await hasActiveShare(c.env.DB, contentType, id, me.id))
    if (!canView) throw new ApiError(404, 'not_found', `${label} not found.`)

    const body = await readJsonBody<{ reaction?: string }>(c)
    if (body.reaction !== 'resonate' && body.reaction !== 'insightful' && body.reaction !== 'heart') {
      throw new ApiError(422, 'invalid_reaction', 'Reaction must be resonate, insightful, or heart.')
    }

    const existing = await c.env.DB.prepare(
      'SELECT id FROM content_reactions WHERE user_id = ? AND content_type = ? AND content_id = ? AND reaction = ?',
    )
      .bind(me.id, contentType, id, body.reaction)
      .first<{ id: string }>()
    if (existing) {
      await c.env.DB.prepare('DELETE FROM content_reactions WHERE id = ?').bind(existing.id).run()
    } else {
      await c.env.DB.prepare(
        'INSERT INTO content_reactions (id, user_id, content_type, content_id, reaction, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
        .bind(crypto.randomUUID(), me.id, contentType, id, body.reaction, nowIso())
        .run()
    }
    const rxMap = await getReactionSummaries(c.env.DB, contentType, [id], me.id)
    return c.json(rxMap.get(id))
  })

  return router
}

export const opinionsRoutes = buildNotesRouter({
  table: 'opinions',
  contentType: 'opinion',
  label: 'Opinion',
  defaultColor: '#B8FFF7',
})

export const weeklyThoughtsRoutes = buildNotesRouter({
  table: 'weekly_thoughts',
  contentType: 'weekly_thought',
  label: 'Weekly thought',
  defaultColor: '#C4FFF9',
})
