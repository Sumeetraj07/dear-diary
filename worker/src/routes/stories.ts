import { Hono } from 'hono'
import { deleteMediaBlobs, putMediaBlob } from '../media_store'
import {
  ApiError,
  canViewStory,
  countActiveShares,
  nowIso,
  readJsonBody,
  requireAuth,
  signMediaUrl,
  validateImageFile,
  type AppContext,
} from '../helpers'

export const storiesRoutes = new Hono<AppContext>()

interface StoryRow {
  id: string
  author_id: string
  title: string
  description: string
  cover_image: string | null
  status: string
  visibility: string
  published_at: string | null
  created_at: string
  updated_at: string
  author_username?: string
  author_display_name?: string
  chapter_count?: number
  shared_at?: string
}

async function serializeStory(
  env: AppContext['Bindings'],
  story: StoryRow,
  author: { username: string; display_name: string },
  viewerId: string,
  includeChapters = false,
) {
  const isOwner = story.author_id === viewerId
  const [shareCount, chapterCountRow, coverUrl, chaptersRes] = await Promise.all([
    isOwner ? countActiveShares(env.DB, 'story', story.id) : Promise.resolve(0),
    story.chapter_count !== undefined
      ? Promise.resolve({ cnt: story.chapter_count })
      : env.DB.prepare('SELECT COUNT(*) AS cnt FROM chapters WHERE story_id = ?')
          .bind(story.id)
          .first<{ cnt: number }>(),
    story.cover_image
      ? signMediaUrl(env, {
          storagePath: story.cover_image,
          viewerId,
          contentType: 'story_cover',
          contentId: story.id,
        })
      : Promise.resolve(null),
    includeChapters
      ? env.DB.prepare(
          'SELECT id, story_id, title, content, chapter_order, created_at, updated_at FROM chapters WHERE story_id = ? ORDER BY chapter_order ASC, created_at ASC',
        )
          .bind(story.id)
          .all()
      : Promise.resolve(null),
  ])

  const out: Record<string, unknown> = {
    id: story.id,
    title: story.title,
    description: story.description,
    cover_image_url: coverUrl,
    status: story.status,
    visibility: story.visibility,
    is_owner: isOwner,
    author_username: author.username,
    author_display_name: author.display_name,
    chapter_count: Number(chapterCountRow?.cnt || 0),
    published_at: story.published_at,
    created_at: story.created_at,
    updated_at: story.updated_at,
  }
  if (isOwner) out.share_count = shareCount
  if (story.shared_at) out.shared_at = story.shared_at
  if (includeChapters && chaptersRes) out.chapters = chaptersRes.results
  return out
}

storiesRoutes.get('/mine', requireAuth, async (c) => {
  const me = c.get('user')
  const limit = Math.min(Math.max(Number(c.req.query('limit') || '50'), 1), 100)
  const offset = Math.max(Number(c.req.query('offset') || '0'), 0)

  const [totalRow, rows] = await Promise.all([
    c.env.DB.prepare('SELECT COUNT(*) AS cnt FROM stories WHERE author_id = ?')
      .bind(me.id)
      .first<{ cnt: number }>(),
    c.env.DB.prepare(
      `SELECT s.*, (SELECT COUNT(*) FROM chapters c WHERE c.story_id = s.id) AS chapter_count
       FROM stories s WHERE s.author_id = ? ORDER BY s.updated_at DESC LIMIT ? OFFSET ?`,
    )
      .bind(me.id, limit, offset)
      .all<StoryRow>(),
  ])
  const items = await Promise.all(
    rows.results.map((s) => serializeStory(c.env, s, me, me.id, false)),
  )
  return c.json({ items, total: Number(totalRow?.cnt || 0), limit, offset })
})

