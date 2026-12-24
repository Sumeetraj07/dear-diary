import { Hono } from 'hono'
import {
  generateOpaqueToken,
  hashPassword,
  sha256Hex,
  signJwt,
  verifyPassword,
} from '../crypto'
import { deleteMediaBlobs } from '../media_store'
import { verifyGoogleIdToken } from '../google_auth'
import {
  ApiError,
  getJwtSecret,
  nowIso,
  readJsonBody,
  requireAuth,
  serializeMe,
  validateEmailFormat,
  validateUsernameFormat,
  type AppContext,
  type ProfileRow,
} from '../helpers'

export const authRoutes = new Hono<AppContext>()

authRoutes.get('/config', (c) => {
  return c.json({
    app_name: c.env.APP_NAME || 'Dear Diary API',
    auth_backend: 'cloudflare-d1',
    storage_backend: 'cloudflare-d1',
    max_upload_size_mb: Number(c.env.MAX_UPLOAD_SIZE_MB || '4'),
    google_client_id: (c.env.GOOGLE_CLIENT_ID || '').trim() || null,
  })
})

function suggestUsernameFromEmail(email: string): string {
  const base = (email.split('@')[0] || 'writer')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 18)
  return base.length >= 3 ? base : `${base || 'diary'}_user`
}

authRoutes.post('/google', async (c) => {
  const clientId = (c.env.GOOGLE_CLIENT_ID || '').trim()
  if (!clientId) {
    throw new ApiError(503, 'google_auth_unconfigured', 'Google Sign-In is not configured yet.')
  }

  const body = await readJsonBody<{
    credential?: string
    username?: string
    display_name?: string
    invite_token?: string
  }>(c)
  const credential = typeof body.credential === 'string' ? body.credential.trim() : ''
  if (!credential) {
    throw new ApiError(400, 'missing_credential', 'Google sign-in credential is required.')
  }

  const g = await verifyGoogleIdToken(credential, clientId)
  const db = c.env.DB

  // 1. Existing user matched by google_sub
  let profile = await db
    .prepare('SELECT * FROM profiles WHERE google_sub = ?')
    .bind(g.sub)
    .first<ProfileRow>()

  // 2. Existing user matched by verified email -> safely link google_sub
  if (!profile) {
    const byEmail = await db
      .prepare('SELECT * FROM profiles WHERE lower(email) = ?')
      .bind(g.email)
      .first<ProfileRow>()
    if (byEmail) {
      if (byEmail.google_sub && byEmail.google_sub !== g.sub) {
        throw new ApiError(409, 'google_link_conflict', 'This email is already linked to a different Google account.')
      }
      await db
        .prepare('UPDATE profiles SET google_sub = ?, updated_at = ? WHERE id = ?')
        .bind(g.sub, nowIso(), byEmail.id)
        .run()
      profile = (await db.prepare('SELECT * FROM profiles WHERE id = ?').bind(byEmail.id).first<ProfileRow>())!
    }
  }

  if (profile) {
    const { token, expiresAt } = await signJwt(
      { sub: profile.id, username: profile.username, iss: 'dear-diary', type: 'access' },
      getJwtSecret(c.env),
      7 * 24 * 60 * 60,
    )
    return c.json({
      status: 'ok',
      access_token: token,
      token_type: 'bearer',
      expires_at: expiresAt,
      user: await serializeMe(c.env, profile),
    })
  }

  // 3. Brand-new Google user -> ask for unique @username first before creating profile
  const requestedUsername = typeof body.username === 'string' ? body.username.trim() : ''
  if (!requestedUsername) {
    const rawSuggestion = suggestUsernameFromEmail(g.email)
    const taken = await db
      .prepare('SELECT id FROM profiles WHERE lower(username) = ?')
      .bind(rawSuggestion)
      .first()
    const suggested = taken
      ? `${rawSuggestion.slice(0, 19)}_${Math.floor(100 + Math.random() * 899)}`
      : rawSuggestion
    return c.json({
      status: 'needs_username',
      email: g.email,
      suggested_name: g.name,
      suggested_username: suggested,
    })
  }

  const uCheck = validateUsernameFormat(requestedUsername)
  if (!uCheck.ok) {
    throw new ApiError(400, 'invalid_username', uCheck.reason || 'Invalid username.')
  }
  const dup = await db
    .prepare('SELECT id FROM profiles WHERE lower(username) = ?')
    .bind(uCheck.username)
    .first()
  if (dup) {
    throw new ApiError(409, 'username_taken', 'This username is already taken. Please choose another.')
  }

  const displayName = (
    typeof body.display_name === 'string' && body.display_name.trim()
      ? body.display_name.trim()
      : g.name
  ).slice(0, 80)
  const id = crypto.randomUUID()
  const now = nowIso()

  await db
    .prepare(
      `INSERT INTO profiles (id, username, display_name, email, google_sub, bio, friends_only_sharing, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, '', 0, ?, ?)`,
    )
    .bind(id, uCheck.username, displayName, g.email, g.sub, now, now)
    .run()

  // Connect invite if supplied
  if (typeof body.invite_token === 'string' && body.invite_token.trim()) {
    const inv = await db
      .prepare(
        'SELECT id, inviter_id, used_by, expires_at FROM invite_links WHERE token = ?',
      )
      .bind(body.invite_token.trim())
      .first<{ id: string; inviter_id: string; used_by: string | null; expires_at: string }>()
    if (inv && !inv.used_by && inv.expires_at > now && inv.inviter_id !== id) {
      await db.batch([
        db
          .prepare('UPDATE invite_links SET used_by = ?, used_at = ? WHERE id = ?')
          .bind(id, now, inv.id),
        db
          .prepare(
            'INSERT OR IGNORE INTO friendships (id, user_id, friend_id, created_at) VALUES (?, ?, ?, ?)',
          )
          .bind(crypto.randomUUID(), inv.inviter_id, id, now),
        db
          .prepare(
            'INSERT OR IGNORE INTO friendships (id, user_id, friend_id, created_at) VALUES (?, ?, ?, ?)',
          )
          .bind(crypto.randomUUID(), id, inv.inviter_id, now),
      ])
    }
  }

  const created = (await db.prepare('SELECT * FROM profiles WHERE id = ?').bind(id).first<ProfileRow>())!
  const { token, expiresAt } = await signJwt(
    { sub: created.id, username: created.username, iss: 'dear-diary', type: 'access' },
    getJwtSecret(c.env),
    7 * 24 * 60 * 60,
  )
  return c.json(
    {
      status: 'ok',
      access_token: token,
      token_type: 'bearer',
      expires_at: expiresAt,
      user: await serializeMe(c.env, created),
    },
    201,
  )
})

