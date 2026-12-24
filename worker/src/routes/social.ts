import { Hono } from 'hono'
import { generateOpaqueToken } from '../crypto'
import {
  ApiError,
  areFriends,
  normalizeUsername,
  nowIso,
  readJsonBody,
  requireAuth,
  signMediaUrl,
  type AppContext,
  type ProfileRow,
} from '../helpers'

export const usersRoutes = new Hono<AppContext>()
export const friendsRoutes = new Hono<AppContext>()

async function relationshipBetween(db: D1Database, meId: string, otherId: string) {
  if (meId === otherId) return { relationship: 'self', pending_request_id: null, is_blocked: false }
  const blockRow = await db
    .prepare('SELECT id FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?')
    .bind(meId, otherId)
    .first<{ id: string }>()
  if (blockRow) {
    return { relationship: 'none', pending_request_id: null, is_blocked: true, block_id: blockRow.id }
  }
  if (await areFriends(db, meId, otherId)) {
    return { relationship: 'friend', pending_request_id: null, is_blocked: false }
  }
  const sent = await db
    .prepare(
      "SELECT id FROM friend_requests WHERE sender_id = ? AND receiver_id = ? AND status = 'pending'",
    )
    .bind(meId, otherId)
    .first<{ id: string }>()
  if (sent) return { relationship: 'pending_sent', pending_request_id: sent.id, is_blocked: false }
  const recv = await db
    .prepare(
      "SELECT id FROM friend_requests WHERE sender_id = ? AND receiver_id = ? AND status = 'pending'",
    )
    .bind(otherId, meId)
    .first<{ id: string }>()
  if (recv) return { relationship: 'pending_received', pending_request_id: recv.id, is_blocked: false }
  return { relationship: 'none', pending_request_id: null, is_blocked: false }
}

async function toPublicProfile(
  env: AppContext['Bindings'],
  viewerId: string,
  target: ProfileRow,
) {
  const rel = await relationshipBetween(env.DB, viewerId, target.id)
  return {
    id: target.id,
    username: target.username,
    display_name: target.display_name,
    avatar_url: target.avatar_path
      ? await signMediaUrl(env, {
          storagePath: target.avatar_path,
          viewerId,
          contentType: 'avatar',
          contentId: target.id,
        })
      : null,
    bio: target.bio,
    ...rel,
  }
}

usersRoutes.get('/search', requireAuth, async (c) => {
  const me = c.get('user')
  const raw = (c.req.query('q') || '').trim().replace(/^@+/, '').toLowerCase()
  if (!raw) return c.json([])
  const excludeSelf = c.req.query('exclude_self') !== 'false'
  const limit = Math.min(Math.max(Number(c.req.query('limit') || '15'), 1), 30)
  const pattern = `%${raw}%`

  const rows = await c.env.DB.prepare(
    excludeSelf
      ? `SELECT p.* FROM profiles p
         WHERE p.id <> ?
           AND NOT EXISTS (
             SELECT 1 FROM user_blocks b
             WHERE (b.blocker_id = ? AND b.blocked_id = p.id)
                OR (b.blocker_id = p.id AND b.blocked_id = ?)
           )
           AND (lower(p.username) LIKE ? OR lower(p.display_name) LIKE ?)
         ORDER BY (lower(p.username) <> ?) ASC, p.username ASC LIMIT ?`
      : `SELECT p.* FROM profiles p
         WHERE NOT EXISTS (
             SELECT 1 FROM user_blocks b
             WHERE (b.blocker_id = ? AND b.blocked_id = p.id)
                OR (b.blocker_id = p.id AND b.blocked_id = ?)
           )
           AND (lower(p.username) LIKE ? OR lower(p.display_name) LIKE ?)
         ORDER BY (lower(p.username) <> ?) ASC, p.username ASC LIMIT ?`,
  )
    .bind(
      ...(excludeSelf
        ? [me.id, me.id, me.id, pattern, pattern, raw, limit]
        : [me.id, me.id, pattern, pattern, raw, limit]),
    )
    .all<ProfileRow>()

  const out = await Promise.all(rows.results.map((r) => toPublicProfile(c.env, me.id, r)))
  return c.json(out)
})

