import { Hono } from 'hono'
import { deleteMediaBlobs, putMediaBlob } from '../media_store'
import {
  ALLOWED_PAPER_COLORS,
  ApiError,
  canViewPage,
  cleanTags,
  countActiveShares,
  nowIso,
  readJsonBody,
  requireAuth,
  safeJsonParseTags,
  signMediaUrl,
  validateImageFile,
  type AppContext,
} from '../helpers'

export const pagesRoutes = new Hono<AppContext>()

interface PageRow {
  id: string
  author_id: string
  title: string
  description: string
  memory_date: string | null
  tags: string
  paper_color: string
  status: string
  visibility: string
  published_at: string | null
  created_at: string
  updated_at: string
  author_username?: string
  author_display_name?: string
  shared_at?: string
}

interface PageImageRow {
  id: string
  page_id: string
  storage_path: string
  original_filename: string
  mime_type: string
  file_size: number
  caption: string
  image_order: number
  created_at: string
}

async function serializeImage(env: AppContext['Bindings'], img: PageImageRow, viewerId: string) {
  return {
    id: img.id,
    page_id: img.page_id,
    url: await signMediaUrl(env, {
      storagePath: img.storage_path,
      viewerId,
      contentType: 'page_image',
      contentId: img.page_id,
    }),
    original_filename: img.original_filename,
    mime_type: img.mime_type,
    file_size: img.file_size,
    caption: img.caption,
    image_order: img.image_order,
    created_at: img.created_at,
  }
}

async function serializePage(
  env: AppContext['Bindings'],
  page: PageRow,
  author: { username: string; display_name: string },
  viewerId: string,
  includeAllImages = true,
) {
  const isOwner = page.author_id === viewerId
  const [shareCount, imgsRes] = await Promise.all([
    isOwner ? countActiveShares(env.DB, 'page', page.id) : Promise.resolve(0),
    env.DB.prepare(
      'SELECT * FROM page_images WHERE page_id = ? ORDER BY image_order ASC, created_at ASC',
    )
      .bind(page.id)
      .all<PageImageRow>(),
  ])
  const allImgs = imgsRes.results
  const selected = includeAllImages ? allImgs : allImgs.slice(0, 1)
  const serialized = await Promise.all(selected.map((i) => serializeImage(env, i, viewerId)))

  const out: Record<string, unknown> = {
    id: page.id,
    title: page.title,
    description: page.description,
    memory_date: page.memory_date,
    tags: safeJsonParseTags(page.tags),
    paper_color: page.paper_color,
    status: page.status,
    visibility: page.visibility,
    is_owner: isOwner,
    author_username: author.username,
    author_display_name: author.display_name,
    image_count: allImgs.length,
    cover_url: serialized[0]?.url || null,
    images: includeAllImages ? serialized : [],
    published_at: page.published_at,
    created_at: page.created_at,
    updated_at: page.updated_at,
  }
  if (isOwner) out.share_count = shareCount
  if (page.shared_at) out.shared_at = page.shared_at
  return out
}

pagesRoutes.get('/mine', requireAuth, async (c) => {
  const me = c.get('user')
  const limit = Math.min(Math.max(Number(c.req.query('limit') || '50'), 1), 100)
  const offset = Math.max(Number(c.req.query('offset') || '0'), 0)

  const [totalRow, rows] = await Promise.all([
    c.env.DB.prepare('SELECT COUNT(*) AS cnt FROM memory_pages WHERE author_id = ?')
      .bind(me.id)
      .first<{ cnt: number }>(),
    c.env.DB.prepare(
      'SELECT * FROM memory_pages WHERE author_id = ? ORDER BY updated_at DESC LIMIT ? OFFSET ?',
    )
      .bind(me.id, limit, offset)
      .all<PageRow>(),
  ])
  const items = await Promise.all(
    rows.results.map((p) => serializePage(c.env, p, me, me.id, false)),
  )
  return c.json({ items, total: Number(totalRow?.cnt || 0), limit, offset })
})