authRoutes.get('/check-username', async (c) => {
  const raw = c.req.query('username') || ''
  const check = validateUsernameFormat(raw)
  if (!check.ok) {
    return c.json({ username: check.username, available: false, reason: check.reason })
  }
  const existing = await c.env.DB.prepare('SELECT id FROM profiles WHERE lower(username) = ?')
    .bind(check.username)
    .first<{ id: string }>()
  if (existing) {
    return c.json({
      username: check.username,
      available: false,
      reason: 'This username is already taken.',
    })
  }
  return c.json({ username: check.username, available: true, reason: null })
})

authRoutes.post('/register', async (c) => {
  const body = await readJsonBody<{
    email?: string
    password?: string
    username?: string
    display_name?: string
    invite_token?: string
  }>(c)

  const email = typeof body.email === 'string' ? validateEmailFormat(body.email) : null
  if (!email) {
    throw new ApiError(422, 'invalid_email', 'Please enter a valid email address (e.g. you@example.com).')
  }
  const password = typeof body.password === 'string' ? body.password : ''
  if (password.length < 8 || password.length > 128) {
    throw new ApiError(422, 'invalid_password', 'Password must be between 8 and 128 characters.')
  }
  const displayName = typeof body.display_name === 'string' ? body.display_name.trim() : ''
  if (!displayName || displayName.length > 80) {
    throw new ApiError(422, 'invalid_display_name', 'Display name is required (max 80 characters).')
  }
  const uCheck = validateUsernameFormat(typeof body.username === 'string' ? body.username : '')
  if (!uCheck.ok) {
    throw new ApiError(400, 'invalid_username', uCheck.reason || 'Invalid username.')
  }

  const [dupUser, dupEmail] = await Promise.all([
    c.env.DB.prepare('SELECT id FROM profiles WHERE lower(username) = ?')
      .bind(uCheck.username)
      .first(),
    c.env.DB.prepare('SELECT id FROM profiles WHERE lower(email) = ?').bind(email).first(),
  ])
  if (dupUser) {
    throw new ApiError(409, 'username_taken', 'This username is already taken. Please choose another.')
  }
  if (dupEmail) {
    throw new ApiError(409, 'email_taken', 'An account with this email already exists.')
  }

  const id = crypto.randomUUID()
  const now = nowIso()
  const passwordHash = await hashPassword(password)

  try {
    await c.env.DB.batch([
      c.env.DB.prepare(
        `INSERT INTO profiles (id, username, display_name, email, bio, friends_only_sharing, created_at, updated_at)
         VALUES (?, ?, ?, ?, '', 0, ?, ?)`,
      ).bind(id, uCheck.username, displayName, email, now, now),
      c.env.DB.prepare(
        'INSERT INTO local_credentials (profile_id, password_hash, updated_at) VALUES (?, ?, ?)',
      ).bind(id, passwordHash, now),
    ])
  } catch {
    throw new ApiError(409, 'account_conflict', 'Username or email is already registered.')
  }

  if (typeof body.invite_token === 'string' && body.invite_token.trim()) {
    const invite = await c.env.DB.prepare(
      'SELECT id, inviter_id, expires_at, used_by FROM invite_links WHERE token = ?',
    )
      .bind(body.invite_token.trim())
      .first<{ id: string; inviter_id: string; expires_at: string; used_by: string | null }>()
    if (invite && !invite.used_by && invite.inviter_id !== id && invite.expires_at > now) {
      await c.env.DB.batch([
        c.env.DB.prepare('UPDATE invite_links SET used_by = ?, used_at = ? WHERE id = ?').bind(
          id,
          now,
          invite.id,
        ),
        c.env.DB.prepare(
          `INSERT INTO notifications (id, recipient_id, sender_id, notification_type, title, message, related_content_type, related_content_id, is_read, created_at)
           VALUES (?, ?, ?, 'invite_accepted', ?, ?, 'profile', ?, 0, ?)`,
        ).bind(
          crypto.randomUUID(),
          invite.inviter_id,
          id,
          `@${uCheck.username} joined via your invite!`,
          'Send them a friend request to connect and share stories.',
          id,
          now,
        ),
      ])
    }
  }

  const profile = (await c.env.DB.prepare('SELECT * FROM profiles WHERE id = ?')
    .bind(id)
    .first<ProfileRow>())!
  const { token, expiresAt } = await signJwt(
    { sub: id, username: profile.username, iss: 'dear-diary', type: 'access' },
    getJwtSecret(c.env),
    7 * 24 * 60 * 60,
  )
  return c.json(
    {
      access_token: token,
      token_type: 'bearer',
      expires_at: expiresAt,
      user: await serializeMe(c.env, profile),
    },
    201,
  )
})