usersRoutes.get('/summary', requireAuth, async (c) => {
  const me = c.get('user')
  const db = c.env.DB
  const uid = me.id

  const counts = await db.batch<{ cnt: number }>([
    db.prepare('SELECT COUNT(*) AS cnt FROM opinions WHERE author_id = ?').bind(uid),
    db.prepare("SELECT COUNT(*) AS cnt FROM opinions WHERE author_id = ? AND status = 'published'").bind(uid),
    db.prepare('SELECT COUNT(*) AS cnt FROM weekly_thoughts WHERE author_id = ?').bind(uid),
    db.prepare('SELECT COUNT(*) AS cnt FROM stories WHERE author_id = ?').bind(uid),
    db
      .prepare('SELECT COUNT(*) AS cnt FROM chapters c JOIN stories s ON s.id = c.story_id WHERE s.author_id = ?')
      .bind(uid),
    db.prepare('SELECT COUNT(*) AS cnt FROM memory_pages WHERE author_id = ?').bind(uid),
    db.prepare('SELECT COUNT(*) AS cnt FROM friendships WHERE user_id = ?').bind(uid),
    db
      .prepare("SELECT COUNT(*) AS cnt FROM friend_requests WHERE receiver_id = ? AND status = 'pending'")
      .bind(uid),
    db
      .prepare('SELECT COUNT(*) AS cnt FROM content_shares WHERE recipient_id = ? AND revoked_at IS NULL')
      .bind(uid),
    db.prepare('SELECT COUNT(*) AS cnt FROM notifications WHERE recipient_id = ? AND is_read = 0').bind(uid),
  ])

  const [recentStories, recentPages, recentOpinions] = await Promise.all([
    db
      .prepare(
        `SELECT s.id, s.title, s.status, s.visibility, s.updated_at,
                (SELECT COUNT(*) FROM chapters c WHERE c.story_id = s.id) AS chapter_count
         FROM stories s WHERE s.author_id = ? ORDER BY s.updated_at DESC LIMIT 3`,
      )
      .bind(uid)
      .all(),
    db
      .prepare(
        `SELECT p.id, p.title, p.status, p.visibility, p.memory_date, p.updated_at,
                (SELECT COUNT(*) FROM page_images i WHERE i.page_id = p.id) AS image_count
         FROM memory_pages p WHERE p.author_id = ? ORDER BY p.updated_at DESC LIMIT 3`,
      )
      .bind(uid)
      .all(),
    db
      .prepare(
        'SELECT id, title, note_color, status, updated_at FROM opinions WHERE author_id = ? ORDER BY updated_at DESC LIMIT 4',
      )
      .bind(uid)
      .all(),
  ])

  const val = (idx: number) => Number(counts[idx]?.results[0]?.cnt || 0)
  return c.json({
    counts: {
      opinions: val(0),
      opinions_published: val(1),
      weekly_thoughts: val(2),
      stories: val(3),
      chapters: val(4),
      pages: val(5),
      friends: val(6),
      incoming_requests: val(7),
      shared_with_me: val(8),
      unread_notifications: val(9),
    },
    recent_stories: recentStories.results,
    recent_pages: recentPages.results,
    recent_opinions: recentOpinions.results,
  })
})

