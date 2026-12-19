# Deploy Dear Diary 100% Free on Cloudflare (Workers + D1)

**Live URL:** https://dear-diary.rajsumeet32.workers.dev

Dear Diary runs **100% on Cloudflare's free tier** — zero credit card, zero R2 activation, and zero separate backend server needed:
- **Frontend:** React + Vite SPA served via Cloudflare Workers Static Assets (`frontend/dist`)
- **API:** Hono TypeScript Worker (`worker/src/`)
- **Database & Photo Storage:** Cloudflare D1 (`dear-diary-db`, UUID `6dae51e6-aa23-4fe1-999a-3af7f5db9637`) — uploaded photos are stored as chunked raw binary BLOBs (512 KB per chunk, up to 4 MB per photo, never base64) in `media_blobs` and streamed via short-lived signed URLs that re-check live permissions on every request.
- **Secrets:** `JWT_SECRET` and `MEDIA_SIGNING_SECRET` are stored encrypted via `wrangler secret put` (never committed to git).

## Redeploying updates
```powershell
npm run db:migrate:remote   # only when adding new SQL migrations in worker/migrations/
npm run deploy
```

## Optional: GitHub auto-deploys (Workers Builds)
Connect `https://github.com/Sumeetraj07/dear-diary` in Cloudflare Dashboard → **Workers & Pages → `dear-diary` → Settings → Build**:
- Build command: `npm run build:frontend`
- Deploy command: `npx wrangler deploy`
- Keep `JWT_SECRET` and `MEDIA_SIGNING_SECRET` in **Settings → Variables and Secrets**.

## Optional: Upgrade photo storage to R2 later
If you later enable Cloudflare R2 for larger photo volumes, add an `r2_buckets` binding back to `wrangler.jsonc` and swap `worker/src/media_store.ts` to read/write R2 objects instead of `media_blobs`.