authRoutes.post('/login', async (c) => {
  const body = await readJsonBody<{ email?: string; password?: string }>(c)
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const password = typeof body.password === 'string' ? body.password : ''
  if (!email || !password) {
    throw new ApiError(401, 'unauthorized', 'Invalid email or password.')
  }

  const profile = await c.env.DB.prepare('SELECT * FROM profiles WHERE lower(email) = ?')
    .bind(email)
    .first<ProfileRow>()
  if (!profile) throw new ApiError(401, 'unauthorized', 'Invalid email or password.')

  const cred = await c.env.DB.prepare(
    'SELECT password_hash FROM local_credentials WHERE profile_id = ?',
  )
    .bind(profile.id)
    .first<{ password_hash: string }>()
  if (!cred || !(await verifyPassword(password, cred.password_hash))) {
    throw new ApiError(401, 'unauthorized', 'Invalid email or password.')
  }

  const { token, expiresAt } = await signJwt(
    { sub: profile.id, username: profile.username, iss: 'dear-diary', type: 'access' },
    getJwtSecret(c.env),
    7 * 24 * 60 * 60,
  )
  return c.json({
    access_token: token,
    token_type: 'bearer',
    expires_at: expiresAt,
    user: await serializeMe(c.env, profile),
  })
})

authRoutes.post('/logout', (c) => c.json({ message: 'Signed out successfully.' }))

authRoutes.post('/forgot-password', async (c) => {
  const body = await readJsonBody<{ email?: string }>(c)
  const genericMsg =
    'If an account matches that email address, a password reset link has been prepared.'
  const email = typeof body.email === 'string' ? validateEmailFormat(body.email) : null
  if (!email) return c.json({ message: genericMsg, dev_reset_link: null })

  const profile = await c.env.DB.prepare('SELECT id FROM profiles WHERE lower(email) = ?')
    .bind(email)
    .first<{ id: string }>()
  if (!profile) return c.json({ message: genericMsg, dev_reset_link: null })

  const rawToken = generateOpaqueToken(32)
  const tokenHash = await sha256Hex(rawToken)
  const now = nowIso()
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString()

  await c.env.DB.prepare(
    `INSERT INTO password_reset_tokens (id, profile_id, token_hash, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?)`,
  )
    .bind(crypto.randomUUID(), profile.id, tokenHash, expiresAt, now)
    .run()

  // Never leak reset tokens in production; email provider (e.g. Cloudflare Email Service / Resend) sends them.
  const devResetLink =
    c.env.ENV !== 'production'
      ? `${(c.env.FRONTEND_URL || new URL(c.req.url).origin).replace(/\/$/, '')}/reset-password?token=${rawToken}`
      : null

  return c.json({ message: genericMsg, dev_reset_link: devResetLink })
})