storiesRoutes.get('/shared', requireAuth, async (c) => {
  const me = c.get('user')
  const limit = Math.min(Math.max(Number(c.req.query('limit') || '50'), 1), 100)
  const offset = Math.max(Number(c.req.query('offset') || '0'), 0)

  const [totalRow, rows] = await Promise.all([
    c.env.DB.prepare(
      "SELECT COUNT(*) AS cnt FROM content_shares WHERE content_type = 'story' AND recipient_id = ? AND revoked_at IS NULL",
    )
      .bind(me.id)
      .first<{ cnt: number }>(),
    c.env.DB.prepare(
      `SELECT s.*, p.username AS author_username, p.display_name AS author_display_name,
              cs.created_at AS shared_at,
              (SELECT COUNT(*) FROM chapters ch WHERE ch.story_id = s.id) AS chapter_count
       FROM content_shares cs
       JOIN stories s ON s.id = cs.content_id
       JOIN profiles p ON p.id = s.author_id
       WHERE cs.content_type = 'story' AND cs.recipient_id = ? AND cs.revoked_at IS NULL
       ORDER BY cs.created_at DESC LIMIT ? OFFSET ?`,
    )
      .bind(me.id, limit, offset)
      .all<StoryRow>(),
  ])
  const items = await Promise.all(
    rows.results.map((s) =>
      serializeStory(
        c.env,
        s,
        { username: s.author_username || '', display_name: s.author_display_name || '' },
        me.id,
        false,
      ),
    ),
  )
  return c.json({ items, total: Number(totalRow?.cnt || 0), limit, offset })
})

storiesRoutes.get('/public', requireAuth, async (c) => {
  const me = c.get('user')
  const limit = Math.min(Math.max(Number(c.req.query('limit') || '30'), 1), 100)
  const offset = Math.max(Number(c.req.query('offset') || '0'), 0)

  const [totalRow, rows] = await Promise.all([
    c.env.DB.prepare(
      "SELECT COUNT(*) AS cnt FROM stories WHERE status = 'published' AND visibility = 'public'",
    ).first<{ cnt: number }>(),
    c.env.DB.prepare(
      `SELECT s.*, p.username AS author_username, p.display_name AS author_display_name,
              (SELECT COUNT(*) FROM chapters ch WHERE ch.story_id = s.id) AS chapter_count
       FROM stories s JOIN profiles p ON p.id = s.author_id
       WHERE s.status = 'published' AND s.visibility = 'public'
       ORDER BY COALESCE(s.published_at, s.created_at) DESC LIMIT ? OFFSET ?`,
    )
      .bind(limit, offset)
      .all<StoryRow>(),
  ])
  const items = await Promise.all(
    rows.results.map((s) =>
      serializeStory(
        c.env,
        s,
        { username: s.author_username || '', display_name: s.author_display_name || '' },
        me.id,
        false,
      ),
    ),
  )
  return c.json({ items, total: Number(totalRow?.cnt || 0), limit, offset })
})

storiesRoutes.post('', requireAuth, async (c) => {
  const me = c.get('user')
  const body = await readJsonBody<{ title?: string; description?: string }>(c)
  const title = typeof body.title === 'string' ? body.title.trim() : ''
  if (!title || title.length > 180) {
    throw new ApiError(422, 'invalid_title', 'Story title must be 1–180 characters.')
  }
  const description = typeof body.description === 'string' ? body.description.trim().slice(0, 2000) : ''
  const id = crypto.randomUUID()
  const now = nowIso()

  await c.env.DB.prepare(
    `INSERT INTO stories (id, author_id, title, description, status, visibility, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'draft', 'private', ?, ?)`,
  )
    .bind(id, me.id, title, description, now, now)
    .run()
  const story = (await c.env.DB.prepare('SELECT * FROM stories WHERE id = ?')
    .bind(id)
    .first<StoryRow>())!
  return c.json(await serializeStory(c.env, story, me, me.id, true), 201)
})

storiesRoutes.get('/:storyId', requireAuth, async (c) => {
  const me = c.get('user')
  const storyId = c.req.param('storyId')
  const row = await c.env.DB.prepare(
    `SELECT s.*, p.username AS author_username, p.display_name AS author_display_name
     FROM stories s JOIN profiles p ON p.id = s.author_id WHERE s.id = ?`,
  )
    .bind(storyId)
    .first<StoryRow>()
  if (!row || !(await canViewStory(c.env.DB, row, me.id))) {
    throw new ApiError(404, 'not_found', 'Story not found.')
  }
  return c.json(
    await serializeStory(
      c.env,
      row,
      { username: row.author_username || '', display_name: row.author_display_name || '' },
      me.id,
      true,
    ),
  )
})

