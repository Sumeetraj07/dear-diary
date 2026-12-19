# Dear Diary

> *"Prima che diventi un ricordo."* — Before it becomes a memory.

A personal journal, opinion, and multi-chapter storytelling platform built with **React + TypeScript + Tailwind CSS**, **FastAPI + SQLAlchemy**, and **Supabase** (PostgreSQL, Auth, Storage, Realtime) with full parity for local self-hosted development.

## Key Features

- **Accounts & Unique Usernames**: Multi-user email/password authentication with database-enforced case-insensitive unique `@username`s and single-use password reset tokens.
- **Opinions & Weekly Thought**: Interactive layered digital sticky-note stacks. Notes are strictly private drafts until explicitly published.
- **Backend-Enforced Anonymity on Opinion Wall**: Accepted friends (and the author) see `@username`; non-friends strictly see `"Anonymous"` with zero author metadata exposed in API JSON, HTML, headers, or search probing.
- **Story Time (Multi-Chapter Collections)**: One parent story → unlimited ordered chapters. Reorder, edit, and save chapters anytime without ever auto-publishing. Explicit publishing modal with title, description, cover photo, visibility, and chapter preview.
- **Pages (Visual Memory Archive)**: Interactive blue stacked-paper archive opening into scrapbook photo pages. Multi-image device uploads validated by magic bytes, stored outside the DB (Supabase Storage or private local storage), served via short-lived signed URLs that re-check live database authorization on every fetch.
- **Username-Based Private Sharing & Live Notifications**: Share directly by `@username` (independent of friendship unless owner enables friends-only sharing), revoke access instantaneously (including active photo URLs!), generate safe registration invite links that never expose private content, and receive live notifications (Supabase Realtime in cloud mode / Server-Sent Events in local mode).
- **Responsive + Native 3024 × 1964 Design**: Scales crisply from mobile phones up to 3024 × 1964 Retina displays using the Dear Diary `#F7FE53` yellow + `#227DFF` blue palette.

## Project Structure

```text
dear diary/
├── backend/              # FastAPI REST API, SQLAlchemy models, privacy & storage layers, pytest suite
├── frontend/             # React + TypeScript + Vite + Tailwind CSS application
└── supabase/migrations/  # Idempotent PostgreSQL DDL, RLS policies, anonymous RPC, and private storage bucket
```

## Quick Start (Local Mode)

No cloud credentials are required to run and test the entire full-stack application locally (SQLite + local JWT Auth + private local disk storage + SSE live notifications).

### 1. Backend
```powershell
cd backend
.\.venv\Scripts\activate
uvicorn app.main:app --reload --port 8000
```
Run automated API & security tests:
```powershell
cd backend
.\.venv\Scripts\python -m pytest -v
```

### 2. Frontend
```powershell
cd frontend
npm run dev
```
Open `http://localhost:5173`.

## Switching to Supabase Cloud Mode

See [SETUP_SUPABASE.md](./SETUP_SUPABASE.md) for the exact SQL migrations and environment variables (`DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`).

**Security note:** Never place `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, or `DATABASE_URL` in frontend code or `VITE_*` variables.