authRoutes.post('/reset-password', async (c) => {
  const body = await readJsonBody<{ token?: string; new_password?: string }>(c)
  const rawToken = typeof body.token === 'string' ? body.token.trim() : ''
  const newPassword = typeof body.new_password === 'string' ? body.new_password : ''
  if (rawToken.length < 16) {
    throw new ApiError(400, 'invalid_reset_token', 'Invalid password reset token.')
  }
  if (newPassword.length < 8 || newPassword.length > 128) {
    throw new ApiError(422, 'invalid_password', 'Password must be between 8 and 128 characters.')
  }

  const tokenHash = await sha256Hex(rawToken)
  const row = await c.env.DB.prepare(
    'SELECT id, profile_id, expires_at, used_at FROM password_reset_tokens WHERE token_hash = ?',
  )
    .bind(tokenHash)
    .first<{ id: string; profile_id: string; expires_at: string; used_at: string | null }>()
  if (!row || row.used_at) {
    throw new ApiError(
      400,
      'invalid_reset_token',
      'This password reset link is invalid or has already been used.',
    )
  }
  if (row.expires_at < nowIso()) {
    throw new ApiError(
      400,
      'expired_reset_token',
      'This password reset link has expired. Please request a new one.',
    )
  }

  const passwordHash = await hashPassword(newPassword)
  const now = nowIso()
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE local_credentials SET password_hash = ?, updated_at = ? WHERE profile_id = ?').bind(
      passwordHash,
      now,
      row.profile_id,
    ),
    c.env.DB.prepare('UPDATE password_reset_tokens SET used_at = ? WHERE id = ?').bind(now, row.id),
  ])

  return c.json({ message: 'Password updated successfully. You can now sign in.' })
})

authRoutes.get('/me', requireAuth, async (c) => {
  return c.json(await serializeMe(c.env, c.get('user')))
})

authRoutes.patch('/me', requireAuth, async (c) => {
  const user = c.get('user')
  const body = await readJsonBody<{
    display_name?: string
    bio?: string
    friends_only_sharing?: boolean
  }>(c)

  let displayName = user.display_name
  if (body.display_name !== undefined) {
    const trimmed = String(body.display_name).trim()
    if (!trimmed || trimmed.length > 80) {
      throw new ApiError(400, 'invalid_display_name', 'Display name must be 1–80 characters.')
    }
    displayName = trimmed
  }
  const bio = body.bio !== undefined ? String(body.bio).trim().slice(0, 500) : user.bio
  const fos =
    body.friends_only_sharing !== undefined
      ? body.friends_only_sharing
        ? 1
        : 0
      : user.friends_only_sharing
  const now = nowIso()

  await c.env.DB.prepare(
    'UPDATE profiles SET display_name = ?, bio = ?, friends_only_sharing = ?, updated_at = ? WHERE id = ?',
  )
    .bind(displayName, bio, fos, now, user.id)
    .run()

  const updated = (await c.env.DB.prepare('SELECT * FROM profiles WHERE id = ?')
    .bind(user.id)
    .first<ProfileRow>())!
  return c.json(await serializeMe(c.env, updated))
})