storiesRoutes.patch('/:storyId', requireAuth, async (c) => {
  const me = c.get('user')
  const storyId = c.req.param('storyId')
  const row = await c.env.DB.prepare('SELECT * FROM stories WHERE id = ?')
    .bind(storyId)
    .first<StoryRow>()
  if (!row || row.author_id !== me.id) throw new ApiError(404, 'not_found', 'Story not found.')

  const body = await readJsonBody<{ title?: string; description?: string; visibility?: string }>(c)
  const title = body.title !== undefined ? String(body.title).trim() : row.title
  if (!title || title.length > 180) throw new ApiError(422, 'invalid_title', 'Invalid title.')
  const description =
    body.description !== undefined ? String(body.description).trim().slice(0, 2000) : row.description
  let visibility = row.visibility
  if (body.visibility && ['private', 'shared', 'public'].includes(body.visibility)) {
    visibility = body.visibility === 'public' && row.status !== 'published' ? 'private' : body.visibility
  }
  await c.env.DB.prepare(
    'UPDATE stories SET title = ?, description = ?, visibility = ?, updated_at = ? WHERE id = ?',
  )
    .bind(title, description, visibility, nowIso(), storyId)
    .run()
  const updated = (await c.env.DB.prepare('SELECT * FROM stories WHERE id = ?')
    .bind(storyId)
    .first<StoryRow>())!
  return c.json(await serializeStory(c.env, updated, me, me.id, true))
})

storiesRoutes.post('/:storyId/cover', requireAuth, async (c) => {
  const me = c.get('user')
  const storyId = c.req.param('storyId')
  const row = await c.env.DB.prepare('SELECT * FROM stories WHERE id = ?')
    .bind(storyId)
    .first<StoryRow>()
  if (!row || row.author_id !== me.id) throw new ApiError(404, 'not_found', 'Story not found.')

  const form = await c.req.formData()
  const file = form.get('file')
  if (!(file instanceof File)) throw new ApiError(400, 'no_file', 'Please select an image file.')
  const valid = await validateImageFile(file, c.env)
  const key = `${me.id}/stories/${storyId}/${crypto.randomUUID().replace(/-/g, '')}${valid.ext}`
  await putMediaBlob(c.env.DB, key, valid.bytes, valid.mime)

  const oldKey = row.cover_image
  await c.env.DB.prepare('UPDATE stories SET cover_image = ?, updated_at = ? WHERE id = ?')
    .bind(key, nowIso(), storyId)
    .run()
  if (oldKey && oldKey !== key) c.executionCtx.waitUntil(deleteMediaBlobs(c.env.DB, [oldKey]))

  const updated = (await c.env.DB.prepare('SELECT * FROM stories WHERE id = ?')
    .bind(storyId)
    .first<StoryRow>())!
  return c.json(await serializeStory(c.env, updated, me, me.id, true))
})

storiesRoutes.delete('/:storyId/cover', requireAuth, async (c) => {
  const me = c.get('user')
  const storyId = c.req.param('storyId')
  const row = await c.env.DB.prepare('SELECT * FROM stories WHERE id = ?')
    .bind(storyId)
    .first<StoryRow>()
  if (!row || row.author_id !== me.id) throw new ApiError(404, 'not_found', 'Story not found.')

  const oldKey = row.cover_image
  await c.env.DB.prepare('UPDATE stories SET cover_image = NULL, updated_at = ? WHERE id = ?')
    .bind(nowIso(), storyId)
    .run()
  if (oldKey) c.executionCtx.waitUntil(deleteMediaBlobs(c.env.DB, [oldKey]))

  const updated = (await c.env.DB.prepare('SELECT * FROM stories WHERE id = ?')
    .bind(storyId)
    .first<StoryRow>())!
  return c.json(await serializeStory(c.env, updated, me, me.id, true))
})

storiesRoutes.post('/:storyId/publish', requireAuth, async (c) => {
  const me = c.get('user')
  const storyId = c.req.param('storyId')
  const row = await c.env.DB.prepare('SELECT * FROM stories WHERE id = ?')
    .bind(storyId)
    .first<StoryRow>()
  if (!row || row.author_id !== me.id) throw new ApiError(404, 'not_found', 'Story not found.')

  const body = await readJsonBody<{ title?: string; description?: string; visibility?: string }>(c)
  const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 180) : row.title
  const description =
    body.description !== undefined ? String(body.description).trim().slice(0, 2000) : row.description
  const visibility =
    body.visibility && ['private', 'shared', 'public'].includes(body.visibility)
      ? body.visibility
      : 'public'
  const now = nowIso()

  await c.env.DB.prepare(
    `UPDATE stories SET title = ?, description = ?, status = 'published', visibility = ?,
     published_at = COALESCE(published_at, ?), updated_at = ? WHERE id = ?`,
  )
    .bind(title, description, visibility, now, now, storyId)
    .run()
  const updated = (await c.env.DB.prepare('SELECT * FROM stories WHERE id = ?')
    .bind(storyId)
    .first<StoryRow>())!
  return c.json(await serializeStory(c.env, updated, me, me.id, true))
})