pagesRoutes.get('/shared', requireAuth, async (c) => {
  const me = c.get('user')
  const limit = Math.min(Math.max(Number(c.req.query('limit') || '50'), 1), 100)
  const offset = Math.max(Number(c.req.query('offset') || '0'), 0)

  const [totalRow, rows] = await Promise.all([
    c.env.DB.prepare(
      "SELECT COUNT(*) AS cnt FROM content_shares WHERE content_type = 'page' AND recipient_id = ? AND revoked_at IS NULL",
    )
      .bind(me.id)
      .first<{ cnt: number }>(),
    c.env.DB.prepare(
      `SELECT mp.*, p.username AS author_username, p.display_name AS author_display_name, cs.created_at AS shared_at
       FROM content_shares cs
       JOIN memory_pages mp ON mp.id = cs.content_id
       JOIN profiles p ON p.id = mp.author_id
       WHERE cs.content_type = 'page' AND cs.recipient_id = ? AND cs.revoked_at IS NULL
       ORDER BY cs.created_at DESC LIMIT ? OFFSET ?`,
    )
      .bind(me.id, limit, offset)
      .all<PageRow>(),
  ])
  const items = await Promise.all(
    rows.results.map((mp) =>
      serializePage(
        c.env,
        mp,
        { username: mp.author_username || '', display_name: mp.author_display_name || '' },
        me.id,
        false,
      ),
    ),
  )
  return c.json({ items, total: Number(totalRow?.cnt || 0), limit, offset })
})

pagesRoutes.get('/public', requireAuth, async (c) => {
  const me = c.get('user')
  const limit = Math.min(Math.max(Number(c.req.query('limit') || '30'), 1), 100)
  const offset = Math.max(Number(c.req.query('offset') || '0'), 0)

  const [totalRow, rows] = await Promise.all([
    c.env.DB.prepare(
      "SELECT COUNT(*) AS cnt FROM memory_pages WHERE status = 'published' AND visibility = 'public'",
    ).first<{ cnt: number }>(),
    c.env.DB.prepare(
      `SELECT mp.*, p.username AS author_username, p.display_name AS author_display_name
       FROM memory_pages mp JOIN profiles p ON p.id = mp.author_id
       WHERE mp.status = 'published' AND mp.visibility = 'public'
       ORDER BY COALESCE(mp.published_at, mp.created_at) DESC LIMIT ? OFFSET ?`,
    )
      .bind(limit, offset)
      .all<PageRow>(),
  ])
  const items = await Promise.all(
    rows.results.map((mp) =>
      serializePage(
        c.env,
        mp,
        { username: mp.author_username || '', display_name: mp.author_display_name || '' },
        me.id,
        false,
      ),
    ),
  )
  return c.json({ items, total: Number(totalRow?.cnt || 0), limit, offset })
})

pagesRoutes.post('', requireAuth, async (c) => {
  const me = c.get('user')
  const body = await readJsonBody<{
    title?: string
    description?: string
    memory_date?: string | null
    tags?: unknown
    paper_color?: string
  }>(c)
  const title = typeof body.title === 'string' ? body.title.trim() : ''
  if (!title || title.length > 180) throw new ApiError(422, 'invalid_title', 'Page title is required.')
  const description = typeof body.description === 'string' ? body.description.trim().slice(0, 4000) : ''
  const memDate =
    typeof body.memory_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.memory_date)
      ? body.memory_date
      : null
  const tags = cleanTags(body.tags)
  const rawColor = typeof body.paper_color === 'string' ? body.paper_color.toUpperCase() : '#3FA2FF'
  const paperColor = ALLOWED_PAPER_COLORS.has(rawColor) ? rawColor : '#3FA2FF'
  const id = crypto.randomUUID()
  const now = nowIso()

  await c.env.DB.prepare(
    `INSERT INTO memory_pages (id, author_id, title, description, memory_date, tags, paper_color, status, visibility, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'draft', 'private', ?, ?)`,
  )
    .bind(id, me.id, title, description, memDate, JSON.stringify(tags), paperColor, now, now)
    .run()

  const created = (await c.env.DB.prepare('SELECT * FROM memory_pages WHERE id = ?')
    .bind(id)
    .first<PageRow>())!
  return c.json(await serializePage(c.env, created, me, me.id, true), 201)
})

pagesRoutes.get('/:pageId', requireAuth, async (c) => {
  const me = c.get('user')
  const pageId = c.req.param('pageId')
  const row = await c.env.DB.prepare(
    `SELECT mp.*, p.username AS author_username, p.display_name AS author_display_name
     FROM memory_pages mp JOIN profiles p ON p.id = mp.author_id WHERE mp.id = ?`,
  )
    .bind(pageId)
    .first<PageRow>()
  if (!row || !(await canViewPage(c.env.DB, row, me.id))) {
    throw new ApiError(404, 'not_found', 'Memory page not found.')
  }
  return c.json(
    await serializePage(
      c.env,
      row,
      { username: row.author_username || '', display_name: row.author_display_name || '' },
      me.id,
      true,
    ),
  )
})

