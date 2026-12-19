# Supabase Setup Guide — Dear Diary

Dear Diary supports **full Supabase cloud mode** (PostgreSQL + Auth + Storage + Realtime) as well as a **real local development mode** (SQLite + local JWT Auth + private local disk storage + SSE realtime) so you can develop and test immediately without cloud keys.

## 1. Create a Supabase Project

1. Sign in at [supabase.com](https://supabase.com) and create a new project.
2. Open **SQL Editor** and run the migrations in order:
   - `supabase/migrations/0001_initial_schema.sql`
   - `supabase/migrations/0002_rls_and_storage.sql`
   (Alternatively, install Supabase CLI and run `supabase db push`.)
3. Confirm under **Storage** that the **private** bucket `memory-pages` was created (`public = false`, max 10 MB, image MIME types only).
4. Confirm under **Database → Publications → supabase_realtime** that `notifications` is enabled.

## 2. Collect Your Credentials

From **Project Settings**:
- **Database → Connection string (URI)** → `DATABASE_URL` (replace scheme with `postgresql+psycopg://`)
- **API → Project URL** → `SUPABASE_URL` & `VITE_SUPABASE_URL`
- **API → anon public key** → `SUPABASE_ANON_KEY` & `VITE_SUPABASE_ANON_KEY`
- **API → service_role secret key** → `SUPABASE_SERVICE_ROLE_KEY` (**backend `.env` ONLY — never put this in `frontend/.env`!**)
- **API → JWT Secret** → `SUPABASE_JWT_SECRET` (backend `.env` ONLY)

## 3. Configure Environment Variables

### `backend/.env`
```env
ENV=production
AUTH_BACKEND=supabase
STORAGE_BACKEND=supabase
DATABASE_URL=postgresql+psycopg://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres
SUPABASE_URL=https://<ref>.supabase.co
SUPABASE_ANON_KEY=<your-anon-key>
SUPABASE_SERVICE_ROLE_KEY=<your-service-role-key>
SUPABASE_JWT_SECRET=<your-jwt-secret>
SUPABASE_STORAGE_BUCKET=memory-pages
MEDIA_SIGNING_SECRET=<random-32-byte-secret>
EXPOSE_DEV_RESET_LINK=false
CORS_ORIGINS=https://your-frontend-domain.com
FRONTEND_URL=https://your-frontend-domain.com
```

### `frontend/.env`
```env
VITE_API_BASE_URL=https://your-backend-api.com/api/v1
VITE_SUPABASE_URL=https://<ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your-anon-key>
VITE_AUTH_MODE=supabase
```

> **Security note:** Never place `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, or `DATABASE_URL` in any `VITE_*` variable or frontend file.