// --- BLOCKED USERS (registered before /:username so routes don't collide) ---
usersRoutes.get('/blocks', requireAuth, async (c) => {
  const me = c.get('user')
  const rows = await c.env.DB.prepare(
    `SELECT b.id, b.is_anonymous_block, b.created_at,
            p.id AS blocked_id, p.username, p.display_name, p.avatar_path
     FROM user_blocks b
     JOIN profiles p ON p.id = b.blocked_id
     WHERE b.blocker_id = ?
     ORDER BY b.created_at DESC`,
  )
    .bind(me.id)
    .all<{
      id: string
      is_anonymous_block: number
      created_at: string
      blocked_id: string
      username: string
      display_name: string
      avatar_path: string | null
    }>()

  const items = await Promise.all(
    rows.results.map(async (r) => {
      const isAnon = r.is_anonymous_block === 1
      return {
        id: r.id,
        is_anonymous: isAnon,
        username: isAnon ? null : r.username,
        display_name: isAnon ? 'Anonymous user' : r.display_name,
        avatar_url:
          !isAnon && r.avatar_path
            ? await signMediaUrl(c.env, {
                storagePath: r.avatar_path,
                viewerId: me.id,
                contentType: 'avatar',
                contentId: r.blocked_id,
              })
            : null,
        created_at: r.created_at,
      }
    }),
  )
  return c.json({ items })
})

usersRoutes.delete('/blocks/:blockId', requireAuth, async (c) => {
  const me = c.get('user')
  const blockId = c.req.param('blockId') ?? ''
  const row = await c.env.DB.prepare(
    'SELECT id FROM user_blocks WHERE id = ? AND blocker_id = ?',
  )
    .bind(blockId, me.id)
    .first<{ id: string }>()
  if (!row) throw new ApiError(404, 'not_found', 'Block entry not found.')
  await c.env.DB.prepare('DELETE FROM user_blocks WHERE id = ?').bind(blockId).run()
  return c.json({ message: 'User unblocked.' })
})