pagesRoutes.patch('/:pageId', requireAuth, async (c) => {
  const me = c.get('user')
  const pageId = c.req.param('pageId')
  const row = await c.env.DB.prepare('SELECT * FROM memory_pages WHERE id = ?')
    .bind(pageId)
    .first<PageRow>()
  if (!row || row.author_id !== me.id) throw new ApiError(404, 'not_found', 'Memory page not found.')

  const body = await readJsonBody<{
    title?: string
    description?: string
    memory_date?: string | null
    tags?: unknown
    paper_color?: string
    visibility?: string
  }>(c)
  const title = body.title !== undefined ? String(body.title).trim() : row.title
  if (!title || title.length > 180) throw new ApiError(422, 'invalid_title', 'Invalid title.')
  const description =
    body.description !== undefined ? String(body.description).trim().slice(0, 4000) : row.description
  const memDate =
    'memory_date' in body
      ? typeof body.memory_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.memory_date)
        ? body.memory_date
        : null
      : row.memory_date
  const tags = body.tags !== undefined ? JSON.stringify(cleanTags(body.tags)) : row.tags
  const rawColor = body.paper_color !== undefined ? String(body.paper_color).toUpperCase() : row.paper_color
  const paperColor = ALLOWED_PAPER_COLORS.has(rawColor) ? rawColor : row.paper_color
  let visibility = row.visibility
  if (body.visibility && ['private', 'shared', 'public'].includes(body.visibility)) {
    visibility = body.visibility === 'public' && row.status !== 'published' ? 'private' : body.visibility
  }

  await c.env.DB.prepare(
    `UPDATE memory_pages SET title = ?, description = ?, memory_date = ?, tags = ?, paper_color = ?, visibility = ?, updated_at = ?
     WHERE id = ?`,
  )
    .bind(title, description, memDate, tags, paperColor, visibility, nowIso(), pageId)
    .run()

  const updated = (await c.env.DB.prepare('SELECT * FROM memory_pages WHERE id = ?')
    .bind(pageId)
    .first<PageRow>())!
  return c.json(await serializePage(c.env, updated, me, me.id, true))
})

pagesRoutes.post('/:pageId/publish', requireAuth, async (c) => {
  const me = c.get('user')
  const pageId = c.req.param('pageId')
  const row = await c.env.DB.prepare('SELECT * FROM memory_pages WHERE id = ?')
    .bind(pageId)
    .first<PageRow>()
  if (!row || row.author_id !== me.id) throw new ApiError(404, 'not_found', 'Memory page not found.')

  const visParam = c.req.query('visibility') || 'public'
  const visibility = ['private', 'shared', 'public'].includes(visParam) ? visParam : 'public'
  const now = nowIso()

  await c.env.DB.prepare(
    `UPDATE memory_pages SET status = 'published', visibility = ?, published_at = COALESCE(published_at, ?), updated_at = ? WHERE id = ?`,
  )
    .bind(visibility, now, now, pageId)
    .run()
  const updated = (await c.env.DB.prepare('SELECT * FROM memory_pages WHERE id = ?')
    .bind(pageId)
    .first<PageRow>())!
  return c.json(await serializePage(c.env, updated, me, me.id, true))
})

pagesRoutes.post('/:pageId/unpublish', requireAuth, async (c) => {
  const me = c.get('user')
  const pageId = c.req.param('pageId') ?? ''
  const row = await c.env.DB.prepare('SELECT * FROM memory_pages WHERE id = ?')
    .bind(pageId)
    .first<PageRow>()
  if (!row || row.author_id !== me.id) throw new ApiError(404, 'not_found', 'Memory page not found.')

  const shareCount = await countActiveShares(c.env.DB, 'page', pageId)
  const visibility = shareCount > 0 ? 'shared' : 'private'
  await c.env.DB.prepare(
    "UPDATE memory_pages SET status = 'draft', visibility = ?, updated_at = ? WHERE id = ?",
  )
    .bind(visibility, nowIso(), pageId)
    .run()
  const updated = (await c.env.DB.prepare('SELECT * FROM memory_pages WHERE id = ?')
    .bind(pageId)
    .first<PageRow>())!
  return c.json(await serializePage(c.env, updated, me, me.id, true))
})