authRoutes.delete('/me', requireAuth, async (c) => {
  const user = c.get('user')
  const body = await readJsonBody<{ password?: string; confirm_username?: string }>(c)

  const cred = await c.env.DB.prepare(
    'SELECT password_hash FROM local_credentials WHERE profile_id = ?',
  )
    .bind(user.id)
    .first<{ password_hash: string }>()

  if (cred) {
    const password = typeof body.password === 'string' ? body.password : ''
    if (!password) {
      throw new ApiError(400, 'password_required', 'Please enter your password to delete your account.')
    }
    if (!(await verifyPassword(password, cred.password_hash))) {
      throw new ApiError(401, 'invalid_password', 'Incorrect password. Account was not deleted.')
    }
  } else {
    // Google-only accounts have no password: require exact @username confirmation.
    const typed =
      typeof body.confirm_username === 'string'
        ? body.confirm_username.trim().replace(/^@+/, '').toLowerCase()
        : ''
    if (typed !== user.username.toLowerCase()) {
      throw new ApiError(
        400,
        'confirm_required',
        `Please type your username (${user.username}) to confirm account deletion.`,
      )
    }
  }

  const db = c.env.DB
  const [storyCovers, pageImgs, noteImgs, userOpinions, userThoughts, userStories, userPages] =
    await Promise.all([
      db
        .prepare('SELECT cover_image AS path FROM stories WHERE author_id = ? AND cover_image IS NOT NULL')
        .bind(user.id)
        .all<{ path: string }>(),
      db
        .prepare(
          'SELECT i.storage_path AS path FROM page_images i JOIN memory_pages p ON p.id = i.page_id WHERE p.author_id = ?',
        )
        .bind(user.id)
        .all<{ path: string }>(),
      db
        .prepare(
          `SELECT storage_path AS path FROM note_images
           WHERE (note_type = 'opinion' AND note_id IN (SELECT id FROM opinions WHERE author_id = ?))
              OR (note_type = 'weekly_thought' AND note_id IN (SELECT id FROM weekly_thoughts WHERE author_id = ?))`,
        )
        .bind(user.id, user.id)
        .all<{ path: string }>(),
      db.prepare('SELECT id FROM opinions WHERE author_id = ?').bind(user.id).all<{ id: string }>(),
      db.prepare('SELECT id FROM weekly_thoughts WHERE author_id = ?').bind(user.id).all<{ id: string }>(),
      db.prepare('SELECT id FROM stories WHERE author_id = ?').bind(user.id).all<{ id: string }>(),
      db.prepare('SELECT id FROM memory_pages WHERE author_id = ?').bind(user.id).all<{ id: string }>(),
    ])

  const blobPaths = [
    ...(user.avatar_path ? [user.avatar_path] : []),
    ...storyCovers.results.map((r) => r.path),
    ...pageImgs.results.map((r) => r.path),
    ...noteImgs.results.map((r) => r.path),
  ].filter(Boolean)

  const cleanupStmts: D1PreparedStatement[] = [
    db
      .prepare(
        `DELETE FROM note_images
         WHERE (note_type = 'opinion' AND note_id IN (SELECT id FROM opinions WHERE author_id = ?))
            OR (note_type = 'weekly_thought' AND note_id IN (SELECT id FROM weekly_thoughts WHERE author_id = ?))`,
      )
      .bind(user.id, user.id),
    db
      .prepare(
        `DELETE FROM content_reactions
         WHERE (content_type = 'opinion' AND content_id IN (SELECT id FROM opinions WHERE author_id = ?))
            OR (content_type = 'weekly_thought' AND content_id IN (SELECT id FROM weekly_thoughts WHERE author_id = ?))`,
      )
      .bind(user.id, user.id),
    db
      .prepare(
        `DELETE FROM content_reports
         WHERE (content_type = 'opinion' AND content_id IN (SELECT id FROM opinions WHERE author_id = ?))
            OR (content_type = 'weekly_thought' AND content_id IN (SELECT id FROM weekly_thoughts WHERE author_id = ?))`,
      )
      .bind(user.id, user.id),
    db
      .prepare(
        `DELETE FROM note_tags
         WHERE (content_type = 'opinion' AND content_id IN (SELECT id FROM opinions WHERE author_id = ?))
            OR (content_type = 'weekly_thought' AND content_id IN (SELECT id FROM weekly_thoughts WHERE author_id = ?))`,
      )
      .bind(user.id, user.id),
  ]

  // Remove orphaned content_shares/notifications referencing deleted content (profile deletion cascades owned rows).
  const typedRefs: Array<[string, string[]]> = [
    ['opinion', userOpinions.results.map((r) => r.id)],
    ['weekly_thought', userThoughts.results.map((r) => r.id)],
    ['story', userStories.results.map((r) => r.id)],
    ['page', userPages.results.map((r) => r.id)],
  ]
  for (const [ctype, ids] of typedRefs) {
    if (ids.length === 0) continue
    const placeholders = ids.map(() => '?').join(',')
    cleanupStmts.push(
      db
        .prepare(`DELETE FROM notifications WHERE related_content_type = ? AND related_content_id IN (${placeholders})`)
        .bind(ctype, ...ids),
    )
  }

  cleanupStmts.push(db.prepare('DELETE FROM profiles WHERE id = ?').bind(user.id))
  await db.batch(cleanupStmts)

  if (blobPaths.length > 0) {
    c.executionCtx.waitUntil(deleteMediaBlobs(db, blobPaths))
  }

  return c.json({ message: 'Your account and associated data have been permanently deleted.' })
})