usersRoutes.post('/:username/block', requireAuth, async (c) => {
  const me = c.get('user')
  const norm = normalizeUsername(c.req.param('username') ?? '')
  const target = await c.env.DB.prepare('SELECT id, username FROM profiles WHERE lower(username) = ?')
    .bind(norm)
    .first<{ id: string; username: string }>()
  if (!target) throw new ApiError(404, 'not_found', 'User not found.')
  if (target.id === me.id) {
    throw new ApiError(400, 'self_block', 'You cannot block yourself.')
  }
  const now = nowIso()
  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO user_blocks (id, blocker_id, blocked_id, is_anonymous_block, created_at)
       VALUES (?, ?, ?, 0, ?)
       ON CONFLICT (blocker_id, blocked_id) DO UPDATE SET is_anonymous_block = 0`,
    ).bind(crypto.randomUUID(), me.id, target.id, now),
    c.env.DB.prepare(
      'DELETE FROM friendships WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)',
    ).bind(me.id, target.id, target.id, me.id),
    c.env.DB.prepare(
      'DELETE FROM friend_requests WHERE (sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)',
    ).bind(me.id, target.id, target.id, me.id),
    c.env.DB.prepare(
      `UPDATE content_shares SET revoked_at = ?
       WHERE revoked_at IS NULL
         AND ((owner_id = ? AND recipient_id = ?) OR (owner_id = ? AND recipient_id = ?))`,
    ).bind(now, me.id, target.id, target.id, me.id),
  ])
  return c.json({ message: `@${target.username} has been blocked.` })
})

usersRoutes.get('/:username', requireAuth, async (c) => {
  const me = c.get('user')
  const norm = normalizeUsername(c.req.param('username') ?? '')
  const target = await c.env.DB.prepare('SELECT * FROM profiles WHERE lower(username) = ?')
    .bind(norm)
    .first<ProfileRow>()
  if (!target) throw new ApiError(404, 'not_found', 'User not found.')
  return c.json(await toPublicProfile(c.env, me.id, target))
})

// --- FRIENDS ---
friendsRoutes.get('', requireAuth, async (c) => {
  const me = c.get('user')
  const rows = await c.env.DB.prepare(
    `SELECT p.*, f.created_at AS friends_since
     FROM friendships f JOIN profiles p ON p.id = f.friend_id
     WHERE f.user_id = ? ORDER BY p.username ASC`,
  )
    .bind(me.id)
    .all<ProfileRow & { friends_since: string }>()

  const out = await Promise.all(
    rows.results.map(async (p) => ({
      id: p.id,
      username: p.username,
      display_name: p.display_name,
      avatar_url: p.avatar_path
        ? await signMediaUrl(c.env, {
            storagePath: p.avatar_path,
            viewerId: me.id,
            contentType: 'avatar',
            contentId: p.id,
          })
        : null,
      bio: p.bio,
      friends_since: p.friends_since,
    })),
  )
  return c.json(out)
})

friendsRoutes.get('/requests', requireAuth, async (c) => {
  const me = c.get('user')
  const [incoming, outgoing] = await Promise.all([
    c.env.DB.prepare(
      `SELECT fr.id, fr.status, fr.created_at, p.id AS other_id, p.username, p.display_name, p.avatar_path
       FROM friend_requests fr JOIN profiles p ON p.id = fr.sender_id
       WHERE fr.receiver_id = ? AND fr.status = 'pending' ORDER BY fr.created_at DESC`,
    )
      .bind(me.id)
      .all<{
        id: string; status: string; created_at: string
        other_id: string; username: string; display_name: string; avatar_path: string | null
      }>(),
    c.env.DB.prepare(
      `SELECT fr.id, fr.status, fr.created_at, p.id AS other_id, p.username, p.display_name, p.avatar_path
       FROM friend_requests fr JOIN profiles p ON p.id = fr.receiver_id
       WHERE fr.sender_id = ? AND fr.status = 'pending' ORDER BY fr.created_at DESC`,
    )
      .bind(me.id)
      .all<{
        id: string; status: string; created_at: string
        other_id: string; username: string; display_name: string; avatar_path: string | null
      }>(),
  ])

  const mapReq = async (
    direction: 'incoming' | 'outgoing',
    r: {
      id: string; status: string; created_at: string
      other_id: string; username: string; display_name: string; avatar_path: string | null
    },
  ) => ({
    id: r.id,
    direction,
    status: r.status,
    other_user_id: r.other_id,
    other_username: r.username,
    other_display_name: r.display_name,
    other_avatar_url: r.avatar_path
      ? await signMediaUrl(c.env, {
          storagePath: r.avatar_path,
          viewerId: me.id,
          contentType: 'avatar',
          contentId: r.other_id,
        })
      : null,
    created_at: r.created_at,
  })

  return c.json({
    incoming: await Promise.all(incoming.results.map((r) => mapReq('incoming', r))),
    outgoing: await Promise.all(outgoing.results.map((r) => mapReq('outgoing', r))),
  })
})

friendsRoutes.post('/requests', requireAuth, async (c) => {
  const me = c.get('user')
  const body = await readJsonBody<{ username?: string }>(c)
  const uname = normalizeUsername(typeof body.username === 'string' ? body.username : '')
  const target = await c.env.DB.prepare('SELECT * FROM profiles WHERE lower(username) = ?')
    .bind(uname)
    .first<ProfileRow>()
  if (!target) throw new ApiError(404, 'not_found', 'User with that username not found.')
  if (target.id === me.id) {
    throw new ApiError(400, 'self_request', 'You cannot send a friend request to yourself.')
  }
  const blocked = await c.env.DB.prepare(
    'SELECT id FROM user_blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)',
  )
    .bind(me.id, target.id, target.id, me.id)
    .first()
  if (blocked) {
    throw new ApiError(403, 'blocked', 'Cannot send a friend request to this user.')
  }
  if (await areFriends(c.env.DB, me.id, target.id)) {
    throw new ApiError(409, 'already_friends', `You are already friends with @${target.username}.`)
  }
  const existingSent = await c.env.DB.prepare(
    "SELECT id FROM friend_requests WHERE sender_id = ? AND receiver_id = ? AND status = 'pending'",
  )
    .bind(me.id, target.id)
    .first()
  if (existingSent) {
    throw new ApiError(409, 'request_exists', `You already sent a friend request to @${target.username}.`)
  }
  const existingIn = await c.env.DB.prepare(
    "SELECT id FROM friend_requests WHERE sender_id = ? AND receiver_id = ? AND status = 'pending'",
  )
    .bind(target.id, me.id)
    .first()
  if (existingIn) {
    throw new ApiError(
      409,
      'incoming_request_exists',
      `@${target.username} has already sent you a friend request. Check your incoming requests.`,
    )
  }

  const reqId = crypto.randomUUID()
  const now = nowIso()
  await c.env.DB.batch([
    c.env.DB.prepare(
      "INSERT INTO friend_requests (id, sender_id, receiver_id, status, created_at) VALUES (?, ?, ?, 'pending', ?)",
    ).bind(reqId, me.id, target.id, now),
    c.env.DB.prepare(
      `INSERT INTO notifications (id, recipient_id, sender_id, notification_type, title, message, related_content_type, related_content_id, is_read, created_at)
       VALUES (?, ?, ?, 'friend_request', ?, ?, 'friend_request', ?, 0, ?)`,
    ).bind(
      crypto.randomUUID(),
      target.id,
      me.id,
      `@${me.username} sent you a friend request`,
      "Accept to see each other's usernames on published opinions and connect.",
      reqId,
      now,
    ),
  ])

  return c.json(
    {
      id: reqId,
      direction: 'outgoing',
      status: 'pending',
      other_user_id: target.id,
      other_username: target.username,
      other_display_name: target.display_name,
      other_avatar_url: target.avatar_path
        ? await signMediaUrl(c.env, {
            storagePath: target.avatar_path,
            viewerId: me.id,
            contentType: 'avatar',
            contentId: target.id,
          })
        : null,
      created_at: now,
    },
    201,
  )
})

friendsRoutes.post('/requests/:requestId/accept', requireAuth, async (c) => {
  const me = c.get('user')
  const reqId = c.req.param('requestId')
  const fr = await c.env.DB.prepare('SELECT * FROM friend_requests WHERE id = ?')
    .bind(reqId)
    .first<{ id: string; sender_id: string; receiver_id: string; status: string }>()
  if (!fr) throw new ApiError(404, 'not_found', 'Friend request not found.')
  if (fr.receiver_id !== me.id) {
    throw new ApiError(403, 'forbidden', 'Only the recipient can accept this friend request.')
  }
  if (fr.status !== 'pending') {
    throw new ApiError(409, 'request_not_pending', 'This friend request is no longer pending.')
  }

  const now = nowIso()
  await c.env.DB.batch([
    c.env.DB.prepare(
      "UPDATE friend_requests SET status = 'accepted', responded_at = ? WHERE id = ?",
    ).bind(now, fr.id),
    c.env.DB.prepare(
      'INSERT OR IGNORE INTO friendships (id, user_id, friend_id, created_at) VALUES (?, ?, ?, ?)',
    ).bind(crypto.randomUUID(), me.id, fr.sender_id, now),
    c.env.DB.prepare(
      'INSERT OR IGNORE INTO friendships (id, user_id, friend_id, created_at) VALUES (?, ?, ?, ?)',
    ).bind(crypto.randomUUID(), fr.sender_id, me.id, now),
    c.env.DB.prepare(
      `INSERT INTO notifications (id, recipient_id, sender_id, notification_type, title, message, related_content_type, related_content_id, is_read, created_at)
       VALUES (?, ?, ?, 'friend_accepted', ?, ?, 'profile', ?, 0, ?)`,
    ).bind(
      crypto.randomUUID(),
      fr.sender_id,
      me.id,
      `@${me.username} accepted your friend request`,
      'You are now friends! Their published opinions will now show their username.',
      me.id,
      now,
    ),
  ])
  return c.json({ message: 'Friend request accepted.' })
})

friendsRoutes.post('/requests/:requestId/reject', requireAuth, async (c) => {
  const me = c.get('user')
  const reqId = c.req.param('requestId')
  const fr = await c.env.DB.prepare('SELECT id, receiver_id, status FROM friend_requests WHERE id = ?')
    .bind(reqId)
    .first<{ id: string; receiver_id: string; status: string }>()
  if (!fr) throw new ApiError(404, 'not_found', 'Friend request not found.')
  if (fr.receiver_id !== me.id) throw new ApiError(403, 'forbidden', 'Only the recipient can reject.')
  if (fr.status !== 'pending') {
    throw new ApiError(409, 'request_not_pending', 'This friend request is no longer pending.')
  }
  await c.env.DB.prepare("UPDATE friend_requests SET status = 'rejected', responded_at = ? WHERE id = ?")
    .bind(nowIso(), reqId)
    .run()
  return c.json({ message: 'Friend request declined.' })
})

friendsRoutes.delete('/requests/:requestId', requireAuth, async (c) => {
  const me = c.get('user')
  const reqId = c.req.param('requestId')
  const fr = await c.env.DB.prepare('SELECT id, sender_id, status FROM friend_requests WHERE id = ?')
    .bind(reqId)
    .first<{ id: string; sender_id: string; status: string }>()
  if (!fr) throw new ApiError(404, 'not_found', 'Friend request not found.')
  if (fr.sender_id !== me.id) throw new ApiError(403, 'forbidden', 'Only the sender can cancel.')
  if (fr.status !== 'pending') {
    throw new ApiError(409, 'request_not_pending', 'This friend request is no longer pending.')
  }
  await c.env.DB.prepare("UPDATE friend_requests SET status = 'cancelled', responded_at = ? WHERE id = ?")
    .bind(nowIso(), reqId)
    .run()
  return c.json({ message: 'Friend request cancelled.' })
})

friendsRoutes.delete('/:friendUserId', requireAuth, async (c) => {
  const me = c.get('user')
  const otherId = c.req.param('friendUserId')
  const res = await c.env.DB.prepare(
    'DELETE FROM friendships WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)',
  )
    .bind(me.id, otherId, otherId, me.id)
    .run()
  if ((res.meta?.changes || 0) === 0) throw new ApiError(404, 'not_found', 'Friendship not found.')
  return c.json({ message: 'Friend removed.' })
})

friendsRoutes.post('/invites', requireAuth, async (c) => {
  const me = c.get('user')
  const body = await readJsonBody<{ note?: string; expires_days?: number }>(c)
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 280) : ''
  const days = Math.min(Math.max(Number(body.expires_days || 14), 1), 90)
  const token = generateOpaqueToken(24)
  const now = nowIso()
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString()

  await c.env.DB.prepare(
    'INSERT INTO invite_links (id, token, inviter_id, note, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  )
    .bind(crypto.randomUUID(), token, me.id, note, expiresAt, now)
    .run()

  const origin = (c.env.FRONTEND_URL || new URL(c.req.url).origin).replace(/\/$/, '')
  return c.json(
    {
      token,
      invite_url: `${origin}/invite/${token}`,
      expires_at: expiresAt,
      note,
    },
    201,
  )
})

// Public endpoint — NEVER exposes any private content or email
friendsRoutes.get('/invites/:token', async (c) => {
  const token = c.req.param('token').trim()
  const row = await c.env.DB.prepare(
    `SELECT i.note, i.expires_at, i.used_by, p.username, p.display_name
     FROM invite_links i JOIN profiles p ON p.id = i.inviter_id
     WHERE i.token = ?`,
  )
    .bind(token)
    .first<{ note: string; expires_at: string; used_by: string | null; username: string; display_name: string }>()
  if (!row || row.used_by || row.expires_at < nowIso()) {
    return c.json({ valid: false })
  }
  return c.json({
    valid: true,
    inviter_username: row.username,
    inviter_display_name: row.display_name,
    note: row.note,
    expires_at: row.expires_at,
  })
})