pagesRoutes.delete('/:pageId', requireAuth, async (c) => {
  const me = c.get('user')
  const pageId = c.req.param('pageId') ?? ''
  const row = await c.env.DB.prepare('SELECT author_id FROM memory_pages WHERE id = ?')
    .bind(pageId)
    .first<{ author_id: string }>()
  if (!row || row.author_id !== me.id) throw new ApiError(404, 'not_found', 'Memory page not found.')

  const imgs = await c.env.DB.prepare('SELECT storage_path FROM page_images WHERE page_id = ?')
    .bind(pageId)
    .all<{ storage_path: string }>()
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM content_shares WHERE content_type = 'page' AND content_id = ?").bind(pageId),
    c.env.DB.prepare('DELETE FROM memory_pages WHERE id = ?').bind(pageId),
  ])
  if (imgs.results.length > 0) {
    c.executionCtx.waitUntil(
      deleteMediaBlobs(
        c.env.DB,
        imgs.results.map((i) => i.storage_path),
      ),
    )
  }
  return c.json({ message: 'Memory page deleted.' })
})

pagesRoutes.post('/:pageId/images', requireAuth, async (c) => {
  const me = c.get('user')
  const pageId = c.req.param('pageId') ?? ''
  const page = await c.env.DB.prepare('SELECT author_id FROM memory_pages WHERE id = ?')
    .bind(pageId)
    .first<{ author_id: string }>()
  if (!page || page.author_id !== me.id) throw new ApiError(404, 'not_found', 'Memory page not found.')

  const form = await c.req.formData()
  const files = form.getAll('files').filter((f): f is File => f instanceof File)
  if (files.length === 0) throw new ApiError(400, 'no_files', 'Select at least one image to upload.')
  if (files.length > 20) throw new ApiError(400, 'too_many_files', 'Upload up to 20 images at once.')

  // Validate all files (size + magic bytes) before writing anything to R2 or D1
  const validated = await Promise.all(files.map((f) => validateImageFile(f, c.env)))

  const maxRow = await c.env.DB.prepare(
    'SELECT COALESCE(MAX(image_order), -1) AS max_ord FROM page_images WHERE page_id = ?',
  )
    .bind(pageId)
    .first<{ max_ord: number }>()
  const baseOrder = Number(maxRow?.max_ord ?? -1) + 1
  const now = nowIso()

  const storedKeys: string[] = []
  const createdRows: PageImageRow[] = []

  try {
    for (let idx = 0; idx < validated.length; idx++) {
      const v = validated[idx]
      const key = `${me.id}/pages/${pageId}/${crypto.randomUUID().replace(/-/g, '')}${v.ext}`
      await putMediaBlob(c.env.DB, key, v.bytes, v.mime)
      storedKeys.push(key)
      createdRows.push({
        id: crypto.randomUUID(),
        page_id: pageId,
        storage_path: key,
        original_filename: v.originalFilename,
        mime_type: v.mime,
        file_size: v.bytes.byteLength,
        caption: '',
        image_order: baseOrder + idx,
        created_at: now,
      })
    }

    await c.env.DB.batch([
      ...createdRows.map((img) =>
        c.env.DB.prepare(
          `INSERT INTO page_images (id, page_id, storage_path, original_filename, mime_type, file_size, caption, image_order, created_at)
           VALUES (?, ?, ?, ?, ?, ?, '', ?, ?)`,
        ).bind(
          img.id,
          img.page_id,
          img.storage_path,
          img.original_filename,
          img.mime_type,
          img.file_size,
          img.image_order,
          img.created_at,
        ),
      ),
      c.env.DB.prepare('UPDATE memory_pages SET updated_at = ? WHERE id = ?').bind(now, pageId),
    ])
  } catch (err) {
    if (storedKeys.length > 0) c.executionCtx.waitUntil(deleteMediaBlobs(c.env.DB, storedKeys))
    throw err
  }

  return c.json(await Promise.all(createdRows.map((img) => serializeImage(c.env, img, me.id))), 201)
})