storiesRoutes.post('/:storyId/unpublish', requireAuth, async (c) => {
  const me = c.get('user')
  const storyId = c.req.param('storyId') ?? ''
  const row = await c.env.DB.prepare('SELECT * FROM stories WHERE id = ?')
    .bind(storyId)
    .first<StoryRow>()
  if (!row || row.author_id !== me.id) throw new ApiError(404, 'not_found', 'Story not found.')

  const shareCount = await countActiveShares(c.env.DB, 'story', storyId)
  const visibility = shareCount > 0 ? 'shared' : 'private'
  await c.env.DB.prepare(
    "UPDATE stories SET status = 'draft', visibility = ?, updated_at = ? WHERE id = ?",
  )
    .bind(visibility, nowIso(), storyId)
    .run()
  const updated = (await c.env.DB.prepare('SELECT * FROM stories WHERE id = ?')
    .bind(storyId)
    .first<StoryRow>())!
  return c.json(await serializeStory(c.env, updated, me, me.id, true))
})

storiesRoutes.delete('/:storyId', requireAuth, async (c) => {
  const me = c.get('user')
  const storyId = c.req.param('storyId') ?? ''
  const row = await c.env.DB.prepare('SELECT author_id, cover_image FROM stories WHERE id = ?')
    .bind(storyId)
    .first<{ author_id: string; cover_image: string | null }>()
  if (!row || row.author_id !== me.id) throw new ApiError(404, 'not_found', 'Story not found.')

  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM content_shares WHERE content_type = 'story' AND content_id = ?").bind(storyId),
    c.env.DB.prepare('DELETE FROM stories WHERE id = ?').bind(storyId),
  ])
  if (row.cover_image) c.executionCtx.waitUntil(deleteMediaBlobs(c.env.DB, [row.cover_image]))
  return c.json({ message: 'Story and all chapters deleted.' })
})

