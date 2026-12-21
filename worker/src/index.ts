import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { ApiError, type AppContext, type WorkerBindings } from './helpers'
import { authRoutes } from './routes/auth'
import { friendsRoutes, usersRoutes } from './routes/social'
import { opinionsRoutes, weeklyThoughtsRoutes } from './routes/notes'
import { storiesRoutes } from './routes/stories'
import { pagesRoutes } from './routes/pages'
import { notificationsRoutes, sharingRoutes, uploadsRoutes } from './routes/media'
import { musicRoutes } from './routes/music'

const app = new Hono<AppContext>()

app.use(
  '/api/*',
  cors({
    origin: (origin) => origin || '*',
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  }),
)

app.onError((err, c) => {
  if (err instanceof ApiError) {
    return c.json({ error: { code: err.code, message: err.message } }, err.status as 400)
  }
  console.error(
    JSON.stringify({
      message: 'unhandled worker error',
      error: err instanceof Error ? err.message : String(err),
      method: c.req.method,
      path: new URL(c.req.url).pathname,
    }),
  )
  return c.json(
    { error: { code: 'internal_error', message: 'An unexpected error occurred.' } },
    500,
  )
})

app.get('/health', (c) =>
  c.json({ status: 'ok', runtime: 'cloudflare-workers', philosophy: 'Prima che diventi un ricordo.' }),
)

const api = app.basePath('/api/v1')
api.route('/auth', authRoutes)
api.route('/users', usersRoutes)
api.route('/friends', friendsRoutes)
api.route('/opinions', opinionsRoutes)
api.route('/weekly-thoughts', weeklyThoughtsRoutes)
api.route('/stories', storiesRoutes)
api.route('/pages', pagesRoutes)
api.route('/uploads', uploadsRoutes)
api.route('/sharing', sharingRoutes)
api.route('/notifications', notificationsRoutes)
api.route('/music', musicRoutes)

api.all('*', (c) =>
  c.json({ error: { code: 'not_found', message: 'API endpoint not found.' } }, 404),
)

export default {
  async fetch(request: Request, env: WorkerBindings, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname.startsWith('/api/') || url.pathname === '/health') {
      return app.fetch(request, env, ctx)
    }
    return env.ASSETS.fetch(request)
  },
} satisfies ExportedHandler<WorkerBindings>