pagesRoutes.put('/:pageId/images/reorder', requireAuth, async (c) => {
  const me = c.get('user')
  const pageId = c.req.param('pageId')
  const page = await c.env.DB.prepare('SELECT author_id FROM memory_pages WHERE id = ?')
    .bind(pageId)
    .first<{ author_id: string }>()
  if (!page || page.author_id !== me.id) throw new ApiError(404, 'not_found', 'Memory page not found.')

  const body = await readJsonBody<{ image_ids?: string[] }>(c)
  const reqIds = Array.isArray(body.image_ids) ? body.image_ids : []
  const existing = await c.env.DB.prepare('SELECT id FROM page_images WHERE page_id = ?')
    .bind(pageId)
    .all<{ id: string }>()
  const existingSet = new Set(existing.results.map((r) => r.id))
  if (
    reqIds.length === 0 ||
    new Set(reqIds).size !== reqIds.length ||
    reqIds.length !== existingSet.size ||
    !reqIds.every((id) => existingSet.has(id))
  ) {
    throw new ApiError(400, 'invalid_image_order', 'image_ids must include every image exactly once.')
  }

  await c.env.DB.batch([
    ...reqIds.map((iid, idx) =>
      c.env.DB.prepare('UPDATE page_images SET image_order = ? WHERE id = ? AND page_id = ?').bind(
        idx,
        iid,
        pageId,
      ),
    ),
    c.env.DB.prepare('UPDATE memory_pages SET updated_at = ? WHERE id = ?').bind(nowIso(), pageId),
  ])
  const ordered = await c.env.DB.prepare(
    'SELECT * FROM page_images WHERE page_id = ? ORDER BY image_order ASC, created_at ASC',
  )
    .bind(pageId)
    .all<PageImageRow>()
  return c.json(await Promise.all(ordered.results.map((i) => serializeImage(c.env, i, me.id))))
})

pagesRoutes.patch('/:pageId/images/:imageId', requireAuth, async (c) => {
  const me = c.get('user')
  const pageId = c.req.param('pageId')
  const imageId = c.req.param('imageId')
  const page = await c.env.DB.prepare('SELECT author_id FROM memory_pages WHERE id = ?')
    .bind(pageId)
    .first<{ author_id: string }>()
  if (!page || page.author_id !== me.id) throw new ApiError(404, 'not_found', 'Memory page not found.')

  const img = await c.env.DB.prepare('SELECT * FROM page_images WHERE id = ? AND page_id = ?')
    .bind(imageId, pageId)
    .first<PageImageRow>()
  if (!img) throw new ApiError(404, 'not_found', 'Image not found.')

  const body = await readJsonBody<{ caption?: string }>(c)
  const caption = typeof body.caption === 'string' ? body.caption.trim().slice(0, 500) : ''
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE page_images SET caption = ? WHERE id = ?').bind(caption, imageId),
    c.env.DB.prepare('UPDATE memory_pages SET updated_at = ? WHERE id = ?').bind(nowIso(), pageId),
  ])
  return c.json(await serializeImage(c.env, { ...img, caption }, me.id))
})

pagesRoutes.delete('/:pageId/images/:imageId', requireAuth, async (c) => {
  const me = c.get('user')
  const pageId = c.req.param('pageId')
  const imageId = c.req.param('imageId')
  const page = await c.env.DB.prepare('SELECT author_id FROM memory_pages WHERE id = ?')
    .bind(pageId)
    .first<{ author_id: string }>()
  if (!page || page.author_id !== me.id) throw new ApiError(404, 'not_found', 'Memory page not found.')

  const img = await c.env.DB.prepare('SELECT id, storage_path FROM page_images WHERE id = ? AND page_id = ?')
    .bind(imageId, pageId)
    .first<{ id: string; storage_path: string }>()
  if (!img) throw new ApiError(404, 'not_found', 'Image not found.')

  await c.env.DB.prepare('DELETE FROM page_images WHERE id = ?').bind(imageId).run()
  const remaining = await c.env.DB.prepare(
    'SELECT id FROM page_images WHERE page_id = ? ORDER BY image_order ASC, created_at ASC',
  )
    .bind(pageId)
    .all<{ id: string }>()
  await c.env.DB.batch([
    ...remaining.results.map((r, idx) =>
      c.env.DB.prepare('UPDATE page_images SET image_order = ? WHERE id = ?').bind(idx, r.id),
    ),
    c.env.DB.prepare('UPDATE memory_pages SET updated_at = ? WHERE id = ?').bind(nowIso(), pageId),
  ])
  c.executionCtx.waitUntil(deleteMediaBlobs(c.env.DB, [img.storage_path]))
  return c.json({ message: 'Image deleted.' })
})