// --- CHAPTERS ---
storiesRoutes.post('/:storyId/chapters', requireAuth, async (c) => {
  const me = c.get('user')
  const storyId = c.req.param('storyId') ?? ''
  const story = await c.env.DB.prepare('SELECT author_id FROM stories WHERE id = ?')
    .bind(storyId)
    .first<{ author_id: string }>()
  if (!story || story.author_id !== me.id) throw new ApiError(404, 'not_found', 'Story not found.')

  const body = await readJsonBody<{ title?: string; content?: string; chapter_order?: number }>(c)
  const title = typeof body.title === 'string' ? body.title.trim() : ''
  if (!title || title.length > 180) throw new ApiError(422, 'invalid_title', 'Chapter title is required.')
  const content = typeof body.content === 'string' ? body.content.slice(0, 100000) : ''

  let nextOrder: number
  if (typeof body.chapter_order === 'number' && body.chapter_order >= 0) {
    nextOrder = Math.floor(body.chapter_order)
  } else {
    const maxRow = await c.env.DB.prepare(
      'SELECT COALESCE(MAX(chapter_order), -1) AS max_ord FROM chapters WHERE story_id = ?',
    )
      .bind(storyId)
      .first<{ max_ord: number }>()
    nextOrder = Number(maxRow?.max_ord ?? -1) + 1
  }

  const id = crypto.randomUUID()
  const now = nowIso()
  // Adding a chapter NEVER auto-publishes the parent story.
  await c.env.DB.batch([
    c.env.DB.prepare(
      'INSERT INTO chapters (id, story_id, title, content, chapter_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).bind(id, storyId, title, content, nextOrder, now, now),
    c.env.DB.prepare('UPDATE stories SET updated_at = ? WHERE id = ?').bind(now, storyId),
  ])
  return c.json(
    { id, story_id: storyId, title, content, chapter_order: nextOrder, created_at: now, updated_at: now },
    201,
  )
})

storiesRoutes.put('/:storyId/chapters/reorder', requireAuth, async (c) => {
  const me = c.get('user')
  const storyId = c.req.param('storyId')
  const story = await c.env.DB.prepare('SELECT author_id FROM stories WHERE id = ?')
    .bind(storyId)
    .first<{ author_id: string }>()
  if (!story || story.author_id !== me.id) throw new ApiError(404, 'not_found', 'Story not found.')

  const body = await readJsonBody<{ chapter_ids?: string[] }>(c)
  const reqIds = Array.isArray(body.chapter_ids) ? body.chapter_ids : []
  const existing = await c.env.DB.prepare('SELECT id FROM chapters WHERE story_id = ?')
    .bind(storyId)
    .all<{ id: string }>()
  const existingSet = new Set(existing.results.map((r) => r.id))
  if (
    reqIds.length === 0 ||
    new Set(reqIds).size !== reqIds.length ||
    reqIds.length !== existingSet.size ||
    !reqIds.every((id) => existingSet.has(id))
  ) {
    throw new ApiError(
      400,
      'invalid_chapter_order',
      'chapter_ids must include every chapter belonging to this story exactly once.',
    )
  }

  const now = nowIso()
  await c.env.DB.batch([
    ...reqIds.map((cid, idx) =>
      c.env.DB.prepare('UPDATE chapters SET chapter_order = ?, updated_at = ? WHERE id = ? AND story_id = ?').bind(
        idx,
        now,
        cid,
        storyId,
      ),
    ),
    c.env.DB.prepare('UPDATE stories SET updated_at = ? WHERE id = ?').bind(now, storyId),
  ])
  const ordered = await c.env.DB.prepare(
    'SELECT * FROM chapters WHERE story_id = ? ORDER BY chapter_order ASC, created_at ASC',
  )
    .bind(storyId)
    .all()
  return c.json(ordered.results)
})

storiesRoutes.patch('/:storyId/chapters/:chapterId', requireAuth, async (c) => {
  const me = c.get('user')
  const storyId = c.req.param('storyId')
  const chapterId = c.req.param('chapterId')
  const story = await c.env.DB.prepare('SELECT author_id FROM stories WHERE id = ?')
    .bind(storyId)
    .first<{ author_id: string }>()
  if (!story || story.author_id !== me.id) throw new ApiError(404, 'not_found', 'Story not found.')

  const ch = await c.env.DB.prepare('SELECT * FROM chapters WHERE id = ? AND story_id = ?')
    .bind(chapterId, storyId)
    .first<{ id: string; story_id: string; title: string; content: string; chapter_order: number; created_at: string }>()
  if (!ch) throw new ApiError(404, 'not_found', 'Chapter not found.')

  const body = await readJsonBody<{ title?: string; content?: string }>(c)
  const title = body.title !== undefined ? String(body.title).trim() : ch.title
  if (!title || title.length > 180) throw new ApiError(422, 'invalid_title', 'Invalid chapter title.')
  const content = body.content !== undefined ? String(body.content).slice(0, 100000) : ch.content
  const now = nowIso()

  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE chapters SET title = ?, content = ?, updated_at = ? WHERE id = ?').bind(
      title,
      content,
      now,
      chapterId,
    ),
    c.env.DB.prepare('UPDATE stories SET updated_at = ? WHERE id = ?').bind(now, storyId),
  ])
  return c.json({ ...ch, title, content, updated_at: now })
})

storiesRoutes.delete('/:storyId/chapters/:chapterId', requireAuth, async (c) => {
  const me = c.get('user')
  const storyId = c.req.param('storyId')
  const chapterId = c.req.param('chapterId')
  const story = await c.env.DB.prepare('SELECT author_id FROM stories WHERE id = ?')
    .bind(storyId)
    .first<{ author_id: string }>()
  if (!story || story.author_id !== me.id) throw new ApiError(404, 'not_found', 'Story not found.')

  const ch = await c.env.DB.prepare('SELECT id FROM chapters WHERE id = ? AND story_id = ?')
    .bind(chapterId, storyId)
    .first()
  if (!ch) throw new ApiError(404, 'not_found', 'Chapter not found.')

  const now = nowIso()
  await c.env.DB.prepare('DELETE FROM chapters WHERE id = ?').bind(chapterId).run()
  const remaining = await c.env.DB.prepare(
    'SELECT id FROM chapters WHERE story_id = ? ORDER BY chapter_order ASC, created_at ASC',
  )
    .bind(storyId)
    .all<{ id: string }>()
  await c.env.DB.batch([
    ...remaining.results.map((r, idx) =>
      c.env.DB.prepare('UPDATE chapters SET chapter_order = ? WHERE id = ?').bind(idx, r.id),
    ),
    c.env.DB.prepare('UPDATE stories SET updated_at = ? WHERE id = ?').bind(now, storyId),
  ])
  return c.json({ message: 'Chapter deleted.' })
})
