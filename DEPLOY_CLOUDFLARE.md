# Deploy Dear Diary 100% on Cloudflare (Workers + D1 + Private R2)

Everything is pre-configured in [`wrangler.jsonc`](./wrangler.jsonc) to host the **React + Vite frontend** (Workers Static Assets), **Hono REST API**, **Cloudflare D1 database**, and **private Cloudflare R2 photo bucket** under a single URL — zero external backend or database required.

## Step 1 — Install root dependencies (one time)
```powershell
npm install
```

## Step 2 — Sign in to Cloudflare
```powershell
npx wrangler login
```
Your browser will open — click **Allow** to authenticate Wrangler with your Cloudflare account.

## Step 3 — Create your D1 database
```powershell
npx wrangler d1 create dear-diary-db
```
Copy the printed `database_id` (a UUID) and replace `REPLACE_WITH_YOUR_D1_DATABASE_ID` in [`wrangler.jsonc`](./wrangler.jsonc):
```jsonc
"database_id": "<your-copied-database-id>"
```

## Step 4 — Apply the database schema to D1
```powershell
npm run db:migrate:remote
```
Type `y` when prompted to apply `worker/migrations/0001_initial_schema.sql`.

## Step 5 — Create the private R2 bucket for uploaded photos
```powershell
npx wrangler r2 bucket create dear-diary-media
```
*(Keep public access **disabled** — photos are served securely through `/api/v1/uploads/media` with short-lived signed tokens and live D1 permission re-checks.)*

## Step 6 — Generate & set your Worker secrets
Run these two commands and paste a strong random string for each (never commit secrets to git):
```powershell
# Generate two random secrets in PowerShell:
node -e "console.log('JWT_SECRET=' + require('crypto').randomBytes(48).toString('base64url'))"
node -e "console.log('MEDIA_SIGNING_SECRET=' + require('crypto').randomBytes(48).toString('base64url'))"

# Upload them to Cloudflare:
npx wrangler secret put JWT_SECRET
npx wrangler secret put MEDIA_SIGNING_SECRET
```

## Step 7 — Deploy!
```powershell
npm run deploy
```
This builds `frontend/dist` and deploys the full application (UI + API + D1 + R2) to your live `https://dear-diary.<your-subdomain>.workers.dev` URL!

## Optional — Connect a custom domain
In the Cloudflare Dashboard → **Workers & Pages → `dear-diary` → Settings → Domains & Routes → Add → Custom Domain**.

## Optional — Auto-deploy from GitHub (Workers Builds)
Connect `https://github.com/Sumeetraj07/dear-diary` in Cloudflare Dashboard → **Workers & Pages → `dear-diary` → Settings → Build**:
- Build command: `npm run build:frontend`
- Deploy command: `npx wrangler deploy`
- Ensure `database_id` is committed in `wrangler.jsonc` and secrets are set in **Settings → Variables and Secrets**.
